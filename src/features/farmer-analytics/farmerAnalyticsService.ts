import {
    collection,
    onSnapshot,
    type FirestoreError,
    type Unsubscribe,
} from "firebase/firestore";

import { db } from "@/services/firebase/config";

import type {
    CocoonClass,
    SilkwormCode,
} from "@/features/cocoon-purchases/cocoonPurchaseService";

export const FARMER_CLASSES: CocoonClass[] = ["AA", "A", "B", "C"];

export const CLASS_COLORS: Record<CocoonClass, string> = {
  AA: "#234D38",
  A: "#67916A",
  B: "#C6A350",
  C: "#96A2A1",
};

export const FARMER_SILKWORM_CODES: SilkwormCode[] = Array.from(
  { length: 16 },
  (_, i) => `SW${101 + i}` as SilkwormCode,
);

export interface AnalyticsPurchaseLine {
  batchId: string;
  lineIndex: number;
  classification: CocoonClass;
  silkwormCode: SilkwormCode;
  quantityKg: number;
}

export interface AnalyticsPurchase {
  id: string;
  farmerId: string;
  farmerName: string;
  purchaseDate: string;
  lines: AnalyticsPurchaseLine[];
}

export interface AnalyticsFilters {
  dateFrom: string;
  dateTo: string;
  classification: CocoonClass | "All";
  silkwormCode: SilkwormCode | "All";
  farmerSearch?: string;
}

export interface FarmerSupplySummary {
  farmerId: string;
  farmerName: string;
  totalKg: number;
  classificationKg: Record<CocoonClass, number>;
  purchaseCount: number;
  lineCount: number;
  latestPurchaseDate: string;
}

export interface FilteredPurchaseLine extends AnalyticsPurchaseLine {
  purchaseId: string;
  purchaseDate: string;
}

function validClass(value: unknown): value is CocoonClass {
  return FARMER_CLASSES.some((option) => option === value);
}

function validCode(value: unknown): value is SilkwormCode {
  return FARMER_SILKWORM_CODES.some((option) => option === value);
}

function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const [year, month, day] = value.split("-").map(Number);

  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function validOptionalDate(value: string): boolean {
  return value === "" || isDate(value);
}

// Analytics ONLY reads genuine farmer purchases.
// Never add stockMovements or inventory balances here.
export function subscribeToAnalyticsPurchases(
  onData: (purchases: AnalyticsPurchase[], invalidCount: number) => void,
  onError: (error: FirestoreError) => void,
): Unsubscribe {
  return onSnapshot(
    collection(db, "cocoonPurchases"),
    (snapshot) => {
      const purchases: AnalyticsPurchase[] = [];
      let invalidCount = 0;

      snapshot.forEach((document) => {
        const data = document.data();

        if (
          data.source !== "farmer_purchase" ||
          typeof data.farmerId !== "string" ||
          !data.farmerId.trim() ||
          typeof data.farmerNameSnapshot !== "string" ||
          !isDate(data.purchaseDate) ||
          !Array.isArray(data.lines) ||
          data.lines.length < 1 ||
          data.lines.length > 3
        ) {
          invalidCount++;
          return;
        }

        const lines: AnalyticsPurchaseLine[] = [];
        let valid = true;

        for (const [index, raw] of data.lines.entries()) {
          if (!raw || typeof raw !== "object") {
            valid = false;
            break;
          }

          const line = raw as Record<string, unknown>;

          if (
            typeof line.batchId !== "string" ||
            line.lineIndex !== index ||
            !validClass(line.classification) ||
            !validCode(line.silkwormCode) ||
            typeof line.quantityKg !== "number" ||
            !Number.isFinite(line.quantityKg) ||
            line.quantityKg < 0.001 ||
            line.quantityKg > 100000000 ||
            Math.abs(
              Math.round(line.quantityKg * 1000) / 1000 - line.quantityKg,
            ) > 0.0000001
          ) {
            valid = false;
            break;
          }

          lines.push({
            lineIndex: index,
            batchId: line.batchId,
            classification: line.classification,
            silkwormCode: line.silkwormCode,
            quantityKg: line.quantityKg,
          });
        }

        if (!valid) {
          invalidCount++;
          return;
        }

        purchases.push({
          id: document.id,
          farmerId: data.farmerId,
          farmerName: data.farmerNameSnapshot,
          purchaseDate: data.purchaseDate,
          lines,
        });
      });

      onData(purchases, invalidCount);
    },
    onError,
  );
}

function purchaseMatchesDate(
  purchase: AnalyticsPurchase,
  filters: AnalyticsFilters,
): boolean {
  return (
    (!filters.dateFrom || purchase.purchaseDate >= filters.dateFrom) &&
    (!filters.dateTo || purchase.purchaseDate <= filters.dateTo)
  );
}

function lineMatches(
  line: AnalyticsPurchaseLine,
  filters: AnalyticsFilters,
): boolean {
  return (
    (filters.classification === "All" ||
      line.classification === filters.classification) &&
    (filters.silkwormCode === "All" ||
      line.silkwormCode === filters.silkwormCode)
  );
}

// Calculate using integer grams instead of
// repeatedly adding floating-point kilograms.
export function calculateFarmerSupply(
  purchases: AnalyticsPurchase[],
  filters: AnalyticsFilters,
): FarmerSupplySummary[] {
  type Working = {
    farmerId: string;
    farmerName: string;
    grams: number;
    classes: Record<CocoonClass, number>;
    purchaseCount: number;
    lineCount: number;
    latestPurchaseDate: string;
  };

  const byFarmer = new Map<string, Working>();

  for (const purchase of purchases) {
    if (!purchaseMatchesDate(purchase, filters)) {
      continue;
    }

    const matches = purchase.lines.filter((line) => lineMatches(line, filters));

    if (matches.length === 0) {
      continue;
    }

    let entry = byFarmer.get(purchase.farmerId);

    if (!entry) {
      entry = {
        farmerId: purchase.farmerId,
        farmerName: purchase.farmerName,
        grams: 0,
        classes: {
          AA: 0,
          A: 0,
          B: 0,
          C: 0,
        },
        purchaseCount: 0,
        lineCount: 0,
        latestPurchaseDate: "",
      };

      byFarmer.set(purchase.farmerId, entry);
    }

    // Count the purchase only once, even if
    // multiple matching lines are included.
    entry.purchaseCount++;
    entry.lineCount += matches.length;

    if (purchase.purchaseDate >= entry.latestPurchaseDate) {
      entry.farmerName = purchase.farmerName;
      entry.latestPurchaseDate = purchase.purchaseDate;
    }

    for (const line of matches) {
      const grams = Math.round(line.quantityKg * 1000);

      entry.grams += grams;
      entry.classes[line.classification] += grams;
    }
  }

  const search = filters.farmerSearch?.trim().toLowerCase() ?? "";

  return [...byFarmer.values()]
    .filter(
      (entry) =>
        !search ||
        entry.farmerName.toLowerCase().includes(search) ||
        entry.farmerId.toLowerCase().includes(search),
    )
    .map((entry) => ({
      farmerId: entry.farmerId,
      farmerName: entry.farmerName,
      totalKg: entry.grams / 1000,
      classificationKg: {
        AA: entry.classes.AA / 1000,
        A: entry.classes.A / 1000,
        B: entry.classes.B / 1000,
        C: entry.classes.C / 1000,
      },
      purchaseCount: entry.purchaseCount,
      lineCount: entry.lineCount,
      latestPurchaseDate: entry.latestPurchaseDate,
    }))
    .sort(
      (a, b) =>
        b.totalKg - a.totalKg || a.farmerName.localeCompare(b.farmerName),
    );
}

// Detail-page list of original matching supply lines.
export function filteredLinesForFarmer(
  purchases: AnalyticsPurchase[],
  farmerId: string,
  filters: AnalyticsFilters,
): FilteredPurchaseLine[] {
  return purchases
    .filter(
      (purchase) =>
        purchase.farmerId === farmerId &&
        purchaseMatchesDate(purchase, filters),
    )
    .flatMap((purchase) =>
      purchase.lines
        .filter((line) => lineMatches(line, filters))
        .map((line) => ({
          ...line,
          purchaseId: purchase.id,
          purchaseDate: purchase.purchaseDate,
        })),
    )
    .sort(
      (a, b) =>
        b.purchaseDate.localeCompare(a.purchaseDate) ||
        b.purchaseId.localeCompare(a.purchaseId),
    );
}

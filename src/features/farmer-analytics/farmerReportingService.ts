import {
    FARMER_CLASSES,
    FARMER_SILKWORM_CODES,
    calculateFarmerSupply,
    filteredLinesForFarmer,
    validOptionalDate,
    type AnalyticsFilters,
    type AnalyticsPurchase,
    type FarmerSupplySummary,
} from "./farmerAnalyticsService";

import type {
    CocoonClass,
    SilkwormCode,
} from "@/features/cocoon-purchases/cocoonPurchaseService";

export type FarmerReportingPeriod =
  | { mode: "monthly"; year: number; month: number }
  | { mode: "annual"; year: number }
  | { mode: "custom"; dateFrom: string; dateTo: string };

export type FarmerReportingFilters = Omit<
  AnalyticsFilters,
  "dateFrom" | "dateTo"
>;

export interface FarmerReportRecord extends AnalyticsPurchase {
  originalLineCount: number;
  totalKg: number;
}

export interface FarmerReportTotals {
  totalKg: number;
  farmerCount: number;
  purchaseCount: number;
  lineCount: number;
  classificationKg: Record<CocoonClass, number>;
  silkwormKg: Record<SilkwormCode, number>;
}

export interface FarmerReportBucket {
  key: string;
  label: string;
  status: "complete" | "in-progress" | "future";
  totals: FarmerReportTotals | null;
}

export interface FarmerPeriodReport {
  period: FarmerReportingPeriod;
  filters: AnalyticsFilters;
  label: string;
  toDate: boolean;
  totals: FarmerReportTotals;
  farmers: FarmerSupplySummary[];
  records: FarmerReportRecord[];
  buckets: FarmerReportBucket[];
  futurePurchaseCount: number;

  // Custom graphs include only months with matching purchases.
  activeMonthsOnly: boolean;
}

const OFFSET_MS = 8 * 60 * 60 * 1000;

export const FARMER_MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function farmerToday(now = Date.now()): string {
  return new Date(now + OFFSET_MS).toISOString().slice(0, 10);
}

export function currentFarmerPeriod(now = Date.now()) {
  const local = new Date(now + OFFSET_MS);

  return {
    mode: "monthly" as const,
    year: local.getUTCFullYear(),
    month: local.getUTCMonth() + 1,
  };
}

export function availableFarmerYears(
  purchases: AnalyticsPurchase[],
  now = Date.now(),
): number[] {
  const today = farmerToday(now);
  const currentYear = currentFarmerPeriod(now).year;

  let earliest = currentYear;

  for (const purchase of purchases) {
    if (
      !purchase.purchaseDate ||
      !validOptionalDate(purchase.purchaseDate) ||
      purchase.purchaseDate > today
    )
      continue;

    const year = Number(purchase.purchaseDate.slice(0, 4));

    if (year >= 1900 && year <= currentYear) {
      earliest = Math.min(earliest, year);
    }
  }

  return Array.from(
    { length: currentYear - earliest + 1 },
    (_, i) => currentYear - i,
  );
}

function dateKey(year: number, month: number, day: number): string {
  return new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10);
}

function lastDay(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

type Range = {
  start: string;
  end: string;
  label: string;
};

function calendarRanges(
  period: Exclude<FarmerReportingPeriod, { mode: "custom" }>,
): Range[] {
  const year = period.year;

  if (period.mode === "annual") {
    return FARMER_MONTH_NAMES.map((name, i) => ({
      start: dateKey(year, i + 1, 1),

      end: dateKey(year, i + 1, lastDay(year, i + 1)),

      label: name.slice(0, 3),
    }));
  }

  const month = period.month;

  return [1, 8, 15, 22].map((day) => {
    const end = day === 22 ? lastDay(year, month) : day + 6;

    return {
      start: dateKey(year, month, day),
      end: dateKey(year, month, end),
      label: `${day}–${end}`,
    };
  });
}

// Every total is calculated from matching
// original purchase lines.
function summarize(records: FarmerReportRecord[]): FarmerReportTotals {
  const farmers = new Set<string>();

  const classes = Object.fromEntries(
    FARMER_CLASSES.map((item) => [item, 0]),
  ) as Record<CocoonClass, number>;

  const codes = Object.fromEntries(
    FARMER_SILKWORM_CODES.map((item) => [item, 0]),
  ) as Record<SilkwormCode, number>;

  let total = 0;
  let lineCount = 0;

  for (const purchase of records) {
    farmers.add(purchase.farmerId);

    for (const line of purchase.lines) {
      const amount = Math.round(line.quantityKg * 1000);

      total += amount;

      classes[line.classification] += amount;
      codes[line.silkwormCode] += amount;

      lineCount++;
    }
  }

  for (const item of FARMER_CLASSES) {
    classes[item] /= 1000;
  }

  for (const item of FARMER_SILKWORM_CODES) {
    codes[item] /= 1000;
  }

  return {
    totalKg: total / 1000,

    farmerCount: farmers.size,

    purchaseCount: records.length,

    lineCount,

    classificationKg: classes,

    silkwormKg: codes,
  };
}

// Read-only. Receives records already validated
// by the existing listener.
export function buildFarmerPeriodReport(
  purchases: AnalyticsPurchase[],
  period: FarmerReportingPeriod,
  selection: FarmerReportingFilters,
  now = Date.now(),
): FarmerPeriodReport | null {
  const today = farmerToday(now);

  let ranges: Range[] = [];

  let dateFrom: string;
  let requestedEnd: string;
  let label: string;

  if (period.mode === "custom") {
    if (
      !validOptionalDate(period.dateFrom) ||
      !validOptionalDate(period.dateTo) ||
      (period.dateFrom && period.dateTo && period.dateFrom > period.dateTo) ||
      (period.dateFrom && period.dateFrom > today)
    ) {
      return null;
    }

    dateFrom = period.dateFrom;

    requestedEnd = period.dateTo || today;

    label = `${dateFrom || "All earlier dates"} to ${
      requestedEnd > today ? today : requestedEnd
    }`;
  } else {
    if (
      !Number.isInteger(period.year) ||
      period.year < 1900 ||
      period.year > 9998 ||
      (period.mode === "monthly" &&
        (!Number.isInteger(period.month) ||
          period.month < 1 ||
          period.month > 12))
    ) {
      return null;
    }

    ranges = calendarRanges(period);

    dateFrom = ranges[0].start;

    requestedEnd = ranges[ranges.length - 1].end;

    if (dateFrom > today) {
      return null;
    }

    label =
      period.mode === "annual"
        ? `Calendar year ${period.year}`
        : `${FARMER_MONTH_NAMES[period.month - 1]} ${period.year}`;
  }

  const dateTo = requestedEnd > today ? today : requestedEnd;

  const filters: AnalyticsFilters = {
    ...selection,
    dateFrom,
    dateTo,
  };

  // Reuse the original ranking, including its
  // farmer-name/ID search behavior.
  const farmers = calculateFarmerSupply(purchases, filters);

  const groups = new Map<string, AnalyticsPurchase[]>();

  for (const purchase of purchases) {
    const group = groups.get(purchase.farmerId) ?? [];

    group.push(purchase);

    groups.set(purchase.farmerId, group);
  }

  const records: FarmerReportRecord[] = [];

  for (const farmer of farmers) {
    const group = groups.get(farmer.farmerId) ?? [];

    // Reuse the original detail-page filter so
    // matching lines stay consistent.
    const lines = filteredLinesForFarmer(group, farmer.farmerId, filters);

    const byPurchase = new Map<string, AnalyticsPurchase["lines"]>();

    for (const { purchaseId, purchaseDate: _date, ...line } of lines) {
      const matching = byPurchase.get(purchaseId) ?? [];

      matching.push(line);

      byPurchase.set(purchaseId, matching);
    }

    for (const purchase of group) {
      const matching = byPurchase.get(purchase.id);

      if (!matching?.length) {
        continue;
      }

      records.push({
        ...purchase,

        lines: [...matching].sort((a, b) => a.lineIndex - b.lineIndex),

        originalLineCount: purchase.lines.length,

        totalKg:
          matching.reduce(
            (sum, line) => sum + Math.round(line.quantityKg * 1000),
            0,
          ) / 1000,
      });
    }
  }

  records.sort(
    (a, b) =>
      b.purchaseDate.localeCompare(a.purchaseDate) || a.id.localeCompare(b.id),
  );

  // A custom range can span many years.
  // Plot only months with matching records
  // instead of generating an unbounded list
  // of empty monthly bars.
  if (period.mode === "custom") {
    const months = [
      ...new Set(records.map((purchase) => purchase.purchaseDate.slice(0, 7))),
    ].sort();

    ranges = months.map((key) => {
      const [year, month] = key.split("-").map(Number);

      return {
        start: `${key}-01`,

        end: `${key}-${lastDay(year, month)}`,

        label: `${FARMER_MONTH_NAMES[month - 1].slice(0, 3)} ${year}`,
      };
    });
  }

  const buckets: FarmerReportBucket[] = ranges.map((range) => ({
    key: range.start,

    label: range.label,

    status:
      range.start > today
        ? "future"
        : range.end >= today && dateTo === today
          ? "in-progress"
          : "complete",

    totals:
      range.start > today
        ? null
        : summarize(
            records.filter(
              (purchase) =>
                purchase.purchaseDate >= range.start &&
                purchase.purchaseDate <= range.end,
            ),
          ),
  }));

  return {
    period,

    filters,

    label,

    toDate: dateTo === today,

    totals: summarize(records),

    farmers,

    records,

    buckets,

    futurePurchaseCount: purchases.filter(
      (purchase) => purchase.purchaseDate > today,
    ).length,

    activeMonthsOnly: period.mode === "custom",
  };
}

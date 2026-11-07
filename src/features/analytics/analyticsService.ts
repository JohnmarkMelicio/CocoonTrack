import type { FirestoreError, Unsubscribe } from "firebase/firestore";

import {
    subscribeToInventory,
    type InventoryProduct,
    type InventoryRecord,
} from "@/features/inventory/inventoryService";

import {
    subscribeToProductionRecords,
    type ProductionRecord,
} from "@/features/production/productionService";

import {
    subscribeToStockMovements,
    type StockMovementRecord,
} from "@/features/stock-movements/stockMovementService";

// ==========================================
// ANALYTICS TYPES
// ==========================================

export type AnalyticsProduct = "All" | InventoryProduct;

export type AnalyticsPeriod = 6 | 12;

export interface AnalyticsData {
  inventory: InventoryRecord[];
  production: ProductionRecord[];
  movements: StockMovementRecord[];
}

export interface MonthlyProduction {
  monthKey: string;
  label: string;
  cocoonKg: number;
  rawSilkKg: number;
  totalKg: number;
}

export interface AnalyticsSummary {
  periodMonths: AnalyticsPeriod;
  productFilter: AnalyticsProduct;

  production: {
    cocoonKg: number;
    rawSilkKg: number;
    totalKg: number;
    recordCount: number;
  };

  inventory: {
    cocoonKg: number;
    rawSilkKg: number;
    totalKg: number;
    batchCount: number;
  };

  stockMovements: {
    stockInKg: number;
    stockOutKg: number;
    transactionCount: number;
  };

  monthlyProduction: MonthlyProduction[];

  hasSampleData: boolean;
}

// ==========================================
// QUANTITY HELPERS
// ==========================================

// Convert kilograms to integer grams
// to reduce decimal rounding problems.
function toGrams(quantityKg: number): number {
  if (!Number.isFinite(quantityKg) || quantityKg < 0) {
    return 0;
  }

  return Math.round(quantityKg * 1000);
}

// Convert integer grams back into kilograms.
function toKg(grams: number): number {
  return grams / 1000;
}

// ==========================================
// DATE HELPERS
// ==========================================

// Get the current year and month using
// Philippine time (UTC+8).
function getPhilippineNow(): Date {
  return new Date(Date.now() + 8 * 60 * 60 * 1000);
}

// Get the YYYY-MM month key for a timestamp.
function timestampMonthKey(timestampMillis: number): string {
  return new Date(timestampMillis + 8 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 7);
}

// Build a list of recent calendar months.
// Includes the current month.
function createMonthlyBuckets(period: AnalyticsPeriod) {
  const now = getPhilippineNow();

  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();

  const buckets: {
    monthKey: string;
    label: string;
    cocoonGrams: number;
    rawSilkGrams: number;
  }[] = [];

  for (let i = period - 1; i >= 0; i--) {
    const date = new Date(Date.UTC(year, month - i, 1));

    const monthKey = date.toISOString().slice(0, 7);

    const monthName = date.toLocaleDateString("en-US", {
      month: "short",
      timeZone: "UTC",
    });

    const shortYear = String(date.getUTCFullYear()).slice(-2);

    buckets.push({
      monthKey,
      label: `${monthName} '${shortYear}`,
      cocoonGrams: 0,
      rawSilkGrams: 0,
    });
  }

  return buckets;
}

// ==========================================
// PRODUCT FILTER
// ==========================================

function matchesProduct(
  product: InventoryProduct,
  filter: AnalyticsProduct,
): boolean {
  return filter === "All" || product === filter;
}

// ==========================================
// ANALYTICS CALCULATIONS
// ==========================================

export function buildAnalyticsSummary(
  data: AnalyticsData,
  period: AnalyticsPeriod = 6,
  filter: AnalyticsProduct = "All",
): AnalyticsSummary {
  // Generate the last 6 or 12 months.
  const buckets = createMonthlyBuckets(period);

  const monthMap = new Map(buckets.map((item) => [item.monthKey, item]));

  // ----------------------------------------
  // CURRENT INVENTORY BALANCES
  // ----------------------------------------

  const inventoryRecords = data.inventory.filter((item) =>
    matchesProduct(item.product, filter),
  );

  let cocoonInventoryGrams = 0;
  let rawSilkInventoryGrams = 0;

  for (const item of inventoryRecords) {
    const grams = toGrams(item.quantityKg);

    if (item.product === "Cocoon") {
      cocoonInventoryGrams += grams;
    } else {
      rawSilkInventoryGrams += grams;
    }
  }

  // ----------------------------------------
  // PRODUCTION TOTALS AND MONTHLY DATA
  // ----------------------------------------

  let cocoonProductionGrams = 0;
  let rawSilkProductionGrams = 0;
  let productionRecordCount = 0;

  for (const record of data.production) {
    if (!matchesProduct(record.product, filter)) {
      continue;
    }

    // productionDate is YYYY-MM-DD.
    const monthKey = record.productionDate.slice(0, 7);

    const bucket = monthMap.get(monthKey);

    // Ignore production outside selected months.
    if (!bucket) {
      continue;
    }

    const grams = toGrams(record.quantityProducedKg);

    productionRecordCount++;

    if (record.product === "Cocoon") {
      bucket.cocoonGrams += grams;
      cocoonProductionGrams += grams;
    } else {
      bucket.rawSilkGrams += grams;
      rawSilkProductionGrams += grams;
    }
  }

  // Convert monthly data into chart-ready values.
  const monthlyProduction: MonthlyProduction[] = buckets.map((bucket) => ({
    monthKey: bucket.monthKey,
    label: bucket.label,
    cocoonKg: toKg(bucket.cocoonGrams),
    rawSilkKg: toKg(bucket.rawSilkGrams),
    totalKg: toKg(bucket.cocoonGrams + bucket.rawSilkGrams),
  }));

  // ----------------------------------------
  // STOCK-IN AND STOCK-OUT TOTALS
  // ----------------------------------------

  let stockInGrams = 0;
  let stockOutGrams = 0;
  let transactionCount = 0;

  for (const movement of data.movements) {
    if (!matchesProduct(movement.product, filter)) {
      continue;
    }

    // Skip pending or invalid timestamps.
    if (
      !Number.isFinite(movement.createdAtMillis) ||
      movement.createdAtMillis <= 0
    ) {
      continue;
    }

    // Include only transactions within the
    // selected reporting months.
    const monthKey = timestampMonthKey(movement.createdAtMillis);

    if (!monthMap.has(monthKey)) {
      continue;
    }

    const grams = toGrams(movement.quantityKg);

    transactionCount++;

    if (movement.direction === "IN") {
      stockInGrams += grams;
    } else {
      stockOutGrams += grams;
    }
  }

  // ----------------------------------------
  // SAMPLE DATA IDENTIFICATION
  // ----------------------------------------

  const hasSampleInventory = inventoryRecords.some((item) => item.isDemo);

  const hasSampleProduction = data.production.some(
    (record) =>
      record.isDemo &&
      matchesProduct(record.product, filter) &&
      monthMap.has(record.productionDate.slice(0, 7)),
  );

  return {
    periodMonths: period,
    productFilter: filter,

    production: {
      cocoonKg: toKg(cocoonProductionGrams),
      rawSilkKg: toKg(rawSilkProductionGrams),

      totalKg: toKg(cocoonProductionGrams + rawSilkProductionGrams),

      recordCount: productionRecordCount,
    },

    inventory: {
      cocoonKg: toKg(cocoonInventoryGrams),
      rawSilkKg: toKg(rawSilkInventoryGrams),

      totalKg: toKg(cocoonInventoryGrams + rawSilkInventoryGrams),

      batchCount: inventoryRecords.length,
    },

    stockMovements: {
      stockInKg: toKg(stockInGrams),
      stockOutKg: toKg(stockOutGrams),
      transactionCount,
    },

    monthlyProduction,

    hasSampleData: hasSampleInventory || hasSampleProduction,
  };
}

// ==========================================
// FIRESTORE REAL-TIME SUBSCRIPTIONS
// ==========================================

// Combine the existing Firebase listeners
// into one analytics data subscription.
export function subscribeToAnalyticsData(
  onData: (data: AnalyticsData) => void,
  onError: (error: FirestoreError) => void,
): Unsubscribe {
  let inventory: InventoryRecord[] | null = null;

  let production: ProductionRecord[] | null = null;

  let movements: StockMovementRecord[] | null = null;

  let stopped = false;
  let failed = false;

  // Emit results only after all three initial
  // Firestore snapshots have been received.
  function emitIfReady() {
    if (stopped || failed) {
      return;
    }

    if (inventory === null || production === null || movements === null) {
      return;
    }

    onData({
      inventory,
      production,
      movements,
    });
  }

  // Report a database error without silently
  // showing incomplete analytics as valid data.
  function handleError(error: FirestoreError) {
    if (stopped || failed) {
      return;
    }

    failed = true;

    console.error("Analytics subscription error:", error);

    onError(error);
  }

  const unsubscribeInventory = subscribeToInventory((records) => {
    inventory = records;
    emitIfReady();
  }, handleError);

  const unsubscribeProduction = subscribeToProductionRecords((records) => {
    production = records;
    emitIfReady();
  }, handleError);

  const unsubscribeMovements = subscribeToStockMovements((records) => {
    movements = records;
    emitIfReady();
  }, handleError);

  // Clean up all Firebase listeners when
  // the Reports screen is closed.
  return () => {
    stopped = true;

    unsubscribeInventory();
    unsubscribeProduction();
    unsubscribeMovements();
  };
}

import type { AnalyticsData, AnalyticsProduct } from "./analyticsService";

export type ReportingPeriod =
  | { mode: "monthly"; year: number; month: number }
  | { mode: "annual"; year: number };

export interface PeriodActivity {
  cocoonProducedKg: number;
  rawSilkProducedKg: number;
  stockInKg: number;
  stockOutKg: number;
  productionCount: number;
  movementCount: number;
}

export interface ActivityBucket {
  key: string;
  label: string;
  status: "complete" | "in-progress" | "future";
  activity: PeriodActivity | null;
}

type GramsActivity = {
  cocoon: number;
  silk: number;
  stockIn: number;
  stockOut: number;
  productionCount: number;
  movementCount: number;
};

const OFFSET_MS = 8 * 60 * 60 * 1000;

function emptyActivity(): GramsActivity {
  return {
    cocoon: 0,
    silk: 0,
    stockIn: 0,
    stockOut: 0,
    productionCount: 0,
    movementCount: 0,
  };
}

function toActivity(g: GramsActivity): PeriodActivity {
  return {
    cocoonProducedKg: g.cocoon / 1000,
    rawSilkProducedKg: g.silk / 1000,
    stockInKg: g.stockIn / 1000,
    stockOutKg: g.stockOut / 1000,
    productionCount: g.productionCount,
    movementCount: g.movementCount,
  };
}

function dateKey(ms: number): string {
  return new Date(ms + OFFSET_MS).toISOString().slice(0, 10);
}

function dateStart(text: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    return null;
  }

  const ms = Date.parse(`${text}T00:00:00+08:00`);

  return Number.isFinite(ms) && dateKey(ms) === text ? ms : null;
}

function calendarStart(year: number, month: number, day = 1): number {
  return Date.UTC(year, month - 1, day) - OFFSET_MS;
}

function grams(value: number): number | null {
  if (!Number.isFinite(value) || value <= 0) {
    return null;
  }

  const result = Math.round(value * 1000);

  return Number.isSafeInteger(result) && result > 0 ? result : null;
}

// Month uses 1–12, not JavaScript's zero-based month index.
export function currentReportingPeriod(now = Date.now()): ReportingPeriod {
  const local = new Date(now + OFFSET_MS);

  return {
    mode: "monthly",
    year: local.getUTCFullYear(),
    month: local.getUTCMonth() + 1,
  };
}

export function buildOperationsPeriod(
  data: AnalyticsData,
  period: ReportingPeriod,
  product: AnalyticsProduct = "All",
  now = Date.now(),
) {
  if (
    !Number.isInteger(period.year) ||
    period.year < 1900 ||
    period.year > 9998 ||
    (period.mode === "monthly" &&
      (!Number.isInteger(period.month) ||
        period.month < 1 ||
        period.month > 12)) ||
    !Number.isFinite(now)
  ) {
    throw new Error("Invalid reporting period.");
  }

  const year = period.year;

  const ranges: {
    start: number;
    end: number;
    label: string;
    g: GramsActivity;
  }[] = [];

  function addRange(start: number, end: number, label: string) {
    ranges.push({
      start,
      end,
      label,
      g: emptyActivity(),
    });
  }

  if (period.mode === "annual") {
    for (let month = 1; month <= 12; month++) {
      const start = calendarStart(year, month);

      const label = new Date(start + OFFSET_MS).toLocaleDateString("en-US", {
        month: "short",
        timeZone: "UTC",
      });

      addRange(start, calendarStart(year, month + 1), label);
    }
  } else {
    const month = period.month;

    const last = new Date(Date.UTC(year, month, 0)).getUTCDate();

    for (const day of [1, 8, 15, 22]) {
      const endDay = Math.min(day + 6, last);

      // Final bucket includes all remaining days of the month.
      const finalDay = day === 22 ? last : endDay;

      addRange(
        calendarStart(year, month, day),
        calendarStart(year, month, finalDay + 1),
        `${day}–${finalDay}`,
      );
    }
  }

  const total = emptyActivity();

  const sampleIds = new Set(
    data.inventory.filter((x) => x.isDemo).map((x) => x.id),
  );

  let hasSampleData = false;
  let excludedProduction = 0;
  let excludedMovements = 0;

  function bucketFor(ms: number) {
    return ranges.find((r) => ms >= r.start && ms < r.end);
  }

  for (const record of data.production) {
    if (product !== "All" && record.product !== product) {
      continue;
    }

    const ms = dateStart(record.productionDate);

    const amount = grams(record.quantityProducedKg);

    if (ms === null || amount === null || ms > now) {
      excludedProduction++;
      continue;
    }

    const bucket = bucketFor(ms);

    if (!bucket) continue;

    // Recorded production includes pending and legacy records, as before.
    const field = record.product === "Cocoon" ? "cocoon" : "silk";

    bucket.g[field] += amount;
    total[field] += amount;

    bucket.g.productionCount++;
    total.productionCount++;

    if (record.isDemo || sampleIds.has(record.inventoryId)) {
      hasSampleData = true;
    }
  }

  for (const movement of data.movements) {
    if (product !== "All" && movement.product !== product) {
      continue;
    }

    const ms = movement.createdAtMillis;

    const amount = grams(movement.quantityKg);

    if (!Number.isFinite(ms) || ms <= 0 || ms > now || amount === null) {
      excludedMovements++;
      continue;
    }

    const bucket = bucketFor(ms);

    if (!bucket) continue;

    const field = movement.direction === "IN" ? "stockIn" : "stockOut";

    bucket.g[field] += amount;
    total[field] += amount;

    bucket.g.movementCount++;
    total.movementCount++;

    if (sampleIds.has(movement.inventoryId)) {
      hasSampleData = true;
    }
  }

  const buckets: ActivityBucket[] = ranges.map((r) => ({
    key: dateKey(r.start),
    label: r.label,

    status:
      r.start > now ? "future" : r.end <= now ? "complete" : "in-progress",

    activity: r.start > now ? null : toActivity(r.g),
  }));

  return {
    period,
    product,
    buckets,

    activity: ranges[0].start > now ? null : toActivity(total),

    hasSampleData,

    // Counts for the selected product across the loaded data,
    // not only the period.
    excludedProduction,
    excludedMovements,
  };
}

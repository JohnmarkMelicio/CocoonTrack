import type { AnalyticsData } from "./analyticsService";
import type { ReportingPeriod } from "./operationsReportingService";

type Product = "Cocoon" | "Raw Silk";
type Inventory = AnalyticsData["inventory"][number];
type Movement = AnalyticsData["movements"][number];

export interface InventoryAmounts {
  beginningKg: number;
  registeredKg: number;
  stockInKg: number;
  stockOutKg: number;
  closingKg: number;
}

export interface InventoryReportBucket {
  key: string;
  label: string;
  status: "complete" | "in-progress" | "future";
  amounts: InventoryAmounts | null;
}

export interface ProductInventoryReport {
  product: Product;
  amounts: InventoryAmounts | null;
  buckets: InventoryReportBucket[];
  issues: string[];
  assumptions: string[];
  hasSampleData: boolean;
}

type Event = {
  time: number;
  kind: "registered" | "in" | "out";
  grams: number;
};

type Range = {
  start: number;
  end: number;
  label: string;
};

const OFFSET = 8 * 60 * 60 * 1000;

const PRODUCTS: Product[] = ["Cocoon", "Raw Silk"];

function calendarStart(year: number, month: number, day = 1) {
  return Date.UTC(year, month - 1, day) - OFFSET;
}

function localDateKey(time: number) {
  return new Date(time + OFFSET).toISOString().slice(0, 10);
}

function grams(value: number): number | null {
  if (!Number.isFinite(value) || value < 0) {
    return null;
  }

  const result = Math.round(value * 1000);

  return Number.isSafeInteger(result) ? result : null;
}

function validTime(value: number | undefined, now: number): value is number {
  return (
    value !== undefined &&
    Number.isFinite(value) &&
    value > 0 &&
    Math.floor(value) <= now
  );
}

// ==========================================
// MONTHLY AND ANNUAL REPORTING PERIODS
// ==========================================

function makeRanges(period: ReportingPeriod): Range[] {
  if (
    !Number.isInteger(period.year) ||
    period.year < 1900 ||
    period.year > 9998 ||
    (period.mode === "monthly" &&
      (!Number.isInteger(period.month) ||
        period.month < 1 ||
        period.month > 12))
  ) {
    throw new Error("Invalid inventory reporting period.");
  }

  const year = period.year;

  // Annual reports contain January–December.
  if (period.mode === "annual") {
    return Array.from({ length: 12 }, (_, i) => {
      const start = calendarStart(year, i + 1);

      return {
        start,
        end: calendarStart(year, i + 2),

        label: new Date(start + OFFSET).toLocaleDateString("en-US", {
          month: "short",
          timeZone: "UTC",
        }),
      };
    });
  }

  // Monthly reports use the same subdivisions
  // as the existing Operations graphs.
  const month = period.month;

  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();

  return [1, 8, 15, 22].map((day) => {
    const finalDay = day === 22 ? last : day + 6;

    return {
      start: calendarStart(year, month, day),

      end: calendarStart(year, month, finalDay + 1),

      label: `${day}–${finalDay}`,
    };
  });
}

// ==========================================
// RECONSTRUCT INDIVIDUAL INVENTORY BATCHES
// ==========================================

// Reconstruct one batch using its registration date
// and complete loaded movement chain.
//
// Use inventory document IDs, not editable batch names.
function reconstructBatch(batch: Inventory, moves: Movement[], now: number) {
  const events: Event[] = [];
  const assumptions: string[] = [];

  function fail(message: string) {
    return {
      events: [] as Event[],
      assumptions: [] as string[],
      issue: `${batch.batchId}: ${message}`,
    };
  }

  // A registration date is needed to determine
  // when the inventory originally became available.
  if (!validTime(batch.createdAtMillis, now)) {
    return fail("Missing or invalid registration timestamp.");
  }

  const created = Math.floor(batch.createdAtMillis);

  const live = grams(batch.quantityKg);

  if (live === null) {
    return fail("Invalid current quantity.");
  }

  // Never silently ignore undated or future movements.
  if (moves.some((m) => !validTime(m.createdAtMillis, now))) {
    return fail("Missing, unresolved or future movement timestamp.");
  }

  // Reconstruct from oldest movement to newest.
  const ordered = [...moves].sort(
    (a, b) => a.createdAtMillis - b.createdAtMillis,
  );

  const first = ordered[0];

  // For an opening-stock batch, its initial quantity
  // is the previous balance of its first movement.
  //
  // If there are no movements, use its current quantity,
  // subject to the assumptions of the recorded history.
  const initial = first ? grams(first.previousQuantityKg) : live;

  if (initial === null) {
    return fail("Invalid initial balance.");
  }

  // New Stock-In, Production and Farmer Purchase
  // batches should have a corresponding incoming
  // movement beginning at zero during creation.
  const linkedCreation = Boolean(
    first &&
    first.direction === "IN" &&
    initial === 0 &&
    Math.floor(first.createdAtMillis) === created,
  );

  let openingRegistration = batch.originalSource === "inventory";

  // Older records may not contain originalSource.
  // Keep any inference visible to the report user.
  if (batch.originalSource === undefined) {
    if (linkedCreation) {
      openingRegistration = false;

      assumptions.push(
        `${batch.batchId}: receipt origin inferred from zero-balance creation movement.`,
      );
    } else if (initial > 0) {
      openingRegistration = true;

      assumptions.push(
        `${batch.batchId}: opening stock inferred from the earliest available balance.`,
      );
    } else {
      return fail("Original source cannot be reconstructed.");
    }
  }

  // Opening Stock registration is not a Stock-In
  // transaction. Include it separately.
  if (openingRegistration) {
    if (initial <= 0) {
      return fail("Opening stock has no positive initial balance.");
    }

    events.push({
      time: created,
      kind: "registered",
      grams: initial,
    });
  } else if (!linkedCreation) {
    return fail("Missing matching initial Stock-In at batch creation.");
  }

  // ========================================
  // VERIFY THE COMPLETE MOVEMENT CHAIN
  // ========================================

  let balance = initial;

  let previousTime: number | null = null;

  for (const movement of ordered) {
    const time = Math.floor(movement.createdAtMillis);

    if (time < created) {
      return fail("Movement predates batch registration.");
    }

    // Do not invent transaction order when
    // timestamps are indistinguishable.
    if (time === previousTime) {
      return fail("Ambiguous movement ordering at the same timestamp.");
    }

    if (movement.product !== batch.product) {
      return fail("Movement product differs from inventory product.");
    }

    const amount = grams(movement.quantityKg);

    const before = grams(movement.previousQuantityKg);

    const after = grams(movement.newQuantityKg);

    if (amount === null || amount <= 0 || before === null || after === null) {
      return fail("Invalid movement quantity or balance.");
    }

    // Each movement must begin at the
    // previous transaction's closing balance.
    if (before !== balance) {
      return fail("Movement chain has a missing or inconsistent balance.");
    }

    const expected =
      movement.direction === "IN" ? before + amount : before - amount;

    if (expected !== after || expected < 0) {
      return fail("Movement arithmetic does not reconcile.");
    }

    events.push({
      time,

      kind: movement.direction === "IN" ? "in" : "out",

      grams: amount,
    });

    balance = after;

    previousTime = time;
  }

  // The reconstructed final balance must agree
  // with the actual current inventory quantity.
  if (balance !== live) {
    return fail("Movement history does not match current available stock.");
  }

  return {
    events,
    assumptions,
    issue: null,
  };
}

// ==========================================
// INVENTORY BALANCE CALCULATIONS
// ==========================================

function amountsFor(
  events: Event[],
  start: number,
  end: number,
): InventoryAmounts | null {
  let beginning = 0;

  let registered = 0;

  let stockIn = 0;

  let stockOut = 0;

  for (const event of events) {
    // Exclude anything beyond the reporting cutoff.
    if (event.time >= end) {
      continue;
    }

    // All inventory activity before the
    // selected period contributes to its
    // beginning balance.
    if (event.time < start) {
      beginning += event.kind === "out" ? -event.grams : event.grams;
    } else if (event.kind === "registered") {
      registered += event.grams;
    } else if (event.kind === "in") {
      stockIn += event.grams;
    } else {
      stockOut += event.grams;
    }
  }

  const closing = beginning + registered + stockIn - stockOut;

  // Reject unsafe or invalid report quantities.
  if (
    ![beginning, registered, stockIn, stockOut, closing].every(
      (value) => Number.isSafeInteger(value) && value >= 0,
    )
  ) {
    return null;
  }

  // Convert integer grams back into kilograms.
  return {
    beginningKg: beginning / 1000,

    registeredKg: registered / 1000,

    stockInKg: stockIn / 1000,

    stockOutKg: stockOut / 1000,

    closingKg: closing / 1000,
  };
}

// ==========================================
// BUILD MONTHLY AND ANNUAL INVENTORY REPORTS
// ==========================================

// Read-only reconstruction.
//
// No Firestore writes.
// No migrations.
// No additional subscriptions.
// No changes to inventory balances.
export function buildInventoryReports(
  data: AnalyticsData,
  period: ReportingPeriod,
  now = Date.now(),
): ProductInventoryReport[] {
  if (
    !Number.isFinite(now) ||
    !Number.isFinite(new Date(now + OFFSET).getTime())
  ) {
    throw new Error("Invalid reporting cutoff.");
  }

  now = Math.floor(now);

  const ranges = makeRanges(period);

  const events: Record<Product, Event[]> = {
    Cocoon: [],
    "Raw Silk": [],
  };

  const issues: Record<Product, string[]> = {
    Cocoon: [],
    "Raw Silk": [],
  };

  const assumptions: Record<Product, string[]> = {
    Cocoon: [],
    "Raw Silk": [],
  };

  const byId = new Map<string, Inventory>();

  const movesByBatch = new Map<string, Movement[]>();

  const movementIds = new Map<string, Movement>();

  // ========================================
  // INDEX INVENTORY BATCHES
  // ========================================

  for (const batch of data.inventory) {
    const prior = byId.get(batch.id);

    if (prior) {
      issues[prior.product].push(`Duplicate inventory ID: ${batch.id}`);

      if (prior.product !== batch.product) {
        issues[batch.product].push(`Duplicate inventory ID: ${batch.id}`);
      }
    } else {
      byId.set(batch.id, batch);
    }
  }

  // ========================================
  // GROUP MOVEMENTS BY INVENTORY DOCUMENT ID
  // ========================================

  for (const movement of data.movements) {
    const prior = movementIds.get(movement.id);

    if (prior) {
      issues[prior.product].push(`Duplicate movement ID: ${movement.id}`);

      if (prior.product !== movement.product) {
        issues[movement.product].push(`Duplicate movement ID: ${movement.id}`);
      }

      continue;
    }

    movementIds.set(movement.id, movement);

    const batch = byId.get(movement.inventoryId);

    if (!batch) {
      issues[movement.product].push(
        `${movement.batchId}: linked inventory batch not found.`,
      );

      continue;
    }

    if (batch.product !== movement.product) {
      issues[movement.product].push(
        `${movement.batchId}: linked inventory product mismatch.`,
      );
    }

    const list = movesByBatch.get(batch.id) ?? [];

    list.push(movement);

    movesByBatch.set(batch.id, list);
  }

  // ========================================
  // CHECK CONFIRMED PRODUCTION RECEIPTS
  // ========================================

  // Production is corroboration only.
  // Never add produced quantities directly
  // to inventory receipts a second time.
  for (const record of data.production) {
    if (record.status !== "received") {
      continue;
    }

    const movement = movementIds.get(record.movementId);

    if (
      !movement ||
      movement.inventoryId !== record.inventoryId ||
      movement.product !== record.product ||
      movement.direction !== "IN" ||
      grams(movement.quantityKg) !== grams(record.quantityProducedKg)
    ) {
      issues[record.product].push(
        `${record.batchId}: confirmed production receipt not reconciled.`,
      );
    }
  }

  // ========================================
  // RECONSTRUCT ALL INVENTORY BATCHES
  // ========================================

  for (const batch of byId.values()) {
    const result = reconstructBatch(
      batch,
      movesByBatch.get(batch.id) ?? [],
      now,
    );

    if (result.issue) {
      issues[batch.product].push(result.issue);
    } else {
      events[batch.product].push(...result.events);

      assumptions[batch.product].push(...result.assumptions);
    }
  }

  // ========================================
  // GENERATE SEPARATE PRODUCT REPORTS
  // ========================================

  return PRODUCTS.map((product) => {
    function calculate(start: number, end: number) {
      // Never present partial inventory history
      // as a complete product balance.
      if (issues[product].length > 0 || start > now) {
        return null;
      }

      const amounts = amountsFor(
        events[product],
        start,
        Math.min(end, now + 1),
      );

      if (!amounts) {
        issues[product].push(
          "Report totals exceed safe precision or have an invalid balance.",
        );
      }

      return amounts;
    }

    // Calculate the entire reporting period.
    const amounts = calculate(ranges[0].start, ranges[ranges.length - 1].end);

    // Calculate individual weekly or monthly
    // subdivisions for the balance graph.
    const buckets: InventoryReportBucket[] = ranges.map((range) => ({
      key: localDateKey(range.start),

      label: range.label,

      status:
        range.start > now
          ? "future"
          : range.end <= now
            ? "complete"
            : "in-progress",

      amounts: calculate(range.start, range.end),
    }));

    // A failure anywhere must not leave
    // apparently complete totals visible.
    const incomplete = issues[product].length > 0;

    return {
      product,

      amounts: incomplete ? null : amounts,

      buckets: incomplete
        ? buckets.map((bucket) => ({
            ...bucket,
            amounts: null,
          }))
        : buckets,

      issues: issues[product],

      assumptions: assumptions[product],

      hasSampleData: data.inventory.some(
        (batch) => batch.product === product && batch.isDemo,
      ),
    };
  });
}

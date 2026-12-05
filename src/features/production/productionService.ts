import {
  collection,
  doc,
  onSnapshot,
  Timestamp,
  type FirestoreError,
  type Unsubscribe,
} from "firebase/firestore";

import { db } from "@/services/firebase/config";

import {
  COCOON_CLASSIFICATIONS,
  SILKWORM_CODES,
  type CocoonClassification,
  type InventoryProduct,
  type SilkwormCode,
} from "@/features/inventory/inventoryService";

import { createPendingProduction } from "@/features/production/productionWorkflowService";

export type ProductionStatus = "pending" | "received" | "legacy";
export type ProductionBatchMode = "existing" | "new" | "legacy";

export interface ProductionRecord {
  id: string;
  inventoryId: string;
  batchId: string;
  product: InventoryProduct;
  quantityProducedKg: number;
  productionDate: string;
  notes: string;
  recordedBy: string;
  createdAt: string;
  isDemo: boolean;
  status: ProductionStatus;
  batchMode: ProductionBatchMode;
  storageLocation: string;
  movementId: string;
  receivedBy: string;
  receivedAt: string;

  // Optional for older records.
  classification?: CocoonClassification;
  silkwormCode?: SilkwormCode;
}

// Retained for compatibility with older imports.
export interface ProductionFormInput {
  inventoryId: string;
  batchId: string;
  product: InventoryProduct;
  quantityProducedKg: number;
  productionDate: string;
  notes: string;
}

function isCocoonClass(value: unknown): value is CocoonClassification {
  return COCOON_CLASSIFICATIONS.some((option) => option === value);
}

function isSilkwormCode(value: unknown): value is SilkwormCode {
  return SILKWORM_CODES.some((option) => option === value);
}

function formatDate(value: unknown): string {
  if (!(value instanceof Timestamp)) {
    return "";
  }

  return new Date(value.toMillis() + 8 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
}

function formatDateTime(value: unknown): string {
  if (!(value instanceof Timestamp)) {
    return "Pending";
  }

  return value.toDate().toLocaleString("en-PH", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function mapProduction(
  id: string,
  data: Record<string, unknown>,
): ProductionRecord | null {
  if (
    typeof data.inventoryId !== "string" ||
    typeof data.batchId !== "string" ||
    (data.product !== "Cocoon" && data.product !== "Raw Silk") ||
    typeof data.quantityProducedKg !== "number" ||
    !Number.isFinite(data.quantityProducedKg) ||
    !(data.productionDate instanceof Timestamp) ||
    typeof data.notes !== "string" ||
    typeof data.recordedBy !== "string"
  ) {
    console.warn("Invalid production record:", id);

    return null;
  }

  const status: ProductionStatus =
    data.status === "pending" || data.status === "received"
      ? data.status
      : "legacy";

  const batchMode: ProductionBatchMode =
    data.batchMode === "existing" || data.batchMode === "new"
      ? data.batchMode
      : "legacy";

  return {
    id,
    inventoryId: data.inventoryId,
    batchId: data.batchId,
    product: data.product,
    quantityProducedKg: data.quantityProducedKg,
    productionDate: formatDate(data.productionDate),
    notes: data.notes,
    recordedBy: data.recordedBy,
    createdAt: formatDateTime(data.createdAt),
    isDemo: data.isDemo === true,
    status,
    batchMode,
    storageLocation:
      typeof data.storageLocation === "string" ? data.storageLocation : "",
    movementId: typeof data.movementId === "string" ? data.movementId : "",
    receivedBy: typeof data.receivedBy === "string" ? data.receivedBy : "",
    receivedAt: data.receivedAt ? formatDateTime(data.receivedAt) : "",

    classification:
      data.product === "Cocoon" && isCocoonClass(data.classification)
        ? data.classification
        : undefined,

    silkwormCode:
      data.product === "Cocoon" && isSilkwormCode(data.silkwormCode)
        ? data.silkwormCode
        : undefined,
  };
}

// Existing import compatibility.
// Cocoon attributes for existing batches
// are resolved by createPendingProduction().
export async function addProductionRecord(
  input: ProductionFormInput,
): Promise<string> {
  return createPendingProduction({
    batchMode: "existing",
    inventoryId: input.inventoryId,
    batchId: input.batchId,
    product: input.product,
    quantityProducedKg: input.quantityProducedKg,
    productionDate: input.productionDate,
    notes: input.notes,
    storageLocation: "",
  });
}

export function subscribeToProductionRecords(
  onData: (records: ProductionRecord[]) => void,
  onError: (error: FirestoreError) => void,
): Unsubscribe {
  return onSnapshot(
    collection(db, "productionRecords"),
    (snapshot) => {
      // Keep Firestore timestamps separate from display-formatted dates.
      // This ensures newly recorded production appears first, even when
      // its productionDate is earlier than another record's date.
      const datedRecords: {
        record: ProductionRecord;
        createdAtMs: number;
        productionDateMs: number;
      }[] = [];

      snapshot.forEach((document) => {
        const data = document.data();
        const record = mapProduction(document.id, data);

        if (record) {
          datedRecords.push({
            record,
            createdAtMs:
              data.createdAt instanceof Timestamp
                ? data.createdAt.toMillis()
                : 0,
            productionDateMs:
              data.productionDate instanceof Timestamp
                ? data.productionDate.toMillis()
                : 0,
          });
        }
      });

      datedRecords.sort(
        (a, b) =>
          b.createdAtMs - a.createdAtMs ||
          b.productionDateMs - a.productionDateMs ||
          a.record.id.localeCompare(b.record.id),
      );

      onData(datedRecords.map(({ record }) => record));
    },
    onError,
  );
}

export function subscribeToProductionRecord(
  id: string,
  onData: (record: ProductionRecord | null) => void,
  onError: (error: FirestoreError) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, "productionRecords", id),
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(null);
        return;
      }

      onData(mapProduction(snapshot.id, snapshot.data()));
    },
    onError,
  );
}

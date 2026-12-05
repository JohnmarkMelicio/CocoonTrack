import {
  collection,
  doc,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  where,
  type FirestoreError,
  type Unsubscribe,
} from "firebase/firestore";

import { auth, db } from "@/services/firebase/config";

import {
  COCOON_CLASSIFICATIONS,
  SILKWORM_CODES,
  type CocoonClassification,
  type SilkwormCode,
} from "@/features/inventory/inventoryService";

export type MovementDirection = "IN" | "OUT";
export type StockProduct = "Cocoon" | "Raw Silk";

export interface StockMovementInput {
  inventoryId: string;
  direction: MovementDirection;
  quantityKg: number;
  reason: string;
}

export interface NewBatchStockInInput {
  batchId: string;
  product: StockProduct;
  storageLocation: string;
  quantityKg: number;
  reason: string;
  classification?: CocoonClassification;
  silkwormCode?: SilkwormCode;
}

export interface StockMovementRecord {
  id: string;
  inventoryId: string;
  batchId: string;
  product: StockProduct;
  direction: MovementDirection;
  quantityKg: number;
  previousQuantityKg: number;
  newQuantityKg: number;
  reason: string;
  performedBy: string;
  createdAt: string;
  createdAtMillis: number;
  classification?: CocoonClassification;
  silkwormCode?: SilkwormCode;
}

function validClassification(value: unknown): value is CocoonClassification {
  return COCOON_CLASSIFICATIONS.some((option) => option === value);
}

function validSilkwormCode(value: unknown): value is SilkwormCode {
  return SILKWORM_CODES.some((option) => option === value);
}

// Convert kilograms to three decimal places.
function roundKg(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function validateQuantity(quantity: number): number {
  if (!Number.isFinite(quantity) || quantity < 0.001 || quantity > 100000000) {
    throw new Error("Enter a valid quantity greater than zero.");
  }

  const rounded = roundKg(quantity);

  if (Math.abs(rounded - quantity) > 0.0000001) {
    throw new Error("Quantity can have up to three decimal places.");
  }

  return rounded;
}

function validateReason(reason: string): string {
  const cleaned = reason.trim();

  if (cleaned.length < 3 || cleaned.length > 160) {
    throw new Error("Reason must contain 3 to 160 characters.");
  }

  return cleaned;
}

function validateMovement(input: StockMovementInput) {
  const inventoryId = input.inventoryId.trim();
  const reason = input.reason.trim();

  if (!inventoryId) {
    throw new Error("Select an inventory batch.");
  }

  if (input.direction !== "IN" && input.direction !== "OUT") {
    throw new Error("Select Stock-In or Stock-Out.");
  }

  if (
    !Number.isFinite(input.quantityKg) ||
    input.quantityKg < 0.001 ||
    input.quantityKg > 100000000
  ) {
    throw new Error("Enter a valid quantity greater than zero.");
  }

  const quantityKg = roundKg(input.quantityKg);

  if (Math.abs(quantityKg - input.quantityKg) > 0.0000001) {
    throw new Error("Quantity can have up to three decimal places.");
  }

  if (reason.length < 3 || reason.length > 160) {
    throw new Error("Reason must contain 3 to 160 characters.");
  }

  return {
    inventoryId,
    direction: input.direction,
    quantityKg,
    reason,
  };
}

function validateNewBatchStockIn(input: NewBatchStockInInput) {
  const batchId = input.batchId.trim().toUpperCase();
  const storageLocation = input.storageLocation.trim();

  if (!/^[A-Z0-9-]{3,40}$/.test(batchId)) {
    throw new Error("Enter a batch ID with 3–40 letters, numbers, or hyphens.");
  }

  if (input.product !== "Cocoon" && input.product !== "Raw Silk") {
    throw new Error("Select a valid product.");
  }

  if (!storageLocation || storageLocation.length > 100) {
    throw new Error("Enter a storage location (up to 100 characters).");
  }

  if (input.product === "Cocoon") {
    if (!validClassification(input.classification)) {
      throw new Error("Select a valid Cocoon classification (AA, A, B or C).");
    }

    if (!validSilkwormCode(input.silkwormCode)) {
      throw new Error("Select a valid Silkworm Code (SW101–SW116).");
    }
  } else if (
    input.classification !== undefined ||
    input.silkwormCode !== undefined
  ) {
    throw new Error("Cocoon attributes do not apply to Raw Silk.");
  }

  return {
    batchId,
    product: input.product,
    storageLocation,
    quantityKg: validateQuantity(input.quantityKg),
    reason: validateReason(input.reason),
    ...(input.product === "Cocoon"
      ? {
          classification: input.classification as CocoonClassification,
          silkwormCode: input.silkwormCode as SilkwormCode,
        }
      : {}),
  };
}

function getCurrentUserId(): string {
  const user = auth.currentUser;

  if (!user) {
    throw new Error("You must be signed in to record a stock movement.");
  }

  return user.uid;
}

// ========================================
// EXISTING BATCH STOCK-IN / STOCK-OUT
// ========================================

export async function recordStockMovement(
  input: StockMovementInput,
): Promise<string> {
  const userId = getCurrentUserId();
  const values = validateMovement(input);

  const inventoryRef = doc(db, "inventory", values.inventoryId);

  const movementRef = doc(collection(db, "stockMovements"));

  await runTransaction(db, async (transaction) => {
    const inventorySnapshot = await transaction.get(inventoryRef);

    if (!inventorySnapshot.exists()) {
      throw new Error("The selected inventory batch no longer exists.");
    }

    const inventory = inventorySnapshot.data();

    if (inventory.product !== "Cocoon" && inventory.product !== "Raw Silk") {
      throw new Error("Invalid inventory product.");
    }

    if (typeof inventory.batchId !== "string") {
      throw new Error("Invalid batch information.");
    }

    if (
      typeof inventory.quantityKg !== "number" ||
      !Number.isFinite(inventory.quantityKg) ||
      inventory.quantityKg < 0
    ) {
      throw new Error("Invalid available stock balance.");
    }

    // Only receive more Cocoons into an
    // existing batch whose attributes are known.
    if (values.direction === "IN" && inventory.product === "Cocoon") {
      if (
        !validClassification(inventory.classification) ||
        !validSilkwormCode(inventory.silkwormCode)
      ) {
        throw new Error(
          "This Cocoon batch has no verified classification or Silkworm Code. " +
            "Use a new batch or verify the existing batch before receiving stock.",
        );
      }
    }

    const previousQuantityKg = inventory.quantityKg;

    if (values.direction === "OUT" && values.quantityKg > previousQuantityKg) {
      throw new Error(
        `Insufficient stock. Only ${previousQuantityKg.toFixed(3)} kg is available.`,
      );
    }

    const change =
      values.direction === "IN" ? values.quantityKg : -values.quantityKg;

    const newQuantityKg = roundKg(previousQuantityKg + change);

    if (newQuantityKg < 0 || newQuantityKg > 100000000) {
      throw new Error("The resulting inventory balance is invalid.");
    }

    transaction.update(inventoryRef, {
      quantityKg: newQuantityKg,
      lastMovementId: movementRef.id,
      lastUpdated: serverTimestamp(),
      updatedBy: userId,
    });

    // Capture the inherited Cocoon attributes
    // only for Cocoon Stock-In.
    transaction.set(movementRef, {
      inventoryId: values.inventoryId,
      batchId: inventory.batchId,
      product: inventory.product,
      direction: values.direction,
      quantityKg: values.quantityKg,
      previousQuantityKg,
      newQuantityKg,
      reason: values.reason,
      performedBy: userId,
      createdAt: serverTimestamp(),

      ...(values.direction === "IN" && inventory.product === "Cocoon"
        ? {
            classification: inventory.classification as CocoonClassification,
            silkwormCode: inventory.silkwormCode as SilkwormCode,
          }
        : {}),
    });
  });

  return movementRef.id;
}

// ========================================
// NEW BATCH STOCK-IN
// ========================================

export async function recordNewBatchStockIn(
  input: NewBatchStockInInput,
): Promise<string> {
  const userId = getCurrentUserId();

  const values = validateNewBatchStockIn(input);

  const inventoryRef = doc(collection(db, "inventory"));

  const batchKeyRef = doc(db, "inventoryBatchKeys", values.batchId);

  const movementRef = doc(collection(db, "stockMovements"));

  await runTransaction(db, async (transaction) => {
    const existingBatchKey = await transaction.get(batchKeyRef);

    if (existingBatchKey.exists()) {
      throw new Error(
        `Batch ${values.batchId} is already registered. Choose Existing batch instead.`,
      );
    }

    // Create inventory and the first Stock-In
    // atomically, without adding Production.
    transaction.set(inventoryRef, {
      batchId: values.batchId,
      product: values.product,
      quantityKg: values.quantityKg,
      storageLocation: values.storageLocation,
      originalSource: "stock_movements",

      isDemo: false,
      createdAt: serverTimestamp(),
      createdBy: userId,
      lastUpdated: serverTimestamp(),
      updatedBy: userId,
      lastMovementId: movementRef.id,

      ...(values.product === "Cocoon"
        ? {
            classification: values.classification,
            silkwormCode: values.silkwormCode,
          }
        : {}),
    });

    transaction.set(batchKeyRef, {
      inventoryId: inventoryRef.id,
      batchId: values.batchId,
    });

    transaction.set(movementRef, {
      inventoryId: inventoryRef.id,
      batchId: values.batchId,
      product: values.product,
      direction: "IN",
      quantityKg: values.quantityKg,
      previousQuantityKg: 0,
      newQuantityKg: values.quantityKg,
      reason: values.reason,
      performedBy: userId,
      createdAt: serverTimestamp(),

      ...(values.product === "Cocoon"
        ? {
            classification: values.classification,
            silkwormCode: values.silkwormCode,
          }
        : {}),
    });
  });

  return movementRef.id;
}

// ========================================
// MOVEMENT DOCUMENT MAPPING
// ========================================

function mapMovement(
  id: string,
  data: Record<string, unknown>,
): StockMovementRecord | null {
  if (
    typeof data.inventoryId !== "string" ||
    typeof data.batchId !== "string" ||
    (data.product !== "Cocoon" && data.product !== "Raw Silk") ||
    (data.direction !== "IN" && data.direction !== "OUT") ||
    typeof data.quantityKg !== "number" ||
    typeof data.previousQuantityKg !== "number" ||
    typeof data.newQuantityKg !== "number" ||
    typeof data.reason !== "string" ||
    typeof data.performedBy !== "string"
  ) {
    return null;
  }

  const date =
    data.createdAt instanceof Timestamp ? data.createdAt.toDate() : null;

  return {
    id,
    inventoryId: data.inventoryId,
    batchId: data.batchId,
    product: data.product,
    direction: data.direction,
    quantityKg: data.quantityKg,
    previousQuantityKg: data.previousQuantityKg,
    newQuantityKg: data.newQuantityKg,
    reason: data.reason,
    performedBy: data.performedBy,
    createdAt: date ? date.toLocaleString("en-PH") : "Pending",
    createdAtMillis: date?.getTime() ?? 0,

    classification: validClassification(data.classification)
      ? data.classification
      : undefined,

    silkwormCode: validSilkwormCode(data.silkwormCode)
      ? data.silkwormCode
      : undefined,
  };
}

export function subscribeToStockMovements(
  onData: (records: StockMovementRecord[]) => void,
  onError: (error: FirestoreError) => void,
): Unsubscribe {
  return onSnapshot(
    collection(db, "stockMovements"),
    (snapshot) => {
      const records: StockMovementRecord[] = [];

      snapshot.forEach((document) => {
        const record = mapMovement(document.id, document.data());

        if (record) {
          records.push(record);
        }
      });

      records.sort((a, b) => b.createdAtMillis - a.createdAtMillis);

      onData(records);
    },
    onError,
  );
}

export function subscribeToBatchMovements(
  inventoryId: string,
  onData: (records: StockMovementRecord[]) => void,
  onError: (error: FirestoreError) => void,
): Unsubscribe {
  const movementsQuery = query(
    collection(db, "stockMovements"),
    where("inventoryId", "==", inventoryId),
  );

  return onSnapshot(
    movementsQuery,
    (snapshot) => {
      const records: StockMovementRecord[] = [];

      snapshot.forEach((document) => {
        const record = mapMovement(document.id, document.data());

        if (record) {
          records.push(record);
        }
      });

      records.sort((a, b) => b.createdAtMillis - a.createdAtMillis);

      onData(records);
    },
    onError,
  );
}

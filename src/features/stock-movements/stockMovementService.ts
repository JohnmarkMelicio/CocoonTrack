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

export type MovementDirection = "IN" | "OUT";
export type StockProduct = "Cocoon" | "Raw Silk";

export interface StockMovementInput {
  inventoryId: string;
  direction: MovementDirection;
  quantityKg: number;
  reason: string;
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
}

// Convert kilograms to three decimal places.
function roundKg(value: number): number {
  return Math.round(value * 1000) / 1000;
}

// Validate the requested stock movement.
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

// Safely read the signed-in Firebase account.
function getCurrentUserId(): string {
  const user = auth.currentUser;

  if (!user) {
    throw new Error("You must be signed in to record a stock movement.");
  }

  return user.uid;
}

// Record Stock-In or Stock-Out atomically.
export async function recordStockMovement(
  input: StockMovementInput,
): Promise<string> {
  const userId = getCurrentUserId();
  const values = validateMovement(input);

  const inventoryRef = doc(db, "inventory", values.inventoryId);

  const movementRef = doc(collection(db, "stockMovements"));

  await runTransaction(db, async (transaction) => {
    // Read the latest inventory balance.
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

    const previousQuantityKg = inventory.quantityKg;

    // Prevent a Stock-Out larger than available stock.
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

    // Update the inventory balance and link its
    // latest movement record.
    transaction.update(inventoryRef, {
      quantityKg: newQuantityKg,
      lastMovementId: movementRef.id,
      lastUpdated: serverTimestamp(),
      updatedBy: userId,
    });

    // Create the permanent transaction history entry.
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
    });
  });

  return movementRef.id;
}

// Convert Firestore documents into movement records.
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
  };
}

// Listen to all stock movement records.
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

// Listen to movements for one inventory batch.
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

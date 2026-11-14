import {
    addDoc,
    collection,
    doc,
    getDoc,
    getDocs,
    query,
    runTransaction,
    serverTimestamp,
    Timestamp,
    where,
} from "firebase/firestore";

import { auth, db } from "@/services/firebase/config";

import type { InventoryProduct } from "@/features/inventory/inventoryService";

export type ProductionBatchMode = "existing" | "new";

export interface NewProductionInput {
  batchMode: ProductionBatchMode;
  inventoryId: string;
  batchId: string;
  product: InventoryProduct;
  storageLocation: string;
  quantityProducedKg: number;
  productionDate: string;
  notes: string;
}

export interface ProductionReceiptResult {
  inventoryId: string;
  movementId: string;
  newQuantityKg: number;
}

function requireUser(): string {
  const uid = auth.currentUser?.uid;

  if (!uid) {
    throw new Error("Please sign in again.");
  }

  return uid;
}

function validBatchId(value: string): string {
  const id = value.trim().toUpperCase();

  if (!/^[A-Z0-9-]{3,40}$/.test(id)) {
    throw new Error("Batch ID must use 3–40 letters, numbers, or hyphens.");
  }

  return id;
}

function validateKg(value: number): number {
  if (!Number.isFinite(value) || value < 0.001 || value > 100000000) {
    throw new Error("Enter a valid quantity in kg.");
  }

  const grams = Math.round(value * 1000);

  if (Math.abs(grams / 1000 - value) > 0.0000001) {
    throw new Error("Use a maximum of three decimal places.");
  }

  return grams;
}

function parseProductionDate(value: string): Date {
  const dateText = value.trim();

  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateText)) {
    throw new Error("Use YYYY-MM-DD for the date.");
  }

  const [year, month, day] = dateText.split("-").map(Number);

  const check = new Date(Date.UTC(year, month - 1, day));

  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new Error("Invalid production date.");
  }

  const result = new Date(`${dateText}T00:00:00+08:00`);

  if (result.getTime() > Date.now()) {
    throw new Error("Production date cannot be in the future.");
  }

  return result;
}

// ==========================================
// CREATE PENDING PRODUCTION
// ==========================================

export async function createPendingProduction(
  input: NewProductionInput,
): Promise<string> {
  const uid = requireUser();

  const batchId = validBatchId(input.batchId);
  const grams = validateKg(input.quantityProducedKg);
  const productionDate = parseProductionDate(input.productionDate);

  const storageLocation = input.storageLocation.trim();

  const notes = input.notes.trim();

  if (input.product !== "Cocoon" && input.product !== "Raw Silk") {
    throw new Error("Select a valid product.");
  }

  if (notes.length > 300) {
    throw new Error("Notes cannot exceed 300 characters.");
  }

  if (input.batchMode !== "existing" && input.batchMode !== "new") {
    throw new Error("Select a batch type.");
  }

  let inventoryId = "";

  if (input.batchMode === "existing") {
    inventoryId = input.inventoryId.trim();

    if (!inventoryId) {
      throw new Error("Select an existing inventory batch.");
    }

    const inventorySnapshot = await getDoc(doc(db, "inventory", inventoryId));

    if (!inventorySnapshot.exists()) {
      throw new Error("Inventory batch not found.");
    }

    const existing = inventorySnapshot.data();

    if (existing.batchId !== batchId || existing.product !== input.product) {
      throw new Error("The product and inventory batch do not match.");
    }
  } else {
    if (storageLocation.length === 0 || storageLocation.length > 100) {
      throw new Error("Enter a storage location (1–100 characters).");
    }

    // Check existing inventory records, including
    // older batches created before the key registry.
    const duplicates = await getDocs(
      query(collection(db, "inventory"), where("batchId", "==", batchId)),
    );

    if (!duplicates.empty) {
      throw new Error("This inventory batch already exists.");
    }

    const key = await getDoc(doc(db, "inventoryBatchKeys", batchId));

    if (key.exists()) {
      throw new Error("This batch ID is already reserved.");
    }
  }

  const reference = await addDoc(collection(db, "productionRecords"), {
    batchMode: input.batchMode,
    inventoryId,
    batchId,
    product: input.product,
    storageLocation: input.batchMode === "new" ? storageLocation : "",
    quantityProducedKg: grams / 1000,
    productionDate: Timestamp.fromDate(productionDate),
    notes,
    status: "pending",
    recordedBy: uid,
    createdAt: serverTimestamp(),
    isDemo: true,
  });

  // No inventory quantity is changed yet.
  return reference.id;
}

// ==========================================
// CONFIRM FINISHED PRODUCTION RECEIPT
// ==========================================

export async function confirmProductionReceipt(
  productionId: string,
): Promise<ProductionReceiptResult> {
  const uid = requireUser();

  if (!productionId.trim()) {
    throw new Error("Invalid production record.");
  }

  const productionRef = doc(db, "productionRecords", productionId);

  // A deterministic ID prevents the same production
  // from generating multiple Stock-In records.
  const movementId = `prod_${productionId}`;

  const movementRef = doc(db, "stockMovements", movementId);

  return runTransaction(
    db,
    async (transaction): Promise<ProductionReceiptResult> => {
      // All Firestore reads happen before writes.
      const productionSnapshot = await transaction.get(productionRef);

      if (!productionSnapshot.exists()) {
        throw new Error("Production record not found.");
      }

      const production = productionSnapshot.data();

      if (production.status !== "pending") {
        throw new Error(
          "This production is not pending receipt. Older records without a status must be reviewed separately.",
        );
      }

      if (
        production.batchMode !== "new" &&
        production.batchMode !== "existing"
      ) {
        throw new Error("Invalid production batch type.");
      }

      if (
        production.product !== "Cocoon" &&
        production.product !== "Raw Silk"
      ) {
        throw new Error("Invalid production product.");
      }

      const batchId = validBatchId(String(production.batchId));

      const producedGrams = validateKg(production.quantityProducedKg);

      const existingMovement = await transaction.get(movementRef);

      if (existingMovement.exists()) {
        throw new Error("This production already has a Stock-In record.");
      }

      const isNewBatch = production.batchMode === "new";

      const inventoryId = isNewBatch
        ? `prod_${productionId}`
        : String(production.inventoryId);

      if (!inventoryId) {
        throw new Error("Missing inventory batch.");
      }

      const inventoryRef = doc(db, "inventory", inventoryId);

      const inventorySnapshot = await transaction.get(inventoryRef);

      let previousGrams = 0;

      if (isNewBatch) {
        if (inventorySnapshot.exists()) {
          throw new Error(
            "This new production batch has already been registered.",
          );
        }
      } else {
        if (!inventorySnapshot.exists()) {
          throw new Error("The linked inventory batch no longer exists.");
        }

        const inventory = inventorySnapshot.data();

        if (
          inventory.batchId !== batchId ||
          inventory.product !== production.product
        ) {
          throw new Error(
            "The inventory batch has changed. Review this production before confirming.",
          );
        }

        const currentKg = inventory.quantityKg;

        if (
          typeof currentKg !== "number" ||
          !Number.isFinite(currentKg) ||
          currentKg < 0
        ) {
          throw new Error("Invalid current inventory balance.");
        }

        previousGrams = Math.round(currentKg * 1000);
      }

      let keyRef: ReturnType<typeof doc> | null = null;

      if (isNewBatch) {
        keyRef = doc(db, "inventoryBatchKeys", batchId);

        const existingKey = await transaction.get(keyRef);

        if (existingKey.exists()) {
          throw new Error(
            "This batch ID is already used by another inventory record.",
          );
        }
      }

      const newGrams = previousGrams + producedGrams;

      if (newGrams > 100000000000) {
        throw new Error("Maximum inventory quantity exceeded.");
      }

      const previousQuantityKg = previousGrams / 1000;

      const newQuantityKg = newGrams / 1000;

      // At this point all reads are complete.

      if (isNewBatch) {
        transaction.set(inventoryRef, {
          batchId,
          product: production.product,
          quantityKg: newQuantityKg,
          storageLocation: production.storageLocation,
          isDemo: true,
          createdAt: serverTimestamp(),
          createdBy: uid,
          lastUpdated: serverTimestamp(),
          updatedBy: uid,
          lastMovementId: movementId,
        });

        if (!keyRef) {
          throw new Error("Batch key unavailable.");
        }

        transaction.set(keyRef, {
          inventoryId,
          batchId,
        });
      } else {
        transaction.update(inventoryRef, {
          quantityKg: newQuantityKg,
          lastMovementId: movementId,
          lastUpdated: serverTimestamp(),
          updatedBy: uid,
        });
      }

      // Create the linked Stock-In audit entry.
      transaction.set(movementRef, {
        inventoryId,
        batchId,
        product: production.product,
        direction: "IN",
        quantityKg: producedGrams / 1000,
        previousQuantityKg,
        newQuantityKg,
        reason: "Finished production received",
        source: "production",
        productionId,
        performedBy: uid,
        createdAt: serverTimestamp(),
      });

      // Mark the production as received.
      transaction.update(productionRef, {
        status: "received",
        inventoryId,
        movementId,
        receivedAt: serverTimestamp(),
        receivedBy: uid,
      });

      return {
        inventoryId,
        movementId,
        newQuantityKg,
      };
    },
  );
}

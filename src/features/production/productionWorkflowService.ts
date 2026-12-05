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

import {
  COCOON_CLASSIFICATIONS,
  SILKWORM_CODES,
  type CocoonClassification,
  type InventoryProduct,
  type SilkwormCode,
} from "@/features/inventory/inventoryService";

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
  classification?: CocoonClassification;
  silkwormCode?: SilkwormCode;
}

export interface ProductionReceiptResult {
  inventoryId: string;
  movementId: string;
  newQuantityKg: number;
}

function validClass(value: unknown): value is CocoonClassification {
  return COCOON_CLASSIFICATIONS.some((option) => option === value);
}

function validCode(value: unknown): value is SilkwormCode {
  return SILKWORM_CODES.some((option) => option === value);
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

  let cocoonAttributes: {
    classification: CocoonClassification;
    silkwormCode: SilkwormCode;
  } | null = null;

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

    // Existing Cocoon production inherits
    // attributes from the selected Inventory batch.
    if (input.product === "Cocoon") {
      if (
        !validClass(existing.classification) ||
        !validCode(existing.silkwormCode)
      ) {
        throw new Error(
          "This Cocoon batch has no verified classification or Silkworm Code. " +
            "Verify the batch before adding production to it.",
        );
      }

      if (
        (input.classification !== undefined &&
          input.classification !== existing.classification) ||
        (input.silkwormCode !== undefined &&
          input.silkwormCode !== existing.silkwormCode)
      ) {
        throw new Error("Cocoon attributes do not match the selected batch.");
      }

      cocoonAttributes = {
        classification: existing.classification,
        silkwormCode: existing.silkwormCode,
      };
    }
  } else {
    // New production output batch.
    if (storageLocation.length === 0 || storageLocation.length > 100) {
      throw new Error("Enter a storage location (1–100 characters).");
    }

    // Check old records as well as the batch-key registry.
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

    if (input.product === "Cocoon") {
      if (!validClass(input.classification)) {
        throw new Error("Select a Cocoon classification (AA, A, B, or C).");
      }

      if (!validCode(input.silkwormCode)) {
        throw new Error("Select a Silkworm Code (SW101–SW116).");
      }

      cocoonAttributes = {
        classification: input.classification,
        silkwormCode: input.silkwormCode,
      };
    }
  }

  if (
    input.product === "Raw Silk" &&
    (input.classification !== undefined || input.silkwormCode !== undefined)
  ) {
    throw new Error("Cocoon attributes do not apply to Raw Silk production.");
  }

  // Save production as Pending.
  // Inventory quantity is NOT changed here.
  const reference = await addDoc(collection(db, "productionRecords"), {
    batchMode: input.batchMode,
    inventoryId,
    batchId,
    product: input.product,
    storageLocation: input.batchMode === "new" ? storageLocation : "",
    quantityProducedKg: grams / 1000,
    productionDate: Timestamp.fromDate(productionDate),
    notes,
    ...(cocoonAttributes ?? {}),
    status: "pending",
    recordedBy: uid,
    createdAt: serverTimestamp(),
    isDemo: false,
  });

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

  // Deterministic ID prevents duplicate receipts.
  const movementId = `prod_${productionId}`;

  const movementRef = doc(db, "stockMovements", movementId);

  return runTransaction(
    db,
    async (transaction): Promise<ProductionReceiptResult> => {
      // All transaction reads happen before writes.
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

      // Compatibility: already-pending Cocoon
      // records may not have these attributes.
      const hasClass = validClass(production.classification);

      const hasCode = validCode(production.silkwormCode);

      if (
        production.product === "Cocoon" &&
        (hasClass !== hasCode ||
          (production.classification !== undefined && !hasClass) ||
          (production.silkwormCode !== undefined && !hasCode))
      ) {
        throw new Error("Invalid Cocoon attributes on the production record.");
      }

      if (
        production.product === "Raw Silk" &&
        (production.classification !== undefined ||
          production.silkwormCode !== undefined)
      ) {
        throw new Error(
          "Raw Silk production contains unexpected Cocoon attributes.",
        );
      }

      const cocoonAttributes =
        production.product === "Cocoon" && hasClass && hasCode
          ? {
              classification: production.classification as CocoonClassification,
              silkwormCode: production.silkwormCode as SilkwormCode,
            }
          : null;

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

        // Prevent Cocoon attributes from conflicting.
        if (
          production.product === "Cocoon" &&
          cocoonAttributes &&
          (inventory.classification !== cocoonAttributes.classification ||
            inventory.silkwormCode !== cocoonAttributes.silkwormCode)
        ) {
          throw new Error(
            "The Cocoon classification or Silkworm Code no longer matches the inventory batch.",
          );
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

      // All reads complete. Begin atomic writes.
      if (isNewBatch) {
        transaction.set(inventoryRef, {
          batchId,
          product: production.product,
          quantityKg: newQuantityKg,
          storageLocation: production.storageLocation,
          // New production output batch only; existing batch origin is unchanged.
          originalSource: "production",

          ...(cocoonAttributes ?? {}),

          isDemo: false,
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

      // Linked Stock-In audit entry.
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

        ...(cocoonAttributes ?? {}),

        performedBy: uid,
        createdAt: serverTimestamp(),
      });

      // Confirm receipt only once.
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

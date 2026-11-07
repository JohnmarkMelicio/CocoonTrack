import {
    addDoc,
    collection,
    doc,
    getDoc,
    onSnapshot,
    serverTimestamp,
    Timestamp,
    type FirestoreError,
    type Unsubscribe,
} from "firebase/firestore";

import { auth, db } from "@/services/firebase/config";

import type { InventoryProduct } from "@/features/inventory/inventoryService";

// ==========================================
// PRODUCTION RECORD TYPES
// ==========================================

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
}

export interface ProductionFormInput {
  inventoryId: string;
  batchId: string;
  product: InventoryProduct;
  quantityProducedKg: number;
  productionDate: string;
  notes: string;
}

// ==========================================
// HELPER FUNCTIONS
// ==========================================

// Format a timestamp as a Philippine calendar date.
function formatProductionDate(value: unknown): string {
  if (!(value instanceof Timestamp)) {
    return "";
  }

  const date = new Date(value.toMillis() + 8 * 60 * 60 * 1000);

  return date.toISOString().slice(0, 10);
}

// Format when the production record was created.
function formatCreatedAt(value: unknown): string {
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

// Validate a date in YYYY-MM-DD format.
function parseProductionDate(dateValue: string): Date {
  const date = dateValue.trim();

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error("Production date must use YYYY-MM-DD format.");
  }

  const [year, month, day] = date.split("-").map(Number);

  const calendarCheck = new Date(Date.UTC(year, month - 1, day));

  if (
    calendarCheck.getUTCFullYear() !== year ||
    calendarCheck.getUTCMonth() !== month - 1 ||
    calendarCheck.getUTCDate() !== day
  ) {
    throw new Error("Please enter a valid production date.");
  }

  // Interpret the date as midnight in the Philippines.
  const productionDate = new Date(`${date}T00:00:00+08:00`);

  if (productionDate.getTime() > Date.now()) {
    throw new Error("Production date cannot be in the future.");
  }

  return productionDate;
}

// Validate production quantity.
function validateQuantity(quantity: number): number {
  if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 100000000) {
    throw new Error("Enter a valid production quantity greater than zero.");
  }

  const rounded = Math.round(quantity * 1000) / 1000;

  if (Math.abs(rounded - quantity) > 0.0000001) {
    throw new Error("Quantity can contain up to three decimal places.");
  }

  if (rounded <= 0) {
    throw new Error("Minimum production quantity is 0.001 kg.");
  }

  return rounded;
}

// Retrieve the currently signed-in user.
function requireAuthenticatedUser(): string {
  const user = auth.currentUser;

  if (!user) {
    throw new Error("You must be signed in to add production records.");
  }

  return user.uid;
}

// ==========================================
// FIRESTORE DOCUMENT CONVERSION
// ==========================================

function mapProductionRecord(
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

  return {
    id,
    inventoryId: data.inventoryId,
    batchId: data.batchId,
    product: data.product,
    quantityProducedKg: data.quantityProducedKg,
    productionDate: formatProductionDate(data.productionDate),
    notes: data.notes,
    recordedBy: data.recordedBy,
    createdAt: formatCreatedAt(data.createdAt),
    isDemo: data.isDemo === true,
  };
}

// ==========================================
// ADD PRODUCTION RECORD
// ==========================================

export async function addProductionRecord(
  input: ProductionFormInput,
): Promise<string> {
  const userId = requireAuthenticatedUser();

  const inventoryId = input.inventoryId.trim();
  const batchId = input.batchId.trim().toUpperCase();
  const notes = input.notes.trim();

  if (!inventoryId) {
    throw new Error("Please select an inventory batch.");
  }

  if (!/^[A-Z0-9-]{3,40}$/.test(batchId)) {
    throw new Error("Invalid batch ID.");
  }

  if (input.product !== "Cocoon" && input.product !== "Raw Silk") {
    throw new Error("Invalid product.");
  }

  if (notes.length > 300) {
    throw new Error("Notes cannot exceed 300 characters.");
  }

  const quantityProducedKg = validateQuantity(input.quantityProducedKg);

  const productionDate = parseProductionDate(input.productionDate);

  // Verify that the referenced inventory batch exists.
  const inventoryReference = doc(db, "inventory", inventoryId);

  const inventorySnapshot = await getDoc(inventoryReference);

  if (!inventorySnapshot.exists()) {
    throw new Error("The selected inventory batch does not exist.");
  }

  const inventoryData = inventorySnapshot.data();

  if (
    inventoryData.batchId !== batchId ||
    inventoryData.product !== input.product
  ) {
    throw new Error("The selected batch and product do not match.");
  }

  // Save the production record to Cloud Firestore.
  const productionReference = await addDoc(
    collection(db, "productionRecords"),
    {
      inventoryId,
      batchId,
      product: input.product,
      quantityProducedKg,
      productionDate: Timestamp.fromDate(productionDate),
      notes,
      recordedBy: userId,
      createdAt: serverTimestamp(),
      isDemo: true,
    },
  );

  // Only the production record is created.
  // Inventory quantities are not changed here.

  return productionReference.id;
}

// ==========================================
// LISTEN TO ALL PRODUCTION RECORDS
// ==========================================

export function subscribeToProductionRecords(
  onData: (records: ProductionRecord[]) => void,
  onError: (error: FirestoreError) => void,
): Unsubscribe {
  const productionReference = collection(db, "productionRecords");

  return onSnapshot(
    productionReference,
    (snapshot) => {
      const records: ProductionRecord[] = [];

      snapshot.forEach((document) => {
        const record = mapProductionRecord(document.id, document.data());

        if (record) {
          records.push(record);
        }
      });

      // Most recent production dates appear first.
      records.sort((a, b) => b.productionDate.localeCompare(a.productionDate));

      onData(records);
    },
    onError,
  );
}

// ==========================================
// LISTEN TO ONE PRODUCTION RECORD
// ==========================================

export function subscribeToProductionRecord(
  recordId: string,
  onData: (record: ProductionRecord | null) => void,
  onError: (error: FirestoreError) => void,
): Unsubscribe {
  const productionReference = doc(db, "productionRecords", recordId);

  return onSnapshot(
    productionReference,
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(null);
        return;
      }

      const record = mapProductionRecord(snapshot.id, snapshot.data());

      onData(record);
    },
    onError,
  );
}

import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  where,
  type DocumentData,
  type DocumentSnapshot,
  type FirestoreError,
  type Unsubscribe,
} from "firebase/firestore";

import { auth, db } from "@/services/firebase/config";

export type InventoryProduct = "Cocoon" | "Raw Silk";

export interface InventoryRecord {
  id: string;
  batchId: string;
  product: InventoryProduct;
  quantityKg: number;
  storageLocation: string;
  lastUpdated: string;
  isDemo: boolean;
}

export interface InventoryFormInput {
  batchId: string;
  product: InventoryProduct;
  quantityKg: number;
  storageLocation: string;
}

// Normalize batch identifiers.
function normalizeBatchId(value: string): string {
  return value.trim().toUpperCase();
}

// Validate values before sending them to Firestore.
function validateInput(input: InventoryFormInput) {
  const batchId = normalizeBatchId(input.batchId);
  const storageLocation = input.storageLocation.trim();

  if (!/^[A-Z0-9-]{3,40}$/.test(batchId)) {
    throw new Error(
      "Batch ID must be 3–40 characters using letters, numbers, or hyphens.",
    );
  }

  if (input.product !== "Cocoon" && input.product !== "Raw Silk") {
    throw new Error("Select a valid product.");
  }

  if (
    !Number.isFinite(input.quantityKg) ||
    input.quantityKg <= 0 ||
    input.quantityKg > 100000000
  ) {
    throw new Error("Enter a valid initial quantity greater than zero.");
  }

  if (storageLocation.length === 0 || storageLocation.length > 100) {
    throw new Error("Storage location must contain 1–100 characters.");
  }

  return {
    batchId,
    product: input.product,
    quantityKg: input.quantityKg,
    storageLocation,
  };
}

function requireUserId(): string {
  const user = auth.currentUser;

  if (!user) {
    throw new Error("Your session has expired. Please sign in again.");
  }

  return user.uid;
}

// Display Firestore timestamps.
function formatDate(value: unknown): string {
  if (!(value instanceof Timestamp)) {
    return "Not recorded";
  }

  return value.toDate().toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

// Convert Firestore data into a typed inventory record.
function mapInventoryDocument(
  snapshot: DocumentSnapshot<DocumentData>,
): InventoryRecord | null {
  if (!snapshot.exists()) {
    return null;
  }

  const data = snapshot.data();

  if (
    typeof data.batchId !== "string" ||
    (data.product !== "Cocoon" && data.product !== "Raw Silk") ||
    typeof data.quantityKg !== "number" ||
    !Number.isFinite(data.quantityKg) ||
    data.quantityKg < 0 ||
    typeof data.storageLocation !== "string"
  ) {
    console.warn("Invalid inventory record:", snapshot.id);

    return null;
  }

  return {
    id: snapshot.id,
    batchId: data.batchId,
    product: data.product,
    quantityKg: data.quantityKg,
    storageLocation: data.storageLocation,
    lastUpdated: formatDate(data.lastUpdated),
    isDemo: data.isDemo === true,
  };
}

// Real-time inventory list.
export function subscribeToInventory(
  onData: (records: InventoryRecord[]) => void,
  onError: (error: FirestoreError) => void,
): Unsubscribe {
  return onSnapshot(
    collection(db, "inventory"),
    (snapshot) => {
      const records: InventoryRecord[] = [];

      snapshot.forEach((document) => {
        const item = mapInventoryDocument(document);

        if (item) {
          records.push(item);
        }
      });

      records.sort((a, b) => a.batchId.localeCompare(b.batchId));

      onData(records);
    },
    onError,
  );
}

// Real-time single inventory record.
export function subscribeToInventoryRecord(
  id: string,
  onData: (record: InventoryRecord | null) => void,
  onError: (error: FirestoreError) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, "inventory", id),
    (snapshot) => {
      onData(mapInventoryDocument(snapshot));
    },
    onError,
  );
}

// Determine whether the signed-in user can manage inventory.
export function subscribeToInventoryAdmin(
  uid: string,
  onChange: (allowed: boolean) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, "users", uid),
    (snapshot) => {
      const data = snapshot.data();

      onChange(data?.active === true && data?.role === "admin");
    },
    (error) => {
      console.error("Inventory permissions error:", error);
      onChange(false);
    },
  );
}

// Check existing records, including older test records.
async function batchExists(
  batchId: string,
  excludeId?: string,
): Promise<boolean> {
  const result = await getDocs(
    query(collection(db, "inventory"), where("batchId", "==", batchId)),
  );

  return result.docs.some((document) => document.id !== excludeId);
}

// ADD INVENTORY
export async function addInventory(input: InventoryFormInput): Promise<string> {
  const uid = requireUserId();
  const values = validateInput(input);

  // Also checks the original INV-001 sample record.
  if (await batchExists(values.batchId)) {
    throw new Error("This batch ID already exists.");
  }

  const recordRef = doc(collection(db, "inventory"));

  const keyRef = doc(db, "inventoryBatchKeys", values.batchId);

  await runTransaction(db, async (transaction) => {
    const existingKey = await transaction.get(keyRef);

    if (existingKey.exists()) {
      throw new Error("This batch ID already exists.");
    }

    // Reserve the batch ID and create inventory atomically.
    transaction.set(keyRef, {
      inventoryId: recordRef.id,
      batchId: values.batchId,
    });

    transaction.set(recordRef, {
      batchId: values.batchId,
      product: values.product,
      quantityKg: values.quantityKg,
      storageLocation: values.storageLocation,
      isDemo: true,
      createdAt: serverTimestamp(),
      createdBy: uid,
      lastUpdated: serverTimestamp(),
      updatedBy: uid,
    });
  });

  return recordRef.id;
}

// EDIT INVENTORY
// Product and quantity are intentionally not editable.
export async function editInventory(
  id: string,
  input: Pick<InventoryFormInput, "batchId" | "storageLocation">,
): Promise<void> {
  const uid = requireUserId();

  const batchId = normalizeBatchId(input.batchId);
  const storageLocation = input.storageLocation.trim();

  if (!/^[A-Z0-9-]{3,40}$/.test(batchId)) {
    throw new Error("Enter a valid batch ID.");
  }

  if (storageLocation.length === 0 || storageLocation.length > 100) {
    throw new Error("Enter a valid storage location.");
  }

  if (await batchExists(batchId, id)) {
    throw new Error("This batch ID already exists.");
  }

  const recordRef = doc(db, "inventory", id);

  await runTransaction(db, async (transaction) => {
    // All transaction reads happen before writes.
    const currentRecord = await transaction.get(recordRef);

    if (!currentRecord.exists()) {
      throw new Error("Inventory record not found.");
    }

    const oldBatchId = normalizeBatchId(String(currentRecord.data().batchId));

    const newKeyRef = doc(db, "inventoryBatchKeys", batchId);

    const newKey = await transaction.get(newKeyRef);

    let oldKeyRef = newKeyRef;
    let oldKey = newKey;

    if (oldBatchId !== batchId) {
      oldKeyRef = doc(db, "inventoryBatchKeys", oldBatchId);

      oldKey = await transaction.get(oldKeyRef);
    }

    if (newKey.exists() && newKey.data().inventoryId !== id) {
      throw new Error("This batch ID already exists.");
    }

    // Reserve the new batch ID if it is not registered.
    if (!newKey.exists()) {
      transaction.set(newKeyRef, {
        inventoryId: id,
        batchId,
      });
    }

    // Release the previous batch ID when renamed.
    if (
      oldBatchId !== batchId &&
      oldKey.exists() &&
      oldKey.data().inventoryId === id
    ) {
      transaction.delete(oldKeyRef);
    }

    // Never update product or stock quantity here.
    transaction.update(recordRef, {
      batchId,
      storageLocation,
      lastUpdated: serverTimestamp(),
      updatedBy: uid,
    });
  });
}

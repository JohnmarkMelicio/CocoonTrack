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

export const COCOON_CLASSIFICATIONS = ["AA", "A", "B", "C"] as const;

export type CocoonClassification = (typeof COCOON_CLASSIFICATIONS)[number];

export const SILKWORM_CODES = [
  "SW101",
  "SW102",
  "SW103",
  "SW104",
  "SW105",
  "SW106",
  "SW107",
  "SW108",
  "SW109",
  "SW110",
  "SW111",
  "SW112",
  "SW113",
  "SW114",
  "SW115",
  "SW116",
] as const;

export type SilkwormCode = (typeof SILKWORM_CODES)[number];

export type OriginalInventorySource =
  | "inventory"
  | "production"
  | "stock_movements"
  | "farmer_purchase";

// Permanent batch creation source, distinct from each later Stock Movement.
export function inventoryOriginLabel(source: OriginalInventorySource): string {
  switch (source) {
    case "inventory":
      return "From Inventory";
    case "production":
      return "From Production";
    case "stock_movements":
      return "From Stock Movements";
    case "farmer_purchase":
      return "From Farmer Purchase";
  }
}

function readOriginalSource(
  value: unknown,
): OriginalInventorySource | undefined {
  if (
    value === "inventory" ||
    value === "production" ||
    value === "stock_movements" ||
    value === "farmer_purchase"
  )
    return value;
  return undefined;
}

export interface InventoryRecord {
  id: string;
  batchId: string;
  product: InventoryProduct;
  quantityKg: number;
  storageLocation: string;
  lastUpdated: string;

  // Read-only registration timestamp for monthly record filtering.
  createdAtMillis?: number;

  isDemo: boolean;
  originalSource?: OriginalInventorySource;

  // Optional because existing inventory records
  // may not contain Cocoon attributes.
  classification?: CocoonClassification;
  silkwormCode?: SilkwormCode;
}

export interface InventoryFormInput {
  batchId: string;
  product: InventoryProduct;
  quantityKg: number;
  storageLocation: string;

  classification?: CocoonClassification;
  silkwormCode?: SilkwormCode;
}

function isCocoonClassification(value: unknown): value is CocoonClassification {
  return COCOON_CLASSIFICATIONS.some((option) => option === value);
}

function isSilkwormCode(value: unknown): value is SilkwormCode {
  return SILKWORM_CODES.some((option) => option === value);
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

  // Require Cocoon classification and Silkworm Code
  // only when registering Cocoon opening stock.
  if (input.product === "Cocoon") {
    if (!isCocoonClassification(input.classification)) {
      throw new Error("Select a valid Cocoon classification (AA, A, B or C).");
    }

    if (!isSilkwormCode(input.silkwormCode)) {
      throw new Error("Select a valid Silkworm Code (SW101–SW116).");
    }
  } else if (
    input.classification !== undefined ||
    input.silkwormCode !== undefined
  ) {
    throw new Error(
      "Cocoon classification and Silkworm Code do not apply to Raw Silk.",
    );
  }

  return {
    batchId,
    product: input.product,
    quantityKg: input.quantityKg,
    storageLocation,

    ...(input.product === "Cocoon"
      ? {
          classification: input.classification as CocoonClassification,
          silkwormCode: input.silkwormCode as SilkwormCode,
        }
      : {}),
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

    createdAtMillis:
      data.createdAt instanceof Timestamp
        ? data.createdAt.toMillis()
        : undefined,

    isDemo: data.isDemo === true,
    originalSource: readOriginalSource(data.originalSource),

    // Older inventory records remain readable.
    classification:
      data.product === "Cocoon" && isCocoonClassification(data.classification)
        ? data.classification
        : undefined,

    silkwormCode:
      data.product === "Cocoon" && isSilkwormCode(data.silkwormCode)
        ? data.silkwormCode
        : undefined,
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
      // Keep the actual Firestore timestamp for sorting.
      // InventoryRecord.lastUpdated is a date-only display string,
      // so comparing it would lose the time of day.
      const records: { item: InventoryRecord; updatedAtMs: number }[] = [];

      snapshot.forEach((document) => {
        const item = mapInventoryDocument(document);

        if (item) {
          const data = document.data();
          const updatedAtMs =
            data.lastUpdated instanceof Timestamp
              ? data.lastUpdated.toMillis()
              : data.createdAt instanceof Timestamp
                ? data.createdAt.toMillis()
                : 0;

          records.push({ item, updatedAtMs });
        }
      });

      // Most recently created/updated inventory appears at the top.
      // Stable Batch ID/record ID tie-breakers keep the order predictable.
      records.sort(
        (a, b) =>
          b.updatedAtMs - a.updatedAtMs ||
          a.item.batchId.localeCompare(b.item.batchId) ||
          a.item.id.localeCompare(b.item.id),
      );

      onData(records.map(({ item }) => item));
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

// Determine whether the signed-in user can
// manage inventory.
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

// Check existing records, including
// older test records.
async function batchExists(
  batchId: string,
  excludeId?: string,
): Promise<boolean> {
  const result = await getDocs(
    query(collection(db, "inventory"), where("batchId", "==", batchId)),
  );

  return result.docs.some((document) => document.id !== excludeId);
}

// =====================================
// ADD INVENTORY
// =====================================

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

    // Reserve the batch ID and create
    // inventory atomically.
    transaction.set(keyRef, {
      inventoryId: recordRef.id,
      batchId: values.batchId,
    });

    transaction.set(recordRef, {
      batchId: values.batchId,
      product: values.product,
      quantityKg: values.quantityKg,
      storageLocation: values.storageLocation,

      // Only Cocoon opening stock contains
      // these two additional attributes.
      ...(values.product === "Cocoon"
        ? {
            classification: values.classification,
            silkwormCode: values.silkwormCode,
          }
        : {}),

      // Permanent origin. Existing movements must never overwrite this field.
      originalSource: "inventory",

      // Preserve the existing opening-stock marker.
      isDemo: false,
      createdAt: serverTimestamp(),
      createdBy: uid,
      lastUpdated: serverTimestamp(),
      updatedBy: uid,
    });
  });

  return recordRef.id;
}

// =====================================
// EDIT INVENTORY
// =====================================

// Product, quantity, classification, and Silkworm Code
// are intentionally not editable through this method.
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

    // Reserve the new batch ID if needed.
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

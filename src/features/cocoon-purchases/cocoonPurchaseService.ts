import {
  collection,
  doc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  where,
} from "firebase/firestore";

import { auth, db } from "@/services/firebase/config";

export type CocoonClass = "AA" | "A" | "B" | "C";

export type SilkwormCode =
  | "SW101"
  | "SW102"
  | "SW103"
  | "SW104"
  | "SW105"
  | "SW106"
  | "SW107"
  | "SW108"
  | "SW109"
  | "SW110"
  | "SW111"
  | "SW112"
  | "SW113"
  | "SW114"
  | "SW115"
  | "SW116";

export interface CocoonPurchaseLineInput {
  batchId: string;
  storageLocation: string;
  classification: CocoonClass;
  silkwormCode: SilkwormCode;
  quantityKg: number;
}

export interface CocoonPurchaseInput {
  requestId: string;
  farmerId: string;
  purchaseDate: string;
  lines: CocoonPurchaseLineInput[];
}

// Generate once per purchase submission.
// Retain this ID when retrying after an uncertain response.
export function newPurchaseRequestId(): string {
  return doc(collection(db, "cocoonPurchases")).id;
}

function roundKg(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function validate(input: CocoonPurchaseInput) {
  if (!/^[A-Za-z0-9]{20}$/.test(input.requestId)) {
    throw new Error("Invalid purchase request identifier.");
  }

  if (!input.farmerId) {
    throw new Error("Select a registered farmer.");
  }

  const timestamp = Date.parse(`${input.purchaseDate}T00:00:00+08:00`);

  const normalizedDate = Number.isFinite(timestamp)
    ? new Date(timestamp + 8 * 60 * 60 * 1000).toISOString().slice(0, 10)
    : "";

  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(input.purchaseDate) ||
    normalizedDate !== input.purchaseDate
  ) {
    throw new Error("Enter a valid purchase date (YYYY-MM-DD).");
  }

  const localToday = new Date(Date.now() + 8 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

  if (input.purchaseDate > localToday) {
    throw new Error("Purchase date cannot be in the future.");
  }

  // Initial bounded transaction size for Security Rules validation.
  if (
    !Array.isArray(input.lines) ||
    input.lines.length < 1 ||
    input.lines.length > 3
  ) {
    throw new Error("Record 1 to 3 purchase lines per transaction.");
  }

  const usedIds = new Set<string>();

  const lines = input.lines.map((line, index) => {
    const batchId = line.batchId.trim().toUpperCase();
    const storageLocation = line.storageLocation.trim();

    if (!/^[A-Z0-9-]{3,40}$/.test(batchId)) {
      throw new Error(`Invalid batch ID in line ${index + 1}.`);
    }

    if (usedIds.has(batchId)) {
      throw new Error("Each purchase line needs a different batch ID.");
    }

    usedIds.add(batchId);

    if (storageLocation.length < 1 || storageLocation.length > 100) {
      throw new Error(`Enter a storage location for line ${index + 1}.`);
    }

    if (!["AA", "A", "B", "C"].includes(line.classification)) {
      throw new Error(`Select a classification for line ${index + 1}.`);
    }

    if (!/^SW10[1-9]$|^SW11[0-6]$/.test(line.silkwormCode)) {
      throw new Error(`Select a Silkworm Code for line ${index + 1}.`);
    }

    const quantityKg = roundKg(line.quantityKg);

    if (
      !Number.isFinite(line.quantityKg) ||
      line.quantityKg < 0.001 ||
      line.quantityKg > 100000000 ||
      Math.abs(line.quantityKg - quantityKg) > 0.0000001
    ) {
      throw new Error(
        `Enter a valid quantity (up to 3 decimal places) in line ${index + 1}.`,
      );
    }

    return {
      ...line,
      batchId,
      storageLocation,
      quantityKg,
    };
  });

  return {
    ...input,
    lines,
  };
}

// Creates the complete purchase and corresponding Cocoon
// inventory batches and Stock-In movements atomically.
export async function recordCocoonPurchase(
  input: CocoonPurchaseInput,
): Promise<string> {
  const uid = auth.currentUser?.uid;

  if (!uid) {
    throw new Error("Please sign in again.");
  }

  const values = validate(input);

  const purchaseRef = doc(db, "cocoonPurchases", values.requestId);

  const farmerRef = doc(db, "farmers", values.farmerId);

  // Detect older inventory batches that might not have
  // inventoryBatchKeys registry documents.
  for (const [index, line] of values.lines.entries()) {
    const oldBatches = await getDocs(
      query(collection(db, "inventory"), where("batchId", "==", line.batchId)),
    );

    const ownExpectedId = `farmp_${values.requestId}_${index}`;

    if (oldBatches.docs.some((existing) => existing.id !== ownExpectedId)) {
      throw new Error(`Batch ${line.batchId} already exists.`);
    }
  }

  const refs = values.lines.map((line, index) => ({
    line,
    index,
    inventoryRef: doc(db, "inventory", `farmp_${values.requestId}_${index}`),
    movementRef: doc(
      db,
      "stockMovements",
      `farmp_${values.requestId}_${index}`,
    ),
    keyRef: doc(db, "inventoryBatchKeys", line.batchId),
  }));

  await runTransaction(db, async (transaction) => {
    // Complete all reads before writing.
    const prior = await transaction.get(purchaseRef);

    if (prior.exists()) {
      const previous = prior.data();

      if (
        previous.recordedBy !== uid ||
        previous.farmerId !== values.farmerId ||
        previous.purchaseDate !== values.purchaseDate ||
        !Array.isArray(previous.lines) ||
        previous.lines.length !== values.lines.length ||
        values.lines.some(
          (line, i) =>
            previous.lines[i]?.batchId !== line.batchId ||
            previous.lines[i]?.quantityKg !== line.quantityKg ||
            previous.lines[i]?.classification !== line.classification ||
            previous.lines[i]?.silkwormCode !== line.silkwormCode ||
            previous.lines[i]?.storageLocation !== line.storageLocation,
        )
      ) {
        throw new Error(
          "This purchase request has already been used for different details.",
        );
      }

      // Previously completed. Do not write inventory twice.
      return;
    }

    const farmerSnap = await transaction.get(farmerRef);

    if (!farmerSnap.exists() || farmerSnap.data().status !== "active") {
      throw new Error("Selected farmer does not exist or is inactive.");
    }

    const farmerNameSnapshot = String(farmerSnap.data().farmerName ?? "");

    const keySnaps = [];

    for (const item of refs) {
      keySnaps.push(await transaction.get(item.keyRef));
    }

    if (keySnaps.some((snapshot) => snapshot.exists())) {
      throw new Error("One of the purchase batch IDs is already registered.");
    }

    const storedLines = refs.map(
      ({ line, index, inventoryRef, movementRef }) => ({
        lineIndex: index,
        batchId: line.batchId,
        storageLocation: line.storageLocation,
        inventoryId: inventoryRef.id,
        movementId: movementRef.id,
        classification: line.classification,
        silkwormCode: line.silkwormCode,
        quantityKg: line.quantityKg,
      }),
    );

    for (const { line, index, inventoryRef, movementRef, keyRef } of refs) {
      transaction.set(inventoryRef, {
        batchId: line.batchId,
        product: "Cocoon",
        quantityKg: line.quantityKg,
        storageLocation: line.storageLocation,
        originalSource: "farmer_purchase",
        classification: line.classification,
        silkwormCode: line.silkwormCode,
        isDemo: false,
        createdAt: serverTimestamp(),
        createdBy: uid,
        lastUpdated: serverTimestamp(),
        updatedBy: uid,
        lastMovementId: movementRef.id,
      });

      transaction.set(keyRef, {
        inventoryId: inventoryRef.id,
        batchId: line.batchId,
      });

      transaction.set(movementRef, {
        inventoryId: inventoryRef.id,
        batchId: line.batchId,
        product: "Cocoon",
        direction: "IN",
        quantityKg: line.quantityKg,
        previousQuantityKg: 0,
        newQuantityKg: line.quantityKg,
        reason: `Farmer purchase - ${farmerNameSnapshot}`.slice(0, 160),
        performedBy: uid,
        createdAt: serverTimestamp(),
        source: "farmer_purchase",
        purchaseId: values.requestId,
        lineIndex: index,
        farmerId: values.farmerId,
        classification: line.classification,
        silkwormCode: line.silkwormCode,
      });
    }

    transaction.set(purchaseRef, {
      purchaseId: values.requestId,
      source: "farmer_purchase",
      farmerId: values.farmerId,
      farmerNameSnapshot,
      purchaseDate: values.purchaseDate,
      lines: storedLines,
      recordedBy: uid,
      createdAt: serverTimestamp(),
    });
  });

  return values.requestId;
}

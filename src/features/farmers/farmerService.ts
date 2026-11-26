import {
    collection,
    doc,
    onSnapshot,
    serverTimestamp,
    setDoc,
    Timestamp,
    updateDoc,
    type FirestoreError,
    type Unsubscribe,
} from "firebase/firestore";

import { auth, db } from "@/services/firebase/config";

export type FarmerStatus = "active" | "inactive";

export interface FarmerRecord {
  id: string;
  farmerName: string;
  contactNumber: string;
  location: string;
  status: FarmerStatus;
  registeredAt: string;
}

export interface FarmerInput {
  farmerName: string;
  contactNumber: string;
  location: string;
}

function userId(): string {
  const uid = auth.currentUser?.uid;

  if (!uid) {
    throw new Error("Please sign in again.");
  }

  return uid;
}

function cleanedInput(input: FarmerInput): FarmerInput {
  const farmerName = input.farmerName.trim().replace(/\s+/g, " ");

  const contactNumber = input.contactNumber.trim();
  const location = input.location.trim();

  if (farmerName.length < 2 || farmerName.length > 80) {
    throw new Error("Farmer name must contain 2–80 characters.");
  }

  if (contactNumber.length > 30 || location.length > 160) {
    throw new Error("Contact number or location is too long.");
  }

  return {
    farmerName,
    contactNumber,
    location,
  };
}

// Subscribe to registered farmers in real time.
export function subscribeToFarmers(
  onData: (farmers: FarmerRecord[]) => void,
  onError: (error: FirestoreError) => void,
): Unsubscribe {
  return onSnapshot(
    collection(db, "farmers"),
    (snapshot) => {
      const farmers: FarmerRecord[] = [];

      snapshot.forEach((item) => {
        const value = item.data();

        if (typeof value.farmerName !== "string") {
          return;
        }

        if (value.status !== "active" && value.status !== "inactive") {
          return;
        }

        farmers.push({
          id: item.id,
          farmerName: value.farmerName,
          contactNumber:
            typeof value.contactNumber === "string" ? value.contactNumber : "",
          location: typeof value.location === "string" ? value.location : "",
          status: value.status,
          registeredAt:
            value.createdAt instanceof Timestamp
              ? value.createdAt.toDate().toLocaleDateString("en-PH")
              : "Pending",
        });
      });

      farmers.sort((a, b) => a.farmerName.localeCompare(b.farmerName));

      onData(farmers);
    },
    onError,
  );
}

// The Firestore document ID is the farmer's unique ID.
export async function createFarmer(input: FarmerInput): Promise<string> {
  const uid = userId();
  const values = cleanedInput(input);

  const ref = doc(collection(db, "farmers"));

  await setDoc(ref, {
    farmerId: ref.id,
    ...values,
    status: "active",
    createdBy: uid,
    updatedBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  return ref.id;
}

// Update farmer information without changing their identity.
export async function updateFarmer(
  id: string,
  input: FarmerInput & {
    status: FarmerStatus;
  },
): Promise<void> {
  const uid = userId();

  if (!id) {
    throw new Error("Select a farmer.");
  }

  if (input.status !== "active" && input.status !== "inactive") {
    throw new Error("Select a valid farmer status.");
  }

  const values = cleanedInput(input);

  await updateDoc(doc(db, "farmers", id), {
    ...values,
    status: input.status,
    updatedAt: serverTimestamp(),
    updatedBy: uid,
  });
}

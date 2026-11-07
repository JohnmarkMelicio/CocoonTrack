import {
    collection,
    doc,
    onSnapshot,
    runTransaction,
    serverTimestamp,
    Timestamp,
    type DocumentData,
    type FirestoreError,
    type Unsubscribe,
} from "firebase/firestore";

import { auth, db } from "@/services/firebase/config";

// ==========================================
// PERSONNEL TYPES
// ==========================================

export type PersonnelRole = "admin" | "staff";

export interface PersonnelProfile {
  uid: string;
  displayName: string;
  email: string;
  role: PersonnelRole;
  active: boolean;
  createdAt: string;
}

export interface CreateStaffInput {
  uid: string;
  displayName: string;
  email: string;
  active: boolean;
}

export interface UpdateStaffInput {
  displayName: string;
  active: boolean;
}

// ==========================================
// VALIDATION HELPERS
// ==========================================

function requireAuthenticatedUser(): string {
  const user = auth.currentUser;

  if (!user) {
    throw new Error("Your session has expired. Please sign in again.");
  }

  return user.uid;
}

function validateUid(value: string): string {
  const uid = value.trim();

  if (uid.length === 0 || uid.length > 128) {
    throw new Error("Enter a valid Firebase Authentication UID.");
  }

  return uid;
}

function validateName(value: string): string {
  const name = value.trim();

  if (name.length < 2 || name.length > 80) {
    throw new Error("Personnel name must contain 2 to 80 characters.");
  }

  return name;
}

function validateEmail(value: string): string {
  const email = value.trim().toLowerCase();

  if (
    email.length < 5 ||
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    throw new Error("Enter a valid email address.");
  }

  return email;
}

// ==========================================
// FIRESTORE HELPERS
// ==========================================

function formatDate(value: unknown): string {
  if (!(value instanceof Timestamp)) {
    return "Not recorded";
  }

  return value.toDate().toLocaleDateString("en-PH", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

function mapPersonnelProfile(
  uid: string,
  data: DocumentData,
): PersonnelProfile | null {
  if (data.role !== "admin" && data.role !== "staff") {
    return null;
  }

  return {
    uid,
    displayName:
      typeof data.displayName === "string"
        ? data.displayName
        : "Unnamed personnel",

    email: typeof data.email === "string" ? data.email : "",

    role: data.role,
    active: data.active === true,
    createdAt: formatDate(data.createdAt),
  };
}

// ==========================================
// REAL-TIME STAFF DIRECTORY
// ==========================================

// Only administrators may list all user profiles.
export function subscribeToPersonnel(
  onData: (personnel: PersonnelProfile[]) => void,
  onError: (error: FirestoreError) => void,
): Unsubscribe {
  return onSnapshot(
    collection(db, "users"),

    (snapshot) => {
      const personnel: PersonnelProfile[] = [];

      snapshot.forEach((document) => {
        const profile = mapPersonnelProfile(document.id, document.data());

        if (profile) {
          personnel.push(profile);
        }
      });

      // Display administrators first, then sort by name.
      personnel.sort((a, b) => {
        if (a.role !== b.role) {
          return a.role === "admin" ? -1 : 1;
        }

        return a.displayName.localeCompare(b.displayName);
      });

      onData(personnel);
    },

    onError,
  );
}

// ==========================================
// CREATE STAFF PROFILE
// ==========================================

// An Authentication account must already exist.
// This function only creates its Firestore profile.
export async function createStaffProfile(
  input: CreateStaffInput,
): Promise<void> {
  const adminUid = requireAuthenticatedUser();

  const uid = validateUid(input.uid);
  const displayName = validateName(input.displayName);
  const email = validateEmail(input.email);

  const staffReference = doc(db, "users", uid);

  await runTransaction(db, async (transaction) => {
    const existingProfile = await transaction.get(staffReference);

    if (existingProfile.exists()) {
      throw new Error("This personnel profile already exists.");
    }

    transaction.set(staffReference, {
      displayName,
      email,
      role: "staff",
      active: input.active,

      createdAt: serverTimestamp(),
      createdBy: adminUid,

      updatedAt: serverTimestamp(),
      updatedBy: adminUid,
    });
  });
}

// ==========================================
// UPDATE STAFF PROFILE
// ==========================================

export async function updateStaffProfile(
  uid: string,
  input: UpdateStaffInput,
): Promise<void> {
  const adminUid = requireAuthenticatedUser();

  const staffUid = validateUid(uid);
  const displayName = validateName(input.displayName);

  if (staffUid === adminUid) {
    throw new Error("You cannot modify your own administrator profile here.");
  }

  const staffReference = doc(db, "users", staffUid);

  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(staffReference);

    if (!snapshot.exists()) {
      throw new Error("Personnel profile not found.");
    }

    if (snapshot.data().role !== "staff") {
      throw new Error("Administrator profiles cannot be edited here.");
    }

    transaction.update(staffReference, {
      displayName,
      active: input.active,

      updatedAt: serverTimestamp(),
      updatedBy: adminUid,
    });
  });
}

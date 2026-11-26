import * as Crypto from "expo-crypto";

import { deleteApp, initializeApp } from "firebase/app";

import {
  createUserWithEmailAndPassword,
  initializeAuth,
  inMemoryPersistence,
  sendPasswordResetEmail,
  signOut,
} from "firebase/auth";

import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  type DocumentData,
  type FirestoreError,
  type Unsubscribe,
} from "firebase/firestore";

import { auth, db } from "@/services/firebase/config";

// ==========================================
// PERSONNEL TYPES
// ==========================================

// Retained for compatibility with existing
// Staff Management and other imports.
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

// NEW: No password or manually entered UID.
export interface CreateAdminAccountInput {
  displayName: string;
  email: string;
}

export interface CreatedAdminAccount {
  uid: string;
  displayName: string;
  email: string;
  setupEmailSent: boolean;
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
// REAL-TIME PERSONNEL DIRECTORY
// ==========================================

// Preserve the existing subscription.
// Admin Management can filter role === "admin".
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
// EXISTING STAFF PROFILE FUNCTIONS
// ==========================================

// Retained so older imports do not break.
// This creates only a Firestore Staff profile.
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

// Retained for existing imports.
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

// ==========================================
// CREATE ADMINISTRATOR ACCOUNT — FREE
// ==========================================

// Creates a Firebase Authentication account,
// saves its Administrator profile,
// then requests a password-setup email.
//
// No Cloud Functions or Firebase UID input.
// The existing administrator stays signed in.
export async function createAdminAccount(
  input: CreateAdminAccountInput,
): Promise<CreatedAdminAccount> {
  const callerUid = requireAuthenticatedUser();

  const displayName = validateName(input.displayName);

  const email = validateEmail(input.email);

  // Check the currently signed-in administrator.
  // Firestore Security Rules must ALSO enforce
  // administrator-only profile creation.
  const callerSnapshot = await getDoc(doc(db, "users", callerUid));

  if (
    !callerSnapshot.exists() ||
    callerSnapshot.data().role !== "admin" ||
    callerSnapshot.data().active !== true
  ) {
    throw new Error("Only active administrators can create accounts.");
  }

  // Generate a strong random temporary password.
  // Never display, log, store, or email this password.
  const randomBytes = Crypto.getRandomBytes(32);

  const randomHex = Array.from(randomBytes, (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");

  const temporaryPassword = `${randomHex}Aa1!`;

  // Secondary Firebase app:
  // Creating the new user must not replace
  // the currently signed-in administrator.
  const secondaryApp = initializeApp(
    auth.app.options,
    `cocoontrack-admin-${randomHex.slice(0, 24)}`,
  );

  const secondaryAuth = initializeAuth(secondaryApp, {
    persistence: inMemoryPersistence,
  });

  let createdUid = "";
  let profileSaved = false;

  try {
    // STEP A: Create Firebase Authentication user.
    const credential = await createUserWithEmailAndPassword(
      secondaryAuth,
      email,
      temporaryPassword,
    );

    createdUid = credential.user.uid;

    // STEP B: Create matching Firestore profile.
    // Use the original PRIMARY administrator
    // session, not the secondary account.
    await setDoc(doc(db, "users", createdUid), {
      displayName,
      email,
      role: "admin",
      active: true,

      createdAt: serverTimestamp(),
      createdBy: callerUid,

      updatedAt: serverTimestamp(),
      updatedBy: callerUid,
    });

    profileSaved = true;

    // STEP C: Request Firebase password-reset email.
    // The recipient uses it to choose a password.
    let setupEmailSent = false;

    try {
      await sendPasswordResetEmail(secondaryAuth, email);

      setupEmailSent = true;
    } catch (mailError) {
      console.warn(
        "Administrator password-setup email request failed:",
        mailError,
      );
    }

    return {
      uid: createdUid,
      displayName,
      email,
      setupEmailSent,
    };
  } catch (error: unknown) {
    // Auth and Firestore are separate operations.
    // If the profile write failed, inspect Firebase
    // before retrying to avoid duplicate accounts.
    if (createdUid && !profileSaved) {
      throw new Error(
        "Firebase Authentication created the login, " +
          "but the administrator profile was not confirmed. " +
          "Do not retry with the same email yet. " +
          `Check Authentication and Firestore for UID ${createdUid}.`,
      );
    }

    throw error;
  } finally {
    // Clean up the secondary account session only.
    try {
      await signOut(secondaryAuth);
    } catch (cleanupError) {
      console.warn("Secondary account sign-out failed:", cleanupError);
    }

    try {
      await deleteApp(secondaryApp);
    } catch (cleanupError) {
      console.warn("Secondary Firebase app cleanup failed:", cleanupError);
    }
  }
}

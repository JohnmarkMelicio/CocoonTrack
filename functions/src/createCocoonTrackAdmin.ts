import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import * as logger from "firebase-functions/logger";
import { HttpsError, onCall } from "firebase-functions/v2/https";

initializeApp();

export const createCocoonTrackAdmin = onCall(
  { region: "asia-southeast1" },
  async (request) => {
    const callerUid = request.auth?.uid;

    if (!callerUid) {
      throw new HttpsError(
        "unauthenticated",
        "Please sign in as an administrator.",
      );
    }

    // Server-side permission check.
    // Never trust a role supplied by the Android app.
    const callerProfile = await getFirestore()
      .collection("users")
      .doc(callerUid)
      .get();

    if (
      callerProfile.data()?.role !== "admin" ||
      callerProfile.data()?.active !== true
    ) {
      throw new HttpsError(
        "permission-denied",
        "Only active administrators can create administrator accounts.",
      );
    }

    const input = request.data;

    if (!input || typeof input !== "object") {
      throw new HttpsError("invalid-argument", "Invalid account information.");
    }

    const displayName =
      typeof input.displayName === "string" ? input.displayName.trim() : "";

    const email =
      typeof input.email === "string" ? input.email.trim().toLowerCase() : "";

    const password = typeof input.password === "string" ? input.password : "";

    if (displayName.length < 2 || displayName.length > 80) {
      throw new HttpsError(
        "invalid-argument",
        "Name must contain 2–80 characters.",
      );
    }

    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new HttpsError("invalid-argument", "Enter a valid email address.");
    }

    if (password.length < 12 || password.length > 128) {
      throw new HttpsError(
        "invalid-argument",
        "Password must contain 12–128 characters.",
      );
    }

    let createdUid = "";

    try {
      // Create Firebase Authentication login.
      const account = await getAuth().createUser({
        displayName,
        email,
        password,
        disabled: false,
      });

      createdUid = account.uid;

      // Create matching Firestore Administrator profile.
      await getFirestore().collection("users").doc(createdUid).create({
        displayName,
        email,
        role: "admin",
        active: true,
        createdAt: FieldValue.serverTimestamp(),
        createdBy: callerUid,
        updatedAt: FieldValue.serverTimestamp(),
        updatedBy: callerUid,
      });

      return {
        uid: createdUid,
        email,
        displayName,
      };
    } catch (error: unknown) {
      // Roll back Authentication account creation
      // if the Firestore profile could not be saved.
      if (createdUid) {
        try {
          await getAuth().deleteUser(createdUid);
        } catch (rollbackError) {
          logger.error(
            "Administrator creation requires manual reconciliation.",
            { uid: createdUid, rollbackError },
          );

          throw new HttpsError(
            "internal",
            "Account creation was incomplete. Contact the system administrator before retrying.",
          );
        }
      }

      const errorCode =
        error && typeof error === "object" && "code" in error
          ? String(error.code)
          : "";

      if (errorCode === "auth/email-already-exists") {
        throw new HttpsError(
          "already-exists",
          "An Authentication account already uses this email.",
        );
      }

      logger.error("Administrator account creation failed.", error);

      throw new HttpsError(
        "internal",
        "Unable to create administrator account.",
      );
    }
  },
);

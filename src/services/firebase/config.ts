import { getApp, getApps, initializeApp } from "firebase/app";

import {
  getAuth,
  // Firebase React Native export may be missing
  // from the TypeScript declarations.
  // @ts-expect-error React Native persistence export typing issue
  getReactNativePersistence,
  initializeAuth,
  type Auth,
} from "firebase/auth";

import { getFirestore } from "firebase/firestore";

import AsyncStorage from "@react-native-async-storage/async-storage";

// Firebase project configuration
const firebaseConfig = {
  apiKey: "AIzaSyBtt31TE1WDe3_zfpasdYcNiV5-dSAG2J8",
  authDomain: "cocoontrack-60338.firebaseapp.com",
  projectId: "cocoontrack-60338",
  storageBucket: "cocoontrack-60338.firebasestorage.app",
  messagingSenderId: "847812227534",
  appId: "1:847812227534:web:773cf9db6ab4a2e1ab3b9f",
};

// Initialize Firebase only once.
export const app =
  getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

// Configure Firebase Authentication.
let firebaseAuth: Auth;

try {
  firebaseAuth = initializeAuth(app, {
    persistence: getReactNativePersistence(AsyncStorage),
  });
} catch (error: unknown) {
  const firebaseError = error as {
    code?: string;
  };

  if (firebaseError.code === "auth/already-initialized") {
    firebaseAuth = getAuth(app);
  } else {
    throw error;
  }
}

// Export Authentication instance.
export const auth = firebaseAuth;

// Export Firestore database instance.
export const db = getFirestore(app);

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

import AsyncStorage from "@react-native-async-storage/async-storage";

import { onAuthStateChanged, signOut, type User } from "firebase/auth";

import { auth } from "@/services/firebase/config";

// Storage key for Remember Me preference
export const REMEMBER_SESSION_KEY = "cocoontrack:remember-session";

// Authentication context type
type AuthContextValue = {
  user: User | null;
  loading: boolean;
  logOut: () => Promise<void>;
};

// Create authentication context
const AuthContext = createContext<AuthContextValue | undefined>(undefined);

// Authentication provider
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  // Monitor Firebase authentication state
  useEffect(() => {
    let mounted = true;
    let isFirstAuthEvent = true;

    const unsubscribe = onAuthStateChanged(
      auth,

      async (nextUser) => {
        if (isFirstAuthEvent) {
          isFirstAuthEvent = false;

          // Check Remember Me preference
          if (nextUser) {
            try {
              const savedPreference =
                await AsyncStorage.getItem(REMEMBER_SESSION_KEY);

              // Sign out if Remember Me was not selected
              if (savedPreference !== "yes") {
                await signOut(auth);

                if (mounted) {
                  setUser(null);
                  setLoading(false);
                }

                return;
              }
            } catch (error) {
              console.error("Session preference error:", error);

              // Fail closed if preference cannot be read
              try {
                await signOut(auth);
              } catch (signOutError) {
                console.error("Session sign-out error:", signOutError);
              }

              if (mounted) {
                setUser(null);
                setLoading(false);
              }

              return;
            }
          }
        }

        if (mounted) {
          setUser(nextUser);
          setLoading(false);
        }
      },

      // Handle Firebase authentication errors
      (error) => {
        console.error("Firebase authentication state error:", error);

        if (mounted) {
          setUser(null);
          setLoading(false);
        }
      },
    );

    // Clean up authentication listener
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  // Sign out of Firebase
  const logOut = async () => {
    await signOut(auth);

    await AsyncStorage.removeItem(REMEMBER_SESSION_KEY);
  };

  // Share authentication state with the app
  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        logOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// Custom hook for accessing authentication
export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider");
  }

  return context;
}

import React, { useEffect, useState } from "react";

import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  View,
} from "react-native";

import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";

import { signOut } from "firebase/auth";

import { doc, onSnapshot } from "firebase/firestore";

import { BodyText, Page, Surface } from "@/components/ui/kit";

import { useAuth } from "@/features/auth/AuthProvider";

import { auth, db } from "@/services/firebase/config";

import { colors } from "@/theme/tokens";

// ==========================================
// TYPES
// ==========================================

type IconName = React.ComponentProps<typeof Ionicons>["name"];

interface UserProfile {
  displayName: string;
  role: "admin" | "staff";
  active: boolean;
}

// ==========================================
// REUSABLE MENU COMPONENT
// ==========================================

function MenuItem({
  title,
  subtitle,
  icon,
  onPress,
  danger = false,
}: {
  title: string;
  subtitle: string;
  icon: IconName;
  onPress: () => void;
  danger?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.menuItem, pressed && styles.pressed]}
    >
      <View style={[styles.menuIcon, danger && styles.dangerIcon]}>
        <Ionicons
          name={icon}
          size={21}
          color={danger ? colors.danger : colors.secondary}
        />
      </View>

      <View style={styles.menuText}>
        <BodyText
          size={14}
          weight="semibold"
          tone={danger ? colors.danger : colors.primary}
        >
          {title}
        </BodyText>

        <BodyText size={11} tone={colors.muted} style={styles.menuSubtitle}>
          {subtitle}
        </BodyText>
      </View>

      <Ionicons name="chevron-forward" size={19} color={colors.muted} />
    </Pressable>
  );
}

// ==========================================
// MORE SCREEN
// ==========================================

export default function MoreScreen() {
  const { user } = useAuth();

  const [profile, setProfile] = useState<UserProfile | null>(null);

  const [loadingProfile, setLoadingProfile] = useState(true);

  const [profileError, setProfileError] = useState("");

  const [signingOut, setSigningOut] = useState(false);

  // ========================================
  // LOAD NAME AND ROLE FROM FIRESTORE
  // ========================================

  useEffect(() => {
    if (!user?.uid) {
      setProfile(null);
      setLoadingProfile(false);
      return;
    }

    setLoadingProfile(true);
    setProfile(null);
    setProfileError("");

    const userReference = doc(db, "users", user.uid);

    const unsubscribe = onSnapshot(
      userReference,

      (snapshot) => {
        if (!snapshot.exists()) {
          setProfile(null);
          setProfileError("Your personnel profile was not found.");
          setLoadingProfile(false);
          return;
        }

        const data = snapshot.data();

        if (data.role !== "admin" && data.role !== "staff") {
          setProfile(null);
          setProfileError("Your account role is not configured.");
          setLoadingProfile(false);
          return;
        }

        setProfile({
          displayName:
            typeof data.displayName === "string" ? data.displayName.trim() : "",

          role: data.role,
          active: data.active === true,
        });

        setProfileError("");
        setLoadingProfile(false);
      },

      (firebaseError) => {
        console.error("Profile loading error:", firebaseError);

        setProfile(null);
        setProfileError("Unable to load personnel information.");
        setLoadingProfile(false);
      },
    );

    return () => unsubscribe();
  }, [user?.uid]);

  // ========================================
  // ACCOUNT INFORMATION
  // ========================================

  const displayName = loadingProfile
    ? "Loading profile..."
    : profile?.displayName || "Name not available";

  const accountEmail = user?.email || "Email not available";

  const roleLabel =
    profile?.role === "admin"
      ? "Administrator"
      : profile?.role === "staff"
        ? "Staff"
        : "Unknown role";

  const isAdmin = profile?.role === "admin" && profile.active === true;

  // ========================================
  // LOGOUT
  // ========================================

  async function handleSignOut() {
    if (signingOut) return;

    setSigningOut(true);

    try {
      await signOut(auth);

      // AuthProvider will detect the logout
      // and return the user to the login flow.
    } catch (error) {
      console.error("Sign-out error:", error);

      Alert.alert("Sign-out failed", "Please try again.");
    } finally {
      setSigningOut(false);
    }
  }

  function confirmSignOut() {
    Alert.alert(
      "Sign out",
      "Are you sure you want to sign out of CocoonTrack?",
      [
        {
          text: "Cancel",
          style: "cancel",
        },
        {
          text: "Sign out",
          style: "destructive",
          onPress: () => {
            void handleSignOut();
          },
        },
      ],
    );
  }

  // ========================================
  // UI
  // ========================================

  return (
    <Page>
      {/* HEADER */}
      <View style={styles.header}>
        <View style={styles.headerText}>
          <BodyText size={13} weight="semibold" tone={colors.secondary}>
            CocoonTrack
          </BodyText>

          <BodyText
            size={27}
            weight="bold"
            tone={colors.primary}
            style={styles.title}
          >
            More
          </BodyText>

          <BodyText size={13} tone={colors.muted} style={styles.subtitle}>
            Account settings and system management.
          </BodyText>
        </View>

        <View style={styles.headerIcon}>
          <Ionicons name="settings-outline" size={23} color={colors.primary} />
        </View>
      </View>

      {/* =====================================
          MY ACCOUNT
      ===================================== */}

      <Surface style={styles.profileCard}>
        <View style={styles.profileRow}>
          <View style={styles.profileAvatar}>
            <Ionicons name="person-outline" size={27} color={colors.surface} />
          </View>

          <View style={styles.profileInfo}>
            {/* NAME FROM FIRESTORE */}
            <BodyText size={16} weight="bold" tone={colors.primary}>
              {displayName}
            </BodyText>

            {/* EMAIL FROM FIREBASE AUTH */}
            <BodyText size={12} tone={colors.muted} style={styles.profileEmail}>
              {accountEmail}
            </BodyText>

            {/* ROLE AND STATUS */}
            {profile && (
              <View style={styles.badgesRow}>
                <View style={styles.rolePill}>
                  <BodyText size={11} weight="semibold" tone={colors.secondary}>
                    {roleLabel}
                  </BodyText>
                </View>

                <View
                  style={[
                    styles.statusPill,
                    !profile.active && styles.inactivePill,
                  ]}
                >
                  <BodyText
                    size={11}
                    weight="semibold"
                    tone={profile.active ? colors.secondary : colors.danger}
                  >
                    {profile.active ? "Active" : "Inactive"}
                  </BodyText>
                </View>
              </View>
            )}
          </View>
        </View>

        {loadingProfile && (
          <ActivityIndicator
            style={styles.profileLoader}
            size="small"
            color={colors.secondary}
          />
        )}

        {profileError !== "" && (
          <BodyText size={12} tone={colors.danger} style={styles.profileError}>
            {profileError}
          </BodyText>
        )}
      </Surface>

      {/* =====================================
          SYSTEM MODULES
      ===================================== */}

      <BodyText
        size={17}
        weight="bold"
        tone={colors.primary}
        style={styles.sectionTitle}
      >
        System modules
      </BodyText>

      <Surface style={styles.menuCard}>
        <MenuItem
          title="Inventory management"
          subtitle="View available cocoon and raw silk stock"
          icon="cube-outline"
          onPress={() => router.push("/(tabs)/inventory")}
        />

        <MenuItem
          title="Production records"
          subtitle="Monitor recorded production activities"
          icon="stats-chart-outline"
          onPress={() => router.push("/(tabs)/production")}
        />

        <MenuItem
          title="Stock movements"
          subtitle="View stock-in and stock-out transactions"
          icon="swap-horizontal-outline"
          onPress={() => router.push("/(tabs)/movements")}
        />

        {/* FARMER MANAGEMENT - NEW */}
        <MenuItem
          title="Farmer management"
          subtitle="View registered farmers and supplier details"
          icon="people-circle-outline"
          onPress={() => router.push("/farmers")}
        />

        <MenuItem
          title="Reports & Analytics"
          subtitle="Explore production and stock reports"
          icon="bar-chart-outline"
          onPress={() => router.push("/reports")}
        />
      </Surface>

      {/* =====================================
          ADMINISTRATION
      ===================================== */}

      {isAdmin && (
        <>
          <BodyText
            size={17}
            weight="bold"
            tone={colors.primary}
            style={styles.sectionTitle}
          >
            Administration
          </BodyText>

          <Surface style={styles.menuCard}>
            <MenuItem
              title="Admin Management"
              subtitle="Manage PTRI administrator accounts"
              icon="shield-checkmark-outline"
              onPress={() => router.push("/staff")}
            />
          </Surface>
        </>
      )}

      {/* =====================================
          ACCOUNT ACTIONS
      ===================================== */}

      <BodyText
        size={17}
        weight="bold"
        tone={colors.primary}
        style={styles.sectionTitle}
      >
        Account
      </BodyText>

      <Surface style={styles.menuCard}>
        {signingOut ? (
          <View style={styles.signingOut}>
            <ActivityIndicator color={colors.primary} />

            <BodyText size={13} tone={colors.muted}>
              Signing out...
            </BodyText>
          </View>
        ) : (
          <MenuItem
            title="Sign out"
            subtitle="Securely end your current session"
            icon="log-out-outline"
            danger
            onPress={confirmSignOut}
          />
        )}
      </Surface>

      <BodyText size={11} tone={colors.muted} style={styles.footer}>
        CocoonTrack · Production and Inventory Management
      </BodyText>
    </Page>
  );
}

// ==========================================
// STYLES
// ==========================================

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  headerText: {
    flex: 1,
  },

  title: {
    marginTop: 4,
  },

  subtitle: {
    marginTop: 6,
  },

  headerIcon: {
    width: 46,
    height: 46,
    backgroundColor: colors.primarySoft,
    borderRadius: 15,
    justifyContent: "center",
    alignItems: "center",
    marginLeft: 10,
  },

  profileCard: {
    marginTop: 27,
    padding: 18,
  },

  profileRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 13,
  },

  profileAvatar: {
    width: 51,
    height: 51,
    backgroundColor: colors.primary,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },

  profileInfo: {
    flex: 1,
  },

  profileEmail: {
    marginTop: 5,
  },

  badgesRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 11,
  },

  rolePill: {
    backgroundColor: colors.primarySoft,
    borderRadius: 7,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },

  statusPill: {
    backgroundColor: colors.primarySoft,
    borderRadius: 7,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },

  inactivePill: {
    backgroundColor: "#FBEAEA",
  },

  profileLoader: {
    marginTop: 13,
  },

  profileError: {
    marginTop: 12,
  },

  sectionTitle: {
    marginTop: 28,
    marginBottom: 13,
  },

  menuCard: {
    paddingHorizontal: 15,
    paddingVertical: 2,
  },

  menuItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 77,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },

  pressed: {
    opacity: 0.65,
  },

  menuIcon: {
    width: 42,
    height: 42,
    backgroundColor: colors.primarySoft,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },

  dangerIcon: {
    backgroundColor: "#FBEAEA",
  },

  menuText: {
    flex: 1,
  },

  menuSubtitle: {
    marginTop: 5,
    lineHeight: 17,
  },

  signingOut: {
    minHeight: 77,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },

  footer: {
    textAlign: "center",
    marginTop: 28,
    marginBottom: 14,
  },
});

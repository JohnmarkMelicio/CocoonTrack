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
          <View style={styles.headerIconInner}>
            <Ionicons
              name="settings-outline"
              size={23}
              color={colors.primary}
            />
          </View>
        </View>
      </View>

      {/* =====================================
          MY ACCOUNT
      ===================================== */}

      <Surface style={styles.profileCard}>
        {/* Decoration is visual-only and never receives touches. */}
        <View style={styles.profileGlow} pointerEvents="none" />
        <View style={styles.profileGlowSmall} pointerEvents="none" />
        <View style={styles.profileEyebrow}>
          <Ionicons name="shield-checkmark-outline" size={15} color="#D7EBD7" />
          <BodyText size={11} weight="semibold" tone="#D7EBD7">
            MY ACCOUNT
          </BodyText>
        </View>
        <View style={styles.profileRow}>
          <View style={styles.profileAvatar}>
            <Ionicons name="person-outline" size={27} color={colors.surface} />
          </View>

          <View style={styles.profileInfo}>
            {/* NAME FROM FIRESTORE */}
            <BodyText size={17} weight="bold" tone={colors.surface}>
              {displayName}
            </BodyText>

            {/* EMAIL FROM FIREBASE AUTH */}
            <BodyText size={12} tone="#D3E3D6" style={styles.profileEmail}>
              {accountEmail}
            </BodyText>

            {/* ROLE AND STATUS */}
            {profile && (
              <View style={styles.badgesRow}>
                <View style={styles.rolePill}>
                  <BodyText size={11} weight="semibold" tone="#EBF4E9">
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
                    tone={profile.active ? "#E0F5DB" : "#B54F4F"}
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
            color="#E3F1E2"
          />
        )}

        {profileError !== "" && (
          <BodyText size={12} tone="#FFDCD8" style={styles.profileError}>
            {profileError}
          </BodyText>
        )}
      </Surface>

      {/* =====================================
          SYSTEM MODULES
      ===================================== */}

      <View style={styles.sectionHeadingRow}>
        <View style={styles.sectionHeadingIcon}>
          <Ionicons name="apps-outline" size={18} color={colors.secondary} />
        </View>
        <BodyText
          size={17}
          weight="bold"
          tone={colors.primary}
          style={styles.sectionTitle}
        >
          System modules
        </BodyText>
      </View>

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
          <View style={styles.sectionHeadingRow}>
            <View style={styles.sectionHeadingIcon}>
              <Ionicons
                name="shield-outline"
                size={18}
                color={colors.secondary}
              />
            </View>
            <BodyText
              size={17}
              weight="bold"
              tone={colors.primary}
              style={styles.sectionTitle}
            >
              Administration
            </BodyText>
          </View>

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

      <View style={styles.sectionHeadingRow}>
        <View style={styles.sectionHeadingIcon}>
          <Ionicons
            name="person-circle-outline"
            size={18}
            color={colors.secondary}
          />
        </View>
        <BodyText
          size={17}
          weight="bold"
          tone={colors.primary}
          style={styles.sectionTitle}
        >
          Account
        </BodyText>
      </View>

      <Surface style={[styles.menuCard, styles.accountMenuCard]}>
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
    marginBottom: 4,
  },

  headerText: {
    flex: 1,
  },

  title: {
    marginTop: 4,
    letterSpacing: -0.65,
  },

  subtitle: {
    marginTop: 7,
    lineHeight: 20,
  },

  headerIcon: {
    width: 54,
    height: 54,
    backgroundColor: "#E6EEE6",
    borderRadius: 19,
    justifyContent: "center",
    alignItems: "center",
    marginLeft: 10,
  },

  headerIconInner: {
    width: 41,
    height: 41,
    backgroundColor: "#F9FCF8",
    borderRadius: 15,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#D1DFD0",
  },

  profileCard: {
    marginTop: 24,
    padding: 20,
    backgroundColor: colors.primary,
    borderWidth: 0,
    borderRadius: 23,
    overflow: "hidden",
    elevation: 5,
    shadowColor: "#143523",
    shadowOpacity: 0.13,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
  },

  profileGlow: {
    position: "absolute",
    right: -62,
    top: -95,
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: "#41684B",
    opacity: 0.6,
  },

  profileGlowSmall: {
    position: "absolute",
    right: 55,
    bottom: -100,
    width: 175,
    height: 175,
    borderRadius: 90,
    backgroundColor: "#55795B",
    opacity: 0.3,
  },

  profileEyebrow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginBottom: 17,
  },

  profileRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 13,
  },

  profileAvatar: {
    width: 55,
    height: 55,
    backgroundColor: "#476951",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#76927C",
    alignItems: "center",
    justifyContent: "center",
  },

  profileInfo: {
    flex: 1,
    minWidth: 0,
  },

  profileEmail: {
    marginTop: 6,
    lineHeight: 18,
  },

  badgesRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 13,
  },

  rolePill: {
    backgroundColor: "#466950",
    borderWidth: 1,
    borderColor: "#64846B",
    borderRadius: 9,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },

  statusPill: {
    backgroundColor: "#315B3D",
    borderWidth: 1,
    borderColor: "#5A8665",
    borderRadius: 9,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },

  inactivePill: {
    backgroundColor: "#FBEAEA",
    borderColor: "#EAD1D1",
  },

  profileLoader: {
    marginTop: 13,
  },

  profileError: {
    marginTop: 12,
    lineHeight: 18,
  },

  sectionHeadingRow: {
    marginTop: 25,
    marginBottom: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },

  sectionHeadingIcon: {
    width: 31,
    height: 31,
    backgroundColor: "#E8F0E7",
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },

  sectionTitle: {
    letterSpacing: -0.25,
  },

  menuCard: {
    paddingHorizontal: 14,
    paddingVertical: 2,
    borderRadius: 20,
    borderColor: "#DDE7DC",
    backgroundColor: "#FFFFFF",
    elevation: 2,
    shadowColor: "#31543D",
    shadowOpacity: 0.06,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },

  accountMenuCard: {
    borderColor: "#F0DFDB",
    backgroundColor: "#FFFEFD",
  },

  menuItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 79,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#E5ECE5",
  },

  pressed: {
    opacity: 0.65,
  },

  menuIcon: {
    width: 45,
    height: 45,
    backgroundColor: "#EBF2E9",
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },

  dangerIcon: {
    backgroundColor: "#FBEAEA",
  },

  menuText: {
    flex: 1,
    minWidth: 0,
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
    lineHeight: 17,
  },
});

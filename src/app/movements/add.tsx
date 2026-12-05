import { useEffect, useState } from "react";

import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

import { BodyText, Page, Surface } from "@/components/ui/kit";
import { useAuth } from "@/features/auth/AuthProvider";
import {
  subscribeToInventory,
  subscribeToInventoryAdmin,
  type InventoryRecord,
} from "@/features/inventory/inventoryService";
import StockMovementForm from "@/features/stock-movements/components/StockMovementForm";
import { colors, radius } from "@/theme/tokens";

/** Dedicated Stock-In / Stock-Out / Farmer Purchase form screen. */
export default function AddMovementScreen() {
  const { user } = useAuth();

  const [inventory, setInventory] = useState<InventoryRecord[]>([]);
  const [loadingInventory, setLoadingInventory] = useState(true);
  const [checkingRole, setCheckingRole] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [formBusy, setFormBusy] = useState(false);
  const [error, setError] = useState("");

  // Keep existing inventory subscriptions; StockMovementForm uses them
  // for batch selection, stock preview and Cocoon attribute checks.
  useEffect(() => {
    const unsubscribe = subscribeToInventory(
      (items) => {
        setInventory(items);
        setLoadingInventory(false);
        setError("");
      },
      (caught) => {
        console.error("Movement form inventory error:", caught);
        setError("Unable to load inventory batches.");
        setLoadingInventory(false);
      },
    );
    return () => unsubscribe();
  }, []);

  // Only admins may open a writable recording form.
  useEffect(() => {
    setCheckingRole(true);
    if (!user) {
      setIsAdmin(false);
      setCheckingRole(false);
      return;
    }
    return subscribeToInventoryAdmin(user.uid, (allowed) => {
      setIsAdmin(allowed);
      setCheckingRole(false);
    });
  }, [user?.uid]);

  function goBack() {
    if (formBusy) return;
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)/movements");
    }
  }

  const loading = loadingInventory || checkingRole;

  return (
    <Page>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Back to Stock Movements"
        onPress={goBack}
        disabled={formBusy}
        style={[styles.back, formBusy && styles.disabled]}
      >
        <Ionicons name="arrow-back" size={21} color={colors.primary} />
        <BodyText size={13} weight="semibold" tone={colors.primary}>
          Stock movements
        </BodyText>
      </Pressable>

      {/* Appearance-only header: matches the Production Form banner. */}
      <View style={styles.heroHeader}>
        <View pointerEvents="none" style={styles.heroDecoration} />
        <View pointerEvents="none" style={styles.heroDecorationSmall} />
        <View style={styles.heroTopRow}>
          <View style={styles.heroEyebrow}>
            <Ionicons name="leaf-outline" size={15} color="#E1EDDF" />
            <BodyText size={12} weight="semibold" tone="#E1EDDF">
              CocoonTrack
            </BodyText>
          </View>
          <View style={styles.heroIcon}>
            <Ionicons
              name="swap-horizontal-outline"
              size={23}
              color="#FFFFFF"
            />
          </View>
        </View>
        <BodyText size={25} weight="bold" tone="#FFFFFF" style={styles.title}>
          Record a transaction
        </BodyText>
        <BodyText size={12} tone="#E0EBE0" style={styles.subtitle}>
          Record Stock-In, Farmer Purchase, or Stock-Out.
        </BodyText>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
          <BodyText size={13} tone={colors.muted}>
            Loading movement form...
          </BodyText>
        </View>
      ) : error !== "" || !isAdmin ? (
        <Surface style={styles.message}>
          <BodyText size={16} weight="bold" tone={colors.primary}>
            Recording unavailable
          </BodyText>
          <BodyText size={13} tone={colors.muted}>
            {error ||
              "Administrator access is required to record transactions."}
          </BodyText>
          <Pressable
            accessibilityRole="button"
            onPress={goBack}
            style={styles.returnButton}
          >
            <BodyText size={13} weight="semibold" tone={colors.primary}>
              Back to Stock Movements
            </BodyText>
          </Pressable>
        </Surface>
      ) : (
        <StockMovementForm
          inventory={inventory}
          mode="movement"
          onBusyChange={setFormBusy}
          onRecorded={() => router.replace("/(tabs)/movements")}
        />
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  back: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    marginBottom: 14,
    alignSelf: "flex-start",
    paddingVertical: 7,
    paddingRight: 12,
  },
  disabled: {
    opacity: 0.5,
  },
  heroHeader: {
    borderRadius: radius.large,
    backgroundColor: colors.primary,
    overflow: "hidden",
    paddingHorizontal: 20,
    paddingTop: 17,
    paddingBottom: 19,
    marginBottom: 17,
    shadowColor: colors.primary,
    shadowOpacity: 0.11,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 3,
  },
  heroDecoration: {
    position: "absolute",
    width: 190,
    height: 190,
    borderRadius: 95,
    backgroundColor: "#385843",
    right: -75,
    top: -78,
    opacity: 0.62,
  },
  heroDecorationSmall: {
    position: "absolute",
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: "#47684E",
    right: 30,
    bottom: -95,
    opacity: 0.35,
  },
  heroTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 3,
  },
  heroEyebrow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  heroIcon: {
    width: 39,
    height: 39,
    borderRadius: 12,
    backgroundColor: "#496450",
    justifyContent: "center",
    alignItems: "center",
  },
  title: { marginTop: 2, letterSpacing: -0.55 },
  subtitle: { marginTop: 7, maxWidth: 335, lineHeight: 18 },
  center: {
    paddingVertical: 90,
    alignItems: "center",
    gap: 14,
  },
  message: {
    padding: 24,
    gap: 12,
  },
  returnButton: {
    marginTop: 6,
    alignSelf: "flex-start",
    paddingVertical: 10,
  },
});

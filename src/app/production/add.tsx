import { useEffect, useState } from "react";

import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";

import { BodyText, Page, Surface } from "@/components/ui/kit";

import { useAuth } from "@/features/auth/AuthProvider";

import {
    subscribeToInventory,
    subscribeToInventoryAdmin,
    type InventoryRecord,
} from "@/features/inventory/inventoryService";

import ProductionForm from "@/features/production/components/ProductionForm";

import {
    addProductionRecord,
    type ProductionFormInput,
} from "@/features/production/productionService";

import { colors } from "@/theme/tokens";

export default function AddProductionScreen() {
  const { user } = useAuth();

  const [inventory, setInventory] = useState<InventoryRecord[]>([]);

  const [inventoryLoading, setInventoryLoading] = useState(true);

  const [permissionLoading, setPermissionLoading] = useState(true);

  const [canManage, setCanManage] = useState(false);
  const [error, setError] = useState("");

  // Get current inventory batches.
  useEffect(() => {
    const unsubscribe = subscribeToInventory(
      (records) => {
        setInventory(records);
        setError("");
        setInventoryLoading(false);
      },
      (firebaseError) => {
        console.error("Production inventory error:", firebaseError);

        setError("Unable to load inventory batches.");
        setInventoryLoading(false);
      },
    );

    return () => unsubscribe();
  }, []);

  // Check administrator permission.
  useEffect(() => {
    setPermissionLoading(true);

    if (!user) {
      setCanManage(false);
      setPermissionLoading(false);
      return;
    }

    const unsubscribe = subscribeToInventoryAdmin(user.uid, (allowed) => {
      setCanManage(allowed);
      setPermissionLoading(false);
    });

    return () => unsubscribe();
  }, [user?.uid]);

  // Save production record using Firebase.
  async function handleSave(values: ProductionFormInput): Promise<void> {
    await addProductionRecord(values);
  }

  const loading = inventoryLoading || permissionLoading;

  if (loading) {
    return (
      <Page>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />

          <BodyText size={13} tone={colors.muted}>
            Loading production form...
          </BodyText>
        </View>
      </Page>
    );
  }

  if (error || !canManage || inventory.length === 0) {
    let title = "Production unavailable";
    let message = error;

    if (!error && !canManage) {
      title = "Access restricted";
      message = "Only authorized administrators can add production records.";
    }

    if (!error && canManage && inventory.length === 0) {
      title = "No inventory batches";
      message = "Create an inventory batch before recording production.";
    }

    return (
      <Page>
        <Pressable onPress={() => router.back()} style={styles.backButton}>
          <Ionicons name="arrow-back" size={21} color={colors.primary} />

          <BodyText size={13} weight="semibold" tone={colors.primary}>
            Production
          </BodyText>
        </Pressable>

        <Surface style={styles.messageCard}>
          <Ionicons
            name="information-circle-outline"
            size={32}
            color={colors.secondary}
          />

          <BodyText size={18} weight="bold" tone={colors.primary}>
            {title}
          </BodyText>

          <BodyText size={13} tone={colors.muted} style={styles.description}>
            {message}
          </BodyText>
        </Surface>
      </Page>
    );
  }

  return <ProductionForm inventory={inventory} onSave={handleSave} />;
}

const styles = StyleSheet.create({
  center: {
    paddingVertical: 90,
    alignItems: "center",
    justifyContent: "center",
    gap: 14,
  },
  backButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    marginBottom: 24,
  },
  messageCard: {
    padding: 28,
    alignItems: "center",
    gap: 12,
  },
  description: {
    textAlign: "center",
    lineHeight: 20,
  },
});

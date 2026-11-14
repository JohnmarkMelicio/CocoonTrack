import { useEffect, useState } from "react";

import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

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
  confirmProductionReceipt,
  createPendingProduction,
  type NewProductionInput,
} from "@/features/production/productionWorkflowService";

import { colors } from "@/theme/tokens";

export interface ProductionSaveResult {
  id: string;
  receiptConfirmed: boolean;
  receiptError?: string;
}

export default function AddProductionScreen() {
  const { user } = useAuth();

  const [inventory, setInventory] = useState<InventoryRecord[]>([]);

  const [loadingInventory, setLoadingInventory] = useState(true);

  const [checkingRole, setCheckingRole] = useState(true);

  const [isAdmin, setIsAdmin] = useState(false);
  const [error, setError] = useState("");

  // ========================================
  // LOAD INVENTORY
  // ========================================

  useEffect(() => {
    const unsubscribe = subscribeToInventory(
      (items) => {
        setInventory(items);
        setLoadingInventory(false);
        setError("");
      },
      (firebaseError) => {
        console.error("Inventory subscription error:", firebaseError);

        setError("Unable to load inventory batches.");
        setLoadingInventory(false);
      },
    );

    return () => unsubscribe();
  }, []);

  // ========================================
  // CHECK ADMINISTRATOR ACCESS
  // ========================================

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

  // ========================================
  // SAVE PRODUCTION AND RECEIVE AUTOMATICALLY
  // ========================================

  async function handleSave(
    values: NewProductionInput,
  ): Promise<ProductionSaveResult> {
    // Step 1: Save production.
    const productionId = await createPendingProduction(values);

    // Step 2: Immediately receive it into Inventory.
    try {
      await confirmProductionReceipt(productionId);

      return {
        id: productionId,
        receiptConfirmed: true,
      };
    } catch (caught: unknown) {
      // Production is already saved.
      // Do not create another production record.
      console.error("Automatic production receipt failed:", caught);

      const message =
        caught instanceof Error
          ? caught.message
          : "The receipt could not be completed.";

      return {
        id: productionId,
        receiptConfirmed: false,
        receiptError: message,
      };
    }
  }

  // ========================================
  // LOADING STATE
  // ========================================

  if (loadingInventory || checkingRole) {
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

  // ========================================
  // ACCESS AND ERROR STATE
  // ========================================

  if (!isAdmin || error) {
    return (
      <Page>
        <Surface style={styles.message}>
          <BodyText size={16} weight="bold" tone={colors.primary}>
            Production unavailable
          </BodyText>

          <BodyText size={13} tone={colors.muted}>
            {error || "Administrator access is required."}
          </BodyText>
        </Surface>

        <Pressable onPress={() => router.replace("/(tabs)/production")}>
          <BodyText size={13} tone={colors.secondary}>
            Back to Production
          </BodyText>
        </Pressable>
      </Page>
    );
  }

  // ========================================
  // PRODUCTION FORM
  // ========================================

  return <ProductionForm inventory={inventory} onSave={handleSave} />;
}

const styles = StyleSheet.create({
  center: {
    paddingVertical: 90,
    alignItems: "center",
    gap: 14,
  },

  message: {
    padding: 24,
    gap: 12,
    marginBottom: 20,
  },
});

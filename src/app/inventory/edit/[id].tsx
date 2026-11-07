import { useEffect, useState } from "react";

import { ActivityIndicator, StyleSheet, View } from "react-native";

import { router, useLocalSearchParams } from "expo-router";

import { BodyText, Page } from "@/components/ui/kit";

import InventoryForm from "@/features/inventory/components/InventoryForm";

import {
    editInventory,
    subscribeToInventoryRecord,
    type InventoryFormInput,
    type InventoryRecord,
} from "@/features/inventory/inventoryService";

import { colors } from "@/theme/tokens";

export default function EditInventoryScreen() {
  const params = useLocalSearchParams<{
    id: string;
  }>();

  const id = typeof params.id === "string" ? params.id : "";

  const [item, setItem] = useState<InventoryRecord | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!id) {
      setError("Invalid inventory record.");
      setLoading(false);
      return;
    }

    const unsubscribe = subscribeToInventoryRecord(
      id,
      (record) => {
        setItem(record);
        setError("");
        setLoading(false);
      },
      (firebaseError) => {
        console.error("Edit inventory error:", firebaseError);

        setError("Unable to load inventory information.");
        setLoading(false);
      },
    );

    return () => unsubscribe();
  }, [id]);

  async function handleSave(values: InventoryFormInput) {
    await editInventory(id, {
      batchId: values.batchId,
      storageLocation: values.storageLocation,
    });

    router.replace({
      pathname: "/inventory/[id]",
      params: { id },
    });
  }

  if (loading) {
    return (
      <Page>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />

          <BodyText size={13} tone={colors.muted}>
            Loading inventory...
          </BodyText>
        </View>
      </Page>
    );
  }

  if (error || !item) {
    return (
      <Page>
        <View style={styles.center}>
          <BodyText size={18} weight="bold" tone={colors.primary}>
            Inventory unavailable
          </BodyText>

          <BodyText size={13} tone={colors.muted} style={styles.message}>
            {error || "Record not found."}
          </BodyText>
        </View>
      </Page>
    );
  }

  return (
    <InventoryForm
      key={item.id}
      mode="edit"
      initialRecord={item}
      onSave={handleSave}
    />
  );
}

const styles = StyleSheet.create({
  center: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 90,
    gap: 12,
  },
  message: {
    textAlign: "center",
  },
});

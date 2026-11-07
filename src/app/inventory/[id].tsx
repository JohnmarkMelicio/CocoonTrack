import { useEffect, useState } from "react";

import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

import { router, useLocalSearchParams } from "expo-router";

import Ionicons from "@expo/vector-icons/Ionicons";

import {
  ActionButton,
  BodyText,
  LabelPill,
  Page,
  SectionHeading,
  Surface,
} from "@/components/ui/kit";

import { useAuth } from "@/features/auth/AuthProvider";

import {
  subscribeToInventoryAdmin,
  subscribeToInventoryRecord,
  type InventoryRecord,
} from "@/features/inventory/inventoryService";

import { colors, radius } from "@/theme/tokens";

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <BodyText size={12} tone={colors.muted} style={styles.infoLabel}>
        {label}
      </BodyText>

      <BodyText
        size={12}
        weight="semibold"
        tone={colors.text}
        style={styles.infoValue}
      >
        {value}
      </BodyText>
    </View>
  );
}

export default function InventoryDetailsScreen() {
  const { user } = useAuth();

  const params = useLocalSearchParams<{
    id: string;
  }>();

  const id = typeof params.id === "string" ? params.id : "";

  const [item, setItem] = useState<InventoryRecord | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [canManage, setCanManage] = useState(false);

  // Load selected inventory record.
  useEffect(() => {
    if (!id) {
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
        setError(
          firebaseError.code === "permission-denied"
            ? "Permission denied."
            : "Unable to load inventory record.",
        );

        setLoading(false);
      },
    );

    return () => unsubscribe();
  }, [id]);

  // Check administrator permission.
  useEffect(() => {
    if (!user) {
      setCanManage(false);
      return;
    }

    const unsubscribe = subscribeToInventoryAdmin(user.uid, setCanManage);

    return () => unsubscribe();
  }, [user?.uid]);

  function openEdit() {
    if (!item) return;

    router.push({
      pathname: "/inventory/edit/[id]",
      params: { id: item.id },
    });
  }

  if (loading) {
    return (
      <Page>
        <View style={styles.state}>
          <ActivityIndicator size="large" color={colors.primary} />

          <BodyText size={13} tone={colors.muted}>
            Loading inventory details...
          </BodyText>
        </View>
      </Page>
    );
  }

  if (!item || error) {
    return (
      <Page>
        <View style={styles.state}>
          <Ionicons
            name="alert-circle-outline"
            size={32}
            color={colors.secondary}
          />

          <BodyText size={17} weight="bold" tone={colors.primary}>
            Inventory unavailable
          </BodyText>

          <BodyText size={12} tone={colors.muted}>
            {error || "Record not found."}
          </BodyText>
        </View>

        <ActionButton
          label="Back to inventory"
          onPress={() => router.replace("/(tabs)/inventory")}
        />
      </Page>
    );
  }

  return (
    <Page>
      {/* Back navigation */}
      <Pressable style={styles.back} onPress={() => router.back()}>
        <Ionicons name="arrow-back" size={21} color={colors.primary} />

        <BodyText size={13} weight="semibold" tone={colors.primary}>
          Inventory
        </BodyText>
      </Pressable>

      {/* Heading */}
      <BodyText size={13} weight="semibold" tone={colors.secondary}>
        CocoonTrack
      </BodyText>

      <BodyText
        size={27}
        weight="bold"
        tone={colors.primary}
        style={styles.title}
      >
        Inventory details
      </BodyText>

      <BodyText size={13} tone={colors.muted} style={styles.subtitle}>
        Batch details and available quantity.
      </BodyText>

      {/* Batch summary */}
      <View style={styles.hero}>
        <View style={styles.heroTop}>
          <View style={styles.heroIcon}>
            <Ionicons
              name={
                item.product === "Cocoon" ? "leaf-outline" : "layers-outline"
              }
              size={27}
              color={colors.surface}
            />
          </View>

          <View style={styles.heroPill}>
            <BodyText size={11} weight="semibold" tone={colors.surface}>
              {item.product}
              {item.isDemo ? " · Sample" : ""}
            </BodyText>
          </View>
        </View>

        <BodyText size={13} tone="#DCE9DC" style={styles.batchLabel}>
          Batch number
        </BodyText>

        <BodyText
          size={25}
          weight="bold"
          tone={colors.surface}
          style={styles.batchValue}
        >
          {item.batchId}
        </BodyText>

        <View style={styles.heroDivider} />

        <BodyText size={12} tone="#DCE9DC">
          Available stock
        </BodyText>

        <BodyText
          size={31}
          weight="bold"
          tone={colors.surface}
          style={styles.stockValue}
        >
          {item.quantityKg.toFixed(1)}
          <BodyText size={15} tone="#DCE9DC">
            {" "}
            kg
          </BodyText>
        </BodyText>
      </View>

      {/* Record information */}
      <SectionHeading
        title="Record information"
        caption="Details for the selected batch"
      />

      <Surface style={styles.details}>
        <InfoRow label="Record ID" value={item.id} />

        <InfoRow label="Batch ID" value={item.batchId} />

        <InfoRow label="Product" value={item.product} />

        <InfoRow label="Storage location" value={item.storageLocation} />

        <InfoRow label="Last updated" value={item.lastUpdated} />

        <View style={styles.statusRow}>
          <BodyText size={12} tone={colors.muted}>
            Status
          </BodyText>

          <LabelPill text={item.quantityKg > 0 ? "In stock" : "Out of stock"} />
        </View>
      </Surface>

      {/* Administrator edit action */}
      {canManage && (
        <Pressable
          style={styles.editButton}
          onPress={openEdit}
          accessibilityRole="button"
        >
          <Ionicons name="create-outline" size={20} color={colors.surface} />

          <BodyText size={14} weight="bold" tone={colors.surface}>
            Edit inventory
          </BodyText>
        </Pressable>
      )}

      {/* Back button */}
      <View style={styles.bottomAction}>
        <ActionButton
          label="Back to inventory"
          icon="arrow-back-outline"
          variant="outline"
          onPress={() => router.back()}
        />
      </View>
    </Page>
  );
}

const styles = StyleSheet.create({
  back: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    marginBottom: 27,
  },
  title: {
    marginTop: 5,
    letterSpacing: -0.6,
  },
  subtitle: {
    marginTop: 7,
    marginBottom: 23,
  },
  hero: {
    backgroundColor: colors.primary,
    borderRadius: radius.large,
    padding: 21,
    marginBottom: 29,
  },
  heroTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  heroIcon: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: "#405B46",
    alignItems: "center",
    justifyContent: "center",
  },
  heroPill: {
    borderWidth: 1,
    borderColor: "#729078",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  batchLabel: {
    marginTop: 17,
  },
  batchValue: {
    marginTop: 5,
  },
  heroDivider: {
    height: 1,
    backgroundColor: "#607C67",
    marginVertical: 20,
  },
  stockValue: {
    marginTop: 6,
  },
  details: {
    paddingHorizontal: 18,
    paddingVertical: 5,
  },
  infoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: colors.faint,
    paddingVertical: 16,
  },
  infoLabel: {
    flex: 1,
  },
  infoValue: {
    flex: 1.2,
    textAlign: "right",
  },
  statusRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 15,
  },
  editButton: {
    height: 52,
    marginTop: 23,
    borderRadius: radius.small,
    backgroundColor: colors.primary,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 9,
  },
  bottomAction: {
    marginTop: 12,
    marginBottom: 10,
  },
  state: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 90,
    gap: 12,
  },
});

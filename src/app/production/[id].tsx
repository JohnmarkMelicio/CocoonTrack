import { useEffect, useState } from "react";

import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  View,
} from "react-native";

import { router, useLocalSearchParams } from "expo-router";

import Ionicons from "@expo/vector-icons/Ionicons";

import { doc, getDoc } from "firebase/firestore";

import { BodyText, Page, Surface } from "@/components/ui/kit";

import { useAuth } from "@/features/auth/AuthProvider";

import { subscribeToInventoryAdmin } from "@/features/inventory/inventoryService";

import {
  subscribeToProductionRecord,
  type ProductionRecord,
} from "@/features/production/productionService";

import { confirmProductionReceipt } from "@/features/production/productionWorkflowService";

import { db } from "@/services/firebase/config";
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

export default function ProductionDetailsScreen() {
  const { user } = useAuth();

  const { id } = useLocalSearchParams<{
    id: string;
  }>();

  const recordId = typeof id === "string" ? id : "";

  const [record, setRecord] = useState<ProductionRecord | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [isAdmin, setIsAdmin] = useState(false);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState("");

  const [recorderName, setRecorderName] = useState("");

  // Real-time production record.
  useEffect(() => {
    if (!recordId) {
      setLoading(false);
      setError("Invalid production record.");
      return;
    }

    return subscribeToProductionRecord(
      recordId,
      (item) => {
        setRecord(item);
        setLoading(false);
        setError("");
      },
      (firebaseError) => {
        console.error(firebaseError);
        setRecord(null);
        setLoading(false);
        setError("Unable to load production details.");
      },
    );
  }, [recordId]);

  // Administrator permission.
  useEffect(() => {
    if (!user) {
      setIsAdmin(false);
      return;
    }

    return subscribeToInventoryAdmin(user.uid, setIsAdmin);
  }, [user?.uid]);

  // Read the name of the person who recorded it.
  useEffect(() => {
    const uid: string = record?.recordedBy ?? "";

    setRecorderName("");

    if (!uid) return;

    let cancelled = false;

    async function fetchRecorder() {
      try {
        const snapshot = await getDoc(doc(db, "users", uid));

        if (!cancelled && snapshot.exists()) {
          const name = snapshot.data().displayName;

          if (typeof name === "string" && name.trim()) {
            setRecorderName(name);
          }
        }
      } catch {
        // Staff may lack permission to view
        // another user's profile.
      }
    }

    void fetchRecorder();

    return () => {
      cancelled = true;
    };
  }, [record?.recordedBy]);

  function goBack() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)/production");
    }
  }

  // Confirm production and apply Stock-In.
  async function receiveProduction() {
    if (!record || saving || !isAdmin) return;

    setSaving(true);
    setActionError("");

    try {
      const result = await confirmProductionReceipt(record.id);

      Alert.alert(
        "Production received",
        `Inventory updated successfully.\n\n` +
          `New available stock: ` +
          `${result.newQuantityKg.toFixed(3)} kg\n\n` +
          "Stock-In history was created automatically.",
      );
    } catch (caught: unknown) {
      console.error("Receipt error:", caught);

      const message =
        caught instanceof Error
          ? caught.message
          : "Unable to confirm production.";

      setActionError(
        message.toLowerCase().includes("permission")
          ? "Permission denied. Check your administrator access and Firestore rules."
          : message,
      );
    } finally {
      setSaving(false);
    }
  }

  function confirmReceipt() {
    if (!record || saving || record.status !== "pending" || !isAdmin) {
      return;
    }

    Alert.alert(
      "Confirm production receipt",
      `Batch: ${record.batchId}\n` +
        `Product: ${record.product}\n` +
        `Quantity: ${record.quantityProducedKg.toFixed(3)} kg\n\n` +
        "This will increase Inventory and create a Stock-In transaction. Confirm that the finished goods are ready for storage.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Confirm receipt",
          onPress: () => {
            void receiveProduction();
          },
        },
      ],
    );
  }

  if (loading) {
    return (
      <Page>
        <View style={styles.state}>
          <ActivityIndicator size="large" color={colors.primary} />

          <BodyText size={13} tone={colors.muted}>
            Loading production details...
          </BodyText>
        </View>
      </Page>
    );
  }

  if (!record || error) {
    return (
      <Page>
        <Surface style={styles.state}>
          <BodyText size={17} weight="bold" tone={colors.primary}>
            Production unavailable
          </BodyText>

          <BodyText size={12} tone={colors.muted}>
            {error || "Record not found."}
          </BodyText>
        </Surface>

        <Pressable
          style={styles.primaryButton}
          onPress={() => router.replace("/(tabs)/production")}
        >
          <BodyText size={13} weight="bold" tone={colors.surface}>
            Back to production
          </BodyText>
        </Pressable>
      </Page>
    );
  }

  const pending = record.status === "pending";
  const received = record.status === "received";

  const statusLabel = pending
    ? "Pending receipt"
    : received
      ? "Received"
      : "Earlier record";

  const recorder = recorderName || `User ${record.recordedBy.slice(0, 8)}…`;

  return (
    <Page>
      <Pressable style={styles.back} onPress={goBack}>
        <Ionicons name="arrow-back" size={21} color={colors.primary} />

        <BodyText size={13} weight="semibold" tone={colors.primary}>
          Production
        </BodyText>
      </Pressable>

      <BodyText size={13} weight="semibold" tone={colors.secondary}>
        CocoonTrack
      </BodyText>

      <BodyText
        size={27}
        weight="bold"
        tone={colors.primary}
        style={styles.title}
      >
        Production details
      </BodyText>

      <BodyText size={13} tone={colors.muted} style={styles.subtitle}>
        View production and inventory receipt.
      </BodyText>

      <View style={styles.hero}>
        <View style={styles.heroTop}>
          <View style={styles.heroIcon}>
            <Ionicons
              name={
                record.product === "Cocoon" ? "leaf-outline" : "layers-outline"
              }
              size={26}
              color={colors.surface}
            />
          </View>

          <View style={styles.heroBadge}>
            <BodyText size={11} weight="semibold" tone={colors.surface}>
              {record.product}
              {record.isDemo ? " · Sample" : ""}
            </BodyText>
          </View>
        </View>

        <BodyText size={12} tone="#DCE9DC" style={styles.heroCaption}>
          Production batch
        </BodyText>

        <BodyText
          size={25}
          weight="bold"
          tone={colors.surface}
          style={styles.batchId}
        >
          {record.batchId}
        </BodyText>

        <View style={styles.heroDivider} />

        <BodyText size={12} tone="#DCE9DC">
          Quantity produced
        </BodyText>

        <BodyText
          size={30}
          weight="bold"
          tone={colors.surface}
          style={styles.quantity}
        >
          {record.quantityProducedKg.toFixed(3)}
          <BodyText size={15} tone="#DCE9DC">
            {" "}
            kg
          </BodyText>
        </BodyText>
      </View>

      {/* Receipt status */}
      <Surface style={styles.statusCard}>
        <View style={styles.statusRow}>
          <Ionicons
            name={received ? "checkmark-circle-outline" : "time-outline"}
            size={23}
            color={colors.secondary}
          />

          <View style={styles.statusText}>
            <BodyText size={14} weight="bold" tone={colors.primary}>
              {statusLabel}
            </BodyText>

            <BodyText
              size={12}
              tone={colors.muted}
              style={styles.statusDescription}
            >
              {pending
                ? "Production recorded. Inventory has not yet been increased."
                : received
                  ? "Production has been received into inventory and Stock-In recorded."
                  : "This record predates the receipt workflow and will not be automatically credited."}
            </BodyText>
          </View>
        </View>
      </Surface>

      <BodyText
        size={17}
        weight="bold"
        tone={colors.primary}
        style={styles.sectionTitle}
      >
        Record information
      </BodyText>

      <Surface style={styles.details}>
        <InfoRow label="Record source" value="From Production" />
        <InfoRow
          label="Stock-In method"
          value={
            received
              ? "Automatic (linked receipt)"
              : pending
                ? "Not yet received"
                : "Earlier record"
          }
        />
        <InfoRow label="Batch ID" value={record.batchId} />

        <InfoRow label="Product" value={record.product} />

        {/* NEW: Display Cocoon attributes from the saved production record. */}
        {record.product === "Cocoon" && (
          <>
            <InfoRow
              label="Cocoon classification"
              value={
                record.classification
                  ? `Class ${record.classification}`
                  : "Not recorded"
              }
            />

            <InfoRow
              label="Silkworm Code"
              value={record.silkwormCode ?? "Not recorded"}
            />
          </>
        )}

        <InfoRow label="Production date" value={record.productionDate} />

        <InfoRow
          label="Quantity"
          value={`${record.quantityProducedKg.toFixed(3)} kg`}
        />

        <InfoRow
          label="Batch type"
          value={
            record.batchMode === "new"
              ? "New batch"
              : record.batchMode === "existing"
                ? "Existing batch"
                : "Earlier record"
          }
        />

        <InfoRow label="Recorded by" value={recorder} />

        <InfoRow label="Date recorded" value={record.createdAt} />

        {received && (
          <>
            <InfoRow label="Date received" value={record.receivedAt} />
            <InfoRow label="Inventory ID" value={record.inventoryId} />
            <InfoRow label="Stock-In movement ID" value={record.movementId} />
            <InfoRow
              label="Receipt result"
              value="Inventory credited; Stock-In linked"
            />
          </>
        )}
      </Surface>

      <BodyText
        size={17}
        weight="bold"
        tone={colors.primary}
        style={styles.sectionTitle}
      >
        Production notes
      </BodyText>

      <Surface style={styles.notes}>
        <BodyText size={13} tone={colors.text}>
          {record.notes.trim() || "No additional notes recorded."}
        </BodyText>
      </Surface>

      {/* Administrator confirmation */}
      {pending && isAdmin && (
        <Pressable
          onPress={confirmReceipt}
          disabled={saving}
          style={[styles.primaryButton, saving && styles.disabled]}
        >
          {saving ? (
            <ActivityIndicator color={colors.surface} />
          ) : (
            <>
              <Ionicons
                name="checkmark-circle-outline"
                size={20}
                color={colors.surface}
              />

              <BodyText size={14} weight="bold" tone={colors.surface}>
                Confirm receipt
              </BodyText>
            </>
          )}
        </Pressable>
      )}

      {actionError !== "" && (
        <BodyText size={12} tone={colors.danger} style={styles.error}>
          {actionError}
        </BodyText>
      )}

      {/* Linked inventory */}
      {received && record.inventoryId !== "" && (
        <Pressable
          style={styles.outlineButton}
          onPress={() =>
            router.push({
              pathname: "/inventory/[id]",
              params: { id: record.inventoryId },
            })
          }
        >
          <Ionicons name="cube-outline" size={18} color={colors.primary} />

          <BodyText size={13} weight="semibold" tone={colors.primary}>
            View updated inventory
          </BodyText>
        </Pressable>
      )}

      {/* The exact automatic Stock-In created by this production receipt. */}
      {received && record.movementId !== "" && (
        <Pressable
          accessibilityRole="button"
          style={styles.outlineButton}
          onPress={() =>
            router.push({
              pathname: "/movements/[id]",
              params: { id: record.movementId },
            })
          }
        >
          <Ionicons
            name="arrow-down-outline"
            size={18}
            color={colors.primary}
          />
          <BodyText size={13} weight="semibold" tone={colors.primary}>
            View linked automatic Stock-In
          </BodyText>
        </Pressable>
      )}
      {received && (
        <BodyText size={12} tone={colors.muted} style={styles.receiptNote}>
          The linked Stock-In documents this production's inventory increase. It
          is not a second stock addition.
        </BodyText>
      )}

      <Pressable style={styles.backBottom} onPress={goBack}>
        <BodyText size={13} weight="semibold" tone={colors.secondary}>
          Back to production
        </BodyText>
      </Pressable>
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
  },
  subtitle: {
    marginTop: 7,
    marginBottom: 23,
  },
  hero: {
    padding: 21,
    backgroundColor: colors.primary,
    borderRadius: radius.large,
    marginBottom: 17,
  },
  heroTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  heroIcon: {
    width: 46,
    height: 46,
    backgroundColor: "#405B46",
    borderRadius: 14,
    justifyContent: "center",
    alignItems: "center",
  },
  heroBadge: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: "#729078",
    borderRadius: 8,
  },
  heroCaption: {
    marginTop: 17,
  },
  batchId: {
    marginTop: 5,
  },
  heroDivider: {
    height: 1,
    backgroundColor: "#607C67",
    marginVertical: 20,
  },
  quantity: {
    marginTop: 7,
  },
  statusCard: {
    padding: 16,
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 11,
  },
  statusText: {
    flex: 1,
  },
  statusDescription: {
    marginTop: 6,
    lineHeight: 19,
  },
  sectionTitle: {
    marginTop: 27,
    marginBottom: 13,
  },
  details: {
    paddingHorizontal: 16,
  },
  infoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 15,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  infoLabel: {
    flex: 1,
  },
  infoValue: {
    flex: 1.15,
    textAlign: "right",
  },
  notes: {
    padding: 17,
  },
  primaryButton: {
    minHeight: 53,
    marginTop: 23,
    paddingHorizontal: 15,
    borderRadius: radius.small,
    backgroundColor: colors.primary,
    flexDirection: "row",
    gap: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  outlineButton: {
    minHeight: 53,
    marginTop: 22,
    borderRadius: radius.small,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    flexDirection: "row",
    gap: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  disabled: {
    opacity: 0.6,
  },
  error: {
    marginTop: 13,
  },
  receiptNote: {
    marginTop: 14,
    lineHeight: 19,
  },
  backBottom: {
    paddingVertical: 20,
    alignItems: "center",
    marginBottom: 12,
  },
  state: {
    padding: 28,
    marginTop: 25,
    alignItems: "center",
    gap: 13,
  },
});

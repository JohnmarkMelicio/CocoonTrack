import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useLocalSearchParams } from "expo-router";
import { doc, onSnapshot, Timestamp } from "firebase/firestore";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { BodyText, Page, Surface } from "@/components/ui/kit";
import { db } from "@/services/firebase/config";
import { colors, radius } from "@/theme/tokens";

type Movement = {
  id: string;
  inventoryId: string;
  batchId: string;
  product: "Cocoon" | "Raw Silk";
  direction: "IN" | "OUT";
  quantityKg: number;
  previousQuantityKg: number;
  newQuantityKg: number;
  reason: string;
  performedBy: string;
  createdAt: string;
  source: "farmer_purchase" | "production" | "general";
  classification: string;
  silkwormCode: string;
  purchaseId: string;
  farmerId: string;
  lineIndex: number | null;
  productionId: string;
};

type PurchaseDetails = {
  farmerName: string;
  purchaseDate: string;
};

function readText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function formatDateTime(value: unknown): string {
  if (!(value instanceof Timestamp)) return "Not recorded";

  return value.toDate().toLocaleString("en-PH", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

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

// Full-width rows keep long IDs readable.
function ReferenceRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.referenceRow}>
      <BodyText size={12} tone={colors.muted}>
        {label}
      </BodyText>

      <Text selectable style={styles.referenceValue}>
        {value || "Not recorded"}
      </Text>
    </View>
  );
}

export default function MovementDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const movementId = typeof id === "string" ? id : "";

  const [movement, setMovement] = useState<Movement | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [purchase, setPurchase] = useState<PurchaseDetails | null>(null);
  const [purchaseLoading, setPurchaseLoading] = useState(false);
  const [purchaseError, setPurchaseError] = useState("");

  // Load the exact transaction selected in history.
  useEffect(() => {
    setLoading(true);
    setError("");
    setMovement(null);

    if (!movementId) {
      setError("Invalid stock movement ID.");
      setLoading(false);
      return;
    }

    return onSnapshot(
      doc(db, "stockMovements", movementId),
      (snapshot) => {
        if (!snapshot.exists()) {
          setMovement(null);
          setError("Stock movement record not found.");
          setLoading(false);
          return;
        }

        const d = snapshot.data();

        if (
          typeof d.inventoryId !== "string" ||
          typeof d.batchId !== "string" ||
          (d.product !== "Cocoon" && d.product !== "Raw Silk") ||
          (d.direction !== "IN" && d.direction !== "OUT") ||
          typeof d.quantityKg !== "number" ||
          !Number.isFinite(d.quantityKg) ||
          typeof d.previousQuantityKg !== "number" ||
          !Number.isFinite(d.previousQuantityKg) ||
          typeof d.newQuantityKg !== "number" ||
          !Number.isFinite(d.newQuantityKg) ||
          typeof d.reason !== "string" ||
          typeof d.performedBy !== "string"
        ) {
          setMovement(null);
          setError("This movement contains invalid information.");
          setLoading(false);
          return;
        }

        setMovement({
          id: snapshot.id,
          inventoryId: d.inventoryId,
          batchId: d.batchId,
          product: d.product,
          direction: d.direction,
          quantityKg: d.quantityKg,
          previousQuantityKg: d.previousQuantityKg,
          newQuantityKg: d.newQuantityKg,
          reason: d.reason,
          performedBy: d.performedBy,
          createdAt: formatDateTime(d.createdAt),
          source:
            d.source === "farmer_purchase"
              ? "farmer_purchase"
              : d.source === "production"
                ? "production"
                : "general",
          classification: ["AA", "A", "B", "C"].includes(d.classification)
            ? d.classification
            : "",
          silkwormCode:
            typeof d.silkwormCode === "string" &&
            /^SW(10[1-9]|11[0-6])$/.test(d.silkwormCode)
              ? d.silkwormCode
              : "",
          purchaseId: readText(d.purchaseId),
          farmerId: readText(d.farmerId),
          lineIndex:
            typeof d.lineIndex === "number" && Number.isInteger(d.lineIndex)
              ? d.lineIndex
              : null,
          productionId: readText(d.productionId),
        });

        setError("");
        setLoading(false);
      },
      (firebaseError) => {
        console.error("Movement details error:", firebaseError);
        setMovement(null);
        setError("Unable to load stock movement details.");
        setLoading(false);
      },
    );
  }, [movementId]);

  // Use the original farmer-name snapshot and purchase date.
  // Do not infer these from today's farmer registry.
  const purchaseId =
    movement?.source === "farmer_purchase" ? movement.purchaseId : "";

  useEffect(() => {
    setPurchase(null);
    setPurchaseError("");

    if (!purchaseId) {
      setPurchaseLoading(false);
      return;
    }

    setPurchaseLoading(true);

    return onSnapshot(
      doc(db, "cocoonPurchases", purchaseId),
      (snapshot) => {
        if (!snapshot.exists()) {
          setPurchase(null);
          setPurchaseError("Linked purchase is unavailable.");
        } else {
          const d = snapshot.data();

          setPurchase({
            farmerName: readText(d.farmerNameSnapshot),
            purchaseDate: readText(d.purchaseDate),
          });
          setPurchaseError("");
        }

        setPurchaseLoading(false);
      },
      (firebaseError) => {
        console.error("Purchase details error:", firebaseError);
        setPurchase(null);
        setPurchaseError("Unable to load linked farmer purchase.");
        setPurchaseLoading(false);
      },
    );
  }, [purchaseId]);

  function goBack() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)/movements");
    }
  }

  if (loading) {
    return (
      <Page>
        <View style={styles.state}>
          <ActivityIndicator size="large" color={colors.primary} />

          <BodyText size={13} tone={colors.muted}>
            Loading movement details...
          </BodyText>
        </View>
      </Page>
    );
  }

  if (!movement || error) {
    return (
      <Page>
        <Surface style={styles.state}>
          <BodyText size={17} weight="bold" tone={colors.primary}>
            Movement unavailable
          </BodyText>

          <BodyText size={12} tone={colors.muted}>
            {error || "Transaction not found."}
          </BodyText>
        </Surface>

        <Pressable style={styles.primaryButton} onPress={goBack}>
          <BodyText size={13} weight="bold" tone={colors.surface}>
            Back to stock movements
          </BodyText>
        </Pressable>
      </Page>
    );
  }

  const isStockIn = movement.direction === "IN";

  const sourceLabel =
    movement.source === "farmer_purchase"
      ? "From Farmer Purchase"
      : movement.source === "production"
        ? "From Production"
        : "From Stock Movements";

  return (
    <Page>
      {/* Back navigation */}
      <Pressable style={styles.back} onPress={goBack}>
        <Ionicons name="arrow-back" size={21} color={colors.primary} />

        <BodyText size={13} weight="semibold" tone={colors.primary}>
          Stock movements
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
        Movement details
      </BodyText>

      <BodyText size={13} tone={colors.muted} style={styles.subtitle}>
        View recorded stock transaction information.
      </BodyText>

      {/* Green summary card */}
      <View style={styles.hero}>
        <View style={styles.heroTop}>
          <View style={styles.heroIcon}>
            <Ionicons
              name={isStockIn ? "arrow-down-outline" : "arrow-up-outline"}
              size={25}
              color={colors.surface}
            />
          </View>

          <View style={styles.heroBadge}>
            <BodyText size={11} weight="semibold" tone={colors.surface}>
              {isStockIn ? "Stock-In" : "Stock-Out"}
            </BodyText>
          </View>
        </View>

        <BodyText size={12} tone="#DCE9DC" style={styles.heroCaption}>
          {movement.product} · {sourceLabel}
        </BodyText>

        <BodyText
          size={25}
          weight="bold"
          tone={colors.surface}
          style={styles.batchId}
        >
          {movement.batchId}
        </BodyText>

        <View style={styles.heroDivider} />

        <BodyText size={12} tone="#DCE9DC">
          Transaction quantity
        </BodyText>

        <BodyText
          size={30}
          weight="bold"
          tone={colors.surface}
          style={styles.quantity}
        >
          {isStockIn ? "+" : "-"}
          {movement.quantityKg.toFixed(3)} kg
        </BodyText>
      </View>

      {/* Clear trace label for viewers; never changes inventory. */}
      <Surface style={styles.traceSummary}>
        <BodyText size={13} weight="bold" tone={colors.primary}>
          {sourceLabel}
        </BodyText>
        <BodyText
          size={12}
          tone={colors.secondary}
          style={styles.traceDescription}
        >
          {movement.source === "production"
            ? "This Stock-In is the audit record of finished production being received into Inventory. It is not an extra stock addition."
            : movement.source === "farmer_purchase"
              ? "This Stock-In records cocoons received from a farmer. The farmer purchase and inventory stock are linked."
              : isStockIn
                ? "This stock was received through General Stock-In, not through Production or Farmer Purchase."
                : "This Stock-Out reduced the linked inventory balance. View Inventory for its current quantity."}
        </BodyText>
      </Surface>

      {/* Transaction information */}
      <BodyText
        size={17}
        weight="bold"
        tone={colors.primary}
        style={styles.sectionTitle}
      >
        Transaction information
      </BodyText>

      <Surface style={styles.details}>
        <InfoRow label="Batch ID" value={movement.batchId} />

        <InfoRow label="Product" value={movement.product} />

        <InfoRow
          label="Movement type"
          value={isStockIn ? "Stock-In" : "Stock-Out"}
        />

        <InfoRow label="Record source" value={sourceLabel} />
        {isStockIn && (
          <InfoRow
            label="Stock-In method"
            value={
              movement.source === "production"
                ? "Automatic (linked receipt)"
                : movement.source === "farmer_purchase"
                  ? "Linked Farmer Purchase"
                  : "General Stock-In"
            }
          />
        )}

        <InfoRow
          label="Quantity"
          value={`${movement.quantityKg.toFixed(3)} kg`}
        />

        <InfoRow
          label="Previous balance"
          value={`${movement.previousQuantityKg.toFixed(3)} kg`}
        />

        <InfoRow
          label="New balance"
          value={`${movement.newQuantityKg.toFixed(3)} kg`}
        />

        <InfoRow label="Date recorded" value={movement.createdAt} />
      </Surface>

      {/* Cocoon attributes from this specific movement */}
      {movement.product === "Cocoon" && isStockIn && (
        <>
          <BodyText
            size={17}
            weight="bold"
            tone={colors.primary}
            style={styles.sectionTitle}
          >
            Cocoon information
          </BodyText>

          <Surface style={styles.details}>
            <InfoRow
              label="Classification"
              value={
                movement.classification
                  ? `Class ${movement.classification}`
                  : "Not recorded"
              }
            />

            <InfoRow
              label="Silkworm Code"
              value={movement.silkwormCode || "Not recorded"}
            />
          </Surface>
        </>
      )}

      {/* Farmer Purchase information */}
      {movement.source === "farmer_purchase" && (
        <>
          <BodyText
            size={17}
            weight="bold"
            tone={colors.primary}
            style={styles.sectionTitle}
          >
            Farmer purchase information
          </BodyText>

          <Surface style={styles.details}>
            {purchaseLoading ? (
              <View style={styles.inlineLoading}>
                <ActivityIndicator color={colors.primary} />

                <BodyText size={12} tone={colors.muted}>
                  Loading linked purchase...
                </BodyText>
              </View>
            ) : (
              <>
                <InfoRow
                  label="Farmer name"
                  value={purchase?.farmerName || "Not available"}
                />

                <InfoRow
                  label="Purchase date"
                  value={purchase?.purchaseDate || "Not available"}
                />

                <InfoRow
                  label="Purchase line"
                  value={
                    movement.lineIndex !== null
                      ? String(movement.lineIndex + 1)
                      : "Not recorded"
                  }
                />

                {purchaseError !== "" && (
                  <BodyText
                    size={11}
                    tone={colors.danger}
                    style={styles.smallNote}
                  >
                    {purchaseError}
                  </BodyText>
                )}
              </>
            )}
          </Surface>
        </>
      )}

      {/* Original reason */}
      <BodyText
        size={17}
        weight="bold"
        tone={colors.primary}
        style={styles.sectionTitle}
      >
        Reason
      </BodyText>

      <Surface style={styles.notes}>
        <BodyText size={13} tone={colors.text}>
          {movement.reason}
        </BodyText>
      </Surface>

      {/* Full-width references */}
      <BodyText
        size={17}
        weight="bold"
        tone={colors.primary}
        style={styles.sectionTitle}
      >
        Record references
      </BodyText>

      <Surface style={styles.referenceCard}>
        <ReferenceRow label="Movement ID" value={movement.id} />

        <ReferenceRow label="Inventory ID" value={movement.inventoryId} />

        {movement.source === "farmer_purchase" && (
          <>
            <ReferenceRow label="Farmer ID" value={movement.farmerId} />

            <ReferenceRow label="Purchase ID" value={movement.purchaseId} />
          </>
        )}

        {movement.source === "production" && (
          <ReferenceRow label="Production ID" value={movement.productionId} />
        )}

        <ReferenceRow label="Recorded by (UID)" value={movement.performedBy} />
      </Surface>

      {/* Linked Inventory */}
      <Pressable
        style={styles.outlineButton}
        onPress={() =>
          router.push({
            pathname: "/inventory/[id]",
            params: {
              id: movement.inventoryId,
            },
          })
        }
      >
        <Ionicons name="cube-outline" size={18} color={colors.primary} />

        <BodyText size={13} weight="semibold" tone={colors.primary}>
          View inventory batch
        </BodyText>
      </Pressable>

      {/* Linked Production */}
      {movement.source === "production" && movement.productionId !== "" && (
        <Pressable
          style={styles.outlineButton}
          onPress={() =>
            router.push({
              pathname: "/production/[id]",
              params: {
                id: movement.productionId,
              },
            })
          }
        >
          <Ionicons name="layers-outline" size={18} color={colors.primary} />

          <BodyText size={13} weight="semibold" tone={colors.primary}>
            View production record
          </BodyText>
        </Pressable>
      )}

      <Pressable style={styles.backBottom} onPress={goBack}>
        <BodyText size={13} weight="semibold" tone={colors.secondary}>
          Back to stock movements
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
    alignItems: "center",
    justifyContent: "space-between",
  },
  heroIcon: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: "#405B46",
    alignItems: "center",
    justifyContent: "center",
  },
  heroBadge: {
    borderWidth: 1,
    borderColor: "#729078",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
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
  sectionTitle: {
    marginTop: 27,
    marginBottom: 13,
  },
  traceSummary: {
    padding: 16,
    marginTop: 14,
  },
  traceDescription: {
    marginTop: 7,
    lineHeight: 19,
  },
  details: {
    paddingHorizontal: 16,
  },
  infoRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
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
  referenceCard: {
    paddingHorizontal: 16,
  },
  referenceRow: {
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: 7,
  },
  referenceValue: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.text,
    lineHeight: 19,
  },
  inlineLoading: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    paddingVertical: 18,
  },
  smallNote: {
    paddingVertical: 12,
    lineHeight: 17,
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
  primaryButton: {
    minHeight: 53,
    marginTop: 23,
    borderRadius: radius.small,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  backBottom: {
    paddingVertical: 20,
    alignItems: "center",
    marginBottom: 12,
  },
  state: {
    marginTop: 25,
    padding: 28,
    alignItems: "center",
    gap: 13,
  },
});

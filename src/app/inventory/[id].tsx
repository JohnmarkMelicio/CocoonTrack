import { useEffect, useState } from "react";

import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

import { router, useLocalSearchParams } from "expo-router";

import Ionicons from "@expo/vector-icons/Ionicons";

import {
  collection,
  doc,
  onSnapshot,
  query,
  Timestamp,
  where,
} from "firebase/firestore";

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
  inventoryOriginLabel,
  subscribeToInventoryAdmin,
  subscribeToInventoryRecord,
  type InventoryRecord,
} from "@/features/inventory/inventoryService";

import { db } from "@/services/firebase/config";
import { colors, radius } from "@/theme/tokens";

// ==========================================
// FARMER PURCHASE TYPES
// ==========================================

interface FarmerPurchaseMovement {
  id: string;
  purchaseId: string;
  farmerId: string;
  classification: string;
  silkwormCode: string;
  quantityKg: number;
}

interface FarmerPurchaseDetails {
  farmerName: string;
  farmerId: string;
  purchaseDate: string;
}

// Read-only audit entries from stockMovements. No stock balances are calculated here.
interface LinkedMovement {
  id: string;
  direction: "IN" | "OUT";
  source: "production" | "farmer_purchase" | "general";
  productionId: string;
  quantityKg: number;
  previousQuantityKg: number;
  reason: string;
  createdAtText: string;
  createdAtMs: number;
}

// Keep the record origin separate from the movement type.
// The names here are viewer-facing; Firestore source values remain unchanged.
function movementRecordSource(movement: LinkedMovement): string {
  if (movement.source === "production") return "From Production";
  if (movement.source === "farmer_purchase") return "From Farmer Purchase";
  return "From Stock Movements";
}

function movementSourceName(movement: LinkedMovement): string {
  const source = movementRecordSource(movement);
  if (movement.source === "production") return `${source} · Automatic Stock-In`;
  if (movement.source === "farmer_purchase") return `${source} · Stock-In`;
  return `${source} · ${movement.direction === "IN" ? "Stock-In" : "Stock-Out"}`;
}

// ==========================================
// REUSABLE INFORMATION ROW
// ==========================================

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

  const params = useLocalSearchParams<{ id: string }>();

  const id = typeof params.id === "string" ? params.id : "";

  const [item, setItem] = useState<InventoryRecord | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [canManage, setCanManage] = useState(false);

  // ==========================================
  // FARMER PURCHASE STATE - NEW
  // ==========================================

  // Farmer purchase details are linked through
  // the original Stock-In movement.
  //
  // Do not copy these fields into inventory or
  // modify inventory quantities on this screen.

  const [purchaseMovement, setPurchaseMovement] =
    useState<FarmerPurchaseMovement | null>(null);

  const [purchaseDetails, setPurchaseDetails] =
    useState<FarmerPurchaseDetails | null>(null);

  const [linkedMovements, setLinkedMovements] = useState<LinkedMovement[]>([]);
  const [movementLoading, setMovementLoading] = useState(false);
  const [purchaseLoading, setPurchaseLoading] = useState(false);

  const [movementError, setMovementError] = useState("");
  const [purchaseError, setPurchaseError] = useState("");

  // ==========================================
  // LOAD SELECTED INVENTORY RECORD
  // ==========================================

  useEffect(() => {
    if (!id) {
      setItem(null);
      setLoading(false);
      return;
    }

    setLoading(true);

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

  // ==========================================
  // CHECK ADMINISTRATOR PERMISSION
  // ==========================================

  useEffect(() => {
    if (!user) {
      setCanManage(false);
      return;
    }

    const unsubscribe = subscribeToInventoryAdmin(user.uid, setCanManage);

    return () => unsubscribe();
  }, [user?.uid]);

  // ==========================================
  // READ LINKED STOCK MOVEMENTS FOR THIS INVENTORY BATCH
  // ==========================================

  // The same subscription is used to find Farmer Purchase provenance.
  // Do not treat subsequent Stock-Outs as a change to the original source.
  useEffect(() => {
    setLinkedMovements([]);
    setPurchaseMovement(null);
    setMovementError("");

    if (!id) {
      setMovementLoading(false);
      return;
    }

    setMovementLoading(true);

    const movementsQuery = query(
      collection(db, "stockMovements"),
      where("inventoryId", "==", id),
    );

    return onSnapshot(
      movementsQuery,
      (snapshot) => {
        let original: FarmerPurchaseMovement | null = null;
        const history: LinkedMovement[] = [];

        snapshot.forEach((movement) => {
          const data = movement.data();

          if (
            data.inventoryId === id &&
            (data.direction === "IN" || data.direction === "OUT") &&
            typeof data.quantityKg === "number" &&
            Number.isFinite(data.quantityKg) &&
            typeof data.previousQuantityKg === "number" &&
            Number.isFinite(data.previousQuantityKg)
          ) {
            const createdAt =
              data.createdAt instanceof Timestamp
                ? data.createdAt.toDate()
                : null;

            history.push({
              id: movement.id,
              direction: data.direction,
              source:
                data.source === "production"
                  ? "production"
                  : data.source === "farmer_purchase"
                    ? "farmer_purchase"
                    : "general",
              productionId:
                typeof data.productionId === "string" ? data.productionId : "",
              quantityKg: data.quantityKg,
              previousQuantityKg: data.previousQuantityKg,
              reason: typeof data.reason === "string" ? data.reason : "",
              createdAtMs: createdAt?.getTime() ?? 0,
              createdAtText: createdAt
                ? createdAt.toLocaleString("en-PH", {
                    timeZone: "Asia/Manila",
                    year: "numeric",
                    month: "short",
                    day: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                  })
                : "Date not recorded",
            });
          }

          if (
            !original &&
            data.source === "farmer_purchase" &&
            data.product === "Cocoon" &&
            data.direction === "IN" &&
            typeof data.purchaseId === "string" &&
            typeof data.farmerId === "string" &&
            typeof data.classification === "string" &&
            typeof data.silkwormCode === "string" &&
            typeof data.quantityKg === "number" &&
            Number.isFinite(data.quantityKg)
          ) {
            original = {
              id: movement.id,
              purchaseId: data.purchaseId,
              farmerId: data.farmerId,
              classification: data.classification,
              silkwormCode: data.silkwormCode,
              quantityKg: data.quantityKg,
            };
          }
        });

        // Most recently recorded movement first; older records follow it.
        // Sorting uses actual Firestore timestamps, not formatted date strings.
        history.sort(
          (a, b) => b.createdAtMs - a.createdAtMs || b.id.localeCompare(a.id),
        );
        setLinkedMovements(history);
        setPurchaseMovement(original);
        setMovementError("");
        setMovementLoading(false);
      },
      (firebaseError) => {
        console.error(
          "Inventory movement history lookup error:",
          firebaseError,
        );
        setLinkedMovements([]);
        setPurchaseMovement(null);
        setMovementError(
          "Unable to load linked stock movements for this batch.",
        );
        setMovementLoading(false);
      },
    );
  }, [id]);

  // ==========================================
  // READ LINKED FARMER PURCHASE RECORD - NEW
  // ==========================================

  // Use the original purchase document to show
  // the registered farmer's historical name
  // and the actual purchase date.

  useEffect(() => {
    setPurchaseDetails(null);
    setPurchaseError("");

    if (!purchaseMovement) {
      setPurchaseLoading(false);
      return;
    }

    setPurchaseLoading(true);

    const unsubscribe = onSnapshot(
      doc(db, "cocoonPurchases", purchaseMovement.purchaseId),
      (snapshot) => {
        if (!snapshot.exists()) {
          setPurchaseDetails(null);
          setPurchaseError("The linked farmer purchase record was not found.");
          setPurchaseLoading(false);
          return;
        }

        const data = snapshot.data();

        // Verify that the purchase contains the
        // selected inventory batch and movement.
        const matchingLine = Array.isArray(data.lines)
          ? data.lines.find(
              (line: unknown) =>
                typeof line === "object" &&
                line !== null &&
                "inventoryId" in line &&
                "movementId" in line &&
                line.inventoryId === id &&
                line.movementId === purchaseMovement.id,
            )
          : null;

        if (
          data.source !== "farmer_purchase" ||
          data.farmerId !== purchaseMovement.farmerId ||
          typeof data.farmerNameSnapshot !== "string" ||
          typeof data.purchaseDate !== "string" ||
          !matchingLine
        ) {
          setPurchaseDetails(null);
          setPurchaseError(
            "The linked purchase details could not be verified.",
          );
          setPurchaseLoading(false);
          return;
        }

        setPurchaseDetails({
          farmerName: data.farmerNameSnapshot,
          farmerId: data.farmerId,
          purchaseDate: data.purchaseDate,
        });

        setPurchaseError("");
        setPurchaseLoading(false);
      },
      (firebaseError) => {
        console.error("Linked farmer purchase lookup error:", firebaseError);

        setPurchaseDetails(null);
        setPurchaseError("Unable to load the linked purchase information.");

        setPurchaseLoading(false);
      },
    );

    return () => unsubscribe();
  }, [id, purchaseMovement?.id, purchaseMovement?.purchaseId]);

  // ==========================================
  // EDIT INVENTORY
  // ==========================================

  function openEdit() {
    if (!item) return;

    router.push({
      pathname: "/inventory/edit/[id]",
      params: { id: item.id },
    });
  }

  // ==========================================
  // LOADING STATE
  // ==========================================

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

  // ==========================================
  // UNAVAILABLE RECORD
  // ==========================================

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

  // ==========================================
  // TRACEABLE SOURCE (without editing stored inventory)
  // ==========================================

  // A new batch normally has a starting IN movement from balance 0.
  // Opening Stock does not produce an automatic Stock-In; older data
  // may also lack source records, so label that case as unverified.
  const firstMovement =
    linkedMovements.length > 0
      ? linkedMovements[linkedMovements.length - 1]
      : null;
  const originIsVerified =
    firstMovement?.direction === "IN" && firstMovement.previousQuantityKg === 0;
  const originalSource = item.originalSource
    ? inventoryOriginLabel(item.originalSource)
    : movementLoading
      ? "Checking linked movements..."
      : movementError
        ? "Could not verify source"
        : originIsVerified && firstMovement
          ? movementRecordSource(firstMovement)
          : linkedMovements.length === 0
            ? "From Inventory (unverified)"
            : "Original source not verified";

  // Not every record has a separate Stock-In. Opening Stock is registered
  // directly in Inventory, while Production creates a linked Stock-In.
  const stockInMethod =
    item.originalSource === "inventory"
      ? "Opening Stock (direct registration)"
      : movementLoading
        ? "Checking..."
        : movementError
          ? "Unavailable"
          : originIsVerified && firstMovement
            ? firstMovement.source === "production"
              ? "Automatic"
              : firstMovement.source === "farmer_purchase"
                ? "Linked Farmer Purchase"
                : "General Stock-In"
            : "No verified initial Stock-In";

  // ==========================================
  // MAIN SCREEN
  // ==========================================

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

      {/* =====================================
          EXISTING RECORD INFORMATION
      ===================================== */}

      <SectionHeading
        title="Record information"
        caption="Details for the selected batch"
      />

      <Surface style={styles.details}>
        <InfoRow label="Record ID" value={item.id} />

        <InfoRow label="Batch ID" value={item.batchId} />

        <InfoRow label="Product" value={item.product} />

        {item.product === "Cocoon" && !movementLoading && !purchaseMovement && (
          <>
            <InfoRow
              label="Cocoon classification"
              value={
                item.classification
                  ? `Class ${item.classification}`
                  : "Not recorded"
              }
            />

            <InfoRow
              label="Silkworm Code"
              value={item.silkwormCode ?? "Not recorded"}
            />
          </>
        )}

        <InfoRow label="Storage location" value={item.storageLocation} />

        <InfoRow label="Last updated" value={item.lastUpdated} />

        <View style={styles.statusRow}>
          <BodyText size={12} tone={colors.muted}>
            Status
          </BodyText>

          <LabelPill text={item.quantityKg > 0 ? "In stock" : "Out of stock"} />
        </View>
      </Surface>

      {/* =====================================
          FARMER PURCHASE INFORMATION - NEW
      ===================================== */}

      {item.product === "Cocoon" && movementLoading && (
        <Surface style={styles.lookupCard}>
          <ActivityIndicator size="small" color={colors.primary} />

          <BodyText size={12} tone={colors.muted}>
            Checking batch source...
          </BodyText>
        </Surface>
      )}

      {item.product === "Cocoon" && movementError !== "" && (
        <Surface style={styles.lookupCard}>
          <BodyText size={12} tone={colors.danger}>
            {movementError}
          </BodyText>
        </Surface>
      )}

      {item.product === "Cocoon" && purchaseMovement && (
        <>
          <View style={styles.purchaseHeading}>
            <SectionHeading
              title="Farmer purchase information"
              caption="Original source and purchase details for this batch"
            />
          </View>

          <Surface style={styles.details}>
            <InfoRow label="Record source" value="From Farmer Purchase" />

            <InfoRow
              label="Farmer name"
              value={purchaseDetails?.farmerName ?? "Unavailable"}
            />

            <InfoRow
              label="Farmer ID"
              value={purchaseDetails?.farmerId ?? purchaseMovement.farmerId}
            />

            <InfoRow
              label="Classification"
              value={`Class ${purchaseMovement.classification}`}
            />

            <InfoRow
              label="Silkworm Code"
              value={purchaseMovement.silkwormCode}
            />

            <InfoRow
              label="Original quantity"
              value={`${purchaseMovement.quantityKg.toFixed(3)} kg`}
            />

            <InfoRow
              label="Purchase date"
              value={purchaseDetails?.purchaseDate ?? "Unavailable"}
            />

            <InfoRow label="Purchase ID" value={purchaseMovement.purchaseId} />

            <InfoRow label="Stock-In movement ID" value={purchaseMovement.id} />
          </Surface>

          {purchaseLoading && (
            <Surface style={styles.lookupCard}>
              <ActivityIndicator size="small" color={colors.primary} />

              <BodyText size={12} tone={colors.muted}>
                Loading linked purchase information...
              </BodyText>
            </Surface>
          )}

          {purchaseError !== "" && (
            <Surface style={styles.lookupCard}>
              <BodyText size={12} tone={colors.danger}>
                {purchaseError}
              </BodyText>
            </Surface>
          )}
        </>
      )}

      {/* Origin and complete movement trail: read-only and cross-linked. */}
      <View style={styles.traceHeading}>
        <SectionHeading
          title="Stock source and history"
          caption="Newest movements first; Stock-In is not an additional production"
        />
      </View>

      <Surface style={styles.details}>
        <InfoRow label="Record source" value={originalSource} />
        <InfoRow label="Stock-In method" value={stockInMethod} />
        <InfoRow
          label="Recorded movements"
          value={
            movementLoading
              ? "Loading..."
              : movementError
                ? "Unavailable"
                : String(linkedMovements.length)
          }
        />
        {!movementLoading &&
          !movementError &&
          !item.originalSource &&
          !originIsVerified && (
            <BodyText size={11} tone={colors.muted} style={styles.traceNote}>
              No verified initial Stock-In is linked to this batch. This can be
              normal for Opening Stock registered directly in Inventory, or for
              older records. The original source is not proven by history alone.
            </BodyText>
          )}
      </Surface>

      {!movementLoading && !movementError && linkedMovements.length === 0 && (
        <Surface style={styles.lookupCard}>
          <BodyText size={12} tone={colors.muted}>
            No Stock-In or Stock-Out movements are linked to this batch yet.
            Registering Opening Stock does not automatically create a Stock-In.
          </BodyText>
        </Surface>
      )}

      {!movementLoading && !movementError && linkedMovements.length > 0 && (
        <BodyText
          size={12}
          weight="semibold"
          tone={colors.secondary}
          style={styles.historyOrder}
        >
          Movement history · Newest first
        </BodyText>
      )}

      {!movementLoading &&
        !movementError &&
        linkedMovements.slice(0, 25).map((entry) => (
          <Surface key={entry.id} style={styles.traceCard}>
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                router.push({
                  pathname: "/movements/[id]",
                  params: { id: entry.id },
                })
              }
            >
              <View style={styles.traceTop}>
                <BodyText
                  size={13}
                  weight="semibold"
                  tone={colors.primary}
                  style={styles.traceTitle}
                >
                  {movementSourceName(entry)}
                </BodyText>
                <Ionicons
                  name="chevron-forward-outline"
                  size={18}
                  color={colors.secondary}
                />
              </View>
              <BodyText size={12} tone={colors.text}>
                {entry.direction === "IN" ? "+" : "−"}
                {entry.quantityKg.toFixed(3)} kg
                {" · "}
                {entry.createdAtText}
              </BodyText>
              <BodyText size={11} tone={colors.muted} style={styles.traceNote}>
                {entry.reason || "View linked movement details"}
              </BodyText>
            </Pressable>
            {entry.source === "production" && entry.productionId !== "" && (
              <Pressable
                accessibilityRole="button"
                style={styles.productionLink}
                onPress={() =>
                  router.push({
                    pathname: "/production/[id]",
                    params: { id: entry.productionId },
                  })
                }
              >
                <Ionicons
                  name="layers-outline"
                  size={16}
                  color={colors.primary}
                />
                <BodyText size={12} weight="semibold" tone={colors.primary}>
                  View linked production
                </BodyText>
              </Pressable>
            )}
          </Surface>
        ))}
      {linkedMovements.length > 25 && !movementLoading && !movementError && (
        <BodyText size={11} tone={colors.muted} style={styles.traceNote}>
          Showing the 25 most recent movements out of {linkedMovements.length}.
        </BodyText>
      )}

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

// ==========================================
// STYLES
// ==========================================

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

  traceHeading: {
    marginTop: 24,
  },
  traceCard: {
    padding: 15,
    marginTop: 10,
  },
  traceTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 7,
    gap: 8,
  },
  traceTitle: {
    flex: 1,
  },
  traceNote: {
    marginTop: 9,
    marginBottom: 9,
    lineHeight: 18,
  },
  productionLink: {
    marginTop: 9,
    borderTopWidth: 1,
    borderTopColor: colors.faint,
    paddingTop: 12,
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
  },
  historyOrder: {
    marginTop: 16,
    marginBottom: 8,
  },

  // Farmer purchase additions.
  purchaseHeading: {
    marginTop: 24,
  },

  lookupCard: {
    marginTop: 13,
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
});

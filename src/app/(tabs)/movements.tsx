import { useEffect, useState } from "react";

import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";

import { BodyText, Page, SectionHeading, Surface } from "@/components/ui/kit";

import { useAuth } from "@/features/auth/AuthProvider";

import {
  subscribeToInventory,
  subscribeToInventoryAdmin,
  type InventoryRecord,
} from "@/features/inventory/inventoryService";

import StockMovementForm from "@/features/stock-movements/components/StockMovementForm";

import {
  subscribeToStockMovements,
  type StockMovementRecord,
} from "@/features/stock-movements/stockMovementService";

import { colors } from "@/theme/tokens";

type RecordingMode = "movement" | "farmer";

export default function MovementsScreen() {
  const { user } = useAuth();

  const [recordingMode, setRecordingMode] = useState<RecordingMode | null>(
    null,
  );

  const [formBusy, setFormBusy] = useState(false);

  const [inventory, setInventory] = useState<InventoryRecord[]>([]);

  const [movements, setMovements] = useState<StockMovementRecord[]>([]);

  const [inventoryLoading, setInventoryLoading] = useState(true);
  const [movementsLoading, setMovementsLoading] = useState(true);
  const [permissionLoading, setPermissionLoading] = useState(true);

  const [canManage, setCanManage] = useState(false);
  const [inventoryError, setInventoryError] = useState("");
  const [movementError, setMovementError] = useState("");

  // Existing real-time inventory subscription.
  useEffect(() => {
    const unsubscribe = subscribeToInventory(
      (records) => {
        setInventory(records);
        setInventoryError("");
        setInventoryLoading(false);
      },
      (error) => {
        console.error("Inventory loading error:", error);
        setInventoryError("Unable to load inventory.");
        setInventoryLoading(false);
      },
    );

    return () => unsubscribe();
  }, []);

  // Existing real-time movement subscription.
  useEffect(() => {
    const unsubscribe = subscribeToStockMovements(
      (records) => {
        setMovements(records);
        setMovementError("");
        setMovementsLoading(false);
      },
      (error) => {
        console.error("Movement loading error:", error);
        setMovementError("Unable to load stock movement history.");
        setMovementsLoading(false);
      },
    );

    return () => unsubscribe();
  }, []);

  // Existing Administrator permission check.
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

  const loading = inventoryLoading || movementsLoading || permissionLoading;
  const showHistory = !canManage || recordingMode === null;

  return (
    <Page>
      {/* Header */}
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
            Stock movements
          </BodyText>

          <BodyText size={13} tone={colors.muted} style={styles.subtitle}>
            Manage incoming and outgoing stock.
          </BodyText>
        </View>

        <View style={styles.headerIcon}>
          <Ionicons
            name="swap-horizontal-outline"
            size={24}
            color={colors.primary}
          />
        </View>
      </View>

      {/* Loading */}
      {loading && (
        <Surface style={styles.messageCard}>
          <ActivityIndicator size="large" color={colors.primary} />

          <BodyText size={13} tone={colors.muted} style={styles.messageText}>
            Loading stock movements...
          </BodyText>
        </Surface>
      )}

      {/* Database errors */}
      {!loading && (inventoryError !== "" || movementError !== "") && (
        <Surface style={styles.messageCard}>
          <Ionicons
            name="alert-circle-outline"
            size={29}
            color={colors.danger}
          />

          <BodyText size={13} tone={colors.danger} style={styles.messageText}>
            {inventoryError || movementError}
          </BodyText>
        </Surface>
      )}

      {/* Existing Administrator actions */}
      {!loading && !inventoryError && !movementError && canManage && (
        <View style={styles.formSection}>
          <SectionHeading
            title="Record a transaction"
            caption="Stock-In, Farmer Purchase, or Stock-Out"
          />

          {recordingMode === null && (
            <Pressable
              accessibilityRole="button"
              disabled={formBusy}
              onPress={() => setRecordingMode("movement")}
              style={styles.openFormButton}
            >
              <Ionicons
                name="add-circle-outline"
                size={21}
                color={colors.surface}
              />
              <BodyText size={14} weight="bold" tone={colors.surface}>
                Record transaction
              </BodyText>
            </Pressable>
          )}

          {/* Existing collapsible recording form */}
          {recordingMode !== null && (
            <View style={styles.expandedForm}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close recording form"
                disabled={formBusy}
                onPress={() => setRecordingMode(null)}
                style={[styles.closeButton, formBusy && styles.disabledButton]}
              >
                <Ionicons
                  name="close-outline"
                  size={19}
                  color={colors.secondary}
                />

                <BodyText size={12} weight="semibold" tone={colors.secondary}>
                  Close form
                </BodyText>
              </Pressable>

              <StockMovementForm
                key={recordingMode}
                inventory={inventory}
                mode={recordingMode}
                onBusyChange={setFormBusy}
                onRecorded={() => setRecordingMode(null)}
              />
            </View>
          )}
        </View>
      )}

      {/* Existing Staff view-only notice */}
      {!loading && !canManage && !inventoryError && !movementError && (
        <Surface style={styles.readOnlyCard}>
          <Ionicons
            name="lock-closed-outline"
            size={23}
            color={colors.secondary}
          />

          <View style={styles.readOnlyText}>
            <BodyText size={14} weight="semibold" tone={colors.primary}>
              View-only access
            </BodyText>

            <BodyText
              size={12}
              tone={colors.muted}
              style={styles.readOnlyDescription}
            >
              Only authorized administrators can record stock movements.
            </BodyText>
          </View>
        </Surface>
      )}

      {/* History is hidden while recording. */}
      {showHistory && (
        <View style={styles.historySection}>
          <SectionHeading
            title="Movement history"
            caption="Recent stock-in and stock-out transactions"
          />

          {!movementsLoading &&
            movementError === "" &&
            movements.length === 0 && (
              <Surface style={styles.emptyCard}>
                <Ionicons
                  name="receipt-outline"
                  size={30}
                  color={colors.secondary}
                />

                <BodyText
                  size={14}
                  weight="semibold"
                  tone={colors.primary}
                  style={styles.emptyTitle}
                >
                  No transactions yet
                </BodyText>

                <BodyText
                  size={12}
                  tone={colors.muted}
                  style={styles.emptyDescription}
                >
                  Recorded stock movements will appear here.
                </BodyText>
              </Surface>
            )}

          {movements.slice(0, 10).map((movement) => {
            const isStockIn = movement.direction === "IN";

            const relatedBatch = inventory.find(
              (item) => item.id === movement.inventoryId,
            );

            return (
              <Surface key={movement.id} style={styles.movementCard}>
                {/* Transaction header */}
                <View style={styles.cardHeader}>
                  <View
                    style={[styles.movementIcon, !isStockIn && styles.outIcon]}
                  >
                    <Ionicons
                      name={
                        isStockIn ? "arrow-down-outline" : "arrow-up-outline"
                      }
                      size={20}
                      color={colors.primary}
                    />
                  </View>

                  <View style={styles.cardTitleGroup}>
                    <BodyText size={14} weight="bold" tone={colors.primary}>
                      {movement.batchId}
                    </BodyText>

                    <BodyText
                      size={11}
                      tone={colors.muted}
                      style={styles.productText}
                    >
                      {movement.product}
                      {relatedBatch?.isDemo ? " · Sample" : ""}
                    </BodyText>
                  </View>

                  <View style={styles.directionBadge}>
                    <BodyText
                      size={11}
                      weight="semibold"
                      tone={colors.secondary}
                    >
                      {isStockIn ? "Stock-In" : "Stock-Out"}
                    </BodyText>
                  </View>
                </View>

                <View style={styles.divider} />

                {/* Quantity */}
                <View style={styles.quantityRow}>
                  <BodyText size={23} weight="bold" tone={colors.primary}>
                    {isStockIn ? "+" : "-"}
                    {movement.quantityKg.toFixed(3)} kg
                  </BodyText>
                </View>

                {/* Balances */}
                <BodyText
                  size={12}
                  tone={colors.muted}
                  style={styles.balanceText}
                >
                  Balance: {movement.previousQuantityKg.toFixed(3)}
                  {" → "}
                  {movement.newQuantityKg.toFixed(3)} kg
                </BodyText>

                {/* Reason */}
                <BodyText
                  size={12}
                  tone={colors.text}
                  style={styles.reasonText}
                >
                  Reason: {movement.reason}
                </BodyText>

                {/* Date recorded */}
                <BodyText size={11} tone={colors.muted} style={styles.dateText}>
                  {movement.createdAt}
                </BodyText>

                {/* Recorder */}
                <BodyText
                  size={11}
                  tone={colors.muted}
                  style={styles.actorText}
                >
                  Recorded by user: {movement.performedBy.slice(0, 8)}…
                </BodyText>

                {/* NEW: Open separate details page */}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`View details for ${movement.batchId}`}
                  onPress={() =>
                    router.push({
                      pathname: "/movements/[id]",
                      params: {
                        id: movement.id,
                      },
                    })
                  }
                  style={styles.detailsButton}
                >
                  <BodyText size={12} weight="semibold" tone={colors.primary}>
                    View details
                  </BodyText>

                  <Ionicons
                    name="chevron-forward-outline"
                    size={18}
                    color={colors.primary}
                  />
                </Pressable>
              </Surface>
            );
          })}

          {/* Existing ten-record limit */}
          {movements.length > 10 && (
            <BodyText size={12} tone={colors.muted} style={styles.historyNote}>
              Showing the 10 most recent transactions.
            </BodyText>
          )}
        </View>
      )}
    </Page>
  );
}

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
    letterSpacing: -0.6,
  },
  subtitle: {
    marginTop: 6,
  },
  headerIcon: {
    width: 46,
    height: 46,
    borderRadius: 15,
    backgroundColor: colors.primarySoft,
    justifyContent: "center",
    alignItems: "center",
    marginLeft: 10,
  },
  formSection: {
    marginTop: 30,
  },
  openFormButton: {
    marginTop: 14,
    minHeight: 51,
    backgroundColor: colors.primary,
    borderRadius: 12,
    flexDirection: "row",
    gap: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  actionRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 14,
  },
  actionButton: {
    flex: 1,
    minHeight: 118,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
  activeAction: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  actionLabel: {
    textAlign: "center",
  },
  expandedForm: {
    marginTop: 20,
  },
  closeButton: {
    alignSelf: "flex-end",
    flexDirection: "row",
    gap: 5,
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  disabledButton: {
    opacity: 0.5,
  },
  historySection: {
    marginTop: 30,
    marginBottom: 20,
  },
  messageCard: {
    padding: 28,
    alignItems: "center",
    marginTop: 24,
  },
  messageText: {
    marginTop: 12,
    textAlign: "center",
  },
  readOnlyCard: {
    marginTop: 26,
    padding: 18,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  readOnlyText: {
    flex: 1,
  },
  readOnlyDescription: {
    marginTop: 6,
    lineHeight: 19,
  },
  emptyCard: {
    padding: 28,
    alignItems: "center",
  },
  emptyTitle: {
    marginTop: 12,
  },
  emptyDescription: {
    marginTop: 7,
    textAlign: "center",
    lineHeight: 19,
  },
  movementCard: {
    padding: 16,
    marginBottom: 11,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
  },
  movementIcon: {
    width: 42,
    height: 42,
    backgroundColor: colors.primarySoft,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  outIcon: {
    backgroundColor: "#F1EDE5",
  },
  cardTitleGroup: {
    flex: 1,
    marginLeft: 11,
  },
  productText: {
    marginTop: 3,
  },
  directionBadge: {
    backgroundColor: colors.primarySoft,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: 15,
  },
  quantityRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  balanceText: {
    marginTop: 8,
  },
  reasonText: {
    marginTop: 12,
    lineHeight: 19,
  },
  dateText: {
    marginTop: 12,
  },
  actorText: {
    marginTop: 5,
  },
  historyNote: {
    marginTop: 8,
    textAlign: "center",
  },
  detailsButton: {
    marginTop: 15,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
});

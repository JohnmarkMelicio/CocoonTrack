import { useCallback, useEffect, useMemo, useState } from "react";

import {
  ActivityIndicator,
  AppState,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from "react-native";

import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect } from "expo-router";
import { collection, onSnapshot, Timestamp } from "firebase/firestore";

import { BodyText, Page, SectionHeading, Surface } from "@/components/ui/kit";

import { useAuth } from "@/features/auth/AuthProvider";

import {
  subscribeToInventory,
  subscribeToInventoryAdmin,
  type InventoryRecord,
} from "@/features/inventory/inventoryService";

import type { StockMovementRecord } from "@/features/stock-movements/stockMovementService";
import { db } from "@/services/firebase/config";

import { colors, fonts } from "@/theme/tokens";

type ProductFilter = "All" | "Cocoon" | "Raw Silk";
type DirectionFilter = "All" | "IN" | "OUT";

// Use the same Philippine calendar month as Records Archive.
function movementMonthKey(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "undated";
  return new Date(ms + 8 * 60 * 60 * 1000).toISOString().slice(0, 7);
}

function currentPhilippineMonth(): string {
  return movementMonthKey(Date.now());
}

// Extend the list view's existing movement type; do not modify transaction services.
// Older stock movement documents may not have explicit source metadata.
type MovementListItem = StockMovementRecord & {
  source?: "production" | "farmer_purchase" | "general";
  productionId?: string;
  purchaseId?: string;
};

// Read only the fields already saved in stockMovements. No Firestore writes.
// This keeps Cocoon-specific validation and saving logic in the existing service.
function mapMovementForList(
  id: string,
  data: Record<string, unknown>,
): MovementListItem | null {
  if (
    typeof data.inventoryId !== "string" ||
    typeof data.batchId !== "string" ||
    (data.product !== "Cocoon" && data.product !== "Raw Silk") ||
    (data.direction !== "IN" && data.direction !== "OUT") ||
    typeof data.quantityKg !== "number" ||
    typeof data.previousQuantityKg !== "number" ||
    typeof data.newQuantityKg !== "number" ||
    !Number.isFinite(data.quantityKg) ||
    !Number.isFinite(data.previousQuantityKg) ||
    !Number.isFinite(data.newQuantityKg) ||
    typeof data.reason !== "string" ||
    typeof data.performedBy !== "string"
  ) {
    return null;
  }

  const date =
    data.createdAt instanceof Timestamp ? data.createdAt.toDate() : null;

  return {
    id,
    inventoryId: data.inventoryId,
    batchId: data.batchId,
    product: data.product,
    direction: data.direction,
    quantityKg: data.quantityKg,
    previousQuantityKg: data.previousQuantityKg,
    newQuantityKg: data.newQuantityKg,
    reason: data.reason,
    performedBy: data.performedBy,
    createdAt: date
      ? date.toLocaleString("en-PH", { timeZone: "Asia/Manila" })
      : "Pending",
    createdAtMillis: date?.getTime() ?? 0,
    source:
      data.source === "production" ||
      data.source === "farmer_purchase" ||
      data.source === "general"
        ? data.source
        : undefined,
    productionId:
      typeof data.productionId === "string" ? data.productionId : undefined,
    purchaseId:
      typeof data.purchaseId === "string" ? data.purchaseId : undefined,
  };
}

// Read-only labels based on the movement's saved origin metadata.
function movementSourceLabel(movement: MovementListItem): string {
  if (movement.source === "production" || movement.productionId) {
    return "From Production";
  }
  if (movement.source === "farmer_purchase" || movement.purchaseId) {
    return "From Farmer Purchase";
  }
  if (movement.source === "general") {
    return "From Stock Movements";
  }
  return "Source not verified";
}

export default function MovementsScreen() {
  const { user } = useAuth();

  const [inventory, setInventory] = useState<InventoryRecord[]>([]);

  const [movements, setMovements] = useState<MovementListItem[]>([]);

  const [search, setSearch] = useState("");
  const [productFilter, setProductFilter] = useState<ProductFilter>("All");
  const [directionFilter, setDirectionFilter] =
    useState<DirectionFilter>("All");

  // Initially show ten matching movements; permit viewing the remaining history.
  const [visibleCount, setVisibleCount] = useState(10);
  const [currentMonth, setCurrentMonth] = useState(currentPhilippineMonth);

  const [inventoryLoading, setInventoryLoading] = useState(true);
  const [movementsLoading, setMovementsLoading] = useState(true);
  const [permissionLoading, setPermissionLoading] = useState(true);

  const [canManage, setCanManage] = useState(false);
  const [inventoryError, setInventoryError] = useState("");
  const [movementError, setMovementError] = useState("");

  // Refresh on focus, app resume, and while this screen remains open.
  useFocusEffect(
    useCallback(() => {
      const refreshMonth = () => setCurrentMonth(currentPhilippineMonth());
      refreshMonth();
      const timer = setInterval(refreshMonth, 30_000);
      const subscription = AppState.addEventListener("change", (state) => {
        if (state === "active") refreshMonth();
      });
      return () => {
        clearInterval(timer);
        subscription.remove();
      };
    }, []),
  );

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

  // Same stockMovements real-time collection used by the existing service.
  // Map optional source fields locally for this list: no service or Rules changes.
  useEffect(() => {
    const unsubscribe = onSnapshot(
      collection(db, "stockMovements"),
      (snapshot) => {
        const records: MovementListItem[] = [];
        snapshot.forEach((document) => {
          const record = mapMovementForList(document.id, document.data());
          if (record) records.push(record);
        });
        records.sort(
          (a, b) =>
            b.createdAtMillis - a.createdAtMillis || a.id.localeCompare(b.id),
        );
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

  // A new filter starts from the first page of matching results.
  useEffect(() => {
    setVisibleCount(10);
  }, [search, productFilter, directionFilter, currentMonth]);

  const monthLabel = new Date(
    `${currentMonth}-01T00:00:00Z`,
  ).toLocaleDateString("en-PH", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

  // Display-only filtering. The original subscription retains all movements.
  const currentMonthMovements = useMemo(
    () =>
      movements.filter(
        (movement) =>
          movementMonthKey(movement.createdAtMillis) === currentMonth,
      ),
    [movements, currentMonth],
  );

  // Filter current-month records BEFORE displaying the next batch of cards.
  // Keep the newest transaction at the top, regardless of when it was viewed.
  const visibleMovements = useMemo(() => {
    const keyword = search.trim().toLowerCase();

    return currentMonthMovements
      .filter((movement) => {
        const matchesProduct =
          productFilter === "All" || movement.product === productFilter;
        const matchesDirection =
          directionFilter === "All" || movement.direction === directionFilter;
        const matchesSearch = [
          movement.batchId,
          movement.product,
          movement.reason,
          movementSourceLabel(movement),
        ].some((value) => value.toLowerCase().includes(keyword));

        return matchesProduct && matchesDirection && matchesSearch;
      })
      .sort(
        (a, b) =>
          b.createdAtMillis - a.createdAtMillis || a.id.localeCompare(b.id),
      );
  }, [currentMonthMovements, search, productFilter, directionFilter]);

  return (
    <Page>
      {/* Header */}
      <View style={styles.header}>
        <View pointerEvents="none" style={styles.headerDecoration}>
          <Ionicons name="leaf-outline" size={67} color="#D4E5CF" />
        </View>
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

      {/* Administrator starts a dedicated recording screen. */}
      {!loading && !inventoryError && !movementError && canManage && (
        <View style={styles.formSection}>
          <SectionHeading
            title="Record a transaction"
            caption="Stock-In, Farmer Purchase, or Stock-Out"
          />

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open the stock movement recording form"
            onPress={() => router.push("/movements/add")}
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

      {/* Keep current-month transaction history on the main Movements screen. */}
      <View style={styles.historySection}>
        <View style={styles.historyHeader}>
          <View style={styles.historyHeadingText}>
            <SectionHeading
              title="Movement history"
              caption={`Current month · ${monthLabel}`}
            />
          </View>
          <View style={styles.newestPill}>
            <Ionicons name="time-outline" size={13} color={colors.secondary} />
            <BodyText size={9} weight="bold" tone={colors.secondary}>
              NEWEST FIRST
            </BodyText>
          </View>
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={() => router.push("/archive")}
          style={styles.archiveButton}
        >
          <Ionicons name="archive-outline" size={18} color={colors.primary} />
          <BodyText size={12} weight="semibold" tone={colors.primary}>
            View older records
          </BodyText>
        </Pressable>

        {/* Search and filters are display-only. They never modify a transaction. */}
        <View style={styles.filterPanel}>
          <View style={styles.searchBox}>
            <Ionicons name="search-outline" size={18} color={colors.muted} />
            <TextInput
              style={styles.searchInput}
              value={search}
              onChangeText={setSearch}
              placeholder="Search batch or reason"
              placeholderTextColor="#9BA79D"
              autoCorrect={false}
            />
            {search.length > 0 && (
              <Pressable
                onPress={() => setSearch("")}
                accessibilityLabel="Clear movement search"
                accessibilityRole="button"
                hitSlop={8}
              >
                <Ionicons name="close-circle" size={19} color={colors.muted} />
              </Pressable>
            )}
          </View>

          <BodyText
            size={12}
            weight="semibold"
            tone={colors.text}
            style={styles.filterLabel}
          >
            Product
          </BodyText>
          <View style={styles.filters}>
            {(["All", "Cocoon", "Raw Silk"] as const).map((option) => (
              <Pressable
                key={option}
                accessibilityRole="button"
                accessibilityState={{ selected: productFilter === option }}
                onPress={() => setProductFilter(option)}
                style={[
                  styles.filter,
                  productFilter === option && styles.activeFilter,
                ]}
              >
                <BodyText
                  size={12}
                  weight="semibold"
                  tone={
                    productFilter === option ? colors.surface : colors.secondary
                  }
                >
                  {option}
                </BodyText>
              </Pressable>
            ))}
          </View>

          <BodyText
            size={12}
            weight="semibold"
            tone={colors.text}
            style={styles.filterLabel}
          >
            Movement type
          </BodyText>
          <View style={styles.filters}>
            {(["All", "IN", "OUT"] as const).map((option) => (
              <Pressable
                key={option}
                accessibilityRole="button"
                accessibilityState={{ selected: directionFilter === option }}
                onPress={() => setDirectionFilter(option)}
                style={[
                  styles.filter,
                  directionFilter === option && styles.activeFilter,
                ]}
              >
                <BodyText
                  size={12}
                  weight="semibold"
                  tone={
                    directionFilter === option
                      ? colors.surface
                      : colors.secondary
                  }
                >
                  {option === "IN"
                    ? "Stock-In"
                    : option === "OUT"
                      ? "Stock-Out"
                      : "All"}
                </BodyText>
              </Pressable>
            ))}
          </View>

          {!movementsLoading && !movementError && (
            <BodyText size={11} tone={colors.muted} style={styles.matchCount}>
              {visibleMovements.length} matching{" "}
              {visibleMovements.length === 1 ? "transaction" : "transactions"}
            </BodyText>
          )}
        </View>

        {!movementsLoading &&
          movementError === "" &&
          visibleMovements.length === 0 && (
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
                {currentMonthMovements.length === 0
                  ? "No transactions this month"
                  : "No matching transactions"}
              </BodyText>

              <BodyText
                size={12}
                tone={colors.muted}
                style={styles.emptyDescription}
              >
                {currentMonthMovements.length === 0
                  ? "This month's transactions will appear here. View older records in Records Archive."
                  : "Try another search or filter."}
              </BodyText>
            </Surface>
          )}

        {visibleMovements.slice(0, visibleCount).map((movement) => {
          const isStockIn = movement.direction === "IN";

          const relatedBatch = inventory.find(
            (item) => item.id === movement.inventoryId,
          );

          return (
            <Surface key={movement.id} style={styles.movementCard}>
              <View
                pointerEvents="none"
                style={[styles.cardAccent, !isStockIn && styles.cardAccentOut]}
              />
              {/* Transaction header */}
              <View style={styles.cardHeader}>
                <View
                  style={[styles.movementIcon, !isStockIn && styles.outIcon]}
                >
                  <Ionicons
                    name={isStockIn ? "arrow-down-outline" : "arrow-up-outline"}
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

                <View
                  style={[
                    styles.directionBadge,
                    !isStockIn && styles.directionBadgeOut,
                  ]}
                >
                  <BodyText
                    size={11}
                    weight="semibold"
                    tone={isStockIn ? colors.secondary : "#886B48"}
                  >
                    {isStockIn ? "Stock-In" : "Stock-Out"}
                  </BodyText>
                </View>
              </View>

              {/* Origin of this transaction, not the original inventory batch. */}
              <View style={styles.sourceRow}>
                <Ionicons
                  name="git-branch-outline"
                  size={15}
                  color={colors.secondary}
                />
                <BodyText size={11} tone={colors.muted}>
                  Record Source:{" "}
                  <BodyText size={11} weight="semibold" tone={colors.secondary}>
                    {movementSourceLabel(movement)}
                  </BodyText>
                </BodyText>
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
              <BodyText size={12} tone={colors.text} style={styles.reasonText}>
                Reason: {movement.reason}
              </BodyText>

              {/* Date recorded */}
              <BodyText size={11} tone={colors.muted} style={styles.dateText}>
                {movement.createdAt}
              </BodyText>

              {/* Recorder */}
              <BodyText size={11} tone={colors.muted} style={styles.actorText}>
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

        {!movementsLoading &&
          movementError === "" &&
          visibleMovements.length > 0 && (
            <BodyText size={12} tone={colors.muted} style={styles.historyNote}>
              Showing {Math.min(visibleCount, visibleMovements.length)} of{" "}
              {visibleMovements.length} matching transactions.
            </BodyText>
          )}

        {/* Load 10 more matching records without removing any existing records. */}
        {!movementsLoading &&
          movementError === "" &&
          visibleCount < visibleMovements.length && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Load ten more stock movement records"
              onPress={() => setVisibleCount((count) => count + 10)}
              style={styles.loadMoreButton}
            >
              <Ionicons
                name="add-circle-outline"
                size={19}
                color={colors.primary}
              />
              <BodyText size={13} weight="semibold" tone={colors.primary}>
                Load 10 more
              </BodyText>
            </Pressable>
          )}
      </View>
    </Page>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    position: "relative",
    overflow: "hidden",
    paddingVertical: 7,
    minHeight: 99,
  },
  headerDecoration: {
    position: "absolute",
    top: 1,
    right: 52,
    opacity: 0.54,
    transform: [{ rotate: "-23deg" }],
  },
  headerText: { flex: 1 },
  title: { marginTop: 4, letterSpacing: -0.8 },
  subtitle: { marginTop: 6, lineHeight: 19 },
  headerIcon: {
    width: 48,
    height: 48,
    borderRadius: 17,
    backgroundColor: "#E4EFE2",
    borderColor: "#CDDDCB",
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
    marginLeft: 10,
    shadowColor: colors.primary,
    shadowOpacity: 0.08,
    shadowOffset: { width: 0, height: 3 },
    shadowRadius: 8,
    elevation: 2,
  },
  formSection: {
    marginTop: 19,
    borderWidth: 1,
    borderColor: "#DCE8D6",
    backgroundColor: "#EDF4E9",
    borderRadius: 22,
    padding: 14,
    paddingBottom: 15,
  },
  openFormButton: {
    marginTop: 5,
    minHeight: 51,
    backgroundColor: colors.primary,
    borderRadius: 13,
    flexDirection: "row",
    gap: 10,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: colors.primary,
    shadowOpacity: 0.14,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 9,
    elevation: 3,
  },
  historySection: { marginTop: 22, marginBottom: 20 },
  historyHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 6,
  },
  historyHeadingText: { flex: 1, minWidth: 0 },
  newestPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 4,
    borderWidth: 1,
    borderColor: "#C6D9C5",
    backgroundColor: "#F4F9F2",
    borderRadius: 9,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  archiveButton: {
    minHeight: 46,
    marginBottom: 13,
    borderWidth: 1,
    borderColor: "#D2E3D0",
    borderRadius: 12,
    backgroundColor: "#F1F7EF",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 12,
  },
  filterPanel: {
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 12,
    marginBottom: 15,
    backgroundColor: colors.surface,
    borderColor: "#E0E8DE",
    borderWidth: 1,
    borderRadius: 18,
  },
  messageCard: {
    padding: 28,
    alignItems: "center",
    marginTop: 22,
    borderRadius: 17,
  },
  messageText: { marginTop: 12, textAlign: "center" },
  readOnlyCard: {
    marginTop: 19,
    padding: 18,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    backgroundColor: "#F1F6EE",
    borderColor: "#DAE8D7",
    borderRadius: 17,
  },
  readOnlyText: { flex: 1 },
  readOnlyDescription: { marginTop: 6, lineHeight: 19 },
  emptyCard: {
    padding: 28,
    alignItems: "center",
    borderRadius: 17,
    borderColor: "#DFE8DD",
  },
  emptyTitle: { marginTop: 12 },
  emptyDescription: { marginTop: 7, textAlign: "center", lineHeight: 19 },
  searchBox: {
    marginTop: 0,
    height: 49,
    backgroundColor: "#F9FBF9",
    borderWidth: 1,
    borderColor: "#DCE6DC",
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    paddingHorizontal: 12,
  },
  searchInput: {
    flex: 1,
    height: "100%",
    fontSize: 13,
    fontFamily: fonts.regular,
    color: colors.text,
  },
  filterLabel: {
    marginTop: 13,
    marginBottom: 8,
  },
  filters: { flexDirection: "row", gap: 8 },
  filter: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: "#DBE6DA",
    backgroundColor: "#F9FBF8",
  },
  activeFilter: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
    shadowColor: colors.primary,
    shadowOpacity: 0.1,
    shadowRadius: 5,
    elevation: 1,
  },
  matchCount: {
    marginTop: 14,
    marginBottom: 0,
    fontFamily: fonts.medium,
    color: colors.secondary,
  },
  movementCard: {
    position: "relative",
    overflow: "hidden",
    padding: 16,
    marginBottom: 12,
    backgroundColor: colors.surface,
    borderColor: "#DEE7DE",
    borderWidth: 1,
    borderRadius: 17,
    shadowColor: colors.primary,
    shadowOpacity: 0.06,
    shadowOffset: { width: 0, height: 3 },
    shadowRadius: 9,
    elevation: 2,
  },
  cardAccent: {
    position: "absolute",
    top: 16,
    bottom: 16,
    left: 0,
    width: 3,
    borderTopRightRadius: 3,
    borderBottomRightRadius: 3,
    backgroundColor: "#86A787",
  },
  cardAccentOut: { backgroundColor: "#BDA988" },
  sourceRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 7,
    marginTop: 13,
    paddingTop: 3,
  },
  cardHeader: { flexDirection: "row", alignItems: "center" },
  movementIcon: {
    width: 43,
    height: 43,
    backgroundColor: "#EAF2E5",
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  outIcon: { backgroundColor: "#F4EEE4" },
  cardTitleGroup: { flex: 1, minWidth: 0, marginLeft: 11 },
  productText: { marginTop: 3 },
  directionBadge: {
    backgroundColor: "#EBF4E9",
    borderRadius: 9,
    borderWidth: 1,
    borderColor: "#D9E8D6",
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  directionBadgeOut: {
    backgroundColor: "#F5F0E7",
    borderColor: "#E6DCCE",
  },
  divider: { height: 1, backgroundColor: "#E9EFE8", marginVertical: 13 },
  quantityRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingTop: 2,
  },
  balanceText: { marginTop: 8, lineHeight: 17 },
  reasonText: { marginTop: 12, lineHeight: 19 },
  dateText: { marginTop: 12 },
  actorText: { marginTop: 5 },
  historyNote: { marginTop: 10, textAlign: "center" },
  loadMoreButton: {
    minHeight: 48,
    marginTop: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: "#CDDFCB",
    backgroundColor: "#F2F8EE",
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  detailsButton: {
    marginTop: 15,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: "#E9EFE8",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
});

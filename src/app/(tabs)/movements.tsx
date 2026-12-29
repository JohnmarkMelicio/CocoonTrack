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

import { BodyText, Page, Surface } from "@/components/ui/kit";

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

type MovementListState = {
  search: string;
  productFilter: ProductFilter;
  directionFilter: DirectionFilter;
  visibleCount: number;
  currentMonth: string;
};

// Philippine calendar month.
function movementMonthKey(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) {
    return "undated";
  }

  return new Date(ms + 8 * 60 * 60 * 1000).toISOString().slice(0, 7);
}

function currentPhilippineMonth(): string {
  return movementMonthKey(Date.now());
}

// Existing movement records with optional source information.
type MovementListItem = StockMovementRecord & {
  source?: "production" | "farmer_purchase" | "general";
  productionId?: string;
  purchaseId?: string;
};

// Read-only Firestore record mapping.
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
      ? date.toLocaleString("en-PH", {
          timeZone: "Asia/Manila",
        })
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

// ==========================================
// AUTHENTICATED SCREEN
// ==========================================

// Reset screen-local state when the authenticated
// account changes. Permissions cannot carry over
// from a previous user.
export default function MovementsScreen() {
  const { user } = useAuth();

  const userId = user?.uid;

  return (
    <MovementsContent
      key={userId ? `user:${userId}` : "signed-out"}
      userId={userId}
    />
  );
}

function MovementsContent({ userId }: { userId: string | undefined }) {
  const [inventory, setInventory] = useState<InventoryRecord[]>([]);

  const [movements, setMovements] = useState<MovementListItem[]>([]);

  // Keep filters and pagination together so they
  // can be updated without synchronizing effects.
  const [listState, setListState] = useState<MovementListState>(() => ({
    search: "",
    productFilter: "All",
    directionFilter: "All",
    visibleCount: 10,
    currentMonth: currentPhilippineMonth(),
  }));

  const { search, productFilter, directionFilter, visibleCount, currentMonth } =
    listState;

  const [inventoryLoading, setInventoryLoading] = useState(true);

  const [movementsLoading, setMovementsLoading] = useState(true);

  const [permissionLoading, setPermissionLoading] = useState(Boolean(userId));

  const [canManage, setCanManage] = useState(false);

  const [inventoryError, setInventoryError] = useState("");
  const [movementError, setMovementError] = useState("");

  // ==========================================
  // FILTER AND PAGINATION HANDLERS
  // ==========================================

  function setSearch(value: string) {
    setListState((previous) =>
      previous.search === value
        ? previous
        : {
            ...previous,
            search: value,
            visibleCount: 10,
          },
    );
  }

  function setProductFilter(value: ProductFilter) {
    setListState((previous) =>
      previous.productFilter === value
        ? previous
        : {
            ...previous,
            productFilter: value,
            visibleCount: 10,
          },
    );
  }

  function setDirectionFilter(value: DirectionFilter) {
    setListState((previous) =>
      previous.directionFilter === value
        ? previous
        : {
            ...previous,
            directionFilter: value,
            visibleCount: 10,
          },
    );
  }

  function loadMoreRecords() {
    setListState((previous) => ({
      ...previous,
      visibleCount: previous.visibleCount + 10,
    }));
  }

  // ==========================================
  // PHILIPPINE MONTH REFRESH
  // ==========================================

  useFocusEffect(
    useCallback(() => {
      function refreshMonth() {
        const month = currentPhilippineMonth();

        setListState((previous) =>
          previous.currentMonth === month
            ? previous
            : {
                ...previous,
                currentMonth: month,
                visibleCount: 10,
              },
        );
      }

      refreshMonth();

      const timer = setInterval(refreshMonth, 30_000);

      const subscription = AppState.addEventListener("change", (state) => {
        if (state === "active") {
          refreshMonth();
        }
      });

      return () => {
        clearInterval(timer);
        subscription.remove();
      };
    }, []),
  );

  // ==========================================
  // INVENTORY SUBSCRIPTION
  // ==========================================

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

  // ==========================================
  // STOCK MOVEMENT SUBSCRIPTION
  // ==========================================

  useEffect(() => {
    const unsubscribe = onSnapshot(
      collection(db, "stockMovements"),

      (snapshot) => {
        const records: MovementListItem[] = [];

        snapshot.forEach((document) => {
          const record = mapMovementForList(document.id, document.data());

          if (record) {
            records.push(record);
          }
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

  // ==========================================
  // ADMINISTRATOR PERMISSION
  // ==========================================

  useEffect(() => {
    if (!userId) {
      return;
    }

    let active = true;

    const unsubscribe = subscribeToInventoryAdmin(
      userId,

      (allowed) => {
        if (!active) {
          return;
        }

        setCanManage(allowed);
        setPermissionLoading(false);
      },
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, [userId]);

  const loading = inventoryLoading || movementsLoading || permissionLoading;

  const monthLabel = new Date(
    `${currentMonth}-01T00:00:00Z`,
  ).toLocaleDateString("en-PH", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

  // ==========================================
  // CURRENT MONTH FILTER
  // ==========================================

  const currentMonthMovements = useMemo(
    () =>
      movements.filter(
        (movement) =>
          movementMonthKey(movement.createdAtMillis) === currentMonth,
      ),

    [movements, currentMonth],
  );

  // ==========================================
  // SEARCH AND DISPLAY FILTERS
  // ==========================================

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
      {/* HEADER */}

      <View style={styles.header}>
        <View pointerEvents="none" style={styles.headerDecoration}>
          <Ionicons name="leaf-outline" size={67} color="#D4E5CF" />
        </View>

        <View style={styles.headerText}>
          <BodyText size={12} weight="semibold" tone={colors.secondary}>
            CocoonTrack
          </BodyText>

          <BodyText
            size={26}
            weight="bold"
            tone={colors.primary}
            style={styles.title}
          >
            Stock movements
          </BodyText>

          <BodyText size={12} tone={colors.muted} style={styles.subtitle}>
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

      {/* LOADING STATE */}

      {loading && (
        <Surface style={styles.messageCard}>
          <ActivityIndicator size="large" color={colors.primary} />

          <BodyText size={13} tone={colors.muted} style={styles.messageText}>
            Loading stock movements...
          </BodyText>
        </Surface>
      )}

      {/* DATABASE ERRORS */}

      {!loading && (inventoryError !== "" || movementError !== "") && (
        <Surface style={styles.messageCard}>
          <View style={styles.errorIcon}>
            <Ionicons
              name="alert-circle-outline"
              size={29}
              color={colors.danger}
            />
          </View>

          <BodyText
            size={14}
            weight="semibold"
            tone={colors.danger}
            style={styles.messageText}
          >
            Unable to load records
          </BodyText>

          <BodyText size={12} tone={colors.muted} style={styles.messageText}>
            {inventoryError || movementError}
          </BodyText>
        </Surface>
      )}

      {/* RECORD TRANSACTION */}

      {!loading && !inventoryError && !movementError && canManage && (
        <View style={styles.formSection}>
          <View style={styles.formHeading}>
            <View style={styles.formHeadingIcon}>
              <Ionicons
                name="add-circle-outline"
                size={23}
                color={colors.primary}
              />
            </View>

            <View style={styles.formHeadingText}>
              <BodyText size={16} weight="bold" tone={colors.primary}>
                Record a transaction
              </BodyText>

              <BodyText
                size={11}
                tone={colors.muted}
                style={styles.formDescription}
              >
                Stock-In, Farmer Purchase, or Stock-Out
              </BodyText>
            </View>
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open the stock movement recording form"
            onPress={() => router.push("/movements/add")}
            style={({ pressed }) => [
              styles.openFormButton,
              pressed && styles.pressedButton,
            ]}
          >
            <Ionicons name="add-outline" size={23} color={colors.surface} />

            <BodyText size={14} weight="bold" tone={colors.surface}>
              Record transaction
            </BodyText>

            <Ionicons
              name="chevron-forward-outline"
              size={17}
              color={colors.surface}
            />
          </Pressable>
        </View>
      )}

      {/* EXISTING VIEW-ONLY ACCESS */}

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

      {/* CURRENT MONTH MOVEMENT HISTORY */}

      <View style={styles.historySection}>
        <View style={styles.historyHeader}>
          <View style={styles.historyHeadingText}>
            <BodyText size={19} weight="bold" tone={colors.primary}>
              Movement history
            </BodyText>

            <View style={styles.monthRow}>
              <Ionicons
                name="calendar-outline"
                size={13}
                color={colors.secondary}
              />

              <BodyText size={12} tone={colors.muted} style={styles.monthText}>
                {monthLabel} · Current month
              </BodyText>
            </View>
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="View older records"
            onPress={() => router.push("/archive")}
            style={({ pressed }) => [
              styles.archiveButton,
              pressed && styles.pressedButton,
            ]}
          >
            <Ionicons name="archive-outline" size={17} color={colors.primary} />

            <BodyText size={12} weight="semibold" tone={colors.primary}>
              Archive
            </BodyText>
          </Pressable>
        </View>

        {/* SEARCH AND FILTER CONTROLS */}

        <View style={styles.filterPanel}>
          <View style={styles.searchBox}>
            <Ionicons name="search-outline" size={19} color={colors.muted} />

            <TextInput
              accessibilityLabel="Search stock movements"
              style={styles.searchInput}
              value={search}
              onChangeText={setSearch}
              placeholder="Search batch or reason"
              placeholderTextColor="#77867A"
              autoCorrect={false}
            />

            {search.length > 0 && (
              <Pressable
                onPress={() => setSearch("")}
                accessibilityLabel="Clear movement search"
                accessibilityRole="button"
                hitSlop={8}
                style={styles.clearSearchButton}
              >
                <Ionicons name="close-circle" size={19} color={colors.muted} />
              </Pressable>
            )}
          </View>

          {/* PRODUCT FILTER */}

          <BodyText
            size={11}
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
                accessibilityState={{
                  selected: productFilter === option,
                }}
                onPress={() => setProductFilter(option)}
                style={({ pressed }) => [
                  styles.filter,
                  productFilter === option && styles.activeFilter,
                  pressed && styles.pressedButton,
                ]}
              >
                <BodyText
                  size={12}
                  weight="semibold"
                  tone={
                    productFilter === option ? colors.surface : colors.secondary
                  }
                  style={styles.filterText}
                >
                  {option}
                </BodyText>
              </Pressable>
            ))}
          </View>

          {/* DIRECTION FILTER */}

          <BodyText
            size={11}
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
                accessibilityState={{
                  selected: directionFilter === option,
                }}
                onPress={() => setDirectionFilter(option)}
                style={({ pressed }) => [
                  styles.filter,
                  directionFilter === option && styles.activeFilter,
                  pressed && styles.pressedButton,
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
                  style={styles.filterText}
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
            <View style={styles.filterFooter}>
              <BodyText
                size={11}
                tone={colors.secondary}
                weight="semibold"
                style={styles.matchCount}
              >
                {visibleMovements.length} matching{" "}
                {visibleMovements.length === 1 ? "transaction" : "transactions"}
              </BodyText>

              <View style={styles.sortIndicator}>
                <Ionicons name="time-outline" size={13} color={colors.muted} />

                <BodyText size={10} tone={colors.muted}>
                  Newest first
                </BodyText>
              </View>
            </View>
          )}
        </View>

        {/* EMPTY STATE */}

        {!movementsLoading &&
          movementError === "" &&
          visibleMovements.length === 0 && (
            <Surface style={styles.emptyCard}>
              <View style={styles.emptyIcon}>
                <Ionicons
                  name={
                    currentMonthMovements.length === 0
                      ? "receipt-outline"
                      : "search-outline"
                  }
                  size={27}
                  color={colors.secondary}
                />
              </View>

              <BodyText
                size={15}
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

        {/* STOCK MOVEMENT RECORD CARDS */}

        {visibleMovements.slice(0, visibleCount).map((movement) => {
          const isStockIn = movement.direction === "IN";

          const relatedBatch = inventory.find(
            (item) => item.id === movement.inventoryId,
          );

          return (
            <Surface key={movement.id} style={styles.movementCard}>
              {/* COLORED MOVEMENT INDICATOR */}

              <View
                pointerEvents="none"
                style={[styles.cardAccent, !isStockIn && styles.cardAccentOut]}
              />

              {/* TRANSACTION HEADER */}

              <View style={styles.cardHeader}>
                <View
                  style={[styles.movementIcon, !isStockIn && styles.outIcon]}
                >
                  <Ionicons
                    name={isStockIn ? "arrow-down-outline" : "arrow-up-outline"}
                    size={21}
                    color={isStockIn ? "#356847" : "#886039"}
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
                    size={10}
                    weight="semibold"
                    tone={isStockIn ? "#356847" : "#886039"}
                  >
                    {isStockIn ? "Stock-In" : "Stock-Out"}
                  </BodyText>
                </View>
              </View>

              {/* ORIGINAL RECORD SOURCE */}

              <View style={styles.sourceRow}>
                <Ionicons
                  name="git-branch-outline"
                  size={14}
                  color={colors.secondary}
                />

                <BodyText
                  size={11}
                  tone={colors.muted}
                  style={styles.sourceText}
                >
                  Record Source:{" "}
                  <BodyText size={11} weight="semibold" tone={colors.secondary}>
                    {movementSourceLabel(movement)}
                  </BodyText>
                </BodyText>
              </View>

              <View style={styles.divider} />

              {/* MOVEMENT QUANTITY */}

              <View style={styles.quantityRow}>
                <BodyText size={11} weight="semibold" tone={colors.muted}>
                  Movement quantity
                </BodyText>

                <View style={styles.quantityValue}>
                  <BodyText
                    size={27}
                    weight="bold"
                    tone={isStockIn ? "#356847" : "#886039"}
                  >
                    {isStockIn ? "+" : "-"}
                    {movement.quantityKg.toFixed(3)}
                  </BodyText>

                  <BodyText size={14} weight="semibold" tone={colors.muted}>
                    kg
                  </BodyText>
                </View>
              </View>

              {/* DISPLAY-ONLY BALANCE COMPARISON */}

              <View style={styles.balancePanel}>
                <View style={styles.balanceColumn}>
                  <BodyText size={10} tone={colors.muted}>
                    Previous balance
                  </BodyText>

                  <BodyText
                    size={16}
                    weight="bold"
                    tone={colors.primary}
                    style={styles.balanceValue}
                  >
                    {movement.previousQuantityKg.toFixed(3)}
                  </BodyText>

                  <BodyText size={10} tone={colors.muted}>
                    kg
                  </BodyText>
                </View>

                <View style={styles.balanceArrow}>
                  <Ionicons
                    name="arrow-forward-outline"
                    size={19}
                    color={colors.secondary}
                  />
                </View>

                <View style={[styles.balanceColumn, styles.balanceColumnRight]}>
                  <BodyText
                    size={10}
                    tone={colors.muted}
                    style={styles.rightAlignedText}
                  >
                    Updated balance
                  </BodyText>

                  <BodyText
                    size={16}
                    weight="bold"
                    tone={colors.primary}
                    style={[styles.balanceValue, styles.rightAlignedText]}
                  >
                    {movement.newQuantityKg.toFixed(3)}
                  </BodyText>

                  <BodyText size={10} tone={colors.muted}>
                    kg
                  </BodyText>
                </View>
              </View>

              {/* TRANSACTION REASON */}

              <View style={styles.reasonSection}>
                <BodyText size={11} weight="semibold" tone={colors.muted}>
                  Reason
                </BodyText>

                <BodyText
                  size={12}
                  tone={colors.text}
                  style={styles.reasonText}
                >
                  {movement.reason}
                </BodyText>
              </View>

              {/* RECORDED DATE AND USER */}

              <View style={styles.metadataSection}>
                <View style={styles.metadataRow}>
                  <Ionicons
                    name="calendar-outline"
                    size={14}
                    color={colors.muted}
                  />

                  <BodyText
                    size={11}
                    tone={colors.muted}
                    style={styles.metadataText}
                  >
                    {movement.createdAt}
                  </BodyText>
                </View>

                <View style={styles.metadataRow}>
                  <Ionicons
                    name="person-outline"
                    size={14}
                    color={colors.muted}
                  />

                  <BodyText
                    size={11}
                    tone={colors.muted}
                    style={styles.metadataText}
                  >
                    Recorded by user: {movement.performedBy.slice(0, 8)}…
                  </BodyText>
                </View>
              </View>

              {/* EXISTING DETAILS NAVIGATION */}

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
                style={({ pressed }) => [
                  styles.detailsButton,
                  pressed && styles.pressedButton,
                ]}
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

        {/* MATCHING RECORD COUNT */}

        {!movementsLoading &&
          movementError === "" &&
          visibleMovements.length > 0 && (
            <BodyText size={12} tone={colors.muted} style={styles.historyNote}>
              Showing {Math.min(visibleCount, visibleMovements.length)} of{" "}
              {visibleMovements.length} matching transactions.
            </BodyText>
          )}

        {/* LOAD MORE RECORDS */}

        {!movementsLoading &&
          movementError === "" &&
          visibleCount < visibleMovements.length && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Load ten more stock movement records"
              onPress={loadMoreRecords}
              style={({ pressed }) => [
                styles.loadMoreButton,
                pressed && styles.pressedButton,
              ]}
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

// ==========================================
// SCREEN STYLES
// ==========================================

const styles = StyleSheet.create({
  // HEADER

  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    position: "relative",
    overflow: "hidden",
    paddingVertical: 5,
    minHeight: 88,
  },

  headerDecoration: {
    position: "absolute",
    top: 1,
    right: 46,
    opacity: 0.43,
    transform: [{ rotate: "-23deg" }],
  },

  headerText: {
    flex: 1,
    minWidth: 0,
  },

  title: {
    marginTop: 3,
    letterSpacing: -0.7,
  },

  subtitle: {
    marginTop: 4,
    lineHeight: 18,
  },

  headerIcon: {
    width: 45,
    height: 45,
    borderRadius: 15,
    backgroundColor: "#E4EFE2",
    borderColor: "#CDDDCB",
    borderWidth: 1,
    justifyContent: "center",
    alignItems: "center",
    marginLeft: 9,
  },

  // RECORD TRANSACTION

  formSection: {
    marginTop: 13,
    borderWidth: 1,
    borderColor: "#DCE8D6",
    backgroundColor: "#EDF4E9",
    borderRadius: 18,
    padding: 12,
  },

  formHeading: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  formHeadingIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#DCE9D7",
  },

  formHeadingText: {
    flex: 1,
    minWidth: 0,
  },

  formDescription: {
    marginTop: 3,
    lineHeight: 16,
  },

  openFormButton: {
    marginTop: 12,
    minHeight: 48,
    backgroundColor: colors.primary,
    borderRadius: 12,
    flexDirection: "row",
    gap: 9,
    paddingHorizontal: 10,
    paddingVertical: 9,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: colors.primary,
    shadowOpacity: 0.1,
    shadowOffset: {
      width: 0,
      height: 3,
    },
    shadowRadius: 6,
    elevation: 2,
  },

  pressedButton: {
    opacity: 0.76,
  },

  // HISTORY HEADER

  historySection: {
    marginTop: 20,
    marginBottom: 20,
  },

  historyHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
    marginBottom: 13,
  },

  historyHeadingText: {
    flex: 1,
    minWidth: 0,
  },

  monthRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 5,
  },

  monthText: {
    flex: 1,
    lineHeight: 17,
  },

  archiveButton: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: "#D2E3D0",
    borderRadius: 11,
    backgroundColor: "#F1F7EF",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },

  // LOADING AND ERROR STATES

  messageCard: {
    padding: 22,
    alignItems: "center",
    marginTop: 17,
    borderRadius: 17,
  },

  messageText: {
    marginTop: 9,
    textAlign: "center",
    lineHeight: 19,
  },

  errorIcon: {
    width: 53,
    height: 53,
    borderRadius: 17,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#FBEDEC",
  },

  // VIEW-ONLY ACCESS

  readOnlyCard: {
    marginTop: 15,
    padding: 14,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 11,
    backgroundColor: "#F1F6EE",
    borderColor: "#DAE8D7",
    borderRadius: 16,
  },

  readOnlyText: {
    flex: 1,
  },

  readOnlyDescription: {
    marginTop: 5,
    lineHeight: 18,
  },

  // SEARCH AND FILTERS

  filterPanel: {
    padding: 12,
    marginBottom: 13,
    backgroundColor: colors.surface,
    borderColor: "#E0E8DE",
    borderWidth: 1,
    borderRadius: 17,
  },

  searchBox: {
    minHeight: 45,
    backgroundColor: "#F9FBF9",
    borderWidth: 1,
    borderColor: "#DCE6DC",
    borderRadius: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 10,
  },

  searchInput: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    paddingVertical: 8,
    fontSize: 13,
    fontFamily: fonts.regular,
    color: colors.text,
  },

  clearSearchButton: {
    width: 26,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },

  filterLabel: {
    marginTop: 10,
    marginBottom: 6,
  },

  filters: {
    flexDirection: "row",
    gap: 6,
  },

  filter: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    paddingHorizontal: 5,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#DBE6DA",
    backgroundColor: "#F9FBF8",
    alignItems: "center",
    justifyContent: "center",
  },

  activeFilter: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },

  filterText: {
    textAlign: "center",
  },

  filterFooter: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 6,
    borderTopWidth: 1,
    borderTopColor: "#E9EFE8",
    paddingTop: 10,
    marginTop: 11,
  },

  matchCount: {
    flexShrink: 1,
    fontFamily: fonts.medium,
  },

  sortIndicator: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },

  // EMPTY STATE

  emptyCard: {
    padding: 23,
    alignItems: "center",
    borderRadius: 17,
    borderColor: "#DFE8DD",
  },

  emptyIcon: {
    width: 57,
    height: 57,
    borderRadius: 18,
    backgroundColor: "#EAF2E6",
    alignItems: "center",
    justifyContent: "center",
  },

  emptyTitle: {
    marginTop: 11,
    textAlign: "center",
  },

  emptyDescription: {
    marginTop: 6,
    textAlign: "center",
    lineHeight: 18,
    maxWidth: 270,
  },

  // MOVEMENT CARD

  movementCard: {
    position: "relative",
    overflow: "hidden",
    padding: 13,
    marginBottom: 12,
    backgroundColor: colors.surface,
    borderColor: "#DEE7DE",
    borderWidth: 1,
    borderRadius: 17,
    shadowColor: colors.primary,
    shadowOpacity: 0.05,
    shadowOffset: {
      width: 0,
      height: 3,
    },
    shadowRadius: 7,
    elevation: 1,
  },

  cardAccent: {
    position: "absolute",
    top: 15,
    bottom: 15,
    left: 0,
    width: 3,
    borderTopRightRadius: 3,
    borderBottomRightRadius: 3,
    backgroundColor: "#669471",
  },

  cardAccentOut: {
    backgroundColor: "#B99771",
  },

  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },

  movementIcon: {
    width: 40,
    height: 40,
    backgroundColor: "#E6F0E2",
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },

  outIcon: {
    backgroundColor: "#F5EADF",
  },

  cardTitleGroup: {
    flex: 1,
    minWidth: 0,
  },

  productText: {
    marginTop: 3,
  },

  directionBadge: {
    backgroundColor: "#EBF4E9",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#D9E8D6",
    paddingHorizontal: 8,
    paddingVertical: 6,
  },

  directionBadgeOut: {
    backgroundColor: "#F5EADF",
    borderColor: "#E6D6C3",
  },

  // RECORD SOURCE

  sourceRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 10,
    backgroundColor: "#F7FAF6",
    paddingHorizontal: 8,
    paddingVertical: 7,
    borderRadius: 8,
  },

  sourceText: {
    flex: 1,
    lineHeight: 16,
  },

  divider: {
    height: 1,
    backgroundColor: "#E9EFE8",
    marginVertical: 10,
  },

  // MOVEMENT QUANTITY

  quantityRow: {
    alignItems: "flex-start",
  },

  quantityValue: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "baseline",
    gap: 5,
    marginTop: 3,
  },

  // BALANCE COMPARISON

  balancePanel: {
    marginTop: 11,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E1EADF",
    backgroundColor: "#F3F7F0",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },

  balanceColumn: {
    flex: 1,
    minWidth: 0,
    alignItems: "flex-start",
  },

  balanceColumnRight: {
    alignItems: "flex-end",
  },

  balanceArrow: {
    width: 27,
    height: 27,
    borderRadius: 9,
    backgroundColor: "#E3EDDF",
    alignItems: "center",
    justifyContent: "center",
  },

  balanceValue: {
    marginTop: 4,
    marginBottom: 2,
  },

  rightAlignedText: {
    textAlign: "right",
  },

  // TRANSACTION REASON

  reasonSection: {
    marginTop: 12,
  },

  reasonText: {
    marginTop: 4,
    lineHeight: 18,
  },

  // RECORDED DATE AND USER

  metadataSection: {
    marginTop: 10,
    gap: 6,
  },

  metadataRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 7,
  },

  metadataText: {
    flex: 1,
    lineHeight: 16,
  },

  // DETAILS BUTTON

  detailsButton: {
    marginTop: 10,
    minHeight: 44,
    borderTopWidth: 1,
    borderTopColor: "#E9EFE8",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 8,
  },

  // PAGINATION

  historyNote: {
    marginTop: 9,
    textAlign: "center",
  },

  loadMoreButton: {
    minHeight: 47,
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
});

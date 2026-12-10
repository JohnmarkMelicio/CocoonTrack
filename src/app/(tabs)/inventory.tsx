import { useCallback, useEffect, useMemo, useState } from "react";

import {
  ActivityIndicator,
  AppState,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from "react-native";

import { db } from "@/services/firebase/config";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useFocusEffect } from "expo-router";
import {
  collection,
  onSnapshot,
  query,
  Timestamp,
  where,
} from "firebase/firestore";

import {
  BodyText,
  LabelPill,
  Page,
  SectionHeading,
  Surface,
} from "@/components/ui/kit";

import { useAuth } from "@/features/auth/AuthProvider";

import {
  inventoryOriginLabel,
  subscribeToInventory,
  subscribeToInventoryAdmin,
  type InventoryProduct,
  type InventoryRecord,
} from "@/features/inventory/inventoryService";

import { colors, fonts } from "@/theme/tokens";

type Filter = "All" | InventoryProduct;

const filters: Filter[] = ["All", "Cocoon", "Raw Silk"];

// Display-only filters. Existing inventory records are never modified.
type StockStatusFilter = "All" | "In stock" | "Out of stock";
const stockStatusFilters: StockStatusFilter[] = [
  "All",
  "In stock",
  "Out of stock",
];

// Same Philippine calendar month as Records Archive. Never use lastUpdated.
function inventoryMonthKey(ms: number | undefined): string {
  if (ms === undefined || !Number.isFinite(ms) || ms <= 0) {
    return "undated";
  }

  return new Date(ms + 8 * 60 * 60 * 1000).toISOString().slice(0, 7);
}

function currentPhilippineMonth(): string {
  return inventoryMonthKey(Date.now());
}

// A source is only treated as verified when the earliest linked movement
// is an incoming receipt that starts the batch at 0 kg. Subsequent
// Stock-In/Out records cannot change the displayed original source.
type FirstMovement = {
  id: string;
  createdAtMs: number;
  direction: "IN" | "OUT";
  previousQuantityKg: number;
  source: string;
};

function firstMovementSource(
  first: FirstMovement | undefined,
  hasMovements: boolean,
): string {
  if (!first) {
    return hasMovements ? "Source not verified" : "From Inventory (unverified)";
  }

  if (first.direction === "IN" && first.previousQuantityKg === 0) {
    if (first.source === "production") return "From Production";
    if (first.source === "farmer_purchase") return "From Farmer Purchase";
    if (first.source === "general" || first.source === "") {
      return "From Stock Movements";
    }
  }

  // A batch may have had opening stock before its first recorded movement,
  // or it may be legacy data with incomplete movement history.
  return "Original source not verified";
}

export default function InventoryScreen() {
  const { user } = useAuth();

  const [records, setRecords] = useState<InventoryRecord[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [canManage, setCanManage] = useState(false);
  const [keyword, setKeyword] = useState("");
  const [filter, setFilter] = useState<Filter>("All");
  const [stockStatusFilter, setStockStatusFilter] =
    useState<StockStatusFilter>("All");

  const [currentMonth, setCurrentMonth] = useState(currentPhilippineMonth);

  const [showAllAvailable, setShowAllAvailable] = useState(false);

  // UI-only origin labels. No writes to inventory or stockMovements.
  const [recordSources, setRecordSources] = useState<Record<string, string>>(
    {},
  );

  // Refresh on focus, app resume, and while the screen remains open.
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

  // Return to the monthly list when a new month begins.
  useEffect(() => {
    setShowAllAvailable(false);
  }, [currentMonth]);

  // Listen to inventory data.
  useEffect(() => {
    const unsubscribe = subscribeToInventory(
      (items) => {
        setRecords(items);
        setError("");
        setLoading(false);
      },
      (firebaseError) => {
        setError(
          firebaseError.code === "permission-denied"
            ? "You do not have permission to view inventory."
            : "Unable to load inventory records.",
        );

        setRecords([]);
        setLoading(false);
      },
    );

    return () => unsubscribe();
  }, []);

  // Check administrator permission.
  useEffect(() => {
    if (!user) {
      setCanManage(false);
      return;
    }

    const unsubscribe = subscribeToInventoryAdmin(user.uid, setCanManage);

    return () => unsubscribe();
  }, [user?.uid]);

  // Calculate stock totals.
  // Always include all inventory records, regardless of registration month.
  const totals = useMemo(() => {
    const totalFor = (product: InventoryProduct) =>
      records
        .filter((item) => item.product === product)
        .reduce((sum, item) => sum + item.quantityKg, 0);

    return {
      cocoon: totalFor("Cocoon"),
      silk: totalFor("Raw Silk"),
    };
  }, [records]);

  const monthLabel = new Date(
    `${currentMonth}-01T00:00:00Z`,
  ).toLocaleDateString("en-PH", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

  // Default list is based on registration month. All available stock is an
  // explicit alternative view; neither view changes records or stock totals.
  const scopedItems = useMemo(
    () =>
      records.filter((item) =>
        showAllAvailable
          ? item.quantityKg > 0
          : inventoryMonthKey(item.createdAtMillis) === currentMonth,
      ),
    [records, currentMonth, showAllAvailable],
  );

  // Filter records.
  const visibleItems = useMemo(() => {
    const search = keyword.trim().toLowerCase();

    return scopedItems.filter((item) => {
      const matchesProduct = filter === "All" || item.product === filter;

      const matchesSearch = [
        item.batchId,
        item.product,
        item.storageLocation,
      ].some((value) => value.toLowerCase().includes(search));

      const matchesStockStatus =
        showAllAvailable ||
        stockStatusFilter === "All" ||
        (stockStatusFilter === "In stock"
          ? item.quantityKg > 0
          : item.quantityKg === 0);

      return matchesProduct && matchesSearch && matchesStockStatus;
    });
  }, [scopedItems, keyword, filter, stockStatusFilter, showAllAvailable]);

  // Read only movements associated with the currently visible Inventory cards.
  // Query up to 10 IDs together to avoid one listener per card. No additional
  // composite Firestore index is needed for this single-field query.
  const visibleInventoryIdsKey = useMemo(
    () =>
      visibleItems
        .filter((item) => !item.originalSource)
        .map((item) => item.id)
        .sort()
        .join("|"),
    [visibleItems],
  );

  useEffect(() => {
    if (!visibleInventoryIdsKey) {
      setRecordSources({});
      return;
    }

    const ids = visibleInventoryIdsKey.split("|");
    const unsubscribers: (() => void)[] = [];
    let cancelled = false;
    setRecordSources({});

    for (let start = 0; start < ids.length; start += 10) {
      const batchIds = ids.slice(start, start + 10);
      const batchMovements = query(
        collection(db, "stockMovements"),
        where("inventoryId", "in", batchIds),
      );

      const unsubscribe = onSnapshot(
        batchMovements,
        (snapshot) => {
          if (cancelled) return;

          const earliest = new Map<string, FirstMovement>();
          const movementCounts = new Set<string>();

          snapshot.forEach((document) => {
            const data = document.data();
            const inventoryId = data.inventoryId;
            if (typeof inventoryId !== "string") return;
            movementCounts.add(inventoryId);

            // Do not guess source when an older record lacks an audit date.
            if (
              !(data.createdAt instanceof Timestamp) ||
              (data.direction !== "IN" && data.direction !== "OUT") ||
              typeof data.previousQuantityKg !== "number" ||
              !Number.isFinite(data.previousQuantityKg)
            )
              return;

            const candidate: FirstMovement = {
              id: document.id,
              createdAtMs: data.createdAt.toMillis(),
              direction: data.direction,
              previousQuantityKg: data.previousQuantityKg,
              source: typeof data.source === "string" ? data.source : "",
            };
            const previous = earliest.get(inventoryId);
            if (
              !previous ||
              candidate.createdAtMs < previous.createdAtMs ||
              (candidate.createdAtMs === previous.createdAtMs &&
                candidate.id < previous.id)
            ) {
              earliest.set(inventoryId, candidate);
            }
          });

          const labels: Record<string, string> = {};
          for (const id of batchIds) {
            labels[id] = firstMovementSource(
              earliest.get(id),
              movementCounts.has(id),
            );
          }
          setRecordSources((current) => ({ ...current, ...labels }));
        },
        (firebaseError) => {
          if (cancelled) return;
          console.error("Inventory source lookup error:", firebaseError);
          const unavailable: Record<string, string> = {};
          for (const id of batchIds) unavailable[id] = "Source unavailable";
          setRecordSources((current) => ({ ...current, ...unavailable }));
        },
      );
      unsubscribers.push(unsubscribe);
    }

    return () => {
      cancelled = true;
      unsubscribers.forEach((unsubscribe) => unsubscribe());
    };
  }, [visibleInventoryIdsKey]);

  function openDetails(id: string) {
    router.push({
      pathname: "/inventory/[id]",
      params: { id },
    });
  }

  // Register existing stock that PTRI already has.
  // Newly produced goods are recorded in Production instead.
  function openAddInventory() {
    router.push("/inventory/add");
  }

  return (
    <Page>
      {/* Header — botanical styling; existing content and routes are preserved. */}
      <View style={styles.header}>
        <View pointerEvents="none" style={styles.headerDecoration}>
          <Ionicons name="leaf-outline" size={74} color="#DCE9D8" />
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
            Inventory
          </BodyText>

          <BodyText size={13} tone={colors.muted} style={styles.subtitle}>
            Monitor cocoon and raw silk stock.
          </BodyText>
        </View>

        <View style={styles.headerIcon}>
          <Ionicons name="cube-outline" size={24} color={colors.primary} />
        </View>
      </View>

      {/* Stock overview */}
      <View style={styles.overview}>
        <View style={styles.overviewHeading}>
          <View style={styles.overviewHeadingText}>
            <SectionHeading
              title="Stock overview"
              caption="Available stock from all months"
            />
          </View>
          <View style={styles.livePill}>
            <View style={styles.liveDot} />
            <BodyText size={9} weight="bold" tone={colors.secondary}>
              LIVE STOCK
            </BodyText>
          </View>
        </View>

        <View style={styles.stats}>
          <Surface style={styles.statCard}>
            <View style={styles.statIcon}>
              <Ionicons
                name="leaf-outline"
                size={19}
                color={colors.secondary}
              />
            </View>

            <BodyText size={12} tone={colors.muted}>
              Cocoons
            </BodyText>

            <BodyText
              size={23}
              weight="bold"
              tone={colors.primary}
              style={styles.statValue}
            >
              {totals.cocoon.toFixed(3)}
            </BodyText>

            <BodyText size={11} tone={colors.secondary}>
              kg available
            </BodyText>
          </Surface>

          <Surface style={styles.statCard}>
            <View style={styles.statIcon}>
              <Ionicons
                name="layers-outline"
                size={19}
                color={colors.secondary}
              />
            </View>

            <BodyText size={12} tone={colors.muted}>
              Raw silk
            </BodyText>

            <BodyText
              size={23}
              weight="bold"
              tone={colors.primary}
              style={styles.statValue}
            >
              {totals.silk.toFixed(3)}
            </BodyText>

            <BodyText size={11} tone={colors.secondary}>
              kg available
            </BodyText>
          </Surface>
        </View>
      </View>

      {/* Inventory section */}
      <View style={styles.listHeader}>
        <View style={styles.listHeading}>
          <SectionHeading
            title={showAllAvailable ? "Available stock" : "Inventory records"}
            caption={
              showAllAvailable
                ? "All months · In stock only"
                : `Current month · ${monthLabel}`
            }
          />
        </View>

        <LabelPill text={`${visibleItems.length} records`} />
      </View>

      {/* Administrator action — the original permission guard remains. */}
      {canManage && (
        <>
          <Pressable
            style={styles.addButton}
            onPress={openAddInventory}
            accessibilityRole="button"
          >
            <Ionicons name="archive-outline" size={20} color={colors.surface} />

            <BodyText size={13} weight="bold" tone={colors.surface}>
              Register Opening Stock
            </BodyText>
          </Pressable>

          {/* Explain the purpose of opening stock */}
          <View style={styles.openingStockNote}>
            <Ionicons
              name="information-circle-outline"
              size={17}
              color={colors.secondary}
            />
            <BodyText
              size={11}
              tone={colors.muted}
              style={styles.openingStockHint}
            >
              For stock already available before being recorded in CocoonTrack.
              For newly produced goods, use Add Production instead.
            </BodyText>
          </View>
        </>
      )}

      {/* Separate operational stock view and centralized registration history. */}
      <View style={styles.scopeActions}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: showAllAvailable }}
          onPress={() => setShowAllAvailable((value) => !value)}
          style={styles.scopeButton}
        >
          <Ionicons
            name={showAllAvailable ? "calendar-outline" : "cube-outline"}
            size={18}
            color={colors.primary}
          />

          <BodyText size={12} weight="semibold" tone={colors.primary}>
            {showAllAvailable
              ? "Back to this month"
              : "View all available stock"}
          </BodyText>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={() => router.push("/archive")}
          style={styles.scopeButton}
        >
          <Ionicons name="archive-outline" size={18} color={colors.primary} />

          <BodyText size={12} weight="semibold" tone={colors.primary}>
            View older records
          </BodyText>
        </Pressable>
      </View>

      {/* Search and filters — existing filters apply to the selected view. */}
      <View style={styles.filterPanel}>
        <View style={styles.search}>
          <Ionicons name="search-outline" size={19} color={colors.muted} />

          <TextInput
            style={styles.searchInput}
            value={keyword}
            onChangeText={setKeyword}
            placeholder="Search batch or location"
            placeholderTextColor="#9BA79D"
            autoCorrect={false}
          />

          {keyword.length > 0 && (
            <Pressable onPress={() => setKeyword("")} hitSlop={8}>
              <Ionicons name="close-circle" size={19} color={colors.muted} />
            </Pressable>
          )}
        </View>

        {/* Product filters */}
        <BodyText
          size={11}
          weight="semibold"
          tone={colors.secondary}
          style={styles.productFilterLabel}
        >
          Product
        </BodyText>
        <View style={styles.filters}>
          {filters.map((option) => {
            const selected = filter === option;

            return (
              <Pressable
                key={option}
                onPress={() => setFilter(option)}
                style={[styles.filterButton, selected && styles.activeFilter]}
              >
                <BodyText
                  size={12}
                  weight="semibold"
                  tone={selected ? colors.surface : colors.secondary}
                >
                  {option}
                </BodyText>
              </Pressable>
            );
          })}
        </View>

        {!showAllAvailable && (
          <>
            {/* Stock availability filter. Combines with product and search filters. */}
            <BodyText
              size={12}
              weight="semibold"
              tone={colors.text}
              style={styles.stockFilterLabel}
            >
              Stock availability
            </BodyText>

            <View style={styles.stockFilters}>
              {stockStatusFilters.map((option) => {
                const selected = stockStatusFilter === option;

                return (
                  <Pressable
                    key={option}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => setStockStatusFilter(option)}
                    style={[
                      styles.filterButton,
                      styles.stockFilterButton,
                      selected && styles.activeFilter,
                    ]}
                  >
                    <BodyText
                      size={11}
                      weight="semibold"
                      tone={selected ? colors.surface : colors.secondary}
                      style={styles.stockFilterText}
                    >
                      {option}
                    </BodyText>
                  </Pressable>
                );
              })}
            </View>
          </>
        )}
      </View>

      {/* Loading */}
      {loading && (
        <Surface style={styles.stateBox}>
          <ActivityIndicator color={colors.primary} size="large" />

          <BodyText size={13} tone={colors.muted} style={styles.stateText}>
            Loading inventory...
          </BodyText>
        </Surface>
      )}

      {/* Error */}
      {!loading && error !== "" && (
        <Surface style={styles.stateBox}>
          <Ionicons
            name="alert-circle-outline"
            size={30}
            color={colors.danger}
          />

          <BodyText size={13} tone={colors.danger} style={styles.stateText}>
            {error}
          </BodyText>
        </Surface>
      )}

      {/* Inventory records */}
      {!loading && !error && (
        <View style={styles.records}>
          {visibleItems.map((item) => (
            <Pressable
              key={item.id}
              onPress={() => openDetails(item.id)}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.card,
                pressed && styles.pressedCard,
              ]}
            >
              <View pointerEvents="none" style={styles.cardAccent} />
              <View style={styles.cardHeader}>
                <View style={styles.batchGroup}>
                  <View
                    style={[
                      styles.batchIcon,
                      item.product === "Raw Silk" && styles.rawSilkIcon,
                    ]}
                  >
                    <Ionicons
                      name={
                        item.product === "Cocoon"
                          ? "leaf-outline"
                          : "layers-outline"
                      }
                      size={19}
                      color={colors.secondary}
                    />
                  </View>

                  <View>
                    <BodyText size={15} weight="bold" tone={colors.primary}>
                      {item.batchId}
                    </BodyText>

                    <BodyText
                      size={11}
                      tone={colors.muted}
                      style={styles.productText}
                    >
                      {item.product}
                      {item.isDemo ? " · Sample" : ""}
                    </BodyText>
                  </View>
                </View>

                <Ionicons
                  name="chevron-forward"
                  size={19}
                  color={colors.secondary}
                />
              </View>

              {/* Original record source; does not change with later movements. */}
              <View style={styles.sourceRow}>
                <Ionicons
                  name="git-branch-outline"
                  size={15}
                  color={colors.secondary}
                />
                <BodyText size={11} tone={colors.muted}>
                  Record Source:
                </BodyText>
                <BodyText size={11} weight="semibold" tone={colors.primary}>
                  {item.originalSource
                    ? inventoryOriginLabel(item.originalSource)
                    : (recordSources[item.id] ?? "Checking source...")}
                </BodyText>
              </View>

              <View style={styles.divider} />

              <View style={styles.cardBottom}>
                <View>
                  <BodyText size={11} tone={colors.muted}>
                    Available stock
                  </BodyText>

                  <BodyText
                    size={21}
                    weight="bold"
                    tone={colors.primary}
                    style={styles.quantity}
                  >
                    {item.quantityKg.toFixed(3)}
                    <BodyText size={12} tone={colors.muted}>
                      {" "}
                      kg
                    </BodyText>
                  </BodyText>
                </View>

                <View style={styles.location}>
                  <BodyText size={11} tone={colors.muted}>
                    {item.storageLocation}
                  </BodyText>

                  <View style={styles.stockBadge}>
                    <LabelPill
                      text={item.quantityKg > 0 ? "In stock" : "Out of stock"}
                    />
                  </View>
                </View>
              </View>

              <BodyText size={11} tone={colors.muted} style={styles.updated}>
                Registered:{" "}
                {inventoryMonthKey(item.createdAtMillis) === "undated"
                  ? "Date unavailable"
                  : new Date(item.createdAtMillis!).toLocaleDateString(
                      "en-PH",
                      {
                        timeZone: "Asia/Manila",
                        year: "numeric",
                        month: "short",
                        day: "numeric",
                      },
                    )}
              </BodyText>

              <BodyText size={11} tone={colors.muted} style={styles.updated}>
                Updated {item.lastUpdated}
              </BodyText>
            </Pressable>
          ))}

          {visibleItems.length === 0 && (
            <Surface style={styles.stateBox}>
              <Ionicons
                name="file-tray-outline"
                size={28}
                color={colors.secondary}
              />

              <BodyText
                size={14}
                weight="semibold"
                tone={colors.primary}
                style={styles.stateText}
              >
                {scopedItems.length === 0
                  ? showAllAvailable
                    ? "No available stock"
                    : "No inventory records this month"
                  : "No matching inventory records"}
              </BodyText>
            </Surface>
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
    position: "relative",
    overflow: "hidden",
    paddingVertical: 7,
    minHeight: 98,
  },
  headerDecoration: {
    position: "absolute",
    top: 2,
    right: 49,
    opacity: 0.48,
    transform: [{ rotate: "-22deg" }],
  },
  instituteText: {
    marginTop: 4,
  },
  headerText: {
    flex: 1,
  },
  title: {
    marginTop: 4,
    letterSpacing: -0.8,
  },
  subtitle: {
    marginTop: 6,
  },
  headerIcon: {
    width: 48,
    height: 48,
    borderRadius: 17,
    backgroundColor: "#E4EFE2",
    borderWidth: 1,
    borderColor: "#CDDDCB",
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 10,
    shadowColor: "#21372A",
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  overview: {
    marginTop: 19,
    padding: 14,
    paddingBottom: 13,
    borderRadius: 22,
    backgroundColor: "#EDF4E9",
    borderWidth: 1,
    borderColor: "#DCE8D6",
  },
  overviewHeading: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 4,
  },
  overviewHeadingText: {
    flex: 1,
  },
  livePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 3,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: "#C6D9C5",
    backgroundColor: "#F8FBF6",
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#6C9B58",
  },
  stats: {
    flexDirection: "row",
    gap: 9,
    marginBottom: 0,
  },
  statCard: {
    flex: 1,
    minWidth: 0,
    padding: 13,
    backgroundColor: "#FFFFFF",
    borderRadius: 17,
    borderColor: "#DDE7DB",
    shadowColor: "#274C31",
    shadowOpacity: 0.045,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 8,
    elevation: 1,
  },
  statIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: "#E5F0E0",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 11,
  },
  statValue: {
    marginVertical: 6,
    letterSpacing: -0.6,
  },
  listHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginTop: 22,
  },
  listHeading: {
    flex: 1,
    marginRight: 8,
  },
  addButton: {
    height: 50,
    borderRadius: 13,
    backgroundColor: colors.primary,
    flexDirection: "row",
    gap: 9,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: colors.primary,
    shadowOpacity: 0.13,
    shadowRadius: 9,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  openingStockNote: {
    marginTop: 10,
    marginBottom: 13,
    paddingHorizontal: 11,
    paddingVertical: 9,
    backgroundColor: "#F1F5ED",
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
  },
  openingStockHint: {
    flex: 1,
    lineHeight: 17,
  },

  // Monthly records and operational stock navigation.
  scopeActions: {
    gap: 8,
    marginBottom: 13,
  },
  scopeButton: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: "#D2E3D0",
    borderRadius: 12,
    backgroundColor: "#F1F7EF",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 10,
  },

  filterPanel: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E0E8DE",
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 0,
    marginBottom: 15,
  },
  productFilterLabel: {
    marginTop: 12,
    marginBottom: 0,
  },
  search: {
    flexDirection: "row",
    gap: 10,
    alignItems: "center",
    height: 48,
    backgroundColor: "#F9FBF9",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#DCE6DC",
    paddingHorizontal: 12,
  },
  searchInput: {
    flex: 1,
    height: "100%",
    fontSize: 13,
    fontFamily: fonts.regular,
    color: colors.text,
  },
  filters: {
    flexDirection: "row",
    gap: 8,
    marginTop: 8,
    marginBottom: 12,
  },
  stockFilterLabel: {
    marginTop: 2,
    marginBottom: 8,
  },
  stockFilters: {
    flexDirection: "row",
    gap: 7,
    marginBottom: 13,
  },
  stockFilterButton: {
    flex: 1,
    minWidth: 0,
    minHeight: 39,
    paddingHorizontal: 5,
    alignItems: "center",
    justifyContent: "center",
  },
  stockFilterText: {
    textAlign: "center",
  },
  filterButton: {
    paddingHorizontal: 16,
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
  records: {
    gap: 12,
  },
  card: {
    position: "relative",
    overflow: "hidden",
    padding: 16,
    borderWidth: 1,
    borderColor: "#DEE7DE",
    borderRadius: 17,
    backgroundColor: colors.surface,
    shadowColor: colors.primary,
    shadowOpacity: 0.06,
    shadowOffset: { width: 0, height: 3 },
    shadowRadius: 9,
    elevation: 2,
  },
  cardAccent: {
    position: "absolute",
    top: 15,
    bottom: 15,
    left: 0,
    width: 3,
    borderTopRightRadius: 3,
    borderBottomRightRadius: 3,
    backgroundColor: "#86A787",
  },
  pressedCard: {
    opacity: 0.8,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  batchGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
  },
  batchIcon: {
    width: 43,
    height: 43,
    borderRadius: 12,
    backgroundColor: "#EAF2E5",
    alignItems: "center",
    justifyContent: "center",
  },
  rawSilkIcon: {
    backgroundColor: "#E5EEE9",
  },
  productText: {
    marginTop: 3,
  },
  divider: {
    height: 1,
    backgroundColor: "#E9EFE8",
    marginVertical: 13,
  },
  sourceRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 13,
    paddingTop: 10,
  },
  cardBottom: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  quantity: {
    marginTop: 4,
  },
  location: {
    flex: 1,
    alignItems: "flex-end",
  },
  stockBadge: {
    marginTop: 7,
  },
  updated: {
    marginTop: 13,
  },
  stateBox: {
    padding: 28,
    alignItems: "center",
  },
  stateText: {
    marginTop: 12,
    textAlign: "center",
  },
});

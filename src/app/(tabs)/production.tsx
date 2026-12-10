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

import {
  BodyText,
  LabelPill,
  Page,
  SectionHeading,
  Surface,
} from "@/components/ui/kit";

import { useAuth } from "@/features/auth/AuthProvider";

import { subscribeToInventoryAdmin } from "@/features/inventory/inventoryService";

import {
  subscribeToProductionRecords,
  type ProductionRecord,
} from "@/features/production/productionService";

import { colors, radius } from "@/theme/tokens";

type Filter = "All" | "Cocoon" | "Raw Silk";

// productionDate is already a Philippine calendar date from productionService.
// Match the same date grouping used by Records Archive.
function productionMonthKey(value: string): string {
  const match = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.exec(
    value.trim(),
  );
  return match ? `${match[1]}-${match[2]}` : "undated";
}

function currentPhilippineMonth(): string {
  return new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 7);
}

export default function ProductionScreen() {
  const { user } = useAuth();

  const [records, setRecords] = useState<ProductionRecord[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("All");
  const [currentMonth, setCurrentMonth] = useState(currentPhilippineMonth);
  const [showOtherPending, setShowOtherPending] = useState(false);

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

  // Return to current-month records when the Philippine month changes.
  useEffect(() => {
    setShowOtherPending(false);
  }, [currentMonth]);

  useEffect(() => {
    return subscribeToProductionRecords(
      (items) => {
        setRecords(items);
        setLoading(false);
        setError("");
      },
      (firebaseError) => {
        console.error(firebaseError);
        setLoading(false);
        setError("Unable to load production records.");
      },
    );
  }, []);

  useEffect(() => {
    if (!user) {
      setIsAdmin(false);
      return;
    }

    return subscribeToInventoryAdmin(user.uid, setIsAdmin);
  }, [user?.uid]);

  const monthLabel = new Date(
    `${currentMonth}-01T00:00:00Z`,
  ).toLocaleDateString("en-PH", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

  const monthlyRecords = useMemo(
    () =>
      records.filter(
        (item) => productionMonthKey(item.productionDate) === currentMonth,
      ),
    [records, currentMonth],
  );

  // Operational exception: pending receipts outside the current month
  // remain reachable through the original production details route.
  const otherPending = useMemo(
    () =>
      records.filter(
        (item) =>
          item.status === "pending" &&
          productionMonthKey(item.productionDate) !== currentMonth,
      ),
    [records, currentMonth],
  );

  const scopedRecords = showOtherPending ? otherPending : monthlyRecords;

  // Monthly recorded production, including pending and legacy records as before.
  const totals = useMemo(() => {
    function total(product: "Cocoon" | "Raw Silk") {
      return monthlyRecords
        .filter((item) => item.product === product)
        .reduce((sum, item) => sum + item.quantityProducedKg, 0);
    }

    return {
      cocoon: total("Cocoon"),
      rawSilk: total("Raw Silk"),
    };
  }, [monthlyRecords]);

  const visible = useMemo(() => {
    const keyword = search.trim().toLowerCase();

    return scopedRecords.filter((item) => {
      const matchesProduct = filter === "All" || item.product === filter;

      const matchesSearch = [
        item.batchId,
        item.product,
        item.productionDate,
        item.notes,
        item.status,
      ].some((value) => value.toLowerCase().includes(keyword));

      return matchesProduct && matchesSearch;
    });
  }, [scopedRecords, search, filter]);

  function statusText(item: ProductionRecord) {
    if (item.status === "pending") {
      return "Pending receipt";
    }

    if (item.status === "received") {
      return "Received";
    }

    return "Earlier record";
  }

  return (
    <Page>
      <View style={styles.header}>
        {/* Decorative accent: does not affect production data. */}
        <View pointerEvents="none" style={styles.headerDecoration}>
          <Ionicons name="leaf-outline" size={69} color="#DFEADD" />
        </View>
        <View style={{ flex: 1 }}>
          <BodyText size={13} weight="semibold" tone={colors.secondary}>
            CocoonTrack
          </BodyText>

          <BodyText
            size={27}
            weight="bold"
            tone={colors.primary}
            style={styles.title}
          >
            Production
          </BodyText>

          <BodyText size={13} tone={colors.muted} style={styles.subtitle}>
            Monitor cocoon and raw silk production.
          </BodyText>
        </View>

        <View style={styles.headerIcon}>
          <Ionicons
            name="stats-chart-outline"
            size={23}
            color={colors.primary}
          />
        </View>
      </View>

      <View style={styles.overview}>
        <View style={styles.overviewHeading}>
          <View style={styles.overviewHeadingText}>
            <SectionHeading title="Production overview" caption={monthLabel} />
          </View>
          <View style={styles.overviewPill}>
            <Ionicons
              name="analytics-outline"
              size={13}
              color={colors.secondary}
            />
            <BodyText size={9} weight="bold" tone={colors.secondary}>
              THIS MONTH
            </BodyText>
          </View>
        </View>

        <View style={styles.statsRow}>
          <Surface style={styles.statCard}>
            <View pointerEvents="none" style={styles.statAccent} />
            <View style={styles.statIcon}>
              <Ionicons
                name="leaf-outline"
                size={19}
                color={colors.secondary}
              />
            </View>

            <BodyText size={12} tone={colors.muted}>
              Cocoon production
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
              kg produced
            </BodyText>
          </Surface>

          <Surface style={styles.statCard}>
            <View pointerEvents="none" style={styles.statAccent} />
            <View style={[styles.statIcon, styles.silkStatIcon]}>
              <Ionicons
                name="layers-outline"
                size={19}
                color={colors.secondary}
              />
            </View>

            <BodyText size={12} tone={colors.muted}>
              Raw silk production
            </BodyText>

            <BodyText
              size={23}
              weight="bold"
              tone={colors.primary}
              style={styles.statValue}
            >
              {totals.rawSilk.toFixed(3)}
            </BodyText>

            <BodyText size={11} tone={colors.secondary}>
              kg produced
            </BodyText>
          </Surface>
        </View>
      </View>

      <View style={styles.listHeader}>
        <View style={styles.listHeading}>
          <SectionHeading
            title={showOtherPending ? "Pending receipts" : "Production records"}
            caption={
              showOtherPending
                ? "Outside the current month"
                : `Current month · ${monthLabel}`
            }
          />
        </View>

        <LabelPill
          text={`${visible.length} ${
            visible.length === 1 ? "record" : "records"
          }`}
        />
      </View>

      {/* Actions */}
      <View style={styles.actions}>
        {isAdmin && (
          <Pressable
            style={[styles.action, styles.primaryAction]}
            onPress={() => router.push("/production/add")}
          >
            <Ionicons
              name="add-circle-outline"
              size={18}
              color={colors.surface}
            />

            <BodyText size={12} weight="bold" tone={colors.surface}>
              Add production
            </BodyText>
          </Pressable>
        )}
      </View>

      <View style={styles.scopeActions}>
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

        {!loading &&
          !error &&
          (otherPending.length > 0 || showOtherPending) && (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: showOtherPending }}
              onPress={() => setShowOtherPending((value) => !value)}
              style={[styles.scopeButton, styles.pendingAction]}
            >
              <Ionicons
                name={showOtherPending ? "calendar-outline" : "time-outline"}
                size={18}
                color={colors.primary}
              />
              <View style={styles.pendingActionText}>
                <BodyText size={12} weight="semibold" tone={colors.primary}>
                  {showOtherPending
                    ? "Back to this month"
                    : "Pending receipts outside this month"}
                </BodyText>
                {!showOtherPending && (
                  <BodyText size={11} tone={colors.muted}>
                    {otherPending.length} awaiting confirmation
                  </BodyText>
                )}
              </View>
              <Ionicons
                name="chevron-forward"
                size={17}
                color={colors.secondary}
              />
            </Pressable>
          )}
      </View>

      {/* Existing search and product filters, grouped visually. */}
      <View style={styles.filterPanel}>
        {/* Search */}
        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={18} color={colors.muted} />

          <TextInput
            style={styles.searchInput}
            value={search}
            onChangeText={setSearch}
            placeholder="Search batch, product, or status"
            placeholderTextColor="#9BA79D"
            autoCorrect={false}
          />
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
          {(["All", "Cocoon", "Raw Silk"] as const).map((option) => (
            <Pressable
              key={option}
              onPress={() => setFilter(option)}
              style={[styles.filter, filter === option && styles.activeFilter]}
            >
              <BodyText
                size={12}
                weight="semibold"
                tone={filter === option ? colors.surface : colors.secondary}
              >
                {option}
              </BodyText>
            </Pressable>
          ))}
        </View>
      </View>

      {loading && (
        <Surface style={styles.state}>
          <ActivityIndicator size="large" color={colors.primary} />

          <BodyText size={12} tone={colors.muted}>
            Loading production records...
          </BodyText>
        </Surface>
      )}

      {!loading && error !== "" && (
        <Surface style={styles.state}>
          <BodyText size={12} tone={colors.danger}>
            {error}
          </BodyText>
        </Surface>
      )}

      {!loading && !error && (
        <View style={styles.records}>
          {visible.map((item) => (
            <Pressable
              key={item.id}
              onPress={() =>
                router.push({
                  pathname: "/production/[id]",
                  params: { id: item.id },
                })
              }
              style={({ pressed }) => [pressed && styles.pressedCard]}
            >
              <Surface style={styles.recordCard}>
                <View pointerEvents="none" style={styles.recordAccent} />
                <View style={styles.cardTop}>
                  <View style={styles.batchIcon}>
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

                  <View style={styles.batchInfo}>
                    <BodyText size={15} weight="bold" tone={colors.primary}>
                      {item.batchId}
                    </BodyText>

                    <BodyText
                      size={11}
                      tone={colors.muted}
                      style={{ marginTop: 4 }}
                    >
                      {item.product}
                      {item.isDemo ? " · Sample" : ""}
                    </BodyText>
                  </View>

                  <Ionicons
                    name="chevron-forward"
                    size={19}
                    color={colors.secondary}
                  />
                </View>

                {/* Every production record originates in Production. */}
                <View style={styles.sourceRow}>
                  <Ionicons
                    name="git-branch-outline"
                    size={15}
                    color={colors.secondary}
                  />
                  <BodyText size={11} tone={colors.muted}>
                    Record Source:{" "}
                    <BodyText
                      size={11}
                      weight="semibold"
                      tone={colors.secondary}
                    >
                      From Production
                    </BodyText>
                  </BodyText>
                </View>

                <View style={styles.divider} />

                <BodyText size={11} tone={colors.muted}>
                  Quantity produced
                </BodyText>

                <BodyText
                  size={23}
                  weight="bold"
                  tone={colors.primary}
                  style={styles.quantity}
                >
                  {item.quantityProducedKg.toFixed(3)}
                  <BodyText size={12} tone={colors.muted}>
                    {" "}
                    kg
                  </BodyText>
                </BodyText>

                <View style={styles.dateRow}>
                  <Ionicons
                    name="calendar-outline"
                    size={15}
                    color={colors.muted}
                  />

                  <BodyText size={12} tone={colors.muted}>
                    Production date: {item.productionDate}
                  </BodyText>
                </View>

                <View
                  style={[
                    styles.statusRow,
                    item.status === "received"
                      ? styles.receivedStatus
                      : item.status === "pending"
                        ? styles.pendingStatus
                        : styles.legacyStatus,
                  ]}
                >
                  <Ionicons
                    name={
                      item.status === "received"
                        ? "checkmark-circle-outline"
                        : "time-outline"
                    }
                    size={17}
                    color={colors.secondary}
                  />

                  <BodyText size={12} weight="semibold" tone={colors.secondary}>
                    {statusText(item)}
                  </BodyText>
                </View>

                {item.notes.trim() !== "" && (
                  <View style={styles.notes}>
                    <BodyText size={12} tone={colors.text}>
                      {item.notes}
                    </BodyText>
                  </View>
                )}

                <BodyText
                  size={11}
                  tone={colors.muted}
                  style={styles.recordedAt}
                >
                  Recorded {item.createdAt}
                </BodyText>
              </Surface>
            </Pressable>
          ))}

          {visible.length === 0 && (
            <Surface style={styles.state}>
              <Ionicons
                name="document-text-outline"
                size={29}
                color={colors.secondary}
              />

              <BodyText size={13} tone={colors.muted}>
                {scopedRecords.length === 0
                  ? showOtherPending
                    ? "No pending receipts outside this month."
                    : "No production records this month."
                  : "No matching production records."}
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
  title: {
    marginTop: 4,
    letterSpacing: -0.8,
  },
  subtitle: {
    marginTop: 6,
    lineHeight: 19,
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
    shadowColor: colors.primary,
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  overview: {
    marginTop: 19,
    padding: 14,
    paddingBottom: 13,
    backgroundColor: "#EDF4E9",
    borderWidth: 1,
    borderColor: "#DCE8D6",
    borderRadius: 22,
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
  overviewPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 3,
    backgroundColor: "#F8FBF6",
    borderWidth: 1,
    borderColor: "#C6D9C5",
    borderRadius: 9,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  statsRow: {
    flexDirection: "row",
    gap: 9,
    marginBottom: 0,
  },
  statCard: {
    flex: 1,
    minWidth: 0,
    padding: 13,
    overflow: "hidden",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: "#DDE7DB",
    borderRadius: 17,
    shadowColor: "#274C31",
    shadowOpacity: 0.045,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 8,
    elevation: 1,
  },
  statAccent: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 3,
    backgroundColor: "#91AB87",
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
  silkStatIcon: {
    backgroundColor: "#E5EEE9",
  },
  statValue: {
    marginVertical: 6,
    letterSpacing: -0.6,
  },
  listHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    justifyContent: "space-between",
    marginTop: 22,
  },
  listHeading: {
    flex: 1,
    marginRight: 8,
  },
  actions: {
    flexDirection: "row",
    gap: 9,
    marginBottom: 13,
  },
  action: {
    flex: 1,
    minHeight: 50,
    borderRadius: 13,
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
  },
  primaryAction: {
    backgroundColor: colors.primary,
    shadowColor: colors.primary,
    shadowOpacity: 0.13,
    shadowRadius: 9,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  outlineAction: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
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
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  pendingAction: {
    backgroundColor: "#FFF5E7",
    borderColor: "#F2DFBF",
  },
  pendingActionText: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  filterPanel: {
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 0,
    marginBottom: 15,
    backgroundColor: colors.surface,
    borderColor: "#E0E8DE",
    borderWidth: 1,
    borderRadius: 18,
  },
  searchBox: {
    height: 48,
    borderWidth: 1,
    borderColor: "#DCE6DC",
    borderRadius: 12,
    backgroundColor: "#F9FBF9",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    gap: 9,
  },
  searchInput: {
    flex: 1,
    height: "100%",
    fontSize: 13,
    color: colors.text,
  },
  productFilterLabel: {
    marginTop: 12,
    marginBottom: 0,
  },
  filters: {
    flexDirection: "row",
    gap: 8,
    marginTop: 8,
    marginBottom: 12,
  },
  filter: {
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
  pressedCard: {
    opacity: 0.8,
  },
  recordCard: {
    position: "relative",
    overflow: "hidden",
    padding: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: "#DEE7DE",
    borderRadius: 17,
    shadowColor: colors.primary,
    shadowOpacity: 0.06,
    shadowOffset: { width: 0, height: 3 },
    shadowRadius: 9,
    elevation: 2,
  },
  recordAccent: {
    position: "absolute",
    top: 15,
    bottom: 15,
    left: 0,
    width: 3,
    borderTopRightRadius: 3,
    borderBottomRightRadius: 3,
    backgroundColor: "#86A787",
  },
  cardTop: {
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
  batchInfo: {
    flex: 1,
    minWidth: 0,
  },
  sourceRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginTop: 13,
    paddingTop: 9,
  },
  divider: {
    height: 1,
    backgroundColor: "#E9EFE8",
    marginVertical: 13,
  },
  quantity: {
    marginTop: 6,
    letterSpacing: -0.5,
  },
  dateRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginTop: 15,
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 7,
    marginTop: 12,
    paddingVertical: 6,
    paddingHorizontal: 9,
    borderRadius: 9,
    borderWidth: 1,
  },
  receivedStatus: {
    backgroundColor: "#EFF7ED",
    borderColor: "#D9E8D6",
  },
  pendingStatus: {
    backgroundColor: "#FFF5E7",
    borderColor: "#F2DFBF",
  },
  legacyStatus: {
    backgroundColor: "#F2F5F0",
    borderColor: "#E1E8DE",
  },
  notes: {
    marginTop: 14,
    padding: 12,
    borderRadius: radius.small,
    backgroundColor: colors.primarySoft,
  },
  recordedAt: {
    marginTop: 14,
    lineHeight: 16,
  },
  state: {
    padding: 28,
    alignItems: "center",
    gap: 12,
  },
});

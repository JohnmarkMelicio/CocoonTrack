import { useEffect, useMemo, useState } from "react";

import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from "react-native";

import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";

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

import { colors, fonts, radius } from "@/theme/tokens";

type Filter = "All" | "Cocoon" | "Raw Silk";

const filters: Filter[] = ["All", "Cocoon", "Raw Silk"];

export default function ProductionScreen() {
  const { user } = useAuth();

  const [records, setRecords] = useState<ProductionRecord[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [canManage, setCanManage] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("All");

  // Listen to Firestore production records.
  useEffect(() => {
    const unsubscribe = subscribeToProductionRecords(
      (items) => {
        setRecords(items);
        setError("");
        setLoading(false);
      },
      (firebaseError) => {
        console.error("Production error:", firebaseError);

        setRecords([]);
        setLoading(false);

        setError(
          firebaseError.code === "permission-denied"
            ? "You do not have permission to view production records."
            : "Unable to load production records.",
        );
      },
    );

    return () => unsubscribe();
  }, []);

  // Determine administrator access.
  useEffect(() => {
    if (!user) {
      setCanManage(false);
      return;
    }

    const unsubscribe = subscribeToInventoryAdmin(user.uid, setCanManage);

    return () => unsubscribe();
  }, [user?.uid]);

  // Calculate production summary totals.
  const totals = useMemo(() => {
    const totalFor = (product: "Cocoon" | "Raw Silk") =>
      records
        .filter((record) => record.product === product)
        .reduce((total, record) => total + record.quantityProducedKg, 0);

    return {
      cocoon: totalFor("Cocoon"),
      rawSilk: totalFor("Raw Silk"),
    };
  }, [records]);

  // Search and filter production records.
  const visible = useMemo(() => {
    const keyword = search.trim().toLowerCase();

    return records.filter((item) => {
      const productMatches = filter === "All" || item.product === filter;

      const searchMatches = [
        item.batchId,
        item.product,
        item.productionDate,
        item.notes,
      ].some((value) => value.toLowerCase().includes(keyword));

      return productMatches && searchMatches;
    });
  }, [records, search, filter]);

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

      {/* Production overview */}
      <View style={styles.overview}>
        <SectionHeading
          title="Production overview"
          caption="Total recorded production"
        />

        <View style={styles.stats}>
          {/* Cocoon production */}
          <Surface style={styles.statCard}>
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

          {/* Raw silk production */}
          <Surface style={styles.statCard}>
            <View style={styles.statIcon}>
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

      {/* Production history heading */}
      <View style={styles.listHeader}>
        <View style={styles.listTitle}>
          <SectionHeading
            title="Production records"
            caption="Recorded production activities"
          />
        </View>

        <LabelPill
          text={`${visible.length} ${
            visible.length === 1 ? "record" : "records"
          }`}
        />
      </View>

      {/* Action buttons */}
      <View style={styles.actionRow}>
        {canManage && (
          <Pressable
            style={[styles.actionButton, styles.addButton]}
            onPress={() => router.push("/production/add")}
            accessibilityRole="button"
          >
            <Ionicons
              name="add-circle-outline"
              size={19}
              color={colors.surface}
            />

            <BodyText size={12} weight="bold" tone={colors.surface}>
              Add production
            </BodyText>
          </Pressable>
        )}

        <Pressable
          style={[styles.actionButton, styles.reportsButton]}
          onPress={() => router.push("/reports")}
          accessibilityRole="button"
        >
          <Ionicons name="bar-chart-outline" size={19} color={colors.primary} />

          <BodyText size={12} weight="bold" tone={colors.primary}>
            View reports
          </BodyText>
        </Pressable>
      </View>

      {/* Search */}
      <View style={styles.searchBox}>
        <Ionicons name="search-outline" size={19} color={colors.muted} />

        <TextInput
          style={styles.searchInput}
          value={search}
          onChangeText={setSearch}
          placeholder="Search batch, product, or date"
          placeholderTextColor="#9BA79D"
          autoCorrect={false}
          accessibilityLabel="Search production records"
        />

        {search.length > 0 && (
          <Pressable
            onPress={() => setSearch("")}
            accessibilityLabel="Clear search"
            hitSlop={8}
          >
            <Ionicons name="close-circle" size={19} color={colors.muted} />
          </Pressable>
        )}
      </View>

      {/* Product filters */}
      <View style={styles.filters}>
        {filters.map((option) => {
          const selected = filter === option;

          return (
            <Pressable
              key={option}
              onPress={() => setFilter(option)}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              style={[styles.filterButton, selected && styles.selectedFilter]}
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

      {/* Loading state */}
      {loading && (
        <Surface style={styles.stateCard}>
          <ActivityIndicator size="large" color={colors.primary} />

          <BodyText size={13} tone={colors.muted} style={styles.stateText}>
            Loading production records...
          </BodyText>
        </Surface>
      )}

      {/* Error state */}
      {!loading && error !== "" && (
        <Surface style={styles.stateCard}>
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

      {/* Production record cards */}
      {!loading && !error && (
        <View style={styles.records}>
          {visible.map((item) => (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={`View production details for ${item.batchId}`}
              onPress={() =>
                router.push({
                  pathname: "/production/[id]",
                  params: { id: item.id },
                })
              }
              style={({ pressed }) => [pressed && styles.pressedCard]}
            >
              <Surface style={styles.recordCard}>
                <View style={styles.cardHeader}>
                  <View style={styles.batchGroup}>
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

                    <View style={styles.batchText}>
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
                    size={20}
                    color={colors.secondary}
                  />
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

                {item.notes.trim().length > 0 && (
                  <View style={styles.notesBox}>
                    <BodyText
                      size={12}
                      tone={colors.text}
                      style={styles.notesText}
                    >
                      {item.notes}
                    </BodyText>
                  </View>
                )}

                <View style={styles.cardFooter}>
                  <BodyText size={11} tone={colors.muted}>
                    Recorded {item.createdAt}
                  </BodyText>

                  <BodyText size={11} weight="semibold" tone={colors.secondary}>
                    View details
                  </BodyText>
                </View>
              </Surface>
            </Pressable>
          ))}

          {/* Empty state */}
          {visible.length === 0 && (
            <Surface style={styles.stateCard}>
              <View style={styles.emptyIcon}>
                <Ionicons
                  name="document-text-outline"
                  size={29}
                  color={colors.secondary}
                />
              </View>

              <BodyText
                size={15}
                weight="semibold"
                tone={colors.primary}
                style={styles.stateText}
              >
                {records.length === 0
                  ? "No production records yet"
                  : "No matching production records"}
              </BodyText>

              <BodyText
                size={12}
                tone={colors.muted}
                style={styles.emptyDescription}
              >
                {records.length === 0
                  ? "Production activities will appear here once recorded."
                  : "Try a different search or product filter."}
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
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 10,
  },
  overview: {
    marginTop: 30,
  },
  stats: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 27,
  },
  statCard: {
    flex: 1,
    padding: 15,
  },
  statIcon: {
    width: 35,
    height: 35,
    borderRadius: 11,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  statValue: {
    marginVertical: 8,
  },
  listHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  listTitle: {
    flex: 1,
    marginRight: 8,
  },
  actionRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 15,
  },
  actionButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: radius.small,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 7,
  },
  addButton: {
    backgroundColor: colors.primary,
  },
  reportsButton: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  searchBox: {
    height: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: colors.surface,
    borderRadius: radius.small,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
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
    marginTop: 12,
    marginBottom: 19,
  },
  filterButton: {
    paddingVertical: 10,
    paddingHorizontal: 17,
    borderRadius: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  selectedFilter: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  records: {
    gap: 12,
  },
  pressedCard: {
    opacity: 0.75,
  },
  recordCard: {
    padding: 17,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  batchGroup: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
  },
  batchIcon: {
    width: 43,
    height: 43,
    borderRadius: 12,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  batchText: {
    flex: 1,
  },
  productText: {
    marginTop: 3,
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: 16,
  },
  quantity: {
    marginTop: 6,
  },
  dateRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginTop: 16,
  },
  notesBox: {
    marginTop: 15,
    padding: 12,
    backgroundColor: colors.primarySoft,
    borderRadius: radius.small,
  },
  notesText: {
    lineHeight: 19,
  },
  cardFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 9,
    marginTop: 16,
  },
  stateCard: {
    alignItems: "center",
    padding: 28,
  },
  stateText: {
    marginTop: 12,
    textAlign: "center",
  },
  emptyIcon: {
    width: 58,
    height: 58,
    borderRadius: 17,
    backgroundColor: colors.primarySoft,
    justifyContent: "center",
    alignItems: "center",
  },
  emptyDescription: {
    marginTop: 8,
    textAlign: "center",
    lineHeight: 19,
  },
});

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

import { colors, radius } from "@/theme/tokens";

type Filter = "All" | "Cocoon" | "Raw Silk";

export default function ProductionScreen() {
  const { user } = useAuth();

  const [records, setRecords] = useState<ProductionRecord[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("All");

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

  const totals = useMemo(() => {
    function total(product: "Cocoon" | "Raw Silk") {
      return records
        .filter((item) => item.product === product)
        .reduce((sum, item) => sum + item.quantityProducedKg, 0);
    }

    return {
      cocoon: total("Cocoon"),
      rawSilk: total("Raw Silk"),
    };
  }, [records]);

  const visible = useMemo(() => {
    const keyword = search.trim().toLowerCase();

    return records.filter((item) => {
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
  }, [records, search, filter]);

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
        <SectionHeading
          title="Production overview"
          caption="Total recorded production"
        />

        <View style={styles.statsRow}>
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

      <View style={styles.listHeader}>
        <View style={{ flex: 1 }}>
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

        <Pressable
          style={[styles.action, styles.outlineAction]}
          onPress={() => router.push("/reports")}
        >
          <Ionicons name="bar-chart-outline" size={18} color={colors.primary} />

          <BodyText size={12} weight="bold" tone={colors.primary}>
            View reports
          </BodyText>
        </Pressable>
      </View>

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
              style={({ pressed }) => [pressed && { opacity: 0.75 }]}
            >
              <Surface style={styles.recordCard}>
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

                <View style={styles.statusRow}>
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
                No production records found.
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
  title: {
    marginTop: 4,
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
  statsRow: {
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
    alignItems: "flex-start",
    gap: 8,
    justifyContent: "space-between",
  },
  actions: {
    flexDirection: "row",
    gap: 9,
    marginBottom: 15,
  },
  action: {
    flex: 1,
    minHeight: 48,
    borderRadius: radius.small,
    flexDirection: "row",
    gap: 7,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
  },
  primaryAction: {
    backgroundColor: colors.primary,
  },
  outlineAction: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  searchBox: {
    height: 51,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.small,
    backgroundColor: colors.surface,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    gap: 9,
  },
  searchInput: {
    flex: 1,
    height: "100%",
    fontSize: 13,
    color: colors.text,
  },
  filters: {
    flexDirection: "row",
    gap: 8,
    marginTop: 12,
    marginBottom: 18,
  },
  filter: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: 10,
  },
  activeFilter: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  records: {
    gap: 12,
  },
  recordCard: {
    padding: 17,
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
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  batchInfo: {
    flex: 1,
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: 15,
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
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginTop: 13,
  },
  notes: {
    marginTop: 14,
    padding: 12,
    borderRadius: radius.small,
    backgroundColor: colors.primarySoft,
  },
  recordedAt: {
    marginTop: 15,
  },
  state: {
    padding: 28,
    alignItems: "center",
    gap: 12,
  },
});

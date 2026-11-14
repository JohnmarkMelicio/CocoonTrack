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

import {
  subscribeToInventory,
  subscribeToInventoryAdmin,
  type InventoryProduct,
  type InventoryRecord,
} from "@/features/inventory/inventoryService";

import { colors, fonts, radius } from "@/theme/tokens";

type Filter = "All" | InventoryProduct;

const filters: Filter[] = ["All", "Cocoon", "Raw Silk"];

export default function InventoryScreen() {
  const { user } = useAuth();

  const [records, setRecords] = useState<InventoryRecord[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [canManage, setCanManage] = useState(false);
  const [keyword, setKeyword] = useState("");
  const [filter, setFilter] = useState<Filter>("All");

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

  // Filter records.
  const visibleItems = useMemo(() => {
    const search = keyword.trim().toLowerCase();

    return records.filter((item) => {
      const matchesProduct = filter === "All" || item.product === filter;

      const matchesSearch = [
        item.batchId,
        item.product,
        item.storageLocation,
      ].some((value) => value.toLowerCase().includes(search));

      return matchesProduct && matchesSearch;
    });
  }, [records, keyword, filter]);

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
            Inventory
          </BodyText>

          <BodyText size={13} tone={colors.muted} style={styles.subtitle}>
            Monitor cocoon and raw silk stock.
          </BodyText>
        </View>

        <View style={styles.headerIcon}>
          <Ionicons name="cube-outline" size={23} color={colors.primary} />
        </View>
      </View>

      {/* Stock overview */}
      <View style={styles.overview}>
        <SectionHeading
          title="Stock overview"
          caption="Available inventory quantities"
        />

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
              {totals.cocoon.toFixed(1)}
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
              {totals.silk.toFixed(1)}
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
            title="Inventory records"
            caption="Search and filter by product or batch"
          />
        </View>

        <LabelPill text={`${visibleItems.length} records`} />
      </View>

      {/* Administrator action */}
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
          <BodyText
            size={12}
            tone={colors.muted}
            style={styles.openingStockHint}
          >
            For stock already available before being recorded in CocoonTrack.
            For newly produced goods, use Add Production instead.
          </BodyText>
        </>
      )}

      {/* Search */}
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
                    {item.quantityKg.toFixed(1)}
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
                No inventory records found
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
    marginVertical: 7,
  },
  listHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  listHeading: {
    flex: 1,
    marginRight: 8,
  },
  addButton: {
    height: 48,
    borderRadius: radius.small,
    backgroundColor: colors.primary,
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  openingStockHint: {
    marginTop: 9,
    marginBottom: 15,
    lineHeight: 18,
  },
  search: {
    flexDirection: "row",
    gap: 10,
    alignItems: "center",
    height: 52,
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
    paddingHorizontal: 17,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  activeFilter: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  records: {
    gap: 11,
  },
  card: {
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.medium,
    backgroundColor: colors.surface,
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
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  productText: {
    marginTop: 3,
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: 15,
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
    marginTop: 14,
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

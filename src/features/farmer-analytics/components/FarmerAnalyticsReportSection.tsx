import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
    ActivityIndicator,
    Pressable,
    ScrollView,
    StyleSheet,
    TextInput,
    View,
} from "react-native";

import { BodyText, SectionHeading, Surface } from "@/components/ui/kit";

import type {
    CocoonClass,
    SilkwormCode,
} from "@/features/cocoon-purchases/cocoonPurchaseService";

import {
    CLASS_COLORS,
    FARMER_CLASSES,
    FARMER_SILKWORM_CODES,
    calculateFarmerSupply,
    subscribeToAnalyticsPurchases,
    validOptionalDate,
    type AnalyticsPurchase,
    type FarmerSupplySummary,
} from "@/features/farmer-analytics/farmerAnalyticsService";

import { colors, radius } from "@/theme/tokens";

const CHART_HEIGHT = 148;

function kg(value: number): string {
  return `${value.toFixed(3)} kg`;
}

// Same chart behavior as your Monthly Production graph.
function FarmerChart({
  farmers,
  dateFrom,
  dateTo,
  classification,
  silkwormCode,
}: {
  farmers: FarmerSupplySummary[];
  dateFrom: string;
  dateTo: string;
  classification: CocoonClass | "All";
  silkwormCode: SilkwormCode | "All";
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const selected =
    farmers.find((farmer) => farmer.farmerId === selectedId) ?? farmers[0];

  const maximum = Math.max(0, ...farmers.map((farmer) => farmer.totalKg));

  function barHeight(value: number): number {
    if (maximum <= 0 || value <= 0) return 0;

    return Math.max(4, Math.round((value / maximum) * CHART_HEIGHT));
  }

  return (
    <Surface style={styles.chartCard}>
      <View style={styles.chartHeading}>
        <BodyText size={13} weight="semibold" tone={colors.primary}>
          Farmer supply (kg)
        </BodyText>

        <Ionicons name="bar-chart-outline" size={19} color={colors.secondary} />
      </View>

      {/* Classification legend */}
      <View style={styles.legendRow}>
        {FARMER_CLASSES.map((item) => (
          <View key={item} style={styles.legendItem}>
            <View
              style={[
                styles.legendDot,
                {
                  backgroundColor: CLASS_COLORS[item],
                },
              ]}
            />

            <BodyText size={11} tone={colors.muted}>
              Class {item}
            </BodyText>
          </View>
        ))}
      </View>

      <BodyText size={10} tone={colors.muted} style={styles.scaleLabel}>
        {maximum > 0
          ? `Highest plotted value: ${kg(maximum)}`
          : "No farmer supplies in this selection"}
      </BodyText>

      {/* Horizontally scrollable vertical bars */}
      {farmers.length === 0 ? (
        <View style={styles.emptyChart}>
          <BodyText size={12} tone={colors.muted}>
            No farmer purchases match these filters.
          </BodyText>
        </View>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chartScrollContent}
          nestedScrollEnabled
        >
          {farmers.map((farmer) => {
            const isSelected = farmer.farmerId === selected?.farmerId;

            return (
              <Pressable
                key={farmer.farmerId}
                onPress={() => setSelectedId(farmer.farmerId)}
                accessibilityRole="button"
                accessibilityLabel={`View classification for ${farmer.farmerName}`}
                accessibilityState={{
                  selected: isSelected,
                }}
                style={[
                  styles.farmerColumn,
                  isSelected && styles.selectedColumn,
                ]}
              >
                <View style={styles.barArea}>
                  <View
                    style={[
                      styles.stackedBar,
                      {
                        height: barHeight(farmer.totalKg),
                      },
                    ]}
                  >
                    {FARMER_CLASSES.map((item) => {
                      const amount = farmer.classificationKg[item];

                      return amount > 0 ? (
                        <View
                          key={item}
                          style={{
                            flex: amount,
                            backgroundColor: CLASS_COLORS[item],
                          }}
                        />
                      ) : null;
                    })}
                  </View>
                </View>

                <BodyText
                  size={10}
                  tone={isSelected ? colors.primary : colors.muted}
                  style={styles.farmerAxisLabel}
                >
                  {farmer.farmerName.length > 10
                    ? `${farmer.farmerName.slice(0, 9)}…`
                    : farmer.farmerName}
                </BodyText>
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      {/* Selected farmer details */}
      {selected && (
        <View style={styles.selectedDetails}>
          <BodyText size={12} weight="semibold" tone={colors.primary}>
            {selected.farmerName} · {kg(selected.totalKg)}
          </BodyText>

          {FARMER_CLASSES.map((item) => (
            <BodyText key={item} size={12} tone={colors.secondary}>
              Class {item}: {kg(selected.classificationKg[item])}
            </BodyText>
          ))}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`View ${selected.farmerName} purchase records`}
            onPress={() =>
              router.push({
                pathname: "/farmer-analytics/[farmerId]",
                params: {
                  farmerId: selected.farmerId,
                  from: dateFrom,
                  to: dateTo,
                  grade: classification,
                  code: silkwormCode,
                },
              })
            }
            style={styles.detailLink}
          >
            <BodyText size={12} weight="semibold" tone={colors.primary}>
              View farmer details
            </BodyText>

            <Ionicons
              name="chevron-forward-outline"
              size={17}
              color={colors.primary}
            />
          </Pressable>
        </View>
      )}

      <BodyText size={11} tone={colors.muted} style={styles.chartHint}>
        Tap a farmer to see exact classification quantities.
      </BodyText>
    </Surface>
  );
}

export default function FarmerAnalyticsReportSection() {
  const [purchases, setPurchases] = useState<AnalyticsPurchase[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [invalidCount, setInvalidCount] = useState(0);

  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [farmerSearch, setFarmerSearch] = useState("");

  const [classification, setClassification] = useState<CocoonClass | "All">(
    "All",
  );

  const [silkwormCode, setSilkwormCode] = useState<SilkwormCode | "All">("All");

  useEffect(() => {
    return subscribeToAnalyticsPurchases(
      (items, excluded) => {
        setPurchases(items);
        setInvalidCount(excluded);
        setError("");
        setLoading(false);
      },
      (caught) => {
        console.error("Farmer analytics error:", caught);

        setError("Unable to load farmer purchases. Check read permissions.");

        setLoading(false);
      },
    );
  }, []);

  const validDates =
    validOptionalDate(dateFrom) &&
    validOptionalDate(dateTo) &&
    (!dateFrom || !dateTo || dateFrom <= dateTo);

  const farmers = useMemo(
    () =>
      validDates
        ? calculateFarmerSupply(purchases, {
            dateFrom,
            dateTo,
            classification,
            silkwormCode,
            farmerSearch,
          })
        : [],
    [
      purchases,
      dateFrom,
      dateTo,
      classification,
      silkwormCode,
      farmerSearch,
      validDates,
    ],
  );

  const totalGrams = farmers.reduce(
    (sum, farmer) => sum + Math.round(farmer.totalKg * 1000),
    0,
  );

  function clearFilters() {
    setDateFrom("");
    setDateTo("");
    setFarmerSearch("");
    setClassification("All");
    setSilkwormCode("All");
  }

  if (loading) {
    return (
      <Surface style={styles.stateCard}>
        <ActivityIndicator color={colors.primary} size="large" />

        <BodyText size={13} tone={colors.muted} style={styles.stateText}>
          Loading farmer purchases...
        </BodyText>
      </Surface>
    );
  }

  if (error) {
    return (
      <Surface style={styles.stateCard}>
        <BodyText size={13} tone={colors.danger}>
          {error}
        </BodyText>
      </Surface>
    );
  }

  return (
    <View>
      {/* Farmer supply summary */}
      <View style={styles.section}>
        <SectionHeading
          title="Farmer supply summary"
          caption="Cocoons received through registered farmer purchases only"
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
              Cocoon supply
            </BodyText>

            <BodyText
              size={20}
              weight="bold"
              tone={colors.primary}
              style={styles.statValue}
            >
              {kg(totalGrams / 1000)}
            </BodyText>

            <BodyText size={11} tone={colors.secondary}>
              For selected filters
            </BodyText>
          </Surface>

          <Surface style={styles.statCard}>
            <View style={styles.statIcon}>
              <Ionicons
                name="people-outline"
                size={19}
                color={colors.secondary}
              />
            </View>

            <BodyText size={12} tone={colors.muted}>
              Supplying farmers
            </BodyText>

            <BodyText
              size={20}
              weight="bold"
              tone={colors.primary}
              style={styles.statValue}
            >
              {farmers.length}
            </BodyText>

            <BodyText size={11} tone={colors.secondary}>
              For selected filters
            </BodyText>
          </Surface>
        </View>
      </View>

      {/* Farmer filters */}
      <View style={styles.section}>
        <SectionHeading
          title="Farmer filters"
          caption="Filter purchases before comparing farmers"
        />

        <Surface style={styles.filterCard}>
          <View style={styles.filterHeader}>
            <BodyText size={12} weight="semibold" tone={colors.primary}>
              Purchase records
            </BodyText>

            <Pressable accessibilityRole="button" onPress={clearFilters}>
              <BodyText size={12} weight="semibold" tone={colors.secondary}>
                Clear filters
              </BodyText>
            </Pressable>
          </View>

          <BodyText size={12} weight="semibold" tone={colors.primary}>
            Farmer name or ID
          </BodyText>

          <TextInput
            value={farmerSearch}
            onChangeText={setFarmerSearch}
            placeholder="Search farmer"
            placeholderTextColor="#9BA79D"
            style={styles.input}
          />

          <BodyText size={12} weight="semibold" tone={colors.primary}>
            Purchase date range
          </BodyText>

          <View style={styles.dateRow}>
            <TextInput
              value={dateFrom}
              onChangeText={setDateFrom}
              placeholder="From YYYY-MM-DD"
              placeholderTextColor="#9BA79D"
              maxLength={10}
              style={[styles.input, styles.dateInput]}
            />

            <TextInput
              value={dateTo}
              onChangeText={setDateTo}
              placeholder="To YYYY-MM-DD"
              placeholderTextColor="#9BA79D"
              maxLength={10}
              style={[styles.input, styles.dateInput]}
            />
          </View>

          {!validDates && (
            <BodyText
              size={11}
              tone={colors.danger}
              style={styles.validationText}
            >
              Use valid YYYY-MM-DD dates, with From no later than To.
            </BodyText>
          )}

          <BodyText size={12} weight="semibold" tone={colors.primary}>
            Cocoon classification
          </BodyText>

          <View style={styles.chipRow}>
            {(["All", ...FARMER_CLASSES] as const).map((item) => {
              const active = item === classification;

              return (
                <Pressable
                  key={item}
                  onPress={() => setClassification(item)}
                  accessibilityRole="button"
                  accessibilityState={{
                    selected: active,
                  }}
                  style={[styles.chip, active && styles.activeChip]}
                >
                  <BodyText
                    size={12}
                    weight="semibold"
                    tone={active ? colors.surface : colors.secondary}
                  >
                    {item === "All" ? "All" : `Class ${item}`}
                  </BodyText>
                </Pressable>
              );
            })}
          </View>

          <BodyText
            size={12}
            weight="semibold"
            tone={colors.primary}
            style={styles.codeHeading}
          >
            Silkworm Code
          </BodyText>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            nestedScrollEnabled
            contentContainerStyle={styles.codeRow}
          >
            {(["All", ...FARMER_SILKWORM_CODES] as const).map((item) => {
              const active = item === silkwormCode;

              return (
                <Pressable
                  key={item}
                  onPress={() => setSilkwormCode(item)}
                  accessibilityRole="button"
                  accessibilityState={{
                    selected: active,
                  }}
                  style={[styles.chip, active && styles.activeChip]}
                >
                  <BodyText
                    size={12}
                    weight="semibold"
                    tone={active ? colors.surface : colors.secondary}
                  >
                    {item}
                  </BodyText>
                </Pressable>
              );
            })}
          </ScrollView>
        </Surface>
      </View>

      {invalidCount > 0 && (
        <BodyText size={11} tone={colors.danger} style={styles.warning}>
          {invalidCount} invalid purchase record(s) excluded. Totals may be
          incomplete.
        </BodyText>
      )}

      {/* Farmer graph */}
      <View style={styles.section}>
        <SectionHeading
          title="Farmer supply ranking"
          caption="Quantity by farmer and Cocoon classification"
        />

        <FarmerChart
          farmers={farmers}
          dateFrom={dateFrom}
          dateTo={dateTo}
          classification={classification}
          silkwormCode={silkwormCode}
        />
      </View>

      {/* Data counting explanation */}
      <View style={styles.footerNote}>
        <Ionicons
          name="information-circle-outline"
          size={17}
          color={colors.secondary}
        />

        <BodyText size={11} tone={colors.secondary} style={styles.footerText}>
          Farmer supply is calculated only from original Farmer Purchase lines.
          Opening Stock, general Stock-In, and Production are excluded.
        </BodyText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    marginTop: 28,
  },
  statsRow: {
    flexDirection: "row",
    gap: 10,
  },
  statCard: {
    flex: 1,
    padding: 15,
  },
  statIcon: {
    width: 35,
    height: 35,
    backgroundColor: colors.primarySoft,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 11,
  },
  statValue: {
    marginVertical: 7,
  },
  filterCard: {
    padding: 16,
  },
  filterHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 15,
  },
  input: {
    minHeight: 47,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: radius.small,
    paddingHorizontal: 11,
    fontSize: 12,
    color: colors.text,
    marginTop: 9,
    marginBottom: 17,
  },
  dateRow: {
    flexDirection: "row",
    gap: 8,
  },
  dateInput: {
    flex: 1,
    minWidth: 0,
  },
  validationText: {
    marginTop: -8,
    marginBottom: 14,
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 10,
  },
  chip: {
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  activeChip: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  codeHeading: {
    marginTop: 19,
  },
  codeRow: {
    gap: 8,
    paddingTop: 10,
    paddingBottom: 3,
  },
  warning: {
    marginTop: 16,
    lineHeight: 18,
  },
  chartCard: {
    padding: 16,
  },
  chartHeading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  legendRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 16,
    marginTop: 12,
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 3,
  },
  scaleLabel: {
    marginTop: 12,
  },
  chartScrollContent: {
    paddingTop: 10,
    paddingBottom: 4,
    gap: 5,
  },
  farmerColumn: {
    width: 70,
    alignItems: "center",
    paddingHorizontal: 4,
    paddingVertical: 7,
    borderRadius: 9,
  },
  selectedColumn: {
    backgroundColor: colors.primarySoft,
  },
  barArea: {
    height: CHART_HEIGHT,
    width: "100%",
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "center",
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    marginBottom: 8,
  },
  stackedBar: {
    width: 22,
    flexDirection: "column-reverse",
    overflow: "hidden",
    borderTopLeftRadius: 5,
    borderTopRightRadius: 5,
  },
  farmerAxisLabel: {
    textAlign: "center",
  },
  selectedDetails: {
    marginTop: 15,
    padding: 12,
    borderRadius: radius.small,
    backgroundColor: colors.primarySoft,
    gap: 5,
  },
  detailLink: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 12,
  },
  chartHint: {
    marginTop: 11,
  },
  emptyChart: {
    paddingVertical: 38,
    alignItems: "center",
  },
  stateCard: {
    marginTop: 25,
    padding: 28,
    alignItems: "center",
  },
  stateText: {
    marginTop: 12,
    textAlign: "center",
  },
  footerNote: {
    marginTop: 27,
    marginBottom: 12,
    padding: 13,
    borderRadius: radius.small,
    backgroundColor: colors.primarySoft,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 9,
  },
  footerText: {
    flex: 1,
    lineHeight: 18,
  },
});

import React, { useEffect, useMemo, useState } from "react";

import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";

import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";

import { BodyText, Page, SectionHeading, Surface } from "@/components/ui/kit";

import {
  buildAnalyticsSummary,
  subscribeToAnalyticsData,
  type AnalyticsData,
  type AnalyticsPeriod,
  type AnalyticsProduct,
  type MonthlyProduction,
} from "@/features/analytics/analyticsService";

import FarmerAnalyticsReportSection from "@/features/farmer-analytics/components/FarmerAnalyticsReportSection";

import { colors, radius } from "@/theme/tokens";

type ReportsSection = "operations" | "farmers";

// Original chart settings.
const COCOON_BAR = "#21372A";
const SILK_BAR = "#8CA893";

const PERIODS: AnalyticsPeriod[] = [6, 12];
const PRODUCTS: AnalyticsProduct[] = ["All", "Cocoon", "Raw Silk"];

const CHART_HEIGHT = 148;

function kg(value: number): string {
  return `${value.toFixed(3)} kg`;
}

// Existing reusable report summary card.
function StatCard({
  title,
  value,
  description,
  icon,
}: {
  title: string;
  value: string;
  description: string;
  icon: React.ComponentProps<typeof Ionicons>["name"];
}) {
  return (
    <Surface style={styles.statCard}>
      <View style={styles.statIcon}>
        <Ionicons name={icon} size={19} color={colors.secondary} />
      </View>

      <BodyText size={12} tone={colors.muted}>
        {title}
      </BodyText>

      <BodyText
        size={20}
        weight="bold"
        tone={colors.primary}
        style={styles.statValue}
      >
        {value}
      </BodyText>

      <BodyText size={11} tone={colors.secondary}>
        {description}
      </BodyText>
    </Surface>
  );
}

// Existing Monthly Production bar chart.
// This component retains its original behavior.
function MonthlyProductionChart({
  months,
  product,
}: {
  months: MonthlyProduction[];
  product: AnalyticsProduct;
}) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const showCocoon = product !== "Raw Silk";
  const showSilk = product !== "Cocoon";

  const selected =
    months.find((month) => month.monthKey === selectedKey) ??
    months[months.length - 1];

  const maximum = Math.max(
    0,
    ...months.map((month) =>
      Math.max(showCocoon ? month.cocoonKg : 0, showSilk ? month.rawSilkKg : 0),
    ),
  );

  function barHeight(value: number): number {
    if (maximum <= 0 || value <= 0) {
      return 0;
    }

    return Math.max(4, Math.round((value / maximum) * CHART_HEIGHT));
  }

  return (
    <Surface style={styles.chartCard}>
      <View style={styles.chartHeading}>
        <BodyText size={13} weight="semibold" tone={colors.primary}>
          Monthly production (kg)
        </BodyText>

        <Ionicons name="bar-chart-outline" size={19} color={colors.secondary} />
      </View>

      {/* Original chart legend */}
      <View style={styles.legendRow}>
        {showCocoon && (
          <View style={styles.legendItem}>
            <View
              style={[
                styles.legendDot,
                {
                  backgroundColor: COCOON_BAR,
                },
              ]}
            />

            <BodyText size={11} tone={colors.muted}>
              Cocoon
            </BodyText>
          </View>
        )}

        {showSilk && (
          <View style={styles.legendItem}>
            <View
              style={[
                styles.legendDot,
                {
                  backgroundColor: SILK_BAR,
                },
              ]}
            />

            <BodyText size={11} tone={colors.muted}>
              Raw Silk
            </BodyText>
          </View>
        )}
      </View>

      <BodyText size={10} tone={colors.muted} style={styles.scaleLabel}>
        {maximum > 0
          ? `Highest plotted value: ${kg(maximum)}`
          : "No production in this period"}
      </BodyText>

      {/* Original chart */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chartScrollContent}
        nestedScrollEnabled
      >
        {months.map((month) => {
          const isSelected = month.monthKey === selected?.monthKey;

          return (
            <Pressable
              key={month.monthKey}
              onPress={() => setSelectedKey(month.monthKey)}
              accessibilityRole="button"
              accessibilityLabel={`View production for ${month.label}`}
              accessibilityState={{
                selected: isSelected,
              }}
              style={[styles.monthColumn, isSelected && styles.selectedMonth]}
            >
              <View style={styles.barArea}>
                {showCocoon && (
                  <View
                    style={[
                      styles.bar,
                      {
                        height: barHeight(month.cocoonKg),
                        backgroundColor: COCOON_BAR,
                      },
                    ]}
                  />
                )}

                {showSilk && (
                  <View
                    style={[
                      styles.bar,
                      {
                        height: barHeight(month.rawSilkKg),
                        backgroundColor: SILK_BAR,
                      },
                    ]}
                  />
                )}
              </View>

              <BodyText
                size={10}
                tone={isSelected ? colors.primary : colors.muted}
              >
                {month.label}
              </BodyText>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Original selected month details */}
      {selected && (
        <View style={styles.selectedMonthDetails}>
          <BodyText size={12} weight="semibold" tone={colors.primary}>
            {selected.label}
          </BodyText>

          {showCocoon && (
            <BodyText size={12} tone={colors.secondary}>
              Cocoon: {kg(selected.cocoonKg)}
            </BodyText>
          )}

          {showSilk && (
            <BodyText size={12} tone={colors.secondary}>
              Raw Silk: {kg(selected.rawSilkKg)}
            </BodyText>
          )}
        </View>
      )}

      <BodyText size={11} tone={colors.muted} style={styles.chartHint}>
        Tap a month to see its exact production quantity.
      </BodyText>
    </Surface>
  );
}

// Merged Reports & Analytics screen.
export default function ReportsScreen() {
  // Original Operations analytics data.
  const [data, setData] = useState<AnalyticsData | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [period, setPeriod] = useState<AnalyticsPeriod>(6);

  const [product, setProduct] = useState<AnalyticsProduct>("All");

  // NEW: Select the analytics section.
  const [section, setSection] = useState<ReportsSection>("operations");

  // Original Firestore subscription.
  useEffect(() => {
    const unsubscribe = subscribeToAnalyticsData(
      (nextData) => {
        setData(nextData);
        setError("");
        setLoading(false);
      },
      (firebaseError) => {
        console.error("Reports error:", firebaseError);

        setData(null);

        setError(
          firebaseError.code === "permission-denied"
            ? "You do not have permission to view these reports."
            : "Unable to load reports. Check your connection and try again.",
        );

        setLoading(false);
      },
    );

    return () => unsubscribe();
  }, []);

  // Original Operations summary calculation.
  const summary = useMemo(
    () => (data ? buildAnalyticsSummary(data, period, product) : null),
    [data, period, product],
  );

  function goBack() {
    router.replace("/(tabs)/more");
  }

  return (
    <Page>
      {/* Existing back navigation */}
      <Pressable
        onPress={goBack}
        style={styles.backRow}
        accessibilityRole="button"
      >
        <Ionicons name="arrow-back" size={20} color={colors.primary} />

        <BodyText size={13} weight="semibold" tone={colors.primary}>
          More
        </BodyText>
      </Pressable>

      {/* Existing header */}
      <View style={styles.headerRow}>
        <View style={styles.headerText}>
          <BodyText size={13} weight="semibold" tone={colors.secondary}>
            CocoonTrack
          </BodyText>

          <BodyText
            size={27}
            weight="bold"
            tone={colors.primary}
            style={styles.pageTitle}
          >
            Reports & Analytics
          </BodyText>

          <BodyText size={13} tone={colors.muted} style={styles.subtitle}>
            Production, inventory, and farmer supply insights.
          </BodyText>
        </View>

        <View style={styles.headerIcon}>
          <Ionicons name="analytics-outline" size={23} color={colors.primary} />
        </View>
      </View>

      {/* NEW: Operations / Farmers switch */}
      <View style={styles.sectionTabs}>
        {(["operations", "farmers"] as const).map((option) => (
          <Pressable
            key={option}
            onPress={() => setSection(option)}
            accessibilityRole="button"
            accessibilityState={{
              selected: section === option,
            }}
            style={[styles.sectionTab, section === option && styles.activeChip]}
          >
            <BodyText
              size={13}
              weight="semibold"
              tone={section === option ? colors.surface : colors.secondary}
            >
              {option === "operations" ? "Operations" : "Farmers"}
            </BodyText>
          </Pressable>
        ))}
      </View>

      {/* ===================================
          EXISTING OPERATIONS ANALYTICS
          =================================== */}
      {section === "operations" && (
        <>
          {/* Original reporting filters */}
          <View style={styles.filtersSection}>
            <BodyText size={12} weight="semibold" tone={colors.primary}>
              Reporting period
            </BodyText>

            <View style={styles.chipRow}>
              {PERIODS.map((option) => (
                <Pressable
                  key={option}
                  onPress={() => setPeriod(option)}
                  accessibilityRole="button"
                  accessibilityState={{
                    selected: period === option,
                  }}
                  style={[styles.chip, period === option && styles.activeChip]}
                >
                  <BodyText
                    size={12}
                    weight="semibold"
                    tone={period === option ? colors.surface : colors.secondary}
                  >
                    Last {option} months
                  </BodyText>
                </Pressable>
              ))}
            </View>

            <BodyText
              size={12}
              weight="semibold"
              tone={colors.primary}
              style={styles.productLabel}
            >
              Product
            </BodyText>

            <View style={styles.chipRow}>
              {PRODUCTS.map((option) => (
                <Pressable
                  key={option}
                  onPress={() => setProduct(option)}
                  accessibilityRole="button"
                  accessibilityState={{
                    selected: product === option,
                  }}
                  style={[styles.chip, product === option && styles.activeChip]}
                >
                  <BodyText
                    size={12}
                    weight="semibold"
                    tone={
                      product === option ? colors.surface : colors.secondary
                    }
                  >
                    {option}
                  </BodyText>
                </Pressable>
              ))}
            </View>
          </View>

          {/* Original loading state */}
          {loading && (
            <Surface style={styles.stateCard}>
              <ActivityIndicator size="large" color={colors.primary} />

              <BodyText size={13} tone={colors.muted} style={styles.stateText}>
                Loading reports...
              </BodyText>
            </Surface>
          )}

          {/* Original error state */}
          {!loading && error !== "" && (
            <Surface style={styles.stateCard}>
              <Ionicons
                name="alert-circle-outline"
                size={29}
                color={colors.danger}
              />

              <BodyText size={13} tone={colors.danger} style={styles.stateText}>
                {error}
              </BodyText>
            </Surface>
          )}

          {/* Original Operations content */}
          {!loading && !error && summary && (
            <>
              {/* Production summary */}
              <View style={styles.section}>
                <SectionHeading
                  title="Production summary"
                  caption={`Recorded production in the last ${period} calendar months`}
                />

                <View style={styles.statsRow}>
                  {product !== "Raw Silk" && (
                    <StatCard
                      title="Cocoon produced"
                      value={kg(summary.production.cocoonKg)}
                      description="For selected period"
                      icon="leaf-outline"
                    />
                  )}

                  {product !== "Cocoon" && (
                    <StatCard
                      title="Raw silk produced"
                      value={kg(summary.production.rawSilkKg)}
                      description="For selected period"
                      icon="layers-outline"
                    />
                  )}
                </View>

                <BodyText
                  size={11}
                  tone={colors.muted}
                  style={styles.smallCaption}
                >
                  {summary.production.recordCount} production{" "}
                  {summary.production.recordCount === 1 ? "record" : "records"}{" "}
                  in this period
                </BodyText>
              </View>

              {/* Original monthly graph */}
              <View style={styles.section}>
                <SectionHeading
                  title="Monthly production trend"
                  caption="Cocoon and raw silk production by month"
                />

                <MonthlyProductionChart
                  months={summary.monthlyProduction}
                  product={product}
                />
              </View>

              {/* Original current inventory */}
              <View style={styles.section}>
                <SectionHeading
                  title="Current inventory"
                  caption="Live available stock (not a monthly total)"
                />

                <View style={styles.statsRow}>
                  {product !== "Raw Silk" && (
                    <StatCard
                      title="Cocoon stock"
                      value={kg(summary.inventory.cocoonKg)}
                      description="Currently available"
                      icon="cube-outline"
                    />
                  )}

                  {product !== "Cocoon" && (
                    <StatCard
                      title="Raw silk stock"
                      value={kg(summary.inventory.rawSilkKg)}
                      description="Currently available"
                      icon="albums-outline"
                    />
                  )}
                </View>

                <BodyText
                  size={11}
                  tone={colors.muted}
                  style={styles.smallCaption}
                >
                  {summary.inventory.batchCount} inventory{" "}
                  {summary.inventory.batchCount === 1 ? "batch" : "batches"} in
                  this selection
                </BodyText>
              </View>

              {/* Original movement summary */}
              <View style={styles.section}>
                <SectionHeading
                  title="Stock movement summary"
                  caption={`Transactions within the last ${period} calendar months`}
                />

                <View style={styles.statsRow}>
                  <StatCard
                    title="Stock-In"
                    value={kg(summary.stockMovements.stockInKg)}
                    description="Received / added"
                    icon="arrow-down-circle-outline"
                  />

                  <StatCard
                    title="Stock-Out"
                    value={kg(summary.stockMovements.stockOutKg)}
                    description="Released / removed"
                    icon="arrow-up-circle-outline"
                  />
                </View>

                <BodyText
                  size={11}
                  tone={colors.muted}
                  style={styles.smallCaption}
                >
                  {summary.stockMovements.transactionCount} stock{" "}
                  {summary.stockMovements.transactionCount === 1
                    ? "transaction"
                    : "transactions"}{" "}
                  in this period
                </BodyText>
              </View>
            </>
          )}
        </>
      )}

      {/* ===================================
          NEW FARMER ANALYTICS
          =================================== */}
      {section === "farmers" && <FarmerAnalyticsReportSection />}
    </Page>
  );
}

// Original styling plus new tab styles.
const styles = StyleSheet.create({
  backRow: {
    flexDirection: "row",
    gap: 9,
    alignItems: "center",
    alignSelf: "flex-start",
    marginBottom: 25,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  headerText: {
    flex: 1,
  },
  pageTitle: {
    marginTop: 5,
    letterSpacing: -0.6,
  },
  subtitle: {
    marginTop: 7,
    lineHeight: 19,
  },
  headerIcon: {
    width: 46,
    height: 46,
    borderRadius: 15,
    marginLeft: 10,
    backgroundColor: colors.primarySoft,
    justifyContent: "center",
    alignItems: "center",
  },

  // NEW: Reports section tabs.
  sectionTabs: {
    flexDirection: "row",
    gap: 9,
    marginTop: 25,
  },
  sectionTab: {
    flex: 1,
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },

  // Existing styles.
  filtersSection: {
    marginTop: 27,
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 10,
  },
  productLabel: {
    marginTop: 19,
  },
  chip: {
    paddingHorizontal: 15,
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
  smallCaption: {
    marginTop: 10,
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
  monthColumn: {
    width: 58,
    alignItems: "center",
    paddingHorizontal: 4,
    paddingVertical: 7,
    borderRadius: 9,
  },
  selectedMonth: {
    backgroundColor: colors.primarySoft,
  },
  barArea: {
    height: CHART_HEIGHT,
    width: "100%",
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "center",
    gap: 4,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    marginBottom: 8,
  },
  bar: {
    width: 16,
    borderTopLeftRadius: 5,
    borderTopRightRadius: 5,
  },
  selectedMonthDetails: {
    marginTop: 15,
    padding: 12,
    borderRadius: radius.small,
    backgroundColor: colors.primarySoft,
    gap: 5,
  },
  chartHint: {
    marginTop: 11,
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

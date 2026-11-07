import React, { useEffect, useMemo, useState } from "react";

import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";

import { BodyText, Page, SectionHeading, Surface } from "@/components/ui/kit";

import {
  buildAnalyticsSummary,
  subscribeToAnalyticsData,
  type AnalyticsData,
  type MonthlyProduction,
} from "@/features/analytics/analyticsService";

import { colors, radius } from "@/theme/tokens";

// ==========================================
// CHART CONFIGURATION
// ==========================================

const COCOON_COLOR = "#52745C";
const SILK_COLOR = "#A5BDAA";

const CHART_HEIGHT = 124;

// ==========================================
// HELPERS
// ==========================================

function formatKg(quantity: number, decimals = 1): string {
  return `${quantity.toFixed(decimals)} kg`;
}

// ==========================================
// INVENTORY SUMMARY CARD
// ==========================================

function InventoryCard({
  title,
  quantity,
  icon,
}: {
  title: string;
  quantity: number;
  icon: React.ComponentProps<typeof Ionicons>["name"];
}) {
  return (
    <Surface style={styles.inventoryCard}>
      <View style={styles.inventoryIcon}>
        <Ionicons name={icon} size={20} color={colors.secondary} />
      </View>

      <BodyText size={12} tone={colors.muted} style={styles.inventoryLabel}>
        {title}
      </BodyText>

      <BodyText
        size={23}
        weight="bold"
        tone={colors.primary}
        style={styles.inventoryValue}
      >
        {quantity.toFixed(1)}
        <BodyText size={12} tone={colors.muted}>
          {" "}
          kg
        </BodyText>
      </BodyText>

      <BodyText size={11} tone={colors.secondary}>
        Available quantity
      </BodyText>
    </Surface>
  );
}

// ==========================================
// MONTHLY PRODUCTION PREVIEW GRAPH
// ==========================================

function DashboardProductionChart({ months }: { months: MonthlyProduction[] }) {
  const maxQuantity = Math.max(
    0,
    ...months.map((month) => Math.max(month.cocoonKg, month.rawSilkKg)),
  );

  // Calculate proportional bar heights.
  function calculateHeight(quantity: number): number {
    if (maxQuantity <= 0 || quantity <= 0) {
      return 0;
    }

    return Math.max(3, (quantity / maxQuantity) * CHART_HEIGHT);
  }

  const hasProduction = months.some((month) => month.totalKg > 0);

  return (
    <Surface style={styles.chartCard}>
      {/* Chart title */}
      <View style={styles.chartHeader}>
        <BodyText size={13} weight="semibold" tone={colors.primary}>
          Last 6 months
        </BodyText>

        <Ionicons name="bar-chart-outline" size={20} color={colors.secondary} />
      </View>

      {/* Chart legend */}
      <View style={styles.legend}>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: COCOON_COLOR }]} />

          <BodyText size={11} tone={colors.muted}>
            Cocoon
          </BodyText>
        </View>

        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: SILK_COLOR }]} />

          <BodyText size={11} tone={colors.muted}>
            Raw Silk
          </BodyText>
        </View>
      </View>

      {/* Bar graph */}
      {hasProduction ? (
        <View style={styles.chart}>
          {months.map((month) => {
            const cocoonHeight = calculateHeight(month.cocoonKg);

            const silkHeight = calculateHeight(month.rawSilkKg);

            const monthName = month.label.split(" ")[0];

            return (
              <View key={month.monthKey} style={styles.monthColumn}>
                <View style={styles.barArea}>
                  {/* Cocoon bar */}
                  <View
                    style={[
                      styles.bar,
                      {
                        backgroundColor: COCOON_COLOR,
                        height: cocoonHeight,
                      },
                    ]}
                  />

                  {/* Raw Silk bar */}
                  <View
                    style={[
                      styles.bar,
                      {
                        backgroundColor: SILK_COLOR,
                        height: silkHeight,
                      },
                    ]}
                  />
                </View>

                <BodyText
                  size={10}
                  tone={colors.muted}
                  style={styles.monthLabel}
                >
                  {monthName}
                </BodyText>
              </View>
            );
          })}
        </View>
      ) : (
        <View style={styles.emptyChart}>
          <Ionicons
            name="stats-chart-outline"
            size={29}
            color={colors.secondary}
          />

          <BodyText size={12} tone={colors.muted} style={styles.emptyChartText}>
            No production recorded in the last 6 months.
          </BodyText>
        </View>
      )}

      <Pressable
        style={styles.chartFooter}
        onPress={() => router.push("/reports")}
        accessibilityRole="button"
      >
        <BodyText size={12} weight="semibold" tone={colors.secondary}>
          View detailed analytics
        </BodyText>

        <Ionicons name="arrow-forward" size={17} color={colors.secondary} />
      </Pressable>
    </Surface>
  );
}

// ==========================================
// QUICK ACCESS COMPONENT
// ==========================================

function QuickAccessCard({
  title,
  subtitle,
  icon,
  onPress,
}: {
  title: string;
  subtitle: string;
  icon: React.ComponentProps<typeof Ionicons>["name"];
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.quickCard, pressed && styles.pressedCard]}
    >
      <View style={styles.quickIcon}>
        <Ionicons name={icon} size={22} color={colors.secondary} />
      </View>

      <View style={styles.quickText}>
        <BodyText size={13} weight="semibold" tone={colors.primary}>
          {title}
        </BodyText>

        <BodyText size={11} tone={colors.muted} style={styles.quickSubtitle}>
          {subtitle}
        </BodyText>
      </View>

      <Ionicons name="chevron-forward" size={20} color={colors.secondary} />
    </Pressable>
  );
}

// ==========================================
// DASHBOARD SCREEN
// ==========================================

export default function DashboardScreen() {
  const [data, setData] = useState<AnalyticsData | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // ----------------------------------------
  // CONNECT DASHBOARD TO FIRESTORE
  // ----------------------------------------

  useEffect(() => {
    const unsubscribe = subscribeToAnalyticsData(
      (nextData) => {
        setData(nextData);
        setError("");
        setLoading(false);
      },

      (firebaseError) => {
        console.error("Dashboard Firebase error:", firebaseError);

        setData(null);
        setLoading(false);

        setError(
          firebaseError.code === "permission-denied"
            ? "You do not have permission to view dashboard data."
            : "Unable to load dashboard information. Check your internet connection.",
        );
      },
    );

    // Stop listening when component unmounts.
    return () => unsubscribe();
  }, []);

  // ----------------------------------------
  // CALCULATE DASHBOARD DATA
  // ----------------------------------------

  const summary = useMemo(() => {
    if (!data) {
      return null;
    }

    // Reuse our existing analytics calculations.
    // Last 6 calendar months, both products.
    return buildAnalyticsSummary(data, 6, "All");
  }, [data]);

  // Current month is the final monthly bucket.
  const currentMonth =
    summary?.monthlyProduction[summary.monthlyProduction.length - 1];

  // Most recent recorded stock movements.
  const recentMovements = data?.movements.slice(0, 3) ?? [];

  return (
    <Page>
      {/* =====================================
          DASHBOARD HEADER
      ===================================== */}

      <View style={styles.header}>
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
            Dashboard
          </BodyText>

          <BodyText size={13} tone={colors.muted} style={styles.subtitle}>
            A clearer view of production and inventory.
          </BodyText>
        </View>

        <View style={styles.headerIcon}>
          <Ionicons name="leaf-outline" size={24} color={colors.primary} />
        </View>
      </View>

      {/* =====================================
          LOADING STATE
      ===================================== */}

      {loading && (
        <Surface style={styles.stateCard}>
          <ActivityIndicator size="large" color={colors.primary} />

          <BodyText size={13} tone={colors.muted} style={styles.stateText}>
            Loading dashboard...
          </BodyText>
        </Surface>
      )}

      {/* =====================================
          FIRESTORE ERROR STATE
      ===================================== */}

      {!loading && error !== "" && (
        <Surface style={styles.stateCard}>
          <Ionicons
            name="alert-circle-outline"
            size={32}
            color={colors.danger}
          />

          <BodyText size={13} tone={colors.danger} style={styles.stateText}>
            {error}
          </BodyText>
        </Surface>
      )}

      {/* =====================================
          MAIN DASHBOARD CONTENT
      ===================================== */}

      {!loading && !error && summary && (
        <>
          {/* Production overview hero */}
          <View style={styles.hero}>
            <View style={styles.heroTop}>
              <View style={styles.heroIcon}>
                <Ionicons
                  name="trending-up-outline"
                  size={25}
                  color={colors.surface}
                />
              </View>

              <View style={styles.heroPeriod}>
                <BodyText size={11} weight="semibold" tone="#DCE9DC">
                  THIS MONTH
                </BodyText>
              </View>
            </View>

            <BodyText
              size={21}
              weight="bold"
              tone={colors.surface}
              style={styles.heroTitle}
            >
              Production at a glance
            </BodyText>

            <BodyText size={12} tone="#DCE9DC" style={styles.heroDescription}>
              Recorded production for {currentMonth?.label ?? "this month"}
            </BodyText>

            <View style={styles.heroDivider} />

            <View style={styles.heroStats}>
              <View style={styles.heroStatItem}>
                <BodyText size={11} tone="#DCE9DC">
                  Cocoon produced
                </BodyText>

                <BodyText
                  size={22}
                  weight="bold"
                  tone={colors.surface}
                  style={styles.heroStatValue}
                >
                  {formatKg(currentMonth?.cocoonKg ?? 0, 3)}
                </BodyText>
              </View>

              <View style={styles.heroStatItem}>
                <BodyText size={11} tone="#DCE9DC">
                  Raw silk produced
                </BodyText>

                <BodyText
                  size={22}
                  weight="bold"
                  tone={colors.surface}
                  style={styles.heroStatValue}
                >
                  {formatKg(currentMonth?.rawSilkKg ?? 0, 3)}
                </BodyText>
              </View>
            </View>
          </View>

          {/* =================================
              CURRENT INVENTORY
          ================================= */}

          <View style={styles.section}>
            <SectionHeading
              title="Inventory summary"
              caption="Current available quantities"
            />

            <View style={styles.inventoryRow}>
              <InventoryCard
                title="Cocoon stock"
                quantity={summary.inventory.cocoonKg}
                icon="leaf-outline"
              />

              <InventoryCard
                title="Raw silk stock"
                quantity={summary.inventory.rawSilkKg}
                icon="layers-outline"
              />
            </View>
          </View>

          {/* =================================
              LIVE PRODUCTION GRAPH
          ================================= */}

          <View style={styles.section}>
            <SectionHeading
              title="Production trend"
              caption="Monthly production from recorded data"
            />

            <DashboardProductionChart months={summary.monthlyProduction} />
          </View>

          {/* =================================
              STOCK ACTIVITY SUMMARY
          ================================= */}

          <View style={styles.section}>
            <SectionHeading
              title="Stock activity"
              caption="Stock movements in the last 6 months"
            />

            <View style={styles.activityRow}>
              <Surface style={styles.activityCard}>
                <View style={styles.activityIcon}>
                  <Ionicons
                    name="arrow-down-circle-outline"
                    size={20}
                    color={colors.secondary}
                  />
                </View>

                <BodyText size={12} tone={colors.muted}>
                  Stock-In
                </BodyText>

                <BodyText
                  size={20}
                  weight="bold"
                  tone={colors.primary}
                  style={styles.activityValue}
                >
                  {formatKg(summary.stockMovements.stockInKg, 3)}
                </BodyText>
              </Surface>

              <Surface style={styles.activityCard}>
                <View style={styles.activityIcon}>
                  <Ionicons
                    name="arrow-up-circle-outline"
                    size={20}
                    color={colors.secondary}
                  />
                </View>

                <BodyText size={12} tone={colors.muted}>
                  Stock-Out
                </BodyText>

                <BodyText
                  size={20}
                  weight="bold"
                  tone={colors.primary}
                  style={styles.activityValue}
                >
                  {formatKg(summary.stockMovements.stockOutKg, 3)}
                </BodyText>
              </Surface>
            </View>
          </View>

          {/* =================================
              RECENT STOCK MOVEMENTS
          ================================= */}

          <View style={styles.section}>
            <SectionHeading
              title="Recent activity"
              caption="Latest recorded stock movements"
            />

            {recentMovements.length === 0 ? (
              <Surface style={styles.emptyActivity}>
                <BodyText size={12} tone={colors.muted}>
                  No recent stock movements.
                </BodyText>
              </Surface>
            ) : (
              <Surface style={styles.recentCard}>
                {recentMovements.map((movement, index) => {
                  const isIn = movement.direction === "IN";

                  return (
                    <View
                      key={movement.id}
                      style={[
                        styles.recentItem,
                        index < recentMovements.length - 1 &&
                          styles.recentDivider,
                      ]}
                    >
                      <View style={styles.recentIcon}>
                        <Ionicons
                          name={
                            isIn ? "arrow-down-outline" : "arrow-up-outline"
                          }
                          size={20}
                          color={colors.secondary}
                        />
                      </View>

                      <View style={styles.recentText}>
                        <BodyText
                          size={13}
                          weight="semibold"
                          tone={colors.primary}
                        >
                          {movement.batchId}
                        </BodyText>

                        <BodyText
                          size={11}
                          tone={colors.muted}
                          style={styles.recentSubtitle}
                        >
                          {isIn ? "Stock-In" : "Stock-Out"} · {movement.product}
                        </BodyText>
                      </View>

                      <BodyText size={13} weight="bold" tone={colors.primary}>
                        {isIn ? "+" : "-"}
                        {movement.quantityKg.toFixed(3)} kg
                      </BodyText>
                    </View>
                  );
                })}
              </Surface>
            )}
          </View>

          {/* =================================
              QUICK ACCESS
          ================================= */}

          <View style={styles.section}>
            <SectionHeading
              title="Quick access"
              caption="Navigate to system modules"
            />

            <View style={styles.quickList}>
              <QuickAccessCard
                title="Inventory management"
                subtitle="View stock levels and inventory batches"
                icon="cube-outline"
                onPress={() => router.push("/(tabs)/inventory")}
              />

              <QuickAccessCard
                title="Production records"
                subtitle="Review cocoon and raw silk production"
                icon="stats-chart-outline"
                onPress={() => router.push("/(tabs)/production")}
              />

              <QuickAccessCard
                title="Reports & Analytics"
                subtitle="Analyze monthly production and stock activity"
                icon="bar-chart-outline"
                onPress={() => router.push("/reports")}
              />
            </View>
          </View>

          {/* Small sample-data note */}
          {summary.hasSampleData && (
            <BodyText size={11} tone={colors.muted} style={styles.footer}>
              Dashboard includes sample records for prototype testing.
            </BodyText>
          )}
        </>
      )}
    </Page>
  );
}

// ==========================================
// STYLES
// ==========================================

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  headerText: {
    flex: 1,
  },

  pageTitle: {
    marginTop: 4,
    letterSpacing: -0.6,
  },

  subtitle: {
    marginTop: 6,
    lineHeight: 19,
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

  hero: {
    backgroundColor: colors.primary,
    borderRadius: radius.large,
    padding: 20,
    marginTop: 25,
  },

  heroTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  heroIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: "#405B46",
    justifyContent: "center",
    alignItems: "center",
  },

  heroPeriod: {
    borderWidth: 1,
    borderColor: "#607C67",
    borderRadius: 8,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },

  heroTitle: {
    marginTop: 19,
  },

  heroDescription: {
    marginTop: 8,
    lineHeight: 19,
  },

  heroDivider: {
    height: 1,
    backgroundColor: "#607C67",
    marginTop: 21,
    marginBottom: 18,
  },

  heroStats: {
    flexDirection: "row",
    gap: 12,
  },

  heroStatItem: {
    flex: 1,
    minWidth: 0,
  },

  heroStatValue: {
    marginTop: 7,
  },

  section: {
    marginTop: 28,
  },

  inventoryRow: {
    flexDirection: "row",
    gap: 10,
  },

  inventoryCard: {
    flex: 1,
    minWidth: 0,
    padding: 15,
  },

  inventoryIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },

  inventoryLabel: {
    marginTop: 13,
  },

  inventoryValue: {
    marginVertical: 8,
  },

  chartCard: {
    padding: 16,
  },

  chartHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },

  legend: {
    flexDirection: "row",
    gap: 16,
    marginTop: 15,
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

  chart: {
    flexDirection: "row",
    marginTop: 20,
    justifyContent: "space-between",
    alignItems: "flex-end",
  },

  monthColumn: {
    flex: 1,
    minWidth: 0,
    alignItems: "center",
  },

  barArea: {
    width: "100%",
    height: CHART_HEIGHT,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "flex-end",
    gap: 3,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },

  bar: {
    width: 15,
    borderTopLeftRadius: 5,
    borderTopRightRadius: 5,
  },

  monthLabel: {
    marginTop: 9,
    textAlign: "center",
  },

  emptyChart: {
    minHeight: 140,
    alignItems: "center",
    justifyContent: "center",
    padding: 15,
  },

  emptyChartText: {
    marginTop: 10,
    textAlign: "center",
  },

  chartFooter: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
    marginTop: 21,
    paddingTop: 15,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },

  activityRow: {
    flexDirection: "row",
    gap: 10,
  },

  activityCard: {
    flex: 1,
    minWidth: 0,
    padding: 15,
  },

  activityIcon: {
    width: 35,
    height: 35,
    borderRadius: 11,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },

  activityValue: {
    marginTop: 8,
  },

  emptyActivity: {
    padding: 20,
    alignItems: "center",
  },

  recentCard: {
    paddingHorizontal: 15,
    paddingVertical: 3,
  },

  recentItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 14,
    gap: 10,
  },

  recentDivider: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },

  recentIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },

  recentText: {
    flex: 1,
    minWidth: 0,
  },

  recentSubtitle: {
    marginTop: 4,
  },

  quickList: {
    gap: 10,
  },

  quickCard: {
    flexDirection: "row",
    alignItems: "center",
    padding: 15,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.medium,
    backgroundColor: colors.surface,
    gap: 11,
  },

  pressedCard: {
    opacity: 0.75,
  },

  quickIcon: {
    width: 43,
    height: 43,
    borderRadius: 12,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },

  quickText: {
    flex: 1,
  },

  quickSubtitle: {
    marginTop: 5,
    lineHeight: 17,
  },

  stateCard: {
    marginTop: 27,
    padding: 28,
    alignItems: "center",
  },

  stateText: {
    marginTop: 13,
    textAlign: "center",
  },

  footer: {
    textAlign: "center",
    marginTop: 26,
    marginBottom: 12,
  },
});

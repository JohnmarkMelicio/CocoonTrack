import React, { useEffect, useMemo, useState } from "react";

import {
  ActivityIndicator,
  AppState,
  Pressable,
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
} from "@/features/analytics/analyticsService";

import {
  buildOperationsPeriod,
  currentReportingPeriod,
  type ActivityBucket,
} from "@/features/analytics/operationsReportingService";

import { colors, radius } from "@/theme/tokens";

// ==========================================
// CHART CONFIGURATION
// ==========================================

const COCOON_COLOR = "#52745C";
const SILK_COLOR = "#A5BDAA";

const CHART_HEIGHT = 124;
const OFFSET_MS = 8 * 60 * 60 * 1000;

// ==========================================
// HELPERS
// ==========================================

function formatKg(quantity: number, decimals = 3): string {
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
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.7}
      >
        {quantity.toFixed(3)}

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
// CURRENT MONTH PRODUCTION PREVIEW GRAPH
// ==========================================

function DashboardProductionChart({ buckets }: { buckets: ActivityBucket[] }) {
  const maxQuantity = Math.max(
    0,
    ...buckets.map((bucket) =>
      Math.max(
        bucket.activity?.cocoonProducedKg ?? 0,
        bucket.activity?.rawSilkProducedKg ?? 0,
      ),
    ),
  );

  function calculateHeight(quantity: number): number {
    if (maxQuantity <= 0 || quantity <= 0) {
      return 0;
    }

    return Math.max(3, (quantity / maxQuantity) * CHART_HEIGHT);
  }

  const hasProduction = maxQuantity > 0;

  return (
    <Surface style={styles.chartCard}>
      {/* Chart title */}
      <View style={styles.chartHeader}>
        <View style={styles.chartTitleGroup}>
          <View style={styles.chartHeadingIcon}>
            <Ionicons
              name="trending-up-outline"
              size={19}
              color={colors.secondary}
            />
          </View>

          <BodyText size={13} weight="semibold" tone={colors.primary}>
            Monthly production
          </BodyText>
        </View>

        <View style={styles.chartPeriod}>
          <BodyText size={10} weight="semibold" tone={colors.secondary}>
            THIS MONTH
          </BodyText>
        </View>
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

      {/* Current-month production graph */}
      {hasProduction ? (
        <View style={styles.chartFrame}>
          <View style={styles.chartGrid} pointerEvents="none">
            <View style={styles.chartGridLine} />
            <View style={styles.chartGridLine} />
            <View style={styles.chartGridLine} />
            <View style={styles.chartGridLine} />
          </View>

          <View style={styles.chart}>
            {buckets.map((bucket) => {
              const cocoonHeight = calculateHeight(
                bucket.activity?.cocoonProducedKg ?? 0,
              );

              const silkHeight = calculateHeight(
                bucket.activity?.rawSilkProducedKg ?? 0,
              );

              return (
                <View key={bucket.key} style={styles.monthColumn}>
                  <View style={styles.barArea}>
                    <View
                      style={[
                        styles.bar,
                        {
                          backgroundColor: COCOON_COLOR,
                          height: cocoonHeight,
                        },
                      ]}
                    />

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
                    {bucket.label}
                    {bucket.status === "future" ? " · Future" : ""}
                  </BodyText>
                </View>
              );
            })}
          </View>
        </View>
      ) : (
        <View style={styles.emptyChart}>
          <Ionicons
            name="stats-chart-outline"
            size={29}
            color={colors.secondary}
          />

          <BodyText size={12} tone={colors.muted} style={styles.emptyChartText}>
            No production recorded this month.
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

      <View style={styles.quickArrow}>
        <Ionicons name="chevron-forward" size={18} color={colors.secondary} />
      </View>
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

  // Philippine calendar reporting cutoff.
  const [now, setNow] = useState(Date.now);

  // ========================================
  // AUTOMATIC MONTH ROLLOVER
  // ========================================

  useEffect(() => {
    const refresh = () => setNow(Date.now());

    const timer = setInterval(refresh, 30_000);

    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        refresh();
      }
    });

    return () => {
      clearInterval(timer);
      listener.remove();
    };
  }, []);

  // ========================================
  // EXISTING FIRESTORE SUBSCRIPTION
  // ========================================

  useEffect(() => {
    const unsubscribe = subscribeToAnalyticsData(
      (nextData) => {
        setData(nextData);
        setNow(Date.now());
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

    return () => unsubscribe();
  }, []);

  // ========================================
  // LIVE INVENTORY
  // ========================================

  // Retain the original inventory calculation.
  // Available stock includes all inventory batches,
  // regardless of their registration month.
  const summary = useMemo(
    () => (data ? buildAnalyticsSummary(data, 6, "All") : null),
    [data],
  );

  // ========================================
  // CURRENT MONTH REPORTING
  // ========================================

  // Use the same calculation service as
  // the Reports & Analytics Operations tab.
  const report = useMemo(
    () =>
      data
        ? buildOperationsPeriod(data, currentReportingPeriod(now), "All", now)
        : null,
    [data, now],
  );

  const currentMonth = report?.activity;

  const monthLabel = new Date(now + OFFSET_MS).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

  const monthKey = new Date(now + OFFSET_MS).toISOString().slice(0, 7);

  const start = Date.parse(`${monthKey}-01T00:00:00+08:00`);

  // ========================================
  // RECENT CURRENT MONTH MOVEMENTS
  // ========================================

  const recentMovements = useMemo(
    () =>
      (data?.movements ?? [])
        .filter((movement) => {
          const grams = Math.round(movement.quantityKg * 1000);

          return (
            Number.isFinite(movement.createdAtMillis) &&
            movement.createdAtMillis > 0 &&
            movement.createdAtMillis >= start &&
            movement.createdAtMillis <= now &&
            Number.isFinite(movement.quantityKg) &&
            Number.isSafeInteger(grams) &&
            grams > 0
          );
        })
        .sort(
          (a, b) =>
            b.createdAtMillis - a.createdAtMillis || a.id.localeCompare(b.id),
        )
        .slice(0, 3),
    [data, start, now],
  );

  const hasSampleData =
    report?.hasSampleData || data?.inventory.some((item) => item.isDemo);

  return (
    <Page>
      {/* =====================================
          DASHBOARD HEADER
      ===================================== */}

      <View style={styles.header}>
        <View style={styles.headerDecoration} pointerEvents="none">
          <View style={styles.headerHillBack} />
          <View style={styles.headerHillFront} />

          <Ionicons
            name="leaf-outline"
            size={46}
            color="#B0CBAA"
            style={styles.headerDecorLeaf}
          />
        </View>

        <View style={styles.headerText}>
          <BodyText size={13} weight="semibold" tone={colors.secondary}>
            CocoonTrack · PTRI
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
            Production and inventory overview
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

      {!loading && !error && summary && report && currentMonth && (
        <>
          {/* Production overview hero */}
          <View style={styles.hero}>
            {/* Existing decorative elements */}
            <View style={styles.heroGlow} pointerEvents="none" />

            <View style={styles.heroSilkRibbon} pointerEvents="none" />

            <View style={styles.heroBotanical} pointerEvents="none">
              <Ionicons name="leaf-outline" size={95} color="#D7EBD1" />
            </View>

            <View style={styles.heroTop}>
              <View style={styles.heroHeadingGroup}>
                <View style={styles.heroIcon}>
                  <Ionicons
                    name="stats-chart-outline"
                    size={23}
                    color={colors.surface}
                  />
                </View>

                <View style={styles.heroHeadingText}>
                  <BodyText
                    size={19}
                    weight="bold"
                    tone={colors.surface}
                    style={styles.heroTitle}
                  >
                    Production overview
                  </BodyText>

                  <BodyText
                    size={11}
                    tone="#DCE9DC"
                    style={styles.heroDescription}
                  >
                    Recorded production for {monthLabel} · To date
                  </BodyText>
                </View>
              </View>

              <View style={styles.heroPeriod}>
                <Ionicons name="calendar-outline" size={13} color="#DCE9DC" />

                <BodyText size={9} weight="semibold" tone="#DCE9DC">
                  THIS MONTH
                </BodyText>
              </View>
            </View>

            <View style={styles.heroDivider} />

            <View style={styles.heroStats}>
              {/* Current-month Cocoon production */}
              <View style={styles.heroStatItem}>
                <View style={styles.heroStatLabelRow}>
                  <Ionicons name="leaf-outline" size={16} color="#D2E5CA" />

                  <BodyText size={11} tone="#EAF3E8">
                    Cocoon produced
                  </BodyText>
                </View>

                <BodyText
                  size={20}
                  weight="bold"
                  tone={colors.surface}
                  style={styles.heroStatValue}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.65}
                >
                  {formatKg(currentMonth.cocoonProducedKg, 3)}
                </BodyText>
              </View>

              {/* Current-month Raw Silk production */}
              <View style={styles.heroStatItem}>
                <View style={styles.heroStatLabelRow}>
                  <Ionicons name="layers-outline" size={16} color="#D2E5CA" />

                  <BodyText size={11} tone="#EAF3E8">
                    Raw silk produced
                  </BodyText>
                </View>

                <BodyText
                  size={20}
                  weight="bold"
                  tone={colors.surface}
                  style={styles.heroStatValue}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.65}
                >
                  {formatKg(currentMonth.rawSilkProducedKg, 3)}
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
              caption="Current available quantities across all months"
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
                CURRENT MONTH PRODUCTION GRAPH
            ================================= */}

          <View style={styles.section}>
            <SectionHeading
              title="Production trend"
              caption="Production by date range this month"
            />

            <DashboardProductionChart buckets={report.buckets} />
          </View>

          {/* =================================
                CURRENT MONTH STOCK ACTIVITY
            ================================= */}

          <View style={styles.section}>
            <SectionHeading
              title="Stock activity"
              caption={`${monthLabel} · To date`}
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
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.7}
                >
                  {formatKg(currentMonth.stockInKg, 3)}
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
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.7}
                >
                  {formatKg(currentMonth.stockOutKg, 3)}
                </BodyText>
              </Surface>
            </View>
          </View>

          {/* =================================
                RECENT CURRENT MONTH MOVEMENTS
            ================================= */}

          <View style={styles.section}>
            <SectionHeading
              title="Recent activity"
              caption="Latest three stock movements this month"
            />

            {recentMovements.length === 0 ? (
              <Surface style={styles.emptyActivity}>
                <BodyText size={12} tone={colors.muted}>
                  No stock movements this month.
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
                      <View
                        style={[
                          styles.recentIcon,
                          !isIn && styles.recentOutIcon,
                        ]}
                      >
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
                EXISTING QUICK ACCESS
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
                subtitle="View monthly, annual and farmer reports"
                icon="bar-chart-outline"
                onPress={() => router.push("/reports")}
              />
            </View>
          </View>

          {/* Reporting data quality warnings */}
          {(report.excludedProduction > 0 || report.excludedMovements > 0) && (
            <BodyText size={11} tone={colors.danger} style={styles.footer}>
              Invalid or future-dated records or quantities were excluded from
              activity totals. See Reports & Analytics for details.
            </BodyText>
          )}

          {hasSampleData && (
            <BodyText size={11} tone={colors.muted} style={styles.footer}>
              Sample records are included in activity or live inventory.
            </BodyText>
          )}
        </>
      )}
    </Page>
  );
}

// ==========================================
// EXISTING DASHBOARD STYLES
// ==========================================

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 112,
    paddingTop: 8,
    paddingBottom: 13,
    overflow: "hidden",
  },

  headerDecoration: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    overflow: "hidden",
  },

  headerHillBack: {
    position: "absolute",
    width: 220,
    height: 120,
    borderRadius: 110,
    right: -102,
    bottom: -86,
    backgroundColor: "#DFEBDD",
  },

  headerHillFront: {
    position: "absolute",
    width: 180,
    height: 88,
    borderRadius: 90,
    right: 5,
    bottom: -73,
    backgroundColor: "#EBF1E5",
  },

  headerDecorLeaf: {
    position: "absolute",
    right: 35,
    bottom: -10,
    opacity: 0.4,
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
    borderRadius: 23,
    backgroundColor: "#EBF3E8",
    borderWidth: 1,
    borderColor: "#D6E5D3",
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 10,
    elevation: 2,
  },

  hero: {
    backgroundColor: "#173F29",
    borderRadius: radius.large + 2,
    padding: 17,
    marginTop: 12,
    overflow: "hidden",
    elevation: 4,
    shadowColor: "#1A4B2C",
    shadowOpacity: 0.14,
    shadowOffset: { width: 0, height: 5 },
    shadowRadius: 12,
  },

  heroGlow: {
    position: "absolute",
    width: 205,
    height: 205,
    borderRadius: 103,
    backgroundColor: "#35694B",
    right: -115,
    top: -75,
    opacity: 0.55,
  },

  heroSilkRibbon: {
    position: "absolute",
    height: 58,
    borderRadius: 55,
    backgroundColor: "#9ABC78",
    opacity: 0.18,
    bottom: -45,
    left: -25,
    right: -35,
    transform: [{ rotate: "-3deg" }],
  },

  heroBotanical: {
    position: "absolute",
    right: -12,
    bottom: 24,
    opacity: 0.12,
    transform: [{ rotate: "-25deg" }],
  },

  heroTop: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 8,
  },

  heroHeadingGroup: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 9,
  },

  heroHeadingText: {
    flex: 1,
    minWidth: 0,
  },

  heroIcon: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: "#42734D",
    justifyContent: "center",
    alignItems: "center",
  },

  heroPeriod: {
    borderWidth: 1,
    borderColor: "#89A68C",
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },

  heroTitle: {
    letterSpacing: -0.45,
    lineHeight: 24,
  },

  heroDescription: {
    marginTop: 5,
    lineHeight: 16,
  },

  heroDivider: {
    height: 1,
    backgroundColor: "#557963",
    marginTop: 17,
    marginBottom: 14,
  },

  heroStats: {
    flexDirection: "row",
    gap: 9,
  },

  heroStatItem: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 11,
    paddingVertical: 13,
    borderRadius: 15,
    backgroundColor: "#315F41",
    borderWidth: 1,
    borderColor: "#568361",
  },

  heroStatLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },

  heroStatValue: {
    marginTop: 8,
    letterSpacing: -0.55,
  },

  section: {
    marginTop: 25,
  },

  inventoryRow: {
    flexDirection: "row",
    gap: 10,
  },

  inventoryCard: {
    flex: 1,
    minWidth: 0,
    padding: 14,
    borderRadius: 19,
    borderColor: "#D9E5D8",
    shadowColor: "#2E5736",
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 1,
  },

  inventoryIcon: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: "#E6F0E2",
    alignItems: "center",
    justifyContent: "center",
  },

  inventoryLabel: {
    marginTop: 12,
  },

  inventoryValue: {
    marginVertical: 7,
    letterSpacing: -0.6,
  },

  chartCard: {
    padding: 16,
    borderRadius: 21,
    borderColor: "#DCE7DB",
    shadowColor: "#2E5736",
    shadowOpacity: 0.06,
    shadowOffset: { width: 0, height: 3 },
    shadowRadius: 9,
    elevation: 1,
  },

  chartHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },

  chartTitleGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexShrink: 1,
  },

  chartHeadingIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: "#E9F2E7",
    alignItems: "center",
    justifyContent: "center",
  },

  chartPeriod: {
    borderRadius: 9,
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: "#D6E4D4",
    backgroundColor: "#F9FCF8",
  },

  legend: {
    flexDirection: "row",
    gap: 16,
    marginTop: 15,
    marginBottom: 3,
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

  chartFrame: {
    position: "relative",
  },

  chartGrid: {
    position: "absolute",
    top: 20,
    left: 0,
    right: 0,
    height: CHART_HEIGHT,
    justifyContent: "space-between",
  },

  chartGridLine: {
    height: 1,
    backgroundColor: "#EEF2EC",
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
    width: 13,
    borderTopLeftRadius: 7,
    borderTopRightRadius: 7,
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
    borderRadius: 19,
    borderColor: "#DCE7DB",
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
    borderRadius: 19,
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
    backgroundColor: "#E5F1E6",
    alignItems: "center",
    justifyContent: "center",
  },

  recentOutIcon: {
    backgroundColor: "#F4ECE4",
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
    borderColor: "#D9E8D7",
    borderRadius: 18,
    backgroundColor: "#F9FCF7",
    gap: 11,
  },

  pressedCard: {
    opacity: 0.75,
  },

  quickIcon: {
    width: 43,
    height: 43,
    borderRadius: 13,
    backgroundColor: "#E2EFE0",
    alignItems: "center",
    justifyContent: "center",
  },

  quickArrow: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#EAF3E8",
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

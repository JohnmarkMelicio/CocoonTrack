import { useEffect, useMemo, useState } from "react";

import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";

import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";

import { BodyText, Page, Surface } from "@/components/ui/kit";

import {
  CLASS_COLORS,
  FARMER_CLASSES,
  FARMER_SILKWORM_CODES,
  calculateFarmerSupply,
  subscribeToAnalyticsPurchases,
  validOptionalDate,
  type AnalyticsPurchase,
} from "@/features/farmer-analytics/farmerAnalyticsService";

import type {
  CocoonClass,
  SilkwormCode,
} from "@/features/cocoon-purchases/cocoonPurchaseService";

import { colors, fonts, radius } from "@/theme/tokens";

type PeriodFilter = "all" | "month" | "year" | "custom";

const PERIOD_OPTIONS: {
  value: PeriodFilter;
  label: string;
}[] = [
  { value: "all", label: "All dates" },
  { value: "month", label: "This month" },
  { value: "year", label: "This year" },
  { value: "custom", label: "Custom" },
];

const PH_OFFSET = 8 * 60 * 60 * 1000;

function todayInPhilippines(): string {
  return new Date(Date.now() + PH_OFFSET).toISOString().slice(0, 10);
}

function formatKg(value: number): string {
  return value.toFixed(3);
}

function percentage(value: number, total: number): number {
  if (total <= 0) return 0;

  return Math.max(0, Math.min(100, (value / total) * 100));
}

function getInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((word) => word.charAt(0).toUpperCase())
      .join("") || "F"
  );
}

export default function FarmerAnalyticsScreen() {
  const [purchases, setPurchases] = useState<AnalyticsPurchase[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [invalidCount, setInvalidCount] = useState(0);

  const [period, setPeriod] = useState<PeriodFilter>("all");

  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [farmerSearch, setFarmerSearch] = useState("");

  const [classification, setClassification] = useState<CocoonClass | "All">(
    "All",
  );

  const [silkwormCode, setSilkwormCode] = useState<SilkwormCode | "All">("All");

  // ==========================================
  // REAL-TIME PURCHASE SUBSCRIPTION
  // ==========================================

  useEffect(() => {
    let active = true;

    const unsubscribe = subscribeToAnalyticsPurchases(
      (items, invalid) => {
        if (!active) return;

        setPurchases(items);
        setInvalidCount(invalid);
        setLoading(false);
        setError("");
      },
      (caught) => {
        if (!active) return;

        console.error("Farmer analytics loading error:", caught);

        setError(
          "Unable to load farmer purchases. Check your read permissions.",
        );

        setLoading(false);
      },
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  // ==========================================
  // DATE VALIDATION
  // ==========================================

  const validDates =
    validOptionalDate(dateFrom) &&
    validOptionalDate(dateTo) &&
    (!dateFrom || !dateTo || dateFrom <= dateTo);

  // ==========================================
  // EXISTING FARMER SUPPLY CALCULATION
  // ==========================================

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

  // Sum rounded grams to preserve precision.

  const totalKg =
    farmers.reduce(
      (sum, farmer) => sum + Math.round(farmer.totalKg * 1000),
      0,
    ) / 1000;

  const maxKg =
    farmers.reduce((maximum, farmer) => Math.max(maximum, farmer.totalKg), 0) ||
    1;

  // Classification totals derived from the
  // already-filtered farmer supply results.

  const classBreakdown = useMemo(
    () =>
      FARMER_CLASSES.map((option) => ({
        classification: option,

        quantityKg:
          farmers.reduce(
            (sum, farmer) =>
              sum + Math.round(farmer.classificationKg[option] * 1000),
            0,
          ) / 1000,
      })),
    [farmers],
  );

  const hasFilters =
    dateFrom !== "" ||
    dateTo !== "" ||
    farmerSearch.trim() !== "" ||
    classification !== "All" ||
    silkwormCode !== "All" ||
    period !== "all";

  // ==========================================
  // REPORTING PERIOD CONTROLS
  // ==========================================

  function selectPeriod(value: PeriodFilter) {
    setPeriod(value);

    if (value === "custom") {
      return;
    }

    if (value === "all") {
      setDateFrom("");
      setDateTo("");
      return;
    }

    const today = todayInPhilippines();

    if (value === "month") {
      setDateFrom(`${today.slice(0, 7)}-01`);
      setDateTo(today);
      return;
    }

    setDateFrom(`${today.slice(0, 4)}-01-01`);
    setDateTo(today);
  }

  function changeDateFrom(value: string) {
    setPeriod("custom");
    setDateFrom(value);
  }

  function changeDateTo(value: string) {
    setPeriod("custom");
    setDateTo(value);
  }

  function clearFilters() {
    setPeriod("all");
    setDateFrom("");
    setDateTo("");
    setFarmerSearch("");
    setClassification("All");
    setSilkwormCode("All");
  }

  function goBack() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)/movements");
    }
  }

  const periodLabel = !validDates
    ? "Invalid date range"
    : dateFrom && dateTo
      ? `${dateFrom} to ${dateTo}`
      : dateFrom
        ? `From ${dateFrom}`
        : dateTo
          ? `Until ${dateTo}`
          : "All purchase dates";

  // ==========================================
  // SCREEN INTERFACE
  // ==========================================

  return (
    <Page>
      {/* HEADER */}

      <View style={styles.header}>
        <Pressable
          onPress={goBack}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={styles.backButton}
        >
          <Ionicons name="arrow-back" size={21} color={colors.primary} />
        </Pressable>

        <View style={styles.headerText}>
          <BodyText size={13} weight="semibold" tone={colors.secondary}>
            CocoonTrack
          </BodyText>

          <BodyText
            size={26}
            weight="bold"
            tone={colors.primary}
            style={styles.title}
          >
            Farmer analytics
          </BodyText>

          <BodyText size={13} tone={colors.muted} style={styles.subtitle}>
            Analyze cocoon supply from registered farmers.
          </BodyText>
        </View>

        <View style={styles.headerIcon}>
          <Ionicons name="bar-chart-outline" size={26} color={colors.primary} />
        </View>
      </View>

      {/* LOADING STATE */}

      {loading ? (
        <Surface style={styles.centered}>
          <ActivityIndicator color={colors.primary} size="large" />

          <BodyText size={15} weight="bold" tone={colors.primary}>
            Loading farmer analytics
          </BodyText>

          <BodyText size={12} tone={colors.muted} style={styles.centerText}>
            Retrieving farmer purchase records.
          </BodyText>
        </Surface>
      ) : error ? (
        <Surface style={styles.centered}>
          <View style={styles.errorIcon}>
            <Ionicons
              name="alert-circle-outline"
              size={29}
              color={colors.danger}
            />
          </View>

          <BodyText size={16} weight="bold" tone={colors.primary}>
            Unable to load analytics
          </BodyText>

          <BodyText size={12} tone={colors.danger} style={styles.centerText}>
            {error}
          </BodyText>
        </Surface>
      ) : (
        <>
          {/* SUPPLY OVERVIEW */}

          <Surface style={styles.overviewCard}>
            <View style={styles.overviewHeader}>
              <View style={styles.overviewIcon}>
                <Ionicons
                  name="analytics-outline"
                  size={24}
                  color={colors.primary}
                />
              </View>

              <View style={styles.overviewHeading}>
                <BodyText size={16} weight="bold" tone={colors.primary}>
                  Supply overview
                </BodyText>

                <BodyText
                  size={12}
                  tone={colors.secondary}
                  style={styles.overviewHint}
                >
                  {periodLabel}
                </BodyText>
              </View>
            </View>

            <View style={styles.overviewDivider} />

            <BodyText size={12} weight="semibold" tone={colors.secondary}>
              Total cocoon supply
            </BodyText>

            <View style={styles.quantityRow}>
              <BodyText size={30} weight="bold" tone={colors.primary}>
                {validDates ? formatKg(totalKg) : "—"}
              </BodyText>

              <BodyText size={15} weight="semibold" tone={colors.secondary}>
                kg
              </BodyText>
            </View>

            <View style={styles.overviewStats}>
              <View style={styles.overviewStatIcon}>
                <Ionicons
                  name="people-outline"
                  size={19}
                  color={colors.primary}
                />
              </View>

              <BodyText
                size={13}
                tone={colors.secondary}
                style={styles.statLabel}
              >
                Supplying farmers
              </BodyText>

              <BodyText size={20} weight="bold" tone={colors.primary}>
                {validDates ? farmers.length : "—"}
              </BodyText>
            </View>
          </Surface>

          {/* FILTER PANEL */}

          <Surface style={styles.filterCard}>
            <View style={styles.filterHeader}>
              <View style={styles.filterHeading}>
                <Ionicons
                  name="options-outline"
                  size={20}
                  color={colors.primary}
                />

                <BodyText size={16} weight="bold" tone={colors.primary}>
                  Filters
                </BodyText>
              </View>

              {hasFilters && (
                <Pressable
                  onPress={clearFilters}
                  accessibilityRole="button"
                  accessibilityLabel="Clear all filters"
                  style={styles.clearButton}
                >
                  <Ionicons
                    name="refresh-outline"
                    size={16}
                    color={colors.secondary}
                  />

                  <BodyText size={12} weight="semibold" tone={colors.secondary}>
                    Clear all
                  </BodyText>
                </Pressable>
              )}
            </View>

            {/* FARMER SEARCH */}

            <BodyText
              size={12}
              weight="semibold"
              tone={colors.text}
              style={styles.label}
            >
              Find farmer
            </BodyText>

            <View style={styles.searchBox}>
              <Ionicons name="search-outline" size={21} color={colors.muted} />

              <TextInput
                value={farmerSearch}
                onChangeText={setFarmerSearch}
                accessibilityLabel="Search farmers"
                placeholder="Search farmer name or ID"
                placeholderTextColor="#89978D"
                autoCorrect={false}
                style={styles.searchInput}
              />

              {farmerSearch !== "" && (
                <Pressable
                  onPress={() => setFarmerSearch("")}
                  accessibilityRole="button"
                  accessibilityLabel="Clear farmer search"
                  style={styles.clearSearch}
                >
                  <Ionicons
                    name="close-circle"
                    size={20}
                    color={colors.muted}
                  />
                </Pressable>
              )}
            </View>

            {/* REPORTING PERIOD */}

            <BodyText
              size={12}
              weight="semibold"
              tone={colors.text}
              style={styles.label}
            >
              Purchase period
            </BodyText>

            <View style={styles.periodRow}>
              {PERIOD_OPTIONS.map((option) => {
                const selected = period === option.value;

                return (
                  <Pressable
                    key={option.value}
                    onPress={() => selectPeriod(option.value)}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    style={[
                      styles.periodOption,
                      selected && styles.activeOption,
                    ]}
                  >
                    <BodyText
                      size={12}
                      weight="semibold"
                      tone={selected ? colors.surface : colors.secondary}
                    >
                      {option.label}
                    </BodyText>
                  </Pressable>
                );
              })}
            </View>

            {/* DATE RANGE */}

            <View style={styles.dateRow}>
              <View style={styles.dateField}>
                <BodyText
                  size={11}
                  weight="semibold"
                  tone={colors.muted}
                  style={styles.dateLabel}
                >
                  From
                </BodyText>

                <TextInput
                  value={dateFrom}
                  onChangeText={changeDateFrom}
                  accessibilityLabel="Start date"
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor="#89978D"
                  maxLength={10}
                  autoCorrect={false}
                  style={styles.input}
                />
              </View>

              <View style={styles.dateField}>
                <BodyText
                  size={11}
                  weight="semibold"
                  tone={colors.muted}
                  style={styles.dateLabel}
                >
                  To
                </BodyText>

                <TextInput
                  value={dateTo}
                  onChangeText={changeDateTo}
                  accessibilityLabel="End date"
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor="#89978D"
                  maxLength={10}
                  autoCorrect={false}
                  style={styles.input}
                />
              </View>
            </View>

            {!validDates && (
              <View style={styles.errorBox}>
                <Ionicons
                  name="alert-circle-outline"
                  size={18}
                  color={colors.danger}
                />

                <BodyText
                  size={12}
                  tone={colors.danger}
                  style={styles.flexText}
                >
                  Enter valid dates (YYYY-MM-DD). The start date must not be
                  later than the end date.
                </BodyText>
              </View>
            )}

            {/* CLASSIFICATION FILTER */}

            <BodyText
              size={12}
              weight="semibold"
              tone={colors.text}
              style={styles.label}
            >
              Classification
            </BodyText>

            <View style={styles.classRow}>
              {(["All", ...FARMER_CLASSES] as const).map((option) => {
                const selected = classification === option;

                return (
                  <Pressable
                    key={option}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => setClassification(option)}
                    style={[
                      styles.classOption,
                      selected && styles.activeOption,
                    ]}
                  >
                    <BodyText
                      size={12}
                      weight="semibold"
                      tone={selected ? colors.surface : colors.secondary}
                    >
                      {option === "All" ? "All" : `Class ${option}`}
                    </BodyText>
                  </Pressable>
                );
              })}
            </View>

            {/* SILKWORM CODE FILTER */}

            <BodyText
              size={12}
              weight="semibold"
              tone={colors.text}
              style={styles.label}
            >
              Silkworm Code
            </BodyText>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.codeRow}
            >
              {(["All", ...FARMER_SILKWORM_CODES] as const).map((option) => {
                const selected = silkwormCode === option;

                return (
                  <Pressable
                    key={option}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => setSilkwormCode(option)}
                    style={[styles.codeOption, selected && styles.activeOption]}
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
            </ScrollView>

            <View style={styles.divider} />

            <BodyText size={12} tone={colors.secondary}>
              {validDates
                ? `${farmers.length} matching ${
                    farmers.length === 1 ? "farmer" : "farmers"
                  }`
                : "Correct the date range to view results."}
            </BodyText>
          </Surface>

          {/* INVALID PURCHASE WARNING */}

          {invalidCount > 0 && (
            <View style={styles.warningBox}>
              <Ionicons name="alert-circle-outline" size={21} color="#936D45" />

              <BodyText size={12} tone="#795B37" style={styles.flexText}>
                {invalidCount} purchase record(s) were excluded because their
                saved data is incomplete or invalid. Totals may be incomplete.
              </BodyText>
            </View>
          )}

          {/* CLASSIFICATION BREAKDOWN */}

          {validDates && (
            <Surface style={styles.breakdownCard}>
              <View style={styles.breakdownHeader}>
                <View style={styles.sectionIcon}>
                  <Ionicons
                    name="pie-chart-outline"
                    size={22}
                    color={colors.primary}
                  />
                </View>

                <View style={styles.breakdownHeading}>
                  <BodyText size={16} weight="bold" tone={colors.primary}>
                    Classification breakdown
                  </BodyText>

                  <BodyText
                    size={12}
                    tone={colors.muted}
                    style={styles.smallDescription}
                  >
                    Filtered cocoon supply by class
                  </BodyText>
                </View>
              </View>

              {totalKg > 0 ? (
                <View style={styles.classificationBar}>
                  {classBreakdown.map((item) =>
                    item.quantityKg > 0 ? (
                      <View
                        key={item.classification}
                        style={{
                          flex: item.quantityKg,
                          backgroundColor: CLASS_COLORS[item.classification],
                        }}
                      />
                    ) : null,
                  )}
                </View>
              ) : (
                <View style={styles.classificationBar} />
              )}

              {classBreakdown.map((item) => {
                const share = percentage(item.quantityKg, totalKg);

                return (
                  <View key={item.classification} style={styles.breakdownRow}>
                    <View
                      style={[
                        styles.classDot,
                        {
                          backgroundColor: CLASS_COLORS[item.classification],
                        },
                      ]}
                    />

                    <BodyText
                      size={13}
                      weight="semibold"
                      tone={colors.primary}
                      style={styles.breakdownLabel}
                    >
                      Class {item.classification}
                    </BodyText>

                    <BodyText size={13} weight="semibold" tone={colors.primary}>
                      {formatKg(item.quantityKg)} kg
                    </BodyText>

                    <View style={styles.percentBadge}>
                      <BodyText size={11} tone={colors.secondary}>
                        {totalKg > 0 ? `${share.toFixed(1)}%` : "—"}
                      </BodyText>
                    </View>
                  </View>
                );
              })}
            </Surface>
          )}

          {/* FARMER SUPPLY RANKING */}

          <View style={styles.rankingHeading}>
            <BodyText size={19} weight="bold" tone={colors.primary}>
              Farmer supply ranking
            </BodyText>

            <BodyText
              size={12}
              tone={colors.muted}
              style={styles.sectionCaption}
            >
              Kilograms received from genuine farmer purchases only. Select a
              farmer to view their classification details.
            </BodyText>
          </View>

          {/* INVALID DATES */}

          {!validDates ? (
            <Surface style={styles.emptyCard}>
              <View style={styles.errorIcon}>
                <Ionicons
                  name="calendar-outline"
                  size={29}
                  color={colors.danger}
                />
              </View>

              <BodyText size={16} weight="bold" tone={colors.primary}>
                Invalid date range
              </BodyText>

              <BodyText size={12} tone={colors.muted} style={styles.centerText}>
                Correct the purchase dates to display the farmer supply ranking.
              </BodyText>
            </Surface>
          ) : farmers.length === 0 ? (
            <Surface style={styles.emptyCard}>
              <View style={styles.emptyIcon}>
                <Ionicons
                  name="bar-chart-outline"
                  size={30}
                  color={colors.secondary}
                />
              </View>

              <BodyText size={16} weight="bold" tone={colors.primary}>
                No matching purchases
              </BodyText>

              <BodyText size={12} tone={colors.muted} style={styles.centerText}>
                No farmer purchases match the selected filters.
              </BodyText>

              {hasFilters && (
                <Pressable
                  onPress={clearFilters}
                  accessibilityRole="button"
                  style={styles.emptyAction}
                >
                  <BodyText size={13} weight="semibold" tone={colors.primary}>
                    Clear filters
                  </BodyText>
                </Pressable>
              )}
            </Surface>
          ) : (
            <>
              {/* CLASSIFICATION LEGEND */}

              <View style={styles.legendRow}>
                {FARMER_CLASSES.map((option) => (
                  <View key={option} style={styles.legendItem}>
                    <View
                      style={[
                        styles.legendDot,
                        {
                          backgroundColor: CLASS_COLORS[option],
                        },
                      ]}
                    />

                    <BodyText size={11} tone={colors.secondary}>
                      Class {option}
                    </BodyText>
                  </View>
                ))}
              </View>

              {/* RANKING RECORDS */}

              {farmers.map((farmer, index) => {
                const share = percentage(farmer.totalKg, totalKg);

                const barWidth = `${percentage(
                  farmer.totalKg,
                  maxKg,
                )}%` as `${number}%`;

                return (
                  <Pressable
                    key={farmer.farmerId}
                    accessibilityRole="button"
                    accessibilityLabel={`View classification graph for ${farmer.farmerName}`}
                    onPress={() =>
                      router.push({
                        pathname: "/farmer-analytics/[farmerId]",
                        params: {
                          farmerId: farmer.farmerId,
                          from: dateFrom,
                          to: dateTo,
                          grade: classification,
                          code: silkwormCode,
                        },
                      })
                    }
                  >
                    <Surface style={styles.farmerCard}>
                      <View style={styles.farmerHeader}>
                        <View style={styles.avatar}>
                          <BodyText
                            size={16}
                            weight="bold"
                            tone={colors.primary}
                          >
                            {getInitials(farmer.farmerName)}
                          </BodyText>
                        </View>

                        <View style={styles.farmerTitle}>
                          <BodyText
                            size={15}
                            weight="bold"
                            tone={colors.primary}
                          >
                            {farmer.farmerName}
                          </BodyText>

                          <BodyText size={11} tone={colors.muted}>
                            Rank {index + 1}
                            {" · "}
                            {farmer.purchaseCount}{" "}
                            {farmer.purchaseCount === 1
                              ? "purchase"
                              : "purchases"}
                          </BodyText>
                        </View>

                        {index === 0 && (
                          <View style={styles.topBadge}>
                            <Ionicons
                              name="trophy-outline"
                              size={14}
                              color="#936D45"
                            />

                            <BodyText
                              size={10}
                              weight="semibold"
                              tone="#936D45"
                            >
                              Top supplier
                            </BodyText>
                          </View>
                        )}
                      </View>

                      <View style={styles.divider} />

                      <View style={styles.farmerQuantityRow}>
                        <View style={styles.farmerAmount}>
                          <BodyText size={11} tone={colors.muted}>
                            Cocoon supplied
                          </BodyText>

                          <BodyText
                            size={24}
                            weight="bold"
                            tone={colors.primary}
                          >
                            {formatKg(farmer.totalKg)} kg
                          </BodyText>
                        </View>

                        <View style={styles.shareBox}>
                          <BodyText
                            size={15}
                            weight="bold"
                            tone={colors.secondary}
                          >
                            {share.toFixed(1)}%
                          </BodyText>

                          <BodyText size={10} tone={colors.muted}>
                            of total
                          </BodyText>
                        </View>
                      </View>

                      {/* STACKED CLASSIFICATION BAR */}

                      <View style={styles.graphTrack}>
                        <View style={[styles.stackedBar, { width: barWidth }]}>
                          {FARMER_CLASSES.map((option) =>
                            farmer.classificationKg[option] > 0 ? (
                              <View
                                key={option}
                                style={{
                                  flex: farmer.classificationKg[option],

                                  backgroundColor: CLASS_COLORS[option],
                                }}
                              />
                            ) : null,
                          )}
                        </View>
                      </View>

                      <BodyText
                        size={11}
                        tone={colors.muted}
                        style={styles.barCaption}
                      >
                        {farmer.lineCount} purchase{" "}
                        {farmer.lineCount === 1 ? "line" : "lines"}
                      </BodyText>

                      <View style={styles.divider} />

                      <View style={styles.detailsRow}>
                        <Ionicons
                          name="bar-chart-outline"
                          size={17}
                          color={colors.secondary}
                        />

                        <BodyText
                          size={13}
                          weight="semibold"
                          tone={colors.primary}
                          style={styles.detailsLabel}
                        >
                          View classification graph
                        </BodyText>

                        <Ionicons
                          name="chevron-forward-outline"
                          size={18}
                          color={colors.secondary}
                        />
                      </View>
                    </Surface>
                  </Pressable>
                );
              })}
            </>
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
    alignItems: "flex-start",
    gap: 11,
    marginBottom: 23,
  },

  backButton: {
    width: 43,
    height: 43,
    borderRadius: 13,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },

  headerText: {
    flex: 1,
    minWidth: 0,
  },

  title: {
    marginTop: 5,
  },

  subtitle: {
    marginTop: 7,
    lineHeight: 19,
  },

  headerIcon: {
    width: 48,
    height: 48,
    borderRadius: 15,
    backgroundColor: "#E4EEE2",
    borderWidth: 1,
    borderColor: "#D7E2D4",
    alignItems: "center",
    justifyContent: "center",
  },

  centered: {
    padding: 25,
    alignItems: "center",
    gap: 12,
    borderRadius: 19,
  },

  centerText: {
    textAlign: "center",
    lineHeight: 19,
  },

  overviewCard: {
    backgroundColor: "#E9F2E7",
    borderRadius: 21,
    borderWidth: 1,
    borderColor: "#DCE7D8",
    padding: 18,
    marginBottom: 17,
  },

  overviewHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
  },

  overviewIcon: {
    width: 46,
    height: 46,
    borderRadius: 13,
    backgroundColor: "#D9E8D7",
    alignItems: "center",
    justifyContent: "center",
  },

  overviewHeading: {
    flex: 1,
    minWidth: 0,
  },

  overviewHint: {
    marginTop: 5,
    lineHeight: 18,
  },

  overviewDivider: {
    height: 1,
    backgroundColor: "#D4E2D1",
    marginVertical: 17,
  },

  quantityRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "baseline",
    gap: 7,
    marginTop: 5,
    marginBottom: 15,
  },

  overviewStats: {
    minHeight: 48,
    padding: 9,
    borderRadius: 12,
    backgroundColor: "#F5F8F3",
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },

  overviewStatIcon: {
    width: 33,
    height: 33,
    borderRadius: 9,
    backgroundColor: "#E3EDE0",
    alignItems: "center",
    justifyContent: "center",
  },

  statLabel: {
    flex: 1,
  },

  filterCard: {
    padding: 16,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: colors.border,
  },

  filterHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },

  filterHeading: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },

  clearButton: {
    minHeight: 34,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },

  label: {
    marginTop: 17,
    marginBottom: 9,
  },

  searchBox: {
    minHeight: 50,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: "#F6F8F5",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 11,
    gap: 8,
  },

  searchInput: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    color: colors.text,
    fontSize: 13,
    fontFamily: fonts.regular,
  },

  clearSearch: {
    width: 28,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },

  periodRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },

  periodOption: {
    minHeight: 43,
    minWidth: "46%",
    flexGrow: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 11,
    backgroundColor: "#F7F9F6",
    paddingHorizontal: 10,
    alignItems: "center",
    justifyContent: "center",
  },

  dateRow: {
    marginTop: 13,
    flexDirection: "row",
    gap: 9,
  },

  dateField: {
    flex: 1,
    minWidth: 0,
  },

  dateLabel: {
    marginBottom: 7,
  },

  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.small,
    paddingHorizontal: 10,
    paddingVertical: 10,
    color: colors.text,
    backgroundColor: "#F7F9F6",
    fontSize: 12,
    fontFamily: fonts.regular,
  },

  errorBox: {
    marginTop: 11,
    padding: 11,
    borderRadius: 10,
    backgroundColor: "#FBECEC",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },

  flexText: {
    flex: 1,
    lineHeight: 18,
  },

  classRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 7,
  },

  classOption: {
    paddingHorizontal: 11,
    minHeight: 41,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: "#F7F9F6",
    alignItems: "center",
    justifyContent: "center",
  },

  activeOption: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },

  codeRow: {
    flexDirection: "row",
    gap: 7,
    paddingBottom: 4,
  },

  codeOption: {
    paddingHorizontal: 13,
    minHeight: 41,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: "#F7F9F6",
    alignItems: "center",
    justifyContent: "center",
  },

  warningBox: {
    marginTop: 14,
    padding: 13,
    borderRadius: 12,
    backgroundColor: "#F5F0E7",
    borderColor: "#E6DCCE",
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },

  divider: {
    height: 1,
    backgroundColor: "#E9EFE8",
    marginVertical: 13,
  },

  breakdownCard: {
    marginTop: 17,
    padding: 16,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: colors.border,
  },

  breakdownHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  sectionIcon: {
    width: 42,
    height: 42,
    backgroundColor: colors.primarySoft,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },

  breakdownHeading: {
    flex: 1,
    minWidth: 0,
  },

  smallDescription: {
    marginTop: 4,
    lineHeight: 17,
  },

  classificationBar: {
    height: 25,
    borderRadius: 9,
    overflow: "hidden",
    flexDirection: "row",
    backgroundColor: "#EDF2EB",
    marginTop: 18,
    marginBottom: 10,
  },

  breakdownRow: {
    minHeight: 43,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },

  classDot: {
    width: 11,
    height: 11,
    borderRadius: 3,
  },

  breakdownLabel: {
    flex: 1,
    minWidth: 0,
  },

  percentBadge: {
    minWidth: 53,
    backgroundColor: "#F1F5EF",
    borderRadius: 7,
    paddingHorizontal: 6,
    paddingVertical: 5,
    alignItems: "center",
  },

  rankingHeading: {
    marginTop: 26,
    marginBottom: 12,
  },

  sectionCaption: {
    marginTop: 6,
    lineHeight: 19,
  },

  legendRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    marginBottom: 13,
  },

  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },

  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 3,
  },

  emptyCard: {
    paddingHorizontal: 20,
    paddingVertical: 26,
    alignItems: "center",
    gap: 10,
    borderRadius: 19,
  },

  emptyIcon: {
    width: 64,
    height: 64,
    backgroundColor: colors.primarySoft,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },

  errorIcon: {
    width: 64,
    height: 64,
    backgroundColor: "#FBECEC",
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },

  emptyAction: {
    marginTop: 5,
    paddingHorizontal: 18,
    minHeight: 43,
    borderRadius: 11,
    backgroundColor: colors.primarySoft,
    justifyContent: "center",
    alignItems: "center",
  },

  farmerCard: {
    padding: 16,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 13,
    elevation: 1,
  },

  farmerHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  avatar: {
    width: 44,
    height: 44,
    backgroundColor: "#E5EFE3",
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },

  farmerTitle: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },

  topBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#F5F0E7",
    borderWidth: 1,
    borderColor: "#E6DCCE",
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 7,
  },

  farmerQuantityRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },

  farmerAmount: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },

  shareBox: {
    alignItems: "flex-end",
    gap: 4,
  },

  graphTrack: {
    height: 20,
    borderRadius: 7,
    overflow: "hidden",
    backgroundColor: "#EDF2EB",
    marginTop: 15,
  },

  stackedBar: {
    height: "100%",
    flexDirection: "row",
    overflow: "hidden",
    borderRadius: 7,
  },

  barCaption: {
    marginTop: 8,
  },

  detailsRow: {
    minHeight: 30,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },

  detailsLabel: {
    flex: 1,
  },
});

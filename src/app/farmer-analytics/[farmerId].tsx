import { useEffect, useMemo, useState } from "react";

import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

import { router, useLocalSearchParams } from "expo-router";

import Ionicons from "@expo/vector-icons/Ionicons";

import { BodyText, Page, Surface } from "@/components/ui/kit";

import {
  CLASS_COLORS,
  FARMER_CLASSES,
  FARMER_SILKWORM_CODES,
  calculateFarmerSupply,
  filteredLinesForFarmer,
  subscribeToAnalyticsPurchases,
  validOptionalDate,
  type AnalyticsFilters,
  type AnalyticsPurchase,
} from "@/features/farmer-analytics/farmerAnalyticsService";

import type {
  CocoonClass,
  SilkwormCode,
} from "@/features/cocoon-purchases/cocoonPurchaseService";

import { colors } from "@/theme/tokens";

const PAGE_SIZE = 10;

function formatKg(value: number): string {
  return value.toFixed(3);
}

function getInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join("") || "F"
  );
}

function getPercentage(value: number, total: number): number {
  if (total <= 0) return 0;

  return Math.max(0, Math.min(100, (value / total) * 100));
}

function goBack() {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace("/farmer-analytics");
  }
}

// ==========================================
// SHARED SCREEN HEADER
// ==========================================

function ScreenHeader() {
  return (
    <View style={styles.header}>
      <Pressable
        onPress={goBack}
        style={styles.backButton}
        accessibilityRole="button"
        accessibilityLabel="Go back to farmer analytics"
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
          Farmer classification
        </BodyText>

        <BodyText size={13} tone={colors.muted} style={styles.subtitle}>
          Individual cocoon supply and classification records.
        </BodyText>
      </View>

      <View style={styles.headerIcon}>
        <Ionicons name="pie-chart-outline" size={25} color={colors.primary} />
      </View>
    </View>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <BodyText size={12} tone={colors.muted} style={styles.infoLabel}>
        {label}
      </BodyText>

      <BodyText
        size={13}
        weight="semibold"
        tone={colors.text}
        style={styles.infoValue}
      >
        {value}
      </BodyText>
    </View>
  );
}

function UnavailableState({ message }: { message: string }) {
  return (
    <Page>
      <ScreenHeader />

      <Surface style={styles.stateCard}>
        <View style={styles.errorIcon}>
          <Ionicons
            name="alert-circle-outline"
            size={30}
            color={colors.danger}
          />
        </View>

        <BodyText size={17} weight="bold" tone={colors.primary}>
          Farmer analytics unavailable
        </BodyText>

        <BodyText size={13} tone={colors.muted} style={styles.centerText}>
          {message}
        </BodyText>

        <Pressable
          onPress={goBack}
          accessibilityRole="button"
          style={styles.primaryButton}
        >
          <Ionicons name="arrow-back" size={18} color={colors.surface} />

          <BodyText size={13} weight="semibold" tone={colors.surface}>
            Back to farmer analytics
          </BodyText>
        </Pressable>
      </Surface>
    </Page>
  );
}

// ==========================================
// ROUTE PARAMETERS
// ==========================================

export default function FarmerClassificationScreen() {
  const params = useLocalSearchParams<{
    farmerId: string;
    from?: string;
    to?: string;
    grade?: string;
    code?: string;
  }>();

  const farmerId = typeof params.farmerId === "string" ? params.farmerId : "";

  const dateFrom = typeof params.from === "string" ? params.from : "";

  const dateTo = typeof params.to === "string" ? params.to : "";

  const classification =
    typeof params.grade === "string" &&
    FARMER_CLASSES.some((option) => option === params.grade)
      ? (params.grade as CocoonClass)
      : "All";

  const silkwormCode =
    typeof params.code === "string" &&
    FARMER_SILKWORM_CODES.some((option) => option === params.code)
      ? (params.code as SilkwormCode)
      : "All";

  if (!farmerId) {
    return <UnavailableState message="Invalid farmer ID." />;
  }

  const validDates =
    validOptionalDate(dateFrom) &&
    validOptionalDate(dateTo) &&
    (!dateFrom || !dateTo || dateFrom <= dateTo);

  if (!validDates) {
    return (
      <UnavailableState message="The selected purchase date range is invalid. Return to farmer analytics to correct the filters." />
    );
  }

  const filters: AnalyticsFilters = {
    dateFrom,
    dateTo,
    classification,
    silkwormCode,
  };

  // A new farmer or filter selection receives
  // its own loading and pagination state.

  const screenKey = JSON.stringify([
    farmerId,
    dateFrom,
    dateTo,
    classification,
    silkwormCode,
  ]);

  return (
    <FarmerClassificationContent
      key={screenKey}
      farmerId={farmerId}
      filters={filters}
    />
  );
}

// ==========================================
// INDIVIDUAL FARMER ANALYTICS
// ==========================================

function FarmerClassificationContent({
  farmerId,
  filters,
}: {
  farmerId: string;
  filters: AnalyticsFilters;
}) {
  const [purchases, setPurchases] = useState<AnalyticsPurchase[]>([]);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState("");

  const [invalidCount, setInvalidCount] = useState(0);

  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  // ==========================================
  // REAL-TIME FARMER PURCHASE RECORDS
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

        console.error("Farmer classification loading error:", caught);

        setError("Unable to load this farmer's purchases.");

        setLoading(false);
      },
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  // ==========================================
  // FILTERED FARMER SUMMARY
  // ==========================================

  const summary = useMemo(
    () =>
      calculateFarmerSupply(purchases, filters).find(
        (item) => item.farmerId === farmerId,
      ),
    [purchases, filters, farmerId],
  );

  // Preserve the farmer identity even when
  // no records match the selected filters.

  const allTime = useMemo(
    () =>
      calculateFarmerSupply(purchases, {
        dateFrom: "",
        dateTo: "",
        classification: "All",
        silkwormCode: "All",
      }).find((item) => item.farmerId === farmerId),
    [purchases, farmerId],
  );

  // Original purchase lines, not duplicated
  // inventory or Stock-In records.

  const purchaseLines = useMemo(
    () => filteredLinesForFarmer(purchases, farmerId, filters),
    [purchases, farmerId, filters],
  );

  const visibleLines = purchaseLines.slice(0, visibleCount);

  const classes = summary?.classificationKg ?? {
    AA: 0,
    A: 0,
    B: 0,
    C: 0,
  };

  const totalKg = summary?.totalKg ?? 0;

  const farmerName = allTime?.farmerName || "Farmer";

  const purchaseCount = summary?.purchaseCount ?? 0;

  const lineCount = summary?.lineCount ?? 0;

  const periodLabel =
    filters.dateFrom && filters.dateTo
      ? `${filters.dateFrom} to ${filters.dateTo}`
      : filters.dateFrom
        ? `From ${filters.dateFrom}`
        : filters.dateTo
          ? `Until ${filters.dateTo}`
          : "All purchase dates";

  // ==========================================
  // LOADING STATE
  // ==========================================

  if (loading) {
    return (
      <Page>
        <ScreenHeader />

        <Surface style={styles.stateCard}>
          <ActivityIndicator size="large" color={colors.primary} />

          <BodyText size={16} weight="bold" tone={colors.primary}>
            Loading farmer analytics
          </BodyText>

          <BodyText size={12} tone={colors.muted} style={styles.centerText}>
            Retrieving cocoon purchase records.
          </BodyText>
        </Surface>
      </Page>
    );
  }

  if (error || !allTime) {
    return (
      <UnavailableState
        message={error || "No recorded purchases for this farmer."}
      />
    );
  }

  // ==========================================
  // MAIN SCREEN
  // ==========================================

  return (
    <Page>
      <ScreenHeader />

      {/* FARMER PROFILE AND SUPPLY OVERVIEW */}

      <View style={styles.hero}>
        <View style={styles.heroTop}>
          <View style={styles.heroAvatar}>
            <BodyText size={23} weight="bold" tone={colors.surface}>
              {getInitials(farmerName)}
            </BodyText>
          </View>

          <View style={styles.heroHeading}>
            <BodyText size={12} weight="semibold" tone="#D7E6D8">
              Cocoon supplier
            </BodyText>

            <BodyText
              size={21}
              weight="bold"
              tone={colors.surface}
              style={styles.farmerName}
            >
              {farmerName}
            </BodyText>
          </View>
        </View>

        <View style={styles.heroDivider} />

        <BodyText size={12} tone="#DCE9DC">
          Total filtered cocoon supply
        </BodyText>

        <BodyText
          size={30}
          weight="bold"
          tone={colors.surface}
          style={styles.total}
        >
          {formatKg(totalKg)} kg
        </BodyText>

        <View style={styles.heroStatsRow}>
          <View style={styles.heroStat}>
            <Ionicons name="receipt-outline" size={19} color="#DCE9DC" />

            <BodyText size={20} weight="bold" tone={colors.surface}>
              {purchaseCount}
            </BodyText>

            <BodyText size={11} tone="#DCE9DC">
              Purchases
            </BodyText>
          </View>

          <View style={styles.heroStat}>
            <Ionicons name="layers-outline" size={19} color="#DCE9DC" />

            <BodyText size={20} weight="bold" tone={colors.surface}>
              {lineCount}
            </BodyText>

            <BodyText size={11} tone="#DCE9DC">
              Supply lines
            </BodyText>
          </View>
        </View>
      </View>

      {/* APPLIED ANALYTICS FILTERS */}

      <Surface style={styles.filtersCard}>
        <View style={styles.sectionHeader}>
          <View style={styles.sectionIcon}>
            <Ionicons name="options-outline" size={22} color={colors.primary} />
          </View>

          <View style={styles.sectionHeading}>
            <BodyText size={16} weight="bold" tone={colors.primary}>
              Applied filters
            </BodyText>

            <BodyText
              size={12}
              tone={colors.muted}
              style={styles.smallDescription}
            >
              Inherited from the farmer ranking screen
            </BodyText>
          </View>
        </View>

        <View style={styles.divider} />

        <View style={styles.periodBox}>
          <Ionicons
            name="calendar-outline"
            size={19}
            color={colors.secondary}
          />

          <View style={styles.periodContent}>
            <BodyText size={11} tone={colors.muted}>
              Purchase date range
            </BodyText>

            <BodyText
              size={13}
              weight="semibold"
              tone={colors.primary}
              style={styles.periodText}
            >
              {periodLabel}
            </BodyText>
          </View>
        </View>

        <View style={styles.filterTiles}>
          <View style={styles.filterTile}>
            <BodyText size={11} tone={colors.muted}>
              Classification
            </BodyText>

            <BodyText size={14} weight="semibold" tone={colors.primary}>
              {filters.classification === "All"
                ? "All classes"
                : `Class ${filters.classification}`}
            </BodyText>
          </View>

          <View style={styles.filterTile}>
            <BodyText size={11} tone={colors.muted}>
              Silkworm Code
            </BodyText>

            <BodyText size={14} weight="semibold" tone={colors.primary}>
              {filters.silkwormCode === "All"
                ? "All codes"
                : filters.silkwormCode}
            </BodyText>
          </View>
        </View>
      </Surface>

      {/* DATA QUALITY WARNING */}

      {invalidCount > 0 && (
        <View style={styles.warningBox}>
          <Ionicons name="alert-circle-outline" size={21} color="#936D45" />

          <BodyText size={12} tone="#795B37" style={styles.flexText}>
            {invalidCount} invalid purchase record(s) were excluded. Totals may
            be incomplete.
          </BodyText>
        </View>
      )}

      {/* CLASSIFICATION GRAPH */}

      <Surface style={styles.graphCard}>
        <View style={styles.sectionHeader}>
          <View style={styles.sectionIcon}>
            <Ionicons
              name="bar-chart-outline"
              size={22}
              color={colors.primary}
            />
          </View>

          <View style={styles.sectionHeading}>
            <BodyText size={17} weight="bold" tone={colors.primary}>
              Cocoon classification
            </BodyText>

            <BodyText
              size={12}
              tone={colors.muted}
              style={styles.smallDescription}
            >
              Quantity and share of filtered supply
            </BodyText>
          </View>
        </View>

        <View style={styles.divider} />

        {/* OVERALL CLASSIFICATION DISTRIBUTION */}

        <View style={styles.distributionBar}>
          {FARMER_CLASSES.map((option) =>
            classes[option] > 0 ? (
              <View
                key={option}
                style={{
                  flex: classes[option],
                  backgroundColor: CLASS_COLORS[option],
                }}
              />
            ) : null,
          )}
        </View>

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

        <View style={styles.divider} />

        {/* INDIVIDUAL CLASSIFICATION BARS */}

        {FARMER_CLASSES.map((option) => {
          const kg = classes[option];

          const share = getPercentage(kg, totalKg);

          const width = `${share}%` as `${number}%`;

          return (
            <View key={option} style={styles.graphItem}>
              <View style={styles.graphHeading}>
                <View style={styles.classLabel}>
                  <View
                    style={[
                      styles.classIcon,
                      {
                        backgroundColor: CLASS_COLORS[option],
                      },
                    ]}
                  />

                  <BodyText size={13} weight="semibold" tone={colors.primary}>
                    Class {option}
                  </BodyText>
                </View>

                <View style={styles.graphValues}>
                  <BodyText size={13} weight="bold" tone={colors.primary}>
                    {formatKg(kg)} kg
                  </BodyText>

                  <View style={styles.percentBadge}>
                    <BodyText
                      size={11}
                      weight="semibold"
                      tone={colors.secondary}
                    >
                      {totalKg > 0 ? `${share.toFixed(1)}%` : "—"}
                    </BodyText>
                  </View>
                </View>
              </View>

              <View style={styles.track}>
                {kg > 0 && (
                  <View
                    style={[
                      styles.fill,
                      {
                        width,
                        backgroundColor: CLASS_COLORS[option],
                      },
                    ]}
                  />
                )}
              </View>
            </View>
          );
        })}

        {totalKg === 0 && (
          <View style={styles.emptyNotice}>
            <Ionicons
              name="information-circle-outline"
              size={20}
              color={colors.secondary}
            />

            <BodyText size={12} tone={colors.muted} style={styles.flexText}>
              No supplies match the filters selected on the ranking screen.
            </BodyText>
          </View>
        )}
      </Surface>

      {/* FARMER SUPPLY INFORMATION */}

      <View style={styles.listHeading}>
        <BodyText size={19} weight="bold" tone={colors.primary}>
          Farmer supply information
        </BodyText>
      </View>

      <Surface style={styles.infoCard}>
        <DetailRow label="Farmer name" value={farmerName} />

        <DetailRow label="Purchases" value={String(purchaseCount)} />

        <DetailRow label="Supply lines" value={String(lineCount)} />

        <DetailRow
          label="Latest matching purchase"
          value={summary?.latestPurchaseDate || "Not recorded"}
        />

        <DetailRow label="Total kilograms" value={`${formatKg(totalKg)} kg`} />

        <View style={styles.identityBox}>
          <BodyText size={11} weight="semibold" tone={colors.secondary}>
            Farmer ID
          </BodyText>

          <BodyText size={12} tone={colors.text} style={styles.farmerIdText}>
            {farmerId}
          </BodyText>
        </View>
      </Surface>

      {/* PURCHASE HISTORY */}

      <View style={styles.listHeading}>
        <BodyText size={19} weight="bold" tone={colors.primary}>
          Matching supply lines
        </BodyText>

        <BodyText size={12} tone={colors.muted} style={styles.listCaption}>
          Original farmer purchase records, excluding duplicate Stock-In and
          inventory entries.
        </BodyText>
      </View>

      {purchaseLines.length > 0 && (
        <View style={styles.historyCount}>
          <Ionicons name="receipt-outline" size={16} color={colors.secondary} />

          <BodyText size={12} weight="semibold" tone={colors.secondary}>
            Showing {visibleLines.length} of {purchaseLines.length} supply lines
          </BodyText>
        </View>
      )}

      {purchaseLines.length === 0 ? (
        <Surface style={styles.stateCard}>
          <View style={styles.emptyIcon}>
            <Ionicons
              name="receipt-outline"
              size={29}
              color={colors.secondary}
            />
          </View>

          <BodyText size={15} weight="bold" tone={colors.primary}>
            No matching supply lines
          </BodyText>

          <BodyText size={12} tone={colors.muted} style={styles.centerText}>
            No purchase records match the selected filters.
          </BodyText>
        </Surface>
      ) : (
        visibleLines.map((line) => (
          <Surface
            key={`${line.purchaseId}_${line.lineIndex}`}
            style={styles.lineCard}
          >
            <View style={styles.lineHeader}>
              <View style={styles.lineIcon}>
                <Ionicons
                  name="leaf-outline"
                  size={23}
                  color={colors.primary}
                />
              </View>

              <View style={styles.lineTitle}>
                <BodyText size={15} weight="bold" tone={colors.primary}>
                  {line.batchId}
                </BodyText>

                <BodyText size={11} tone={colors.muted} style={styles.lineDate}>
                  {line.purchaseDate}
                </BodyText>
              </View>

              <View style={styles.lineBadge}>
                <BodyText size={10} weight="semibold" tone={colors.secondary}>
                  Purchase
                </BodyText>
              </View>
            </View>

            <View style={styles.divider} />

            <BodyText size={11} tone={colors.muted}>
              Quantity purchased
            </BodyText>

            <BodyText
              size={24}
              weight="bold"
              tone={colors.primary}
              style={styles.lineQuantity}
            >
              {formatKg(line.quantityKg)} kg
            </BodyText>

            <View style={styles.lineAttributes}>
              <View style={styles.attribute}>
                <View
                  style={[
                    styles.legendDot,
                    {
                      backgroundColor: CLASS_COLORS[line.classification],
                    },
                  ]}
                />

                <BodyText size={12} weight="semibold" tone={colors.secondary}>
                  Class {line.classification}
                </BodyText>
              </View>

              <View style={styles.attribute}>
                <Ionicons
                  name="pricetag-outline"
                  size={15}
                  color={colors.secondary}
                />

                <BodyText size={12} weight="semibold" tone={colors.secondary}>
                  {line.silkwormCode}
                </BodyText>
              </View>
            </View>
          </Surface>
        ))
      )}

      {/* LOAD MORE PURCHASE RECORDS */}

      {visibleLines.length < purchaseLines.length && (
        <Pressable
          onPress={() => setVisibleCount((current) => current + PAGE_SIZE)}
          accessibilityRole="button"
          style={styles.loadMoreButton}
        >
          <Ionicons
            name="add-circle-outline"
            size={20}
            color={colors.primary}
          />

          <BodyText size={13} weight="semibold" tone={colors.primary}>
            Load more supply lines
          </BodyText>
        </Pressable>
      )}

      {/* BACK TO ANALYTICS */}

      <Pressable
        onPress={goBack}
        accessibilityRole="button"
        style={styles.returnButton}
      >
        <Ionicons name="arrow-back" size={18} color={colors.surface} />

        <BodyText size={14} weight="bold" tone={colors.surface}>
          Back to farmer ranking
        </BodyText>
      </Pressable>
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

  stateCard: {
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 27,
    gap: 11,
    borderRadius: 19,
  },

  centerText: {
    textAlign: "center",
    lineHeight: 19,
  },

  errorIcon: {
    height: 63,
    width: 63,
    borderRadius: 20,
    backgroundColor: "#FBECEC",
    alignItems: "center",
    justifyContent: "center",
  },

  emptyIcon: {
    height: 63,
    width: 63,
    borderRadius: 20,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },

  primaryButton: {
    minHeight: 46,
    backgroundColor: colors.primary,
    borderRadius: 11,
    paddingHorizontal: 15,
    marginTop: 9,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },

  hero: {
    backgroundColor: colors.primary,
    borderRadius: 22,
    padding: 19,
  },

  heroTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 13,
  },

  heroAvatar: {
    height: 57,
    width: 57,
    borderRadius: 17,
    backgroundColor: "#405B46",
    alignItems: "center",
    justifyContent: "center",
  },

  heroHeading: {
    flex: 1,
    minWidth: 0,
  },

  farmerName: {
    marginTop: 5,
    lineHeight: 27,
  },

  heroDivider: {
    height: 1,
    backgroundColor: "#607C67",
    marginVertical: 17,
  },

  total: {
    marginTop: 6,
  },

  heroStatsRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 17,
  },

  heroStat: {
    flex: 1,
    minWidth: 0,
    padding: 13,
    borderRadius: 13,
    backgroundColor: "#36533F",
    gap: 6,
  },

  filtersCard: {
    marginTop: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 19,
  },

  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
  },

  sectionIcon: {
    width: 43,
    height: 43,
    borderRadius: 12,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },

  sectionHeading: {
    flex: 1,
    minWidth: 0,
  },

  smallDescription: {
    marginTop: 4,
    lineHeight: 18,
  },

  divider: {
    height: 1,
    backgroundColor: "#E9EFE8",
    marginVertical: 13,
  },

  periodBox: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    borderRadius: 11,
    gap: 10,
    backgroundColor: "#F2F6F0",
  },

  periodContent: {
    flex: 1,
  },

  periodText: {
    marginTop: 4,
    lineHeight: 19,
  },

  filterTiles: {
    marginTop: 11,
    flexDirection: "row",
    gap: 9,
  },

  filterTile: {
    flex: 1,
    minWidth: 0,
    padding: 12,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: "#F8FAF7",
    gap: 6,
  },

  warningBox: {
    marginTop: 14,
    padding: 13,
    backgroundColor: "#F5F0E7",
    borderWidth: 1,
    borderColor: "#E6DCCE",
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },

  flexText: {
    flex: 1,
    lineHeight: 18,
  },

  graphCard: {
    marginTop: 17,
    padding: 17,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: colors.border,
  },

  distributionBar: {
    height: 26,
    borderRadius: 9,
    backgroundColor: "#EDF2EB",
    overflow: "hidden",
    flexDirection: "row",
  },

  legendRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginTop: 13,
    gap: 12,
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

  graphItem: {
    marginTop: 8,
    marginBottom: 15,
  },

  graphHeading: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 7,
    marginBottom: 9,
  },

  classLabel: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },

  classIcon: {
    width: 13,
    height: 13,
    borderRadius: 4,
  },

  graphValues: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },

  percentBadge: {
    backgroundColor: "#EEF3EB",
    borderRadius: 7,
    minWidth: 53,
    paddingHorizontal: 6,
    paddingVertical: 5,
    alignItems: "center",
  },

  track: {
    height: 18,
    backgroundColor: "#EDF2EB",
    borderRadius: 6,
    overflow: "hidden",
  },

  fill: {
    height: "100%",
    borderRadius: 6,
  },

  emptyNotice: {
    backgroundColor: "#F0F5EE",
    borderRadius: 10,
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    gap: 8,
  },

  listHeading: {
    marginTop: 26,
    marginBottom: 13,
  },

  infoCard: {
    paddingHorizontal: 16,
    paddingBottom: 16,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: colors.border,
  },

  infoRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#E9EFE8",
  },

  infoLabel: {
    flex: 1,
    lineHeight: 18,
  },

  infoValue: {
    flex: 1.2,
    textAlign: "right",
    lineHeight: 19,
  },

  identityBox: {
    marginTop: 13,
    backgroundColor: "#F2F6F0",
    borderRadius: 10,
    padding: 12,
  },

  farmerIdText: {
    marginTop: 5,
    lineHeight: 18,
  },

  listCaption: {
    marginTop: 6,
    lineHeight: 19,
  },

  historyCount: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginBottom: 12,
  },

  lineCard: {
    padding: 16,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 12,
    elevation: 1,
  },

  lineHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  lineIcon: {
    width: 44,
    height: 44,
    borderRadius: 13,
    backgroundColor: "#E5EFE3",
    alignItems: "center",
    justifyContent: "center",
  },

  lineTitle: {
    flex: 1,
    minWidth: 0,
  },

  lineDate: {
    marginTop: 4,
  },

  lineBadge: {
    borderRadius: 8,
    backgroundColor: "#EAF3E8",
    borderWidth: 1,
    borderColor: "#D9E8D6",
    paddingHorizontal: 8,
    paddingVertical: 6,
  },

  lineQuantity: {
    marginTop: 4,
  },

  lineAttributes: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 13,
  },

  attribute: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F1F5EF",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 6,
  },

  loadMoreButton: {
    minHeight: 49,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.primarySoft,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },

  returnButton: {
    marginTop: 19,
    marginBottom: 12,
    minHeight: 51,
    backgroundColor: colors.primary,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
});

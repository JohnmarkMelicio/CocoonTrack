import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useEffect, useMemo, useState, type ComponentProps } from "react";

import {
  ActivityIndicator,
  AppState,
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
  subscribeToAnalyticsPurchases,
  type AnalyticsFilters,
  type AnalyticsPurchase,
  type FarmerSupplySummary,
} from "@/features/farmer-analytics/farmerAnalyticsService";

import {
  FARMER_MONTH_NAMES,
  availableFarmerYears,
  buildFarmerPeriodReport,
  currentFarmerPeriod,
  farmerToday,
  type FarmerPeriodReport,
  type FarmerReportingPeriod,
} from "@/features/farmer-analytics/farmerReportingService";

import { colors, radius } from "@/theme/tokens";

const CHART_HEIGHT = 148;
const PAGE_SIZE = 10;

type Mode = FarmerReportingPeriod["mode"];
type ReportView = "Graphs" | "Supply Report" | "Records";
type Dropdown = "year" | "month";

function kg(value: number): string {
  return `${value.toFixed(3)} kg`;
}

// Preserve the existing farmer details route.
function openFarmer(farmerId: string, filters: AnalyticsFilters) {
  router.push({
    pathname: "/farmer-analytics/[farmerId]",
    params: {
      farmerId,
      from: filters.dateFrom,
      to: filters.dateTo,
      grade: filters.classification,
      code: filters.silkwormCode,
    },
  });
}

// ==========================================
// REUSABLE FILTER BUTTON
// ==========================================

function Choice({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={[styles.chip, active && styles.activeChip]}
    >
      <BodyText
        size={12}
        weight="semibold"
        tone={active ? colors.surface : colors.secondary}
      >
        {label}
      </BodyText>
    </Pressable>
  );
}

// ==========================================
// REPORTING DROPDOWN
// ==========================================

function PeriodDropdown({
  label,
  value,
  options,
  expanded,
  onToggle,
  onSelect,
}: {
  label: string;
  value: number;
  options: { value: number; label: string }[];
  expanded: boolean;
  onToggle: () => void;
  onSelect: (value: number) => void;
}) {
  return (
    <View style={styles.dropdownColumn}>
      <BodyText size={12} weight="semibold" tone={colors.primary}>
        {label}
      </BodyText>

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={onToggle}
        style={styles.dropdown}
      >
        <BodyText size={12} tone={colors.primary} weight="semibold">
          {options.find((item) => item.value === value)?.label ?? String(value)}
        </BodyText>

        <Ionicons
          name={expanded ? "chevron-up" : "chevron-down"}
          size={17}
          color={colors.secondary}
        />
      </Pressable>

      {expanded && (
        <View style={styles.dropdownList}>
          <ScrollView nestedScrollEnabled style={{ maxHeight: 220 }}>
            {options.map((item) => (
              <Pressable
                key={item.value}
                accessibilityRole="button"
                accessibilityState={{
                  selected: item.value === value,
                }}
                onPress={() => onSelect(item.value)}
                style={[
                  styles.dropdownOption,
                  item.value === value && styles.selectedColumn,
                ]}
              >
                <BodyText size={12} tone={colors.primary}>
                  {item.label}
                </BodyText>

                {item.value === value && (
                  <Ionicons
                    name="checkmark"
                    size={16}
                    color={colors.secondary}
                  />
                )}
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}
    </View>
  );
}

// ==========================================
// SUMMARY CARD
// ==========================================

function StatCard({
  title,
  value,
  icon,
}: {
  title: string;
  value: string;
  icon: ComponentProps<typeof Ionicons>["name"];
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
        For selected filters
      </BodyText>
    </Surface>
  );
}

// ==========================================
// SHARED CLASSIFICATION LEGEND
// ==========================================

function Legend() {
  return (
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
  );
}

// ==========================================
// EXISTING STACKED FARMER RANKING GRAPH
// ==========================================

// Preserve the original stacked ranking and
// individual farmer details navigation.
function FarmerChart({
  farmers,
  filters,
}: {
  farmers: FarmerSupplySummary[];
  filters: AnalyticsFilters;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const selected =
    farmers.find((farmer) => farmer.farmerId === selectedId) ?? farmers[0];

  const maximum = farmers.reduce(
    (max, farmer) => Math.max(max, farmer.totalKg),
    0,
  );

  return (
    <Surface style={styles.chartCard}>
      <View style={styles.chartHeading}>
        <BodyText size={13} weight="semibold" tone={colors.primary}>
          Farmer supply (kg)
        </BodyText>

        <Ionicons name="bar-chart-outline" size={19} color={colors.secondary} />
      </View>

      <Legend />

      <BodyText size={10} tone={colors.muted} style={styles.scaleLabel}>
        {maximum > 0
          ? `Highest plotted value: ${kg(maximum)}`
          : "No farmer supplies in this selection"}
      </BodyText>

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
            const active = farmer.farmerId === selected?.farmerId;

            return (
              <Pressable
                key={farmer.farmerId}
                onPress={() => setSelectedId(farmer.farmerId)}
                accessibilityRole="button"
                accessibilityLabel={`View classification for ${farmer.farmerName}`}
                accessibilityState={{ selected: active }}
                style={[styles.farmerColumn, active && styles.selectedColumn]}
              >
                <View style={styles.barArea}>
                  <View
                    style={[
                      styles.stackedBar,
                      {
                        height:
                          maximum > 0 && farmer.totalKg > 0
                            ? Math.max(
                                4,
                                Math.round(
                                  (farmer.totalKg / maximum) * CHART_HEIGHT,
                                ),
                              )
                            : 0,
                      },
                    ]}
                  >
                    {FARMER_CLASSES.map((item) =>
                      farmer.classificationKg[item] > 0 ? (
                        <View
                          key={item}
                          style={{
                            flex: farmer.classificationKg[item],
                            backgroundColor: CLASS_COLORS[item],
                          }}
                        />
                      ) : null,
                    )}
                  </View>
                </View>

                <BodyText
                  size={10}
                  tone={active ? colors.primary : colors.muted}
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
            onPress={() => openFarmer(selected.farmerId, filters)}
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

// ==========================================
// NEW MONTHLY / ANNUAL SUPPLY TREND
// ==========================================

function SupplyTrend({ report }: { report: FarmerPeriodReport }) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const available = report.buckets.filter((bucket) => bucket.totals !== null);

  const selected =
    report.buckets.find((bucket) => bucket.key === selectedKey) ??
    available[available.length - 1];

  const maximum = available.reduce(
    (max, bucket) => Math.max(max, bucket.totals?.totalKg ?? 0),
    0,
  );

  return (
    <Surface style={styles.chartCard}>
      <View style={styles.chartHeading}>
        <BodyText size={13} weight="semibold" tone={colors.primary}>
          Cocoon supply (kg)
        </BodyText>

        <Ionicons name="bar-chart-outline" size={19} color={colors.secondary} />
      </View>

      <Legend />

      <BodyText size={10} tone={colors.muted} style={styles.scaleLabel}>
        {maximum > 0
          ? `Highest plotted value: ${kg(maximum)}`
          : "No matching supply recorded"}
      </BodyText>

      {report.buckets.length === 0 ? (
        <View style={styles.emptyChart}>
          <BodyText size={12} tone={colors.muted}>
            No matching purchases in this range.
          </BodyText>
        </View>
      ) : (
        <ScrollView
          horizontal
          nestedScrollEnabled
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chartScrollContent}
        >
          {report.buckets.map((bucket) => {
            const total = bucket.totals?.totalKg ?? 0;
            const active = selected?.key === bucket.key;

            return (
              <Pressable
                key={bucket.key}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`${bucket.label}: ${
                  bucket.totals ? kg(total) : "future"
                }`}
                onPress={() => setSelectedKey(bucket.key)}
                style={[styles.farmerColumn, active && styles.selectedColumn]}
              >
                <View style={styles.barArea}>
                  {bucket.totals && total > 0 && maximum > 0 && (
                    <View
                      style={[
                        styles.stackedBar,
                        {
                          height: Math.max(
                            4,
                            Math.round((total / maximum) * CHART_HEIGHT),
                          ),
                        },
                      ]}
                    >
                      {FARMER_CLASSES.map((item) => {
                        const amount =
                          bucket.totals?.classificationKg[item] ?? 0;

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
                  )}
                </View>

                <BodyText
                  size={10}
                  tone={colors.muted}
                  style={styles.farmerAxisLabel}
                >
                  {bucket.label}
                </BodyText>

                {bucket.status === "future" && (
                  <BodyText size={9} tone={colors.muted}>
                    Future
                  </BodyText>
                )}
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      {selected && (
        <View style={styles.selectedDetails}>
          <BodyText size={12} weight="semibold" tone={colors.primary}>
            {selected.label}
            {selected.status === "in-progress" ? " · To date" : ""}
          </BodyText>

          {selected.totals ? (
            <>
              <BodyText size={12} tone={colors.secondary}>
                Supply: {kg(selected.totals.totalKg)}
              </BodyText>

              {FARMER_CLASSES.map((item) => (
                <BodyText key={item} size={12} tone={colors.secondary}>
                  Class {item}: {kg(selected.totals!.classificationKg[item])}
                </BodyText>
              ))}

              <BodyText size={11} tone={colors.muted}>
                {selected.totals.purchaseCount} purchases ·{" "}
                {selected.totals.farmerCount} farmers
              </BodyText>
            </>
          ) : (
            <BodyText size={12} tone={colors.muted}>
              Future period — not yet available.
            </BodyText>
          )}
        </View>
      )}

      <BodyText size={11} tone={colors.muted} style={styles.chartHint}>
        {report.activeMonthsOnly
          ? "Custom range shows only months with matching purchases. "
          : ""}
        Scroll and tap a period to see exact quantities.
      </BodyText>
    </Surface>
  );
}

// ==========================================
// REUSABLE REPORT QUANTITY ROW
// ==========================================

function AmountRow({ label, amount }: { label: string; amount: number }) {
  return (
    <View style={styles.amountRow}>
      <BodyText size={12} tone={colors.muted} style={{ flex: 1 }}>
        {label}
      </BodyText>

      <BodyText size={12} weight="semibold" tone={colors.primary}>
        {kg(amount)}
      </BodyText>
    </View>
  );
}

// ==========================================
// MONTHLY AND ANNUAL FARMER SUPPLY REPORT
// ==========================================

function SupplyReport({ report }: { report: FarmerPeriodReport }) {
  const [limit, setLimit] = useState(PAGE_SIZE);

  const totals = report.totals;

  return (
    <>
      {/* Classification quantities */}
      <Surface style={styles.reportCard}>
        <BodyText size={14} weight="semibold" tone={colors.primary}>
          Classification breakdown
        </BodyText>

        {FARMER_CLASSES.map((item) => (
          <AmountRow
            key={item}
            label={`Class ${item}`}
            amount={totals.classificationKg[item]}
          />
        ))}

        <AmountRow label="Total supply" amount={totals.totalKg} />
      </Surface>

      {/* Silkworm Code quantities */}
      <Surface style={styles.reportCard}>
        <BodyText size={14} weight="semibold" tone={colors.primary}>
          Silkworm Code breakdown
        </BodyText>

        {FARMER_SILKWORM_CODES.filter(
          (item) =>
            report.filters.silkwormCode === "All" ||
            item === report.filters.silkwormCode,
        ).map((item) => (
          <AmountRow key={item} label={item} amount={totals.silkwormKg[item]} />
        ))}
      </Surface>

      {/* Weekly or monthly supply breakdown */}
      <Surface style={styles.reportCard}>
        <BodyText size={14} weight="semibold" tone={colors.primary}>
          Supply by period
        </BodyText>

        <BodyText size={11} tone={colors.muted}>
          Farmer counts are unique within each row. Annual totals count each
          farmer once.
        </BodyText>

        <ScrollView
          horizontal
          nestedScrollEnabled
          showsHorizontalScrollIndicator
        >
          <View>
            <View style={[styles.tableRow, styles.tableHeader]}>
              {[
                "Period",
                "Supply (kg)",
                "Farmers",
                "Purchases",
                "Batch lines",
              ].map((item) => (
                <BodyText
                  key={item}
                  size={11}
                  weight="semibold"
                  tone={colors.primary}
                  style={styles.cell}
                >
                  {item}
                </BodyText>
              ))}
            </View>

            {report.buckets.map((bucket) => (
              <View key={bucket.key} style={styles.tableRow}>
                <BodyText size={11} tone={colors.primary} style={styles.cell}>
                  {bucket.label}
                  {bucket.status === "in-progress" ? " *" : ""}
                </BodyText>

                {(bucket.totals
                  ? [
                      bucket.totals.totalKg.toFixed(3),
                      bucket.totals.farmerCount,
                      bucket.totals.purchaseCount,
                      bucket.totals.lineCount,
                    ]
                  : ["—", "—", "—", "—"]
                ).map((value, i) => (
                  <BodyText
                    key={i}
                    size={11}
                    tone={colors.text}
                    style={styles.cell}
                  >
                    {value}
                  </BodyText>
                ))}
              </View>
            ))}

            <View style={[styles.tableRow, styles.tableHeader]}>
              {[
                "Total",
                totals.totalKg.toFixed(3),
                totals.farmerCount,
                totals.purchaseCount,
                totals.lineCount,
              ].map((value, i) => (
                <BodyText
                  key={i}
                  size={11}
                  weight="semibold"
                  tone={colors.primary}
                  style={styles.cell}
                >
                  {value}
                </BodyText>
              ))}
            </View>
          </View>
        </ScrollView>

        <BodyText size={10} tone={colors.muted}>
          * To date. — Future period.{" "}
          {report.activeMonthsOnly
            ? "Custom range shows matching months only."
            : ""}
        </BodyText>
      </Surface>

      {/* Individual farmer supply totals */}
      <Surface style={styles.reportCard}>
        <BodyText size={14} weight="semibold" tone={colors.primary}>
          Farmer breakdown
        </BodyText>

        {report.farmers.length === 0 && (
          <BodyText size={12} tone={colors.muted}>
            No matching farmers.
          </BodyText>
        )}

        {report.farmers.slice(0, limit).map((farmer, index) => (
          <Pressable
            key={farmer.farmerId}
            accessibilityRole="button"
            onPress={() => openFarmer(farmer.farmerId, report.filters)}
            style={styles.recordLine}
          >
            <View style={styles.amountRow}>
              <BodyText
                size={12}
                weight="semibold"
                tone={colors.primary}
                style={{ flex: 1 }}
              >
                {index + 1}. {farmer.farmerName}
              </BodyText>

              <BodyText size={12} weight="bold" tone={colors.primary}>
                {kg(farmer.totalKg)}
              </BodyText>
            </View>

            <BodyText size={11} tone={colors.muted}>
              {farmer.farmerId} · {farmer.purchaseCount} purchases ·{" "}
              {farmer.lineCount} batch lines
            </BodyText>

            <BodyText size={11} tone={colors.secondary}>
              View farmer details
            </BodyText>
          </Pressable>
        ))}

        <LoadMore
          count={report.farmers.length}
          limit={limit}
          onPress={() => setLimit((value) => value + PAGE_SIZE)}
        />
      </Surface>
    </>
  );
}

// ==========================================
// CLIENT-SIDE DISPLAY LIMIT
// ==========================================

// Does not change Firestore queries.
// Displays additional already-loaded records.
function LoadMore({
  count,
  limit,
  onPress,
}: {
  count: number;
  limit: number;
  onPress: () => void;
}) {
  return (
    <View style={styles.loadArea}>
      <BodyText size={11} tone={colors.muted}>
        Showing {Math.min(count, limit)} of {count}
      </BodyText>

      {count > limit && (
        <Pressable
          accessibilityRole="button"
          onPress={onPress}
          style={styles.loadButton}
        >
          <BodyText size={12} weight="semibold" tone={colors.primary}>
            Load 10 more
          </BodyText>
        </Pressable>
      )}
    </View>
  );
}

// ==========================================
// MONTHLY AND ANNUAL PURCHASE RECORDS
// ==========================================

function PurchaseRecords({ report }: { report: FarmerPeriodReport }) {
  const [limit, setLimit] = useState(PAGE_SIZE);

  return (
    <>
      {report.records.length === 0 && (
        <Surface style={styles.reportCard}>
          <BodyText size={12} tone={colors.muted}>
            No purchases match these filters.
          </BodyText>
        </Surface>
      )}

      {report.records.slice(0, limit).map((purchase) => (
        <Surface key={purchase.id} style={styles.reportCard}>
          <View style={styles.amountRow}>
            <BodyText
              size={14}
              weight="semibold"
              tone={colors.primary}
              style={{ flex: 1 }}
            >
              {purchase.farmerName}
            </BodyText>

            <Ionicons
              name="receipt-outline"
              size={20}
              color={colors.secondary}
            />
          </View>

          <BodyText size={11} tone={colors.muted}>
            {purchase.farmerId} · {purchase.purchaseDate}
          </BodyText>

          <BodyText size={10} tone={colors.muted}>
            Purchase ID: {purchase.id}
          </BodyText>

          {/* Preserve original purchase grouping */}
          {purchase.lines.map((line) => (
            <View key={line.lineIndex} style={styles.recordLine}>
              <View style={styles.amountRow}>
                <BodyText
                  size={12}
                  weight="semibold"
                  tone={colors.primary}
                  style={{ flex: 1 }}
                >
                  {line.batchId}
                </BodyText>

                <BodyText size={12} weight="semibold" tone={colors.primary}>
                  {kg(line.quantityKg)}
                </BodyText>
              </View>

              <BodyText size={11} tone={colors.muted}>
                Class {line.classification} · {line.silkwormCode}
              </BodyText>
            </View>
          ))}

          <AmountRow label="Matching supply" amount={purchase.totalKg} />

          <BodyText size={11} tone={colors.muted}>
            {purchase.lines.length} of {purchase.originalLineCount} purchase
            lines shown
          </BodyText>

          <Pressable
            accessibilityRole="button"
            onPress={() => openFarmer(purchase.farmerId, report.filters)}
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
        </Surface>
      ))}

      <LoadMore
        count={report.records.length}
        limit={limit}
        onPress={() => setLimit((value) => value + PAGE_SIZE)}
      />
    </>
  );
}

// ==========================================
// MAIN FARMER ANALYTICS REPORT SECTION
// ==========================================

export default function FarmerAnalyticsReportSection() {
  const [purchases, setPurchases] = useState<AnalyticsPurchase[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [invalidCount, setInvalidCount] = useState(0);

  // Philippine calendar reporting cutoff.
  const [now, setNow] = useState(Date.now);

  const current = currentFarmerPeriod(now);

  const [mode, setMode] = useState<Mode>("monthly");

  const [selectedYear, setSelectedYear] = useState(current.year);

  const [selectedMonth, setSelectedMonth] = useState(current.month);

  const [dropdown, setDropdown] = useState<Dropdown | null>(null);

  const [view, setView] = useState<ReportView>("Graphs");

  // Retain the existing custom date and farmer filters.
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [farmerSearch, setFarmerSearch] = useState("");

  const [classification, setClassification] = useState<CocoonClass | "All">(
    "All",
  );

  const [silkwormCode, setSilkwormCode] = useState<SilkwormCode | "All">("All");

  // Same Firestore listener.
  // No new writes or collections.
  useEffect(() => {
    return subscribeToAnalyticsPurchases(
      (items, excluded) => {
        setPurchases(items);
        setInvalidCount(excluded);
        setNow(Date.now());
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

  // Refresh the reporting cutoff.
  // Preserve the user's selected historical period.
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
  // AVAILABLE REPORTING YEARS AND MONTHS
  // ========================================

  const years = useMemo(
    () => availableFarmerYears(purchases, now),
    [purchases, now],
  );

  const year = years.includes(selectedYear) ? selectedYear : current.year;

  const monthLimit = year === current.year ? current.month : 12;

  const month = Math.min(selectedMonth, monthLimit);

  const period = useMemo<FarmerReportingPeriod>(
    () =>
      mode === "custom"
        ? { mode, dateFrom, dateTo }
        : mode === "annual"
          ? { mode, year }
          : { mode, year, month },
    [mode, year, month, dateFrom, dateTo],
  );

  // All graphs, records and summaries share
  // the same filtered report results.
  const report = useMemo(
    () =>
      buildFarmerPeriodReport(
        purchases,
        period,
        {
          classification,
          silkwormCode,
          farmerSearch,
        },
        now,
      ),
    [purchases, period, classification, silkwormCode, farmerSearch, now],
  );

  // Remount detail views when filters change.
  // Snapshot refreshes do not reset the
  // user's expanded display limit.
  const filterKey = JSON.stringify([
    mode,
    year,
    month,
    dateFrom,
    dateTo,
    farmerSearch,
    classification,
    silkwormCode,
  ]);

  function toggleDropdown(field: Dropdown) {
    setDropdown((previous) => (previous === field ? null : field));
  }

  function clearFilters() {
    setMode("monthly");

    setSelectedYear(current.year);
    setSelectedMonth(current.month);

    setDateFrom("");
    setDateTo("");
    setFarmerSearch("");

    setClassification("All");
    setSilkwormCode("All");

    setDropdown(null);
  }

  // ========================================
  // EXISTING LOADING AND ERROR STATES
  // ========================================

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
      {/* ===================================
          REPORTING PERIOD
          =================================== */}

      <View style={styles.section}>
        <SectionHeading
          title="Reporting period"
          caption="Farmer purchases by Philippine calendar date"
        />

        <Surface style={styles.filterCard}>
          <View style={styles.chipRow}>
            {(["monthly", "annual", "custom"] as const).map((item) => (
              <Choice
                key={item}
                label={
                  item === "monthly"
                    ? "Monthly"
                    : item === "annual"
                      ? "Annual"
                      : "Custom"
                }
                active={mode === item}
                onPress={() => {
                  setMode(item);
                  setDropdown(null);
                }}
              />
            ))}
          </View>

          {mode === "custom" ? (
            <>
              {/* Existing manual date range */}
              <BodyText
                size={12}
                weight="semibold"
                tone={colors.primary}
                style={styles.codeHeading}
              >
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

              <BodyText size={11} tone={colors.muted}>
                Blank From includes all earlier dates. Blank To means today (
                {farmerToday(now)}).
              </BodyText>
            </>
          ) : (
            <View style={styles.dropdownRow}>
              <PeriodDropdown
                label="Year"
                value={year}
                options={years.map((item) => ({
                  value: item,
                  label: String(item),
                }))}
                expanded={dropdown === "year"}
                onToggle={() => toggleDropdown("year")}
                onSelect={(item) => {
                  setSelectedYear(item);

                  setSelectedMonth((previous) =>
                    Math.min(
                      previous,
                      item === current.year ? current.month : 12,
                    ),
                  );

                  setDropdown(null);
                }}
              />

              {mode === "monthly" && (
                <PeriodDropdown
                  label="Month"
                  value={month}
                  options={FARMER_MONTH_NAMES.slice(0, monthLimit).map(
                    (label, i) => ({
                      label,
                      value: i + 1,
                    }),
                  )}
                  expanded={dropdown === "month"}
                  onToggle={() => toggleDropdown("month")}
                  onSelect={(item) => {
                    setSelectedMonth(item);
                    setDropdown(null);
                  }}
                />
              )}
            </View>
          )}

          {report ? (
            <BodyText size={11} tone={colors.muted} style={styles.scaleLabel}>
              {report.label}
              {report.toDate ? " · To date" : ""}
            </BodyText>
          ) : (
            <BodyText size={11} tone={colors.danger} style={styles.scaleLabel}>
              Use valid YYYY-MM-DD dates, with From no later than To or today.
            </BodyText>
          )}
        </Surface>
      </View>

      {/* ===================================
          EXISTING FARMER FILTERS
          =================================== */}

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
            Cocoon classification
          </BodyText>

          <View style={styles.chipRow}>
            {(["All", ...FARMER_CLASSES] as const).map((item) => (
              <Choice
                key={item}
                label={item === "All" ? "All" : `Class ${item}`}
                active={classification === item}
                onPress={() => setClassification(item)}
              />
            ))}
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
            {(["All", ...FARMER_SILKWORM_CODES] as const).map((item) => (
              <Choice
                key={item}
                label={item}
                active={silkwormCode === item}
                onPress={() => setSilkwormCode(item)}
              />
            ))}
          </ScrollView>
        </Surface>
      </View>

      {/* ===================================
          DATA QUALITY WARNINGS
          =================================== */}

      {invalidCount > 0 && (
        <BodyText size={11} tone={colors.danger} style={styles.warning}>
          {invalidCount} invalid purchase record(s) excluded across loaded
          records. Totals may be incomplete.
        </BodyText>
      )}

      {!!report?.futurePurchaseCount && (
        <BodyText size={11} tone={colors.danger} style={styles.warning}>
          {report.futurePurchaseCount} future-dated purchase record(s) excluded
          across loaded records.
        </BodyText>
      )}

      {/* Do not display misleading zero totals
          when the custom dates are invalid. */}
      {report && (
        <>
          {/* =================================
              FARMER SUPPLY SUMMARY
              ================================= */}

          <View style={styles.section}>
            <SectionHeading
              title="Farmer supply summary"
              caption={`${report.label}${
                report.toDate ? " · To date" : ""
              } · Genuine purchases only`}
            />

            <View style={styles.statsRow}>
              <StatCard
                title="Cocoon supply"
                value={kg(report.totals.totalKg)}
                icon="leaf-outline"
              />

              <StatCard
                title="Supplying farmers"
                value={String(report.totals.farmerCount)}
                icon="people-outline"
              />
            </View>

            <View style={[styles.statsRow, { marginTop: 10 }]}>
              <StatCard
                title="Purchase records"
                value={String(report.totals.purchaseCount)}
                icon="receipt-outline"
              />

              <StatCard
                title="Purchased batch lines"
                value={String(report.totals.lineCount)}
                icon="cube-outline"
              />
            </View>
          </View>

          {/* =================================
              FARMER REPORT VIEW SELECTOR
              ================================= */}

          <View style={[styles.chipRow, { marginTop: 24 }]}>
            {(["Graphs", "Supply Report", "Records"] as const).map((item) => (
              <Choice
                key={item}
                label={item}
                active={view === item}
                onPress={() => setView(item)}
              />
            ))}
          </View>

          {/* =================================
              GRAPHS
              ================================= */}

          {view === "Graphs" && (
            <>
              {/* New supply trend graph */}
              <View style={styles.section}>
                <SectionHeading
                  title={
                    mode === "monthly"
                      ? "Monthly farmer supply trend"
                      : mode === "annual"
                        ? "Annual farmer supply trend"
                        : "Custom farmer supply trend"
                  }
                  caption={
                    mode === "monthly"
                      ? "Supply by date range within the month"
                      : mode === "annual"
                        ? "Supply by calendar month"
                        : "Supply by matching purchase month"
                  }
                />

                <SupplyTrend key={filterKey} report={report} />
              </View>

              {/* Original stacked ranking chart */}
              <View style={styles.section}>
                <SectionHeading
                  title="Farmer supply ranking"
                  caption="Quantity by farmer and Cocoon classification"
                />

                <FarmerChart
                  farmers={report.farmers}
                  filters={report.filters}
                />
              </View>
            </>
          )}

          {/* =================================
              MONTHLY / ANNUAL SUPPLY REPORT
              ================================= */}

          {view === "Supply Report" && (
            <View style={styles.section}>
              <SectionHeading
                title={
                  mode === "monthly"
                    ? "Monthly farmer supply report"
                    : mode === "annual"
                      ? "Annual farmer supply report"
                      : "Custom farmer supply report"
                }
                caption={report.label}
              />

              <SupplyReport key={filterKey} report={report} />
            </View>
          )}

          {/* =================================
              MONTHLY / ANNUAL PURCHASE RECORDS
              ================================= */}

          {view === "Records" && (
            <View style={styles.section}>
              <SectionHeading
                title="Farmer purchase records"
                caption={`${report.label} · Matching purchase lines only`}
              />

              <PurchaseRecords key={filterKey} report={report} />
            </View>
          )}
        </>
      )}

      {/* Existing data counting explanation */}
      <View style={styles.footerNote}>
        <Ionicons
          name="information-circle-outline"
          size={17}
          color={colors.secondary}
        />

        <BodyText size={11} tone={colors.secondary} style={styles.footerText}>
          Farmer supply is calculated only from original Farmer Purchase lines.
          Opening Stock, general Stock-In, and Production are excluded. Purchase
          dates determine the reporting period.
        </BodyText>
      </View>
    </View>
  );
}

// ==========================================
// STYLES
// ==========================================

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
    alignItems: "flex-end",
    flexDirection: "row",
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

  // ========================================
  // NEW REPORTING DROPDOWNS
  // ========================================

  dropdownRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    marginTop: 16,
  },

  dropdownColumn: {
    flex: 1,
    minWidth: 0,
    gap: 8,
  },

  dropdown: {
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    backgroundColor: colors.surface,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  dropdownList: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    overflow: "hidden",
    backgroundColor: colors.surface,
  },

  dropdownOption: {
    minHeight: 44,
    paddingHorizontal: 10,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  // ========================================
  // FARMER SUPPLY REPORTS AND RECORDS
  // ========================================

  reportCard: {
    padding: 16,
    gap: 9,
    marginBottom: 12,
  },

  amountRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },

  recordLine: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingVertical: 10,
    gap: 5,
  },

  tableRow: {
    flexDirection: "row",
    minHeight: 42,
    alignItems: "center",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },

  tableHeader: {
    backgroundColor: colors.primarySoft,
  },

  cell: {
    width: 95,
    paddingHorizontal: 8,
    paddingVertical: 7,
    textAlign: "right",
  },

  loadArea: {
    alignItems: "center",
    gap: 8,
    paddingVertical: 8,
  },

  loadButton: {
    minHeight: 44,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 18,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    backgroundColor: colors.surface,
  },
});

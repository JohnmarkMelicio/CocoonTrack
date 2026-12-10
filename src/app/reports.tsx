import React, { useEffect, useMemo, useState } from "react";

import {
  ActivityIndicator,
  AppState,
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
  type AnalyticsProduct,
} from "@/features/analytics/analyticsService";

import {
  buildOperationsPeriod,
  currentReportingPeriod,
  type ActivityBucket,
  type PeriodActivity,
  type ReportingPeriod,
} from "@/features/analytics/operationsReportingService";

import {
  buildInventoryReports,
  type InventoryAmounts,
  type ProductInventoryReport,
} from "@/features/analytics/inventoryReportingService";

import FarmerAnalyticsReportSection from "@/features/farmer-analytics/components/FarmerAnalyticsReportSection";

import { colors, radius } from "@/theme/tokens";

type ReportsSection = "operations" | "farmers";
type DropdownField = "year" | "month";

const COCOON_BAR = "#21372A";
const SILK_BAR = "#8CA893";

const PERIODS = ["monthly", "annual"] as const;

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const PRODUCTS: AnalyticsProduct[] = ["All", "Cocoon", "Raw Silk"];

const OFFSET_MS = 8 * 60 * 60 * 1000;
const CHART_HEIGHT = 148;

// ==========================================
// REPORTING HELPERS
// ==========================================

function kg(value: number): string {
  return `${value.toFixed(3)} kg`;
}

function availableYears(data: AnalyticsData | null, currentYear: number) {
  let earliest = currentYear;

  function include(year: number) {
    if (Number.isInteger(year) && year >= 1900 && year <= currentYear) {
      earliest = Math.min(earliest, year);
    }
  }

  function includeTimestamp(ms: number | undefined) {
    if (ms !== undefined && Number.isFinite(ms) && ms > 0) {
      include(new Date(ms + OFFSET_MS).getUTCFullYear());
    }
  }

  data?.production.forEach((item) =>
    include(Number(item.productionDate.slice(0, 4))),
  );

  data?.movements.forEach((item) => includeTimestamp(item.createdAtMillis));

  data?.inventory.forEach((item) => includeTimestamp(item.createdAtMillis));

  return Array.from(
    { length: currentYear - earliest + 1 },
    (_, i) => currentYear - i,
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
        <BodyText size={12} weight="semibold" tone={colors.primary}>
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
                  item.value === value && styles.selectedMonth,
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
// EXISTING SUMMARY CARD
// ==========================================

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

// ==========================================
// EXISTING PRODUCTION AND MOVEMENT GRAPHS
// ==========================================

function PeriodActivityChart({
  buckets,
  product,
  kind,
}: {
  buckets: ActivityBucket[];
  product: AnalyticsProduct;
  kind: "production" | "movements";
}) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const production = kind === "production";

  const series: {
    label: string;
    color: string;
    field: keyof PeriodActivity;
  }[] = production
    ? [
        ...(product !== "Raw Silk"
          ? [
              {
                label: "Cocoon",
                color: COCOON_BAR,
                field: "cocoonProducedKg" as const,
              },
            ]
          : []),

        ...(product !== "Cocoon"
          ? [
              {
                label: "Raw Silk",
                color: SILK_BAR,
                field: "rawSilkProducedKg" as const,
              },
            ]
          : []),
      ]
    : [
        {
          label: "Stock-In",
          color: COCOON_BAR,
          field: "stockInKg",
        },
        {
          label: "Stock-Out",
          color: "#BDA988",
          field: "stockOutKg",
        },
      ];

  const started = buckets.filter((bucket) => bucket.activity !== null);

  const selected =
    buckets.find((bucket) => bucket.key === selectedKey) ??
    started[started.length - 1];

  const maximum = Math.max(
    0,
    ...started.flatMap((bucket) =>
      series.map((item) => bucket.activity?.[item.field] ?? 0),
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
          {production ? "Production (kg)" : "Stock movements (kg)"}
        </BodyText>

        <Ionicons name="bar-chart-outline" size={19} color={colors.secondary} />
      </View>

      <View style={styles.legendRow}>
        {series.map((item) => (
          <View key={item.field} style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: item.color }]} />

            <BodyText size={11} tone={colors.muted}>
              {item.label}
            </BodyText>
          </View>
        ))}
      </View>

      <BodyText size={10} tone={colors.muted} style={styles.scaleLabel}>
        {maximum > 0
          ? `Highest plotted value: ${kg(maximum)}`
          : "No activity recorded in this selection"}
      </BodyText>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chartScrollContent}
        nestedScrollEnabled
      >
        {buckets.map((bucket) => {
          const isSelected = bucket.key === selected?.key;

          return (
            <Pressable
              key={bucket.key}
              onPress={() => setSelectedKey(bucket.key)}
              accessibilityRole="button"
              accessibilityLabel={`${bucket.label}, ${bucket.status}`}
              accessibilityState={{
                selected: isSelected,
              }}
              style={[styles.monthColumn, isSelected && styles.selectedMonth]}
            >
              <View style={styles.barArea}>
                {bucket.activity &&
                  series.map((item) => (
                    <View
                      key={item.field}
                      style={[
                        styles.bar,
                        {
                          height: barHeight(bucket.activity?.[item.field] ?? 0),
                          backgroundColor: item.color,
                        },
                      ]}
                    />
                  ))}
              </View>

              <BodyText
                size={10}
                tone={isSelected ? colors.primary : colors.muted}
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

      {selected && (
        <View style={styles.selectedMonthDetails}>
          <BodyText size={12} weight="semibold" tone={colors.primary}>
            {selected.label}
            {selected.status === "in-progress" ? " · To date" : ""}
          </BodyText>

          {selected.activity ? (
            series.map((item) => (
              <BodyText key={item.field} size={12} tone={colors.secondary}>
                {item.label}: {kg(selected.activity![item.field])}
              </BodyText>
            ))
          ) : (
            <BodyText size={12} tone={colors.muted}>
              Future period — not yet available.
            </BodyText>
          )}
        </View>
      )}

      <BodyText size={11} tone={colors.muted} style={styles.chartHint}>
        Scroll and tap a period to see exact quantities.
      </BodyText>
    </Surface>
  );
}

// ==========================================
// NEW HISTORICAL INVENTORY REPORT
// ==========================================

const INVENTORY_FIELDS: {
  label: string;
  field: keyof InventoryAmounts;
}[] = [
  {
    label: "Beginning balance",
    field: "beginningKg",
  },
  {
    label: "Opening stock registered",
    field: "registeredKg",
  },
  {
    label: "Stock-In",
    field: "stockInKg",
  },
  {
    label: "Stock-Out",
    field: "stockOutKg",
  },
  {
    label: "Closing balance",
    field: "closingKg",
  },
];

function InventoryReportCard({
  report,
  annual,
  toDate,
}: {
  report: ProductInventoryReport;
  annual: boolean;
  toDate: boolean;
}) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const [expanded, setExpanded] = useState(false);

  const estimated = report.assumptions.length > 0;

  const available = report.buckets.filter((bucket) => bucket.amounts !== null);

  const selected =
    report.buckets.find((bucket) => bucket.key === selectedKey) ??
    available[available.length - 1];

  const maximum = Math.max(
    0,
    ...available.map((bucket) => bucket.amounts?.closingKg ?? 0),
  );

  const barColor = report.product === "Cocoon" ? COCOON_BAR : SILK_BAR;

  const closingLabel = toDate ? "Closing balance to date" : "Closing balance";

  const hasNotes = report.issues.length > 0 || estimated;

  return (
    <Surface style={styles.reportCard}>
      {/* Product heading */}
      <View style={styles.chartHeading}>
        <BodyText size={15} weight="bold" tone={colors.primary}>
          {report.product}
        </BodyText>

        <Ionicons
          name={report.product === "Cocoon" ? "leaf-outline" : "layers-outline"}
          size={21}
          color={colors.secondary}
        />
      </View>

      {/* Historical data quality indicator */}
      <BodyText size={11} tone={colors.muted} style={styles.smallCaption}>
        {!report.amounts
          ? "Historical balance unavailable"
          : estimated
            ? "Estimated from recorded history"
            : "Reconciled against loaded records"}
      </BodyText>

      {report.hasSampleData && (
        <BodyText size={11} tone={colors.muted}>
          Includes sample inventory records.
        </BodyText>
      )}

      {report.amounts ? (
        <>
          {/* Beginning, registered, incoming and outgoing */}
          {INVENTORY_FIELDS.slice(0, 4).map(({ label, field }) => (
            <View key={field} style={styles.reportAmountRow}>
              <BodyText
                size={12}
                tone={colors.muted}
                style={styles.reportAmountLabel}
              >
                {label}
              </BodyText>

              <BodyText size={13} weight="semibold" tone={colors.primary}>
                {kg(report.amounts![field])}
              </BodyText>
            </View>
          ))}

          {/* Closing balance */}
          <View style={styles.closingBox}>
            <BodyText size={12} weight="semibold" tone={colors.secondary}>
              {closingLabel}
              {estimated ? " (estimated)" : ""}
            </BodyText>

            <BodyText size={24} weight="bold" tone={colors.primary}>
              {kg(report.amounts.closingKg)}
            </BodyText>
          </View>

          {/* Historical balance graph */}
          <View style={styles.reportSubsection}>
            <BodyText size={13} weight="semibold" tone={colors.primary}>
              Inventory balance trend
              {estimated ? " (estimated)" : ""}
            </BodyText>

            <BodyText size={11} tone={colors.muted}>
              {annual
                ? "Closing balance by month"
                : "Closing balance by date range"}{" "}
              · kg
            </BodyText>

            <BodyText size={10} tone={colors.muted}>
              Highest plotted value: {kg(maximum)}
            </BodyText>

            <ScrollView
              horizontal
              nestedScrollEnabled
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chartScrollContent}
            >
              {report.buckets.map((bucket) => {
                const amount = bucket.amounts?.closingKg;

                const height =
                  amount !== undefined && amount > 0 && maximum > 0
                    ? Math.max(3, Math.round((amount / maximum) * CHART_HEIGHT))
                    : 0;

                return (
                  <Pressable
                    key={bucket.key}
                    accessibilityRole="button"
                    accessibilityLabel={`${bucket.label}: ${
                      amount === undefined ? "not available" : kg(amount)
                    }`}
                    accessibilityState={{
                      selected: selected?.key === bucket.key,
                    }}
                    onPress={() => setSelectedKey(bucket.key)}
                    style={[
                      styles.monthColumn,
                      selected?.key === bucket.key && styles.selectedMonth,
                    ]}
                  >
                    <View style={styles.barArea}>
                      {amount !== undefined && (
                        <View
                          style={[
                            styles.bar,
                            {
                              height,
                              backgroundColor: barColor,
                              width: 25,
                            },
                          ]}
                        />
                      )}
                    </View>

                    <BodyText size={10} tone={colors.muted}>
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

            {selected && (
              <View style={styles.selectedMonthDetails}>
                <BodyText size={12} weight="semibold" tone={colors.primary}>
                  {selected.label}
                  {selected.status === "in-progress" ? " · To date" : ""}
                </BodyText>

                <BodyText size={12} tone={colors.secondary}>
                  {selected.amounts
                    ? `Closing: ${kg(selected.amounts.closingKg)}`
                    : "Future period — not yet available."}
                </BodyText>
              </View>
            )}
          </View>

          {/* Weekly or monthly inventory table */}
          <View style={styles.reportSubsection}>
            <BodyText size={13} weight="semibold" tone={colors.primary}>
              {annual ? "Monthly breakdown" : "Weekly breakdown"}
              {estimated ? " (estimated)" : ""}
            </BodyText>

            <BodyText size={11} tone={colors.muted}>
              All quantities in kg. Scroll horizontally to view all columns.
            </BodyText>

            <ScrollView
              horizontal
              nestedScrollEnabled
              showsHorizontalScrollIndicator
            >
              <View>
                {/* Table header */}
                <View style={[styles.reportTableRow, styles.reportTableHeader]}>
                  {[
                    "Period",
                    "Beginning",
                    "Registered",
                    "Stock-In",
                    "Stock-Out",
                    "Closing",
                  ].map((label) => (
                    <BodyText
                      key={label}
                      size={11}
                      weight="semibold"
                      tone={colors.primary}
                      style={styles.reportCell}
                    >
                      {label}
                    </BodyText>
                  ))}
                </View>

                {/* Table period rows */}
                {report.buckets.map((bucket) => (
                  <View key={bucket.key} style={styles.reportTableRow}>
                    <BodyText
                      size={11}
                      tone={colors.primary}
                      style={styles.reportCell}
                    >
                      {bucket.label}
                      {bucket.status === "in-progress" ? " *" : ""}
                    </BodyText>

                    {INVENTORY_FIELDS.map(({ field }) => (
                      <BodyText
                        key={field}
                        size={11}
                        tone={colors.text}
                        style={styles.reportCell}
                      >
                        {bucket.amounts
                          ? bucket.amounts[field].toFixed(3)
                          : "—"}
                      </BodyText>
                    ))}
                  </View>
                ))}

                {/* Full-period totals */}
                <View style={[styles.reportTableRow, styles.reportTableHeader]}>
                  <BodyText
                    size={11}
                    weight="semibold"
                    tone={colors.primary}
                    style={styles.reportCell}
                  >
                    Total
                  </BodyText>

                  {INVENTORY_FIELDS.map(({ field }) => (
                    <BodyText
                      key={field}
                      size={11}
                      weight="semibold"
                      tone={colors.primary}
                      style={styles.reportCell}
                    >
                      {report.amounts![field].toFixed(3)}
                    </BodyText>
                  ))}
                </View>
              </View>
            </ScrollView>

            <BodyText size={10} tone={colors.muted}>
              * In progress. — Not yet available. Closing balances are not added
              together.
            </BodyText>
          </View>
        </>
      ) : (
        // Never display partial historical totals
        // when the movement history is inconsistent.
        <BodyText size={12} tone={colors.danger} style={styles.smallCaption}>
          The complete historical balance cannot be reconstructed from the
          loaded records. No partial balance is shown.
        </BodyText>
      )}

      {/* Expandable reconciliation issues and assumptions */}
      {hasNotes && (
        <View style={styles.reportSubsection}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded }}
            onPress={() => setExpanded((previous) => !previous)}
            style={styles.chartHeading}
          >
            <BodyText
              size={12}
              weight="semibold"
              tone={report.issues.length ? colors.danger : colors.secondary}
            >
              {report.issues.length} history issue(s) ·{" "}
              {report.assumptions.length} assumption(s)
            </BodyText>

            <Ionicons
              name={expanded ? "chevron-up" : "chevron-down"}
              size={17}
              color={colors.secondary}
            />
          </Pressable>

          {expanded &&
            [
              ...report.issues.map((message) => ({
                message,
                issue: true,
              })),

              ...report.assumptions.map((message) => ({
                message,
                issue: false,
              })),
            ].map(({ message, issue }, i) => (
              <BodyText
                key={i}
                size={11}
                tone={issue ? colors.danger : colors.muted}
              >
                {message}
              </BodyText>
            ))}
        </View>
      )}
    </Surface>
  );
}

// ==========================================
// HISTORICAL INVENTORY SECTION
// ==========================================

function HistoricalInventorySection({
  data,
  period,
  product,
  now,
  periodLabel,
  toDate,
}: {
  data: AnalyticsData;
  period: ReportingPeriod;
  product: AnalyticsProduct;
  now: number;
  periodLabel: string;
  toDate: boolean;
}) {
  // Read-only calculations using the existing
  // inventory, production and movement subscription.
  const reports = useMemo(
    () => buildInventoryReports(data, period, now),
    [data, period, now],
  );

  return (
    <View style={styles.section}>
      <SectionHeading
        title={
          period.mode === "monthly"
            ? "Monthly inventory report"
            : "Annual inventory report"
        }
        caption={`${periodLabel}${
          toDate ? " · To date" : ""
        } · Historical balances`}
      />

      {reports
        .filter((report) => product === "All" || report.product === product)
        .map((report) => (
          <InventoryReportCard
            key={report.product}
            report={report}
            annual={period.mode === "annual"}
            toDate={toDate}
          />
        ))}

      <BodyText size={11} tone={colors.muted} style={styles.smallCaption}>
        Balances are reconstructed from loaded inventory and movement records,
        not certified historical snapshots. Missing or inconsistent history may
        make balances unavailable. Opening stock is counted when registered;
        production receipts and farmer purchases are counted only through their
        Stock-In movements.
      </BodyText>
    </View>
  );
}

// ==========================================
// MAIN REPORTS SCREEN
// ==========================================

export default function ReportsScreen() {
  const [data, setData] = useState<AnalyticsData | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [now, setNow] = useState(Date.now);

  const current = currentReportingPeriod(now);

  const currentYear = current.year;

  const currentMonth = current.mode === "monthly" ? current.month : 1;

  const [mode, setMode] = useState<ReportingPeriod["mode"]>("monthly");

  const [selectedYear, setSelectedYear] = useState(currentYear);

  const [selectedMonth, setSelectedMonth] = useState(currentMonth);

  const [openDropdown, setOpenDropdown] = useState<DropdownField | null>(null);

  // Refresh the reporting cutoff without changing
  // the user's selected reporting period.
  useEffect(() => {
    const refresh = () => setNow(Date.now());

    const timer = setInterval(refresh, 30_000);

    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        refresh();
      }
    });

    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, []);

  const [product, setProduct] = useState<AnalyticsProduct>("All");

  const [section, setSection] = useState<ReportsSection>("operations");

  // Existing Firestore subscription.
  useEffect(() => {
    const unsubscribe = subscribeToAnalyticsData(
      (nextData) => {
        setData(nextData);
        setNow(Date.now());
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

  // ========================================
  // REPORTING PERIOD
  // ========================================

  const years = useMemo(
    () => availableYears(data, currentYear),
    [data, currentYear],
  );

  const year = years.includes(selectedYear) ? selectedYear : currentYear;

  const monthLimit = year === currentYear ? currentMonth : 12;

  const month = Math.min(selectedMonth, monthLimit);

  const period = useMemo<ReportingPeriod>(
    () => (mode === "monthly" ? { mode, year, month } : { mode, year }),
    [mode, year, month],
  );

  const periodLabel =
    mode === "monthly"
      ? `${MONTH_NAMES[month - 1]} ${year}`
      : `Calendar year ${year}`;

  const toDate =
    year === currentYear && (mode === "annual" || month === currentMonth);

  // Existing production and movement calculations.
  const summary = useMemo(
    () => (data ? buildOperationsPeriod(data, period, product, now) : null),
    [data, period, product, now],
  );

  // Current inventory remains independent
  // of the selected historical reporting period.
  const liveInventory = useMemo(
    () => (data ? buildAnalyticsSummary(data, 6, product).inventory : null),
    [data, product],
  );

  const hasLiveSample = data?.inventory.some(
    (item) => item.isDemo && (product === "All" || item.product === product),
  );

  function toggleDropdown(field: DropdownField) {
    setOpenDropdown((previous) => (previous === field ? null : field));
  }

  function goBack() {
    router.replace("/(tabs)/more");
  }

  return (
    <Page>
      {/* Back navigation */}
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

      {/* Header */}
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

      {/* Operations / Farmers tabs */}
      <View style={styles.sectionTabs}>
        {(["operations", "farmers"] as const).map((option) => (
          <Pressable
            key={option}
            onPress={() => {
              setSection(option);
              setOpenDropdown(null);
            }}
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
          OPERATIONS ANALYTICS
          =================================== */}

      {section === "operations" && (
        <>
          {/* Reporting filters */}
          <View style={styles.filtersSection}>
            <BodyText size={12} weight="semibold" tone={colors.primary}>
              Reporting period
            </BodyText>

            <View style={styles.chipRow}>
              {PERIODS.map((option) => (
                <Pressable
                  key={option}
                  onPress={() => {
                    setMode(option);
                    setOpenDropdown(null);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{
                    selected: mode === option,
                  }}
                  style={[styles.chip, mode === option && styles.activeChip]}
                >
                  <BodyText
                    size={12}
                    weight="semibold"
                    tone={mode === option ? colors.surface : colors.secondary}
                  >
                    {option === "monthly" ? "Monthly" : "Annual"}
                  </BodyText>
                </Pressable>
              ))}
            </View>

            {/* Year and month dropdowns */}
            <View style={styles.dropdownRow}>
              <PeriodDropdown
                label="Year"
                value={year}
                options={years.map((item) => ({
                  value: item,
                  label: String(item),
                }))}
                expanded={openDropdown === "year"}
                onToggle={() => toggleDropdown("year")}
                onSelect={(item) => {
                  setSelectedYear(item);

                  setSelectedMonth((previous) =>
                    Math.min(
                      previous,
                      item === currentYear ? currentMonth : 12,
                    ),
                  );

                  setOpenDropdown(null);
                }}
              />

              {mode === "monthly" && (
                <PeriodDropdown
                  label="Month"
                  value={month}
                  options={MONTH_NAMES.slice(0, monthLimit).map(
                    (label, index) => ({
                      value: index + 1,
                      label,
                    }),
                  )}
                  expanded={openDropdown === "month"}
                  onToggle={() => toggleDropdown("month")}
                  onSelect={(item) => {
                    setSelectedMonth(item);
                    setOpenDropdown(null);
                  }}
                />
              )}
            </View>

            <BodyText size={11} tone={colors.muted} style={styles.smallCaption}>
              {periodLabel}
              {toDate ? " · To date" : ""}
              {" · Philippine time"}
            </BodyText>

            {/* Product filters */}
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

          {/* Loading state */}
          {loading && (
            <Surface style={styles.stateCard}>
              <ActivityIndicator size="large" color={colors.primary} />

              <BodyText size={13} tone={colors.muted} style={styles.stateText}>
                Loading reports...
              </BodyText>
            </Surface>
          )}

          {/* Error state */}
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

          {/* Main Operations content */}
          {!loading &&
            !error &&
            summary &&
            summary.activity &&
            liveInventory && (
              <>
                {/* =================================
                    PRODUCTION SUMMARY
                    ================================= */}

                <View style={styles.section}>
                  <SectionHeading
                    title="Production summary"
                    caption={`Recorded production · ${periodLabel}${
                      toDate ? " · To date" : ""
                    }`}
                  />

                  <View style={styles.statsRow}>
                    {product !== "Raw Silk" && (
                      <StatCard
                        title="Cocoon produced"
                        value={kg(summary.activity.cocoonProducedKg)}
                        description="For selected period"
                        icon="leaf-outline"
                      />
                    )}

                    {product !== "Cocoon" && (
                      <StatCard
                        title="Raw silk produced"
                        value={kg(summary.activity.rawSilkProducedKg)}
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
                    {summary.activity.productionCount} production{" "}
                    {summary.activity.productionCount === 1
                      ? "record"
                      : "records"}{" "}
                    in this period
                  </BodyText>
                </View>

                {/* Production graph */}
                <View style={styles.section}>
                  <SectionHeading
                    title={
                      mode === "monthly"
                        ? "Monthly production trend"
                        : "Annual production trend"
                    }
                    caption={
                      mode === "monthly"
                        ? "Production by week of the selected month"
                        : "Production by calendar month"
                    }
                  />

                  <PeriodActivityChart
                    key={`production-${mode}-${year}-${month}`}
                    buckets={summary.buckets}
                    product={product}
                    kind="production"
                  />
                </View>

                {/* =================================
                    LIVE INVENTORY
                    ================================= */}

                <View style={styles.section}>
                  <SectionHeading
                    title="Current inventory"
                    caption="Live available stock (not a monthly total)"
                  />

                  <View style={styles.statsRow}>
                    {product !== "Raw Silk" && (
                      <StatCard
                        title="Cocoon stock"
                        value={kg(liveInventory.cocoonKg)}
                        description="Currently available"
                        icon="cube-outline"
                      />
                    )}

                    {product !== "Cocoon" && (
                      <StatCard
                        title="Raw silk stock"
                        value={kg(liveInventory.rawSilkKg)}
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
                    {liveInventory.batchCount} inventory{" "}
                    {liveInventory.batchCount === 1 ? "batch" : "batches"} in
                    this selection
                  </BodyText>
                </View>

                {/* =================================
                    STOCK MOVEMENT SUMMARY
                    ================================= */}

                <View style={styles.section}>
                  <SectionHeading
                    title="Stock movement summary"
                    caption={`Recorded transactions · ${periodLabel}${
                      toDate ? " · To date" : ""
                    }`}
                  />

                  <View style={styles.statsRow}>
                    <StatCard
                      title="Stock-In"
                      value={kg(summary.activity.stockInKg)}
                      description="Received / added"
                      icon="arrow-down-circle-outline"
                    />

                    <StatCard
                      title="Stock-Out"
                      value={kg(summary.activity.stockOutKg)}
                      description="Released / removed"
                      icon="arrow-up-circle-outline"
                    />
                  </View>

                  <BodyText
                    size={11}
                    tone={colors.muted}
                    style={styles.smallCaption}
                  >
                    {summary.activity.movementCount} stock{" "}
                    {summary.activity.movementCount === 1
                      ? "transaction"
                      : "transactions"}{" "}
                    in this period
                  </BodyText>
                </View>

                {/* Stock movement graph */}
                <View style={styles.section}>
                  <SectionHeading
                    title={
                      mode === "monthly"
                        ? "Monthly stock movement trend"
                        : "Annual stock movement trend"
                    }
                    caption={
                      mode === "monthly"
                        ? "Stock-In and Stock-Out by week"
                        : "Stock-In and Stock-Out by calendar month"
                    }
                  />

                  <PeriodActivityChart
                    key={`movements-${mode}-${year}-${month}`}
                    buckets={summary.buckets}
                    product={product}
                    kind="movements"
                  />
                </View>

                {/* =================================
                    NEW HISTORICAL INVENTORY REPORTS
                    ================================= */}

                {data && (
                  <HistoricalInventorySection
                    key={`${mode}-${year}-${month}`}
                    data={data}
                    period={period}
                    product={product}
                    now={now}
                    periodLabel={periodLabel}
                    toDate={toDate}
                  />
                )}

                {/* Existing record warnings */}
                {(summary.excludedProduction > 0 ||
                  summary.excludedMovements > 0) && (
                  <BodyText
                    size={11}
                    tone={colors.danger}
                    style={styles.smallCaption}
                  >
                    Across loaded records for the selected product:{" "}
                    {summary.excludedProduction} production and{" "}
                    {summary.excludedMovements} movement record(s) excluded
                    because of invalid or future dates or quantities. Totals may
                    be incomplete.
                  </BodyText>
                )}

                {/* Existing sample data warning */}
                {(summary.hasSampleData || hasLiveSample) && (
                  <BodyText
                    size={11}
                    tone={colors.muted}
                    style={styles.smallCaption}
                  >
                    Sample records are included in activity or live inventory.
                  </BodyText>
                )}

                {/* Existing data explanation */}
                <View style={styles.footerNote}>
                  <Ionicons
                    name="information-circle-outline"
                    size={17}
                    color={colors.secondary}
                  />

                  <BodyText
                    size={11}
                    tone={colors.secondary}
                    style={styles.footerText}
                  >
                    Production uses the production date. Stock movements use the
                    transaction date. Current inventory is live stock, not
                    historical closing stock. Opening stock registrations are
                    not included in Stock-In totals.
                  </BodyText>
                </View>
              </>
            )}
        </>
      )}

      {/* ===================================
          EXISTING FARMER ANALYTICS
          =================================== */}

      {section === "farmers" && <FarmerAnalyticsReportSection />}
    </Page>
  );
}

// ==========================================
// STYLES
// ==========================================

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

  filtersSection: {
    marginTop: 27,
  },

  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 10,
  },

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
    gap: 6,
  },

  dropdownList: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    backgroundColor: colors.surface,
    overflow: "hidden",
  },

  dropdownOption: {
    minHeight: 44,
    paddingHorizontal: 10,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 5,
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

  // ========================================
  // NEW HISTORICAL INVENTORY REPORT STYLES
  // ========================================

  reportCard: {
    padding: 16,
    marginBottom: 12,
    gap: 8,
  },

  reportAmountRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingVertical: 5,
  },

  reportAmountLabel: {
    flex: 1,
  },

  closingBox: {
    backgroundColor: colors.primarySoft,
    padding: 12,
    borderRadius: radius.small,
    gap: 5,
    marginTop: 6,
  },

  reportSubsection: {
    marginTop: 14,
    gap: 8,
  },

  reportTableRow: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    minHeight: 42,
  },

  reportTableHeader: {
    backgroundColor: colors.primarySoft,
  },

  reportCell: {
    width: 100,
    paddingHorizontal: 8,
    paddingVertical: 7,
    textAlign: "right",
  },
});

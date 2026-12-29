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
type IconName = React.ComponentProps<typeof Ionicons>["name"];

const COCOON_BAR = "#21372A";
const SILK_BAR = "#8CA893";
const OUT_BAR = "#BDA988";

const GREEN_LIGHT = "#EAF2E8";
const GREEN_BORDER = "#D8E5D5";
const AMBER_LIGHT = "#F6F0E5";
const AMBER_TEXT = "#896D43";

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

function getBarHeight(value: number, maximum: number) {
  if (maximum <= 0 || value <= 0) {
    return 0;
  }

  return Math.max(1, Math.round((value / maximum) * CHART_HEIGHT));
}

// ==========================================
// FILTER CHIP
// ==========================================

function FilterChip({
  label,
  selected,
  icon,
  onPress,
}: {
  label: string;
  selected: boolean;
  icon?: IconName;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.chip, selected && styles.activeChip]}
    >
      {icon && (
        <Ionicons
          name={icon}
          size={16}
          color={selected ? colors.surface : colors.secondary}
        />
      )}

      <BodyText
        size={12}
        weight="semibold"
        tone={selected ? colors.surface : colors.secondary}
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
  const selectedLabel =
    options.find((item) => item.value === value)?.label ?? String(value);

  return (
    <View style={styles.dropdownColumn}>
      <BodyText size={12} weight="semibold" tone={colors.primary}>
        {label}
      </BodyText>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${selectedLabel}`}
        accessibilityState={{ expanded }}
        onPress={onToggle}
        style={[styles.dropdown, expanded && styles.expandedDropdown]}
      >
        <BodyText size={13} weight="semibold" tone={colors.primary}>
          {selectedLabel}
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
// SUMMARY STATISTIC CARD
// ==========================================

function StatCard({
  title,
  value,
  description,
  icon,
  variant = "green",
}: {
  title: string;
  value: string;
  description: string;
  icon: IconName;
  variant?: "green" | "amber";
}) {
  const amber = variant === "amber";

  return (
    <Surface style={styles.statCard}>
      <View
        style={[
          styles.statIcon,
          {
            backgroundColor: amber ? AMBER_LIGHT : GREEN_LIGHT,
          },
        ]}
      >
        <Ionicons
          name={icon}
          size={21}
          color={amber ? AMBER_TEXT : colors.primary}
        />
      </View>

      <BodyText size={12} weight="semibold" tone={colors.secondary}>
        {title}
      </BodyText>

      <BodyText
        size={21}
        weight="bold"
        tone={colors.primary}
        style={styles.statValue}
      >
        {value}
      </BodyText>

      <BodyText size={11} tone={colors.muted} style={styles.statDescription}>
        {description}
      </BodyText>
    </Surface>
  );
}

// ==========================================
// INFORMATION AND WARNING PANEL
// ==========================================

function Notice({
  children,
  warning = false,
}: {
  children: React.ReactNode;
  warning?: boolean;
}) {
  return (
    <View style={[styles.notice, warning && styles.warningNotice]}>
      <Ionicons
        name={warning ? "alert-circle-outline" : "information-circle-outline"}
        size={19}
        color={warning ? AMBER_TEXT : colors.secondary}
      />

      <BodyText
        size={11}
        tone={warning ? AMBER_TEXT : colors.secondary}
        style={styles.noticeText}
      >
        {children}
      </BodyText>
    </View>
  );
}

// ==========================================
// CHART EMPTY STATE
// ==========================================

function ChartEmptyState({ message }: { message: string }) {
  return (
    <View style={styles.chartEmpty}>
      <View style={styles.emptyIcon}>
        <Ionicons name="bar-chart-outline" size={26} color={colors.secondary} />
      </View>

      <BodyText size={13} weight="semibold" tone={colors.primary}>
        No recorded activity
      </BodyText>

      <BodyText size={12} tone={colors.muted} style={styles.centerText}>
        {message}
      </BodyText>
    </View>
  );
}

// ==========================================
// PRODUCTION AND STOCK MOVEMENT CHARTS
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
          color: OUT_BAR,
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

  return (
    <Surface style={styles.chartCard}>
      <View style={styles.chartHeading}>
        <View style={styles.headingContent}>
          <BodyText size={15} weight="bold" tone={colors.primary}>
            {production ? "Production volume" : "Stock movement volume"}
          </BodyText>

          <BodyText size={11} tone={colors.muted}>
            Quantities in kilograms
          </BodyText>
        </View>

        <View style={styles.chartIcon}>
          <Ionicons name="bar-chart-outline" size={20} color={colors.primary} />
        </View>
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

      {maximum <= 0 && (
        <ChartEmptyState message="No positive quantities are available for this reporting period." />
      )}

      <BodyText size={11} tone={colors.muted} style={styles.scaleLabel}>
        Highest plotted value: {kg(maximum)}
      </BodyText>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator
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
                          height: getBarHeight(
                            bucket.activity?.[item.field] ?? 0,
                            maximum,
                          ),
                          backgroundColor: item.color,
                        },
                      ]}
                    />
                  ))}
              </View>

              <BodyText
                size={11}
                weight="semibold"
                tone={isSelected ? colors.primary : colors.muted}
              >
                {bucket.label}
              </BodyText>

              {bucket.status === "future" && (
                <BodyText size={9} tone={colors.muted}>
                  Future
                </BodyText>
              )}

              {bucket.status === "in-progress" && (
                <BodyText size={9} tone={colors.secondary}>
                  To date
                </BodyText>
              )}
            </Pressable>
          );
        })}
      </ScrollView>

      {selected && (
        <View style={styles.selectedMonthDetails}>
          <View style={styles.detailHeading}>
            <Ionicons
              name="calendar-outline"
              size={16}
              color={colors.primary}
            />

            <BodyText size={13} weight="semibold" tone={colors.primary}>
              {selected.label}
              {selected.status === "in-progress" ? " · To date" : ""}
            </BodyText>
          </View>

          {selected.activity ? (
            series.map((item) => (
              <View key={item.field} style={styles.detailAmountRow}>
                <View style={styles.legendItem}>
                  <View
                    style={[
                      styles.legendDot,
                      {
                        backgroundColor: item.color,
                      },
                    ]}
                  />

                  <BodyText size={12} tone={colors.secondary}>
                    {item.label}
                  </BodyText>
                </View>

                <BodyText size={13} weight="bold" tone={colors.primary}>
                  {kg(selected.activity![item.field])}
                </BodyText>
              </View>
            ))
          ) : (
            <BodyText size={12} tone={colors.muted}>
              {selected.status === "future"
                ? "Future period — not yet available."
                : "Activity data is unavailable."}
            </BodyText>
          )}
        </View>
      )}

      <View style={styles.chartHint}>
        <Ionicons name="hand-left-outline" size={15} color={colors.secondary} />

        <BodyText size={11} tone={colors.muted} style={styles.flexText}>
          Swipe horizontally and tap a period to view exact quantities.
        </BodyText>
      </View>
    </Surface>
  );
}

// ==========================================
// HISTORICAL INVENTORY REPORT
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
  const [showTable, setShowTable] = useState(true);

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

  const qualityWarning =
    !report.amounts || estimated || report.issues.length > 0;

  const qualityLabel = !report.amounts
    ? "Balance unavailable"
    : estimated
      ? "Estimated balance"
      : report.issues.length > 0
        ? "Review history notes"
        : "Reconciled records";

  return (
    <Surface style={styles.reportCard}>
      <View style={styles.reportHeading}>
        <View style={styles.productIcon}>
          <Ionicons
            name={
              report.product === "Cocoon" ? "leaf-outline" : "layers-outline"
            }
            size={23}
            color={colors.primary}
          />
        </View>

        <View style={styles.headingContent}>
          <BodyText size={17} weight="bold" tone={colors.primary}>
            {report.product}
          </BodyText>

          <BodyText size={11} tone={colors.muted}>
            Historical inventory balance
          </BodyText>
        </View>
      </View>

      <View
        style={[styles.qualityBadge, qualityWarning && styles.warningBadge]}
      >
        <Ionicons
          name={
            qualityWarning ? "alert-circle-outline" : "checkmark-circle-outline"
          }
          size={16}
          color={qualityWarning ? AMBER_TEXT : colors.secondary}
        />

        <BodyText
          size={11}
          weight="semibold"
          tone={qualityWarning ? AMBER_TEXT : colors.secondary}
        >
          {qualityLabel}
        </BodyText>
      </View>

      {report.hasSampleData && (
        <Notice warning>Includes sample inventory records.</Notice>
      )}

      {report.amounts ? (
        <>
          <View style={styles.amountGroup}>
            {INVENTORY_FIELDS.slice(0, 4).map(({ label, field }) => (
              <View key={field} style={styles.reportAmountRow}>
                <BodyText
                  size={12}
                  tone={colors.secondary}
                  style={styles.reportAmountLabel}
                >
                  {label}
                </BodyText>

                <BodyText size={13} weight="semibold" tone={colors.primary}>
                  {kg(report.amounts![field])}
                </BodyText>
              </View>
            ))}
          </View>

          <View style={styles.closingBox}>
            <View style={styles.closingHeading}>
              <Ionicons name="cube-outline" size={21} color="#DCEBDD" />

              <BodyText
                size={12}
                weight="semibold"
                tone="#DCEBDD"
                style={styles.flexText}
              >
                {closingLabel}
                {estimated ? " (estimated)" : ""}
              </BodyText>
            </View>

            <BodyText size={27} weight="bold" tone="#FFFFFF">
              {kg(report.amounts.closingKg)}
            </BodyText>
          </View>

          {/* Historical balance chart */}

          <View style={styles.reportSubsection}>
            <View style={styles.chartHeading}>
              <View style={styles.headingContent}>
                <BodyText size={14} weight="bold" tone={colors.primary}>
                  Inventory balance trend
                  {estimated ? " (estimated)" : ""}
                </BodyText>

                <BodyText size={11} tone={colors.muted}>
                  {annual
                    ? "Closing balance by month"
                    : "Closing balance by date range"}
                  {" · kg"}
                </BodyText>
              </View>

              <Ionicons
                name="stats-chart-outline"
                size={20}
                color={colors.secondary}
              />
            </View>

            <BodyText size={11} tone={colors.muted}>
              Highest plotted value: {kg(maximum)}
            </BodyText>

            <ScrollView
              horizontal
              nestedScrollEnabled
              showsHorizontalScrollIndicator
              contentContainerStyle={styles.chartScrollContent}
            >
              {report.buckets.map((bucket) => {
                const amount = bucket.amounts?.closingKg;

                const isSelected = selected?.key === bucket.key;

                return (
                  <Pressable
                    key={bucket.key}
                    accessibilityRole="button"
                    accessibilityLabel={`${bucket.label}: ${
                      amount === undefined ? "not available" : kg(amount)
                    }`}
                    accessibilityState={{
                      selected: isSelected,
                    }}
                    onPress={() => setSelectedKey(bucket.key)}
                    style={[
                      styles.monthColumn,
                      isSelected && styles.selectedMonth,
                    ]}
                  >
                    <View style={styles.barArea}>
                      {amount !== undefined && (
                        <View
                          style={[
                            styles.bar,
                            {
                              height: getBarHeight(amount, maximum),
                              backgroundColor: barColor,
                              width: 25,
                            },
                          ]}
                        />
                      )}
                    </View>

                    <BodyText
                      size={11}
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
                <BodyText size={13} weight="semibold" tone={colors.primary}>
                  {selected.label}
                  {selected.status === "in-progress" ? " · To date" : ""}
                </BodyText>

                {selected.amounts ? (
                  <>
                    <BodyText size={11} tone={colors.secondary}>
                      Closing balance
                    </BodyText>

                    <BodyText size={21} weight="bold" tone={colors.primary}>
                      {kg(selected.amounts.closingKg)}
                    </BodyText>
                  </>
                ) : (
                  <BodyText size={12} tone={colors.muted}>
                    {selected.status === "future"
                      ? "Future period — not yet available."
                      : "Historical balance unavailable."}
                  </BodyText>
                )}
              </View>
            )}
          </View>

          {/* Detailed inventory table */}

          <View style={styles.reportSubsection}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{
                expanded: showTable,
              }}
              onPress={() => setShowTable((previous) => !previous)}
              style={styles.tableToggle}
            >
              <Ionicons name="list-outline" size={20} color={colors.primary} />

              <View style={styles.headingContent}>
                <BodyText size={13} weight="semibold" tone={colors.primary}>
                  {annual ? "Monthly breakdown" : "Weekly breakdown"}
                  {estimated ? " (estimated)" : ""}
                </BodyText>

                <BodyText size={11} tone={colors.muted}>
                  {showTable
                    ? "Hide detailed records"
                    : "View detailed records"}
                </BodyText>
              </View>

              <Ionicons
                name={showTable ? "chevron-up" : "chevron-down"}
                size={18}
                color={colors.secondary}
              />
            </Pressable>

            {showTable && (
              <>
                <BodyText size={11} tone={colors.muted}>
                  All quantities in kg. Swipe horizontally to view every column.
                </BodyText>

                <View style={styles.tableContainer}>
                  <ScrollView
                    horizontal
                    nestedScrollEnabled
                    showsHorizontalScrollIndicator
                  >
                    <View>
                      <View
                        style={[
                          styles.reportTableRow,
                          styles.reportTableHeader,
                        ]}
                      >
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

                      {report.buckets.map((bucket, index) => (
                        <View
                          key={bucket.key}
                          style={[
                            styles.reportTableRow,
                            index % 2 === 1 && styles.alternateTableRow,
                          ]}
                        >
                          <BodyText
                            size={11}
                            weight="semibold"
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

                      <View
                        style={[
                          styles.reportTableRow,
                          styles.reportTableHeader,
                        ]}
                      >
                        <BodyText
                          size={11}
                          weight="bold"
                          tone={colors.primary}
                          style={styles.reportCell}
                        >
                          Period total
                        </BodyText>

                        {INVENTORY_FIELDS.map(({ field }) => (
                          <BodyText
                            key={field}
                            size={11}
                            weight="bold"
                            tone={colors.primary}
                            style={styles.reportCell}
                          >
                            {report.amounts![field].toFixed(3)}
                          </BodyText>
                        ))}
                      </View>
                    </View>
                  </ScrollView>
                </View>

                <BodyText size={10} tone={colors.muted} style={styles.noteText}>
                  * In progress. — Not yet available. Beginning and closing
                  balances are period boundaries, not sums of individual
                  balances.
                </BodyText>
              </>
            )}
          </View>
        </>
      ) : (
        <Notice warning>
          The complete historical balance cannot be reconstructed from the
          loaded records. No partial balance is shown.
        </Notice>
      )}

      {/* Reconciliation details */}

      {hasNotes && (
        <View style={styles.reportSubsection}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded }}
            onPress={() => setExpanded((previous) => !previous)}
            style={styles.notesToggle}
          >
            <Ionicons
              name="information-circle-outline"
              size={19}
              color={AMBER_TEXT}
            />

            <View style={styles.headingContent}>
              <BodyText size={12} weight="semibold" tone={AMBER_TEXT}>
                History and data quality
              </BodyText>

              <BodyText size={11} tone={AMBER_TEXT}>
                {report.issues.length} issue(s) · {report.assumptions.length}{" "}
                assumption(s)
              </BodyText>
            </View>

            <Ionicons
              name={expanded ? "chevron-up" : "chevron-down"}
              size={17}
              color={AMBER_TEXT}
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
            ].map(({ message, issue }, index) => (
              <Notice key={index} warning={issue}>
                {message}
              </Notice>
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
  const reports = useMemo(
    () => buildInventoryReports(data, period, now),
    [data, period, now],
  );

  const filteredReports = reports.filter(
    (report) => product === "All" || report.product === product,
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

      {filteredReports.map((report) => (
        <InventoryReportCard
          key={report.product}
          report={report}
          annual={period.mode === "annual"}
          toDate={toDate}
        />
      ))}

      {filteredReports.length === 0 && (
        <Notice>
          No historical inventory report is available for this product
          selection.
        </Notice>
      )}

      <Notice>
        Balances are reconstructed from loaded inventory and movement records,
        not certified historical snapshots. Missing or inconsistent history may
        make balances unavailable. Opening stock is counted when registered.
        Production receipts and farmer purchases are counted only through their
        Stock-In movements.
      </Notice>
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
  const [retryKey, setRetryKey] = useState(0);

  const [now, setNow] = useState(Date.now);

  const current = currentReportingPeriod(now);

  const currentYear = current.year;

  const currentMonth = current.mode === "monthly" ? current.month : 1;

  const [mode, setMode] = useState<ReportingPeriod["mode"]>("monthly");

  const [selectedYear, setSelectedYear] = useState(currentYear);

  const [selectedMonth, setSelectedMonth] = useState(currentMonth);

  const [openDropdown, setOpenDropdown] = useState<DropdownField | null>(null);

  const [product, setProduct] = useState<AnalyticsProduct>("All");

  const [section, setSection] = useState<ReportsSection>("operations");

  // Refresh the reporting cutoff while preserving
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

  // Existing read-only analytics subscription.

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
  }, [retryKey]);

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

  // Current inventory is independent of the
  // selected historical reporting period.

  const liveInventory = useMemo(
    () => (data ? buildAnalyticsSummary(data, 6, product).inventory : null),
    [data, product],
  );

  const hasLiveSample = data?.inventory.some(
    (item) => item.isDemo && (product === "All" || item.product === product),
  );

  const filtersChanged =
    mode !== "monthly" ||
    year !== currentYear ||
    month !== currentMonth ||
    product !== "All";

  function toggleDropdown(field: DropdownField) {
    setOpenDropdown((previous) => (previous === field ? null : field));
  }

  function resetFilters() {
    const latest = currentReportingPeriod(Date.now());

    setNow(Date.now());
    setMode("monthly");
    setSelectedYear(latest.year);
    setSelectedMonth(latest.mode === "monthly" ? latest.month : 1);
    setProduct("All");
    setOpenDropdown(null);
  }

  function retryReports() {
    setLoading(true);
    setError("");
    setRetryKey((previous) => previous + 1);
  }

  function goBack() {
    router.replace("/(tabs)/more");
  }

  return (
    <Page>
      {/* Back navigation */}

      <Pressable
        onPress={goBack}
        accessibilityRole="button"
        accessibilityLabel="Return to More"
        style={styles.backRow}
      >
        <Ionicons name="arrow-back" size={20} color={colors.primary} />

        <BodyText size={13} weight="semibold" tone={colors.primary}>
          More
        </BodyText>
      </Pressable>

      {/* Main header */}

      <View style={styles.headerRow}>
        <View style={styles.headerText}>
          <BodyText size={13} weight="semibold" tone={colors.secondary}>
            CocoonTrack
          </BodyText>

          <BodyText
            size={28}
            weight="bold"
            tone={colors.primary}
            style={styles.pageTitle}
          >
            Reports & Analytics
          </BodyText>

          <BodyText size={13} tone={colors.muted} style={styles.subtitle}>
            Monitor production, inventory and farmer supply performance.
          </BodyText>
        </View>

        <View style={styles.headerIcon}>
          <Ionicons name="analytics-outline" size={26} color={colors.primary} />
        </View>
      </View>

      {/* Operations and Farmers tabs */}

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
            <Ionicons
              name={
                option === "operations"
                  ? "stats-chart-outline"
                  : "people-outline"
              }
              size={19}
              color={section === option ? colors.surface : colors.secondary}
            />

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

      {/* Operations reports */}

      {section === "operations" && (
        <>
          {/* Reporting filters */}

          <Surface style={styles.filtersSection}>
            <View style={styles.filterHeading}>
              <View style={styles.chartIcon}>
                <Ionicons
                  name="options-outline"
                  size={21}
                  color={colors.primary}
                />
              </View>

              <View style={styles.headingContent}>
                <BodyText size={15} weight="bold" tone={colors.primary}>
                  Report filters
                </BodyText>

                <BodyText size={11} tone={colors.muted}>
                  Select the data to display
                </BodyText>
              </View>

              {filtersChanged && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Reset report filters"
                  onPress={resetFilters}
                  style={styles.resetButton}
                >
                  <Ionicons
                    name="refresh-outline"
                    size={15}
                    color={colors.secondary}
                  />

                  <BodyText size={11} weight="semibold" tone={colors.secondary}>
                    Reset
                  </BodyText>
                </Pressable>
              )}
            </View>

            <BodyText
              size={12}
              weight="semibold"
              tone={colors.primary}
              style={styles.filterLabel}
            >
              Reporting period
            </BodyText>

            <View style={styles.chipRow}>
              {PERIODS.map((option) => (
                <FilterChip
                  key={option}
                  label={option === "monthly" ? "Monthly" : "Annual"}
                  icon="calendar-outline"
                  selected={mode === option}
                  onPress={() => {
                    setMode(option);
                    setOpenDropdown(null);
                  }}
                />
              ))}
            </View>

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

            <View style={styles.divider} />

            <BodyText size={12} weight="semibold" tone={colors.primary}>
              Product
            </BodyText>

            <View style={styles.chipRow}>
              {PRODUCTS.map((option) => (
                <FilterChip
                  key={option}
                  label={option}
                  selected={product === option}
                  onPress={() => setProduct(option)}
                />
              ))}
            </View>

            <View style={styles.activePeriodBox}>
              <Ionicons
                name="calendar-outline"
                size={20}
                color={colors.primary}
              />

              <View style={styles.headingContent}>
                <BodyText size={13} weight="bold" tone={colors.primary}>
                  {periodLabel}
                </BodyText>

                <BodyText size={11} tone={colors.secondary}>
                  {product === "All" ? "All products" : product}
                  {toDate ? " · To date" : ""}
                  {" · Philippine time"}
                </BodyText>
              </View>
            </View>
          </Surface>

          {/* Loading state */}

          {loading && (
            <Surface style={styles.stateCard}>
              <ActivityIndicator size="large" color={colors.primary} />

              <BodyText
                size={14}
                weight="semibold"
                tone={colors.primary}
                style={styles.stateText}
              >
                Loading reports
              </BodyText>

              <BodyText size={12} tone={colors.muted} style={styles.centerText}>
                Retrieving recorded analytics data.
              </BodyText>
            </Surface>
          )}

          {/* Error state */}

          {!loading && error !== "" && (
            <Surface style={styles.stateCard}>
              <Ionicons
                name="alert-circle-outline"
                size={34}
                color={colors.danger}
              />

              <BodyText
                size={15}
                weight="bold"
                tone={colors.primary}
                style={styles.stateText}
              >
                Reports unavailable
              </BodyText>

              <BodyText size={13} tone={colors.muted} style={styles.centerText}>
                {error}
              </BodyText>

              <Pressable
                accessibilityRole="button"
                onPress={retryReports}
                style={styles.retryButton}
              >
                <Ionicons
                  name="refresh-outline"
                  size={17}
                  color={colors.surface}
                />

                <BodyText size={12} weight="semibold" tone={colors.surface}>
                  Try again
                </BodyText>
              </Pressable>
            </Surface>
          )}

          {/* Unavailable data state */}

          {!loading &&
            !error &&
            (!summary || !summary.activity || !liveInventory) && (
              <Surface style={styles.stateCard}>
                <View style={styles.emptyIcon}>
                  <Ionicons
                    name="document-text-outline"
                    size={28}
                    color={colors.secondary}
                  />
                </View>

                <BodyText size={15} weight="bold" tone={colors.primary}>
                  No report available
                </BodyText>

                <BodyText
                  size={12}
                  tone={colors.muted}
                  style={styles.centerText}
                >
                  Report data is unavailable for this selection. Try another
                  reporting period.
                </BodyText>
              </Surface>
            )}

          {/* Main report content */}

          {!loading &&
            !error &&
            summary &&
            summary.activity &&
            liveInventory && (
              <>
                {/* Selected period overview */}

                <View style={styles.section}>
                  <SectionHeading
                    title="Period overview"
                    caption={periodLabel}
                  />

                  <View style={styles.overviewCard}>
                    <View style={styles.overviewItem}>
                      <Ionicons
                        name="layers-outline"
                        size={23}
                        color="#DCEBDD"
                      />

                      <BodyText size={27} weight="bold" tone="#FFFFFF">
                        {summary.activity.productionCount}
                      </BodyText>

                      <BodyText size={11} tone="#DCEBDD">
                        Production records
                      </BodyText>
                    </View>

                    <View style={styles.overviewDivider} />

                    <View style={styles.overviewItem}>
                      <Ionicons
                        name="swap-horizontal-outline"
                        size={23}
                        color="#DCEBDD"
                      />

                      <BodyText size={27} weight="bold" tone="#FFFFFF">
                        {summary.activity.movementCount}
                      </BodyText>

                      <BodyText size={11} tone="#DCEBDD">
                        Stock transactions
                      </BodyText>
                    </View>
                  </View>

                  {summary.activity.productionCount === 0 &&
                    summary.activity.movementCount === 0 && (
                      <Notice>
                        No production or stock movement records were found for
                        this period. Current inventory remains separate.
                      </Notice>
                    )}
                </View>

                {/* Production summary */}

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
                </View>

                {/* Production chart */}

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
                    key={`production-${mode}-${year}-${month}-${product}`}
                    buckets={summary.buckets}
                    product={product}
                    kind="production"
                  />
                </View>

                {/* Live inventory */}

                <View style={styles.section}>
                  <SectionHeading
                    title="Current inventory"
                    caption="Live available stock, not historical closing stock"
                  />

                  <View style={styles.liveBadge}>
                    <View style={styles.liveDot} />

                    <BodyText
                      size={11}
                      weight="semibold"
                      tone={colors.secondary}
                    >
                      Current stock · {liveInventory.batchCount}{" "}
                      {liveInventory.batchCount === 1 ? "batch" : "batches"}
                    </BodyText>
                  </View>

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
                </View>

                {/* Stock movement summary */}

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
                      description="Received or added"
                      icon="arrow-down-circle-outline"
                    />

                    <StatCard
                      title="Stock-Out"
                      value={kg(summary.activity.stockOutKg)}
                      description="Released or removed"
                      icon="arrow-up-circle-outline"
                      variant="amber"
                    />
                  </View>
                </View>

                {/* Movement chart */}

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
                    key={`movements-${mode}-${year}-${month}-${product}`}
                    buckets={summary.buckets}
                    product={product}
                    kind="movements"
                  />
                </View>

                {/* Historical inventory */}

                {data && (
                  <HistoricalInventorySection
                    key={`${mode}-${year}-${month}-${product}`}
                    data={data}
                    period={period}
                    product={product}
                    now={now}
                    periodLabel={periodLabel}
                    toDate={toDate}
                  />
                )}

                {/* Excluded data warnings */}

                {(summary.excludedProduction > 0 ||
                  summary.excludedMovements > 0) && (
                  <Notice warning>
                    Across loaded records for the selected product:{" "}
                    {summary.excludedProduction} production and{" "}
                    {summary.excludedMovements} movement record(s) were excluded
                    because of invalid or future dates or quantities. Totals may
                    be incomplete.
                  </Notice>
                )}

                {/* Sample data warning */}

                {(summary.hasSampleData || hasLiveSample) && (
                  <Notice warning>
                    Sample records are included in activity or current
                    inventory.
                  </Notice>
                )}

                {/* Reporting explanation */}

                <View style={styles.footerNote}>
                  <Ionicons
                    name="information-circle-outline"
                    size={21}
                    color={colors.secondary}
                  />

                  <View style={styles.headingContent}>
                    <BodyText size={12} weight="semibold" tone={colors.primary}>
                      Understanding your reports
                    </BodyText>

                    <BodyText
                      size={11}
                      tone={colors.secondary}
                      style={styles.noteText}
                    >
                      Production uses the production date. Stock movements use
                      the transaction date. Current inventory is live stock, not
                      historical closing stock. Opening stock registrations are
                      not included in Stock-In totals.
                    </BodyText>
                  </View>
                </View>
              </>
            )}
        </>
      )}

      {/* Existing Farmer Analytics integration */}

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
    marginBottom: 23,
    minHeight: 36,
  },

  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },

  headerText: {
    flex: 1,
    minWidth: 0,
  },

  pageTitle: {
    marginTop: 5,
    letterSpacing: -0.8,
  },

  subtitle: {
    marginTop: 8,
    lineHeight: 20,
  },

  headerIcon: {
    width: 53,
    height: 53,
    borderRadius: 16,
    marginLeft: 12,
    backgroundColor: GREEN_LIGHT,
    borderWidth: 1,
    borderColor: GREEN_BORDER,
    justifyContent: "center",
    alignItems: "center",
  },

  sectionTabs: {
    flexDirection: "row",
    gap: 8,
    marginTop: 24,
    backgroundColor: "#EDF2EB",
    padding: 5,
    borderRadius: 14,
  },

  sectionTab: {
    flex: 1,
    minHeight: 48,
    flexDirection: "row",
    gap: 7,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "transparent",
  },

  filtersSection: {
    marginTop: 22,
    padding: 17,
    borderRadius: 18,
  },

  filterHeading: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  headingContent: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },

  filterLabel: {
    marginTop: 21,
  },

  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 10,
  },

  chip: {
    flexDirection: "row",
    gap: 6,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
    paddingVertical: 11,
    minHeight: 43,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: "#F7F9F6",
  },

  activeChip: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },

  dropdownRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    marginTop: 18,
  },

  dropdownColumn: {
    flex: 1,
    minWidth: 0,
    gap: 8,
  },

  dropdown: {
    minHeight: 49,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 11,
    backgroundColor: "#F7F9F6",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },

  expandedDropdown: {
    borderColor: colors.secondary,
  },

  dropdownList: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 11,
    backgroundColor: colors.surface,
    overflow: "hidden",
  },

  dropdownOption: {
    minHeight: 44,
    paddingHorizontal: 11,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 5,
  },

  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: 17,
  },

  resetButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 9,
  },

  activePeriodBox: {
    marginTop: 17,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: GREEN_LIGHT,
    borderColor: GREEN_BORDER,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 10,
  },

  section: {
    marginTop: 27,
  },

  overviewCard: {
    backgroundColor: COCOON_BAR,
    borderRadius: 17,
    flexDirection: "row",
    alignItems: "center",
    padding: 18,
    gap: 14,
  },

  overviewItem: {
    flex: 1,
    minWidth: 0,
    gap: 8,
  },

  overviewDivider: {
    width: 1,
    height: 75,
    backgroundColor: "#526B59",
  },

  statsRow: {
    flexDirection: "row",
    alignItems: "stretch",
    gap: 10,
  },

  statCard: {
    flex: 1,
    minWidth: 0,
    padding: 15,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
  },

  statIcon: {
    width: 41,
    height: 41,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },

  statValue: {
    marginVertical: 8,
    letterSpacing: -0.4,
  },

  statDescription: {
    lineHeight: 16,
  },

  liveBadge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    backgroundColor: GREEN_LIGHT,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    gap: 7,
    marginBottom: 11,
  },

  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: "#5D8E64",
  },

  chartCard: {
    padding: 16,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: colors.border,
  },

  chartHeading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },

  chartIcon: {
    width: 39,
    height: 39,
    borderRadius: 11,
    backgroundColor: GREEN_LIGHT,
    alignItems: "center",
    justifyContent: "center",
  },

  legendRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 16,
    marginTop: 15,
  },

  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },

  legendDot: {
    width: 11,
    height: 11,
    borderRadius: 3,
  },

  scaleLabel: {
    marginTop: 15,
  },

  chartScrollContent: {
    paddingTop: 12,
    paddingBottom: 7,
    gap: 6,
  },

  monthColumn: {
    width: 62,
    alignItems: "center",
    paddingHorizontal: 5,
    paddingVertical: 8,
    borderRadius: 10,
    minHeight: CHART_HEIGHT + 45,
    gap: 3,
  },

  selectedMonth: {
    backgroundColor: GREEN_LIGHT,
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
    marginBottom: 7,
  },

  bar: {
    width: 18,
    borderTopLeftRadius: 5,
    borderTopRightRadius: 5,
  },

  selectedMonthDetails: {
    marginTop: 14,
    padding: 14,
    borderRadius: 12,
    backgroundColor: GREEN_LIGHT,
    borderWidth: 1,
    borderColor: GREEN_BORDER,
    gap: 8,
  },

  detailHeading: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginBottom: 3,
  },

  detailAmountRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },

  chartHint: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginTop: 13,
    gap: 7,
  },

  flexText: {
    flex: 1,
  },

  chartEmpty: {
    alignItems: "center",
    paddingVertical: 21,
    paddingHorizontal: 12,
    marginTop: 13,
    backgroundColor: "#F7F9F6",
    borderRadius: 11,
    gap: 8,
  },

  emptyIcon: {
    width: 51,
    height: 51,
    borderRadius: 16,
    backgroundColor: GREEN_LIGHT,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },

  centerText: {
    textAlign: "center",
    lineHeight: 19,
  },

  stateCard: {
    marginTop: 24,
    padding: 29,
    alignItems: "center",
    gap: 10,
    borderRadius: 17,
  },

  stateText: {
    marginTop: 7,
    textAlign: "center",
  },

  retryButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primary,
    paddingHorizontal: 19,
    paddingVertical: 12,
    borderRadius: 10,
    gap: 8,
    marginTop: 6,
  },

  notice: {
    marginTop: 12,
    padding: 13,
    borderRadius: 11,
    backgroundColor: GREEN_LIGHT,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 9,
  },

  warningNotice: {
    backgroundColor: AMBER_LIGHT,
  },

  noticeText: {
    flex: 1,
    lineHeight: 18,
  },

  footerNote: {
    marginTop: 26,
    marginBottom: 14,
    padding: 15,
    borderRadius: radius.small,
    backgroundColor: colors.primarySoft,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },

  noteText: {
    lineHeight: 18,
  },

  // Historical inventory report styles

  reportCard: {
    padding: 16,
    marginBottom: 13,
    gap: 10,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: colors.border,
  },

  reportHeading: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
  },

  productIcon: {
    width: 46,
    height: 46,
    borderRadius: 13,
    backgroundColor: GREEN_LIGHT,
    alignItems: "center",
    justifyContent: "center",
  },

  qualityBadge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: GREEN_LIGHT,
  },

  warningBadge: {
    backgroundColor: AMBER_LIGHT,
  },

  amountGroup: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    marginTop: 3,
  },

  reportAmountRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },

  reportAmountLabel: {
    flex: 1,
  },

  closingBox: {
    backgroundColor: COCOON_BAR,
    padding: 16,
    borderRadius: 13,
    gap: 9,
    marginTop: 4,
  },

  closingHeading: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },

  reportSubsection: {
    marginTop: 13,
    gap: 10,
  },

  tableToggle: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 11,
    backgroundColor: "#F7F9F6",
    gap: 10,
  },

  tableContainer: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 11,
    overflow: "hidden",
  },

  reportTableRow: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    minHeight: 44,
    backgroundColor: colors.surface,
  },

  reportTableHeader: {
    backgroundColor: GREEN_LIGHT,
  },

  alternateTableRow: {
    backgroundColor: "#F7F9F6",
  },

  reportCell: {
    width: 105,
    paddingHorizontal: 9,
    paddingVertical: 9,
    textAlign: "right",
  },

  notesToggle: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: AMBER_LIGHT,
    padding: 13,
    gap: 9,
    borderRadius: 11,
  },
});

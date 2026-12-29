import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import {
  useEffect,
  useMemo,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";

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

const DARK_GREEN = "#21372A";
const LIGHT_GREEN = "#EAF2E8";
const GREEN_BORDER = "#D8E5D5";
const AMBER_LIGHT = "#F6F0E5";
const AMBER_TEXT = "#896D43";

type Mode = FarmerReportingPeriod["mode"];
type ReportView = "Graphs" | "Supply Report" | "Records";
type Dropdown = "year" | "month";
type IconName = ComponentProps<typeof Ionicons>["name"];

type ClassificationAmounts = Partial<Record<CocoonClass, number>>;

// ==========================================
// HELPERS
// ==========================================

function kg(value: number): string {
  return `${value.toFixed(3)} kg`;
}

function percentage(amount: number, total: number) {
  if (!Number.isFinite(amount) || !Number.isFinite(total) || total <= 0) {
    return 0;
  }

  return Math.max(0, Math.min(100, (amount / total) * 100));
}

function percentWidth(amount: number, total: number): `${number}%` {
  return `${percentage(amount, total)}%`;
}

function getBarHeight(amount: number, maximum: number) {
  if (amount <= 0 || maximum <= 0) {
    return 0;
  }

  return Math.max(1, Math.round((amount / maximum) * CHART_HEIGHT));
}

// Preserve existing individual farmer navigation.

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
// FILTER BUTTON
// ==========================================

function Choice({
  label,
  active,
  icon,
  onPress,
}: {
  label: string;
  active: boolean;
  icon?: IconName;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{
        selected: active,
      }}
      onPress={onPress}
      style={[styles.chip, active && styles.activeChip]}
    >
      {icon && (
        <Ionicons
          name={icon}
          size={16}
          color={active ? colors.surface : colors.secondary}
        />
      )}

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
// SECTION CARD HEADING
// ==========================================

function CardHeading({
  title,
  description,
  icon,
}: {
  title: string;
  description?: string;
  icon: IconName;
}) {
  return (
    <View style={styles.cardHeading}>
      <View style={styles.headingIcon}>
        <Ionicons name={icon} size={21} color={colors.primary} />
      </View>

      <View style={styles.headingContent}>
        <BodyText size={15} weight="bold" tone={colors.primary}>
          {title}
        </BodyText>

        {description && (
          <BodyText size={11} tone={colors.muted} style={styles.noteText}>
            {description}
          </BodyText>
        )}
      </View>
    </View>
  );
}

// ==========================================
// INFORMATION AND WARNING
// ==========================================

function Notice({
  children,
  warning = false,
}: {
  children: ReactNode;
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
// EMPTY STATE
// ==========================================

function EmptyState({
  title,
  message,
  icon = "document-text-outline",
}: {
  title: string;
  message: string;
  icon?: IconName;
}) {
  return (
    <View style={styles.emptyState}>
      <View style={styles.emptyIcon}>
        <Ionicons name={icon} size={28} color={colors.secondary} />
      </View>

      <BodyText size={14} weight="semibold" tone={colors.primary}>
        {title}
      </BodyText>

      <BodyText size={12} tone={colors.muted} style={styles.centerText}>
        {message}
      </BodyText>
    </View>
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
  options: {
    value: number;
    label: string;
  }[];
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
  icon: IconName;
}) {
  return (
    <Surface style={styles.statCard}>
      <View style={styles.statIcon}>
        <Ionicons name={icon} size={21} color={colors.primary} />
      </View>

      <BodyText size={12} weight="semibold" tone={colors.secondary}>
        {title}
      </BodyText>

      <BodyText
        size={22}
        weight="bold"
        tone={colors.primary}
        style={styles.statValue}
      >
        {value}
      </BodyText>

      <BodyText size={11} tone={colors.muted}>
        For selected filters
      </BodyText>
    </Surface>
  );
}

// ==========================================
// CLASSIFICATION LEGEND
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

          <BodyText size={11} tone={colors.secondary}>
            Class {item}
          </BodyText>
        </View>
      ))}
    </View>
  );
}

// ==========================================
// REUSABLE STACKED BAR
// ==========================================

function StackedBar({
  total,
  maximum,
  classification,
}: {
  total: number;
  maximum: number;
  classification: ClassificationAmounts;
}) {
  return (
    <View style={styles.barArea}>
      {total > 0 && maximum > 0 && (
        <View
          style={[
            styles.stackedBar,
            {
              height: getBarHeight(total, maximum),
            },
          ]}
        >
          {FARMER_CLASSES.map((item) => {
            const amount = classification[item] ?? 0;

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
  );
}

// ==========================================
// CLASSIFICATION PERCENTAGE BREAKDOWN
// ==========================================

function ClassificationBreakdown({
  classification,
  total,
}: {
  classification: ClassificationAmounts;
  total: number;
}) {
  return (
    <View style={styles.breakdownGroup}>
      {FARMER_CLASSES.map((item) => {
        const amount = classification[item] ?? 0;

        const share = percentage(amount, total);

        return (
          <View key={item} style={styles.breakdownItem}>
            <View style={styles.amountRow}>
              <View style={styles.legendItem}>
                <View
                  style={[
                    styles.legendDot,
                    {
                      backgroundColor: CLASS_COLORS[item],
                    },
                  ]}
                />

                <BodyText size={12} weight="semibold" tone={colors.primary}>
                  Class {item}
                </BodyText>
              </View>

              <BodyText size={12} weight="semibold" tone={colors.primary}>
                {kg(amount)}
              </BodyText>
            </View>

            <View style={styles.progressRow}>
              <View style={styles.progressTrack}>
                <View
                  style={[
                    styles.progressFill,
                    {
                      backgroundColor: CLASS_COLORS[item],
                      width: percentWidth(amount, total),
                    },
                  ]}
                />
              </View>

              <BodyText
                size={10}
                tone={colors.muted}
                style={styles.percentLabel}
              >
                {share.toFixed(1)}%
              </BodyText>
            </View>
          </View>
        );
      })}
    </View>
  );
}

// ==========================================
// FARMER DETAIL LINK
// ==========================================

function FarmerDetailLink({
  farmerId,
  farmerName,
  filters,
}: {
  farmerId: string;
  farmerName: string;
  filters: AnalyticsFilters;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`View ${farmerName} purchase records`}
      onPress={() => openFarmer(farmerId, filters)}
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
  );
}

// ==========================================
// FARMER RANKING CHART
// ==========================================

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
      <CardHeading
        title="Farmer supply ranking"
        description="Supply quantity by farmer and classification"
        icon="bar-chart-outline"
      />

      <Legend />

      <BodyText size={11} tone={colors.muted} style={styles.scaleLabel}>
        Highest plotted value: {kg(maximum)}
      </BodyText>

      {farmers.length === 0 ? (
        <EmptyState
          title="No matching farmers"
          message="No farmer purchases match the selected filters."
          icon="people-outline"
        />
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator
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
                accessibilityLabel={`${farmer.farmerName}, ${kg(farmer.totalKg)}`}
                accessibilityState={{
                  selected: active,
                }}
                style={[styles.farmerColumn, active && styles.selectedColumn]}
              >
                <StackedBar
                  total={farmer.totalKg}
                  maximum={maximum}
                  classification={farmer.classificationKg}
                />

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
          <View style={styles.cardHeading}>
            <View style={styles.headingIcon}>
              <Ionicons
                name="person-outline"
                size={20}
                color={colors.primary}
              />
            </View>

            <View style={styles.headingContent}>
              <BodyText size={14} weight="bold" tone={colors.primary}>
                {selected.farmerName}
              </BodyText>

              <BodyText size={11} tone={colors.secondary}>
                {selected.farmerId}
              </BodyText>
            </View>
          </View>

          <BodyText size={23} weight="bold" tone={colors.primary}>
            {kg(selected.totalKg)}
          </BodyText>

          <BodyText size={11} tone={colors.secondary}>
            {selected.purchaseCount} purchases
            {" · "}
            {selected.lineCount} batch lines
          </BodyText>

          <ClassificationBreakdown
            classification={selected.classificationKg}
            total={selected.totalKg}
          />

          <FarmerDetailLink
            farmerId={selected.farmerId}
            farmerName={selected.farmerName}
            filters={filters}
          />
        </View>
      )}

      <View style={styles.chartHint}>
        <Ionicons name="hand-left-outline" size={15} color={colors.secondary} />

        <BodyText size={11} tone={colors.muted} style={styles.flexText}>
          Swipe and tap a farmer to view exact quantities and classification
          shares.
        </BodyText>
      </View>
    </Surface>
  );
}

// ==========================================
// MONTHLY / ANNUAL SUPPLY TREND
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
      <CardHeading
        title="Cocoon supply trend"
        description="Recorded supply quantities in kilograms"
        icon="stats-chart-outline"
      />

      <Legend />

      <BodyText size={11} tone={colors.muted} style={styles.scaleLabel}>
        Highest plotted value: {kg(maximum)}
      </BodyText>

      {report.buckets.length === 0 ? (
        <EmptyState
          title="No supply recorded"
          message="No matching purchases are available in this reporting range."
          icon="bar-chart-outline"
        />
      ) : (
        <>
          {maximum <= 0 && (
            <Notice>
              There are no positive supply quantities in this selection.
            </Notice>
          )}

          <ScrollView
            horizontal
            nestedScrollEnabled
            showsHorizontalScrollIndicator
            contentContainerStyle={styles.chartScrollContent}
          >
            {report.buckets.map((bucket) => {
              const total = bucket.totals?.totalKg ?? 0;

              const active = selected?.key === bucket.key;

              return (
                <Pressable
                  key={bucket.key}
                  accessibilityRole="button"
                  accessibilityState={{
                    selected: active,
                  }}
                  accessibilityLabel={`${bucket.label}: ${
                    bucket.totals ? kg(total) : "not available"
                  }`}
                  onPress={() => setSelectedKey(bucket.key)}
                  style={[styles.farmerColumn, active && styles.selectedColumn]}
                >
                  <StackedBar
                    total={total}
                    maximum={maximum}
                    classification={bucket.totals?.classificationKg ?? {}}
                  />

                  <BodyText
                    size={10}
                    tone={active ? colors.primary : colors.muted}
                    style={styles.farmerAxisLabel}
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
        </>
      )}

      {selected && (
        <View style={styles.selectedDetails}>
          <View style={styles.legendItem}>
            <Ionicons
              name="calendar-outline"
              size={17}
              color={colors.primary}
            />

            <BodyText size={13} weight="semibold" tone={colors.primary}>
              {selected.label}
              {selected.status === "in-progress" ? " · To date" : ""}
            </BodyText>
          </View>

          {selected.totals ? (
            <>
              <BodyText size={23} weight="bold" tone={colors.primary}>
                {kg(selected.totals.totalKg)}
              </BodyText>

              <BodyText size={11} tone={colors.secondary}>
                {selected.totals.purchaseCount} purchases ·{" "}
                {selected.totals.farmerCount} farmers
              </BodyText>

              <ClassificationBreakdown
                classification={selected.totals.classificationKg}
                total={selected.totals.totalKg}
              />
            </>
          ) : (
            <BodyText size={12} tone={colors.muted}>
              {selected.status === "future"
                ? "Future period — not yet available."
                : "Supply data unavailable."}
            </BodyText>
          )}
        </View>
      )}

      <View style={styles.chartHint}>
        <Ionicons
          name="information-circle-outline"
          size={16}
          color={colors.secondary}
        />

        <BodyText size={11} tone={colors.muted} style={styles.flexText}>
          {report.activeMonthsOnly
            ? "Custom range shows only months with matching purchases. "
            : ""}
          Swipe and tap a period to view exact supply quantities.
        </BodyText>
      </View>
    </Surface>
  );
}

// ==========================================
// REUSABLE QUANTITY ROW
// ==========================================

function AmountRow({ label, amount }: { label: string; amount: number }) {
  return (
    <View style={styles.amountRow}>
      <BodyText size={12} tone={colors.secondary} style={styles.flexText}>
        {label}
      </BodyText>

      <BodyText size={13} weight="semibold" tone={colors.primary}>
        {kg(amount)}
      </BodyText>
    </View>
  );
}

// ==========================================
// PAGINATION
// ==========================================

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
          <Ionicons
            name="chevron-down-outline"
            size={18}
            color={colors.primary}
          />

          <BodyText size={12} weight="semibold" tone={colors.primary}>
            Load {Math.min(PAGE_SIZE, count - limit)} more
          </BodyText>
        </Pressable>
      )}
    </View>
  );
}

// ==========================================
// FARMER SUPPLY REPORT
// ==========================================

function SupplyReport({ report }: { report: FarmerPeriodReport }) {
  const [limit, setLimit] = useState(PAGE_SIZE);

  const totals = report.totals;

  return (
    <>
      {/* Classification breakdown */}

      <Surface style={styles.reportCard}>
        <CardHeading
          title="Classification breakdown"
          description="Share of total matching cocoon supply"
          icon="pie-chart-outline"
        />

        <ClassificationBreakdown
          classification={totals.classificationKg}
          total={totals.totalKg}
        />

        <View style={styles.totalBox}>
          <BodyText size={12} weight="semibold" tone="#DCEBDD">
            Total cocoon supply
          </BodyText>

          <BodyText size={25} weight="bold" tone="#FFFFFF">
            {kg(totals.totalKg)}
          </BodyText>
        </View>
      </Surface>

      {/* Silkworm code breakdown */}

      <Surface style={styles.reportCard}>
        <CardHeading
          title="Silkworm Code breakdown"
          description="Supply distribution by selected code"
          icon="layers-outline"
        />

        {FARMER_SILKWORM_CODES.filter(
          (item) =>
            report.filters.silkwormCode === "All" ||
            item === report.filters.silkwormCode,
        ).map((item) => {
          const amount = totals.silkwormKg[item];

          return (
            <View key={item} style={styles.breakdownItem}>
              <AmountRow label={item} amount={amount} />

              <View style={styles.progressRow}>
                <View style={styles.progressTrack}>
                  <View
                    style={[
                      styles.progressFill,
                      {
                        backgroundColor: DARK_GREEN,
                        width: percentWidth(amount, totals.totalKg),
                      },
                    ]}
                  />
                </View>

                <BodyText
                  size={10}
                  tone={colors.muted}
                  style={styles.percentLabel}
                >
                  {percentage(amount, totals.totalKg).toFixed(1)}%
                </BodyText>
              </View>
            </View>
          );
        })}
      </Surface>

      {/* Supply by period table */}

      <Surface style={styles.reportCard}>
        <CardHeading
          title="Supply by period"
          description="Detailed reporting period totals"
          icon="list-outline"
        />

        <BodyText size={11} tone={colors.muted} style={styles.noteText}>
          Farmer counts are unique within each row. Report totals count each
          farmer once within the full selected period.
        </BodyText>

        <View style={styles.tableContainer}>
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

              {report.buckets.map((bucket, index) => (
                <View
                  key={bucket.key}
                  style={[
                    styles.tableRow,
                    index % 2 === 1 && styles.alternateRow,
                  ]}
                >
                  <BodyText
                    size={11}
                    weight="semibold"
                    tone={colors.primary}
                    style={styles.cell}
                  >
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
                    weight="bold"
                    tone={colors.primary}
                    style={styles.cell}
                  >
                    {value}
                  </BodyText>
                ))}
              </View>
            </View>
          </ScrollView>
        </View>

        <BodyText size={10} tone={colors.muted} style={styles.noteText}>
          * To date. — Not yet available. Swipe horizontally to see all columns.{" "}
          {report.activeMonthsOnly
            ? "Custom range shows matching months only."
            : ""}
        </BodyText>
      </Surface>

      {/* Individual farmer contribution ranking */}

      <Surface style={styles.reportCard}>
        <CardHeading
          title="Farmer supply contributions"
          description={`${report.farmers.length} matching farmers`}
          icon="people-outline"
        />

        {report.farmers.length === 0 && (
          <EmptyState
            title="No matching farmers"
            message="Try changing your reporting period or farmer filters."
            icon="people-outline"
          />
        )}

        {report.farmers.slice(0, limit).map((farmer, index) => {
          const share = percentage(farmer.totalKg, totals.totalKg);

          return (
            <Pressable
              key={farmer.farmerId}
              accessibilityRole="button"
              accessibilityLabel={`View ${farmer.farmerName} details`}
              onPress={() => openFarmer(farmer.farmerId, report.filters)}
              style={styles.rankingCard}
            >
              <View style={styles.rankingHeader}>
                <View style={styles.rankNumber}>
                  <BodyText size={12} weight="bold" tone={colors.primary}>
                    {index + 1}
                  </BodyText>
                </View>

                <View style={styles.headingContent}>
                  <BodyText size={13} weight="bold" tone={colors.primary}>
                    {farmer.farmerName}
                  </BodyText>

                  <BodyText size={10} tone={colors.muted}>
                    {farmer.farmerId}
                  </BodyText>
                </View>

                <Ionicons
                  name="chevron-forward-outline"
                  size={17}
                  color={colors.secondary}
                />
              </View>

              <View style={styles.amountRow}>
                <BodyText size={18} weight="bold" tone={colors.primary}>
                  {kg(farmer.totalKg)}
                </BodyText>

                <BodyText size={11} weight="semibold" tone={colors.secondary}>
                  {share.toFixed(1)}%
                </BodyText>
              </View>

              <View style={styles.progressTrack}>
                <View
                  style={[
                    styles.progressFill,
                    {
                      backgroundColor: DARK_GREEN,
                      width: percentWidth(farmer.totalKg, totals.totalKg),
                    },
                  ]}
                />
              </View>

              <BodyText size={11} tone={colors.muted}>
                {farmer.purchaseCount} purchases
                {" · "}
                {farmer.lineCount} batch lines
              </BodyText>

              <BodyText size={11} tone={colors.secondary}>
                Share of total matching supply
              </BodyText>
            </Pressable>
          );
        })}

        <LoadMore
          count={report.farmers.length}
          limit={limit}
          onPress={() => setLimit((previous) => previous + PAGE_SIZE)}
        />
      </Surface>
    </>
  );
}

// ==========================================
// PURCHASE RECORDS
// ==========================================

function PurchaseRecords({ report }: { report: FarmerPeriodReport }) {
  const [limit, setLimit] = useState(PAGE_SIZE);

  return (
    <>
      {report.records.length === 0 && (
        <Surface style={styles.reportCard}>
          <EmptyState
            title="No matching purchases"
            message="Change your reporting period or filters to view other purchase records."
            icon="receipt-outline"
          />
        </Surface>
      )}

      {report.records.slice(0, limit).map((purchase) => (
        <Surface key={purchase.id} style={styles.reportCard}>
          <CardHeading
            title={purchase.farmerName}
            description={purchase.farmerId}
            icon="receipt-outline"
          />

          <View style={styles.purchaseDate}>
            <Ionicons
              name="calendar-outline"
              size={16}
              color={colors.secondary}
            />

            <BodyText size={11} tone={colors.secondary}>
              {purchase.purchaseDate}
            </BodyText>
          </View>

          <BodyText size={10} tone={colors.muted}>
            Purchase ID: {purchase.id}
          </BodyText>

          <View style={styles.divider} />

          <BodyText size={12} weight="semibold" tone={colors.primary}>
            Purchased batch lines
          </BodyText>

          {/* Preserve original purchase grouping */}

          {purchase.lines.map((line) => (
            <View key={line.lineIndex} style={styles.batchCard}>
              <View style={styles.amountRow}>
                <View style={styles.batchIcon}>
                  <Ionicons
                    name="cube-outline"
                    size={17}
                    color={colors.secondary}
                  />
                </View>

                <BodyText
                  size={12}
                  weight="semibold"
                  tone={colors.primary}
                  style={styles.flexText}
                >
                  {line.batchId}
                </BodyText>

                <BodyText size={13} weight="bold" tone={colors.primary}>
                  {kg(line.quantityKg)}
                </BodyText>
              </View>

              <View style={styles.badgeRow}>
                <View style={styles.classBadge}>
                  <View
                    style={[
                      styles.legendDot,
                      {
                        backgroundColor: CLASS_COLORS[line.classification],
                      },
                    ]}
                  />

                  <BodyText size={11} weight="semibold" tone={colors.secondary}>
                    Class {line.classification}
                  </BodyText>
                </View>

                <View style={styles.codeBadge}>
                  <BodyText size={11} tone={colors.secondary}>
                    {line.silkwormCode}
                  </BodyText>
                </View>
              </View>
            </View>
          ))}

          <View style={styles.matchingTotal}>
            <AmountRow label="Matching supply" amount={purchase.totalKg} />
          </View>

          <BodyText size={11} tone={colors.muted}>
            {purchase.lines.length} of {purchase.originalLineCount} purchase
            lines shown
          </BodyText>

          <FarmerDetailLink
            farmerId={purchase.farmerId}
            farmerName={purchase.farmerName}
            filters={report.filters}
          />
        </Surface>
      ))}

      <LoadMore
        count={report.records.length}
        limit={limit}
        onPress={() => setLimit((previous) => previous + PAGE_SIZE)}
      />
    </>
  );
}

// ==========================================
// MAIN FARMER ANALYTICS REPORT
// ==========================================

export default function FarmerAnalyticsReportSection() {
  const [purchases, setPurchases] = useState<AnalyticsPurchase[]>([]);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState("");

  const [invalidCount, setInvalidCount] = useState(0);

  const [retryKey, setRetryKey] = useState(0);

  const [now, setNow] = useState(Date.now);

  const current = currentFarmerPeriod(now);

  const [mode, setMode] = useState<Mode>("monthly");

  const [selectedYear, setSelectedYear] = useState(current.year);

  const [selectedMonth, setSelectedMonth] = useState(current.month);

  const [dropdown, setDropdown] = useState<Dropdown | null>(null);

  const [view, setView] = useState<ReportView>("Graphs");

  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [farmerSearch, setFarmerSearch] = useState("");

  const [classification, setClassification] = useState<CocoonClass | "All">(
    "All",
  );

  const [silkwormCode, setSilkwormCode] = useState<SilkwormCode | "All">("All");

  // Existing read-only purchase listener.
  // No new Firestore writes or collections.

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

        setError(
          "Unable to load farmer purchases. Check read permissions or your connection.",
        );

        setLoading(false);
      },
    );
  }, [retryKey]);

  // Preserve existing Philippine calendar cutoff.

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
  // REPORTING PERIOD
  // ========================================

  const years = useMemo(
    () => availableFarmerYears(purchases, now),
    [purchases, now],
  );

  const year = years.includes(selectedYear) ? selectedYear : current.year;

  const monthLimit = year === current.year ? current.month : 12;

  const month = Math.min(selectedMonth, monthLimit);

  const period: FarmerReportingPeriod =
    mode === "custom"
      ? { mode, dateFrom, dateTo }
      : mode === "annual"
        ? { mode, year }
        : { mode, year, month };

  // Existing reporting service.
  // All views use the same filtered data.

  const report = buildFarmerPeriodReport(
    purchases,
    period,
    {
      classification,
      silkwormCode,
      farmerSearch,
    },
    now,
  );

  // Reset selected graph periods and pagination
  // when filters change, not on data refresh.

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
    const latest = currentFarmerPeriod(Date.now());

    setNow(Date.now());
    setMode("monthly");

    setSelectedYear(latest.year);
    setSelectedMonth(latest.month);

    setDateFrom("");
    setDateTo("");
    setFarmerSearch("");

    setClassification("All");
    setSilkwormCode("All");

    setDropdown(null);
  }

  function retryReports() {
    setLoading(true);
    setError("");
    setRetryKey((previous) => previous + 1);
  }

  // ========================================
  // LOADING AND ERROR STATES
  // ========================================

  if (loading) {
    return (
      <Surface style={styles.stateCard}>
        <ActivityIndicator color={colors.primary} size="large" />

        <BodyText
          size={14}
          weight="bold"
          tone={colors.primary}
          style={styles.stateText}
        >
          Loading farmer reports
        </BodyText>

        <BodyText size={12} tone={colors.muted} style={styles.centerText}>
          Retrieving original farmer purchase records.
        </BodyText>
      </Surface>
    );
  }

  if (error) {
    return (
      <Surface style={styles.stateCard}>
        <Ionicons name="alert-circle-outline" size={34} color={colors.danger} />

        <BodyText size={15} weight="bold" tone={colors.primary}>
          Farmer reports unavailable
        </BodyText>

        <BodyText size={12} tone={colors.muted} style={styles.centerText}>
          {error}
        </BodyText>

        <Pressable
          accessibilityRole="button"
          onPress={retryReports}
          style={styles.retryButton}
        >
          <Ionicons name="refresh-outline" size={17} color={colors.surface} />

          <BodyText size={12} weight="semibold" tone={colors.surface}>
            Try again
          </BodyText>
        </Pressable>
      </Surface>
    );
  }

  return (
    <View>
      {/* Reporting period */}

      <View style={styles.section}>
        <SectionHeading
          title="Reporting period"
          caption="Farmer purchases by Philippine calendar date"
        />

        <Surface style={styles.filterCard}>
          <CardHeading
            title="Select reporting period"
            icon="calendar-outline"
          />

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
              <BodyText
                size={12}
                weight="semibold"
                tone={colors.primary}
                style={styles.codeHeading}
              >
                Purchase date range
              </BodyText>

              <View style={styles.dateRow}>
                <View style={styles.dateColumn}>
                  <BodyText size={11} tone={colors.secondary}>
                    From
                  </BodyText>

                  <TextInput
                    accessibilityLabel="Purchase start date"
                    value={dateFrom}
                    onChangeText={setDateFrom}
                    placeholder="YYYY-MM-DD"
                    placeholderTextColor="#9BA79D"
                    maxLength={10}
                    autoCorrect={false}
                    autoCapitalize="none"
                    style={styles.input}
                  />
                </View>

                <View style={styles.dateColumn}>
                  <BodyText size={11} tone={colors.secondary}>
                    To
                  </BodyText>

                  <TextInput
                    accessibilityLabel="Purchase end date"
                    value={dateTo}
                    onChangeText={setDateTo}
                    placeholder="YYYY-MM-DD"
                    placeholderTextColor="#9BA79D"
                    maxLength={10}
                    autoCorrect={false}
                    autoCapitalize="none"
                    style={styles.input}
                  />
                </View>
              </View>

              <BodyText size={11} tone={colors.muted} style={styles.noteText}>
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
                    (label, index) => ({
                      label,
                      value: index + 1,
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
            <View style={styles.activePeriodBox}>
              <Ionicons
                name="calendar-outline"
                size={20}
                color={colors.primary}
              />

              <View style={styles.headingContent}>
                <BodyText size={13} weight="bold" tone={colors.primary}>
                  {report.label}
                </BodyText>

                <BodyText size={11} tone={colors.secondary}>
                  Philippine time
                  {report.toDate ? " · To date" : ""}
                </BodyText>
              </View>
            </View>
          ) : (
            <Notice warning>
              Use valid YYYY-MM-DD dates, with From no later than To or today.
            </Notice>
          )}
        </Surface>
      </View>

      {/* Farmer filters */}

      <View style={styles.section}>
        <SectionHeading
          title="Farmer filters"
          caption="Filter purchases before comparing farmers"
        />

        <Surface style={styles.filterCard}>
          <View style={styles.filterHeader}>
            <View style={styles.headingIcon}>
              <Ionicons
                name="options-outline"
                size={21}
                color={colors.primary}
              />
            </View>

            <View style={styles.headingContent}>
              <BodyText size={14} weight="bold" tone={colors.primary}>
                Purchase filters
              </BodyText>
            </View>

            <Pressable
              accessibilityRole="button"
              onPress={clearFilters}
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
          </View>

          <BodyText size={12} weight="semibold" tone={colors.primary}>
            Farmer name or ID
          </BodyText>

          <View style={styles.searchBox}>
            <Ionicons
              name="search-outline"
              size={19}
              color={colors.secondary}
            />

            <TextInput
              accessibilityLabel="Search farmer name or ID"
              value={farmerSearch}
              onChangeText={setFarmerSearch}
              placeholder="Search farmer"
              placeholderTextColor="#9BA79D"
              autoCorrect={false}
              style={styles.searchInput}
            />

            {farmerSearch !== "" && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Clear farmer search"
                onPress={() => setFarmerSearch("")}
                style={styles.clearSearch}
              >
                <Ionicons
                  name="close-circle"
                  size={19}
                  color={colors.secondary}
                />
              </Pressable>
            )}
          </View>

          <BodyText
            size={12}
            weight="semibold"
            tone={colors.primary}
            style={styles.codeHeading}
          >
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
            showsHorizontalScrollIndicator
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

          {report && (
            <View style={styles.filterResult}>
              <Ionicons
                name="filter-outline"
                size={16}
                color={colors.secondary}
              />

              <BodyText size={11} weight="semibold" tone={colors.secondary}>
                {report.totals.purchaseCount} matching purchases ·{" "}
                {report.totals.farmerCount} farmers
              </BodyText>
            </View>
          )}
        </Surface>
      </View>

      {/* Data quality warnings */}

      {invalidCount > 0 && (
        <Notice warning>
          {invalidCount} invalid purchase record(s) excluded across loaded
          records. Totals may be incomplete.
        </Notice>
      )}

      {!!report?.futurePurchaseCount && (
        <Notice warning>
          {report.futurePurchaseCount} future-dated purchase record(s) excluded
          across loaded records.
        </Notice>
      )}

      {/* Invalid dates do not display zero totals */}

      {!report && (
        <Surface style={styles.stateCard}>
          <EmptyState
            title="Check reporting dates"
            message="Enter a valid date range or reset your report filters."
            icon="calendar-outline"
          />
        </Surface>
      )}

      {/* Valid report content */}

      {report && (
        <>
          {/* Summary */}

          <View style={styles.section}>
            <SectionHeading
              title="Farmer supply summary"
              caption={`${report.label}${
                report.toDate ? " · To date" : ""
              } · Genuine purchases only`}
            />

            <View style={styles.heroCard}>
              <View style={styles.heroHeader}>
                <View style={styles.heroIcon}>
                  <Ionicons name="leaf-outline" size={24} color="#FFFFFF" />
                </View>

                <View style={styles.headingContent}>
                  <BodyText size={12} weight="semibold" tone="#DCEBDD">
                    Total cocoon supply
                  </BodyText>

                  <BodyText size={11} tone="#DCEBDD">
                    Matching farmer purchases
                  </BodyText>
                </View>
              </View>

              <BodyText
                size={30}
                weight="bold"
                tone="#FFFFFF"
                style={styles.heroValue}
              >
                {kg(report.totals.totalKg)}
              </BodyText>

              <View style={styles.heroFooter}>
                <Ionicons name="people-outline" size={17} color="#DCEBDD" />

                <BodyText size={12} tone="#DCEBDD">
                  {report.totals.farmerCount} supplying farmers
                </BodyText>
              </View>
            </View>

            <View style={styles.statsRow}>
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

            <Surface style={styles.reportCard}>
              <CardHeading
                title="Cocoon classification"
                description="Percentage of matching supply"
                icon="pie-chart-outline"
              />

              <ClassificationBreakdown
                classification={report.totals.classificationKg}
                total={report.totals.totalKg}
              />
            </Surface>
          </View>

          {report.totals.purchaseCount === 0 && (
            <Notice>
              No purchases match these filters. Try another reporting period or
              farmer selection.
            </Notice>
          )}

          {/* Report view selector */}

          <View style={styles.section}>
            <SectionHeading
              title="Detailed reports"
              caption="View charts, supply totals or purchase records"
            />

            <View style={styles.reportTabs}>
              {(["Graphs", "Supply Report", "Records"] as const).map((item) => (
                <Pressable
                  key={item}
                  accessibilityRole="button"
                  accessibilityState={{
                    selected: view === item,
                  }}
                  onPress={() => setView(item)}
                  style={[styles.reportTab, view === item && styles.activeChip]}
                >
                  <Ionicons
                    name={
                      item === "Graphs"
                        ? "bar-chart-outline"
                        : item === "Supply Report"
                          ? "document-text-outline"
                          : "receipt-outline"
                    }
                    size={19}
                    color={view === item ? colors.surface : colors.secondary}
                  />

                  <BodyText
                    size={11}
                    weight="semibold"
                    tone={view === item ? colors.surface : colors.secondary}
                  >
                    {item}
                  </BodyText>
                </Pressable>
              ))}
            </View>
          </View>

          {/* Graph view */}

          {view === "Graphs" && (
            <>
              <View style={styles.section}>
                <SectionHeading
                  title={
                    mode === "monthly"
                      ? "Monthly farmer supply"
                      : mode === "annual"
                        ? "Annual farmer supply"
                        : "Custom farmer supply"
                  }
                  caption={
                    mode === "monthly"
                      ? "Supply by date range within the month"
                      : mode === "annual"
                        ? "Supply by calendar month"
                        : "Supply by matching purchase month"
                  }
                />

                <SupplyTrend key={`trend-${filterKey}`} report={report} />
              </View>

              <View style={styles.section}>
                <SectionHeading
                  title="Supplier comparison"
                  caption="Compare recorded farmer supply quantities"
                />

                <FarmerChart
                  key={`farmers-${filterKey}`}
                  farmers={report.farmers}
                  filters={report.filters}
                />
              </View>
            </>
          )}

          {/* Supply report view */}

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

          {/* Purchase records view */}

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

      {/* Existing report calculation explanation */}

      <View style={styles.footerNote}>
        <Ionicons
          name="information-circle-outline"
          size={20}
          color={colors.secondary}
        />

        <View style={styles.headingContent}>
          <BodyText size={12} weight="semibold" tone={colors.primary}>
            How farmer supply is calculated
          </BodyText>

          <BodyText size={11} tone={colors.secondary} style={styles.noteText}>
            Farmer supply is calculated only from original Farmer Purchase
            lines. Opening Stock, general Stock-In and Production are excluded.
            Purchase dates determine the reporting period.
          </BodyText>
        </View>
      </View>
    </View>
  );
}

// ==========================================
// STYLES
// ==========================================

const styles = StyleSheet.create({
  section: {
    marginTop: 27,
  },

  flexText: {
    flex: 1,
  },

  centerText: {
    textAlign: "center",
    lineHeight: 19,
  },

  noteText: {
    lineHeight: 18,
  },

  cardHeading: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  headingContent: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },

  headingIcon: {
    width: 41,
    height: 41,
    borderRadius: 12,
    backgroundColor: LIGHT_GREEN,
    alignItems: "center",
    justifyContent: "center",
  },

  filterCard: {
    padding: 16,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: colors.border,
  },

  filterHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 17,
  },

  resetButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    padding: 8,
  },

  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: "#F7F9F6",
    borderRadius: 11,
    paddingHorizontal: 11,
    fontSize: 12,
    color: colors.text,
    marginTop: 8,
    marginBottom: 14,
  },

  dateRow: {
    flexDirection: "row",
    gap: 9,
    marginTop: 12,
  },

  dateColumn: {
    flex: 1,
    minWidth: 0,
  },

  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 11,
    backgroundColor: "#F7F9F6",
    minHeight: 49,
    paddingHorizontal: 12,
    marginTop: 9,
  },

  searchInput: {
    flex: 1,
    minWidth: 0,
    fontSize: 13,
    color: colors.text,
    paddingVertical: 12,
  },

  clearSearch: {
    padding: 6,
  },

  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 11,
  },

  chip: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 13,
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

  codeHeading: {
    marginTop: 19,
  },

  codeRow: {
    gap: 8,
    paddingTop: 11,
    paddingBottom: 6,
  },

  dropdownRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    marginTop: 17,
  },

  dropdownColumn: {
    flex: 1,
    minWidth: 0,
    gap: 8,
  },

  dropdown: {
    minHeight: 49,
    paddingHorizontal: 12,
    paddingVertical: 8,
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
    overflow: "hidden",
    backgroundColor: colors.surface,
  },

  dropdownOption: {
    minHeight: 44,
    paddingHorizontal: 11,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  activePeriodBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 13,
    marginTop: 16,
    backgroundColor: LIGHT_GREEN,
    borderWidth: 1,
    borderColor: GREEN_BORDER,
    borderRadius: 12,
  },

  filterResult: {
    marginTop: 15,
    padding: 11,
    backgroundColor: LIGHT_GREEN,
    borderRadius: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },

  heroCard: {
    backgroundColor: DARK_GREEN,
    borderRadius: 18,
    padding: 19,
    marginBottom: 12,
    gap: 13,
  },

  heroHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  heroIcon: {
    width: 43,
    height: 43,
    borderRadius: 13,
    backgroundColor: "#3D5846",
    alignItems: "center",
    justifyContent: "center",
  },

  heroValue: {
    letterSpacing: -0.7,
  },

  heroFooter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#526B59",
  },

  statsRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 12,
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
    backgroundColor: LIGHT_GREEN,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },

  statValue: {
    marginVertical: 8,
  },

  reportTabs: {
    flexDirection: "row",
    gap: 5,
    backgroundColor: "#EDF2EB",
    padding: 5,
    borderRadius: 13,
  },

  reportTab: {
    flex: 1,
    minWidth: 0,
    minHeight: 62,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 5,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "transparent",
  },

  chartCard: {
    padding: 16,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: colors.border,
  },

  legendRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 14,
    marginTop: 15,
  },

  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },

  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 3,
  },

  scaleLabel: {
    marginTop: 14,
  },

  chartScrollContent: {
    paddingTop: 12,
    paddingBottom: 7,
    gap: 6,
  },

  farmerColumn: {
    width: 72,
    alignItems: "center",
    paddingHorizontal: 5,
    paddingVertical: 8,
    borderRadius: 10,
    minHeight: CHART_HEIGHT + 47,
    gap: 4,
  },

  selectedColumn: {
    backgroundColor: LIGHT_GREEN,
  },

  barArea: {
    height: CHART_HEIGHT,
    width: "100%",
    alignItems: "flex-end",
    flexDirection: "row",
    justifyContent: "center",
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    marginBottom: 7,
  },

  stackedBar: {
    width: 27,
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
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: GREEN_BORDER,
    backgroundColor: LIGHT_GREEN,
    gap: 9,
  },

  breakdownGroup: {
    gap: 13,
    marginVertical: 5,
  },

  breakdownItem: {
    gap: 7,
  },

  amountRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },

  progressRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },

  progressTrack: {
    flex: 1,
    minHeight: 8,
    height: 8,
    borderRadius: 5,
    overflow: "hidden",
    backgroundColor: "#DCE5DA",
  },

  progressFill: {
    height: "100%",
    borderRadius: 5,
  },

  percentLabel: {
    minWidth: 43,
    textAlign: "right",
  },

  chartHint: {
    marginTop: 13,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 7,
  },

  detailLink: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 6,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 13,
    minHeight: 42,
  },

  emptyState: {
    alignItems: "center",
    paddingHorizontal: 13,
    paddingVertical: 23,
    gap: 9,
  },

  emptyIcon: {
    width: 53,
    height: 53,
    borderRadius: 16,
    backgroundColor: LIGHT_GREEN,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },

  stateCard: {
    marginTop: 24,
    padding: 26,
    alignItems: "center",
    borderRadius: 17,
    gap: 11,
  },

  stateText: {
    marginTop: 10,
    textAlign: "center",
  },

  retryButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primary,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 11,
    gap: 7,
    marginTop: 5,
  },

  notice: {
    marginTop: 13,
    padding: 13,
    borderRadius: 11,
    backgroundColor: LIGHT_GREEN,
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

  reportCard: {
    padding: 16,
    gap: 12,
    marginBottom: 12,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: colors.border,
  },

  totalBox: {
    backgroundColor: DARK_GREEN,
    padding: 15,
    borderRadius: 13,
    gap: 7,
    marginTop: 5,
  },

  tableContainer: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    overflow: "hidden",
  },

  tableRow: {
    flexDirection: "row",
    minHeight: 44,
    alignItems: "center",
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },

  tableHeader: {
    backgroundColor: LIGHT_GREEN,
  },

  alternateRow: {
    backgroundColor: "#F7F9F6",
  },

  cell: {
    width: 100,
    paddingHorizontal: 8,
    paddingVertical: 9,
    textAlign: "right",
  },

  rankingCard: {
    padding: 13,
    gap: 10,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: "#F7F9F6",
  },

  rankingHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  rankNumber: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: LIGHT_GREEN,
    alignItems: "center",
    justifyContent: "center",
  },

  purchaseDate: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: LIGHT_GREEN,
    alignSelf: "flex-start",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },

  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: 2,
  },

  batchCard: {
    padding: 11,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: "#F7F9F6",
    gap: 9,
  },

  batchIcon: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: LIGHT_GREEN,
    alignItems: "center",
    justifyContent: "center",
  },

  badgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 7,
  },

  classBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: LIGHT_GREEN,
    borderRadius: 7,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },

  codeBadge: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 7,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },

  matchingTotal: {
    backgroundColor: LIGHT_GREEN,
    padding: 13,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: GREEN_BORDER,
  },

  loadArea: {
    alignItems: "center",
    gap: 9,
    paddingVertical: 9,
  },

  loadButton: {
    minHeight: 43,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 18,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    backgroundColor: "#F7F9F6",
  },

  footerNote: {
    marginTop: 26,
    marginBottom: 13,
    padding: 14,
    borderRadius: radius.small,
    backgroundColor: colors.primarySoft,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
});

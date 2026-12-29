import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ComponentProps,
} from "react";

import Ionicons from "@expo/vector-icons/Ionicons";

import { router, useFocusEffect } from "expo-router";

import { collection, onSnapshot, Timestamp } from "firebase/firestore";

import {
  ActivityIndicator,
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";

import { BodyText, Page, Surface } from "@/components/ui/kit";

import { inventoryOriginLabel } from "@/features/inventory/inventoryService";

import {
  subscribeToProductionRecords,
  type ProductionRecord,
} from "@/features/production/productionService";

import { db } from "@/services/firebase/config";

import { colors, fonts } from "@/theme/tokens";

// ==========================================
// ARCHIVE TYPES
// ==========================================

// Read-only archive.
// Inventory uses its original registration date.
// Inventory quantities represent current stock,
// not historical month-end balances.

type ArchiveCategory = "movements" | "production" | "purchases" | "inventory";

type ArchiveKind = "movement" | "production" | "purchase" | "inventory";

type IconName = ComponentProps<typeof Ionicons>["name"];

type DropdownField = "year" | "month";

interface ArchiveEntry {
  id: string;
  kind: ArchiveKind;
  monthKey: string;
  sortTime: number;
  title: string;
  subtitle: string;
  dateLabel: string;
  badge: string;
  quantityLabel: string;
  description: string;
  detailLines: string[];
  searchText: string;
}

interface DropdownOption {
  value: string;
  label: string;
}

const UNDATED = "undated";
const PAGE_SIZE = 10;
const PH_OFFSET = 8 * 60 * 60 * 1000;

const CATEGORIES: {
  key: ArchiveCategory;
  label: string;
  icon: IconName;
}[] = [
  {
    key: "movements",
    label: "Stock Movements",
    icon: "swap-horizontal-outline",
  },
  {
    key: "production",
    label: "Production",
    icon: "layers-outline",
  },
  {
    key: "purchases",
    label: "Farmer Purchases",
    icon: "leaf-outline",
  },
  {
    key: "inventory",
    label: "Inventory",
    icon: "cube-outline",
  },
];

// ==========================================
// PHILIPPINE DATE HELPERS
// ==========================================

function philippineMonthNow(): string {
  return new Date(Date.now() + PH_OFFSET).toISOString().slice(0, 7);
}

function monthFromTimestamp(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) {
    return UNDATED;
  }

  return new Date(ms + PH_OFFSET).toISOString().slice(0, 7);
}

function monthFromDateText(value: string): string {
  const match = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.exec(value);

  if (!match) {
    return UNDATED;
  }

  const time = Date.parse(`${value}T00:00:00+08:00`);

  if (!Number.isFinite(time)) {
    return UNDATED;
  }

  const normalized = new Date(time + PH_OFFSET).toISOString().slice(0, 10);

  if (normalized !== value) {
    return UNDATED;
  }

  return `${match[1]}-${match[2]}`;
}

function monthName(monthKey: string): string {
  if (monthKey === UNDATED) {
    return "Undated";
  }

  const [year, month] = monthKey.split("-").map(Number);

  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-PH", {
    month: "long",
    timeZone: "UTC",
  });
}

function fullMonthName(monthKey: string): string {
  if (!monthKey) {
    return "No month selected";
  }

  return monthKey === UNDATED
    ? "Undated records"
    : `${monthName(monthKey)} ${monthKey.slice(0, 4)}`;
}

function dateFromTimestamp(value: unknown): number {
  return value instanceof Timestamp ? value.toMillis() : 0;
}

function formatRecordedAt(ms: number): string {
  if (!ms) {
    return "Date not available";
  }

  return new Date(ms).toLocaleString("en-PH", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function readText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function formatKg(value: number): string {
  return `${value.toFixed(3)} kg`;
}

// ==========================================
// INVENTORY ARCHIVE MAPPING
// ==========================================

function inventoryEntry(
  id: string,
  raw: Record<string, unknown>,
): ArchiveEntry | null {
  if (
    typeof raw.batchId !== "string" ||
    (raw.product !== "Cocoon" && raw.product !== "Raw Silk") ||
    typeof raw.quantityKg !== "number" ||
    !Number.isFinite(raw.quantityKg) ||
    raw.quantityKg < 0 ||
    typeof raw.storageLocation !== "string"
  ) {
    return null;
  }

  // Always use the original registration date.

  const ms = dateFromTimestamp(raw.createdAt);

  const updatedMs = dateFromTimestamp(raw.lastUpdated);

  const source = raw.originalSource;

  const sourceLabel =
    source === "inventory" ||
    source === "production" ||
    source === "stock_movements" ||
    source === "farmer_purchase"
      ? inventoryOriginLabel(source)
      : "Original source not verified";

  const classification =
    raw.product === "Cocoon" ? readText(raw.classification) : "";

  const silkworm = raw.product === "Cocoon" ? readText(raw.silkwormCode) : "";

  const status = raw.quantityKg > 0 ? "In stock" : "Out of stock";

  const details = [
    sourceLabel,
    `Storage: ${raw.storageLocation}`,

    classification ? `Classification: Class ${classification}` : "",

    silkworm ? `Silkworm Code: ${silkworm}` : "",

    `Last updated: ${formatRecordedAt(updatedMs)}`,
    "Quantity shown is current available stock, not month-end stock.",
  ].filter(Boolean);

  return {
    id,
    kind: "inventory",
    monthKey: monthFromTimestamp(ms),
    sortTime: ms,

    title: raw.batchId,

    subtitle: `${raw.product}${raw.isDemo === true ? " · Sample" : ""}`,

    dateLabel: ms
      ? `Registered: ${formatRecordedAt(ms)}`
      : "Registration date unavailable",

    badge: status,

    quantityLabel: `${formatKg(raw.quantityKg)} available now`,

    description: raw.storageLocation,
    detailLines: details,

    searchText: [raw.batchId, raw.product, status, ...details]
      .join(" ")
      .toLowerCase(),
  };
}

// ==========================================
// STOCK MOVEMENT ARCHIVE MAPPING
// ==========================================

function movementEntry(
  id: string,
  raw: Record<string, unknown>,
): ArchiveEntry | null {
  if (
    (raw.product !== "Cocoon" && raw.product !== "Raw Silk") ||
    (raw.direction !== "IN" && raw.direction !== "OUT") ||
    typeof raw.batchId !== "string" ||
    typeof raw.quantityKg !== "number" ||
    !Number.isFinite(raw.quantityKg)
  ) {
    return null;
  }

  const ms = dateFromTimestamp(raw.createdAt);
  const direction = raw.direction;
  const source = readText(raw.source);

  const sourceLabel =
    source === "farmer_purchase" || readText(raw.purchaseId)
      ? "From Farmer Purchase"
      : source === "production" || readText(raw.productionId)
        ? "From Production"
        : source === "general"
          ? "From Stock Movements"
          : "Source not verified";

  const reason = readText(raw.reason);

  const previous =
    typeof raw.previousQuantityKg === "number" &&
    Number.isFinite(raw.previousQuantityKg)
      ? raw.previousQuantityKg
      : null;

  const next =
    typeof raw.newQuantityKg === "number" && Number.isFinite(raw.newQuantityKg)
      ? raw.newQuantityKg
      : null;

  const details = [
    sourceLabel,

    reason ? `Reason: ${reason}` : "",

    previous !== null && next !== null
      ? `Balance: ${formatKg(previous)} → ${formatKg(next)}`
      : "",
  ].filter(Boolean);

  return {
    id,
    kind: "movement",
    monthKey: monthFromTimestamp(ms),
    sortTime: ms,

    title: raw.batchId,
    subtitle: raw.product,
    dateLabel: formatRecordedAt(ms),

    badge: direction === "IN" ? "Stock-In" : "Stock-Out",

    quantityLabel: `${direction === "IN" ? "+" : "−"}${formatKg(raw.quantityKg)}`,

    description: reason,
    detailLines: details,

    searchText: [raw.batchId, raw.product, reason, sourceLabel, direction]
      .join(" ")
      .toLowerCase(),
  };
}

// ==========================================
// PRODUCTION ARCHIVE MAPPING
// ==========================================

function productionEntry(record: ProductionRecord): ArchiveEntry {
  const dateText = readText(record.productionDate);

  const monthKey = monthFromDateText(dateText);

  const time =
    monthKey === UNDATED ? 0 : Date.parse(`${dateText}T12:00:00+08:00`);

  const status =
    record.status === "pending"
      ? "Pending receipt"
      : record.status === "received"
        ? "Received"
        : "Earlier record";

  const notes = readText(record.notes);

  const details = [
    `Status: ${status}`,

    record.storageLocation ? `Storage: ${record.storageLocation}` : "",

    record.classification
      ? `Classification: Class ${record.classification}`
      : "",

    record.silkwormCode ? `Silkworm Code: ${record.silkwormCode}` : "",

    notes ? `Notes: ${notes}` : "",
  ].filter(Boolean);

  return {
    id: record.id,
    kind: "production",
    monthKey,

    sortTime: Number.isFinite(time) ? time : 0,

    title: record.batchId,
    subtitle: record.product,

    dateLabel: dateText || "Production date unavailable",

    badge: status,

    quantityLabel: formatKg(record.quantityProducedKg),

    description: notes,
    detailLines: details,

    searchText: [record.batchId, record.product, status, notes, dateText]
      .join(" ")
      .toLowerCase(),
  };
}

// ==========================================
// FARMER PURCHASE ARCHIVE MAPPING
// ==========================================

function purchaseEntry(
  id: string,
  raw: Record<string, unknown>,
): ArchiveEntry | null {
  if (raw.source !== "farmer_purchase") {
    return null;
  }

  const purchaseDate = readText(raw.purchaseDate);

  const monthKey = monthFromDateText(purchaseDate);

  const recordedMs = dateFromTimestamp(raw.createdAt);

  const effectiveTime =
    monthKey !== UNDATED
      ? Date.parse(`${purchaseDate}T12:00:00+08:00`)
      : recordedMs;

  const farmer = readText(raw.farmerNameSnapshot) || "Farmer name unavailable";

  const farmerId = readText(raw.farmerId);

  const lines = Array.isArray(raw.lines) ? raw.lines.filter(isObject) : [];

  const validQuantities = lines
    .map((line) => line.quantityKg)
    .filter(
      (value): value is number =>
        typeof value === "number" && Number.isFinite(value) && value >= 0,
    );

  const total =
    validQuantities.reduce((sum, value) => sum + Math.round(value * 1000), 0) /
    1000;

  const details = lines.map((line, index) => {
    const batch = readText(line.batchId) || "Batch not available";

    const quantity =
      typeof line.quantityKg === "number" &&
      Number.isFinite(line.quantityKg) &&
      line.quantityKg >= 0
        ? formatKg(line.quantityKg)
        : "Quantity unavailable";

    const classification = readText(line.classification);

    const silkworm = readText(line.silkwormCode);

    return (
      `Line ${index + 1}: ${batch} · ${quantity}` +
      (classification ? ` · Class ${classification}` : "") +
      (silkworm ? ` · ${silkworm}` : "")
    );
  });

  return {
    id,
    kind: "purchase",
    monthKey,

    sortTime: Number.isFinite(effectiveTime) ? effectiveTime : recordedMs,

    title: farmer,

    subtitle: farmerId ? `Farmer ID: ${farmerId}` : "Cocoon purchase",

    dateLabel: purchaseDate || "Purchase date unavailable",

    badge: "Farmer Purchase",

    quantityLabel: validQuantities.length
      ? formatKg(total)
      : "Quantity unavailable",

    description: `${lines.length} purchase ${
      lines.length === 1 ? "line" : "lines"
    }`,

    detailLines: details,

    searchText: [farmer, farmerId, purchaseDate, ...details]
      .join(" ")
      .toLowerCase(),
  };
}

// ==========================================
// NAVIGATION HELPERS
// ==========================================

function backToMore() {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace("/(tabs)/more");
  }
}

function openDetails(item: ArchiveEntry) {
  if (item.kind === "movement") {
    router.push({
      pathname: "/movements/[id]",
      params: { id: item.id },
    });
  } else if (item.kind === "production") {
    router.push({
      pathname: "/production/[id]",
      params: { id: item.id },
    });
  } else if (item.kind === "inventory") {
    router.push({
      pathname: "/inventory/[id]",
      params: { id: item.id },
    });
  }
}

function recordIcon(item: ArchiveEntry): IconName {
  if (item.kind === "movement") {
    return item.badge === "Stock-In" ? "arrow-down" : "arrow-up";
  }

  if (item.kind === "production") {
    return "layers-outline";
  }

  if (item.kind === "inventory") {
    return "cube-outline";
  }

  return "leaf-outline";
}

// ==========================================
// ARCHIVE DROPDOWN
// ==========================================

function ArchiveDropdown({
  label,
  value,
  options,
  expanded,
  onToggle,
  onSelect,
}: {
  label: string;
  value: string;
  options: DropdownOption[];
  expanded: boolean;
  onToggle: () => void;
  onSelect: (value: string) => void;
}) {
  const selectedOption = options.find((option) => option.value === value);

  const disabled = options.length === 0;

  return (
    <View>
      <BodyText
        size={12}
        weight="semibold"
        tone={colors.text}
        style={styles.label}
      >
        {label}
      </BodyText>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${
          selectedOption?.label ?? "Not available"
        }`}
        accessibilityState={{
          expanded,
          disabled,
        }}
        disabled={disabled}
        onPress={onToggle}
        style={[styles.dropdown, expanded && styles.dropdownExpanded]}
      >
        <View style={styles.dropdownText}>
          <BodyText size={13} weight="semibold" tone={colors.primary}>
            {selectedOption?.label ?? "Not available"}
          </BodyText>
        </View>

        <Ionicons
          name={expanded ? "chevron-up" : "chevron-down"}
          size={17}
          color={colors.secondary}
        />
      </Pressable>

      {expanded && !disabled && (
        <View style={styles.dropdownList}>
          <ScrollView
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
            style={styles.dropdownScroll}
          >
            {options.map((option) => {
              const selected = option.value === value;

              return (
                <Pressable
                  key={option.value}
                  accessibilityRole="button"
                  accessibilityState={{
                    selected,
                  }}
                  onPress={() => onSelect(option.value)}
                  style={[
                    styles.dropdownOption,
                    selected && styles.dropdownOptionSelected,
                  ]}
                >
                  <View style={styles.dropdownText}>
                    <BodyText
                      size={12}
                      weight={selected ? "semibold" : undefined}
                      tone={colors.primary}
                    >
                      {option.label}
                    </BodyText>
                  </View>

                  {selected && (
                    <Ionicons
                      name="checkmark"
                      size={17}
                      color={colors.secondary}
                    />
                  )}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      )}
    </View>
  );
}

// ==========================================
// ARCHIVE RECORD CARD
// ==========================================

function ArchiveRecordCard({ item }: { item: ArchiveEntry }) {
  const warmStatus =
    item.badge === "Stock-Out" ||
    item.badge === "Out of stock" ||
    item.badge === "Pending receipt";

  const badgeTone = warmStatus ? "#936D45" : colors.secondary;

  return (
    <Surface style={styles.recordCard}>
      <View style={styles.recordHeading}>
        <View style={[styles.recordIcon, warmStatus && styles.warmRecordIcon]}>
          <Ionicons name={recordIcon(item)} size={23} color={badgeTone} />
        </View>

        <View style={styles.recordTitleGroup}>
          <BodyText size={15} weight="bold" tone={colors.primary}>
            {item.title}
          </BodyText>

          <BodyText size={11} tone={colors.muted} style={styles.recordSubtitle}>
            {item.subtitle}
          </BodyText>
        </View>
      </View>

      <View style={styles.recordMetaRow}>
        <View
          style={[styles.recordBadge, warmStatus && styles.warmRecordBadge]}
        >
          <BodyText size={11} weight="semibold" tone={badgeTone}>
            {item.badge}
          </BodyText>
        </View>

        <View style={styles.recordDate}>
          <Ionicons name="calendar-outline" size={14} color={colors.muted} />

          <BodyText size={11} tone={colors.muted} style={styles.dateText}>
            {item.dateLabel}
          </BodyText>
        </View>
      </View>

      <View style={styles.divider} />

      <BodyText size={11} tone={colors.muted}>
        {item.kind === "inventory"
          ? "Current available stock"
          : item.kind === "movement"
            ? "Movement quantity"
            : item.kind === "production"
              ? "Production quantity"
              : "Purchase quantity"}
      </BodyText>

      <BodyText
        size={23}
        weight="bold"
        tone={colors.primary}
        style={styles.recordQuantity}
      >
        {item.quantityLabel}
      </BodyText>

      {item.kind === "purchase" && (
        <BodyText size={12} tone={colors.muted} style={styles.recordDetail}>
          {item.description}
        </BodyText>
      )}

      {item.detailLines.length > 0 && (
        <View style={styles.recordDetails}>
          {item.detailLines.map((line, index) => (
            <View key={`${item.id}-line-${index}`} style={styles.detailRow}>
              <View style={styles.detailDot} />

              <BodyText size={12} tone={colors.text} style={styles.detailText}>
                {line}
              </BodyText>
            </View>
          ))}
        </View>
      )}

      {item.kind !== "purchase" && (
        <>
          <View style={styles.divider} />

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`View details for ${item.title}`}
            onPress={() => openDetails(item)}
            style={styles.detailsButton}
          >
            <Ionicons
              name="document-text-outline"
              size={18}
              color={colors.secondary}
            />

            <BodyText
              size={13}
              weight="semibold"
              tone={colors.primary}
              style={styles.detailsLabel}
            >
              View full details
            </BodyText>

            <Ionicons
              name="chevron-forward-outline"
              size={18}
              color={colors.primary}
            />
          </Pressable>
        </>
      )}
    </Surface>
  );
}

// ==========================================
// RESULTS AND PAGINATION
// ==========================================

function ArchiveResults({
  entries,
  month,
  onClearSearch,
  hasSearch,
}: {
  entries: ArchiveEntry[];
  month: string;
  onClearSearch: () => void;
  hasSearch: boolean;
}) {
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const visibleEntries = entries.slice(0, visibleCount);

  if (entries.length === 0) {
    return (
      <Surface style={styles.emptyCard}>
        <View style={styles.emptyIcon}>
          <Ionicons name="search-outline" size={29} color={colors.secondary} />
        </View>

        <BodyText size={16} weight="bold" tone={colors.primary}>
          No matching records
        </BodyText>

        <BodyText size={12} tone={colors.muted} style={styles.centeredText}>
          No records match the selected search for {fullMonthName(month)}.
        </BodyText>

        {hasSearch && (
          <Pressable
            onPress={onClearSearch}
            accessibilityRole="button"
            style={styles.emptyAction}
          >
            <BodyText size={13} weight="semibold" tone={colors.primary}>
              Clear search
            </BodyText>
          </Pressable>
        )}
      </Surface>
    );
  }

  return (
    <View style={styles.results}>
      <View style={styles.resultsHeader}>
        <BodyText size={17} weight="bold" tone={colors.primary}>
          {fullMonthName(month)}
        </BodyText>

        <BodyText size={12} tone={colors.secondary}>
          {entries.length} {entries.length === 1 ? "record" : "records"}
        </BodyText>
      </View>

      <BodyText size={11} tone={colors.muted} style={styles.resultsCaption}>
        Showing {visibleEntries.length} of {entries.length} records · Newest
        first
      </BodyText>

      {visibleEntries.map((item) => (
        <ArchiveRecordCard key={`${item.kind}-${item.id}`} item={item} />
      ))}

      {visibleCount < entries.length && (
        <Pressable
          accessibilityRole="button"
          onPress={() => setVisibleCount((count) => count + PAGE_SIZE)}
          style={styles.loadMoreButton}
        >
          <Ionicons
            name="add-circle-outline"
            size={19}
            color={colors.primary}
          />

          <BodyText size={13} weight="semibold" tone={colors.primary}>
            Load {Math.min(PAGE_SIZE, entries.length - visibleCount)} more
            records
          </BodyText>
        </Pressable>
      )}
    </View>
  );
}

// ==========================================
// MAIN ARCHIVE SCREEN
// ==========================================

export default function RecordsArchiveScreen() {
  const [category, setCategory] = useState<ArchiveCategory>("movements");

  const [nowMonth, setNowMonth] = useState(philippineMonthNow);

  // Refresh Philippine month on focus,
  // app resume and every 30 seconds.

  useFocusEffect(
    useCallback(() => {
      const refreshMonth = () => {
        setNowMonth(philippineMonthNow());
      };

      refreshMonth();

      const timer = setInterval(refreshMonth, 30_000);

      const subscription = AppState.addEventListener("change", (state) => {
        if (state === "active") {
          refreshMonth();
        }
      });

      return () => {
        clearInterval(timer);
        subscription.remove();
      };
    }, []),
  );

  return (
    <Page>
      {/* HEADER */}

      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={backToMore}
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
            Records archive
          </BodyText>

          <BodyText size={13} tone={colors.muted} style={styles.subtitle}>
            Browse records from previous months.
          </BodyText>
        </View>

        <View style={styles.headerIcon}>
          <Ionicons name="archive-outline" size={26} color={colors.primary} />
        </View>
      </View>

      {/* ARCHIVE OVERVIEW */}

      <View style={styles.hero}>
        <View style={styles.heroTop}>
          <View style={styles.heroIcon}>
            <Ionicons
              name="file-tray-full-outline"
              size={24}
              color={colors.surface}
            />
          </View>

          <View style={styles.heroHeading}>
            <BodyText size={17} weight="bold" tone={colors.surface}>
              Historical records
            </BodyText>

            <BodyText size={12} tone="#DCE9DC" style={styles.heroCaption}>
              Read-only archive browsing
            </BodyText>
          </View>
        </View>

        <View style={styles.heroDivider} />

        <BodyText size={11} tone="#DCE9DC">
          Current operating month
        </BodyText>

        <BodyText
          size={23}
          weight="bold"
          tone={colors.surface}
          style={styles.heroMonth}
        >
          {fullMonthName(nowMonth)}
        </BodyText>

        <BodyText size={12} tone="#DCE9DC" style={styles.heroCaption}>
          Earlier months and undated records are available here automatically.
        </BodyText>
      </View>

      {/* RECORD TYPE SELECTOR */}

      <View style={styles.categorySection}>
        <BodyText
          size={17}
          weight="bold"
          tone={colors.primary}
          style={styles.categoryTitle}
        >
          Record type
        </BodyText>

        <View style={styles.categoryGrid}>
          {CATEGORIES.map((item) => {
            const selected = category === item.key;

            return (
              <Pressable
                key={item.key}
                onPress={() => setCategory(item.key)}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                style={[
                  styles.categoryButton,
                  selected && styles.categorySelected,
                ]}
              >
                <View
                  style={[
                    styles.categoryIcon,
                    selected && styles.categoryIconSelected,
                  ]}
                >
                  <Ionicons
                    name={item.icon}
                    size={22}
                    color={selected ? colors.surface : colors.secondary}
                  />
                </View>

                <BodyText
                  size={12}
                  weight="semibold"
                  tone={selected ? colors.surface : colors.primary}
                  style={styles.categoryLabel}
                >
                  {item.label}
                </BodyText>

                {selected && (
                  <Ionicons
                    name="checkmark-circle-outline"
                    size={17}
                    color={colors.surface}
                  />
                )}
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Category-specific subscriptions and
          filters reset when category changes. */}

      <ArchiveCategoryContent
        key={category}
        category={category}
        nowMonth={nowMonth}
      />

      {/* READ-ONLY NOTICE */}

      <View style={styles.footerNotice}>
        <Ionicons
          name="shield-checkmark-outline"
          size={21}
          color={colors.secondary}
        />

        <BodyText size={11} tone={colors.secondary} style={styles.footerText}>
          Archive browsing does not change stock balances, production receipts
          or original transaction records.
        </BodyText>
      </View>
    </Page>
  );
}

// ==========================================
// CATEGORY CONTENT
// ==========================================

function ArchiveCategoryContent({
  category,
  nowMonth,
}: {
  category: ArchiveCategory;
  nowMonth: string;
}) {
  const [entries, setEntries] = useState<ArchiveEntry[]>([]);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState("");

  const [selectedYear, setSelectedYear] = useState("");

  const [selectedMonth, setSelectedMonth] = useState("");

  const [search, setSearch] = useState("");

  const [openDropdown, setOpenDropdown] = useState<DropdownField | null>(null);

  // ==========================================
  // READ-ONLY FIRESTORE SUBSCRIPTIONS
  // ==========================================

  useEffect(() => {
    let active = true;

    function handleRecords(records: ArchiveEntry[]) {
      if (!active) return;

      setEntries(records);
      setLoading(false);
      setError("");
    }

    function handleError(message: string) {
      if (!active) return;

      setError(message);
      setLoading(false);
    }

    if (category === "production") {
      const unsubscribe = subscribeToProductionRecords(
        (items) => {
          handleRecords(items.map(productionEntry));
        },
        (caught) => {
          console.error("Archive production read error:", caught);

          handleError("Unable to load production archive.");
        },
      );

      return () => {
        active = false;
        unsubscribe();
      };
    }

    const collectionName =
      category === "movements"
        ? "stockMovements"
        : category === "inventory"
          ? "inventory"
          : "cocoonPurchases";

    const unsubscribe = onSnapshot(
      collection(db, collectionName),
      (snapshot) => {
        if (!active) return;

        const records: ArchiveEntry[] = [];

        snapshot.forEach((item) => {
          const entry =
            category === "movements"
              ? movementEntry(item.id, item.data())
              : category === "inventory"
                ? inventoryEntry(item.id, item.data())
                : purchaseEntry(item.id, item.data());

          if (entry) {
            records.push(entry);
          }
        });

        handleRecords(records);
      },
      (caught) => {
        console.error("Archive records read error:", caught);

        handleError(
          "Unable to load archived records. Check your account permissions.",
        );
      },
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, [category]);

  // ==========================================
  // PREVIOUS PHILIPPINE MONTHS ONLY
  // ==========================================

  const archived = useMemo(
    () =>
      entries.filter(
        (entry) => entry.monthKey === UNDATED || entry.monthKey < nowMonth,
      ),
    [entries, nowMonth],
  );

  const years = useMemo(() => {
    const keys = Array.from(
      new Set(
        archived.map((entry) =>
          entry.monthKey === UNDATED ? "Undated" : entry.monthKey.slice(0, 4),
        ),
      ),
    );

    return keys.sort((a, b) => {
      if (a === b) return 0;
      if (a === "Undated") return 1;
      if (b === "Undated") return -1;

      return b.localeCompare(a);
    });
  }, [archived]);

  const year = years.includes(selectedYear) ? selectedYear : years[0] || "";

  const months = useMemo(() => {
    const keys = Array.from(
      new Set(
        archived
          .filter(
            (entry) =>
              (year === "Undated" && entry.monthKey === UNDATED) ||
              entry.monthKey.startsWith(`${year}-`),
          )
          .map((entry) => entry.monthKey),
      ),
    );

    return keys.sort((a, b) => b.localeCompare(a));
  }, [archived, year]);

  const month = months.includes(selectedMonth)
    ? selectedMonth
    : months[0] || "";

  const monthRecords = useMemo(
    () => archived.filter((entry) => entry.monthKey === month),
    [archived, month],
  );

  // ==========================================
  // ARCHIVE SEARCH
  // ==========================================

  const filtered = useMemo(() => {
    const keyword = search.trim().toLowerCase();

    return monthRecords
      .filter((entry) => {
        const searchableContent = [
          entry.searchText,
          entry.title,
          entry.subtitle,
          entry.badge,
          entry.dateLabel,
          entry.quantityLabel,
          ...entry.detailLines,
        ]
          .join(" ")
          .toLowerCase();

        return searchableContent.includes(keyword);
      })
      .sort((a, b) => b.sortTime - a.sortTime || a.id.localeCompare(b.id));
  }, [monthRecords, search]);

  function toggleDropdown(field: DropdownField) {
    setOpenDropdown((current) => (current === field ? null : field));
  }

  function clearFilters() {
    setSelectedYear("");
    setSelectedMonth("");
    setSearch("");
    setOpenDropdown(null);
  }

  const categoryLabel =
    CATEGORIES.find((item) => item.key === category)?.label || "Records";

  const hasFilters =
    search.trim() !== "" || selectedYear !== "" || selectedMonth !== "";

  // ==========================================
  // CATEGORY LOADING STATE
  // ==========================================

  if (loading) {
    return (
      <Surface style={styles.stateCard}>
        <ActivityIndicator size="large" color={colors.primary} />

        <BodyText size={15} weight="bold" tone={colors.primary}>
          Loading archived records
        </BodyText>

        <BodyText size={12} tone={colors.muted} style={styles.centeredText}>
          Retrieving {categoryLabel.toLowerCase()}.
        </BodyText>
      </Surface>
    );
  }

  if (error !== "") {
    return (
      <Surface style={styles.stateCard}>
        <View style={styles.errorIcon}>
          <Ionicons
            name="alert-circle-outline"
            size={29}
            color={colors.danger}
          />
        </View>

        <BodyText size={16} weight="bold" tone={colors.primary}>
          Unable to load records
        </BodyText>

        <BodyText size={12} tone={colors.danger} style={styles.centeredText}>
          {error}
        </BodyText>
      </Surface>
    );
  }

  if (years.length === 0) {
    return (
      <Surface style={styles.stateCard}>
        <View style={styles.emptyIcon}>
          <Ionicons name="archive-outline" size={29} color={colors.secondary} />
        </View>

        <BodyText size={16} weight="bold" tone={colors.primary}>
          No historical records
        </BodyText>

        <BodyText size={12} tone={colors.muted} style={styles.centeredText}>
          No previous-month {categoryLabel.toLowerCase()} records are available
          yet.
        </BodyText>
      </Surface>
    );
  }

  return (
    <>
      {/* SELECTED CATEGORY STATISTICS */}

      <View style={styles.summaryRow}>
        <Surface style={styles.summaryCard}>
          <View style={styles.summaryIcon}>
            <Ionicons name="archive-outline" size={21} color={colors.primary} />
          </View>

          <BodyText
            size={25}
            weight="bold"
            tone={colors.primary}
            style={styles.summaryValue}
          >
            {archived.length}
          </BodyText>

          <BodyText size={11} tone={colors.secondary}>
            Archived in category
          </BodyText>
        </Surface>

        <Surface style={styles.summaryCard}>
          <View style={styles.summaryIcon}>
            <Ionicons
              name="calendar-outline"
              size={21}
              color={colors.primary}
            />
          </View>

          <BodyText
            size={25}
            weight="bold"
            tone={colors.primary}
            style={styles.summaryValue}
          >
            {monthRecords.length}
          </BodyText>

          <BodyText size={11} tone={colors.secondary}>
            Selected month records
          </BodyText>
        </Surface>
      </View>

      {/* YEAR, MONTH AND SEARCH FILTERS */}

      <Surface style={styles.panel}>
        <View style={styles.sectionRow}>
          <Ionicons name="options-outline" size={21} color={colors.primary} />

          <BodyText
            size={16}
            weight="bold"
            tone={colors.primary}
            style={styles.panelTitle}
          >
            Archive filters
          </BodyText>

          {hasFilters && (
            <Pressable
              onPress={clearFilters}
              accessibilityRole="button"
              style={styles.resetButton}
            >
              <Ionicons
                name="refresh-outline"
                size={16}
                color={colors.secondary}
              />

              <BodyText size={12} weight="semibold" tone={colors.secondary}>
                Reset
              </BodyText>
            </Pressable>
          )}
        </View>

        <BodyText size={12} tone={colors.muted} style={styles.sectionCaption}>
          {categoryLabel}
        </BodyText>

        <View style={styles.dateDropdownRow}>
          <View style={styles.dateDropdownColumn}>
            <ArchiveDropdown
              label="Year"
              value={year}
              options={years.map((option) => ({
                value: option,
                label: option,
              }))}
              expanded={openDropdown === "year"}
              onToggle={() => toggleDropdown("year")}
              onSelect={(option) => {
                setSelectedYear(option);
                setSelectedMonth("");
                setOpenDropdown(null);
              }}
            />
          </View>

          <View style={styles.dateDropdownColumn}>
            <ArchiveDropdown
              label="Month"
              value={month}
              options={months.map((option) => ({
                value: option,
                label: monthName(option),
              }))}
              expanded={openDropdown === "month"}
              onToggle={() => toggleDropdown("month")}
              onSelect={(option) => {
                setSelectedMonth(option);
                setOpenDropdown(null);
              }}
            />
          </View>
        </View>

        <BodyText
          size={12}
          weight="semibold"
          tone={colors.text}
          style={styles.label}
        >
          Search records
        </BodyText>

        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={20} color={colors.muted} />

          <TextInput
            style={styles.searchInput}
            value={search}
            onChangeText={setSearch}
            accessibilityLabel="Search archived records"
            placeholder="Search batch, farmer or record"
            placeholderTextColor="#89978D"
            autoCorrect={false}
          />

          {search !== "" && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              onPress={() => setSearch("")}
              style={styles.clearSearch}
            >
              <Ionicons name="close-circle" size={20} color={colors.muted} />
            </Pressable>
          )}
        </View>

        <View style={styles.divider} />

        <View style={styles.selectedPeriod}>
          <Ionicons
            name="calendar-outline"
            size={17}
            color={colors.secondary}
          />

          <BodyText
            size={12}
            weight="semibold"
            tone={colors.primary}
            style={styles.selectedPeriodText}
          >
            {fullMonthName(month)}
          </BodyText>
        </View>

        <BodyText size={12} tone={colors.secondary} style={styles.resultCount}>
          {filtered.length} matching{" "}
          {filtered.length === 1 ? "record" : "records"}
        </BodyText>
      </Surface>

      {/* INVENTORY SAFETY NOTICE */}

      {category === "inventory" && (
        <View style={styles.inventoryNotice}>
          <Ionicons
            name="information-circle-outline"
            size={21}
            color={colors.secondary}
          />

          <BodyText size={12} tone={colors.secondary} style={styles.footerText}>
            Inventory is grouped by registration month. Displayed quantities are
            current stock balances, not month-end balances.
          </BodyText>
        </View>
      )}

      {/* Reset pagination through component identity
          whenever effective filters change. */}

      <ArchiveResults
        key={JSON.stringify([category, year, month, search])}
        entries={filtered}
        month={month}
        hasSearch={search.trim() !== ""}
        onClearSearch={() => setSearch("")}
      />
    </>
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

  hero: {
    backgroundColor: colors.primary,
    padding: 19,
    borderRadius: 22,
  },

  heroTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
  },

  heroIcon: {
    width: 46,
    height: 46,
    borderRadius: 13,
    backgroundColor: "#405B46",
    alignItems: "center",
    justifyContent: "center",
  },

  heroHeading: {
    flex: 1,
    minWidth: 0,
  },

  heroCaption: {
    marginTop: 6,
    lineHeight: 18,
  },

  heroDivider: {
    height: 1,
    backgroundColor: "#607C67",
    marginVertical: 16,
  },

  heroMonth: {
    marginTop: 5,
  },

  categorySection: {
    marginTop: 23,
  },

  categoryTitle: {
    marginBottom: 11,
  },

  categoryGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 9,
  },

  categoryButton: {
    width: "48%",
    flexGrow: 1,
    minHeight: 74,
    padding: 10,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },

  categorySelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },

  categoryIcon: {
    width: 35,
    height: 35,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#EAF2E8",
  },

  categoryIconSelected: {
    backgroundColor: "#405B46",
  },

  categoryLabel: {
    flex: 1,
    minWidth: 0,
  },

  summaryRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 18,
  },

  summaryCard: {
    flex: 1,
    minWidth: 0,
    padding: 14,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: colors.border,
  },

  summaryIcon: {
    width: 38,
    height: 38,
    backgroundColor: colors.primarySoft,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },

  summaryValue: {
    marginTop: 8,
    marginBottom: 4,
  },

  panel: {
    marginTop: 16,
    padding: 16,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: colors.border,
  },

  sectionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },

  panelTitle: {
    flex: 1,
  },

  sectionCaption: {
    marginTop: 6,
  },

  resetButton: {
    minHeight: 34,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },

  label: {
    marginTop: 16,
    marginBottom: 8,
  },

  dateDropdownRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },

  dateDropdownColumn: {
    flex: 1,
    minWidth: 0,
  },

  dropdown: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: "#D9E4D7",
    borderRadius: 11,
    backgroundColor: "#F7F9F6",
  },

  dropdownExpanded: {
    borderColor: colors.secondary,
  },

  dropdownText: {
    flex: 1,
    minWidth: 0,
  },

  dropdownList: {
    marginTop: 5,
    borderWidth: 1,
    borderColor: "#D9E4D7",
    borderRadius: 11,
    backgroundColor: colors.surface,
    overflow: "hidden",
  },

  dropdownScroll: {
    maxHeight: 240,
  },

  dropdownOption: {
    minHeight: 44,
    paddingHorizontal: 10,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },

  dropdownOptionSelected: {
    backgroundColor: colors.primarySoft,
  },

  searchBox: {
    minHeight: 50,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 11,
    backgroundColor: "#F6F8F5",
    paddingHorizontal: 11,
  },

  searchInput: {
    flex: 1,
    minWidth: 0,
    minHeight: 47,
    fontFamily: fonts.regular,
    color: colors.text,
    fontSize: 13,
  },

  clearSearch: {
    width: 28,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },

  divider: {
    height: 1,
    backgroundColor: "#E9EFE8",
    marginVertical: 13,
  },

  selectedPeriod: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },

  selectedPeriodText: {
    flex: 1,
  },

  resultCount: {
    marginTop: 9,
  },

  stateCard: {
    marginTop: 18,
    paddingHorizontal: 22,
    paddingVertical: 29,
    borderRadius: 19,
    alignItems: "center",
    gap: 11,
  },

  centeredText: {
    textAlign: "center",
    lineHeight: 19,
  },

  emptyIcon: {
    width: 63,
    height: 63,
    backgroundColor: colors.primarySoft,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },

  errorIcon: {
    width: 63,
    height: 63,
    backgroundColor: "#FBECEC",
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },

  emptyCard: {
    marginTop: 17,
    padding: 24,
    alignItems: "center",
    gap: 11,
    borderRadius: 19,
  },

  emptyAction: {
    marginTop: 6,
    minHeight: 43,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 18,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },

  results: {
    marginTop: 23,
  },

  resultsHeader: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 7,
  },

  resultsCaption: {
    marginTop: 6,
    marginBottom: 13,
  },

  recordCard: {
    padding: 16,
    marginBottom: 13,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: colors.border,
    elevation: 1,
  },

  recordHeading: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
  },

  recordIcon: {
    width: 45,
    height: 45,
    borderRadius: 13,
    backgroundColor: "#E5EFE3",
    alignItems: "center",
    justifyContent: "center",
  },

  warmRecordIcon: {
    backgroundColor: "#F4EEE4",
  },

  recordTitleGroup: {
    flex: 1,
    minWidth: 0,
  },

  recordSubtitle: {
    marginTop: 4,
    lineHeight: 17,
  },

  recordMetaRow: {
    marginTop: 13,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 9,
  },

  recordBadge: {
    backgroundColor: "#EBF4E9",
    borderWidth: 1,
    borderColor: "#D5E5D4",
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },

  warmRecordBadge: {
    backgroundColor: "#F5F0E7",
    borderColor: "#E6DCCE",
  },

  recordDate: {
    flex: 1,
    minWidth: 105,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },

  dateText: {
    flex: 1,
    lineHeight: 16,
  },

  recordQuantity: {
    marginTop: 4,
  },

  recordDetail: {
    marginTop: 7,
    lineHeight: 18,
  },

  recordDetails: {
    marginTop: 13,
    padding: 12,
    borderRadius: 11,
    backgroundColor: "#F7F9F6",
    gap: 10,
  },

  detailRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
  },

  detailDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.secondary,
    marginTop: 7,
  },

  detailText: {
    flex: 1,
    lineHeight: 18,
  },

  detailsButton: {
    minHeight: 31,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },

  detailsLabel: {
    flex: 1,
  },

  loadMoreButton: {
    minHeight: 47,
    borderWidth: 1,
    borderColor: "#D2E3D0",
    borderRadius: 12,
    backgroundColor: "#F1F7EF",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 4,
  },

  inventoryNotice: {
    marginTop: 14,
    padding: 13,
    backgroundColor: "#EDF4EB",
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 9,
  },

  footerNotice: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    marginTop: 19,
    marginBottom: 22,
    padding: 13,
    backgroundColor: "#EEF4EC",
    borderRadius: 13,
  },

  footerText: {
    flex: 1,
    lineHeight: 18,
  },
});

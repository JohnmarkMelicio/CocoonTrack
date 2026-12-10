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

// This is a read-only archive. No Firestore documents are moved or changed.
// Inventory is grouped by original registration date, not last update.
// Archived inventory cards show live stock, not historical closing balances.
type ArchiveCategory = "movements" | "production" | "purchases" | "inventory";
type ArchiveKind = "movement" | "production" | "purchase" | "inventory";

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

const UNDATED = "undated";
const CATEGORIES: {
  key: ArchiveCategory;
  label: string;
  icon: ComponentProps<typeof Ionicons>["name"];
}[] = [
  {
    key: "movements",
    label: "Stock Movements",
    icon: "swap-horizontal-outline",
  },
  { key: "production", label: "Production", icon: "layers-outline" },
  { key: "purchases", label: "Farmer Purchases", icon: "leaf-outline" },
  { key: "inventory", label: "Inventory", icon: "cube-outline" },
];

function philippineMonthNow(): string {
  return new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 7);
}

function monthFromTimestamp(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return UNDATED;
  return new Date(ms + 8 * 60 * 60 * 1000).toISOString().slice(0, 7);
}

function monthFromDateText(value: string): string {
  const match = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.exec(value);
  return match ? `${match[1]}-${match[2]}` : UNDATED;
}

function monthName(monthKey: string): string {
  if (monthKey === UNDATED) return "Undated";
  const [year, month] = monthKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-PH", {
    month: "long",
    timeZone: "UTC",
  });
}

function fullMonthName(monthKey: string): string {
  return monthKey === UNDATED
    ? "Undated records"
    : `${monthName(monthKey)} ${monthKey.slice(0, 4)}`;
}

function dateFromTimestamp(value: unknown): number {
  return value instanceof Timestamp ? value.toMillis() : 0;
}

function formatRecordedAt(ms: number): string {
  if (!ms) return "Date not available";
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

// Read existing inventory documents without changing any inventory service.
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

  // Never use lastUpdated as the registration date.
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
    typeof raw.previousQuantityKg === "number" ? raw.previousQuantityKg : null;
  const next = typeof raw.newQuantityKg === "number" ? raw.newQuantityKg : null;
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

function purchaseEntry(
  id: string,
  raw: Record<string, unknown>,
): ArchiveEntry | null {
  if (raw.source !== "farmer_purchase") return null;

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
      typeof line.quantityKg === "number" && Number.isFinite(line.quantityKg)
        ? formatKg(line.quantityKg)
        : "Quantity unavailable";
    const classification = readText(line.classification);
    const silkworm = readText(line.silkwormCode);
    return `Line ${index + 1}: ${batch} · ${quantity}${classification ? ` · Class ${classification}` : ""}${silkworm ? ` · ${silkworm}` : ""}`;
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
    description: `${lines.length} purchase ${lines.length === 1 ? "line" : "lines"}`,
    detailLines: details,
    searchText: [farmer, farmerId, purchaseDate, ...details]
      .join(" ")
      .toLowerCase(),
  };
}

// UI-only dropdown controls. The selected filters still use the existing state.
type DropdownField = "category" | "year" | "month";

type DropdownOption<T extends string> = {
  value: T;
  label: string;
  icon?: ComponentProps<typeof Ionicons>["name"];
};

function ArchiveDropdown<T extends string>({
  label,
  value,
  options,
  expanded,
  onToggle,
  onSelect,
}: {
  label: string;
  value: T;
  options: DropdownOption<T>[];
  expanded: boolean;
  onToggle: () => void;
  onSelect: (value: T) => void;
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
        accessibilityLabel={`${label}: ${selectedOption?.label ?? "Not available"}`}
        accessibilityState={{ expanded, disabled }}
        disabled={disabled}
        onPress={onToggle}
        style={[styles.dropdown, expanded && styles.dropdownExpanded]}
      >
        {selectedOption?.icon && (
          <Ionicons
            name={selectedOption.icon}
            size={18}
            color={colors.secondary}
          />
        )}
        <View style={styles.dropdownText}>
          <BodyText size={12} weight="semibold" tone={colors.primary}>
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
                  accessibilityState={{ selected }}
                  onPress={() => onSelect(option.value)}
                  style={[
                    styles.dropdownOption,
                    selected && styles.dropdownOptionSelected,
                  ]}
                >
                  {option.icon && (
                    <Ionicons
                      name={option.icon}
                      size={16}
                      color={colors.secondary}
                    />
                  )}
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
                      size={16}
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

export default function RecordsArchiveScreen() {
  const [category, setCategory] = useState<ArchiveCategory>("movements");
  const [entries, setEntries] = useState<ArchiveEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [nowMonth, setNowMonth] = useState(philippineMonthNow);
  const [selectedYear, setSelectedYear] = useState("");
  const [selectedMonth, setSelectedMonth] = useState("");
  const [search, setSearch] = useState("");
  const [visibleCount, setVisibleCount] = useState(10);
  const [openDropdown, setOpenDropdown] = useState<DropdownField | null>(null);

  function toggleDropdown(field: DropdownField) {
    setOpenDropdown((current) => (current === field ? null : field));
  }

  // Refresh on focus, app resume, and while this screen remains open.
  // No background job or month-end data write is needed.
  useFocusEffect(
    useCallback(() => {
      const refreshMonth = () => setNowMonth(philippineMonthNow());
      refreshMonth();
      const timer = setInterval(refreshMonth, 30_000);
      const subscription = AppState.addEventListener("change", (state) => {
        if (state === "active") refreshMonth();
      });
      return () => {
        clearInterval(timer);
        subscription.remove();
      };
    }, []),
  );

  useEffect(() => {
    setEntries([]);
    setLoading(true);
    setError("");

    if (category === "production") {
      return subscribeToProductionRecords(
        (items) => {
          setEntries(items.map(productionEntry));
          setLoading(false);
          setError("");
        },
        (caught) => {
          console.error("Archive production read error:", caught);
          setError("Unable to load production archive.");
          setLoading(false);
        },
      );
    }

    const collectionName =
      category === "movements"
        ? "stockMovements"
        : category === "inventory"
          ? "inventory"
          : "cocoonPurchases";
    return onSnapshot(
      collection(db, collectionName),
      (snapshot) => {
        const records: ArchiveEntry[] = [];
        snapshot.forEach((item) => {
          const entry =
            category === "movements"
              ? movementEntry(item.id, item.data())
              : category === "inventory"
                ? inventoryEntry(item.id, item.data())
                : purchaseEntry(item.id, item.data());
          if (entry) records.push(entry);
        });
        setEntries(records);
        setLoading(false);
        setError("");
      },
      (caught) => {
        console.error("Archive records read error:", caught);
        setError(
          "Unable to load archived records. Check your account permissions.",
        );
        setLoading(false);
      },
    );
  }, [category]);

  // Archive only shows earlier Philippine calendar months. Records without a
  // usable date are kept in a separate Undated category instead of being lost.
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
    return keys.sort((a, b) =>
      a === "Undated" ? 1 : b === "Undated" ? -1 : b.localeCompare(a),
    );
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

  const filtered = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return archived
      .filter(
        (entry) =>
          entry.monthKey === month && entry.searchText.includes(keyword),
      )
      .sort((a, b) => b.sortTime - a.sortTime || a.id.localeCompare(b.id));
  }, [archived, month, search]);

  useEffect(() => {
    setVisibleCount(10);
  }, [category, year, month, search]);

  function changeCategory(next: ArchiveCategory) {
    setCategory(next);
    setSelectedYear("");
    setSelectedMonth("");
    setSearch("");
  }

  function backToMore() {
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)/more");
  }

  function openDetails(item: ArchiveEntry) {
    if (item.kind === "movement") {
      router.push({ pathname: "/movements/[id]", params: { id: item.id } });
    } else if (item.kind === "production") {
      router.push({ pathname: "/production/[id]", params: { id: item.id } });
    } else if (item.kind === "inventory") {
      router.push({ pathname: "/inventory/[id]", params: { id: item.id } });
    }
  }

  return (
    <Page>
      <Pressable
        accessibilityRole="button"
        onPress={backToMore}
        style={styles.back}
      >
        <Ionicons name="arrow-back" size={20} color={colors.primary} />
        <BodyText size={13} weight="semibold" tone={colors.primary}>
          More
        </BodyText>
      </Pressable>

      <View style={styles.hero}>
        <View pointerEvents="none" style={styles.heroCircle} />
        <View style={styles.heroEyebrow}>
          <Ionicons name="leaf-outline" size={14} color="#D9E9D9" />
          <BodyText size={12} weight="semibold" tone="#D9E9D9">
            CocoonTrack
          </BodyText>
        </View>
        <View style={styles.heroIcon}>
          <Ionicons name="archive-outline" size={22} color={colors.surface} />
        </View>
        <BodyText
          size={23}
          weight="bold"
          tone={colors.surface}
          style={styles.heroTitle}
        >
          Records Archive
        </BodyText>
        <BodyText size={12} tone="#E0EBE0" style={styles.heroCaption}>
          View previous months without changing inventory.
        </BodyText>
      </View>

      <Surface style={styles.panel}>
        <View style={styles.sectionRow}>
          <Ionicons
            name="file-tray-full-outline"
            size={20}
            color={colors.secondary}
          />
          <BodyText size={15} weight="bold" tone={colors.primary}>
            Archived records
          </BodyText>
        </View>
        <BodyText size={11} tone={colors.muted} style={styles.sectionCaption}>
          Select a record type, year, and month.
        </BodyText>

        <ArchiveDropdown<ArchiveCategory>
          label="Record type"
          value={category}
          options={CATEGORIES.map((item) => ({
            value: item.key,
            label: item.label,
            icon: item.icon,
          }))}
          expanded={openDropdown === "category"}
          onToggle={() => toggleDropdown("category")}
          onSelect={(next) => {
            changeCategory(next);
            setOpenDropdown(null);
          }}
        />

        {loading ? (
          <View style={styles.messageArea}>
            <ActivityIndicator color={colors.secondary} />
            <BodyText size={12} tone={colors.muted}>
              Loading records...
            </BodyText>
          </View>
        ) : error !== "" ? (
          <View style={styles.messageArea}>
            <Ionicons
              name="alert-circle-outline"
              size={24}
              color={colors.danger}
            />
            <BodyText size={12} tone={colors.danger}>
              {error}
            </BodyText>
          </View>
        ) : years.length === 0 ? (
          <View style={styles.messageArea}>
            <Ionicons
              name="file-tray-outline"
              size={26}
              color={colors.secondary}
            />
            <BodyText size={13} weight="semibold" tone={colors.primary}>
              No previous-month records yet
            </BodyText>
            <BodyText size={12} tone={colors.muted} style={styles.centeredText}>
              Records will appear here automatically when their month has
              passed.
            </BodyText>
          </View>
        ) : (
          <>
            <View style={styles.dateDropdownRow}>
              <View style={styles.dateDropdownColumn}>
                <ArchiveDropdown<string>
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
                <ArchiveDropdown<string>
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

            <View style={styles.searchBox}>
              <Ionicons name="search-outline" size={18} color={colors.muted} />
              <TextInput
                style={styles.searchInput}
                value={search}
                onChangeText={setSearch}
                placeholder="Search archived records"
                placeholderTextColor="#9BA79D"
                autoCorrect={false}
              />
              {search !== "" && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Clear search"
                  onPress={() => setSearch("")}
                >
                  <Ionicons
                    name="close-circle"
                    size={18}
                    color={colors.muted}
                  />
                </Pressable>
              )}
            </View>
            <BodyText size={11} tone={colors.muted} style={styles.resultCount}>
              {fullMonthName(month)} · {filtered.length}{" "}
              {filtered.length === 1 ? "record" : "records"}
            </BodyText>
          </>
        )}
      </Surface>

      {!loading && error === "" && years.length > 0 && (
        <View style={styles.results}>
          {filtered.length === 0 && (
            <Surface style={styles.emptyCard}>
              <Ionicons
                name="search-outline"
                size={24}
                color={colors.secondary}
              />
              <BodyText size={13} tone={colors.muted}>
                No records match this search for {fullMonthName(month)}.
              </BodyText>
            </Surface>
          )}
          {filtered.slice(0, visibleCount).map((item) => (
            <Surface key={`${item.kind}-${item.id}`} style={styles.recordCard}>
              <View style={styles.recordHeading}>
                <View style={styles.recordIcon}>
                  <Ionicons
                    name={
                      item.kind === "movement"
                        ? "swap-horizontal-outline"
                        : item.kind === "production"
                          ? "layers-outline"
                          : item.kind === "inventory"
                            ? "cube-outline"
                            : "leaf-outline"
                    }
                    size={20}
                    color={colors.secondary}
                  />
                </View>
                <View style={styles.recordTitleGroup}>
                  <BodyText size={14} weight="bold" tone={colors.primary}>
                    {item.title}
                  </BodyText>
                  <BodyText
                    size={11}
                    tone={colors.muted}
                    style={styles.recordSubtitle}
                  >
                    {item.subtitle}
                  </BodyText>
                </View>
              </View>
              <View style={styles.badgeRow}>
                <View style={styles.recordBadge}>
                  <BodyText size={11} weight="semibold" tone={colors.secondary}>
                    {item.badge}
                  </BodyText>
                </View>
                <BodyText size={12} weight="bold" tone={colors.primary}>
                  {item.quantityLabel}
                </BodyText>
              </View>
              <BodyText size={11} tone={colors.muted} style={styles.recordDate}>
                <Ionicons
                  name="calendar-outline"
                  size={13}
                  color={colors.muted}
                />{" "}
                {item.dateLabel}
              </BodyText>
              {item.detailLines.map((line, index) => (
                <BodyText
                  key={`${item.id}-line-${index}`}
                  size={12}
                  tone={colors.text}
                  style={styles.recordDetail}
                >
                  {line}
                </BodyText>
              ))}
              {item.kind !== "purchase" && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`View details for ${item.title}`}
                  onPress={() => openDetails(item)}
                  style={styles.detailsButton}
                >
                  <BodyText size={12} weight="semibold" tone={colors.primary}>
                    View full details
                  </BodyText>
                  <Ionicons
                    name="chevron-forward"
                    size={17}
                    color={colors.primary}
                  />
                </Pressable>
              )}
            </Surface>
          ))}
          {visibleCount < filtered.length && (
            <Pressable
              accessibilityRole="button"
              onPress={() => setVisibleCount((count) => count + 10)}
              style={styles.loadMoreButton}
            >
              <Ionicons
                name="add-circle-outline"
                size={18}
                color={colors.primary}
              />
              <BodyText size={12} weight="semibold" tone={colors.primary}>
                Load 10 more
              </BodyText>
            </Pressable>
          )}
        </View>
      )}

      <View style={styles.footerNotice}>
        <Ionicons
          name="information-circle-outline"
          size={19}
          color={colors.secondary}
        />
        <BodyText size={11} tone={colors.secondary} style={styles.footerText}>
          Archive browsing is read-only. Stock balances, production receipts,
          and original transaction records stay unchanged.
        </BodyText>
      </View>
    </Page>
  );
}

const styles = StyleSheet.create({
  back: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    marginBottom: 18,
  },
  hero: {
    overflow: "hidden",
    position: "relative",
    backgroundColor: colors.primary,
    padding: 19,
    borderRadius: 21,
    marginBottom: 18,
  },
  heroCircle: {
    position: "absolute",
    right: -39,
    top: -89,
    width: 175,
    height: 175,
    borderRadius: 88,
    backgroundColor: "#466C50",
    opacity: 0.43,
  },
  heroEyebrow: { flexDirection: "row", alignItems: "center", gap: 7 },
  heroIcon: {
    position: "absolute",
    right: 19,
    top: 17,
    backgroundColor: "#496A52",
    width: 39,
    height: 39,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  heroTitle: { marginTop: 18, letterSpacing: -0.5 },
  heroCaption: { marginTop: 6, lineHeight: 18 },
  panel: { padding: 16, borderRadius: 19, borderColor: "#DDE7DC" },
  sectionRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  sectionCaption: { marginTop: 7 },
  label: { marginTop: 17, marginBottom: 8 },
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
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: "#D9E4D7",
    borderRadius: 11,
    backgroundColor: "#FAFCFA",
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
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    marginTop: 18,
    borderWidth: 1,
    borderColor: "#DAE5DA",
    borderRadius: 11,
    backgroundColor: "#FAFCFA",
    paddingHorizontal: 12,
    minHeight: 47,
  },
  searchInput: {
    flex: 1,
    fontFamily: fonts.regular,
    color: colors.text,
    fontSize: 13,
    minHeight: 45,
  },
  resultCount: { marginTop: 12 },
  messageArea: { paddingVertical: 34, alignItems: "center", gap: 12 },
  centeredText: { textAlign: "center" },
  results: { marginTop: 14 },
  emptyCard: { padding: 25, alignItems: "center", gap: 12, borderRadius: 16 },
  recordCard: {
    padding: 16,
    marginBottom: 12,
    borderRadius: 16,
    borderColor: "#DDE7DC",
  },
  recordHeading: { flexDirection: "row", alignItems: "center", gap: 11 },
  recordIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: "#EBF2E9",
    alignItems: "center",
    justifyContent: "center",
  },
  recordTitleGroup: { flex: 1, minWidth: 0 },
  recordSubtitle: { marginTop: 4 },
  badgeRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    flexWrap: "wrap",
    marginTop: 15,
  },
  recordBadge: {
    backgroundColor: "#EBF4E9",
    borderWidth: 1,
    borderColor: "#D5E5D4",
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 9,
  },
  recordDate: { marginTop: 12 },
  recordDetail: { marginTop: 8, lineHeight: 18 },
  detailsButton: {
    marginTop: 14,
    paddingTop: 13,
    borderTopWidth: 1,
    borderTopColor: "#E8EEE8",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  loadMoreButton: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderColor: "#D2E3D0",
    borderRadius: 12,
    minHeight: 46,
    backgroundColor: "#F1F7EF",
    marginTop: 4,
  },
  footerNotice: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    marginTop: 16,
    marginBottom: 22,
    padding: 13,
    backgroundColor: "#EEF4EC",
    borderRadius: 13,
  },
  footerText: { flex: 1, lineHeight: 17 },
});

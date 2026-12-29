import { useCallback, useEffect, useMemo, useState } from "react";

import {
  ActivityIndicator,
  AppState,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from "react-native";

import Ionicons from "@expo/vector-icons/Ionicons";

import { router, useFocusEffect } from "expo-router";

import { BodyText, Page, Surface } from "@/components/ui/kit";

import { useAuth } from "@/features/auth/AuthProvider";

import { subscribeToInventoryAdmin } from "@/features/inventory/inventoryService";

import {
  subscribeToProductionRecords,
  type ProductionRecord,
} from "@/features/production/productionService";

import { colors, fonts } from "@/theme/tokens";

// ==========================================
// TYPES
// ==========================================

type Filter = "All" | "Cocoon" | "Raw Silk";

type StatusFilter = "All" | "pending" | "received" | "legacy";

type ProductionScope = {
  currentMonth: string;
  showOtherPending: boolean;
};

const PRODUCT_FILTERS: Filter[] = ["All", "Cocoon", "Raw Silk"];

const STATUS_FILTERS: {
  value: StatusFilter;
  label: string;
}[] = [
  { value: "All", label: "All" },
  { value: "pending", label: "Pending" },
  { value: "received", label: "Received" },
  { value: "legacy", label: "Earlier" },
];

// ==========================================
// PHILIPPINE DATE HELPERS
// ==========================================

// Keep the same date grouping used by Records Archive.
function productionMonthKey(value: string): string {
  const match = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.exec(
    value.trim(),
  );

  return match ? `${match[1]}-${match[2]}` : "undated";
}

function currentPhilippineMonth(): string {
  return new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 7);
}

// ==========================================
// STATUS HELPERS
// ==========================================

function statusText(item: ProductionRecord): string {
  if (item.status === "pending") {
    return "Pending receipt";
  }

  if (item.status === "received") {
    return "Received";
  }

  return "Earlier record";
}

// ==========================================
// AUTHENTICATED SCREEN
// ==========================================

// Reset screen-local permissions when
// the authenticated account changes.
export default function ProductionScreen() {
  const { user } = useAuth();

  const userId = user?.uid;

  return (
    <ProductionContent
      key={userId ? `user:${userId}` : "signed-out"}
      userId={userId}
    />
  );
}

function ProductionContent({ userId }: { userId: string | undefined }) {
  const [records, setRecords] = useState<ProductionRecord[]>([]);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState("");

  const [isAdmin, setIsAdmin] = useState(false);

  // ==========================================
  // SEARCH AND FILTER STATE
  // ==========================================

  const [search, setSearch] = useState("");

  const [filter, setFilter] = useState<Filter>("All");

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("All");

  // Keep the selected month and historical
  // pending-record view in one state object.
  const [scope, setScope] = useState<ProductionScope>(() => ({
    currentMonth: currentPhilippineMonth(),
    showOtherPending: false,
  }));

  const { currentMonth, showOtherPending } = scope;

  function togglePendingRecords() {
    setScope((previous) => ({
      ...previous,
      showOtherPending: !previous.showOtherPending,
    }));
  }

  // ==========================================
  // AUTOMATIC MONTH REFRESH
  // ==========================================

  // Refresh when opening the screen,
  // resuming the app, or crossing into a new month.
  useFocusEffect(
    useCallback(() => {
      function refreshMonth() {
        const month = currentPhilippineMonth();

        setScope((previous) =>
          previous.currentMonth === month
            ? previous
            : {
                currentMonth: month,
                showOtherPending: false,
              },
        );
      }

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

  // ==========================================
  // PRODUCTION SUBSCRIPTION
  // ==========================================

  useEffect(() => {
    const unsubscribe = subscribeToProductionRecords(
      (items) => {
        setRecords(items);

        setLoading(false);

        setError("");
      },

      (firebaseError) => {
        console.error("Production loading error:", firebaseError);

        setLoading(false);

        setError("Unable to load production records.");
      },
    );

    return () => unsubscribe();
  }, []);

  // ==========================================
  // ADMINISTRATOR PERMISSIONS
  // ==========================================

  useEffect(() => {
    if (!userId) {
      return;
    }

    let active = true;

    const unsubscribe = subscribeToInventoryAdmin(userId, (allowed) => {
      if (!active) {
        return;
      }

      setIsAdmin(allowed);
    });

    return () => {
      active = false;

      unsubscribe();
    };
  }, [userId]);

  const monthLabel = new Date(
    `${currentMonth}-01T00:00:00Z`,
  ).toLocaleDateString("en-PH", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

  // ==========================================
  // CURRENT MONTH RECORDS
  // ==========================================

  const monthlyRecords = useMemo(
    () =>
      records.filter(
        (item) => productionMonthKey(item.productionDate) === currentMonth,
      ),

    [records, currentMonth],
  );

  // ==========================================
  // HISTORICAL PENDING RECEIPTS
  // ==========================================

  // Pending production from previous months
  // remains accessible until it is received.
  //
  // No inventory balance is reset or modified.
  const otherPending = useMemo(
    () =>
      records.filter(
        (item) =>
          item.status === "pending" &&
          productionMonthKey(item.productionDate) !== currentMonth,
      ),

    [records, currentMonth],
  );

  const scopedRecords = showOtherPending ? otherPending : monthlyRecords;

  // ==========================================
  // MONTHLY PRODUCTION TOTALS
  // ==========================================

  // Preserve the original production calculation.
  // Recorded production includes pending,
  // received, and earlier records.
  const totals = useMemo(() => {
    function total(product: "Cocoon" | "Raw Silk") {
      return monthlyRecords
        .filter((item) => item.product === product)
        .reduce((sum, item) => sum + item.quantityProducedKg, 0);
    }

    return {
      cocoon: total("Cocoon"),
      rawSilk: total("Raw Silk"),
    };
  }, [monthlyRecords]);

  // Display-only receipt status counts.
  const statusCounts = useMemo(
    () => ({
      pending: monthlyRecords.filter((item) => item.status === "pending")
        .length,

      received: monthlyRecords.filter((item) => item.status === "received")
        .length,

      legacy: monthlyRecords.filter((item) => item.status === "legacy").length,
    }),

    [monthlyRecords],
  );

  // ==========================================
  // SEARCH AND FILTERED RECORDS
  // ==========================================

  const visible = useMemo(() => {
    const keyword = search.trim().toLowerCase();

    return scopedRecords.filter((item) => {
      const matchesProduct = filter === "All" || item.product === filter;

      // Historical pending view already
      // contains pending records only.
      const matchesStatus =
        showOtherPending ||
        statusFilter === "All" ||
        item.status === statusFilter;

      const matchesSearch = [
        item.batchId,
        item.product,
        item.productionDate,
        item.notes,
        item.status,
        statusText(item),
      ].some((value) => value.toLowerCase().includes(keyword));

      return matchesProduct && matchesStatus && matchesSearch;
    });
  }, [scopedRecords, search, filter, statusFilter, showOtherPending]);

  const dataReady = !loading && !error;

  return (
    <Page>
      {/* ========================================
          HEADER
      ======================================== */}

      <View style={styles.header}>
        <View pointerEvents="none" style={styles.headerDecoration}>
          <Ionicons name="leaf-outline" size={67} color="#D4E5CF" />
        </View>

        <View style={styles.headerText}>
          <BodyText size={12} weight="semibold" tone={colors.secondary}>
            CocoonTrack
          </BodyText>

          <BodyText
            size={26}
            weight="bold"
            tone={colors.primary}
            style={styles.title}
          >
            Production
          </BodyText>

          <BodyText size={12} tone={colors.muted} style={styles.subtitle}>
            Monitor cocoon and raw silk production.
          </BodyText>
        </View>

        <View style={styles.headerIcon}>
          <Ionicons
            name="stats-chart-outline"
            size={23}
            color={colors.primary}
          />
        </View>
      </View>

      {/* ========================================
          MONTHLY PRODUCTION OVERVIEW
      ======================================== */}

      <View style={styles.overview}>
        <View style={styles.overviewHeading}>
          <View style={styles.overviewHeadingText}>
            <BodyText size={17} weight="bold" tone={colors.primary}>
              Monthly production
            </BodyText>

            <View style={styles.monthRow}>
              <Ionicons
                name="calendar-outline"
                size={13}
                color={colors.secondary}
              />

              <BodyText size={12} tone={colors.muted} style={styles.monthText}>
                {monthLabel}
              </BodyText>
            </View>
          </View>

          <View style={styles.overviewIcon}>
            <Ionicons
              name="analytics-outline"
              size={22}
              color={colors.primary}
            />
          </View>
        </View>

        {/* PRODUCT QUANTITY CARDS */}

        <View style={styles.statsRow}>
          <Surface style={styles.statCard}>
            <View style={styles.statTop}>
              <View style={styles.statIcon}>
                <Ionicons name="leaf-outline" size={19} color="#356847" />
              </View>

              <BodyText
                size={12}
                weight="semibold"
                tone={colors.primary}
                style={styles.statLabel}
              >
                Cocoon
              </BodyText>
            </View>

            <BodyText
              size={23}
              weight="bold"
              tone={colors.primary}
              style={styles.statValue}
            >
              {dataReady ? totals.cocoon.toFixed(3) : "—"}
            </BodyText>

            <BodyText size={11} tone={colors.muted}>
              kg produced
            </BodyText>
          </Surface>

          <Surface style={styles.statCard}>
            <View style={styles.statTop}>
              <View style={[styles.statIcon, styles.silkStatIcon]}>
                <Ionicons name="layers-outline" size={19} color="#526F68" />
              </View>

              <BodyText
                size={12}
                weight="semibold"
                tone={colors.primary}
                style={styles.statLabel}
              >
                Raw Silk
              </BodyText>
            </View>

            <BodyText
              size={23}
              weight="bold"
              tone={colors.primary}
              style={styles.statValue}
            >
              {dataReady ? totals.rawSilk.toFixed(3) : "—"}
            </BodyText>

            <BodyText size={11} tone={colors.muted}>
              kg produced
            </BodyText>
          </Surface>
        </View>

        {/* RECEIPT STATUS SUMMARY */}

        <View style={styles.summaryRow}>
          <View style={styles.summaryItem}>
            <View style={styles.summaryLabel}>
              <View style={[styles.statusDot, styles.pendingDot]} />

              <BodyText size={10} tone={colors.muted}>
                Pending
              </BodyText>
            </View>

            <BodyText size={20} weight="bold" tone="#886039">
              {dataReady ? statusCounts.pending : "—"}
            </BodyText>
          </View>

          <View style={styles.summaryDivider} />

          <View style={styles.summaryItem}>
            <View style={styles.summaryLabel}>
              <View style={[styles.statusDot, styles.receivedDot]} />

              <BodyText size={10} tone={colors.muted}>
                Received
              </BodyText>
            </View>

            <BodyText size={20} weight="bold" tone="#356847">
              {dataReady ? statusCounts.received : "—"}
            </BodyText>
          </View>

          <View style={styles.summaryDivider} />

          <View style={styles.summaryItem}>
            <View style={styles.summaryLabel}>
              <View style={[styles.statusDot, styles.legacyDot]} />

              <BodyText size={10} tone={colors.muted}>
                Earlier
              </BodyText>
            </View>

            <BodyText size={20} weight="bold" tone={colors.secondary}>
              {dataReady ? statusCounts.legacy : "—"}
            </BodyText>
          </View>
        </View>

        <BodyText size={10} tone={colors.muted} style={styles.overviewNote}>
          Production totals include pending, received, and earlier records dated
          within this month.
        </BodyText>
      </View>

      {/* ========================================
          ADD PRODUCTION
      ======================================== */}

      {isAdmin && (
        <View style={styles.actionPanel}>
          <View style={styles.actionHeading}>
            <View style={styles.actionIcon}>
              <Ionicons
                name="add-circle-outline"
                size={23}
                color={colors.primary}
              />
            </View>

            <View style={styles.actionHeadingText}>
              <BodyText size={15} weight="bold" tone={colors.primary}>
                Record production
              </BodyText>

              <BodyText
                size={11}
                tone={colors.muted}
                style={styles.actionDescription}
              >
                Register a cocoon or raw silk batch.
              </BodyText>
            </View>
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add a production record"
            onPress={() => router.push("/production/add")}
            style={({ pressed }) => [
              styles.addButton,
              pressed && styles.pressedButton,
            ]}
          >
            <Ionicons name="add-outline" size={22} color={colors.surface} />

            <BodyText size={14} weight="bold" tone={colors.surface}>
              Add production
            </BodyText>

            <Ionicons
              name="chevron-forward-outline"
              size={17}
              color={colors.surface}
            />
          </Pressable>
        </View>
      )}

      {/* ========================================
          PRODUCTION RECORDS HEADER
      ======================================== */}

      <View style={styles.historySection}>
        <View style={styles.listHeader}>
          <View style={styles.listHeading}>
            <BodyText size={19} weight="bold" tone={colors.primary}>
              {showOtherPending ? "Pending receipts" : "Production records"}
            </BodyText>

            <BodyText size={12} tone={colors.muted} style={styles.listCaption}>
              {showOtherPending
                ? "Outside the current month"
                : `${monthLabel} · Current month`}
            </BodyText>
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="View older production records"
            onPress={() => router.push("/archive")}
            style={({ pressed }) => [
              styles.archiveButton,
              pressed && styles.pressedButton,
            ]}
          >
            <Ionicons name="archive-outline" size={17} color={colors.primary} />

            <BodyText size={12} weight="semibold" tone={colors.primary}>
              Archive
            </BodyText>
          </Pressable>
        </View>

        {/* ======================================
            HISTORICAL PENDING RECEIPTS
        ====================================== */}

        {!loading &&
          !error &&
          (otherPending.length > 0 || showOtherPending) && (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{
                selected: showOtherPending,
              }}
              onPress={togglePendingRecords}
              style={({ pressed }) => [
                styles.pendingPanel,
                showOtherPending && styles.returnPanel,
                pressed && styles.pressedButton,
              ]}
            >
              <View
                style={[
                  styles.pendingPanelIcon,
                  showOtherPending && styles.returnPanelIcon,
                ]}
              >
                <Ionicons
                  name={showOtherPending ? "calendar-outline" : "time-outline"}
                  size={22}
                  color={showOtherPending ? colors.primary : "#886039"}
                />
              </View>

              <View style={styles.pendingPanelText}>
                <BodyText
                  size={13}
                  weight="semibold"
                  tone={showOtherPending ? colors.primary : "#886039"}
                >
                  {showOtherPending
                    ? "Back to this month"
                    : "Older pending receipts"}
                </BodyText>

                <BodyText
                  size={11}
                  tone={colors.muted}
                  style={styles.pendingDescription}
                >
                  {showOtherPending
                    ? `Return to ${monthLabel}`
                    : `${otherPending.length} awaiting confirmation outside this month`}
                </BodyText>
              </View>

              <Ionicons
                name="chevron-forward-outline"
                size={18}
                color={showOtherPending ? colors.secondary : "#886039"}
              />
            </Pressable>
          )}

        {/* ======================================
            SEARCH AND FILTERS
        ====================================== */}

        <View style={styles.filterPanel}>
          <View style={styles.searchBox}>
            <Ionicons name="search-outline" size={19} color={colors.muted} />

            <TextInput
              accessibilityLabel="Search production records"
              style={styles.searchInput}
              value={search}
              onChangeText={setSearch}
              placeholder="Search batch, product, or status"
              placeholderTextColor="#77867A"
              autoCorrect={false}
            />

            {search.length > 0 && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Clear production search"
                onPress={() => setSearch("")}
                hitSlop={8}
                style={styles.clearSearchButton}
              >
                <Ionicons name="close-circle" size={19} color={colors.muted} />
              </Pressable>
            )}
          </View>

          {/* PRODUCT FILTER */}

          <BodyText
            size={11}
            weight="semibold"
            tone={colors.text}
            style={styles.filterLabel}
          >
            Product
          </BodyText>

          <View style={styles.filters}>
            {PRODUCT_FILTERS.map((option) => (
              <Pressable
                key={option}
                accessibilityRole="button"
                accessibilityState={{
                  selected: filter === option,
                }}
                onPress={() => setFilter(option)}
                style={({ pressed }) => [
                  styles.filter,
                  filter === option && styles.activeFilter,
                  pressed && styles.pressedButton,
                ]}
              >
                <BodyText
                  size={12}
                  weight="semibold"
                  tone={filter === option ? colors.surface : colors.secondary}
                  style={styles.filterText}
                >
                  {option}
                </BodyText>
              </Pressable>
            ))}
          </View>

          {/* RECEIPT STATUS FILTER */}

          {!showOtherPending && (
            <>
              <BodyText
                size={11}
                weight="semibold"
                tone={colors.text}
                style={styles.filterLabel}
              >
                Receipt status
              </BodyText>

              <View style={styles.statusFilters}>
                {STATUS_FILTERS.map((option) => (
                  <Pressable
                    key={option.value}
                    accessibilityRole="button"
                    accessibilityState={{
                      selected: statusFilter === option.value,
                    }}
                    onPress={() => setStatusFilter(option.value)}
                    style={({ pressed }) => [
                      styles.statusFilter,

                      statusFilter === option.value && styles.activeFilter,

                      pressed && styles.pressedButton,
                    ]}
                  >
                    <BodyText
                      size={11}
                      weight="semibold"
                      tone={
                        statusFilter === option.value
                          ? colors.surface
                          : colors.secondary
                      }
                      style={styles.filterText}
                    >
                      {option.label}
                    </BodyText>
                  </Pressable>
                ))}
              </View>
            </>
          )}

          {dataReady && (
            <View style={styles.filterFooter}>
              <BodyText
                size={11}
                weight="semibold"
                tone={colors.secondary}
                style={styles.matchCount}
              >
                {visible.length} matching{" "}
                {visible.length === 1 ? "record" : "records"}
              </BodyText>

              <View style={styles.sortIndicator}>
                <Ionicons name="time-outline" size={13} color={colors.muted} />

                <BodyText size={10} tone={colors.muted}>
                  Newest recorded first
                </BodyText>
              </View>
            </View>
          )}
        </View>

        {/* ======================================
            LOADING STATE
        ====================================== */}

        {loading && (
          <Surface style={styles.messageCard}>
            <ActivityIndicator size="large" color={colors.primary} />

            <BodyText size={13} tone={colors.muted} style={styles.messageText}>
              Loading production records...
            </BodyText>
          </Surface>
        )}

        {/* ======================================
            ERROR STATE
        ====================================== */}

        {!loading && error !== "" && (
          <Surface style={styles.messageCard}>
            <View style={styles.errorIcon}>
              <Ionicons
                name="alert-circle-outline"
                size={28}
                color={colors.danger}
              />
            </View>

            <BodyText
              size={14}
              weight="semibold"
              tone={colors.danger}
              style={styles.messageText}
            >
              Unable to load records
            </BodyText>

            <BodyText size={12} tone={colors.muted} style={styles.messageText}>
              {error}
            </BodyText>
          </Surface>
        )}

        {/* ======================================
            PRODUCTION RECORD CARDS
        ====================================== */}

        {dataReady && (
          <View style={styles.records}>
            {visible.map((item) => {
              const isPending = item.status === "pending";

              const isReceived = item.status === "received";

              const statusColor = isPending
                ? "#886039"
                : isReceived
                  ? "#356847"
                  : colors.secondary;

              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  accessibilityLabel={`View production details for ${item.batchId}`}
                  onPress={() =>
                    router.push({
                      pathname: "/production/[id]",

                      params: {
                        id: item.id,
                      },
                    })
                  }
                  style={({ pressed }) => [pressed && styles.pressedButton]}
                >
                  <Surface style={styles.recordCard}>
                    {/* STATUS ACCENT */}

                    <View
                      pointerEvents="none"
                      style={[
                        styles.recordAccent,

                        isPending
                          ? styles.pendingAccent
                          : isReceived
                            ? styles.receivedAccent
                            : styles.legacyAccent,
                      ]}
                    />

                    {/* BATCH HEADER */}

                    <View style={styles.cardTop}>
                      <View
                        style={[
                          styles.batchIcon,

                          item.product === "Raw Silk" && styles.silkBatchIcon,
                        ]}
                      >
                        <Ionicons
                          name={
                            item.product === "Cocoon"
                              ? "leaf-outline"
                              : "layers-outline"
                          }
                          size={20}
                          color={colors.secondary}
                        />
                      </View>

                      <View style={styles.batchInfo}>
                        <BodyText size={14} weight="bold" tone={colors.primary}>
                          {item.batchId}
                        </BodyText>

                        <BodyText
                          size={11}
                          tone={colors.muted}
                          style={styles.productText}
                        >
                          {item.product}
                          {item.isDemo ? " · Sample" : ""}
                        </BodyText>
                      </View>
                    </View>

                    {/* PRODUCTION SOURCE */}

                    <View style={styles.sourceRow}>
                      <Ionicons
                        name="git-branch-outline"
                        size={14}
                        color={colors.secondary}
                      />

                      <BodyText
                        size={11}
                        tone={colors.muted}
                        style={styles.sourceText}
                      >
                        Record Source:{" "}
                        <BodyText
                          size={11}
                          weight="semibold"
                          tone={colors.secondary}
                        >
                          From Production
                        </BodyText>
                      </BodyText>
                    </View>

                    <View style={styles.divider} />

                    {/* QUANTITY PRODUCED */}

                    <BodyText size={11} weight="semibold" tone={colors.muted}>
                      Quantity produced
                    </BodyText>

                    <View style={styles.quantityRow}>
                      <BodyText size={27} weight="bold" tone={colors.primary}>
                        {item.quantityProducedKg.toFixed(3)}
                      </BodyText>

                      <BodyText size={14} weight="semibold" tone={colors.muted}>
                        kg
                      </BodyText>
                    </View>

                    {/* PRODUCTION DATE */}

                    <View style={styles.dateRow}>
                      <Ionicons
                        name="calendar-outline"
                        size={14}
                        color={colors.muted}
                      />

                      <BodyText
                        size={11}
                        tone={colors.muted}
                        style={styles.metadataText}
                      >
                        Production date: {item.productionDate}
                      </BodyText>
                    </View>

                    {/* RECEIPT STATUS */}

                    <View
                      style={[
                        styles.receiptPanel,

                        isPending
                          ? styles.pendingStatus
                          : isReceived
                            ? styles.receivedStatus
                            : styles.legacyStatus,
                      ]}
                    >
                      <View
                        style={[
                          styles.receiptIcon,

                          isPending
                            ? styles.pendingReceiptIcon
                            : isReceived
                              ? styles.receivedReceiptIcon
                              : styles.legacyReceiptIcon,
                        ]}
                      >
                        <Ionicons
                          name={
                            isPending
                              ? "time-outline"
                              : isReceived
                                ? "checkmark-circle-outline"
                                : "document-text-outline"
                          }
                          size={21}
                          color={statusColor}
                        />
                      </View>

                      <View style={styles.receiptText}>
                        <BodyText size={12} weight="bold" tone={statusColor}>
                          {statusText(item)}
                        </BodyText>

                        <BodyText
                          size={11}
                          tone={colors.muted}
                          style={styles.receiptDescription}
                        >
                          {isPending
                            ? "Awaiting inventory receipt"
                            : isReceived
                              ? "Receipt confirmation recorded"
                              : "Historical production record"}
                        </BodyText>
                      </View>
                    </View>

                    {/* PRODUCTION NOTES */}

                    {item.notes.trim() !== "" && (
                      <View style={styles.notes}>
                        <BodyText
                          size={11}
                          weight="semibold"
                          tone={colors.muted}
                        >
                          Notes
                        </BodyText>

                        <BodyText
                          size={12}
                          tone={colors.text}
                          style={styles.notesText}
                        >
                          {item.notes}
                        </BodyText>
                      </View>
                    )}

                    {/* RECORDED DATE */}

                    <View style={styles.recordedAt}>
                      <Ionicons
                        name="time-outline"
                        size={14}
                        color={colors.muted}
                      />

                      <BodyText
                        size={11}
                        tone={colors.muted}
                        style={styles.metadataText}
                      >
                        Recorded {item.createdAt}
                      </BodyText>
                    </View>

                    {/* EXISTING DETAILS ROUTE */}

                    <View style={styles.detailsButton}>
                      <BodyText
                        size={12}
                        weight="semibold"
                        tone={isPending ? "#886039" : colors.primary}
                      >
                        {isPending && isAdmin
                          ? "View receipt details"
                          : "View details"}
                      </BodyText>

                      <Ionicons
                        name="chevron-forward-outline"
                        size={18}
                        color={isPending ? "#886039" : colors.primary}
                      />
                    </View>
                  </Surface>
                </Pressable>
              );
            })}

            {/* EMPTY STATE */}

            {visible.length === 0 && (
              <Surface style={styles.emptyCard}>
                <View style={styles.emptyIcon}>
                  <Ionicons
                    name={
                      scopedRecords.length === 0
                        ? "document-text-outline"
                        : "search-outline"
                    }
                    size={28}
                    color={colors.secondary}
                  />
                </View>

                <BodyText
                  size={15}
                  weight="semibold"
                  tone={colors.primary}
                  style={styles.emptyTitle}
                >
                  {scopedRecords.length === 0
                    ? showOtherPending
                      ? "No older pending receipts"
                      : "No production this month"
                    : "No matching records"}
                </BodyText>

                <BodyText
                  size={12}
                  tone={colors.muted}
                  style={styles.emptyDescription}
                >
                  {scopedRecords.length === 0
                    ? showOtherPending
                      ? "There are no pending receipts outside the current month."
                      : "New production records will appear here. View previous records in Archive."
                    : "Try another search or filter."}
                </BodyText>

                {scopedRecords.length > 0 && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Reset production filters"
                    onPress={() => {
                      setSearch("");

                      setFilter("All");

                      setStatusFilter("All");
                    }}
                    style={({ pressed }) => [
                      styles.resetButton,
                      pressed && styles.pressedButton,
                    ]}
                  >
                    <Ionicons
                      name="refresh-outline"
                      size={16}
                      color={colors.primary}
                    />

                    <BodyText size={12} weight="semibold" tone={colors.primary}>
                      Reset filters
                    </BodyText>
                  </Pressable>
                )}
              </Surface>
            )}

            {visible.length > 0 && (
              <BodyText
                size={12}
                tone={colors.muted}
                style={styles.historyNote}
              >
                Showing {visible.length} of {scopedRecords.length}{" "}
                {scopedRecords.length === 1 ? "record" : "records"}.
              </BodyText>
            )}
          </View>
        )}
      </View>
    </Page>
  );
}

// ==========================================
// SCREEN STYLES
// ==========================================

const styles = StyleSheet.create({
  // HEADER

  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    position: "relative",
    overflow: "hidden",
    paddingVertical: 5,
    minHeight: 88,
  },

  headerDecoration: {
    position: "absolute",
    top: 1,
    right: 46,
    opacity: 0.43,
    transform: [{ rotate: "-23deg" }],
  },

  headerText: {
    flex: 1,
    minWidth: 0,
  },

  title: {
    marginTop: 3,
    letterSpacing: -0.7,
  },

  subtitle: {
    marginTop: 4,
    lineHeight: 18,
  },

  headerIcon: {
    width: 45,
    height: 45,
    borderRadius: 15,
    backgroundColor: "#E4EFE2",
    borderColor: "#CDDDCB",
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 9,
  },

  // MONTHLY OVERVIEW

  overview: {
    marginTop: 13,
    padding: 12,
    backgroundColor: "#EDF4E9",
    borderWidth: 1,
    borderColor: "#DCE8D6",
    borderRadius: 18,
  },

  overviewHeading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 12,
  },

  overviewHeadingText: {
    flex: 1,
    minWidth: 0,
  },

  overviewIcon: {
    width: 39,
    height: 39,
    borderRadius: 12,
    backgroundColor: "#DCE9D7",
    alignItems: "center",
    justifyContent: "center",
  },

  monthRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 4,
  },

  monthText: {
    flex: 1,
    lineHeight: 17,
  },

  statsRow: {
    flexDirection: "row",
    gap: 8,
  },

  statCard: {
    flex: 1,
    minWidth: 0,
    padding: 11,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: "#DDE7DB",
    borderRadius: 13,
  },

  statTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },

  statIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: "#E6F0E2",
    alignItems: "center",
    justifyContent: "center",
  },

  silkStatIcon: {
    backgroundColor: "#E5EEE9",
  },

  statLabel: {
    flex: 1,
  },

  statValue: {
    marginTop: 10,
    marginBottom: 3,
    letterSpacing: -0.6,
  },

  // STATUS SUMMARY

  summaryRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 11,
    paddingVertical: 11,
    paddingHorizontal: 5,
    backgroundColor: "#F8FBF6",
    borderWidth: 1,
    borderColor: "#DDE7DB",
    borderRadius: 12,
  },

  summaryItem: {
    flex: 1,
    minWidth: 0,
    alignItems: "center",
    gap: 5,
  },

  summaryLabel: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },

  summaryDivider: {
    width: 1,
    height: 31,
    backgroundColor: "#DCE7D9",
  },

  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },

  pendingDot: {
    backgroundColor: "#B58D54",
  },

  receivedDot: {
    backgroundColor: "#669471",
  },

  legacyDot: {
    backgroundColor: "#A0AAA0",
  },

  overviewNote: {
    marginTop: 9,
    lineHeight: 15,
  },

  // ADD PRODUCTION

  actionPanel: {
    marginTop: 13,
    padding: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: "#DCE8D6",
    borderRadius: 16,
  },

  actionHeading: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  actionIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: "#E6F0E2",
    alignItems: "center",
    justifyContent: "center",
  },

  actionHeadingText: {
    flex: 1,
    minWidth: 0,
  },

  actionDescription: {
    marginTop: 3,
    lineHeight: 16,
  },

  addButton: {
    marginTop: 11,
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: colors.primary,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 9,
    paddingHorizontal: 10,
    paddingVertical: 9,
    shadowColor: colors.primary,
    shadowOpacity: 0.1,
    shadowRadius: 6,
    shadowOffset: {
      width: 0,
      height: 3,
    },
    elevation: 2,
  },

  pressedButton: {
    opacity: 0.76,
  },

  // RECORDS HEADER

  historySection: {
    marginTop: 20,
    marginBottom: 20,
  },

  listHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 12,
  },

  listHeading: {
    flex: 1,
    minWidth: 0,
  },

  listCaption: {
    marginTop: 5,
    lineHeight: 17,
  },

  archiveButton: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: "#D2E3D0",
    backgroundColor: "#F1F7EF",
  },

  // OLDER PENDING RECEIPTS

  pendingPanel: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    backgroundColor: "#FFF5E7",
    borderColor: "#F2DFBF",
    borderWidth: 1,
    borderRadius: 13,
    padding: 11,
    marginBottom: 12,
  },

  returnPanel: {
    backgroundColor: "#F1F7EF",
    borderColor: "#D2E3D0",
  },

  pendingPanelIcon: {
    width: 37,
    height: 37,
    borderRadius: 11,
    backgroundColor: "#F3E4CD",
    justifyContent: "center",
    alignItems: "center",
  },

  returnPanelIcon: {
    backgroundColor: "#E0ECDD",
  },

  pendingPanelText: {
    flex: 1,
    minWidth: 0,
  },

  pendingDescription: {
    marginTop: 4,
    lineHeight: 16,
  },

  // SEARCH AND FILTERS

  filterPanel: {
    padding: 12,
    marginBottom: 13,
    backgroundColor: colors.surface,
    borderColor: "#E0E8DE",
    borderWidth: 1,
    borderRadius: 17,
  },

  searchBox: {
    minHeight: 45,
    borderWidth: 1,
    borderColor: "#DCE6DC",
    borderRadius: 10,
    backgroundColor: "#F9FBF9",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    gap: 8,
  },

  searchInput: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    paddingVertical: 8,
    fontSize: 13,
    fontFamily: fonts.regular,
    color: colors.text,
  },

  clearSearchButton: {
    width: 26,
    height: 36,
    justifyContent: "center",
    alignItems: "center",
  },

  filterLabel: {
    marginTop: 10,
    marginBottom: 6,
  },

  filters: {
    flexDirection: "row",
    gap: 6,
  },

  filter: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#DBE6DA",
    backgroundColor: "#F9FBF8",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 5,
    paddingVertical: 8,
  },

  statusFilters: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },

  statusFilter: {
    flexGrow: 1,
    minHeight: 44,
    paddingHorizontal: 9,
    paddingVertical: 8,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: "#DBE6DA",
    backgroundColor: "#F9FBF8",
    alignItems: "center",
    justifyContent: "center",
  },

  activeFilter: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },

  filterText: {
    textAlign: "center",
  },

  filterFooter: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
    marginTop: 11,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#E9EFE8",
  },

  matchCount: {
    flexShrink: 1,
    fontFamily: fonts.medium,
  },

  sortIndicator: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },

  // LOADING AND ERROR STATES

  messageCard: {
    padding: 22,
    alignItems: "center",
    borderRadius: 17,
    marginBottom: 12,
  },

  messageText: {
    marginTop: 9,
    textAlign: "center",
    lineHeight: 19,
  },

  errorIcon: {
    width: 53,
    height: 53,
    borderRadius: 17,
    backgroundColor: "#FBEDEC",
    alignItems: "center",
    justifyContent: "center",
  },

  // RECORD CARDS

  records: {
    gap: 12,
  },

  recordCard: {
    position: "relative",
    overflow: "hidden",
    padding: 13,
    backgroundColor: colors.surface,
    borderColor: "#DEE7DE",
    borderWidth: 1,
    borderRadius: 17,
    shadowColor: colors.primary,
    shadowOpacity: 0.05,
    shadowOffset: {
      width: 0,
      height: 3,
    },
    shadowRadius: 7,
    elevation: 1,
  },

  recordAccent: {
    position: "absolute",
    top: 15,
    bottom: 15,
    left: 0,
    width: 3,
    borderTopRightRadius: 3,
    borderBottomRightRadius: 3,
  },

  pendingAccent: {
    backgroundColor: "#B99771",
  },

  receivedAccent: {
    backgroundColor: "#669471",
  },

  legacyAccent: {
    backgroundColor: "#A0AAA0",
  },

  cardTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },

  batchIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "#E6F0E2",
    alignItems: "center",
    justifyContent: "center",
  },

  silkBatchIcon: {
    backgroundColor: "#E5EEE9",
  },

  batchInfo: {
    flex: 1,
    minWidth: 0,
  },

  productText: {
    marginTop: 3,
  },

  // PRODUCTION SOURCE

  sourceRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 10,
    paddingHorizontal: 8,
    paddingVertical: 7,
    backgroundColor: "#F7FAF6",
    borderRadius: 8,
  },

  sourceText: {
    flex: 1,
    lineHeight: 16,
  },

  divider: {
    height: 1,
    backgroundColor: "#E9EFE8",
    marginVertical: 10,
  },

  // PRODUCTION QUANTITY

  quantityRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "baseline",
    gap: 5,
    marginTop: 3,
  },

  dateRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginTop: 10,
  },

  metadataText: {
    flex: 1,
    lineHeight: 16,
  },

  // RECEIPT STATUS PANEL

  receiptPanel: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    borderWidth: 1,
    borderRadius: 12,
    marginTop: 12,
    padding: 9,
  },

  pendingStatus: {
    backgroundColor: "#FFF5E7",
    borderColor: "#F2DFBF",
  },

  receivedStatus: {
    backgroundColor: "#EFF7ED",
    borderColor: "#D9E8D6",
  },

  legacyStatus: {
    backgroundColor: "#F2F5F0",
    borderColor: "#E1E8DE",
  },

  receiptIcon: {
    width: 35,
    height: 35,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },

  pendingReceiptIcon: {
    backgroundColor: "#F3E4CD",
  },

  receivedReceiptIcon: {
    backgroundColor: "#DCEBD7",
  },

  legacyReceiptIcon: {
    backgroundColor: "#E3EAE0",
  },

  receiptText: {
    flex: 1,
    minWidth: 0,
  },

  receiptDescription: {
    marginTop: 3,
    lineHeight: 16,
  },

  // PRODUCTION NOTES

  notes: {
    marginTop: 10,
    padding: 10,
    borderRadius: 10,
    backgroundColor: "#F7FAF6",
    borderWidth: 1,
    borderColor: "#E4EBDF",
  },

  notesText: {
    marginTop: 4,
    lineHeight: 18,
  },

  recordedAt: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 7,
    marginTop: 11,
  },

  // RECORD DETAILS

  detailsButton: {
    minHeight: 44,
    marginTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#E9EFE8",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 8,
  },

  // EMPTY STATE

  emptyCard: {
    padding: 23,
    alignItems: "center",
    borderRadius: 17,
    borderColor: "#DFE8DD",
  },

  emptyIcon: {
    width: 57,
    height: 57,
    borderRadius: 18,
    backgroundColor: "#EAF2E6",
    alignItems: "center",
    justifyContent: "center",
  },

  emptyTitle: {
    marginTop: 11,
    textAlign: "center",
  },

  emptyDescription: {
    marginTop: 6,
    textAlign: "center",
    lineHeight: 18,
    maxWidth: 270,
  },

  resetButton: {
    minHeight: 40,
    marginTop: 14,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: "#CDDFCB",
    borderRadius: 10,
    backgroundColor: "#F2F8EE",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },

  historyNote: {
    textAlign: "center",
    marginTop: 3,
    lineHeight: 18,
  },
});

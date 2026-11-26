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

import { colors, radius } from "@/theme/tokens";

export default function FarmerAnalyticsScreen() {
  const [purchases, setPurchases] = useState<AnalyticsPurchase[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [invalidCount, setInvalidCount] = useState(0);

  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [farmerSearch, setFarmerSearch] = useState("");

  const [classification, setClassification] = useState<CocoonClass | "All">(
    "All",
  );

  const [silkwormCode, setSilkwormCode] = useState<SilkwormCode | "All">("All");

  useEffect(() => {
    return subscribeToAnalyticsPurchases(
      (items, invalid) => {
        setPurchases(items);
        setInvalidCount(invalid);
        setLoading(false);
        setError("");
      },
      (caught) => {
        console.error("Farmer analytics loading error:", caught);

        setError(
          "Unable to load farmer purchases. Check your read permissions.",
        );

        setLoading(false);
      },
    );
  }, []);

  const validDates =
    validOptionalDate(dateFrom) &&
    validOptionalDate(dateTo) &&
    (!dateFrom || !dateTo || dateFrom <= dateTo);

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

  const totalKg =
    farmers.reduce(
      (sum, farmer) => sum + Math.round(farmer.totalKg * 1000),
      0,
    ) / 1000;

  const maxKg = farmers[0]?.totalKg || 1;

  function clearFilters() {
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

  return (
    <Page>
      <Pressable
        onPress={goBack}
        style={styles.back}
        accessibilityRole="button"
      >
        <Ionicons name="arrow-back" size={21} color={colors.primary} />

        <BodyText size={13} weight="semibold" tone={colors.primary}>
          Back
        </BodyText>
      </Pressable>

      <BodyText size={13} weight="semibold" tone={colors.secondary}>
        CocoonTrack
      </BodyText>

      <BodyText
        size={27}
        weight="bold"
        tone={colors.primary}
        style={styles.title}
      >
        Farmer analytics
      </BodyText>

      <BodyText size={13} tone={colors.muted} style={styles.subtitle}>
        Tap a farmer's supply bar to see their classification breakdown.
      </BodyText>

      {loading ? (
        <Surface style={styles.centered}>
          <ActivityIndicator color={colors.primary} size="large" />

          <BodyText size={13} tone={colors.muted}>
            Loading farmer purchases...
          </BodyText>
        </Surface>
      ) : error ? (
        <Surface style={styles.centered}>
          <BodyText size={13} tone={colors.danger}>
            {error}
          </BodyText>
        </Surface>
      ) : (
        <>
          {/* Supply summary */}
          <View style={styles.summaryRow}>
            <Surface style={styles.summaryTile}>
              <BodyText size={11} tone={colors.muted}>
                Farmer supply
              </BodyText>

              <BodyText size={22} weight="bold" tone={colors.primary}>
                {totalKg.toFixed(3)} kg
              </BodyText>
            </Surface>

            <Surface style={styles.summaryTile}>
              <BodyText size={11} tone={colors.muted}>
                Supplying farmers
              </BodyText>

              <BodyText size={22} weight="bold" tone={colors.primary}>
                {farmers.length}
              </BodyText>
            </Surface>
          </View>

          {/* Analytics filters */}
          <Surface style={styles.filterCard}>
            <View style={styles.filterHeader}>
              <BodyText size={15} weight="bold" tone={colors.primary}>
                Filters
              </BodyText>

              <Pressable onPress={clearFilters} accessibilityRole="button">
                <BodyText size={12} weight="semibold" tone={colors.secondary}>
                  Clear all
                </BodyText>
              </Pressable>
            </View>

            <BodyText
              size={12}
              weight="semibold"
              tone={colors.text}
              style={styles.label}
            >
              Find farmer
            </BodyText>

            <TextInput
              value={farmerSearch}
              onChangeText={setFarmerSearch}
              placeholder="Search by farmer name or ID"
              placeholderTextColor="#9BA79D"
              style={styles.input}
            />

            <BodyText
              size={12}
              weight="semibold"
              tone={colors.text}
              style={styles.label}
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

            {!validDates && (
              <BodyText size={11} tone={colors.danger} style={styles.errorText}>
                Enter valid dates (YYYY-MM-DD), with From no later than To.
              </BodyText>
            )}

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
                    accessibilityState={{
                      selected,
                    }}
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
                    accessibilityState={{
                      selected,
                    }}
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
          </Surface>

          {/* Do not silently hide damaged data. */}
          {invalidCount > 0 && (
            <BodyText size={11} tone={colors.danger} style={styles.warning}>
              {invalidCount} purchase record(s) were excluded because their
              saved data is incomplete or invalid. Totals may be incomplete.
            </BodyText>
          )}

          <BodyText
            size={17}
            weight="bold"
            tone={colors.primary}
            style={styles.sectionTitle}
          >
            Farmer supply ranking
          </BodyText>

          <BodyText size={12} tone={colors.muted} style={styles.sectionCaption}>
            Kilograms received from genuine farmer purchases only. Tap a farmer
            to view Class AA, A, B, and C.
          </BodyText>

          {/* Graph legend */}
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

                <BodyText size={11} tone={colors.muted}>
                  Class {option}
                </BodyText>
              </View>
            ))}
          </View>

          {/* Farmer graph */}
          {farmers.length === 0 ? (
            <Surface style={styles.emptyCard}>
              <Ionicons
                name="bar-chart-outline"
                size={28}
                color={colors.secondary}
              />

              <BodyText size={13} tone={colors.muted} style={styles.emptyText}>
                No farmer purchases match the selected filters.
              </BodyText>
            </Surface>
          ) : (
            farmers.map((farmer, index) => (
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
                    <View style={styles.farmerTitle}>
                      <BodyText size={12} weight="bold" tone={colors.primary}>
                        {index + 1}. {farmer.farmerName}
                      </BodyText>

                      <BodyText size={11} tone={colors.muted}>
                        {farmer.purchaseCount} purchase(s)
                        {" · "}
                        {farmer.lineCount} line(s)
                      </BodyText>
                    </View>

                    <BodyText size={13} weight="bold" tone={colors.primary}>
                      {farmer.totalKg.toFixed(3)} kg
                    </BodyText>

                    <Ionicons
                      name="chevron-forward-outline"
                      size={16}
                      color={colors.secondary}
                    />
                  </View>

                  {/* Scale by the largest farmer.
                      Segment by classification. */}
                  <View style={styles.graphTrack}>
                    <View
                      style={[
                        styles.stackedBar,
                        {
                          width: `${
                            (farmer.totalKg / maxKg) * 100
                          }%` as `${number}%`,
                        },
                      ]}
                    >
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
                    style={styles.tapHint}
                  >
                    View classification graph
                  </BodyText>
                </Surface>
              </Pressable>
            ))
          )}
        </>
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  back: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 24,
  },
  title: {
    marginTop: 5,
  },
  subtitle: {
    marginTop: 7,
    marginBottom: 20,
    lineHeight: 19,
  },
  centered: {
    padding: 25,
    alignItems: "center",
    gap: 12,
  },
  summaryRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 18,
  },
  summaryTile: {
    flex: 1,
    minWidth: 0,
    padding: 14,
    gap: 9,
  },
  filterCard: {
    padding: 16,
  },
  filterHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 18,
  },
  label: {
    marginBottom: 9,
  },
  input: {
    minHeight: 47,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.small,
    paddingHorizontal: 12,
    color: colors.text,
    backgroundColor: colors.surface,
    fontSize: 12,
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
  errorText: {
    marginTop: -8,
    marginBottom: 14,
  },
  classRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 7,
    marginBottom: 18,
  },
  classOption: {
    paddingHorizontal: 10,
    minHeight: 39,
    borderRadius: radius.small,
    borderWidth: 1,
    borderColor: colors.border,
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
    minHeight: 39,
    borderRadius: radius.small,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  warning: {
    marginTop: 13,
    lineHeight: 17,
  },
  sectionTitle: {
    marginTop: 25,
  },
  sectionCaption: {
    marginTop: 6,
    lineHeight: 18,
  },
  legendRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 14,
    marginTop: 18,
    marginBottom: 11,
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  legendDot: {
    height: 10,
    width: 10,
    borderRadius: 3,
  },
  emptyCard: {
    alignItems: "center",
    padding: 22,
    gap: 9,
  },
  emptyText: {
    textAlign: "center",
  },
  farmerCard: {
    padding: 15,
    marginBottom: 10,
  },
  farmerHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  farmerTitle: {
    flex: 1,
    gap: 4,
  },
  graphTrack: {
    height: 20,
    borderRadius: 7,
    overflow: "hidden",
    backgroundColor: colors.primarySoft,
    marginTop: 14,
  },
  stackedBar: {
    height: "100%",
    flexDirection: "row",
    overflow: "hidden",
    borderRadius: 7,
  },
  tapHint: {
    marginTop: 8,
  },
});

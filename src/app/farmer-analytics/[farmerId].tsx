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
    type AnalyticsFilters,
    type AnalyticsPurchase,
} from "@/features/farmer-analytics/farmerAnalyticsService";

import type {
    CocoonClass,
    SilkwormCode,
} from "@/features/cocoon-purchases/cocoonPurchaseService";

import { colors, radius } from "@/theme/tokens";

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <BodyText size={12} tone={colors.muted} style={styles.infoLabel}>
        {label}
      </BodyText>

      <BodyText
        size={12}
        weight="semibold"
        tone={colors.text}
        style={styles.infoValue}
      >
        {value}
      </BodyText>
    </View>
  );
}

export default function FarmerClassificationScreen() {
  const params = useLocalSearchParams<{
    farmerId: string;
    from?: string;
    to?: string;
    grade?: string;
    code?: string;
  }>();

  const farmerId = typeof params.farmerId === "string" ? params.farmerId : "";

  const [purchases, setPurchases] = useState<AnalyticsPurchase[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [invalidCount, setInvalidCount] = useState(0);

  // Read the original Farmer Purchase records.
  useEffect(() => {
    if (!farmerId) {
      setLoading(false);
      setError("Invalid farmer ID.");
      return;
    }

    return subscribeToAnalyticsPurchases(
      (items, invalid) => {
        setPurchases(items);
        setInvalidCount(invalid);
        setLoading(false);
        setError("");
      },
      (caught) => {
        console.error("Farmer classification loading error:", caught);

        setError("Unable to load this farmer's purchases.");

        setLoading(false);
      },
    );
  }, [farmerId]);

  // Carry the main dashboard filters into
  // the farmer's classification graph.
  const filters: AnalyticsFilters = {
    dateFrom: typeof params.from === "string" ? params.from : "",

    dateTo: typeof params.to === "string" ? params.to : "",

    classification:
      typeof params.grade === "string" &&
      FARMER_CLASSES.some((option) => option === params.grade)
        ? (params.grade as CocoonClass)
        : "All",

    silkwormCode:
      typeof params.code === "string" &&
      FARMER_SILKWORM_CODES.some((option) => option === params.code)
        ? (params.code as SilkwormCode)
        : "All",
  };

  const summary = useMemo(
    () =>
      calculateFarmerSupply(purchases, filters).find(
        (item) => item.farmerId === farmerId,
      ),
    [
      purchases,
      farmerId,
      filters.dateFrom,
      filters.dateTo,
      filters.classification,
      filters.silkwormCode,
    ],
  );

  // Unfiltered lookup preserves the farmer's name
  // even when filters match no supply lines.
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

  const purchaseLines = useMemo(
    () => filteredLinesForFarmer(purchases, farmerId, filters),
    [
      purchases,
      farmerId,
      filters.dateFrom,
      filters.dateTo,
      filters.classification,
      filters.silkwormCode,
    ],
  );

  const classes = summary?.classificationKg ?? {
    AA: 0,
    A: 0,
    B: 0,
    C: 0,
  };

  const maxClassKg = Math.max(
    ...FARMER_CLASSES.map((option) => classes[option]),
    1,
  );

  const totalKg = summary?.totalKg ?? 0;

  const farmerName = allTime?.farmerName || "Farmer";

  function goBack() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/farmer-analytics");
    }
  }

  if (loading) {
    return (
      <Page>
        <View style={styles.state}>
          <ActivityIndicator size="large" color={colors.primary} />

          <BodyText size={13} tone={colors.muted}>
            Loading farmer classification...
          </BodyText>
        </View>
      </Page>
    );
  }

  if (error || !allTime) {
    return (
      <Page>
        <View style={styles.state}>
          <BodyText size={15} weight="bold" tone={colors.primary}>
            Farmer analytics unavailable
          </BodyText>

          <BodyText size={12} tone={colors.muted}>
            {error || "No recorded purchases for this farmer."}
          </BodyText>

          <Pressable onPress={goBack} style={styles.backButton}>
            <BodyText size={13} weight="semibold" tone={colors.primary}>
              Back to farmer analytics
            </BodyText>
          </Pressable>
        </View>
      </Page>
    );
  }

  return (
    <Page>
      {/* Back */}
      <Pressable
        onPress={goBack}
        style={styles.back}
        accessibilityRole="button"
      >
        <Ionicons name="arrow-back" size={21} color={colors.primary} />

        <BodyText size={13} weight="semibold" tone={colors.primary}>
          Farmer analytics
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
        Farmer classification
      </BodyText>

      <BodyText size={13} tone={colors.muted} style={styles.subtitle}>
        Breakdown of Cocoon classes supplied by this farmer.
      </BodyText>

      {/* Green summary card */}
      <View style={styles.hero}>
        <View style={styles.heroTop}>
          <View style={styles.heroIcon}>
            <Ionicons name="leaf-outline" size={24} color={colors.surface} />
          </View>

          <BodyText size={11} weight="semibold" tone="#DCE9DC">
            Farmer supply
          </BodyText>
        </View>

        <BodyText
          size={23}
          weight="bold"
          tone={colors.surface}
          style={styles.farmerName}
        >
          {farmerName}
        </BodyText>

        <View style={styles.heroDivider} />

        <BodyText size={12} tone="#DCE9DC">
          Total Cocoon supply (filtered)
        </BodyText>

        <BodyText
          size={29}
          weight="bold"
          tone={colors.surface}
          style={styles.total}
        >
          {totalKg.toFixed(3)} kg
        </BodyText>
      </View>

      {/* Active filters */}
      {(filters.dateFrom ||
        filters.dateTo ||
        filters.classification !== "All" ||
        filters.silkwormCode !== "All") && (
        <Surface style={styles.filtersCard}>
          <BodyText size={12} weight="semibold" tone={colors.primary}>
            Active filters
          </BodyText>

          <BodyText size={12} tone={colors.muted} style={styles.filterInfo}>
            Date: {filters.dateFrom || "Any"} to {filters.dateTo || "Any"}
            {"\n"}
            Class: {filters.classification}
            {" · "}
            Code: {filters.silkwormCode}
          </BodyText>
        </Surface>
      )}

      {invalidCount > 0 && (
        <BodyText size={11} tone={colors.danger} style={styles.warning}>
          {invalidCount} invalid purchase record(s) were excluded; totals may be
          incomplete.
        </BodyText>
      )}

      {/* Classification graph */}
      <BodyText
        size={17}
        weight="bold"
        tone={colors.primary}
        style={styles.sectionTitle}
      >
        Cocoon classification graph
      </BodyText>

      <Surface style={styles.graphCard}>
        {FARMER_CLASSES.map((option) => {
          const kg = classes[option];

          const percentage = totalKg > 0 ? (kg / totalKg) * 100 : 0;

          return (
            <View key={option} style={styles.graphItem}>
              <View style={styles.graphHeading}>
                <BodyText size={12} weight="semibold" tone={colors.primary}>
                  Class {option}
                </BodyText>

                <BodyText size={12} weight="semibold" tone={colors.text}>
                  {kg.toFixed(3)} kg
                  {" · "}
                  {percentage.toFixed(1)}%
                </BodyText>
              </View>

              <View style={styles.track}>
                {kg > 0 && (
                  <View
                    style={[
                      styles.fill,
                      {
                        width: `${(kg / maxClassKg) * 100}%` as `${number}%`,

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
          <BodyText size={12} tone={colors.muted} style={styles.zeroNote}>
            No supplies match the filters selected on the ranking screen.
          </BodyText>
        )}
      </Surface>

      {/* Farmer summary */}
      <BodyText
        size={17}
        weight="bold"
        tone={colors.primary}
        style={styles.sectionTitle}
      >
        Farmer supply information
      </BodyText>

      <Surface style={styles.infoCard}>
        <DetailRow label="Farmer name" value={farmerName} />

        <DetailRow
          label="Purchases"
          value={String(summary?.purchaseCount ?? 0)}
        />

        <DetailRow
          label="Supply lines"
          value={String(summary?.lineCount ?? 0)}
        />

        <DetailRow
          label="Latest matching purchase"
          value={summary?.latestPurchaseDate || "Not recorded"}
        />

        <DetailRow label="Total kilograms" value={`${totalKg.toFixed(3)} kg`} />
      </Surface>

      <BodyText size={12} tone={colors.muted} style={styles.idCaption}>
        Farmer ID
      </BodyText>

      <BodyText size={12} tone={colors.text} style={styles.farmerIdText}>
        {farmerId}
      </BodyText>

      {/* Original supply-line history */}
      <BodyText
        size={17}
        weight="bold"
        tone={colors.primary}
        style={styles.sectionTitle}
      >
        Recent matching supply lines
      </BodyText>

      <BodyText size={12} tone={colors.muted} style={styles.listCaption}>
        From original Farmer Purchase records, never from Inventory or duplicate
        Stock-In entries.
      </BodyText>

      {purchaseLines.length === 0 ? (
        <Surface style={styles.listCard}>
          <BodyText size={12} tone={colors.muted}>
            No supply lines match these filters.
          </BodyText>
        </Surface>
      ) : (
        purchaseLines.slice(0, 10).map((line) => (
          <Surface
            key={`${line.purchaseId}_${line.lineIndex}`}
            style={styles.listCard}
          >
            <View style={styles.lineHeader}>
              <BodyText size={13} weight="bold" tone={colors.primary}>
                {line.batchId}
              </BodyText>

              <BodyText size={13} weight="bold" tone={colors.primary}>
                {line.quantityKg.toFixed(3)} kg
              </BodyText>
            </View>

            <BodyText size={12} tone={colors.muted} style={styles.lineSub}>
              {line.purchaseDate}
              {" · "}
              Class {line.classification}
              {" · "}
              {line.silkwormCode}
            </BodyText>
          </Surface>
        ))
      )}

      {purchaseLines.length > 10 && (
        <BodyText size={11} tone={colors.muted} style={styles.listCaption}>
          Showing the 10 most recent matching supply lines.
        </BodyText>
      )}

      <Pressable onPress={goBack} style={styles.backButton}>
        <BodyText size={13} weight="semibold" tone={colors.secondary}>
          Back to farmer ranking
        </BodyText>
      </Pressable>
    </Page>
  );
}

const styles = StyleSheet.create({
  back: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 25,
  },
  title: {
    marginTop: 5,
  },
  subtitle: {
    marginTop: 7,
    marginBottom: 22,
    lineHeight: 19,
  },
  state: {
    marginTop: 25,
    alignItems: "center",
    padding: 26,
    gap: 13,
  },
  hero: {
    backgroundColor: colors.primary,
    borderRadius: radius.large,
    padding: 20,
  },
  heroTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  heroIcon: {
    height: 45,
    width: 45,
    borderRadius: 13,
    backgroundColor: "#405B46",
    alignItems: "center",
    justifyContent: "center",
  },
  farmerName: {
    marginTop: 18,
  },
  heroDivider: {
    height: 1,
    backgroundColor: "#607C67",
    marginVertical: 17,
  },
  total: {
    marginTop: 7,
  },
  filtersCard: {
    padding: 15,
    marginTop: 16,
  },
  filterInfo: {
    marginTop: 8,
    lineHeight: 20,
  },
  warning: {
    marginTop: 13,
  },
  sectionTitle: {
    marginTop: 27,
    marginBottom: 14,
  },
  graphCard: {
    padding: 17,
  },
  graphItem: {
    marginBottom: 20,
  },
  graphHeading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  track: {
    height: 20,
    backgroundColor: colors.primarySoft,
    borderRadius: 7,
    overflow: "hidden",
  },
  fill: {
    height: "100%",
    borderRadius: 7,
  },
  zeroNote: {
    lineHeight: 19,
  },
  infoCard: {
    paddingHorizontal: 16,
  },
  infoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  infoLabel: {
    flex: 1,
  },
  infoValue: {
    flex: 1.2,
    textAlign: "right",
  },
  idCaption: {
    marginTop: 13,
  },
  farmerIdText: {
    marginTop: 4,
    lineHeight: 18,
  },
  listCaption: {
    marginTop: -5,
    marginBottom: 12,
    lineHeight: 18,
  },
  listCard: {
    padding: 15,
    marginBottom: 9,
  },
  lineHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 10,
  },
  lineSub: {
    marginTop: 7,
    lineHeight: 18,
  },
  backButton: {
    paddingVertical: 22,
    alignItems: "center",
    marginBottom: 10,
  },
});

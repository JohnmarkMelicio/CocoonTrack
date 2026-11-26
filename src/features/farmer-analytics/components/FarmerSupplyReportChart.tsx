import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";

import { BodyText, Surface } from "@/components/ui/kit";

import {
    CLASS_COLORS,
    FARMER_CLASSES,
    type FarmerSupplySummary,
} from "@/features/farmer-analytics/farmerAnalyticsService";

import { colors, radius } from "@/theme/tokens";

type Props = {
  farmers: FarmerSupplySummary[];
  onOpenFarmer?: (farmerId: string) => void;
};

const MAX_BAR_HEIGHT = 160;

export default function FarmerSupplyReportChart({
  farmers,
  onOpenFarmer,
}: Props) {
  const [selectedId, setSelectedId] = useState("");

  const selected =
    farmers.find((item) => item.farmerId === selectedId) ?? farmers[0];

  const maxKg = Math.max(1, ...farmers.map((item) => item.totalKg));

  return (
    <Surface style={styles.card}>
      <View style={styles.heading}>
        <BodyText size={13} weight="bold" tone={colors.primary}>
          Farmer supply (kg)
        </BodyText>

        <Ionicons
          name="stats-chart-outline"
          size={20}
          color={colors.secondary}
        />
      </View>

      {/* Classification legend */}
      <View style={styles.legend}>
        {FARMER_CLASSES.map((grade) => (
          <View key={grade} style={styles.legendItem}>
            <View
              style={[
                styles.legendDot,
                {
                  backgroundColor: CLASS_COLORS[grade],
                },
              ]}
            />

            <BodyText size={10} tone={colors.muted}>
              Class {grade}
            </BodyText>
          </View>
        ))}
      </View>

      <BodyText size={11} tone={colors.muted} style={styles.maxLabel}>
        Highest plotted value:{" "}
        {Math.max(0, ...farmers.map((item) => item.totalKg)).toFixed(3)} kg
      </BodyText>

      {/* Vertical farmer bar chart */}
      {farmers.length === 0 ? (
        <View style={styles.empty}>
          <BodyText size={12} tone={colors.muted}>
            No farmer purchases match the selected filters.
          </BodyText>
        </View>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
        >
          {farmers.map((farmer) => {
            const isSelected = selected?.farmerId === farmer.farmerId;

            const barHeight =
              farmer.totalKg > 0
                ? Math.max(4, (farmer.totalKg / maxKg) * MAX_BAR_HEIGHT)
                : 0;

            return (
              <Pressable
                key={farmer.farmerId}
                accessibilityRole="button"
                accessibilityState={{
                  selected: isSelected,
                }}
                accessibilityLabel={`${farmer.farmerName}, ${farmer.totalKg.toFixed(3)} kilograms supplied`}
                onPress={() => setSelectedId(farmer.farmerId)}
                style={[styles.column, isSelected && styles.selectedColumn]}
              >
                <View style={styles.barArea}>
                  <View style={[styles.stackedBar, { height: barHeight }]}>
                    {FARMER_CLASSES.map((grade) => {
                      const quantity = farmer.classificationKg[grade];

                      return quantity > 0 ? (
                        <View
                          key={grade}
                          style={{
                            flex: quantity,
                            backgroundColor: CLASS_COLORS[grade],
                          }}
                        />
                      ) : null;
                    })}
                  </View>
                </View>

                <View style={styles.barBase} />

                <BodyText
                  size={10}
                  tone={colors.muted}
                  style={styles.farmerLabel}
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

      {/* Selected farmer classification graph */}
      {selected && (
        <View style={styles.selectedSummary}>
          <View style={styles.summaryHeader}>
            <BodyText size={13} weight="bold" tone={colors.primary}>
              {selected.farmerName}
            </BodyText>

            <BodyText size={12} weight="semibold" tone={colors.primary}>
              {selected.totalKg.toFixed(3)} kg
            </BodyText>
          </View>

          <BodyText
            size={11}
            tone={colors.secondary}
            style={styles.breakdownTitle}
          >
            Cocoon classification breakdown
          </BodyText>

          {FARMER_CLASSES.map((grade) => (
            <View key={grade} style={styles.classRow}>
              <BodyText size={11} tone={colors.text} style={styles.classLabel}>
                {grade}
              </BodyText>

              <View style={styles.classTrack}>
                {selected.classificationKg[grade] > 0 && (
                  <View
                    style={{
                      height: "100%",
                      width: `${
                        (selected.classificationKg[grade] / selected.totalKg) *
                        100
                      }%` as `${number}%`,
                      backgroundColor: CLASS_COLORS[grade],
                      borderRadius: 4,
                    }}
                  />
                )}
              </View>

              <BodyText
                size={10}
                tone={colors.text}
                style={styles.classQuantity}
              >
                {selected.classificationKg[grade].toFixed(3)} kg
              </BodyText>
            </View>
          ))}

          {onOpenFarmer && (
            <Pressable
              accessibilityRole="button"
              onPress={() => onOpenFarmer?.(selected.farmerId)}
              style={styles.fullDetails}
            >
              <BodyText size={12} weight="semibold" tone={colors.primary}>
                View farmer purchase details
              </BodyText>

              <Ionicons
                name="chevron-forward-outline"
                size={16}
                color={colors.primary}
              />
            </Pressable>
          )}
        </View>
      )}

      <BodyText size={11} tone={colors.muted} style={styles.footer}>
        Tap a farmer's bar to view their classification quantities.
      </BodyText>
    </Surface>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 15,
  },
  heading: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  legend: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 11,
    marginTop: 14,
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  legendDot: {
    width: 9,
    height: 9,
    borderRadius: 2,
  },
  maxLabel: {
    marginTop: 15,
    marginBottom: 6,
  },
  empty: {
    paddingVertical: 34,
    alignItems: "center",
  },
  scrollContent: {
    minHeight: 220,
    alignItems: "flex-end",
    paddingTop: 12,
    paddingRight: 10,
  },
  column: {
    width: 72,
    paddingHorizontal: 5,
    paddingTop: 8,
    borderRadius: 10,
    alignItems: "center",
  },
  selectedColumn: {
    backgroundColor: colors.primarySoft,
  },
  barArea: {
    height: MAX_BAR_HEIGHT,
    width: "100%",
    alignItems: "center",
    justifyContent: "flex-end",
  },
  stackedBar: {
    width: 33,
    borderTopLeftRadius: 5,
    borderTopRightRadius: 5,
    overflow: "hidden",
  },
  barBase: {
    width: "100%",
    height: 1,
    backgroundColor: colors.border,
  },
  farmerLabel: {
    marginTop: 9,
    marginBottom: 6,
    textAlign: "center",
  },
  selectedSummary: {
    marginTop: 14,
    borderRadius: radius.small,
    padding: 14,
    backgroundColor: colors.primarySoft,
  },
  summaryHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 10,
  },
  breakdownTitle: {
    marginTop: 8,
    marginBottom: 12,
  },
  classRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 9,
  },
  classLabel: {
    width: 24,
  },
  classTrack: {
    flex: 1,
    height: 12,
    backgroundColor: colors.surface,
    borderRadius: 4,
    overflow: "hidden",
  },
  classQuantity: {
    width: 70,
    textAlign: "right",
  },
  fullDetails: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 13,
    marginTop: 5,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  footer: {
    marginTop: 14,
    lineHeight: 17,
  },
});

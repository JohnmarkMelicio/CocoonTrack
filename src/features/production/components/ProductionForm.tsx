import { useMemo, useState } from "react";

import {
    ActivityIndicator,
    Alert,
    Pressable,
    ScrollView,
    StyleSheet,
    TextInput,
    View,
} from "react-native";

import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";

import { BodyText, Page, Surface } from "@/components/ui/kit";

import type { InventoryRecord } from "@/features/inventory/inventoryService";

import type { ProductionFormInput } from "@/features/production/productionService";

import { colors, fonts, radius } from "@/theme/tokens";

interface Props {
  inventory: InventoryRecord[];
  onSave: (values: ProductionFormInput) => Promise<void>;
}

// Get today's calendar date in the Philippines.
function getPhilippineDate(): string {
  const philippineTime = new Date(Date.now() + 8 * 60 * 60 * 1000);

  return philippineTime.toISOString().slice(0, 10);
}

export default function ProductionForm({ inventory, onSave }: Props) {
  const [selectedId, setSelectedId] = useState("");
  const [batchSearch, setBatchSearch] = useState("");

  const [productionDate, setProductionDate] = useState(getPhilippineDate);

  const [quantity, setQuantity] = useState("");
  const [notes, setNotes] = useState("");

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // Selected inventory batch.
  const selectedBatch = inventory.find((item) => item.id === selectedId);

  // Search available batches.
  const filteredBatches = useMemo(() => {
    const keyword = batchSearch.trim().toLowerCase();

    return inventory.filter((item) =>
      [item.batchId, item.product, item.storageLocation].some((value) =>
        value.toLowerCase().includes(keyword),
      ),
    );
  }, [inventory, batchSearch]);

  function validateForm(): ProductionFormInput | null {
    setError("");

    if (!selectedBatch) {
      setError("Please select an inventory batch.");
      return null;
    }

    const quantityText = quantity.trim();

    if (!/^\d+(\.\d{1,3})?$/.test(quantityText)) {
      setError("Enter a positive quantity with up to three decimal places.");
      return null;
    }

    const quantityValue = Number(quantityText);

    if (
      !Number.isFinite(quantityValue) ||
      quantityValue < 0.001 ||
      quantityValue > 100000000
    ) {
      setError("Enter a valid production quantity.");
      return null;
    }

    const dateText = productionDate.trim();

    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateText)) {
      setError("Enter the date using YYYY-MM-DD format.");
      return null;
    }

    if (notes.trim().length > 300) {
      setError("Notes cannot exceed 300 characters.");
      return null;
    }

    return {
      inventoryId: selectedBatch.id,
      batchId: selectedBatch.batchId,
      product: selectedBatch.product,
      quantityProducedKg: quantityValue,
      productionDate: dateText,
      notes: notes.trim(),
    };
  }

  // Save the record to Firestore.
  async function saveRecord(values: ProductionFormInput) {
    if (saving) return;

    setSaving(true);
    setError("");

    try {
      await onSave(values);

      Alert.alert(
        "Production recorded",
        "The production record was saved successfully.",
        [
          {
            text: "View records",
            onPress: () => {
              router.replace("/(tabs)/production");
            },
          },
        ],
      );
    } catch (caughtError: unknown) {
      console.error("Production save error:", caughtError);

      const message =
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to save the production record.";

      setError(
        message.includes("permission")
          ? "Permission denied. Only authorized administrators can add production records."
          : message,
      );
    } finally {
      setSaving(false);
    }
  }

  // Ask for confirmation before saving.
  function confirmSave() {
    if (saving) return;

    const values = validateForm();

    if (!values) return;

    Alert.alert(
      "Confirm production record",
      `Product: ${values.product}\n` +
        `Batch: ${values.batchId}\n` +
        `Date: ${values.productionDate}\n` +
        `Quantity: ${values.quantityProducedKg} kg\n\n` +
        "Save this production record?",
      [
        {
          text: "Cancel",
          style: "cancel",
        },
        {
          text: "Confirm",
          onPress: () => {
            void saveRecord(values);
          },
        },
      ],
    );
  }

  return (
    <Page>
      {/* Back navigation */}
      <Pressable
        style={styles.backButton}
        onPress={() => router.back()}
        disabled={saving}
        accessibilityRole="button"
      >
        <Ionicons name="arrow-back" size={21} color={colors.primary} />

        <BodyText size={13} weight="semibold" tone={colors.primary}>
          Production
        </BodyText>
      </Pressable>

      {/* Page heading */}
      <BodyText size={13} weight="semibold" tone={colors.secondary}>
        CocoonTrack
      </BodyText>

      <BodyText
        size={27}
        weight="bold"
        tone={colors.primary}
        style={styles.pageTitle}
      >
        Add production
      </BodyText>

      <BodyText size={13} tone={colors.muted} style={styles.subtitle}>
        Record cocoon or raw silk production.
      </BodyText>

      {/* Production form */}
      <Surface style={styles.formCard}>
        <BodyText
          size={16}
          weight="bold"
          tone={colors.primary}
          style={styles.formTitle}
        >
          Production information
        </BodyText>

        {/* Batch selection */}
        <BodyText
          size={12}
          weight="semibold"
          tone={colors.text}
          style={styles.label}
        >
          Select inventory batch *
        </BodyText>

        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={19} color={colors.muted} />

          <TextInput
            style={styles.searchInput}
            placeholder="Search batch or product"
            placeholderTextColor="#9BA79D"
            value={batchSearch}
            onChangeText={setBatchSearch}
            editable={!saving}
            autoCorrect={false}
          />
        </View>

        <ScrollView
          horizontal
          keyboardShouldPersistTaps="handled"
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.batchRow}
          style={styles.batchScroll}
        >
          {filteredBatches.map((item) => {
            const selected = selectedId === item.id;

            return (
              <Pressable
                key={item.id}
                disabled={saving}
                onPress={() => {
                  setSelectedId(item.id);
                  setError("");
                }}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                style={[styles.batchButton, selected && styles.selectedBatch]}
              >
                <BodyText
                  size={13}
                  weight="bold"
                  tone={selected ? colors.surface : colors.primary}
                >
                  {item.batchId}
                </BodyText>

                <BodyText
                  size={11}
                  tone={selected ? "#DCE9DC" : colors.muted}
                  style={styles.batchCaption}
                >
                  {item.product}
                </BodyText>
              </Pressable>
            );
          })}

          {filteredBatches.length === 0 && (
            <BodyText size={12} tone={colors.muted}>
              No matching inventory batches
            </BodyText>
          )}
        </ScrollView>

        {/* Selected product information */}
        {selectedBatch && (
          <View style={styles.selectedInfo}>
            <View style={styles.selectedHeader}>
              <Ionicons
                name={
                  selectedBatch.product === "Cocoon"
                    ? "leaf-outline"
                    : "layers-outline"
                }
                size={22}
                color={colors.secondary}
              />

              <BodyText size={13} weight="semibold" tone={colors.primary}>
                {selectedBatch.product}
              </BodyText>
            </View>

            <BodyText
              size={12}
              tone={colors.muted}
              style={styles.selectedCaption}
            >
              {selectedBatch.batchId} · {selectedBatch.storageLocation}
              {selectedBatch.isDemo ? " · Sample" : ""}
            </BodyText>
          </View>
        )}

        {/* Production date */}
        <BodyText
          size={12}
          weight="semibold"
          tone={colors.text}
          style={styles.label}
        >
          Production date *
        </BodyText>

        <View style={styles.dateRow}>
          <Ionicons
            name="calendar-outline"
            size={19}
            color={colors.secondary}
          />

          <TextInput
            value={productionDate}
            onChangeText={setProductionDate}
            placeholder="YYYY-MM-DD"
            placeholderTextColor="#9BA79D"
            maxLength={10}
            autoCapitalize="none"
            editable={!saving}
            style={styles.dateInput}
          />
        </View>

        <BodyText size={11} tone={colors.muted} style={styles.helper}>
          Use YYYY-MM-DD. Future dates are not allowed.
        </BodyText>

        {/* Quantity */}
        <BodyText
          size={12}
          weight="semibold"
          tone={colors.text}
          style={styles.label}
        >
          Quantity produced (kg) *
        </BodyText>

        <TextInput
          value={quantity}
          onChangeText={setQuantity}
          placeholder="Example: 5.000"
          placeholderTextColor="#9BA79D"
          keyboardType="decimal-pad"
          editable={!saving}
          style={styles.input}
        />

        <BodyText size={11} tone={colors.muted} style={styles.helper}>
          Enter the produced amount in kilograms.
        </BodyText>

        {/* Notes */}
        <BodyText
          size={12}
          weight="semibold"
          tone={colors.text}
          style={styles.label}
        >
          Production notes
        </BodyText>

        <TextInput
          value={notes}
          onChangeText={setNotes}
          placeholder="Enter additional production details"
          placeholderTextColor="#9BA79D"
          maxLength={300}
          multiline
          textAlignVertical="top"
          editable={!saving}
          style={[styles.input, styles.notesInput]}
        />

        <BodyText size={11} tone={colors.muted} style={styles.helper}>
          Optional · Maximum 300 characters
        </BodyText>
      </Surface>

      {/* Validation or Firebase errors */}
      {error !== "" && (
        <View style={styles.errorBox}>
          <Ionicons
            name="alert-circle-outline"
            size={19}
            color={colors.danger}
          />

          <BodyText size={12} tone={colors.danger} style={styles.errorText}>
            {error}
          </BodyText>
        </View>
      )}

      {/* Save */}
      <Pressable
        style={[styles.saveButton, saving && styles.disabledButton]}
        onPress={confirmSave}
        disabled={saving || inventory.length === 0}
        accessibilityRole="button"
      >
        {saving ? (
          <ActivityIndicator color={colors.surface} />
        ) : (
          <>
            <Ionicons
              name="checkmark-circle-outline"
              size={20}
              color={colors.surface}
            />

            <BodyText size={14} weight="bold" tone={colors.surface}>
              Save production
            </BodyText>
          </>
        )}
      </Pressable>

      {/* Cancel */}
      <Pressable
        style={styles.cancelButton}
        disabled={saving}
        onPress={() => router.back()}
      >
        <BodyText size={13} weight="semibold" tone={colors.secondary}>
          Cancel
        </BodyText>
      </Pressable>
    </Page>
  );
}

const styles = StyleSheet.create({
  backButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    alignSelf: "flex-start",
    marginBottom: 26,
  },
  pageTitle: {
    letterSpacing: -0.6,
    marginTop: 5,
  },
  subtitle: {
    marginTop: 7,
    marginBottom: 24,
  },
  formCard: {
    padding: 18,
  },
  formTitle: {
    marginBottom: 22,
  },
  label: {
    marginBottom: 9,
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    height: 50,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.small,
    paddingHorizontal: 13,
  },
  searchInput: {
    flex: 1,
    height: "100%",
    fontSize: 13,
    fontFamily: fonts.regular,
    color: colors.text,
  },
  batchScroll: {
    marginTop: 12,
    marginBottom: 22,
  },
  batchRow: {
    gap: 9,
    paddingRight: 8,
  },
  batchButton: {
    minWidth: 116,
    paddingHorizontal: 15,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.small,
    backgroundColor: colors.surface,
  },
  selectedBatch: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  batchCaption: {
    marginTop: 4,
  },
  selectedInfo: {
    padding: 14,
    borderRadius: radius.small,
    backgroundColor: colors.primarySoft,
    marginBottom: 21,
  },
  selectedHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  selectedCaption: {
    marginTop: 8,
  },
  dateRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    height: 50,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.small,
    paddingHorizontal: 13,
    backgroundColor: colors.surface,
  },
  dateInput: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.text,
  },
  input: {
    minHeight: 50,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.small,
    backgroundColor: colors.surface,
    paddingHorizontal: 13,
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.text,
  },
  notesInput: {
    height: 100,
    paddingTop: 13,
    paddingBottom: 13,
  },
  helper: {
    marginTop: 7,
    marginBottom: 20,
    lineHeight: 18,
  },
  errorBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 9,
    padding: 14,
    marginTop: 16,
    backgroundColor: "#FBEAEA",
    borderRadius: radius.small,
  },
  errorText: {
    flex: 1,
    lineHeight: 19,
  },
  saveButton: {
    height: 54,
    marginTop: 22,
    borderRadius: radius.small,
    backgroundColor: colors.primary,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 9,
  },
  disabledButton: {
    opacity: 0.6,
  },
  cancelButton: {
    alignItems: "center",
    paddingVertical: 18,
    marginBottom: 12,
  },
});

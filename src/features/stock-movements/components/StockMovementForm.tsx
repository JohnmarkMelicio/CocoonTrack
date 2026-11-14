import { useMemo, useRef, useState } from "react";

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

import { BodyText, SectionHeading, Surface } from "@/components/ui/kit";

import { type InventoryRecord } from "@/features/inventory/inventoryService";

import {
  recordNewBatchStockIn,
  recordStockMovement,
  type MovementDirection,
  type StockProduct,
} from "@/features/stock-movements/stockMovementService";

import { colors, fonts, radius } from "@/theme/tokens";

interface Props {
  inventory: InventoryRecord[];
}

export default function StockMovementForm({ inventory }: Props) {
  const [selectedId, setSelectedId] = useState("");
  const [batchSearch, setBatchSearch] = useState("");
  const [direction, setDirection] = useState<MovementDirection>("IN");

  const [batchMode, setBatchMode] = useState<"existing" | "new">("existing");

  const [newBatchId, setNewBatchId] = useState("");
  const [newProduct, setNewProduct] = useState<StockProduct>("Cocoon");
  const [newLocation, setNewLocation] = useState("");

  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("");

  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [error, setError] = useState("");

  // Stock-Out always uses an existing batch.
  const isNewBatch = direction === "IN" && batchMode === "new";

  // Find the selected inventory batch.
  const selectedBatch = inventory.find((item) => item.id === selectedId);

  // Filter available batch choices.
  const filteredBatches = useMemo(() => {
    const keyword = batchSearch.trim().toLowerCase();

    return inventory.filter((item) =>
      [item.batchId, item.product, item.storageLocation].some((value) =>
        value.toLowerCase().includes(keyword),
      ),
    );
  }, [inventory, batchSearch]);

  // Preview the resulting stock quantity.
  const quantityNumber = Number(quantity);

  const validPreview =
    quantity.trim() !== "" &&
    /^\d+(\.\d{1,3})?$/.test(quantity.trim()) &&
    Number.isFinite(quantityNumber) &&
    quantityNumber > 0;

  const projectedStock =
    validPreview && (isNewBatch || selectedBatch)
      ? Math.round(
          ((isNewBatch ? 0 : selectedBatch!.quantityKg) +
            (direction === "IN" ? quantityNumber : -quantityNumber)) *
            1000,
        ) / 1000
      : null;

  function validateForm(): number | null {
    setError("");

    if (isNewBatch) {
      const cleanedBatchId = newBatchId.trim().toUpperCase();

      if (!/^[A-Z0-9-]{3,40}$/.test(cleanedBatchId)) {
        setError(
          "Enter a new batch ID with 3–40 letters, numbers, or hyphens.",
        );
        return null;
      }

      if (inventory.some((item) => item.batchId === cleanedBatchId)) {
        setError("That batch already exists. Choose Existing batch instead.");
        return null;
      }

      if (!newLocation.trim() || newLocation.trim().length > 100) {
        setError("Enter a storage location (up to 100 characters).");
        return null;
      }
    } else if (!selectedBatch) {
      setError("Please select an inventory batch.");
      return null;
    }

    if (!validPreview || quantityNumber < 0.001 || quantityNumber > 100000000) {
      setError("Enter a valid quantity with up to three decimal places.");
      return null;
    }

    if (
      direction === "OUT" &&
      selectedBatch &&
      quantityNumber > selectedBatch.quantityKg
    ) {
      setError("Stock-Out cannot exceed the available quantity.");
      return null;
    }

    if (reason.trim().length < 3 || reason.trim().length > 160) {
      setError("Enter a reason containing 3 to 160 characters.");
      return null;
    }

    return quantityNumber;
  }

  async function saveMovement(validatedQuantity: number) {
    if (savingRef.current) return;
    if (!isNewBatch && !selectedBatch) return;

    savingRef.current = true;
    setSaving(true);
    setError("");

    try {
      if (isNewBatch) {
        // Create the new batch and its Stock-In atomically.
        await recordNewBatchStockIn({
          batchId: newBatchId,
          product: newProduct,
          storageLocation: newLocation,
          quantityKg: validatedQuantity,
          reason: reason.trim(),
        });

        setBatchMode("existing");
        setSelectedId("");
        setNewBatchId("");
        setNewLocation("");
      } else {
        // Preserve the original Stock-In and Stock-Out behavior.
        await recordStockMovement({
          inventoryId: selectedBatch!.id,
          direction,
          quantityKg: validatedQuantity,
          reason: reason.trim(),
        });
      }

      setQuantity("");
      setReason("");

      Alert.alert(
        "Movement recorded",
        "The inventory balance and transaction history were updated successfully.",
      );
    } catch (caughtError: unknown) {
      console.error("Stock movement save error:", caughtError);

      const message =
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to save stock movement.";

      setError(
        message.includes("permission")
          ? "Permission denied. Check that your administrator account and Firestore rules allow this stock movement."
          : message,
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  function confirmMovement() {
    if (savingRef.current || saving) return;

    const validatedQuantity = validateForm();

    if (validatedQuantity === null || (!isNewBatch && !selectedBatch)) {
      return;
    }

    const batch = isNewBatch
      ? newBatchId.trim().toUpperCase()
      : selectedBatch!.batchId;

    Alert.alert(
      "Confirm stock movement",
      `${direction === "IN" ? "Stock-In" : "Stock-Out"}\n` +
        `Batch: ${batch}${isNewBatch ? " (new)" : ""}\n` +
        `Quantity: ${validatedQuantity} kg\n` +
        `Reason: ${reason.trim()}\n\n` +
        (isNewBatch
          ? "This will create a new inventory batch and Stock-In record, not a Production record. Save?"
          : "Save this transaction?"),
      [
        {
          text: "Cancel",
          style: "cancel",
        },
        {
          text: "Confirm",
          onPress: () => {
            void saveMovement(validatedQuantity);
          },
        },
      ],
    );
  }

  return (
    <View>
      <SectionHeading
        title="Record stock movement"
        caption="Receive purchased goods or record stock released from storage"
      />

      <Surface style={styles.form}>
        {/* Movement type */}
        <BodyText
          size={12}
          weight="semibold"
          tone={colors.text}
          style={styles.label}
        >
          Movement type *
        </BodyText>

        <View style={styles.directionRow}>
          <Pressable
            onPress={() => {
              setDirection("IN");
              setError("");
            }}
            disabled={saving}
            accessibilityRole="button"
            accessibilityState={{
              selected: direction === "IN",
            }}
            style={[
              styles.directionButton,
              direction === "IN" && styles.activeButton,
            ]}
          >
            <Ionicons
              name="arrow-down-circle-outline"
              size={19}
              color={direction === "IN" ? colors.surface : colors.secondary}
            />

            <BodyText
              size={13}
              weight="semibold"
              tone={direction === "IN" ? colors.surface : colors.secondary}
            >
              Stock-In
            </BodyText>
          </Pressable>

          <Pressable
            onPress={() => {
              setDirection("OUT");
              setError("");
            }}
            disabled={saving}
            accessibilityRole="button"
            accessibilityState={{
              selected: direction === "OUT",
            }}
            style={[
              styles.directionButton,
              direction === "OUT" && styles.activeButton,
            ]}
          >
            <Ionicons
              name="arrow-up-circle-outline"
              size={19}
              color={direction === "OUT" ? colors.surface : colors.secondary}
            />

            <BodyText
              size={13}
              weight="semibold"
              tone={direction === "OUT" ? colors.surface : colors.secondary}
            >
              Stock-Out
            </BodyText>
          </Pressable>
        </View>

        <BodyText size={12} tone={colors.muted} style={styles.movementHint}>
          {direction === "IN"
            ? "Use Stock-In for Cocoons purchased from farmers or other incoming stock not already saved through Production. Add Production already creates its own Stock-In."
            : "Use Stock-Out when Cocoons or Raw Silk are processed, transferred, distributed, or released."}
        </BodyText>

        {/* Existing or new batch: available only for Stock-In */}
        {direction === "IN" && (
          <>
            <BodyText
              size={12}
              weight="semibold"
              tone={colors.text}
              style={styles.label}
            >
              Receive into *
            </BodyText>

            <View style={styles.batchModeRow}>
              {(["existing", "new"] as const).map((option) => (
                <Pressable
                  key={option}
                  onPress={() => {
                    setBatchMode(option);
                    setError("");
                  }}
                  disabled={saving}
                  style={[
                    styles.batchModeButton,
                    batchMode === option && styles.activeButton,
                  ]}
                >
                  <BodyText
                    size={12}
                    weight="semibold"
                    tone={
                      batchMode === option ? colors.surface : colors.secondary
                    }
                  >
                    {option === "existing" ? "Existing batch" : "New batch"}
                  </BodyText>
                </Pressable>
              ))}
            </View>
          </>
        )}

        {!isNewBatch ? (
          <>
            {/* Inventory batch */}
            <BodyText
              size={12}
              weight="semibold"
              tone={colors.text}
              style={styles.label}
            >
              Select inventory batch *
            </BodyText>

            <TextInput
              style={styles.input}
              value={batchSearch}
              onChangeText={setBatchSearch}
              placeholder="Search batch or product"
              placeholderTextColor="#9BA79D"
              autoCorrect={false}
              editable={!saving}
            />

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              style={styles.batchScroll}
              contentContainerStyle={styles.batchRow}
            >
              {filteredBatches.map((item) => {
                const selected = item.id === selectedId;

                return (
                  <Pressable
                    key={item.id}
                    onPress={() => {
                      setSelectedId(item.id);
                      setError("");
                    }}
                    disabled={saving}
                    style={[
                      styles.batchButton,
                      selected && styles.selectedBatch,
                    ]}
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
                      tone={selected ? "#DBE9DD" : colors.muted}
                      style={styles.batchCaption}
                    >
                      {item.product}
                    </BodyText>
                  </Pressable>
                );
              })}

              {filteredBatches.length === 0 && (
                <BodyText size={12} tone={colors.muted}>
                  No matching batches
                </BodyText>
              )}
            </ScrollView>

            {/* Selected batch */}
            {selectedBatch && (
              <View style={styles.selectedInfo}>
                <BodyText size={12} tone={colors.secondary}>
                  Current available stock
                </BodyText>

                <BodyText
                  size={21}
                  weight="bold"
                  tone={colors.primary}
                  style={styles.currentStock}
                >
                  {selectedBatch.quantityKg.toFixed(3)} kg
                </BodyText>

                <BodyText size={11} tone={colors.muted}>
                  {selectedBatch.product} · {selectedBatch.storageLocation}
                  {selectedBatch.isDemo ? " · Sample" : ""}
                </BodyText>
              </View>
            )}
          </>
        ) : (
          <>
            {/* First receipt into a new inventory batch */}
            <BodyText size={12} tone={colors.muted} style={styles.newBatchHint}>
              Register the farmer purchase as a new batch. This creates both the
              inventory balance and the Stock-In history, without adding
              production.
            </BodyText>

            <BodyText
              size={12}
              weight="semibold"
              tone={colors.text}
              style={styles.label}
            >
              New batch ID *
            </BodyText>

            <TextInput
              style={styles.input}
              value={newBatchId}
              onChangeText={setNewBatchId}
              placeholder="Example: COC-001"
              placeholderTextColor="#9BA79D"
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={40}
              editable={!saving}
            />

            <BodyText size={11} tone={colors.muted} style={styles.newBatchHint}>
              Use a unique batch ID that has not been registered before.
            </BodyText>

            <BodyText
              size={12}
              weight="semibold"
              tone={colors.text}
              style={styles.label}
            >
              Product *
            </BodyText>

            <View style={styles.batchModeRow}>
              {(["Cocoon", "Raw Silk"] as const).map((option) => (
                <Pressable
                  key={option}
                  onPress={() => setNewProduct(option)}
                  disabled={saving}
                  style={[
                    styles.batchModeButton,
                    newProduct === option && styles.activeButton,
                  ]}
                >
                  <BodyText
                    size={12}
                    weight="semibold"
                    tone={
                      newProduct === option ? colors.surface : colors.secondary
                    }
                  >
                    {option}
                  </BodyText>
                </Pressable>
              ))}
            </View>

            <BodyText
              size={12}
              weight="semibold"
              tone={colors.text}
              style={styles.label}
            >
              Storage location *
            </BodyText>

            <TextInput
              style={styles.input}
              value={newLocation}
              onChangeText={setNewLocation}
              placeholder="Example: Storage A"
              placeholderTextColor="#9BA79D"
              maxLength={100}
              editable={!saving}
            />

            <View style={styles.newBatchSpacer} />
          </>
        )}

        {/* Quantity */}
        <BodyText
          size={12}
          weight="semibold"
          tone={colors.text}
          style={styles.label}
        >
          Quantity (kg) *
        </BodyText>

        <TextInput
          style={styles.input}
          value={quantity}
          onChangeText={setQuantity}
          placeholder="Example: 5.000"
          placeholderTextColor="#9BA79D"
          keyboardType="decimal-pad"
          editable={!saving}
        />

        {/* Projected quantity */}
        {projectedStock !== null &&
          (isNewBatch || selectedBatch !== undefined) && (
            <View style={styles.preview}>
              <BodyText size={12} tone={colors.secondary}>
                Expected stock after transaction
              </BodyText>

              <BodyText
                size={19}
                weight="bold"
                tone={projectedStock >= 0 ? colors.primary : colors.danger}
                style={styles.previewValue}
              >
                {projectedStock.toFixed(3)} kg
              </BodyText>
            </View>
          )}

        {/* Reason */}
        <BodyText
          size={12}
          weight="semibold"
          tone={colors.text}
          style={styles.label}
        >
          Reason *
        </BodyText>

        <TextInput
          style={[styles.input, styles.reasonInput]}
          value={reason}
          onChangeText={setReason}
          placeholder={
            direction === "IN"
              ? "Example: Purchased from farmer - Juan Dela Cruz"
              : "Example: Used for raw silk processing"
          }
          placeholderTextColor="#9BA79D"
          multiline
          maxLength={160}
          textAlignVertical="top"
          editable={!saving}
        />

        {direction === "IN" && (
          <BodyText size={11} tone={colors.muted} style={styles.reasonHint}>
            Include the supplier or farmer name in the reason if applicable. Do
            not Stock-In quantities already saved through Add Production.
          </BodyText>
        )}

        {/* Validation error */}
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

        {/* Save button */}
        <Pressable
          onPress={confirmMovement}
          disabled={saving || (!isNewBatch && inventory.length === 0)}
          accessibilityRole="button"
          style={[styles.saveButton, saving && styles.disabledButton]}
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
                {direction === "IN" ? "Record Stock-In" : "Record Stock-Out"}
              </BodyText>
            </>
          )}
        </Pressable>
      </Surface>
    </View>
  );
}

const styles = StyleSheet.create({
  form: {
    padding: 18,
  },
  movementHint: {
    marginTop: -8,
    marginBottom: 20,
    lineHeight: 18,
  },
  batchModeRow: {
    flexDirection: "row",
    gap: 9,
    marginBottom: 21,
  },
  batchModeButton: {
    flex: 1,
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
    borderRadius: radius.small,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
  },
  newBatchHint: {
    marginBottom: 16,
    lineHeight: 18,
  },
  newBatchSpacer: {
    height: 20,
  },
  reasonHint: {
    marginTop: 9,
    lineHeight: 17,
  },
  label: {
    marginBottom: 9,
  },
  directionRow: {
    flexDirection: "row",
    gap: 9,
    marginBottom: 22,
  },
  directionButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    minHeight: 50,
    borderRadius: radius.small,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  activeButton: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  input: {
    minHeight: 50,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.small,
    backgroundColor: colors.surface,
    paddingHorizontal: 13,
    color: colors.text,
    fontFamily: fonts.regular,
    fontSize: 13,
  },
  batchScroll: {
    marginTop: 12,
    marginBottom: 22,
  },
  batchRow: {
    flexDirection: "row",
    gap: 9,
    paddingRight: 8,
  },
  batchButton: {
    paddingHorizontal: 15,
    paddingVertical: 12,
    minWidth: 116,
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
    backgroundColor: colors.primarySoft,
    borderRadius: radius.small,
    padding: 15,
    marginBottom: 21,
  },
  currentStock: {
    marginVertical: 5,
  },
  preview: {
    backgroundColor: colors.primarySoft,
    borderRadius: radius.small,
    padding: 14,
    marginTop: 10,
    marginBottom: 19,
  },
  previewValue: {
    marginTop: 5,
  },
  reasonInput: {
    height: 90,
    paddingTop: 13,
    paddingBottom: 13,
  },
  errorBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    padding: 12,
    marginTop: 15,
    backgroundColor: "#FBEAEA",
    borderRadius: radius.small,
  },
  errorText: {
    flex: 1,
    lineHeight: 18,
  },
  saveButton: {
    height: 53,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 22,
    backgroundColor: colors.primary,
    borderRadius: radius.small,
  },
  disabledButton: {
    opacity: 0.6,
  },
});

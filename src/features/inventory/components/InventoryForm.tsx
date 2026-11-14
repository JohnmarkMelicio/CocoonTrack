import { useState } from "react";

import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from "react-native";

import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";

import { BodyText, Page, Surface } from "@/components/ui/kit";

import {
  type InventoryFormInput,
  type InventoryProduct,
  type InventoryRecord,
} from "@/features/inventory/inventoryService";

import { colors, fonts, radius } from "@/theme/tokens";

interface Props {
  mode: "add" | "edit";
  initialRecord?: InventoryRecord;
  onSave: (values: InventoryFormInput) => Promise<void>;
}

export default function InventoryForm({ mode, initialRecord, onSave }: Props) {
  const isEdit = mode === "edit";

  const [batchId, setBatchId] = useState(initialRecord?.batchId ?? "");

  const [product, setProduct] = useState<InventoryProduct>(
    initialRecord?.product ?? "Cocoon",
  );

  const [quantity, setQuantity] = useState(
    initialRecord ? String(initialRecord.quantityKg) : "",
  );

  const [location, setLocation] = useState(
    initialRecord?.storageLocation ?? "",
  );

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function handleSave() {
    if (saving) return;

    setError("");

    const cleanedBatch = batchId.trim().toUpperCase();
    const cleanedLocation = location.trim();
    const parsedQuantity = Number(quantity.trim());

    if (!/^[A-Z0-9-]{3,40}$/.test(cleanedBatch)) {
      setError("Enter a batch ID with 3–40 letters, numbers, or hyphens.");
      return;
    }

    if (!cleanedLocation) {
      setError("Storage location is required.");
      return;
    }

    if (!isEdit) {
      if (
        !quantity.trim() ||
        !Number.isFinite(parsedQuantity) ||
        parsedQuantity <= 0
      ) {
        setError("Enter a valid initial quantity.");
        return;
      }
    }

    setSaving(true);

    try {
      await onSave({
        batchId: cleanedBatch,
        product,
        quantityKg: parsedQuantity,
        storageLocation: cleanedLocation,
      });
    } catch (caughtError: unknown) {
      const message =
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to save inventory.";

      if (message.includes("permission")) {
        setError(
          "Permission denied. Only authorized administrators can manage inventory.",
        );
      } else {
        setError(message);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <Page>
      <Pressable
        onPress={() => router.back()}
        style={styles.back}
        accessibilityRole="button"
      >
        <Ionicons name="arrow-back" size={20} color={colors.primary} />
        <BodyText size={13} weight="semibold" tone={colors.primary}>
          Inventory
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
        {isEdit ? "Edit inventory" : "Register Opening Stock"}
      </BodyText>

      <BodyText size={13} tone={colors.muted} style={styles.subtitle}>
        {isEdit
          ? "Update the selected batch information."
          : "Register existing cocoon or raw silk stock before using CocoonTrack. Newly produced goods should be recorded through Production."}
      </BodyText>

      <Surface style={styles.form}>
        <BodyText
          size={16}
          weight="bold"
          tone={colors.primary}
          style={styles.formTitle}
        >
          Batch information
        </BodyText>

        <BodyText
          size={12}
          weight="semibold"
          tone={colors.text}
          style={styles.label}
        >
          Batch ID *
        </BodyText>

        <TextInput
          value={batchId}
          onChangeText={setBatchId}
          placeholder="Example: COC-002"
          placeholderTextColor="#9BA79D"
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={40}
          editable={!saving}
          style={styles.input}
        />

        <BodyText size={11} tone={colors.muted} style={styles.helper}>
          Use a unique batch identifier.
        </BodyText>

        <BodyText
          size={12}
          weight="semibold"
          tone={colors.text}
          style={styles.label}
        >
          Product *
        </BodyText>

        {isEdit ? (
          <View style={styles.readOnlyBox}>
            <BodyText size={13} weight="semibold" tone={colors.primary}>
              {product}
            </BodyText>
            <Ionicons
              name="lock-closed-outline"
              size={17}
              color={colors.muted}
            />
          </View>
        ) : (
          <View style={styles.productRow}>
            {(["Cocoon", "Raw Silk"] as const).map((option) => {
              const selected = product === option;

              return (
                <Pressable
                  key={option}
                  disabled={saving}
                  onPress={() => setProduct(option)}
                  style={[
                    styles.productButton,
                    selected && styles.selectedProduct,
                  ]}
                >
                  <Ionicons
                    name={
                      option === "Cocoon" ? "leaf-outline" : "layers-outline"
                    }
                    size={18}
                    color={selected ? colors.surface : colors.secondary}
                  />

                  <BodyText
                    size={13}
                    weight="semibold"
                    tone={selected ? colors.surface : colors.secondary}
                  >
                    {option}
                  </BodyText>
                </Pressable>
              );
            })}
          </View>
        )}

        <BodyText
          size={12}
          weight="semibold"
          tone={colors.text}
          style={styles.label}
        >
          {isEdit ? "Available quantity" : "Opening stock quantity (kg) *"}
        </BodyText>

        {isEdit ? (
          <View style={styles.readOnlyBox}>
            <BodyText size={14} weight="semibold" tone={colors.primary}>
              {initialRecord?.quantityKg.toFixed(1)} kg
            </BodyText>

            <Ionicons
              name="lock-closed-outline"
              size={17}
              color={colors.muted}
            />
          </View>
        ) : (
          <TextInput
            value={quantity}
            onChangeText={setQuantity}
            placeholder="Enter existing stock quantity in kg"
            placeholderTextColor="#9BA79D"
            keyboardType="decimal-pad"
            editable={!saving}
            style={styles.input}
          />
        )}

        <BodyText size={11} tone={colors.muted} style={styles.helper}>
          {isEdit
            ? "Stock changes will be recorded through Stock Movements."
            : "Enter only stock already available before recording it in CocoonTrack. Do not include quantities already saved through Production."}
        </BodyText>

        <BodyText
          size={12}
          weight="semibold"
          tone={colors.text}
          style={styles.label}
        >
          Storage location *
        </BodyText>

        <TextInput
          value={location}
          onChangeText={setLocation}
          placeholder="Example: Storage A"
          placeholderTextColor="#9BA79D"
          maxLength={100}
          editable={!saving}
          style={styles.input}
        />
      </Surface>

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

      <Pressable
        onPress={handleSave}
        disabled={saving}
        accessibilityRole="button"
        style={[styles.saveButton, saving && styles.disabledButton]}
      >
        {saving ? (
          <ActivityIndicator color={colors.surface} />
        ) : (
          <>
            <Ionicons
              name={isEdit ? "checkmark-circle-outline" : "add-circle-outline"}
              size={20}
              color={colors.surface}
            />

            <BodyText size={14} weight="bold" tone={colors.surface}>
              {isEdit ? "Save changes" : "Save Opening Stock"}
            </BodyText>
          </>
        )}
      </Pressable>

      <Pressable
        onPress={() => router.back()}
        disabled={saving}
        style={styles.cancelButton}
      >
        <BodyText size={13} weight="semibold" tone={colors.secondary}>
          Cancel
        </BodyText>
      </Pressable>
    </Page>
  );
}

const styles = StyleSheet.create({
  back: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    marginBottom: 26,
  },
  title: {
    marginTop: 5,
    letterSpacing: -0.6,
  },
  subtitle: {
    marginTop: 7,
    marginBottom: 24,
  },
  form: {
    padding: 18,
  },
  formTitle: {
    marginBottom: 20,
  },
  label: {
    marginBottom: 9,
  },
  input: {
    height: 50,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.small,
    backgroundColor: colors.surface,
    paddingHorizontal: 14,
    color: colors.text,
    fontFamily: fonts.regular,
    fontSize: 13,
  },
  helper: {
    marginTop: 7,
    marginBottom: 20,
    lineHeight: 17,
  },
  productRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 20,
  },
  productButton: {
    flex: 1,
    minHeight: 51,
    flexDirection: "row",
    gap: 8,
    justifyContent: "center",
    alignItems: "center",
    borderRadius: radius.small,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  selectedProduct: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  readOnlyBox: {
    minHeight: 50,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.primarySoft,
    borderRadius: radius.small,
    paddingHorizontal: 14,
  },
  errorBox: {
    flexDirection: "row",
    gap: 9,
    backgroundColor: "#FBEAEA",
    padding: 14,
    borderRadius: radius.small,
    marginTop: 16,
  },
  errorText: {
    flex: 1,
    lineHeight: 18,
  },
  saveButton: {
    height: 54,
    marginTop: 22,
    borderRadius: radius.small,
    backgroundColor: colors.primary,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 9,
  },
  disabledButton: {
    opacity: 0.6,
  },
  cancelButton: {
    alignItems: "center",
    paddingVertical: 17,
    marginBottom: 12,
  },
});

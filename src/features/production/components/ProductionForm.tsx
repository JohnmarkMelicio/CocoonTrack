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

import { router } from "expo-router";

import Ionicons from "@expo/vector-icons/Ionicons";

import { BodyText, Page, Surface } from "@/components/ui/kit";

import type {
  InventoryProduct,
  InventoryRecord,
} from "@/features/inventory/inventoryService";

import type {
  NewProductionInput,
  ProductionBatchMode,
} from "@/features/production/productionWorkflowService";

import { colors, radius } from "@/theme/tokens";

// ==========================================
// TYPES
// ==========================================

interface ProductionSaveResult {
  id: string;
  receiptConfirmed: boolean;
  receiptError?: string;
}

interface Props {
  inventory: InventoryRecord[];
  onSave: (input: NewProductionInput) => Promise<ProductionSaveResult>;
}

// ==========================================
// HELPER
// ==========================================

function todayPH(): string {
  return new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

// ==========================================
// PRODUCTION FORM
// ==========================================

export default function ProductionForm({ inventory, onSave }: Props) {
  const [mode, setMode] = useState<ProductionBatchMode>("existing");

  const [selectedId, setSelectedId] = useState("");

  const [search, setSearch] = useState("");

  const [product, setProduct] = useState<InventoryProduct>("Cocoon");

  const [newBatchId, setNewBatchId] = useState("");

  const [location, setLocation] = useState("");

  const [date, setDate] = useState(todayPH);

  const [quantity, setQuantity] = useState("");

  const [notes, setNotes] = useState("");

  const [saving, setSaving] = useState(false);

  const [error, setError] = useState("");

  // Prevent rapid double-taps.
  const submittingRef = useRef(false);

  // ========================================
  // SELECTED INVENTORY BATCH
  // ========================================

  const selectedBatch = inventory.find((item) => item.id === selectedId);

  const filtered = useMemo(() => {
    const keyword = search.trim().toLowerCase();

    return inventory.filter((item) =>
      [item.batchId, item.product, item.storageLocation].some((value) =>
        value.toLowerCase().includes(keyword),
      ),
    );
  }, [inventory, search]);

  // ========================================
  // VALIDATION
  // ========================================

  function buildInput(): NewProductionInput | null {
    setError("");

    let batchId = "";
    let inventoryId = "";
    let selectedProduct = product;

    if (mode === "existing") {
      if (!selectedBatch) {
        setError("Select an inventory batch.");
        return null;
      }

      inventoryId = selectedBatch.id;
      batchId = selectedBatch.batchId;
      selectedProduct = selectedBatch.product;
    } else {
      batchId = newBatchId.trim().toUpperCase();

      if (!/^[A-Z0-9-]{3,40}$/.test(batchId)) {
        setError("Enter a valid unique batch ID.");
        return null;
      }

      if (location.trim().length === 0 || location.trim().length > 100) {
        setError("Enter a storage location.");
        return null;
      }
    }

    const quantityText = quantity.trim();

    if (!/^\d+(\.\d{1,3})?$/.test(quantityText)) {
      setError("Enter a positive quantity with up to three decimal places.");
      return null;
    }

    const amount = Number(quantityText);

    if (!Number.isFinite(amount) || amount < 0.001 || amount > 100000000) {
      setError("Enter a valid production quantity.");
      return null;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date.trim())) {
      setError("Use YYYY-MM-DD for the production date.");
      return null;
    }

    return {
      batchMode: mode,
      inventoryId,
      batchId,
      product: selectedProduct,
      storageLocation: mode === "new" ? location.trim() : "",
      productionDate: date.trim(),
      quantityProducedKg: amount,
      notes: notes.trim(),
    };
  }

  // ========================================
  // SAVE EVERYTHING AUTOMATICALLY
  // ========================================

  async function saveProduction() {
    if (submittingRef.current) return;

    const input = buildInput();

    if (!input) return;

    submittingRef.current = true;
    setSaving(true);
    setError("");

    try {
      // Save production and automatically receive it.
      const result = await onSave(input);

      if (!result.receiptConfirmed) {
        Alert.alert(
          "Production saved as Pending",
          "The production record was saved, but Inventory was not updated.\n\n" +
            "Open Production Details and tap Confirm receipt to retry.\n\n" +
            (result.receiptError || ""),
        );
      }

      // Always open the saved production record.
      // This avoids entering the same quantity twice.
      router.replace({
        pathname: "/production/[id]",
        params: {
          id: result.id,
        },
      });
    } catch (caught: unknown) {
      const message =
        caught instanceof Error ? caught.message : "Unable to save production.";

      setError(
        message.toLowerCase().includes("permission")
          ? "Permission denied. Only administrators can record production."
          : message,
      );
    } finally {
      submittingRef.current = false;
      setSaving(false);
    }
  }

  // ========================================
  // USER INTERFACE
  // ========================================

  return (
    <Page>
      {/* Back */}
      <Pressable
        style={styles.back}
        onPress={() => router.back()}
        disabled={saving}
      >
        <Ionicons name="arrow-back" size={20} color={colors.primary} />

        <BodyText size={13} weight="semibold" tone={colors.primary}>
          Production
        </BodyText>
      </Pressable>

      {/* Heading */}
      <BodyText size={13} weight="semibold" tone={colors.secondary}>
        CocoonTrack
      </BodyText>

      <BodyText
        size={27}
        weight="bold"
        tone={colors.primary}
        style={styles.title}
      >
        Add production
      </BodyText>

      <BodyText size={13} tone={colors.muted} style={styles.subtitle}>
        Record finished Cocoon or Raw Silk production.
      </BodyText>

      <Surface style={styles.form}>
        <BodyText
          size={16}
          weight="bold"
          tone={colors.primary}
          style={styles.heading}
        >
          Production information
        </BodyText>

        {/* Batch type */}
        <BodyText
          size={12}
          weight="semibold"
          tone={colors.text}
          style={styles.label}
        >
          Batch type *
        </BodyText>

        <View style={styles.options}>
          {(["existing", "new"] as const).map((option) => (
            <Pressable
              key={option}
              disabled={saving}
              onPress={() => {
                setMode(option);
                setError("");
              }}
              style={[styles.option, mode === option && styles.selected]}
            >
              <BodyText
                size={12}
                weight="semibold"
                tone={mode === option ? colors.surface : colors.secondary}
              >
                {option === "existing" ? "Existing batch" : "New batch"}
              </BodyText>
            </Pressable>
          ))}
        </View>

        {/* Existing batch */}
        {mode === "existing" ? (
          <>
            <BodyText
              size={12}
              weight="semibold"
              tone={colors.text}
              style={styles.label}
            >
              Select inventory batch *
            </BodyText>

            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search batch or product"
              placeholderTextColor="#9BA79D"
              autoCorrect={false}
              editable={!saving}
              style={styles.input}
            />

            <ScrollView
              horizontal
              keyboardShouldPersistTaps="handled"
              showsHorizontalScrollIndicator={false}
              style={styles.batchScroll}
              contentContainerStyle={styles.batchOptions}
            >
              {filtered.map((item) => (
                <Pressable
                  key={item.id}
                  disabled={saving}
                  onPress={() => setSelectedId(item.id)}
                  style={[
                    styles.batchChip,
                    selectedId === item.id && styles.selected,
                  ]}
                >
                  <BodyText
                    size={13}
                    weight="semibold"
                    tone={
                      selectedId === item.id ? colors.surface : colors.primary
                    }
                  >
                    {item.batchId}
                  </BodyText>

                  <BodyText
                    size={11}
                    tone={
                      selectedId === item.id ? colors.surface : colors.muted
                    }
                  >
                    {item.product}
                  </BodyText>
                </Pressable>
              ))}
            </ScrollView>

            {selectedBatch && (
              <View style={styles.selectionInfo}>
                <BodyText size={13} weight="semibold" tone={colors.primary}>
                  {selectedBatch.product} · {selectedBatch.batchId}
                </BodyText>

                <BodyText
                  size={12}
                  tone={colors.muted}
                  style={styles.selectionSub}
                >
                  Current stock: {selectedBatch.quantityKg.toFixed(3)} kg
                </BodyText>
              </View>
            )}
          </>
        ) : (
          <>
            {/* Product */}
            <BodyText
              size={12}
              weight="semibold"
              tone={colors.text}
              style={styles.label}
            >
              Product *
            </BodyText>

            <View style={styles.options}>
              {(["Cocoon", "Raw Silk"] as const).map((option) => (
                <Pressable
                  key={option}
                  disabled={saving}
                  onPress={() => setProduct(option)}
                  style={[styles.option, product === option && styles.selected]}
                >
                  <BodyText
                    size={12}
                    weight="semibold"
                    tone={
                      product === option ? colors.surface : colors.secondary
                    }
                  >
                    {option}
                  </BodyText>
                </Pressable>
              ))}
            </View>

            {/* New batch ID */}
            <BodyText
              size={12}
              weight="semibold"
              tone={colors.text}
              style={styles.label}
            >
              New batch ID *
            </BodyText>

            <TextInput
              value={newBatchId}
              onChangeText={setNewBatchId}
              placeholder="Example: COC-003"
              placeholderTextColor="#9BA79D"
              autoCapitalize="characters"
              editable={!saving}
              maxLength={40}
              style={styles.input}
            />

            {/* Storage location */}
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
              editable={!saving}
              maxLength={100}
              style={styles.input}
            />
          </>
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

        <TextInput
          value={date}
          onChangeText={setDate}
          placeholder="YYYY-MM-DD"
          placeholderTextColor="#9BA79D"
          editable={!saving}
          maxLength={10}
          style={styles.input}
        />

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
          editable={!saving}
          keyboardType="decimal-pad"
          style={styles.input}
        />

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
          placeholder="Optional notes"
          placeholderTextColor="#9BA79D"
          editable={!saving}
          maxLength={300}
          multiline
          textAlignVertical="top"
          style={[styles.input, styles.notes]}
        />
      </Surface>

      {/* Automatic update information */}
      <View style={styles.information}>
        <Ionicons
          name="information-circle-outline"
          size={20}
          color={colors.secondary}
        />

        <BodyText
          size={12}
          tone={colors.secondary}
          style={styles.informationText}
        >
          Saving finished production automatically updates Inventory and creates
          a Stock-In transaction. If receipt fails, the record remains Pending
          for retry.
        </BodyText>
      </View>

      {/* Error */}
      {error !== "" && (
        <BodyText size={12} tone={colors.danger} style={styles.error}>
          {error}
        </BodyText>
      )}

      {/* SINGLE SAVE BUTTON */}
      <Pressable
        disabled={saving}
        onPress={() => {
          void saveProduction();
        }}
        style={[styles.saveButton, saving && styles.disabled]}
      >
        {saving ? (
          <>
            <ActivityIndicator color={colors.surface} />

            <BodyText size={13} weight="semibold" tone={colors.surface}>
              Saving production...
            </BodyText>
          </>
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
    </Page>
  );
}

// ==========================================
// STYLES
// ==========================================

const styles = StyleSheet.create({
  back: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    marginBottom: 25,
  },

  title: {
    marginTop: 5,
  },

  subtitle: {
    marginTop: 7,
    marginBottom: 24,
  },

  form: {
    padding: 18,
  },

  heading: {
    marginBottom: 20,
  },

  label: {
    marginBottom: 9,
  },

  options: {
    flexDirection: "row",
    gap: 9,
    marginBottom: 21,
  },

  option: {
    flex: 1,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.small,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: 7,
  },

  selected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },

  input: {
    height: 50,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.small,
    backgroundColor: colors.surface,
    paddingHorizontal: 13,
    marginBottom: 20,
    fontSize: 13,
    color: colors.text,
  },

  batchScroll: {
    marginTop: 3,
    marginBottom: 20,
  },

  batchOptions: {
    gap: 9,
    paddingRight: 8,
  },

  batchChip: {
    minWidth: 113,
    minHeight: 56,
    borderRadius: radius.small,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: "center",
    paddingHorizontal: 13,
    gap: 4,
  },

  selectionInfo: {
    backgroundColor: colors.primarySoft,
    padding: 14,
    borderRadius: radius.small,
    marginBottom: 20,
  },

  selectionSub: {
    marginTop: 6,
  },

  notes: {
    height: 95,
    paddingTop: 13,
  },

  information: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 9,
    padding: 14,
    marginTop: 18,
    borderRadius: radius.small,
    backgroundColor: colors.primarySoft,
  },

  informationText: {
    flex: 1,
    lineHeight: 19,
  },

  error: {
    marginTop: 15,
  },

  saveButton: {
    minHeight: 54,
    borderRadius: radius.small,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 10,
    marginTop: 19,
    marginBottom: 12,
  },

  disabled: {
    opacity: 0.6,
  },
});

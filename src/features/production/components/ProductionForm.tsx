import { useEffect, useMemo, useRef, useState } from "react";

import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";

import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  where,
} from "firebase/firestore";

import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";

import { BodyText, Page, Surface } from "@/components/ui/kit";

import {
  COCOON_CLASSIFICATIONS,
  SILKWORM_CODES,
  type CocoonClassification,
  type InventoryProduct,
  type InventoryRecord,
  type SilkwormCode,
} from "@/features/inventory/inventoryService";

import type {
  NewProductionInput,
  ProductionBatchMode,
} from "@/features/production/productionWorkflowService";

import { db } from "@/services/firebase/config";

import { colors, fonts, radius } from "@/theme/tokens";

interface ProductionSaveResult {
  id: string;
  receiptConfirmed: boolean;
  receiptError?: string;
}

interface Props {
  inventory: InventoryRecord[];
  onSave: (input: NewProductionInput) => Promise<ProductionSaveResult>;
}

function todayPH(): string {
  return new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

// Uses the same product/year prefix and next-number convention as Stock Movements.
// Suggestions are not reservations; the existing inventoryBatchKeys transaction
// remains the authoritative guarantee when Inventory is created.
async function suggestProductionBatchId(
  product: InventoryProduct,
  inventory: InventoryRecord[],
): Promise<string> {
  const year = new Date(Date.now() + 8 * 60 * 60 * 1000).getUTCFullYear();
  const prefix = `${product === "Cocoon" ? "COC" : "RS"}-${year}-`;
  const used = new Set(inventory.map((item) => item.batchId.toUpperCase()));

  let next = 1;
  for (const id of used) {
    if (!id.startsWith(prefix)) continue;
    const suffix = id.slice(prefix.length);
    if (/^\d+$/.test(suffix)) {
      next = Math.max(next, Number(suffix) + 1);
    }
  }

  for (let attempt = 0; attempt < 1000; attempt++) {
    const candidate = `${prefix}${String(next++).padStart(3, "0")}`;
    if (used.has(candidate)) continue;

    // Check reserved/received batches AND Pending production records.
    // productionRecords is readable by administrators under existing rules.
    const [key, production] = await Promise.all([
      getDoc(doc(db, "inventoryBatchKeys", candidate)),
      getDocs(
        query(
          collection(db, "productionRecords"),
          where("batchId", "==", candidate),
          limit(1),
        ),
      ),
    ]);

    if (!key.exists() && production.empty) return candidate;
  }

  throw new Error("No available Batch ID found. Enter one manually.");
}

export default function ProductionForm({ inventory, onSave }: Props) {
  const [mode, setMode] = useState<ProductionBatchMode>("new");
  const [selectedId, setSelectedId] = useState("");
  const [search, setSearch] = useState("");
  const [product, setProduct] = useState<InventoryProduct>("Cocoon");
  const [newBatchId, setNewBatchId] = useState("");
  const [manualBatchId, setManualBatchId] = useState(false);
  const [suggestingBatchId, setSuggestingBatchId] = useState(false);
  const [batchSuggestionError, setBatchSuggestionError] = useState("");
  const [suggestionVersion, setSuggestionVersion] = useState(0);
  const [location, setLocation] = useState("");

  // Cocoon-only attributes for new production batches.
  const [classification, setClassification] = useState<
    CocoonClassification | ""
  >("");

  const [silkwormCode, setSilkwormCode] = useState<SilkwormCode | "">("");

  const [date, setDate] = useState(todayPH);
  const [quantity, setQuantity] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const submittingRef = useRef(false);

  const selectedBatch = inventory.find((item) => item.id === selectedId);

  const filtered = useMemo(() => {
    const keyword = search.trim().toLowerCase();

    return inventory.filter((item) =>
      [item.batchId, item.product, item.storageLocation].some((value) =>
        value.toLowerCase().includes(keyword),
      ),
    );
  }, [inventory, search]);

  useEffect(() => {
    if (mode !== "new" || manualBatchId) return;

    let cancelled = false;
    setNewBatchId("");
    setBatchSuggestionError("");
    setSuggestingBatchId(true);

    void suggestProductionBatchId(product, inventory)
      .then((suggestion) => {
        if (!cancelled) setNewBatchId(suggestion);
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          console.error("Production Batch ID suggestion failed:", caught);
          setBatchSuggestionError(
            "Unable to suggest a Batch ID. Try again or enter one manually.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setSuggestingBatchId(false);
      });

    return () => {
      cancelled = true;
    };
  }, [mode, product, inventory, manualBatchId, suggestionVersion]);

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

      // Existing Cocoon batches must already have
      // their classification and code verified.
      if (selectedProduct === "Cocoon") {
        if (!selectedBatch.classification) {
          setError(
            "This Cocoon batch has no verified classification. Verify its source before recording production.",
          );
          return null;
        }

        if (!selectedBatch.silkwormCode) {
          setError(
            "This Cocoon batch has no verified Silkworm Code. Verify its source before recording production.",
          );
          return null;
        }
      }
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

      if (product === "Cocoon") {
        if (!classification) {
          setError("Please select a Cocoon classification (AA, A, B, or C).");
          return null;
        }

        if (!silkwormCode) {
          setError("Please select a Silkworm Code (SW101–SW116).");
          return null;
        }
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

      // New Cocoon batches submit attributes.
      // Existing batches inherit them in the service.
      ...(mode === "new" && selectedProduct === "Cocoon"
        ? {
            classification: classification as CocoonClassification,
            silkwormCode: silkwormCode as SilkwormCode,
          }
        : {}),
    };
  }

  async function saveProduction() {
    if (
      submittingRef.current ||
      (mode === "new" && !manualBatchId && suggestingBatchId)
    )
      return;

    const input = buildInput();
    if (!input) return;

    submittingRef.current = true;
    setSaving(true);
    setError("");

    try {
      // Also reject manually entered IDs already assigned to a Pending
      // production, which has not yet created its inventoryBatchKey.
      if (input.batchMode === "new") {
        const duplicates = await getDocs(
          query(
            collection(db, "productionRecords"),
            where("batchId", "==", input.batchId),
            limit(1),
          ),
        );
        if (!duplicates.empty) {
          throw new Error(
            "This Batch ID is already used by a production record. " +
              "Use another ID or switch to an existing inventory batch.",
          );
        }
      }

      const result = await onSave(input);

      if (!result.receiptConfirmed) {
        Alert.alert(
          "Production saved as Pending",
          "The production record was saved, but Inventory was not updated.\n\n" +
            "Open Production Details and tap Confirm receipt to retry.\n\n" +
            (result.receiptError || ""),
        );
      }

      // Open the saved production to avoid re-entry.
      router.replace({
        pathname: "/production/[id]",
        params: { id: result.id },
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

  return (
    <Page>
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

      {/* Visual-only header. The production form and receipt flow are unchanged. */}
      <View style={styles.heroHeader}>
        <View pointerEvents="none" style={styles.heroDecoration} />
        <View pointerEvents="none" style={styles.heroDecorationSmall} />
        <View style={styles.heroTopRow}>
          <View style={styles.heroEyebrow}>
            <Ionicons name="leaf-outline" size={15} color="#E1EDDF" />
            <BodyText size={12} weight="semibold" tone="#E1EDDF">
              CocoonTrack
            </BodyText>
          </View>
          <View style={styles.heroIcon}>
            <Ionicons name="flask-outline" size={23} color="#FFFFFF" />
          </View>
        </View>

        <BodyText size={25} weight="bold" tone="#FFFFFF" style={styles.title}>
          Add production
        </BodyText>

        <BodyText size={12} tone="#E0EBE0" style={styles.subtitle}>
          Record finished Cocoon or Raw Silk production.
        </BodyText>
      </View>

      <Surface style={styles.form}>
        <View style={styles.formHeadingRow}>
          <View style={styles.formHeadingIcon}>
            <Ionicons
              name="layers-outline"
              size={20}
              color={colors.secondary}
            />
          </View>
          <View style={styles.formHeadingText}>
            <BodyText
              size={16}
              weight="bold"
              tone={colors.primary}
              style={styles.heading}
            >
              Production information
            </BodyText>
            <BodyText
              size={11}
              tone={colors.muted}
              style={styles.formHeadingCaption}
            >
              Batch selection and production details
            </BodyText>
          </View>
        </View>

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
              <Ionicons
                name={
                  option === "existing"
                    ? "albums-outline"
                    : "add-circle-outline"
                }
                size={18}
                color={mode === option ? colors.surface : colors.secondary}
              />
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

        {mode === "existing" ? (
          <>
            {/* Existing inventory batch */}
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
              style={[styles.input, styles.existingBatchSearch]}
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
                  onPress={() => {
                    setSelectedId(item.id);
                    setError("");
                  }}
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
                <View style={styles.selectedBatchHeading}>
                  <Ionicons
                    name="checkmark-circle"
                    size={18}
                    color={colors.secondary}
                  />
                  <BodyText size={11} weight="semibold" tone={colors.secondary}>
                    Selected inventory batch
                  </BodyText>
                </View>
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

                {selectedBatch.product === "Cocoon" && (
                  <>
                    <BodyText
                      size={12}
                      tone={colors.secondary}
                      style={styles.selectionSub}
                    >
                      Classification:{" "}
                      {selectedBatch.classification
                        ? `Class ${selectedBatch.classification}`
                        : "Not recorded"}
                    </BodyText>

                    <BodyText
                      size={12}
                      tone={colors.secondary}
                      style={styles.selectionSub}
                    >
                      Silkworm Code:{" "}
                      {selectedBatch.silkwormCode ?? "Not recorded"}
                    </BodyText>

                    {(!selectedBatch.classification ||
                      !selectedBatch.silkwormCode) && (
                      <BodyText
                        size={11}
                        tone={colors.danger}
                        style={styles.selectionSub}
                      >
                        Verify these attributes before recording new Cocoon
                        production into this batch.
                      </BodyText>
                    )}
                  </>
                )}
              </View>
            )}
          </>
        ) : (
          <>
            {/* New batch product */}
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
                  onPress={() => {
                    if (option === product) return;
                    setProduct(option);
                    setClassification("");
                    setSilkwormCode("");
                    setManualBatchId(false);
                    setNewBatchId("");
                    setBatchSuggestionError("");
                    setError("");
                  }}
                  style={[styles.option, product === option && styles.selected]}
                >
                  <Ionicons
                    name={
                      option === "Cocoon" ? "leaf-outline" : "layers-outline"
                    }
                    size={18}
                    color={
                      product === option ? colors.surface : colors.secondary
                    }
                  />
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

            {/* Cocoon-only attributes */}
            {product === "Cocoon" && (
              <View style={styles.cocoonSection}>
                <View style={styles.cocoonSectionHeading}>
                  <Ionicons
                    name="leaf-outline"
                    size={17}
                    color={colors.secondary}
                  />
                  <BodyText size={12} weight="bold" tone={colors.primary}>
                    Cocoon attributes
                  </BodyText>
                </View>
                <BodyText
                  size={12}
                  weight="semibold"
                  tone={colors.text}
                  style={styles.label}
                >
                  Cocoon classification *
                </BodyText>

                <View style={styles.classOptions}>
                  {COCOON_CLASSIFICATIONS.map((option) => {
                    const selected = classification === option;

                    return (
                      <Pressable
                        key={option}
                        disabled={saving}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        onPress={() => setClassification(option)}
                        style={[styles.classChip, selected && styles.selected]}
                      >
                        <BodyText
                          size={12}
                          weight="semibold"
                          tone={selected ? colors.surface : colors.secondary}
                        >
                          Class {option}
                        </BodyText>
                      </Pressable>
                    );
                  })}
                </View>
                {classification !== "" && (
                  <View style={styles.selectionHint}>
                    <Ionicons
                      name="checkmark-circle-outline"
                      size={16}
                      color={colors.secondary}
                    />
                    <BodyText size={11} tone={colors.secondary}>
                      Selected: Class {classification}
                    </BodyText>
                  </View>
                )}

                <BodyText
                  size={12}
                  weight="semibold"
                  tone={colors.text}
                  style={styles.label}
                >
                  Silkworm Code *
                </BodyText>

                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                  style={styles.batchScroll}
                  contentContainerStyle={styles.batchOptions}
                >
                  {SILKWORM_CODES.map((option) => {
                    const selected = silkwormCode === option;

                    return (
                      <Pressable
                        key={option}
                        disabled={saving}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        onPress={() => setSilkwormCode(option)}
                        style={[styles.codeChip, selected && styles.selected]}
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
                {silkwormCode !== "" && (
                  <View style={styles.selectionHint}>
                    <Ionicons
                      name="checkmark-circle-outline"
                      size={16}
                      color={colors.secondary}
                    />
                    <BodyText size={11} tone={colors.secondary}>
                      Selected: {silkwormCode}
                    </BodyText>
                  </View>
                )}
              </View>
            )}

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
              placeholder={
                suggestingBatchId
                  ? "Generating Batch ID..."
                  : `Example: ${product === "Cocoon" ? "COC" : "RS"}-${todayPH().slice(0, 4)}-001`
              }
              placeholderTextColor="#9BA79D"
              autoCapitalize="characters"
              autoCorrect={false}
              editable={!saving && manualBatchId}
              maxLength={40}
              style={[styles.input, styles.batchIdInput]}
            />

            <View style={styles.batchIdActions}>
              <Pressable
                disabled={saving}
                accessibilityRole="button"
                onPress={() => {
                  if (!manualBatchId) setSuggestingBatchId(false);
                  setManualBatchId((current) => !current);
                  setBatchSuggestionError("");
                  setError("");
                }}
                style={styles.batchIdAction}
              >
                <Ionicons
                  name={manualBatchId ? "flash-outline" : "pencil-outline"}
                  size={16}
                  color={colors.primary}
                />
                <BodyText size={12} weight="semibold" tone={colors.primary}>
                  {manualBatchId ? "Use automatic ID" : "Enter ID manually"}
                </BodyText>
              </Pressable>

              {!manualBatchId && (
                <Pressable
                  disabled={saving || suggestingBatchId}
                  accessibilityRole="button"
                  onPress={() => setSuggestionVersion((value) => value + 1)}
                  style={styles.batchIdAction}
                >
                  {suggestingBatchId ? (
                    <ActivityIndicator size="small" color={colors.secondary} />
                  ) : (
                    <Ionicons
                      name="refresh-outline"
                      size={16}
                      color={colors.secondary}
                    />
                  )}
                  <BodyText size={12} tone={colors.secondary}>
                    {suggestingBatchId ? "Checking..." : "Refresh"}
                  </BodyText>
                </Pressable>
              )}
            </View>

            <BodyText size={11} tone={colors.muted} style={styles.batchIdHelp}>
              {manualBatchId
                ? "Enter a unique Batch ID (3–40 letters, numbers, or hyphens)."
                : "Suggested automatically. The ID is checked again when saved."}
            </BodyText>

            {batchSuggestionError !== "" && !manualBatchId && (
              <BodyText
                size={12}
                tone={colors.danger}
                style={styles.batchIdHelp}
              >
                {batchSuggestionError}
              </BodyText>
            )}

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

        {/* Visual section divider only; fields and values below are unchanged. */}
        <View style={styles.detailsHeading}>
          <View style={styles.detailsHeadingIcon}>
            <Ionicons
              name="calendar-outline"
              size={17}
              color={colors.secondary}
            />
          </View>
          <BodyText size={14} weight="bold" tone={colors.primary}>
            Production details
          </BodyText>
          <View style={styles.detailsRule} />
        </View>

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

      {/* Existing automatic receipt information */}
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

      {error !== "" && (
        <BodyText size={12} tone={colors.danger} style={styles.error}>
          {error}
        </BodyText>
      )}

      {/* Single save button */}
      <Pressable
        disabled={
          saving || (mode === "new" && !manualBatchId && suggestingBatchId)
        }
        onPress={() => void saveProduction()}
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

const styles = StyleSheet.create({
  back: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 9,
    marginBottom: 14,
    paddingVertical: 7,
    paddingRight: 12,
  },
  heroHeader: {
    borderRadius: radius.large,
    backgroundColor: colors.primary,
    overflow: "hidden",
    paddingHorizontal: 20,
    paddingTop: 17,
    paddingBottom: 19,
    marginBottom: 17,
    shadowColor: colors.primary,
    shadowOpacity: 0.11,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 3,
  },
  heroDecoration: {
    position: "absolute",
    width: 190,
    height: 190,
    borderRadius: 95,
    backgroundColor: "#385843",
    right: -75,
    top: -78,
    opacity: 0.62,
  },
  heroDecorationSmall: {
    position: "absolute",
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: "#47684E",
    right: 30,
    bottom: -95,
    opacity: 0.35,
  },
  heroTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 3,
  },
  heroEyebrow: { flexDirection: "row", alignItems: "center", gap: 7 },
  heroIcon: {
    width: 39,
    height: 39,
    borderRadius: 12,
    backgroundColor: "#496450",
    justifyContent: "center",
    alignItems: "center",
  },
  title: { marginTop: 2, letterSpacing: -0.55 },
  subtitle: { marginTop: 7, maxWidth: 335, lineHeight: 18 },
  form: {
    padding: 18,
    borderRadius: radius.large,
    borderColor: "#DEE7DE",
    backgroundColor: colors.surface,
    shadowColor: colors.primary,
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  formHeadingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 21,
    paddingBottom: 17,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  formHeadingIcon: {
    width: 43,
    height: 43,
    borderRadius: 13,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  formHeadingText: { flex: 1 },
  formHeadingCaption: { marginTop: 4 },
  heading: { letterSpacing: -0.3 },
  label: { marginBottom: 9 },
  options: { flexDirection: "row", gap: 9, marginBottom: 19 },
  option: {
    flex: 1,
    minWidth: 0,
    minHeight: 54,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#DAE4D9",
    backgroundColor: "#FBFCFA",
    paddingHorizontal: 5,
  },
  selected: { backgroundColor: colors.primary, borderColor: colors.primary },
  input: {
    height: 52,
    borderWidth: 1,
    borderColor: "#D7E1D7",
    borderRadius: 12,
    backgroundColor: "#FCFDFB",
    paddingHorizontal: 14,
    marginBottom: 19,
    fontSize: 13,
    fontFamily: fonts.regular,
    color: colors.text,
  },
  existingBatchSearch: { marginBottom: 14 },
  batchIdInput: { marginBottom: 8 },
  batchIdActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 14,
    marginBottom: 7,
  },
  batchIdAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 34,
    paddingHorizontal: 2,
  },
  batchIdHelp: { marginBottom: 16, lineHeight: 17 },
  batchScroll: { marginTop: 2, marginBottom: 19 },
  batchOptions: { gap: 9, paddingRight: 10 },
  batchChip: {
    minWidth: 115,
    minHeight: 60,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#DAE4D9",
    backgroundColor: "#FBFCFA",
    justifyContent: "center",
    paddingHorizontal: 13,
    gap: 5,
  },
  selectionInfo: {
    backgroundColor: "#F1F6F0",
    borderWidth: 1,
    borderColor: "#DDE7DC",
    padding: 14,
    borderRadius: 12,
    marginBottom: 20,
  },
  selectedBatchHeading: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 10,
  },
  selectionSub: { marginTop: 6 },
  cocoonSection: {
    marginBottom: 19,
    paddingTop: 14,
    paddingHorizontal: 12,
    paddingBottom: 2,
    borderRadius: 14,
    backgroundColor: "#F2F6F0",
    borderColor: "#E1E9DF",
    borderWidth: 1,
  },
  cocoonSectionHeading: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 15,
  },
  classOptions: { flexDirection: "row", gap: 6, marginBottom: 15 },
  classChip: {
    flex: 1,
    minWidth: 0,
    minHeight: 46,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#D9E2D8",
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  codeChip: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#D9E2D8",
    backgroundColor: colors.surface,
    paddingHorizontal: 13,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  selectionHint: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: -5,
    marginBottom: 14,
  },
  detailsHeading: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 6,
    marginBottom: 19,
  },
  detailsHeadingIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  detailsRule: { flex: 1, height: 1, backgroundColor: colors.border },
  notes: { height: 95, paddingTop: 13 },
  information: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    padding: 15,
    marginTop: 18,
    borderRadius: 13,
    backgroundColor: "#ECF3EA",
    borderWidth: 1,
    borderColor: "#D9E7D8",
  },
  informationText: { flex: 1, lineHeight: 19 },
  error: { marginTop: 15, lineHeight: 19 },
  saveButton: {
    minHeight: 56,
    borderRadius: 13,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 10,
    marginTop: 19,
    marginBottom: 12,
    shadowColor: colors.primary,
    shadowOpacity: 0.15,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  disabled: { opacity: 0.6 },
});

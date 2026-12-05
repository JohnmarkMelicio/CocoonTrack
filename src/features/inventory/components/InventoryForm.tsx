import { useEffect, useState } from "react";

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
  COCOON_CLASSIFICATIONS,
  SILKWORM_CODES,
  type CocoonClassification,
  type InventoryFormInput,
  type InventoryProduct,
  type InventoryRecord,
  type SilkwormCode,
} from "@/features/inventory/inventoryService";

import { db } from "@/services/firebase/config";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
} from "firebase/firestore";

import { colors, fonts, radius } from "@/theme/tokens";

interface Props {
  mode: "add" | "edit";
  initialRecord?: InventoryRecord;
  onSave: (values: InventoryFormInput) => Promise<void>;
}

// Suggest the same Batch ID format used by Stock Movements.
// Suggestions are NOT reservations: the existing inventory service and
// inventoryBatchKeys Firestore transaction must still enforce uniqueness.
async function suggestInventoryBatchId(
  product: InventoryProduct,
  skippedIds: string[],
): Promise<string> {
  const year = new Date(Date.now() + 8 * 60 * 60 * 1000).getUTCFullYear();
  const prefix = `${product === "Cocoon" ? "COC" : "RS"}-${year}-`;

  // Inventory includes previously registered batches, while Pending
  // production may hold IDs that are not yet present in Inventory.
  const [inventorySnapshot, pendingSnapshot] = await Promise.all([
    getDocs(collection(db, "inventory")),
    getDocs(
      query(
        collection(db, "productionRecords"),
        where("status", "==", "pending"),
      ),
    ),
  ]);

  const used = new Set(skippedIds.map((id) => id.trim().toUpperCase()));

  inventorySnapshot.forEach((item) => {
    const id = item.data().batchId;
    if (typeof id === "string") used.add(id.trim().toUpperCase());
  });

  pendingSnapshot.forEach((item) => {
    const id = item.data().batchId;
    if (typeof id === "string") used.add(id.trim().toUpperCase());
  });

  let next = 1;
  used.forEach((id) => {
    if (!id.startsWith(prefix)) return;
    const suffix = id.slice(prefix.length);
    if (/^\d+$/.test(suffix)) next = Math.max(next, Number(suffix) + 1);
  });

  for (let attempt = 0; attempt < 1000; attempt += 1) {
    const candidate = `${prefix}${String(next++).padStart(3, "0")}`;
    if (used.has(candidate)) continue;

    // Inventory Batch Keys permit get, not list.
    const keySnapshot = await getDoc(doc(db, "inventoryBatchKeys", candidate));
    if (!keySnapshot.exists()) return candidate;
  }

  throw new Error("No available Batch ID found. Use manual entry.");
}

// A final UI-level check for manually entered or previously suggested IDs.
// This does not replace Firestore's authoritative uniqueness enforcement.
async function validateNewBatchIdNotUsed(batchId: string): Promise<void> {
  const [keySnapshot, inventorySnapshot, productionSnapshot] =
    await Promise.all([
      getDoc(doc(db, "inventoryBatchKeys", batchId)),
      getDocs(
        query(collection(db, "inventory"), where("batchId", "==", batchId)),
      ),
      getDocs(
        query(
          collection(db, "productionRecords"),
          where("batchId", "==", batchId),
        ),
      ),
    ]);

  const reservedByPendingProduction = productionSnapshot.docs.some((item) => {
    const record = item.data();
    return record.status === "pending" && record.batchMode === "new";
  });

  if (
    keySnapshot.exists() ||
    !inventorySnapshot.empty ||
    reservedByPendingProduction
  ) {
    throw new Error(
      "This Batch ID is already in use or pending receipt. Select another ID.",
    );
  }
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

  const [classification, setClassification] = useState<
    CocoonClassification | ""
  >(initialRecord?.classification ?? "");

  const [silkwormCode, setSilkwormCode] = useState<SilkwormCode | "">(
    initialRecord?.silkwormCode ?? "",
  );

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [manualBatchId, setManualBatchId] = useState(false);
  const [batchIdLoading, setBatchIdLoading] = useState(false);
  const [skippedBatchIds, setSkippedBatchIds] = useState<string[]>([]);
  const [refreshRequest, setRefreshRequest] = useState(0);

  // New opening stock only. Do not change ID behavior when editing.
  useEffect(() => {
    if (isEdit || manualBatchId) return;

    let cancelled = false;
    setBatchIdLoading(true);
    setBatchId("");

    void suggestInventoryBatchId(product, skippedBatchIds)
      .then((suggestion) => {
        if (cancelled) return;
        setBatchId(suggestion);
        setError("");
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        setError(
          caught instanceof Error
            ? caught.message
            : "Unable to suggest a Batch ID. Enter one manually.",
        );
      })
      .finally(() => {
        if (!cancelled) setBatchIdLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isEdit, manualBatchId, product, skippedBatchIds, refreshRequest]);

  async function handleSave() {
    if (saving || (!isEdit && !manualBatchId && batchIdLoading)) return;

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

    // Require both attributes for new Cocoon stock.
    if (!isEdit && product === "Cocoon") {
      if (!classification) {
        setError("Select the Cocoon classification.");
        return;
      }

      if (!silkwormCode) {
        setError("Select the Silkworm Code.");
        return;
      }
    }

    setSaving(true);

    try {
      if (!isEdit) {
        await validateNewBatchIdNotUsed(cleanedBatch);
      }

      await onSave({
        batchId: cleanedBatch,
        product,
        quantityKg: parsedQuantity,
        storageLocation: cleanedLocation,

        // Do not submit these fields for Raw Silk
        // or during Edit Inventory.
        ...(!isEdit && product === "Cocoon"
          ? {
              classification: classification as CocoonClassification,

              silkwormCode: silkwormCode as SilkwormCode,
            }
          : {}),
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
      {/* Back navigation */}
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

      {/* Visual-only header. All form values and behavior remain unchanged. */}
      <View style={styles.heroHeader}>
        <View style={styles.heroDecoration} pointerEvents="none" />
        <View style={styles.heroDecorationSmall} pointerEvents="none" />
        <View style={styles.heroTopRow}>
          <View style={styles.heroEyebrow}>
            <Ionicons name="leaf-outline" size={15} color="#E1EDDF" />
            <BodyText size={12} weight="semibold" tone="#E1EDDF">
              CocoonTrack
            </BodyText>
          </View>
          <View style={styles.heroIcon}>
            <Ionicons
              name={isEdit ? "create-outline" : "archive-outline"}
              size={23}
              color="#FFFFFF"
            />
          </View>
        </View>

        <BodyText size={25} weight="bold" tone="#FFFFFF" style={styles.title}>
          {isEdit ? "Edit inventory" : "Register Opening Stock"}
        </BodyText>

        <BodyText size={12} tone="#E0EBE0" style={styles.subtitle}>
          {isEdit
            ? "Update the selected batch information."
            : "Register existing cocoon or raw silk stock before using CocoonTrack. Newly produced goods should be recorded through Production."}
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
              style={styles.formTitle}
            >
              Batch information
            </BodyText>
            <BodyText
              size={11}
              tone={colors.muted}
              style={styles.formHeadingCaption}
            >
              Batch identity and stock details
            </BodyText>
          </View>
        </View>

        {/* Batch ID */}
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
          placeholder={
            !isEdit && !manualBatchId && batchIdLoading
              ? "Generating Batch ID..."
              : "Example: COC-2026-001"
          }
          placeholderTextColor="#9BA79D"
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={40}
          editable={!saving && (isEdit || manualBatchId)}
          style={styles.input}
        />

        {!isEdit && (
          <View style={styles.batchIdActions}>
            <Pressable
              disabled={saving}
              accessibilityRole="button"
              onPress={() => {
                setManualBatchId(!manualBatchId);
                setBatchId("");
                setSkippedBatchIds([]);
                setError("");
              }}
              style={styles.batchIdAction}
            >
              <Ionicons
                name={manualBatchId ? "sync-outline" : "create-outline"}
                size={16}
                color={colors.secondary}
              />
              <BodyText size={12} weight="semibold" tone={colors.secondary}>
                {manualBatchId ? "Use automatic ID" : "Enter ID manually"}
              </BodyText>
            </Pressable>

            {!manualBatchId && (
              <Pressable
                disabled={saving || batchIdLoading}
                accessibilityRole="button"
                onPress={() => {
                  if (batchId) {
                    setSkippedBatchIds((previous) => [...previous, batchId]);
                  }
                  setRefreshRequest((previous) => previous + 1);
                  setError("");
                }}
                style={styles.batchIdAction}
              >
                {batchIdLoading ? (
                  <ActivityIndicator size="small" color={colors.secondary} />
                ) : (
                  <Ionicons
                    name="refresh-outline"
                    size={16}
                    color={colors.secondary}
                  />
                )}
                <BodyText size={12} weight="semibold" tone={colors.secondary}>
                  Refresh ID
                </BodyText>
              </Pressable>
            )}
          </View>
        )}

        <BodyText size={11} tone={colors.muted} style={styles.helper}>
          {isEdit
            ? "Use a unique batch identifier."
            : manualBatchId
              ? "Enter a unique Batch ID; Cocoon and Raw Silk share the same registry."
              : "Suggested automatically. Final uniqueness is checked when saving."}
        </BodyText>

        {/* Product */}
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
                  onPress={() => {
                    setProduct(option);
                    if (!manualBatchId) {
                      setBatchId("");
                      setSkippedBatchIds([]);
                    }
                    setError("");
                  }}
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

        {/* NEW: Cocoon attributes */}
        {product === "Cocoon" && (
          <View style={styles.cocoonSection}>
            <BodyText
              size={12}
              weight="semibold"
              tone={colors.text}
              style={styles.label}
            >
              Cocoon classification
              {isEdit ? "" : " *"}
            </BodyText>

            {isEdit ? (
              <View style={styles.readOnlyBox}>
                <BodyText size={13} weight="semibold" tone={colors.primary}>
                  {classification ? `Class ${classification}` : "Not recorded"}
                </BodyText>

                <Ionicons
                  name="lock-closed-outline"
                  size={17}
                  color={colors.muted}
                />
              </View>
            ) : (
              <View style={styles.classificationRow}>
                {COCOON_CLASSIFICATIONS.map((option) => {
                  const selected = classification === option;

                  return (
                    <Pressable
                      key={option}
                      disabled={saving}
                      onPress={() => setClassification(option)}
                      accessibilityRole="button"
                      accessibilityState={{
                        selected,
                      }}
                      style={[
                        styles.classButton,
                        selected && styles.selectedProduct,
                      ]}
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
            )}

            {!isEdit && classification !== "" && (
              <View style={styles.selectionHint}>
                <Ionicons
                  name="checkmark-circle-outline"
                  size={15}
                  color={colors.secondary}
                />
                <BodyText size={11} weight="semibold" tone={colors.secondary}>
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
              Silkworm Code
              {isEdit ? "" : " *"}
            </BodyText>

            {isEdit ? (
              <View style={styles.readOnlyBox}>
                <BodyText size={13} weight="semibold" tone={colors.primary}>
                  {silkwormCode || "Not recorded"}
                </BodyText>

                <Ionicons
                  name="lock-closed-outline"
                  size={17}
                  color={colors.muted}
                />
              </View>
            ) : (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                style={styles.silkwormScroll}
                contentContainerStyle={styles.silkwormRow}
              >
                {SILKWORM_CODES.map((option) => {
                  const selected = silkwormCode === option;

                  return (
                    <Pressable
                      key={option}
                      disabled={saving}
                      onPress={() => setSilkwormCode(option)}
                      accessibilityRole="button"
                      accessibilityState={{
                        selected,
                      }}
                      style={[
                        styles.codeButton,
                        selected && styles.selectedProduct,
                      ]}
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
            )}

            {!isEdit && (
              <View style={styles.codeSelectionHint}>
                <Ionicons
                  name={
                    silkwormCode
                      ? "checkmark-circle-outline"
                      : "swap-horizontal-outline"
                  }
                  size={15}
                  color={colors.secondary}
                />
                <BodyText size={11} tone={colors.secondary}>
                  {silkwormCode
                    ? `Selected: ${silkwormCode}`
                    : "Swipe to browse SW101–SW116"}
                </BodyText>
              </View>
            )}

            {!isEdit && (
              <BodyText size={11} tone={colors.muted} style={styles.helper}>
                Record the grade and Silkworm Code of the existing Cocoon batch.
              </BodyText>
            )}
          </View>
        )}

        {/* Visual-only separator for the stock detail fields. */}
        <View style={styles.stockSectionHeading}>
          <View style={styles.stockSectionIcon}>
            <Ionicons name="cube-outline" size={16} color={colors.secondary} />
          </View>
          <BodyText size={13} weight="semibold" tone={colors.primary}>
            Stock details
          </BodyText>
          <View style={styles.stockSectionRule} />
        </View>

        {/* Quantity */}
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
              {initialRecord?.quantityKg.toFixed(3)} kg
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

        {/* Storage */}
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

      {/* Error message */}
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
        onPress={handleSave}
        disabled={saving || (!isEdit && !manualBatchId && batchIdLoading)}
        accessibilityRole="button"
        style={[
          styles.saveButton,
          (saving || (!isEdit && !manualBatchId && batchIdLoading)) &&
            styles.disabledButton,
        ]}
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

      {/* Cancel */}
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
  heroEyebrow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  heroIcon: {
    width: 39,
    height: 39,
    borderRadius: 12,
    backgroundColor: "#496450",
    justifyContent: "center",
    alignItems: "center",
  },
  title: {
    marginTop: 2,
    letterSpacing: -0.55,
  },
  subtitle: {
    marginTop: 7,
    maxWidth: 335,
    lineHeight: 18,
  },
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
  formTitle: { letterSpacing: -0.3 },
  label: {
    marginBottom: 9,
  },
  input: {
    height: 52,
    borderWidth: 1,
    borderColor: "#D7E1D7",
    borderRadius: 12,
    backgroundColor: "#FCFDFB",
    paddingHorizontal: 14,
    color: colors.text,
    fontFamily: fonts.regular,
    fontSize: 13,
  },
  helper: {
    marginTop: 7,
    marginBottom: 19,
    lineHeight: 17,
  },
  batchIdActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 13,
    marginTop: 10,
  },
  batchIdAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 32,
    paddingVertical: 2,
    paddingHorizontal: 2,
  },
  productRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 18,
  },
  productButton: {
    flex: 1,
    minHeight: 54,
    flexDirection: "row",
    gap: 8,
    justifyContent: "center",
    alignItems: "center",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#DAE4D9",
    backgroundColor: "#FBFCFA",
  },
  selectedProduct: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  cocoonSection: {
    marginBottom: 20,
    paddingTop: 17,
    paddingHorizontal: 12,
    paddingBottom: 1,
    borderRadius: 14,
    backgroundColor: "#F2F6F0",
    borderColor: "#E1E9DF",
    borderWidth: 1,
  },
  classificationRow: {
    flexDirection: "row",
    gap: 6,
    marginBottom: 15,
  },
  classButton: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#D9E2D8",
    borderRadius: 10,
    backgroundColor: colors.surface,
  },
  selectedClassButton: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  selectionHint: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: -6,
    marginBottom: 14,
  },
  silkwormScroll: {
    marginBottom: 2,
  },
  silkwormRow: {
    flexDirection: "row",
    gap: 9,
    paddingRight: 10,
  },
  codeButton: {
    minWidth: 74,
    paddingHorizontal: 12,
    minHeight: 43,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#D9E2D8",
    borderRadius: 10,
    backgroundColor: colors.surface,
  },
  codeSelectionHint: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 9,
  },
  stockSectionHeading: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 17,
  },
  stockSectionIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  stockSectionRule: {
    flex: 1,
    height: 1,
    backgroundColor: colors.border,
  },
  readOnlyBox: {
    minHeight: 51,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.primarySoft,
    borderRadius: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: "#DDE8DC",
  },
  errorBox: {
    flexDirection: "row",
    gap: 9,
    backgroundColor: "#FBEAEA",
    padding: 14,
    borderRadius: 12,
    marginTop: 16,
  },
  errorText: {
    flex: 1,
    lineHeight: 18,
  },
  saveButton: {
    height: 56,
    marginTop: 19,
    borderRadius: 13,
    backgroundColor: colors.primary,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 9,
    shadowColor: colors.primary,
    shadowOpacity: 0.15,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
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

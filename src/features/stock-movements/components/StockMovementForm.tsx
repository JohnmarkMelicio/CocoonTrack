import { BodyText, SectionHeading, Surface } from "@/components/ui/kit";
import {
  newPurchaseRequestId,
  recordCocoonPurchase,
  type CocoonClass,
  type CocoonPurchaseLineInput,
  type SilkwormCode,
} from "@/features/cocoon-purchases/cocoonPurchaseService";
import {
  createFarmer,
  subscribeToFarmers,
  type FarmerRecord,
} from "@/features/farmers/farmerService";
import {
  COCOON_CLASSIFICATIONS,
  SILKWORM_CODES,
  type CocoonClassification,
  type InventoryRecord,
  type SilkwormCode as InventorySilkwormCode,
} from "@/features/inventory/inventoryService";
import {
  recordNewBatchStockIn,
  recordStockMovement,
  type MovementDirection,
  type StockProduct,
} from "@/features/stock-movements/stockMovementService";
import { db } from "@/services/firebase/config";
import { colors, fonts, radius } from "@/theme/tokens";
import Ionicons from "@expo/vector-icons/Ionicons";
import { doc, getDoc } from "firebase/firestore";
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
export type RecordingMode = "movement" | "farmer";
interface Props {
  inventory: InventoryRecord[];
  mode: RecordingMode;
  onBusyChange?: (busy: boolean) => void;
  onRecorded?: () => void;
}
type PurchaseLineDraft = {
  id: number;
  batchId: string;
  storageLocation: string;
  quantity: string;
  classification: CocoonClass;
  silkwormCode: SilkwormCode;
  manualBatchId: boolean;
};
const classifications: CocoonClass[] = ["AA", "A", "B", "C"];
const silkwormCodes: SilkwormCode[] = Array.from(
  { length: 16 },
  (_, index) => `SW${101 + index}` as SilkwormCode,
);
function todayInPhilippines(): string {
  return new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
// Suggested IDs only. The existing inventoryBatchKeys transaction remains
// the authoritative uniqueness protection when recording a batch.
async function suggestBatchIds(
  product: StockProduct,
  count: number,
  inventory: InventoryRecord[],
  otherIds: string[] = [],
): Promise<string[]> {
  const year = new Date(Date.now() + 8 * 60 * 60 * 1000).getUTCFullYear();
  const prefix = `${product === "Cocoon" ? "COC" : "RS"}-${year}-`;
  const used = new Set([
    ...inventory.map((item) => item.batchId.toUpperCase()),
    ...otherIds.map((id) => id.trim().toUpperCase()),
  ]);
  let next = 1;
  for (const id of used) {
    if (!id.startsWith(prefix)) continue;
    const tail = id.slice(prefix.length);
    if (/^\d+$/.test(tail)) {
      next = Math.max(next, Number(tail) + 1);
    }
  }
  const suggestions: string[] = [];
  for (
    let attempt = 0;
    attempt < 1000 && suggestions.length < count;
    attempt++
  ) {
    const id = `${prefix}${String(next++).padStart(3, "0")}`;
    if (used.has(id)) continue;
    // Rules permit administrator get (not list) on inventoryBatchKeys.
    const taken = await getDoc(doc(db, "inventoryBatchKeys", id));
    if (!taken.exists()) {
      used.add(id);
      suggestions.push(id);
    }
  }
  if (suggestions.length !== count) {
    throw new Error("No available batch ID found. Enter a batch ID manually.");
  }
  return suggestions;
}

function freshLine(id: number): PurchaseLineDraft {
  return {
    id,
    batchId: "",
    storageLocation: "",
    quantity: "",
    classification: "AA",
    silkwormCode: "SW101",
    manualBatchId: false,
  };
}
export default function StockMovementForm({
  inventory,
  mode,
  onBusyChange,
  onRecorded,
}: Props) {
  // ==========================================
  // EXISTING GENERAL STOCK MOVEMENT STATE
  // ==========================================
  const [selectedId, setSelectedId] = useState("");
  const [batchSearch, setBatchSearch] = useState("");
  const [direction, setDirection] = useState<MovementDirection>("IN");
  const [batchMode, setBatchMode] = useState<"existing" | "new">("new");
  const [newBatchId, setNewBatchId] = useState("");
  const [manualNewBatchId, setManualNewBatchId] = useState(false);
  const [newBatchIdLoading, setNewBatchIdLoading] = useState(false);
  const [skippedNewBatchIds, setSkippedNewBatchIds] = useState<string[]>([]);
  const [newProduct, setNewProduct] = useState<StockProduct>("Cocoon");
  // New Cocoon-specific fields for ordinary Stock-In.
  const [newClassification, setNewClassification] = useState<
    CocoonClassification | ""
  >("");
  const [newSilkwormCode, setNewSilkwormCode] = useState<
    InventorySilkwormCode | ""
  >("");
  const [newLocation, setNewLocation] = useState("");
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [error, setError] = useState("");
  // ==========================================
  // FARMER PURCHASE STATE
  // ==========================================
  const [stockInSource, setStockInSource] = useState<"general" | "farmer">(
    mode === "farmer" ? "farmer" : "general",
  );
  const isFarmerPurchase = direction === "IN" && stockInSource === "farmer";
  const [farmers, setFarmers] = useState<FarmerRecord[]>([]);
  const [farmersLoading, setFarmersLoading] = useState(isFarmerPurchase);
  const [farmersError, setFarmersError] = useState("");
  const [farmerSearch, setFarmerSearch] = useState("");
  const [farmerDropdownOpen, setFarmerDropdownOpen] = useState(false);
  const [farmerId, setFarmerId] = useState("");
  const [quickRegisterOpen, setQuickRegisterOpen] = useState(false);
  const [quickName, setQuickName] = useState("");
  const [quickContact, setQuickContact] = useState("");
  const [quickLocation, setQuickLocation] = useState("");
  const [registering, setRegistering] = useState(false);
  const registeringRef = useRef(false);
  const [purchaseDate, setPurchaseDate] = useState(todayInPhilippines);
  const [purchaseLines, setPurchaseLines] = useState<PurchaseLineDraft[]>([
    freshLine(0),
  ]);
  const nextLineId = useRef(1);
  const purchaseRequestId = useRef(newPurchaseRequestId());
  const [skippedPurchaseBatchIds, setSkippedPurchaseBatchIds] = useState<
    string[]
  >([]);

  const pendingPurchaseIds = purchaseLines
    .filter((line) => !line.manualBatchId && !line.batchId.trim())
    .map((line) => line.id)
    .join(",");
  const otherPurchaseBatchIds = purchaseLines
    .filter((line) => line.batchId.trim())
    .map((line) => line.batchId.trim().toUpperCase())
    .join("|");

  useEffect(() => {
    if (!isFarmerPurchase || !pendingPurchaseIds) return;
    let cancelled = false;
    const ids = pendingPurchaseIds.split(",").map(Number);
    void suggestBatchIds("Cocoon", ids.length, inventory, [
      ...(otherPurchaseBatchIds ? otherPurchaseBatchIds.split("|") : []),
      ...skippedPurchaseBatchIds,
    ])
      .then((suggestions) => {
        if (cancelled) return;
        setPurchaseLines((current) =>
          current.map((line) => {
            const index = ids.indexOf(line.id);
            if (index < 0 || line.manualBatchId || line.batchId.trim())
              return line;
            return { ...line, batchId: suggestions[index] };
          }),
        );
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setError(
            caught instanceof Error
              ? caught.message
              : "Unable to suggest a purchase batch ID.",
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [
    isFarmerPurchase,
    pendingPurchaseIds,
    otherPurchaseBatchIds,
    inventory,
    skippedPurchaseBatchIds,
  ]);

  useEffect(() => {
    if (!isFarmerPurchase) return;
    setFarmersLoading(true);
    setFarmersError("");
    return subscribeToFarmers(
      (records) => {
        setFarmers(records);
        setFarmersLoading(false);
        setFarmersError("");
      },
      (caught) => {
        console.error("Farmer list error:", caught);
        setFarmersError("Unable to load registered farmers.");
        setFarmersLoading(false);
      },
    );
  }, [isFarmerPurchase]);
  const activeFarmers = farmers.filter((farmer) => farmer.status === "active");
  const selectedFarmer = activeFarmers.find((farmer) => farmer.id === farmerId);
  // Search by name, unique ID, or location, then display matching names alphabetically.
  const matchingFarmers = activeFarmers
    .filter((farmer) =>
      [farmer.farmerName, farmer.id, farmer.location].some((value) =>
        value.toLowerCase().includes(farmerSearch.trim().toLowerCase()),
      ),
    )
    .sort(
      (a, b) =>
        a.farmerName.localeCompare(b.farmerName) || a.id.localeCompare(b.id),
    );
  const purchaseTotalKg =
    purchaseLines.reduce((grams, line) => {
      const q = Number(line.quantity);
      return grams + (Number.isFinite(q) && q > 0 ? Math.round(q * 1000) : 0);
    }, 0) / 1000;
  function changeLine(id: number, changes: Partial<PurchaseLineDraft>) {
    setPurchaseLines((current) =>
      current.map((line) => (line.id === id ? { ...line, ...changes } : line)),
    );
  }
  function addPurchaseLine() {
    if (purchaseLines.length >= 3 || savingRef.current) {
      return;
    }
    setPurchaseLines((current) => [
      ...current,
      freshLine(nextLineId.current++),
    ]);
  }
  function removePurchaseLine(id: number) {
    if (savingRef.current || purchaseLines.length === 1) {
      return;
    }
    setPurchaseLines((current) => current.filter((line) => line.id !== id));
  }
  async function registerQuickFarmer() {
    if (registeringRef.current || savingRef.current) {
      return;
    }
    if (farmersLoading || farmersError) {
      setError("Farmer records must load before registration.");
      return;
    }
    const name = quickName.trim().replace(/\s+/g, " ");
    if (name.length < 2 || name.length > 80) {
      setError("Farmer name must contain 2–80 characters.");
      return;
    }
    const duplicate = farmers.find(
      (farmer) =>
        farmer.farmerName.trim().replace(/\s+/g, " ").toLowerCase() ===
        name.toLowerCase(),
    );
    if (duplicate) {
      if (duplicate.status === "active") {
        setFarmerId(duplicate.id);
        setFarmerSearch("");
        setFarmerDropdownOpen(false);
        setQuickRegisterOpen(false);
        setError("");
      } else {
        setError(
          "This farmer is inactive. Reactivate them in Farmer Management.",
        );
      }
      return;
    }
    registeringRef.current = true;
    setRegistering(true);
    onBusyChange?.(true);
    setError("");
    try {
      const id = await createFarmer({
        farmerName: name,
        contactNumber: quickContact,
        location: quickLocation,
      });
      setFarmerId(id);
      setFarmerSearch("");
      setFarmerDropdownOpen(false);
      setQuickName("");
      setQuickContact("");
      setQuickLocation("");
      setQuickRegisterOpen(false);
      Alert.alert(
        "Farmer registered",
        "The new farmer is selected for this purchase.",
      );
    } catch (caught: unknown) {
      setError(
        caught instanceof Error ? caught.message : "Unable to register farmer.",
      );
    } finally {
      registeringRef.current = false;
      setRegistering(false);
      onBusyChange?.(false);
    }
  }
  function validatedPurchaseLines(): CocoonPurchaseLineInput[] | null {
    if (!selectedFarmer) {
      setError("Select an active registered farmer first.");
      return null;
    }
    if (farmersLoading || farmersError) {
      setError("Unable to verify the selected farmer.");
      return null;
    }
    const ids = new Set<string>();
    const lines: CocoonPurchaseLineInput[] = [];
    for (let i = 0; i < purchaseLines.length; i++) {
      const line = purchaseLines[i];
      const batchId = line.batchId.trim().toUpperCase();
      const storageLocation = line.storageLocation.trim();
      const quantityKg = Number(line.quantity);
      if (!/^[A-Z0-9-]{3,40}$/.test(batchId)) {
        setError(`Line ${i + 1}: Enter a valid new batch ID.`);
        return null;
      }
      if (
        ids.has(batchId) ||
        inventory.some((item) => item.batchId.toUpperCase() === batchId)
      ) {
        setError(`Line ${i + 1}: Batch ID already used or registered.`);
        return null;
      }
      ids.add(batchId);
      if (!storageLocation || storageLocation.length > 100) {
        setError(
          `Line ${i + 1}: Enter a storage location (up to 100 characters).`,
        );
        return null;
      }
      if (
        !/^\d+(\.\d{1,3})?$/.test(line.quantity.trim()) ||
        !Number.isFinite(quantityKg) ||
        quantityKg < 0.001 ||
        quantityKg > 100000000
      ) {
        setError(
          `Line ${i + 1}: Enter a quantity with up to three decimal places.`,
        );
        return null;
      }
      lines.push({
        batchId,
        storageLocation,
        classification: line.classification,
        silkwormCode: line.silkwormCode,
        quantityKg,
      });
    }
    return lines;
  }
  async function saveFarmerPurchase(lines: CocoonPurchaseLineInput[]) {
    if (savingRef.current || !selectedFarmer) {
      return;
    }
    savingRef.current = true;
    setSaving(true);
    onBusyChange?.(true);
    setError("");
    let recorded = false;
    try {
      await recordCocoonPurchase({
        requestId: purchaseRequestId.current,
        farmerId: selectedFarmer.id,
        purchaseDate: purchaseDate.trim(),
        lines,
      });
      purchaseRequestId.current = newPurchaseRequestId();
      nextLineId.current = 1;
      setPurchaseLines([freshLine(0)]);
      setFarmerId("");
      setFarmerSearch("");
      setPurchaseDate(todayInPhilippines());
      recorded = true;
      Alert.alert(
        "Purchase recorded",
        "Cocoon inventory and linked Stock-In movements were saved.",
      );
    } catch (caught: unknown) {
      console.error("Farmer purchase save error:", caught);
      const message =
        caught instanceof Error ? caught.message : "Unable to save purchase.";
      setError(
        message.includes("permission")
          ? "Permission denied. Verify the farmer-purchase Firestore rules and transaction."
          : message,
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
      onBusyChange?.(false);
    }
    if (recorded) onRecorded?.();
  }
  function confirmFarmerPurchase() {
    if (savingRef.current || saving || registering || quickRegisterOpen) {
      return;
    }
    setError("");
    const lines = validatedPurchaseLines();
    if (!lines) return;
    const total = (
      lines.reduce((sum, line) => sum + Math.round(line.quantityKg * 1000), 0) /
      1000
    ).toFixed(3);
    Alert.alert(
      "Confirm farmer purchase",
      `Farmer: ${selectedFarmer!.farmerName}\n` +
        `Date: ${purchaseDate}\n` +
        `Lines: ${lines.length}\n` +
        `Total: ${total} kg\n\n` +
        "New Cocoon batches and linked Stock-In records will be created. Save?",
      [
        {
          text: "Cancel",
          style: "cancel",
        },
        {
          text: "Confirm",
          onPress: () => void saveFarmerPurchase(lines),
        },
      ],
    );
  }
  // ==========================================
  // GENERAL STOCK MOVEMENT
  // ==========================================
  const isNewBatch = direction === "IN" && batchMode === "new";

  useEffect(() => {
    if (!isNewBatch || manualNewBatchId) return;
    let cancelled = false;
    setNewBatchIdLoading(true);
    setNewBatchId("");
    void suggestBatchIds(newProduct, 1, inventory, skippedNewBatchIds)
      .then(([suggestion]) => {
        if (!cancelled) {
          setNewBatchId(suggestion);
          setError("");
        }
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setError(
            caught instanceof Error
              ? caught.message
              : "Unable to suggest a batch ID.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setNewBatchIdLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isNewBatch, manualNewBatchId, newProduct, inventory, skippedNewBatchIds]);

  const selectedBatch = inventory.find((item) => item.id === selectedId);
  const filteredBatches = useMemo(() => {
    const keyword = batchSearch.trim().toLowerCase();
    return inventory.filter((item) =>
      [item.batchId, item.product, item.storageLocation].some((value) =>
        value.toLowerCase().includes(keyword),
      ),
    );
  }, [inventory, batchSearch]);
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
      if (newProduct === "Cocoon") {
        // Check classification separately.
        if (!newClassification) {
          setError(
            "Please select a Cocoon classification (Class AA, A, B, or C).",
          );
          return null;
        }
        // Check Silkworm Code separately.
        if (!newSilkwormCode) {
          setError("Please select a Silkworm Code (SW101–SW116).");
          return null;
        }
      }
    } else if (!selectedBatch) {
      setError("Please select an inventory batch.");
      return null;
    } else if (
      direction === "IN" &&
      selectedBatch.product === "Cocoon" &&
      (!selectedBatch.classification || !selectedBatch.silkwormCode)
    ) {
      setError(
        "This Cocoon batch has no verified classification or Silkworm Code in Inventory. " +
          "Use a new batch or verify its source before receiving more stock.",
      );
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
    if (savingRef.current || (!isNewBatch && !selectedBatch)) {
      return;
    }
    savingRef.current = true;
    setSaving(true);
    onBusyChange?.(true);
    setError("");
    let recorded = false;
    try {
      if (isNewBatch) {
        await recordNewBatchStockIn({
          batchId: newBatchId,
          product: newProduct,
          storageLocation: newLocation,
          quantityKg: validatedQuantity,
          reason: reason.trim(),
          ...(newProduct === "Cocoon"
            ? {
                classification: newClassification as CocoonClassification,
                silkwormCode: newSilkwormCode as InventorySilkwormCode,
              }
            : {}),
        });
        setBatchMode("existing");
        setSelectedId("");
        setNewBatchId("");
        setNewLocation("");
        setNewClassification("");
        setNewSilkwormCode("");
      } else {
        await recordStockMovement({
          inventoryId: selectedBatch!.id,
          direction,
          quantityKg: validatedQuantity,
          reason: reason.trim(),
        });
      }
      setQuantity("");
      setReason("");
      recorded = true;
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
      onBusyChange?.(false);
    }
    if (recorded) onRecorded?.();
  }
  function confirmMovement() {
    if (savingRef.current || saving || (isNewBatch && newBatchIdLoading)) {
      return;
    }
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
        (direction === "IN" &&
        (isNewBatch ? newProduct : selectedBatch!.product) === "Cocoon"
          ? `Class: ${
              isNewBatch ? newClassification : selectedBatch!.classification
            }\n` +
            `Silkworm Code: ${
              isNewBatch ? newSilkwormCode : selectedBatch!.silkwormCode
            }\n`
          : "") +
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
          onPress: () => void saveMovement(validatedQuantity),
        },
      ],
    );
  }
  return (
    <View>
      <Surface style={styles.form}>
        {/* Production-style form heading. Selection and save logic are unchanged. */}
        <View style={styles.formIntro}>
          <View style={styles.formIntroIcon}>
            <Ionicons
              name={
                isFarmerPurchase ? "leaf-outline" : "swap-horizontal-outline"
              }
              size={23}
              color={colors.primary}
            />
          </View>
          <View style={styles.formIntroHeading}>
            <SectionHeading
              title={
                isFarmerPurchase
                  ? "Record farmer purchase"
                  : "Record stock movement"
              }
              caption={
                isFarmerPurchase
                  ? "Receive purchased cocoons from a registered farmer"
                  : "Record general incoming or outgoing stock"
              }
            />
          </View>
        </View>
        {/* One unified movement type and Stock-In source selection. */}
        <BodyText
          size={12}
          weight="semibold"
          tone={colors.text}
          style={styles.label}
        >
          Movement type *
        </BodyText>
        <View style={styles.directionRow}>
          {(["IN", "OUT"] as const).map((option) => (
            <Pressable
              key={option}
              disabled={saving || registering}
              accessibilityRole="button"
              accessibilityState={{ selected: direction === option }}
              onPress={() => {
                setDirection(option);
                if (option === "OUT") setStockInSource("general");
                setError("");
              }}
              style={[
                styles.directionButton,
                direction === option && styles.activeButton,
              ]}
            >
              <Ionicons
                name={
                  option === "IN"
                    ? "arrow-down-circle-outline"
                    : "arrow-up-circle-outline"
                }
                size={19}
                color={direction === option ? colors.surface : colors.secondary}
              />
              <BodyText
                size={13}
                weight="semibold"
                tone={direction === option ? colors.surface : colors.secondary}
              >
                {option === "IN" ? "Stock-In" : "Stock-Out"}
              </BodyText>
            </Pressable>
          ))}
        </View>
        {direction === "IN" && (
          <>
            <BodyText
              size={12}
              weight="semibold"
              tone={colors.text}
              style={styles.label}
            >
              Stock-In source *
            </BodyText>
            <View style={styles.batchModeRow}>
              {(["general", "farmer"] as const).map((option) => (
                <Pressable
                  key={option}
                  disabled={saving || registering}
                  accessibilityRole="button"
                  accessibilityState={{ selected: stockInSource === option }}
                  onPress={() => {
                    setStockInSource(option);
                    setError("");
                  }}
                  style={[
                    styles.batchModeButton,
                    stockInSource === option && styles.activeButton,
                  ]}
                >
                  <BodyText
                    size={12}
                    weight="semibold"
                    tone={
                      stockInSource === option
                        ? colors.surface
                        : colors.secondary
                    }
                  >
                    {option === "general"
                      ? "General Stock-In"
                      : "Farmer Purchase"}
                  </BodyText>
                </Pressable>
              ))}
            </View>
          </>
        )}
        {!isFarmerPurchase && (
          <>
            <BodyText size={12} tone={colors.muted} style={styles.movementHint}>
              {direction === "IN"
                ? "For non-purchase receipts. Purchased cocoons: choose Farmer Purchase for linked Stock-In."
                : "For stock used, processed, transferred, distributed, or released."}
            </BodyText>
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
                          batchMode === option
                            ? colors.surface
                            : colors.secondary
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
                      {inventory.length === 0
                        ? "No inventory batches. Choose New batch for Stock-In."
                        : "No matching batches"}
                    </BodyText>
                  )}
                </ScrollView>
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
                      {selectedBatch.product}
                      {" · "}
                      {selectedBatch.storageLocation}
                      {selectedBatch.isDemo ? " · Sample" : ""}
                    </BodyText>
                    {selectedBatch.product === "Cocoon" && (
                      <>
                        <BodyText
                          size={12}
                          weight="semibold"
                          tone={colors.primary}
                          style={styles.cocoonMetadata}
                        >
                          Classification:{" "}
                          {selectedBatch.classification
                            ? `Class ${selectedBatch.classification}`
                            : "Not recorded"}
                        </BodyText>
                        <BodyText
                          size={12}
                          weight="semibold"
                          tone={colors.primary}
                          style={styles.cocoonMetadata}
                        >
                          Silkworm Code:{" "}
                          {selectedBatch.silkwormCode ?? "Not recorded"}
                        </BodyText>
                        {direction === "IN" &&
                          (!selectedBatch.classification ||
                            !selectedBatch.silkwormCode) && (
                            <BodyText
                              size={11}
                              tone={colors.danger}
                              style={styles.cocoonMetadata}
                            >
                              This batch cannot receive general Stock-In until
                              its attributes are verified.
                            </BodyText>
                          )}
                      </>
                    )}
                  </View>
                )}
              </>
            ) : (
              <>
                <BodyText
                  size={12}
                  tone={colors.muted}
                  style={styles.newBatchHint}
                >
                  New batch creates Inventory and linked Stock-In, not
                  Production.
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
                  onChangeText={(value) => {
                    setNewBatchId(value);
                    setError("");
                  }}
                  placeholder={
                    newBatchIdLoading ? "Generating batch ID..." : "Batch ID"
                  }
                  placeholderTextColor="#9BA79D"
                  autoCapitalize="characters"
                  autoCorrect={false}
                  maxLength={40}
                  editable={!saving && manualNewBatchId}
                />
                <Pressable
                  disabled={saving}
                  accessibilityRole="button"
                  onPress={() => {
                    if (manualNewBatchId) {
                      setManualNewBatchId(false);
                      setSkippedNewBatchIds((ids) =>
                        [...ids, newBatchId.trim()].filter(Boolean),
                      );
                    } else {
                      setManualNewBatchId(true);
                    }
                    setError("");
                  }}
                  style={styles.batchIdOption}
                >
                  <Ionicons
                    name={
                      manualNewBatchId ? "refresh-outline" : "create-outline"
                    }
                    size={17}
                    color={colors.secondary}
                  />
                  <BodyText size={12} weight="semibold" tone={colors.secondary}>
                    {manualNewBatchId
                      ? "Use automatic ID"
                      : "Enter batch ID manually"}
                  </BodyText>
                </Pressable>
                {!manualNewBatchId && (
                  <Pressable
                    accessibilityRole="button"
                    disabled={saving || newBatchIdLoading}
                    style={styles.batchIdOption}
                    onPress={() =>
                      setSkippedNewBatchIds((ids) =>
                        [...ids, newBatchId.trim()].filter(Boolean),
                      )
                    }
                  >
                    <Ionicons
                      name="refresh-outline"
                      size={17}
                      color={colors.secondary}
                    />
                    <BodyText size={12} tone={colors.secondary}>
                      {newBatchIdLoading
                        ? "Checking available IDs..."
                        : "Refresh suggested ID"}
                    </BodyText>
                  </Pressable>
                )}
                <BodyText
                  size={11}
                  tone={colors.muted}
                  style={styles.newBatchHint}
                >
                  Suggested IDs are checked against the registry; final
                  uniqueness is verified when saved.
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
                      onPress={() => {
                        setNewProduct(option);
                        setNewClassification("");
                        setNewSilkwormCode("");
                        setError("");
                      }}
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
                          newProduct === option
                            ? colors.surface
                            : colors.secondary
                        }
                      >
                        {option}
                      </BodyText>
                    </Pressable>
                  ))}
                </View>
                {/* Cocoon-only fields grouped visually like Production Form. */}
                {newProduct === "Cocoon" && (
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
                    <View style={styles.classificationRow}>
                      {COCOON_CLASSIFICATIONS.map((option) => {
                        const selected = newClassification === option;
                        return (
                          <Pressable
                            key={option}
                            disabled={saving}
                            onPress={() => setNewClassification(option)}
                            accessibilityRole="button"
                            accessibilityState={{
                              selected,
                            }}
                            style={[
                              styles.classificationButton,
                              selected && styles.activeButton,
                            ]}
                          >
                            <BodyText
                              size={12}
                              weight="semibold"
                              tone={
                                selected ? colors.surface : colors.secondary
                              }
                            >
                              Class {option}
                            </BodyText>
                          </Pressable>
                        );
                      })}
                    </View>
                    {newClassification !== "" && (
                      <View style={styles.selectionHint}>
                        <Ionicons
                          name="checkmark-circle-outline"
                          size={16}
                          color={colors.secondary}
                        />
                        <BodyText size={11} tone={colors.secondary}>
                          Selected: Class {newClassification}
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
                      contentContainerStyle={styles.batchRow}
                    >
                      {SILKWORM_CODES.map((option) => {
                        const selected = newSilkwormCode === option;
                        return (
                          <Pressable
                            key={option}
                            disabled={saving}
                            onPress={() => setNewSilkwormCode(option)}
                            accessibilityRole="button"
                            accessibilityState={{
                              selected,
                            }}
                            style={[
                              styles.codeButton,
                              selected && styles.selectedBatch,
                            ]}
                          >
                            <BodyText
                              size={12}
                              weight="semibold"
                              tone={
                                selected ? colors.surface : colors.secondary
                              }
                            >
                              {option}
                            </BodyText>
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                    {newSilkwormCode !== "" && (
                      <View style={styles.selectionHint}>
                        <Ionicons
                          name="checkmark-circle-outline"
                          size={16}
                          color={colors.secondary}
                        />
                        <BodyText size={11} tone={colors.secondary}>
                          Selected: {newSilkwormCode}
                        </BodyText>
                      </View>
                    )}
                  </View>
                )}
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
                  ? "Example: Other supplies received"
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
                Provide a reason for general Stock-In. Do not Stock-In
                quantities already saved through Add Production.
              </BodyText>
            )}
          </>
        )}
        {/* FARMER PURCHASE FIELDS — PRESERVED */}
        {isFarmerPurchase && (
          <View style={styles.purchaseSection}>
            <View style={styles.purchaseHeadingRow}>
              <View style={styles.purchaseHeadingIcon}>
                <Ionicons
                  name="people-outline"
                  size={18}
                  color={colors.primary}
                />
              </View>
              <BodyText size={14} weight="bold" tone={colors.primary}>
                Farmer purchase details
              </BodyText>
            </View>
            <BodyText size={12} tone={colors.muted} style={styles.purchaseHint}>
              Each line creates a new traceable Cocoon batch and linked
              Stock-In. Farmer purchases into existing batches are not enabled
              yet.
            </BodyText>
            <BodyText
              size={12}
              weight="semibold"
              tone={colors.text}
              style={styles.label}
            >
              Select farmer *
            </BodyText>
            {/* Collapsed picker keeps a large farmer directory off the main form. */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                selectedFarmer
                  ? `Change selected farmer ${selectedFarmer.farmerName}`
                  : "Choose a registered farmer"
              }
              accessibilityState={{ expanded: farmerDropdownOpen }}
              disabled={saving || registering}
              onPress={() => {
                setFarmerDropdownOpen((open) => !open);
                setFarmerSearch("");
                setError("");
              }}
              style={styles.farmerPickerButton}
            >
              <View style={styles.farmerPickerText}>
                <BodyText
                  size={13}
                  weight="semibold"
                  tone={selectedFarmer ? colors.primary : colors.muted}
                >
                  {selectedFarmer?.farmerName ?? "Select farmer name"}
                </BodyText>
                {selectedFarmer && (
                  <BodyText
                    size={10}
                    tone={colors.muted}
                    style={styles.farmerPickerCaption}
                  >
                    ID: {selectedFarmer.id}
                  </BodyText>
                )}
              </View>
              <Ionicons
                name={
                  farmerDropdownOpen
                    ? "chevron-up-outline"
                    : "chevron-down-outline"
                }
                size={19}
                color={colors.secondary}
              />
            </Pressable>

            {farmerDropdownOpen && (
              <View style={styles.farmerDropdown}>
                <View style={styles.farmerDropdownSearch}>
                  <Ionicons
                    name="search-outline"
                    size={18}
                    color={colors.muted}
                  />
                  <TextInput
                    style={styles.farmerDropdownInput}
                    value={farmerSearch}
                    onChangeText={setFarmerSearch}
                    placeholder="Search name, Farmer ID, or location"
                    placeholderTextColor="#9BA79D"
                    autoCorrect={false}
                    editable={!saving && !registering}
                  />
                </View>

                {farmersLoading && (
                  <ActivityIndicator
                    color={colors.primary}
                    style={styles.inlineLoading}
                  />
                )}
                {farmersError !== "" && (
                  <BodyText
                    size={12}
                    tone={colors.danger}
                    style={styles.farmerDropdownMessage}
                  >
                    {farmersError}
                  </BodyText>
                )}

                {!farmersLoading && !farmersError && (
                  <>
                    <ScrollView
                      nestedScrollEnabled
                      keyboardShouldPersistTaps="handled"
                      style={styles.farmerDropdownList}
                    >
                      {matchingFarmers.slice(0, 20).map((farmer) => (
                        <Pressable
                          key={farmer.id}
                          accessibilityRole="button"
                          accessibilityState={{
                            selected: farmer.id === farmerId,
                          }}
                          disabled={saving || registering}
                          onPress={() => {
                            // Keep original unique Farmer ID for purchase and analytics.
                            setFarmerId(farmer.id);
                            setFarmerSearch("");
                            setFarmerDropdownOpen(false);
                            setError("");
                          }}
                          style={[
                            styles.farmerOption,
                            farmer.id === farmerId &&
                              styles.farmerOptionSelected,
                          ]}
                        >
                          <View style={styles.farmerOptionText}>
                            <BodyText
                              size={12}
                              weight="semibold"
                              tone={colors.primary}
                            >
                              {farmer.farmerName}
                            </BodyText>
                            <BodyText size={10} tone={colors.muted}>
                              {farmer.location ? `${farmer.location} · ` : ""}
                              ID: {farmer.id}
                            </BodyText>
                          </View>
                          {farmer.id === farmerId && (
                            <Ionicons
                              name="checkmark-circle-outline"
                              size={19}
                              color={colors.secondary}
                            />
                          )}
                        </Pressable>
                      ))}
                    </ScrollView>
                    {matchingFarmers.length === 0 && (
                      <BodyText
                        size={12}
                        tone={colors.muted}
                        style={styles.farmerDropdownMessage}
                      >
                        No matching active farmers. Try another name or ID.
                      </BodyText>
                    )}
                    {matchingFarmers.length > 20 && (
                      <BodyText
                        size={11}
                        tone={colors.muted}
                        style={styles.farmerDropdownMessage}
                      >
                        Showing 20 of {matchingFarmers.length} matches. Type a
                        name or Farmer ID to narrow the list.
                      </BodyText>
                    )}
                  </>
                )}
              </View>
            )}
            {farmersError !== "" && !farmerDropdownOpen && (
              <BodyText size={12} tone={colors.danger}>
                {farmersError}
              </BodyText>
            )}
            {selectedFarmer && (
              <View style={styles.selectedInfo}>
                <BodyText size={12} weight="semibold" tone={colors.primary}>
                  Selected: {selectedFarmer.farmerName}
                </BodyText>
                <BodyText size={11} tone={colors.muted}>
                  Farmer ID: {selectedFarmer.id}
                </BodyText>
              </View>
            )}
            <Pressable
              accessibilityRole="button"
              disabled={saving || registering}
              onPress={() => {
                setQuickRegisterOpen((value) => !value);
                setError("");
              }}
              style={styles.outlineButton}
            >
              <Ionicons
                name="person-add-outline"
                size={18}
                color={colors.secondary}
              />
              <BodyText size={12} weight="semibold" tone={colors.secondary}>
                {quickRegisterOpen
                  ? "Cancel new farmer"
                  : "+ Register New Farmer"}
              </BodyText>
            </Pressable>
            {quickRegisterOpen && (
              <View style={styles.quickRegisterCard}>
                <BodyText size={13} weight="bold" tone={colors.primary}>
                  Quick farmer registration
                </BodyText>
                <BodyText
                  size={11}
                  tone={colors.muted}
                  style={styles.purchaseHint}
                >
                  Check the farmer list first to avoid duplicate registrations.
                </BodyText>
                <BodyText
                  size={12}
                  weight="semibold"
                  tone={colors.text}
                  style={styles.label}
                >
                  Farmer name *
                </BodyText>
                <TextInput
                  style={styles.input}
                  value={quickName}
                  onChangeText={setQuickName}
                  placeholder="Full name"
                  placeholderTextColor="#9BA79D"
                  autoCapitalize="words"
                  maxLength={80}
                  editable={!registering}
                />
                <BodyText
                  size={12}
                  weight="semibold"
                  tone={colors.text}
                  style={styles.label}
                >
                  Contact number (optional)
                </BodyText>
                <TextInput
                  style={styles.input}
                  value={quickContact}
                  onChangeText={setQuickContact}
                  placeholder="Contact number"
                  placeholderTextColor="#9BA79D"
                  keyboardType="phone-pad"
                  maxLength={30}
                  editable={!registering}
                />
                <BodyText
                  size={12}
                  weight="semibold"
                  tone={colors.text}
                  style={styles.label}
                >
                  Location (optional)
                </BodyText>
                <TextInput
                  style={styles.input}
                  value={quickLocation}
                  onChangeText={setQuickLocation}
                  placeholder="Barangay / municipality"
                  placeholderTextColor="#9BA79D"
                  maxLength={160}
                  editable={!registering}
                />
                <Pressable
                  onPress={() => void registerQuickFarmer()}
                  disabled={
                    saving || registering || farmersLoading || !!farmersError
                  }
                  accessibilityRole="button"
                  style={[
                    styles.quickSaveButton,
                    (registering || farmersLoading) && styles.disabledButton,
                  ]}
                >
                  {registering ? (
                    <ActivityIndicator color={colors.surface} />
                  ) : (
                    <BodyText size={13} weight="bold" tone={colors.surface}>
                      Save and select farmer
                    </BodyText>
                  )}
                </Pressable>
              </View>
            )}
            <BodyText
              size={12}
              weight="semibold"
              tone={colors.text}
              style={styles.label}
            >
              Purchase date (YYYY-MM-DD) *
            </BodyText>
            <TextInput
              style={styles.input}
              value={purchaseDate}
              onChangeText={setPurchaseDate}
              editable={!saving}
              maxLength={10}
              placeholder="YYYY-MM-DD"
              placeholderTextColor="#9BA79D"
            />
            {purchaseLines.map((line, index) => (
              <View key={line.id} style={styles.purchaseLineCard}>
                <View style={styles.purchaseLineHeader}>
                  <BodyText size={13} weight="bold" tone={colors.primary}>
                    Purchase line {index + 1}
                  </BodyText>
                  {purchaseLines.length > 1 && (
                    <Pressable
                      disabled={saving}
                      onPress={() => removePurchaseLine(line.id)}
                      accessibilityRole="button"
                      style={styles.removeButton}
                    >
                      <Ionicons
                        name="trash-outline"
                        size={16}
                        color={colors.danger}
                      />
                      <BodyText size={11} tone={colors.danger}>
                        Remove
                      </BodyText>
                    </Pressable>
                  )}
                </View>
                <BodyText
                  size={12}
                  weight="semibold"
                  tone={colors.text}
                  style={styles.label}
                >
                  New Cocoon batch ID *
                </BodyText>
                <TextInput
                  style={styles.input}
                  value={line.batchId}
                  onChangeText={(value) =>
                    changeLine(line.id, { batchId: value })
                  }
                  placeholder="Generating batch ID..."
                  placeholderTextColor="#9BA79D"
                  autoCapitalize="characters"
                  autoCorrect={false}
                  maxLength={40}
                  editable={!saving && line.manualBatchId}
                />
                <Pressable
                  disabled={saving}
                  accessibilityRole="button"
                  style={styles.batchIdOption}
                  onPress={() =>
                    changeLine(line.id, {
                      manualBatchId: !line.manualBatchId,
                      batchId: line.manualBatchId ? "" : line.batchId,
                    })
                  }
                >
                  <Ionicons
                    name={
                      line.manualBatchId ? "refresh-outline" : "create-outline"
                    }
                    size={17}
                    color={colors.secondary}
                  />
                  <BodyText size={12} weight="semibold" tone={colors.secondary}>
                    {line.manualBatchId
                      ? "Use automatic ID"
                      : "Enter batch ID manually"}
                  </BodyText>
                </Pressable>
                {!line.manualBatchId && (
                  <Pressable
                    disabled={saving}
                    accessibilityRole="button"
                    style={styles.batchIdOption}
                    onPress={() => {
                      setSkippedPurchaseBatchIds((ids) =>
                        [...ids, line.batchId.trim()].filter(Boolean),
                      );
                      changeLine(line.id, { batchId: "" });
                    }}
                  >
                    <Ionicons
                      name="refresh-outline"
                      size={17}
                      color={colors.secondary}
                    />
                    <BodyText size={12} tone={colors.secondary}>
                      Refresh suggested ID
                    </BodyText>
                  </Pressable>
                )}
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
                  value={line.storageLocation}
                  onChangeText={(value) =>
                    changeLine(line.id, {
                      storageLocation: value,
                    })
                  }
                  placeholder="Example: Storage A"
                  placeholderTextColor="#9BA79D"
                  maxLength={100}
                  editable={!saving}
                />
                <BodyText
                  size={12}
                  weight="semibold"
                  tone={colors.text}
                  style={styles.label}
                >
                  Cocoon classification *
                </BodyText>
                <View style={styles.classificationRow}>
                  {classifications.map((classification) => (
                    <Pressable
                      key={classification}
                      disabled={saving}
                      accessibilityRole="button"
                      accessibilityState={{
                        selected: line.classification === classification,
                      }}
                      onPress={() => changeLine(line.id, { classification })}
                      style={[
                        styles.classificationButton,
                        line.classification === classification &&
                          styles.activeButton,
                      ]}
                    >
                      <BodyText
                        size={12}
                        weight="semibold"
                        tone={
                          line.classification === classification
                            ? colors.surface
                            : colors.secondary
                        }
                      >
                        {`Class ${classification}`}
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
                  Silkworm Code *
                </BodyText>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                  style={styles.batchScroll}
                  contentContainerStyle={styles.batchRow}
                >
                  {silkwormCodes.map((silkwormCode) => (
                    <Pressable
                      key={silkwormCode}
                      disabled={saving}
                      accessibilityRole="button"
                      accessibilityState={{
                        selected: line.silkwormCode === silkwormCode,
                      }}
                      onPress={() => changeLine(line.id, { silkwormCode })}
                      style={[
                        styles.codeButton,
                        line.silkwormCode === silkwormCode &&
                          styles.selectedBatch,
                      ]}
                    >
                      <BodyText
                        size={12}
                        weight="semibold"
                        tone={
                          line.silkwormCode === silkwormCode
                            ? colors.surface
                            : colors.secondary
                        }
                      >
                        {silkwormCode}
                      </BodyText>
                    </Pressable>
                  ))}
                </ScrollView>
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
                  value={line.quantity}
                  onChangeText={(value) =>
                    changeLine(line.id, { quantity: value })
                  }
                  placeholder="Example: 5.000"
                  placeholderTextColor="#9BA79D"
                  keyboardType="decimal-pad"
                  editable={!saving}
                />
              </View>
            ))}
            {purchaseLines.length < 3 && (
              <Pressable
                onPress={addPurchaseLine}
                disabled={saving}
                accessibilityRole="button"
                style={styles.outlineButton}
              >
                <Ionicons
                  name="add-circle-outline"
                  size={18}
                  color={colors.secondary}
                />
                <BodyText size={12} weight="semibold" tone={colors.secondary}>
                  Add another purchase line
                </BodyText>
              </Pressable>
            )}
            <View style={styles.preview}>
              <BodyText size={12} tone={colors.secondary}>
                Total Cocoon Stock-In
              </BodyText>
              <BodyText
                size={19}
                weight="bold"
                tone={colors.primary}
                style={styles.previewValue}
              >
                {purchaseTotalKg.toFixed(3)} kg
              </BodyText>
              <BodyText size={11} tone={colors.muted}>
                One new Cocoon batch and Stock-In movement per line; no
                production record.
              </BodyText>
            </View>
          </View>
        )}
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
          onPress={isFarmerPurchase ? confirmFarmerPurchase : confirmMovement}
          disabled={
            saving ||
            registering ||
            (!isFarmerPurchase && !isNewBatch && inventory.length === 0)
          }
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
                {isFarmerPurchase
                  ? "Record Farmer Purchase"
                  : direction === "IN"
                    ? "Record Stock-In"
                    : "Record Stock-Out"}
              </BodyText>
            </>
          )}
        </Pressable>
      </Surface>
    </View>
  );
}
// ==========================================
// STYLES
// ==========================================
const styles = StyleSheet.create({
  batchIdOption: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    alignSelf: "flex-start",
    paddingVertical: 7,
    paddingHorizontal: 10,
    marginBottom: 3,
    borderRadius: 9,
    backgroundColor: "#F2F7F1",
  },
  form: {
    padding: 16,
    marginTop: 0,
    backgroundColor: colors.surface,
    borderColor: "#DEE7DE",
    borderRadius: radius.large,
    shadowColor: colors.primary,
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  // Appearance-only controls shared by Stock-In, Stock-Out, and Farmer Purchase.
  formIntro: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    marginBottom: 16,
  },
  formIntroIcon: {
    width: 40,
    height: 40,
    borderRadius: 13,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: colors.primarySoft,
  },
  formIntroHeading: {
    flex: 1,
    minWidth: 0,
    marginBottom: -13,
  },
  formEyebrow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingBottom: 13,
    marginBottom: 17,
  },
  eyebrowRule: {
    width: 4,
    height: 17,
    backgroundColor: "#5B8B61",
    borderRadius: 4,
  },
  movementHint: {
    marginTop: -2,
    marginBottom: 12,
    paddingHorizontal: 10,
    paddingVertical: 7,
    backgroundColor: "#F2F6F0",
    borderLeftWidth: 3,
    borderLeftColor: "#A8C5A7",
    borderRadius: 11,
    lineHeight: 17,
  },
  batchModeRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 14,
  },
  batchModeButton: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
    borderRadius: 11,
    backgroundColor: "#FBFCFA",
    borderColor: "#DAE4D9",
    borderWidth: 1,
  },
  newBatchHint: {
    marginBottom: 12,
    lineHeight: 17,
    paddingHorizontal: 9,
    paddingVertical: 7,
    backgroundColor: "#F2F7F1",
    borderRadius: 10,
  },
  newBatchSpacer: {
    height: 12,
  },
  reasonHint: {
    marginTop: 9,
    lineHeight: 17,
  },
  label: {
    marginBottom: 7,
  },
  directionRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 14,
  },
  directionButton: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 44,
    borderRadius: 11,
    backgroundColor: "#FBFCFA",
    borderWidth: 1,
    borderColor: "#DAE4D9",
  },
  activeButton: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  input: {
    minHeight: 49,
    borderWidth: 1,
    borderColor: "#D7E1D7",
    borderRadius: 11,
    backgroundColor: "#FCFDFB",
    paddingHorizontal: 14,
    color: colors.text,
    fontFamily: fonts.regular,
    fontSize: 13,
  },
  batchScroll: {
    marginTop: 6,
    marginBottom: 15,
  },
  batchRow: {
    flexDirection: "row",
    gap: 7,
    paddingRight: 8,
  },
  batchButton: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    minWidth: 116,
    borderWidth: 1,
    borderColor: "#DCE6DB",
    borderRadius: 13,
    backgroundColor: "#FCFDFC",
  },
  selectedBatch: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  batchCaption: {
    marginTop: 4,
  },
  selectedInfo: {
    backgroundColor: "#ECF4EB",
    borderWidth: 1,
    borderColor: "#D6E7D5",
    borderRadius: 14,
    padding: 12,
    marginBottom: 16,
  },
  currentStock: {
    marginVertical: 5,
  },
  cocoonMetadata: {
    marginTop: 7,
    lineHeight: 17,
  },
  preview: {
    backgroundColor: "#E7F1E6",
    borderWidth: 1,
    borderColor: "#CEDFCA",
    borderRadius: 16,
    padding: 12,
    marginTop: 10,
    marginBottom: 14,
  },
  previewValue: {
    marginTop: 5,
  },
  reasonInput: {
    height: 84,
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
    minHeight: 54,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 9,
    marginTop: 17,
    backgroundColor: colors.primary,
    borderRadius: 15,
    shadowColor: colors.primary,
    shadowOpacity: 0.2,
    shadowRadius: 7,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  disabledButton: {
    opacity: 0.6,
  },
  purchaseSection: {
    marginTop: 8,
    marginBottom: 12,
    paddingTop: 14,
    paddingHorizontal: 12,
    paddingBottom: 14,
    borderRadius: 14,
    backgroundColor: "#F2F6F0",
    borderColor: "#E1E9DF",
    borderWidth: 1,
  },
  purchaseHeadingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },
  purchaseHeadingIcon: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#E7F1E6",
    borderRadius: 11,
  },
  purchaseHint: {
    marginTop: 8,
    marginBottom: 12,
    lineHeight: 18,
  },
  outlineButton: {
    minHeight: 49,
    marginTop: 14,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: "#CCDCCB",
    backgroundColor: "#F8FBF7",
    borderRadius: 13,
    flexDirection: "row",
    gap: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  farmerPickerButton: {
    minHeight: 54,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderWidth: 1,
    borderColor: "#CADBCA",
    borderRadius: 13,
    backgroundColor: "#FCFDFC",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  farmerPickerText: {
    flex: 1,
  },
  farmerPickerCaption: {
    marginTop: 3,
  },
  farmerDropdown: {
    marginTop: 7,
    padding: 10,
    borderWidth: 1,
    borderColor: "#D5E2D4",
    borderRadius: 14,
    backgroundColor: colors.surface,
    shadowColor: "#1D4030",
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  farmerDropdownSearch: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: "#DCE6DB",
    backgroundColor: "#FAFCF9",
    borderRadius: 11,
    gap: 7,
  },
  farmerDropdownInput: {
    flex: 1,
    height: 44,
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.text,
  },
  farmerDropdownList: {
    maxHeight: 238,
    marginTop: 7,
  },
  farmerOption: {
    minHeight: 57,
    paddingVertical: 11,
    paddingHorizontal: 10,
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: "#E7EEE6",
    borderRadius: 9,
    gap: 10,
  },
  farmerOptionSelected: {
    backgroundColor: colors.primarySoft,
  },
  farmerOptionText: {
    flex: 1,
    gap: 3,
  },
  farmerDropdownMessage: {
    padding: 10,
    lineHeight: 18,
  },
  quickRegisterCard: {
    marginTop: 15,
    padding: 16,
    backgroundColor: "#F0F7EF",
    borderWidth: 1,
    borderColor: "#D9E7D8",
    borderRadius: 15,
  },
  quickSaveButton: {
    marginTop: 18,
    minHeight: 48,
    backgroundColor: colors.primary,
    borderRadius: 13,
    justifyContent: "center",
    alignItems: "center",
  },
  inlineLoading: {
    marginVertical: 12,
  },
  purchaseLineCard: {
    marginTop: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: "#D9E6D7",
    borderRadius: 15,
    backgroundColor: "#FBFDFB",
  },
  purchaseLineHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  removeButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  classificationRow: {
    flexDirection: "row",
    gap: 6,
    marginBottom: 9,
  },
  classificationButton: {
    flex: 1,
    minWidth: 0,
    minHeight: 43,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#D9E2D8",
    borderRadius: 10,
    backgroundColor: colors.surface,
  },
  codeButton: {
    paddingHorizontal: 13,
    minHeight: 43,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#D9E2D8",
    borderRadius: 10,
    backgroundColor: colors.surface,
  },
  cocoonSection: {
    marginBottom: 14,
    paddingTop: 12,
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
    marginBottom: 12,
  },
  selectionHint: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: -4,
    marginBottom: 14,
  },
});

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
  const [batchMode, setBatchMode] = useState<"existing" | "new">("existing");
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
  const matchingFarmers = activeFarmers.filter((farmer) =>
    [farmer.farmerName, farmer.id, farmer.location].some((value) =>
      value.toLowerCase().includes(farmerSearch.trim().toLowerCase()),
    ),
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
        setFarmerSearch(duplicate.farmerName);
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
      setFarmerSearch(name);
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
      <SectionHeading
        title={
          isFarmerPurchase ? "Record farmer purchase" : "Record stock movement"
        }
        caption={
          isFarmerPurchase
            ? "Receive purchased cocoons from a registered farmer"
            : "Record general incoming or outgoing stock"
        }
      />
      <Surface style={styles.form}>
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
                ? "Use General Stock-In for non-purchase receipts. Purchased cocoons must use Farmer Purchase, which automatically creates its linked Stock-In."
                : "Use Stock-Out for processed, transferred, distributed, or released stock."}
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
                  Register other incoming stock as a new batch. This creates
                  both the inventory balance and Stock-In history, without
                  adding production.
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
                {/* NEW: Class and Silkworm Code */}
                {newProduct === "Cocoon" && (
                  <>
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
                  </>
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
            <BodyText size={14} weight="bold" tone={colors.primary}>
              Farmer purchase details
            </BodyText>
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
            <TextInput
              style={styles.input}
              value={farmerSearch}
              onChangeText={(value) => {
                setFarmerSearch(value);
                setFarmerId("");
              }}
              placeholder="Search registered farmer"
              placeholderTextColor="#9BA79D"
              editable={!saving && !registering}
            />
            {farmersLoading && (
              <ActivityIndicator
                color={colors.primary}
                style={styles.inlineLoading}
              />
            )}
            {farmersError !== "" && (
              <BodyText size={12} tone={colors.danger}>
                {farmersError}
              </BodyText>
            )}
            {!farmersLoading && !farmersError && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                style={styles.batchScroll}
                contentContainerStyle={styles.batchRow}
              >
                {matchingFarmers.map((farmer) => (
                  <Pressable
                    key={farmer.id}
                    disabled={saving || registering}
                    accessibilityRole="button"
                    accessibilityState={{
                      selected: farmer.id === farmerId,
                    }}
                    onPress={() => {
                      setFarmerId(farmer.id);
                      setFarmerSearch(farmer.farmerName);
                      setError("");
                    }}
                    style={[
                      styles.batchButton,
                      farmer.id === farmerId && styles.selectedBatch,
                    ]}
                  >
                    <BodyText
                      size={12}
                      weight="bold"
                      tone={
                        farmer.id === farmerId ? colors.surface : colors.primary
                      }
                    >
                      {farmer.farmerName}
                    </BodyText>
                    <BodyText
                      size={10}
                      tone={
                        farmer.id === farmerId ? colors.surface : colors.muted
                      }
                    >
                      {farmer.id.slice(0, 8)}...
                    </BodyText>
                  </Pressable>
                ))}
                {matchingFarmers.length === 0 && (
                  <BodyText size={12} tone={colors.muted}>
                    No matching active farmers
                  </BodyText>
                )}
              </ScrollView>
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
    paddingVertical: 8,
    marginBottom: 5,
  },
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
  cocoonMetadata: {
    marginTop: 7,
    lineHeight: 17,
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
  purchaseSection: {
    marginTop: 2,
  },
  purchaseHint: {
    marginTop: 8,
    marginBottom: 15,
    lineHeight: 18,
  },
  outlineButton: {
    minHeight: 46,
    marginTop: 13,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: radius.small,
    flexDirection: "row",
    gap: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  quickRegisterCard: {
    marginTop: 13,
    padding: 14,
    backgroundColor: colors.primarySoft,
    borderRadius: radius.small,
  },
  quickSaveButton: {
    marginTop: 18,
    height: 46,
    backgroundColor: colors.primary,
    borderRadius: radius.small,
    justifyContent: "center",
    alignItems: "center",
  },
  inlineLoading: {
    marginVertical: 12,
  },
  purchaseLineCard: {
    marginTop: 20,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.small,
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
    flexWrap: "wrap",
    gap: 7,
  },
  classificationButton: {
    minHeight: 40,
    paddingHorizontal: 12,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.small,
    backgroundColor: colors.surface,
  },
  codeButton: {
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.small,
    backgroundColor: colors.surface,
  },
});

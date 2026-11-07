export type InventoryProduct = "Cocoon" | "Raw Silk";

export interface InventoryItem {
  id: string;
  batchId: string;
  product: InventoryProduct;
  quantityKg: number;
  storageLocation: string;
  lastUpdated: string;
}

// SAMPLE DATA ONLY
// These are illustrative records, not actual PTRI data.
// Database records will replace these during backend integration.

export const inventoryData: InventoryItem[] = [
  {
    id: "INV-001",
    batchId: "COC-001",
    product: "Cocoon",
    quantityKg: 120,
    storageLocation: "Storage A",
    lastUpdated: "November 4, 2026",
  },
  {
    id: "INV-002",
    batchId: "SILK-001",
    product: "Raw Silk",
    quantityKg: 35,
    storageLocation: "Storage B",
    lastUpdated: "November 4, 2026",
  },
  {
    id: "INV-003",
    batchId: "COC-002",
    product: "Cocoon",
    quantityKg: 85,
    storageLocation: "Storage A",
    lastUpdated: "November 3, 2026",
  },
  {
    id: "INV-004",
    batchId: "SILK-002",
    product: "Raw Silk",
    quantityKg: 20,
    storageLocation: "Storage B",
    lastUpdated: "November 2, 2026",
  },
];

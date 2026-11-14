import { router } from "expo-router";

import InventoryForm from "@/features/inventory/components/InventoryForm";

import {
  addInventory,
  type InventoryFormInput,
} from "@/features/inventory/inventoryService";

export default function AddInventoryScreen() {
  async function handleAdd(values: InventoryFormInput) {
    // Register opening stock already available at PTRI.
    // Do not use this for newly recorded production,
    // because Production updates Inventory automatically.
    const newId = await addInventory(values);

    // Open the newly registered inventory batch.
    router.replace({
      pathname: "/inventory/[id]",
      params: {
        id: newId,
      },
    });
  }

  return <InventoryForm mode="add" onSave={handleAdd} />;
}

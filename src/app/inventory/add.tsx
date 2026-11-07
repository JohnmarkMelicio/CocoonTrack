import { router } from "expo-router";

import InventoryForm from "@/features/inventory/components/InventoryForm";

import {
    addInventory,
    type InventoryFormInput,
} from "@/features/inventory/inventoryService";

export default function AddInventoryScreen() {
  async function handleAdd(values: InventoryFormInput) {
    // Save the new record to Cloud Firestore.
    const newId = await addInventory(values);

    // Open the newly created inventory record.
    router.replace({
      pathname: "/inventory/[id]",
      params: {
        id: newId,
      },
    });
  }

  return <InventoryForm mode="add" onSave={handleAdd} />;
}

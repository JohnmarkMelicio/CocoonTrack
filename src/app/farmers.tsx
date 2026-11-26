import { useEffect, useMemo, useRef, useState } from "react";

import {
    ActivityIndicator,
    Alert,
    Pressable,
    StyleSheet,
    TextInput,
    View,
} from "react-native";

import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";

import { BodyText, Page, Surface } from "@/components/ui/kit";
import { useAuth } from "@/features/auth/AuthProvider";

import {
    createFarmer,
    subscribeToFarmers,
    updateFarmer,
    type FarmerRecord,
    type FarmerStatus,
} from "@/features/farmers/farmerService";

import { subscribeToInventoryAdmin } from "@/features/inventory/inventoryService";
import { colors, fonts, radius } from "@/theme/tokens";

export default function FarmersScreen() {
  const { user } = useAuth();

  const [farmers, setFarmers] = useState<FarmerRecord[]>([]);
  const [loadingFarmers, setLoadingFarmers] = useState(true);
  const [farmerError, setFarmerError] = useState("");
  const [loadingPermission, setLoadingPermission] = useState(true);
  const [canManage, setCanManage] = useState(false);
  const [search, setSearch] = useState("");

  const [formVisible, setFormVisible] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [farmerName, setFarmerName] = useState("");
  const [contactNumber, setContactNumber] = useState("");
  const [location, setLocation] = useState("");
  const [status, setStatus] = useState<FarmerStatus>("active");
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  // ==========================================
  // LOAD REGISTERED FARMERS
  // ==========================================

  useEffect(() => {
    const unsubscribe = subscribeToFarmers(
      (records) => {
        setFarmers(records);
        setFarmerError("");
        setLoadingFarmers(false);
      },
      (error) => {
        console.error("Farmers subscription error:", error);
        setFarmerError("Unable to load registered farmers.");
        setLoadingFarmers(false);
      },
    );

    return () => unsubscribe();
  }, []);

  // ==========================================
  // CHECK ADMINISTRATOR PERMISSION
  // ==========================================

  useEffect(() => {
    setLoadingPermission(true);
    setCanManage(false);

    if (!user?.uid) {
      setLoadingPermission(false);
      return;
    }

    const unsubscribe = subscribeToInventoryAdmin(user.uid, (allowed) => {
      setCanManage(allowed);
      setLoadingPermission(false);
    });

    return () => unsubscribe();
  }, [user?.uid]);

  // ==========================================
  // SEARCH AND FILTER
  // ==========================================

  const filteredFarmers = useMemo(() => {
    const keyword = search.trim().toLowerCase();

    if (!keyword) return farmers;

    return farmers.filter((farmer) =>
      [
        farmer.farmerName,
        farmer.id,
        farmer.location,
        farmer.contactNumber,
      ].some((value) => value.toLowerCase().includes(keyword)),
    );
  }, [farmers, search]);

  // ==========================================
  // FORM HELPERS
  // ==========================================

  function resetForm() {
    setFormVisible(false);
    setEditingId(null);
    setFarmerName("");
    setContactNumber("");
    setLocation("");
    setStatus("active");
    setFormError("");
  }

  function startRegistration() {
    if (!canManage || savingRef.current) return;

    resetForm();
    setFormVisible(true);
  }

  function startEditing(farmer: FarmerRecord) {
    if (!canManage || savingRef.current) return;

    setEditingId(farmer.id);
    setFarmerName(farmer.farmerName);
    setContactNumber(farmer.contactNumber);
    setLocation(farmer.location);
    setStatus(farmer.status);
    setFormError("");
    setFormVisible(true);
  }

  // ==========================================
  // SAVE FARMER
  // ==========================================

  async function saveFarmer() {
    if (!canManage || savingRef.current) return;

    setFormError("");

    if (loadingFarmers || farmerError !== "") {
      setFormError("Registered farmers must load before saving.");
      return;
    }

    const normalizedName = farmerName.trim().replace(/\s+/g, " ");

    // Prevent obvious duplicate names in the current list.
    const duplicate = farmers.some(
      (farmer) =>
        farmer.id !== editingId &&
        farmer.farmerName.trim().replace(/\s+/g, " ").toLowerCase() ===
          normalizedName.toLowerCase(),
    );

    if (duplicate) {
      setFormError("A farmer with this name is already registered.");
      return;
    }

    savingRef.current = true;
    setSaving(true);

    try {
      const input = {
        farmerName,
        contactNumber,
        location,
      };

      if (editingId) {
        await updateFarmer(editingId, {
          ...input,
          status,
        });

        Alert.alert("Farmer updated", "The farmer information was saved.");
      } else {
        await createFarmer(input);

        Alert.alert("Farmer registered", "The farmer was added successfully.");
      }

      resetForm();
    } catch (error: unknown) {
      console.error("Farmer save error:", error);

      setFormError(
        error instanceof Error ? error.message : "Unable to save farmer.",
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  // ==========================================
  // UI
  // ==========================================

  return (
    <Page>
      {/* HEADER */}
      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={styles.backButton}
        >
          <Ionicons name="arrow-back" size={21} color={colors.primary} />
        </Pressable>

        <View style={styles.headerText}>
          <BodyText size={13} weight="semibold" tone={colors.secondary}>
            CocoonTrack
          </BodyText>

          <BodyText size={26} weight="bold" tone={colors.primary}>
            Farmer management
          </BodyText>

          <BodyText size={12} tone={colors.muted} style={styles.subtitle}>
            Registered cocoon suppliers for PTRI
          </BodyText>
        </View>
      </View>

      {/* PERMISSION LOADING */}
      {loadingPermission && (
        <Surface style={styles.infoCard}>
          <ActivityIndicator color={colors.primary} />

          <BodyText size={12} tone={colors.muted}>
            Checking permissions...
          </BodyText>
        </Surface>
      )}

      {/* STAFF READ-ONLY INFORMATION */}
      {!loadingPermission && !canManage && (
        <Surface style={styles.infoCard}>
          <Ionicons
            name="lock-closed-outline"
            size={22}
            color={colors.secondary}
          />

          <BodyText size={12} tone={colors.muted} style={styles.infoText}>
            View-only access. Only administrators can register or edit farmers.
          </BodyText>
        </Surface>
      )}

      {/* REGISTER BUTTON */}
      {!loadingPermission && canManage && !formVisible && (
        <Pressable
          onPress={startRegistration}
          accessibilityRole="button"
          style={styles.addButton}
        >
          <Ionicons
            name="person-add-outline"
            size={20}
            color={colors.surface}
          />

          <BodyText size={14} weight="bold" tone={colors.surface}>
            Register farmer
          </BodyText>
        </Pressable>
      )}

      {/* FARMER REGISTRATION / EDITING FORM */}
      {!loadingPermission && canManage && formVisible && (
        <Surface style={styles.formCard}>
          <BodyText size={17} weight="bold" tone={colors.primary}>
            {editingId ? "Edit farmer" : "Register farmer"}
          </BodyText>

          <BodyText size={12} tone={colors.muted} style={styles.formHint}>
            {editingId
              ? "The farmer ID stays the same when details are edited."
              : "A unique farmer ID will be generated automatically."}
          </BodyText>

          {/* NAME */}
          <BodyText
            size={12}
            weight="semibold"
            tone={colors.text}
            style={styles.label}
          >
            Farmer name *
          </BodyText>

          <TextInput
            value={farmerName}
            onChangeText={setFarmerName}
            editable={!saving}
            maxLength={80}
            placeholder="Enter full name"
            placeholderTextColor="#9BA79D"
            style={styles.input}
            autoCapitalize="words"
          />

          {/* CONTACT */}
          <BodyText
            size={12}
            weight="semibold"
            tone={colors.text}
            style={styles.label}
          >
            Contact number (optional)
          </BodyText>

          <TextInput
            value={contactNumber}
            onChangeText={setContactNumber}
            editable={!saving}
            maxLength={30}
            placeholder="Enter contact number"
            placeholderTextColor="#9BA79D"
            keyboardType="phone-pad"
            style={styles.input}
          />

          {/* LOCATION */}
          <BodyText
            size={12}
            weight="semibold"
            tone={colors.text}
            style={styles.label}
          >
            Address or location (optional)
          </BodyText>

          <TextInput
            value={location}
            onChangeText={setLocation}
            editable={!saving}
            maxLength={160}
            placeholder="Enter location"
            placeholderTextColor="#9BA79D"
            style={styles.input}
          />

          {/* STATUS - EDIT MODE ONLY */}
          {editingId !== null && (
            <>
              <BodyText
                size={12}
                weight="semibold"
                tone={colors.text}
                style={styles.label}
              >
                Status
              </BodyText>

              <View style={styles.statusRow}>
                {(["active", "inactive"] as const).map((option) => (
                  <Pressable
                    key={option}
                    disabled={saving}
                    onPress={() => setStatus(option)}
                    accessibilityRole="button"
                    accessibilityState={{
                      selected: status === option,
                    }}
                    style={[
                      styles.statusButton,
                      status === option && styles.statusSelected,
                    ]}
                  >
                    <BodyText
                      size={12}
                      weight="semibold"
                      tone={
                        status === option ? colors.surface : colors.secondary
                      }
                    >
                      {option === "active" ? "Active" : "Inactive"}
                    </BodyText>
                  </Pressable>
                ))}
              </View>
            </>
          )}

          {/* ERROR */}
          {formError !== "" && (
            <BodyText size={12} tone={colors.danger} style={styles.errorText}>
              {formError}
            </BodyText>
          )}

          {/* FORM ACTIONS */}
          <View style={styles.actionsRow}>
            <Pressable
              onPress={resetForm}
              disabled={saving}
              accessibilityRole="button"
              style={styles.cancelButton}
            >
              <BodyText size={13} weight="semibold" tone={colors.secondary}>
                Cancel
              </BodyText>
            </Pressable>

            <Pressable
              onPress={() => void saveFarmer()}
              disabled={saving}
              accessibilityRole="button"
              style={[styles.saveButton, saving && styles.disabledButton]}
            >
              {saving ? (
                <ActivityIndicator color={colors.surface} />
              ) : (
                <BodyText size={13} weight="bold" tone={colors.surface}>
                  {editingId ? "Save changes" : "Register farmer"}
                </BodyText>
              )}
            </Pressable>
          </View>
        </Surface>
      )}

      {/* FARMER LIST HEADING */}
      <View style={styles.listHeader}>
        <BodyText size={17} weight="bold" tone={colors.primary}>
          Registered farmers
        </BodyText>

        {!loadingFarmers && farmerError === "" && (
          <BodyText size={12} tone={colors.muted}>
            {farmers.length} total
          </BodyText>
        )}
      </View>

      {/* SEARCH */}
      <TextInput
        value={search}
        onChangeText={setSearch}
        placeholder="Search by farmer name, ID, or location"
        placeholderTextColor="#9BA79D"
        style={styles.input}
        autoCorrect={false}
      />

      {/* LOADING */}
      {loadingFarmers && (
        <Surface style={styles.infoCard}>
          <ActivityIndicator color={colors.primary} />
        </Surface>
      )}

      {/* DATABASE ERROR */}
      {!loadingFarmers && farmerError !== "" && (
        <Surface style={styles.infoCard}>
          <BodyText size={12} tone={colors.danger}>
            {farmerError}
          </BodyText>
        </Surface>
      )}

      {/* EMPTY LIST */}
      {!loadingFarmers &&
        farmerError === "" &&
        filteredFarmers.length === 0 && (
          <Surface style={styles.infoCard}>
            <Ionicons
              name="people-outline"
              size={25}
              color={colors.secondary}
            />

            <BodyText size={12} tone={colors.muted} style={styles.infoText}>
              {farmers.length === 0
                ? "No farmers registered yet."
                : "No farmers match your search."}
            </BodyText>
          </Surface>
        )}

      {/* FARMER CARDS */}
      {!loadingFarmers &&
        farmerError === "" &&
        filteredFarmers.map((farmer) => (
          <Surface key={farmer.id} style={styles.farmerCard}>
            <View style={styles.farmerRow}>
              <View style={styles.avatar}>
                <Ionicons
                  name="person-outline"
                  size={22}
                  color={colors.primary}
                />
              </View>

              <View style={styles.farmerDetails}>
                <BodyText size={14} weight="bold" tone={colors.primary}>
                  {farmer.farmerName}
                </BodyText>

                <BodyText
                  size={11}
                  tone={colors.muted}
                  style={styles.detailText}
                >
                  ID: {farmer.id}
                </BodyText>
              </View>

              <View
                style={[
                  styles.statusPill,
                  farmer.status === "inactive" && styles.inactivePill,
                ]}
              >
                <BodyText
                  size={10}
                  weight="semibold"
                  tone={
                    farmer.status === "active"
                      ? colors.secondary
                      : colors.danger
                  }
                >
                  {farmer.status === "active" ? "Active" : "Inactive"}
                </BodyText>
              </View>
            </View>

            {farmer.contactNumber !== "" && (
              <BodyText size={12} tone={colors.muted} style={styles.detailText}>
                Contact: {farmer.contactNumber}
              </BodyText>
            )}

            {farmer.location !== "" && (
              <BodyText size={12} tone={colors.muted} style={styles.detailText}>
                Location: {farmer.location}
              </BodyText>
            )}

            <BodyText size={11} tone={colors.muted} style={styles.detailText}>
              Registered: {farmer.registeredAt}
            </BodyText>

            {/* ADMIN EDIT BUTTON */}
            {canManage && !loadingPermission && (
              <Pressable
                onPress={() => startEditing(farmer)}
                accessibilityRole="button"
                style={styles.editButton}
              >
                <Ionicons
                  name="create-outline"
                  size={16}
                  color={colors.secondary}
                />

                <BodyText size={12} weight="semibold" tone={colors.secondary}>
                  Edit farmer
                </BodyText>
              </Pressable>
            )}
          </Surface>
        ))}
    </Page>
  );
}

// ==========================================
// STYLES
// ==========================================

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },

  backButton: {
    width: 42,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.small,
    backgroundColor: colors.primarySoft,
  },

  headerText: {
    flex: 1,
  },

  subtitle: {
    marginTop: 6,
  },

  infoCard: {
    padding: 18,
    marginTop: 18,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },

  infoText: {
    flex: 1,
    lineHeight: 18,
  },

  addButton: {
    marginTop: 22,
    minHeight: 52,
    backgroundColor: colors.primary,
    borderRadius: radius.small,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 9,
  },

  formCard: {
    marginTop: 20,
    padding: 18,
  },

  formHint: {
    marginTop: 7,
    marginBottom: 12,
    lineHeight: 18,
  },

  label: {
    marginTop: 15,
    marginBottom: 9,
  },

  input: {
    minHeight: 50,
    paddingHorizontal: 13,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.small,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: 13,
    fontFamily: fonts.regular,
  },

  statusRow: {
    flexDirection: "row",
    gap: 9,
  },

  statusButton: {
    flex: 1,
    minHeight: 45,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.small,
    alignItems: "center",
    justifyContent: "center",
  },

  statusSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },

  errorText: {
    marginTop: 13,
    lineHeight: 18,
  },

  actionsRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 23,
  },

  cancelButton: {
    flex: 1,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.small,
  },

  saveButton: {
    flex: 1.4,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.small,
    backgroundColor: colors.primary,
  },

  disabledButton: {
    opacity: 0.6,
  },

  listHeader: {
    marginTop: 30,
    marginBottom: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  farmerCard: {
    padding: 16,
    marginTop: 11,
  },

  farmerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
  },

  avatar: {
    width: 40,
    height: 40,
    backgroundColor: colors.primarySoft,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },

  farmerDetails: {
    flex: 1,
  },

  detailText: {
    marginTop: 7,
    lineHeight: 18,
  },

  statusPill: {
    paddingHorizontal: 9,
    paddingVertical: 6,
    backgroundColor: colors.primarySoft,
    borderRadius: 7,
  },

  inactivePill: {
    backgroundColor: "#FBEAEA",
  },

  editButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    marginTop: 15,
    minHeight: 42,
    borderRadius: radius.small,
    borderColor: colors.border,
    borderWidth: 1,
  },
});

import {
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
} from "react";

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

type StatusFilter = "all" | FarmerStatus;

type IconName = ComponentProps<typeof Ionicons>["name"];

const FILTER_OPTIONS: {
  value: StatusFilter;
  label: string;
}[] = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
];

function getInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join("") || "F"
  );
}

function ScreenHeader() {
  return (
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

        <BodyText
          size={26}
          weight="bold"
          tone={colors.primary}
          style={styles.screenTitle}
        >
          Farmer management
        </BodyText>

        <BodyText size={13} tone={colors.muted} style={styles.subtitle}>
          Manage registered cocoon suppliers for PTRI.
        </BodyText>
      </View>

      <View style={styles.headerIcon}>
        <Ionicons name="people-outline" size={25} color={colors.primary} />
      </View>
    </View>
  );
}

function SummaryCard({
  label,
  value,
  icon,
  tone,
  background,
}: {
  label: string;
  value: number;
  icon: IconName;
  tone: string;
  background: string;
}) {
  return (
    <View style={styles.summaryCard}>
      <View style={[styles.summaryIcon, { backgroundColor: background }]}>
        <Ionicons name={icon} size={19} color={tone} />
      </View>

      <BodyText
        size={25}
        weight="bold"
        tone={colors.primary}
        style={styles.summaryValue}
      >
        {value}
      </BodyText>

      <BodyText size={11} weight="semibold" tone={tone}>
        {label}
      </BodyText>
    </View>
  );
}

function DetailRow({
  icon,
  label,
  value,
}: {
  icon: IconName;
  label: string;
  value: string;
}) {
  return (
    <View style={styles.detailRow}>
      <View style={styles.detailIcon}>
        <Ionicons name={icon} size={18} color={colors.secondary} />
      </View>

      <View style={styles.detailContent}>
        <BodyText size={11} tone={colors.muted}>
          {label}
        </BodyText>

        <BodyText
          size={13}
          weight="semibold"
          tone={colors.text}
          style={styles.detailValue}
        >
          {value || "Not provided"}
        </BodyText>
      </View>
    </View>
  );
}

// Remount the screen when the authenticated account changes.
// This keeps farmer and permission state scoped to that account.
export default function FarmersScreen() {
  const { user } = useAuth();

  if (!user?.uid) {
    return (
      <Page>
        <ScreenHeader />

        <Surface style={styles.infoCard}>
          <Ionicons
            name="lock-closed-outline"
            size={22}
            color={colors.secondary}
          />

          <BodyText size={13} tone={colors.muted} style={styles.infoText}>
            Please sign in to access farmer management.
          </BodyText>
        </Surface>
      </Page>
    );
  }

  return <FarmersContent key={user.uid} userId={user.uid} />;
}

function FarmersContent({ userId }: { userId: string }) {
  const [farmers, setFarmers] = useState<FarmerRecord[]>([]);

  const [loadingFarmers, setLoadingFarmers] = useState(true);
  const [farmerError, setFarmerError] = useState("");

  const [loadingPermission, setLoadingPermission] = useState(true);
  const [canManage, setCanManage] = useState(false);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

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
  // REAL-TIME FARMER SUBSCRIPTION
  // ==========================================

  useEffect(() => {
    let active = true;

    const unsubscribe = subscribeToFarmers(
      (records) => {
        if (!active) return;

        setFarmers(records);
        setFarmerError("");
        setLoadingFarmers(false);
      },
      (error) => {
        if (!active) return;

        console.error("Farmers subscription error:", error);

        setFarmerError("Unable to load registered farmers.");
        setLoadingFarmers(false);
      },
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  // ==========================================
  // ADMINISTRATOR PERMISSION
  // ==========================================

  useEffect(() => {
    let active = true;

    const unsubscribe = subscribeToInventoryAdmin(userId, (allowed) => {
      if (!active) return;

      setCanManage(allowed);
      setLoadingPermission(false);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [userId]);

  const editable = canManage && !loadingPermission;

  // ==========================================
  // FARMER STATISTICS
  // ==========================================

  const statistics = useMemo(() => {
    const activeCount = farmers.filter(
      (farmer) => farmer.status === "active",
    ).length;

    return {
      total: farmers.length,
      active: activeCount,
      inactive: farmers.length - activeCount,
    };
  }, [farmers]);

  // ==========================================
  // SEARCH AND STATUS FILTERS
  // ==========================================

  const filteredFarmers = useMemo(() => {
    const keyword = search.trim().toLowerCase();

    return farmers.filter((farmer) => {
      const matchesStatus =
        statusFilter === "all" || farmer.status === statusFilter;

      const matchesSearch =
        keyword === "" ||
        [
          farmer.farmerName,
          farmer.id,
          farmer.contactNumber,
          farmer.location,
        ].some((value) => value.toLowerCase().includes(keyword));

      return matchesStatus && matchesSearch;
    });
  }, [farmers, search, statusFilter]);

  const dataReady = !loadingFarmers && farmerError === "";

  const hasFilters = search.trim() !== "" || statusFilter !== "all";

  const editingFarmerVisible =
    editingId !== null &&
    filteredFarmers.some((farmer) => farmer.id === editingId);

  function clearFilters() {
    setSearch("");
    setStatusFilter("all");
  }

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
    if (!editable || savingRef.current || !dataReady) {
      return;
    }

    resetForm();
    setFormVisible(true);
  }

  function startEditing(farmer: FarmerRecord) {
    if (!editable || savingRef.current || formVisible) {
      return;
    }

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
    if (!editable || savingRef.current) {
      return;
    }

    setFormError("");

    if (!dataReady) {
      setFormError("Registered farmers must load before saving.");
      return;
    }

    const normalizedName = farmerName.trim().replace(/\s+/g, " ");

    if (normalizedName.length < 2) {
      setFormError("Farmer name must contain at least 2 characters.");
      return;
    }

    // Preserve the existing duplicate-name validation.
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
  // REGISTRATION AND EDITING FORM
  // ==========================================

  function renderForm() {
    return (
      <Surface style={styles.formCard}>
        <View style={styles.formHeader}>
          <View style={styles.formIcon}>
            <Ionicons
              name={editingId ? "create-outline" : "person-add-outline"}
              size={22}
              color={colors.primary}
            />
          </View>

          <View style={styles.formHeading}>
            <BodyText size={17} weight="bold" tone={colors.primary}>
              {editingId ? "Edit farmer" : "Register farmer"}
            </BodyText>

            <BodyText size={12} tone={colors.muted} style={styles.formHint}>
              {editingId
                ? "Update the registered farmer information."
                : "Enter the new farmer's information."}
            </BodyText>
          </View>
        </View>

        <View style={styles.divider} />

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
          accessibilityLabel="Farmer name"
          placeholder="Enter full name"
          placeholderTextColor="#89978D"
          style={styles.input}
          autoCapitalize="words"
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
          value={contactNumber}
          onChangeText={setContactNumber}
          editable={!saving}
          maxLength={30}
          accessibilityLabel="Contact number"
          placeholder="Enter contact number"
          placeholderTextColor="#89978D"
          keyboardType="phone-pad"
          style={styles.input}
        />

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
          accessibilityLabel="Address or location"
          placeholder="Enter location"
          placeholderTextColor="#89978D"
          style={styles.input}
        />

        {editingId !== null && (
          <>
            <BodyText
              size={12}
              weight="semibold"
              tone={colors.text}
              style={styles.label}
            >
              Farmer status
            </BodyText>

            <View style={styles.statusRow}>
              {(["active", "inactive"] as const).map((option) => {
                const selected = status === option;

                return (
                  <Pressable
                    key={option}
                    disabled={saving}
                    onPress={() => setStatus(option)}
                    accessibilityRole="button"
                    accessibilityState={{
                      selected,
                      disabled: saving,
                    }}
                    style={[
                      styles.statusButton,
                      selected && styles.statusSelected,
                    ]}
                  >
                    <Ionicons
                      name={
                        option === "active"
                          ? "checkmark-circle-outline"
                          : "remove-circle-outline"
                      }
                      size={17}
                      color={selected ? colors.surface : colors.secondary}
                    />

                    <BodyText
                      size={12}
                      weight="semibold"
                      tone={selected ? colors.surface : colors.secondary}
                    >
                      {option === "active" ? "Active" : "Inactive"}
                    </BodyText>
                  </Pressable>
                );
              })}
            </View>
          </>
        )}

        <View style={styles.formNotice}>
          <Ionicons
            name="information-circle-outline"
            size={19}
            color={colors.secondary}
          />

          <BodyText size={12} tone={colors.secondary} style={styles.infoText}>
            {editingId
              ? "The existing farmer ID will remain unchanged."
              : "A unique farmer ID will be generated automatically."}
          </BodyText>
        </View>

        {formError !== "" && (
          <View style={styles.errorBox}>
            <Ionicons
              name="alert-circle-outline"
              size={19}
              color={colors.danger}
            />

            <BodyText size={12} tone={colors.danger} style={styles.infoText}>
              {formError}
            </BodyText>
          </View>
        )}

        <View style={styles.actionsRow}>
          <Pressable
            onPress={resetForm}
            disabled={saving}
            accessibilityRole="button"
            accessibilityState={{ disabled: saving }}
            style={[styles.cancelButton, saving && styles.disabledButton]}
          >
            <BodyText size={13} weight="semibold" tone={colors.secondary}>
              Cancel
            </BodyText>
          </Pressable>

          <Pressable
            onPress={() => void saveFarmer()}
            disabled={saving}
            accessibilityRole="button"
            accessibilityState={{ disabled: saving }}
            style={[styles.saveButton, saving && styles.disabledButton]}
          >
            {saving ? (
              <ActivityIndicator color={colors.surface} />
            ) : (
              <>
                <Ionicons
                  name="checkmark-circle-outline"
                  size={18}
                  color={colors.surface}
                />

                <BodyText size={13} weight="bold" tone={colors.surface}>
                  {editingId ? "Save changes" : "Register farmer"}
                </BodyText>
              </>
            )}
          </Pressable>
        </View>
      </Surface>
    );
  }

  // ==========================================
  // MAIN SCREEN
  // ==========================================

  return (
    <Page>
      <ScreenHeader />

      {/* PERMISSION STATUS */}

      {loadingPermission && (
        <Surface style={styles.infoCard}>
          <ActivityIndicator color={colors.primary} />

          <BodyText size={12} tone={colors.muted}>
            Checking permissions...
          </BodyText>
        </Surface>
      )}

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

      {/* FARMER OVERVIEW */}

      {dataReady && (
        <View style={styles.overview}>
          <BodyText
            size={17}
            weight="bold"
            tone={colors.primary}
            style={styles.sectionTitle}
          >
            Farmer overview
          </BodyText>

          <View style={styles.summaryRow}>
            <SummaryCard
              label="Total farmers"
              value={statistics.total}
              icon="people-outline"
              tone={colors.primary}
              background="#E6EFE5"
            />

            <SummaryCard
              label="Active"
              value={statistics.active}
              icon="checkmark-circle-outline"
              tone="#416B4D"
              background="#E3F0E4"
            />

            <SummaryCard
              label="Inactive"
              value={statistics.inactive}
              icon="remove-circle-outline"
              tone="#936D45"
              background="#F4EEE4"
            />
          </View>
        </View>
      )}

      {/* REGISTRATION ACTION */}

      {editable && !formVisible && (
        <Surface style={styles.actionCard}>
          <View style={styles.actionHeader}>
            <View style={styles.actionIcon}>
              <Ionicons
                name="person-add-outline"
                size={24}
                color={colors.primary}
              />
            </View>

            <View style={styles.actionText}>
              <BodyText size={16} weight="bold" tone={colors.primary}>
                Register a farmer
              </BodyText>

              <BodyText
                size={12}
                tone={colors.muted}
                style={styles.actionDescription}
              >
                Add a new cocoon supplier.
              </BodyText>
            </View>
          </View>

          <Pressable
            onPress={startRegistration}
            disabled={!dataReady}
            accessibilityRole="button"
            accessibilityState={{
              disabled: !dataReady,
            }}
            style={[styles.addButton, !dataReady && styles.disabledButton]}
          >
            <Ionicons
              name="add-circle-outline"
              size={21}
              color={colors.surface}
            />

            <BodyText size={14} weight="bold" tone={colors.surface}>
              Register farmer
            </BodyText>
          </Pressable>
        </Surface>
      )}

      {/* REGISTRATION FORM OR EDIT FORM FALLBACK */}

      {editable &&
        formVisible &&
        (editingId === null || !editingFarmerVisible || !dataReady) &&
        renderForm()}

      {/* REGISTERED FARMER LIST */}

      <View style={styles.listHeader}>
        <BodyText size={19} weight="bold" tone={colors.primary}>
          Registered farmers
        </BodyText>

        {dataReady && (
          <BodyText size={12} tone={colors.secondary}>
            {farmers.length} total
          </BodyText>
        )}
      </View>

      {/* SEARCH AND FILTER PANEL */}

      <Surface style={styles.filterCard}>
        <View style={styles.searchBox}>
          <Ionicons name="search-outline" size={21} color={colors.muted} />

          <TextInput
            value={search}
            onChangeText={setSearch}
            accessibilityLabel="Search farmers"
            placeholder="Search farmer name, ID or location"
            placeholderTextColor="#89978D"
            style={styles.searchInput}
            autoCorrect={false}
          />

          {search !== "" && (
            <Pressable
              onPress={() => setSearch("")}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              style={styles.clearSearchButton}
            >
              <Ionicons name="close-circle" size={20} color={colors.muted} />
            </Pressable>
          )}
        </View>

        <BodyText
          size={12}
          weight="semibold"
          tone={colors.text}
          style={styles.filterLabel}
        >
          Farmer status
        </BodyText>

        <View style={styles.filterRow}>
          {FILTER_OPTIONS.map((option) => {
            const selected = statusFilter === option.value;

            return (
              <Pressable
                key={option.value}
                onPress={() => setStatusFilter(option.value)}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                style={[
                  styles.filterButton,
                  selected && styles.filterButtonSelected,
                ]}
              >
                <BodyText
                  size={13}
                  weight="semibold"
                  tone={selected ? colors.surface : colors.secondary}
                >
                  {option.label}
                </BodyText>
              </Pressable>
            );
          })}
        </View>

        {dataReady && (
          <View style={styles.filterFooter}>
            <BodyText
              size={12}
              tone={colors.secondary}
              style={styles.resultCount}
            >
              {filteredFarmers.length} matching{" "}
              {filteredFarmers.length === 1 ? "farmer" : "farmers"}
            </BodyText>

            {hasFilters && (
              <Pressable
                onPress={clearFilters}
                accessibilityRole="button"
                style={styles.resetButton}
              >
                <Ionicons
                  name="refresh-outline"
                  size={15}
                  color={colors.secondary}
                />

                <BodyText size={12} weight="semibold" tone={colors.secondary}>
                  Reset
                </BodyText>
              </Pressable>
            )}
          </View>
        )}
      </Surface>

      {/* LOADING STATE */}

      {loadingFarmers && (
        <Surface style={styles.emptyCard}>
          <ActivityIndicator size="large" color={colors.primary} />

          <BodyText size={14} weight="semibold" tone={colors.primary}>
            Loading farmers
          </BodyText>

          <BodyText size={12} tone={colors.muted}>
            Retrieving registered farmer records.
          </BodyText>
        </Surface>
      )}

      {/* ERROR STATE */}

      {!loadingFarmers && farmerError !== "" && (
        <Surface style={styles.emptyCard}>
          <View style={styles.errorIcon}>
            <Ionicons
              name="alert-circle-outline"
              size={29}
              color={colors.danger}
            />
          </View>

          <BodyText size={15} weight="bold" tone={colors.primary}>
            Unable to load farmers
          </BodyText>

          <BodyText size={12} tone={colors.danger} style={styles.centerText}>
            {farmerError}
          </BodyText>
        </Surface>
      )}

      {/* EMPTY STATE */}

      {dataReady && filteredFarmers.length === 0 && (
        <Surface style={styles.emptyCard}>
          <View style={styles.emptyIcon}>
            <Ionicons
              name={farmers.length === 0 ? "people-outline" : "search-outline"}
              size={30}
              color={colors.secondary}
            />
          </View>

          <BodyText size={16} weight="bold" tone={colors.primary}>
            {farmers.length === 0
              ? "No registered farmers"
              : "No matching farmers"}
          </BodyText>

          <BodyText size={12} tone={colors.muted} style={styles.centerText}>
            {farmers.length === 0
              ? "Registered cocoon suppliers will appear here."
              : "Try another search or change the selected status."}
          </BodyText>

          {hasFilters && (
            <Pressable
              onPress={clearFilters}
              accessibilityRole="button"
              style={styles.emptyAction}
            >
              <BodyText size={13} weight="semibold" tone={colors.primary}>
                Clear filters
              </BodyText>
            </Pressable>
          )}
        </Surface>
      )}

      {/* FARMER RECORD CARDS */}

      {dataReady &&
        filteredFarmers.map((farmer) => {
          const isActive = farmer.status === "active";

          const isEditing = formVisible && editingId === farmer.id;

          return (
            <Fragment key={farmer.id}>
              <Surface
                style={
                  isEditing
                    ? [styles.farmerCard, styles.farmerCardEditing]
                    : styles.farmerCard
                }
              >
                <View style={styles.farmerRow}>
                  <View
                    style={[styles.avatar, !isActive && styles.inactiveAvatar]}
                  >
                    <BodyText
                      size={18}
                      weight="bold"
                      tone={isActive ? colors.primary : "#936D45"}
                    >
                      {getInitials(farmer.farmerName)}
                    </BodyText>
                  </View>

                  <View style={styles.farmerDetails}>
                    <BodyText size={16} weight="bold" tone={colors.primary}>
                      {farmer.farmerName}
                    </BodyText>

                    <BodyText
                      size={11}
                      tone={colors.muted}
                      style={styles.farmerSubtitle}
                    >
                      Cocoon supplier
                    </BodyText>
                  </View>

                  <View
                    style={[
                      styles.statusPill,
                      !isActive && styles.inactivePill,
                    ]}
                  >
                    <View
                      style={[
                        styles.statusDot,
                        !isActive && styles.inactiveDot,
                      ]}
                    />

                    <BodyText
                      size={10}
                      weight="semibold"
                      tone={isActive ? "#416B4D" : "#936D45"}
                    >
                      {isActive ? "Active" : "Inactive"}
                    </BodyText>
                  </View>
                </View>

                <View style={styles.identityBox}>
                  <BodyText size={10} weight="semibold" tone={colors.secondary}>
                    Farmer ID
                  </BodyText>

                  <BodyText
                    size={12}
                    tone={colors.text}
                    style={styles.identityValue}
                  >
                    {farmer.id}
                  </BodyText>
                </View>

                <View style={styles.divider} />

                <DetailRow
                  icon="call-outline"
                  label="Contact number"
                  value={farmer.contactNumber}
                />

                <DetailRow
                  icon="location-outline"
                  label="Address or location"
                  value={farmer.location}
                />

                <DetailRow
                  icon="calendar-outline"
                  label="Registration date"
                  value={farmer.registeredAt}
                />

                {editable && (
                  <>
                    <View style={styles.divider} />

                    <Pressable
                      onPress={() => {
                        if (isEditing) {
                          if (!savingRef.current) {
                            resetForm();
                          }
                          return;
                        }

                        startEditing(farmer);
                      }}
                      disabled={saving || (formVisible && !isEditing)}
                      accessibilityRole="button"
                      accessibilityLabel={
                        isEditing
                          ? "Close editing form"
                          : `Edit ${farmer.farmerName}`
                      }
                      accessibilityState={{
                        disabled: saving || (formVisible && !isEditing),
                      }}
                      style={[
                        styles.editButton,
                        (saving || (formVisible && !isEditing)) &&
                          styles.disabledButton,
                      ]}
                    >
                      <Ionicons
                        name={
                          isEditing ? "close-circle-outline" : "create-outline"
                        }
                        size={19}
                        color={colors.primary}
                      />

                      <BodyText
                        size={13}
                        weight="semibold"
                        tone={colors.primary}
                        style={styles.editLabel}
                      >
                        {isEditing ? "Close edit form" : "Edit farmer"}
                      </BodyText>

                      <Ionicons
                        name="chevron-forward-outline"
                        size={17}
                        color={colors.secondary}
                      />
                    </Pressable>
                  </>
                )}
              </Surface>

              {/* Display editing directly below the farmer. */}

              {editable && isEditing && renderForm()}
            </Fragment>
          );
        })}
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
    gap: 11,
  },

  backButton: {
    width: 43,
    height: 43,
    borderRadius: 13,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },

  headerText: {
    flex: 1,
    minWidth: 0,
  },

  screenTitle: {
    marginTop: 5,
  },

  subtitle: {
    marginTop: 7,
    lineHeight: 19,
  },

  headerIcon: {
    width: 48,
    height: 48,
    borderRadius: 15,
    backgroundColor: "#E4EEE2",
    borderWidth: 1,
    borderColor: "#D7E2D4",
    alignItems: "center",
    justifyContent: "center",
  },

  overview: {
    marginTop: 24,
  },

  sectionTitle: {
    marginBottom: 12,
  },

  summaryRow: {
    flexDirection: "row",
    gap: 8,
  },

  summaryCard: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 13,
    paddingHorizontal: 11,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    alignItems: "flex-start",
  },

  summaryIcon: {
    width: 35,
    height: 35,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },

  summaryValue: {
    marginTop: 10,
    marginBottom: 4,
  },

  infoCard: {
    marginTop: 18,
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
  },

  infoText: {
    flex: 1,
    lineHeight: 19,
  },

  actionCard: {
    marginTop: 21,
    padding: 17,
    borderRadius: 21,
    backgroundColor: "#E9F2E7",
    borderColor: "#DCE7D8",
    borderWidth: 1,
  },

  actionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },

  actionIcon: {
    width: 47,
    height: 47,
    backgroundColor: "#DCEADC",
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },

  actionText: {
    flex: 1,
  },

  actionDescription: {
    marginTop: 5,
    lineHeight: 18,
  },

  addButton: {
    marginTop: 16,
    minHeight: 52,
    backgroundColor: colors.primary,
    borderRadius: 13,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 9,
  },

  formCard: {
    marginTop: 16,
    padding: 17,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: colors.border,
  },

  formHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },

  formIcon: {
    width: 44,
    height: 44,
    borderRadius: 13,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },

  formHeading: {
    flex: 1,
  },

  formHint: {
    marginTop: 4,
    lineHeight: 18,
  },

  label: {
    marginTop: 13,
    marginBottom: 8,
  },

  input: {
    minHeight: 50,
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.small,
    backgroundColor: "#F7F9F6",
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
    minHeight: 46,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 11,
    backgroundColor: "#F7F9F6",
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 6,
  },

  statusSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },

  formNotice: {
    marginTop: 17,
    padding: 12,
    backgroundColor: "#EDF3EB",
    borderRadius: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },

  errorBox: {
    marginTop: 12,
    backgroundColor: "#FBECEC",
    borderRadius: 10,
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },

  actionsRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 18,
  },

  cancelButton: {
    flex: 1,
    minHeight: 49,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
  },

  saveButton: {
    flex: 1.5,
    minHeight: 49,
    borderRadius: 11,
    backgroundColor: colors.primary,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },

  disabledButton: {
    opacity: 0.5,
  },

  listHeader: {
    marginTop: 28,
    marginBottom: 12,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },

  filterCard: {
    padding: 14,
    borderRadius: 19,
    borderColor: colors.border,
    borderWidth: 1,
  },

  searchBox: {
    minHeight: 51,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: "#F6F8F5",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 11,
    gap: 9,
  },

  searchInput: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    color: colors.text,
    fontSize: 13,
    fontFamily: fonts.regular,
  },

  clearSearchButton: {
    width: 29,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },

  filterLabel: {
    marginTop: 17,
    marginBottom: 9,
  },

  filterRow: {
    flexDirection: "row",
    gap: 8,
  },

  filterButton: {
    flex: 1,
    minHeight: 42,
    paddingHorizontal: 8,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: "#F7F9F6",
    alignItems: "center",
    justifyContent: "center",
  },

  filterButtonSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },

  filterFooter: {
    marginTop: 13,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },

  resultCount: {
    flex: 1,
  },

  resetButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    minHeight: 36,
    paddingHorizontal: 5,
  },

  farmerCard: {
    marginTop: 13,
    padding: 16,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    elevation: 1,
  },

  farmerCardEditing: {
    borderColor: colors.secondary,
  },

  farmerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  avatar: {
    width: 47,
    height: 47,
    backgroundColor: "#E5EFE3",
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },

  inactiveAvatar: {
    backgroundColor: "#F4EEE4",
  },

  farmerDetails: {
    flex: 1,
    minWidth: 0,
  },

  farmerSubtitle: {
    marginTop: 3,
  },

  statusPill: {
    backgroundColor: "#EAF3E8",
    borderWidth: 1,
    borderColor: "#D9E8D6",
    paddingHorizontal: 8,
    paddingVertical: 7,
    borderRadius: 9,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },

  inactivePill: {
    backgroundColor: "#F5F0E7",
    borderColor: "#E6DCCE",
  },

  statusDot: {
    height: 7,
    width: 7,
    borderRadius: 4,
    backgroundColor: "#63926C",
  },

  inactiveDot: {
    backgroundColor: "#AE906E",
  },

  identityBox: {
    marginTop: 15,
    padding: 11,
    backgroundColor: "#F4F7F3",
    borderRadius: 10,
  },

  identityValue: {
    marginTop: 4,
    lineHeight: 18,
  },

  divider: {
    height: 1,
    backgroundColor: "#E9EFE8",
    marginVertical: 13,
  },

  detailRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 12,
  },

  detailIcon: {
    width: 35,
    height: 35,
    borderRadius: 10,
    backgroundColor: "#EFF4ED",
    alignItems: "center",
    justifyContent: "center",
  },

  detailContent: {
    flex: 1,
    minWidth: 0,
  },

  detailValue: {
    marginTop: 3,
    lineHeight: 19,
  },

  editButton: {
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },

  editLabel: {
    flex: 1,
  },

  emptyCard: {
    marginTop: 15,
    paddingVertical: 28,
    paddingHorizontal: 20,
    borderRadius: 19,
    alignItems: "center",
    gap: 10,
  },

  emptyIcon: {
    width: 65,
    height: 65,
    borderRadius: 20,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },

  errorIcon: {
    width: 65,
    height: 65,
    borderRadius: 20,
    backgroundColor: "#FBECEC",
    alignItems: "center",
    justifyContent: "center",
  },

  centerText: {
    textAlign: "center",
    lineHeight: 19,
  },

  emptyAction: {
    marginTop: 5,
    minHeight: 42,
    paddingHorizontal: 18,
    backgroundColor: colors.primarySoft,
    borderRadius: 11,
    justifyContent: "center",
    alignItems: "center",
  },
});

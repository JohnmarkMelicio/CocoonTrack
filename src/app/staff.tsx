import { useEffect, useMemo, useState } from "react";

import {
    ActivityIndicator,
    Alert,
    KeyboardAvoidingView,
    Modal,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Switch,
    TextInput,
    View,
} from "react-native";

import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";

import { SafeAreaView } from "react-native-safe-area-context";

import { BodyText, Page, Surface } from "@/components/ui/kit";

import { useAuth } from "@/features/auth/AuthProvider";

import { subscribeToInventoryAdmin } from "@/features/inventory/inventoryService";

import {
    createStaffProfile,
    subscribeToPersonnel,
    updateStaffProfile,
    type PersonnelProfile,
} from "@/features/staff/staffService";

import { colors, radius } from "@/theme/tokens";

type StatusFilter = "All" | "Active" | "Inactive";

type StaffDraft = {
  uid: string;
  displayName: string;
  email: string;
  active: boolean;
};

const EMPTY_DRAFT: StaffDraft = {
  uid: "",
  displayName: "",
  email: "",
  active: true,
};

const FILTERS: StatusFilter[] = ["All", "Active", "Inactive"];

export default function StaffManagementScreen() {
  const { user } = useAuth();

  const [isAdmin, setIsAdmin] = useState(false);
  const [checkingRole, setCheckingRole] = useState(true);

  const [personnel, setPersonnel] = useState<PersonnelProfile[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<StatusFilter>("All");

  const [modalVisible, setModalVisible] = useState(false);
  const [editing, setEditing] = useState<PersonnelProfile | null>(null);

  const [draft, setDraft] = useState<StaffDraft>(EMPTY_DRAFT);

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  // Check administrator privileges.
  useEffect(() => {
    setCheckingRole(true);

    if (!user) {
      setIsAdmin(false);
      setCheckingRole(false);
      return;
    }

    const unsubscribe = subscribeToInventoryAdmin(user.uid, (allowed) => {
      setIsAdmin(allowed);
      setCheckingRole(false);
    });

    return () => unsubscribe();
  }, [user?.uid]);

  // Load directory only for an administrator.
  useEffect(() => {
    if (!isAdmin) {
      setPersonnel([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");

    const unsubscribe = subscribeToPersonnel(
      (records) => {
        setPersonnel(records);
        setLoading(false);
        setError("");
      },
      (firebaseError) => {
        console.error("Personnel directory error:", firebaseError);

        setLoading(false);

        setError(
          firebaseError.code === "permission-denied"
            ? "You do not have permission to view personnel."
            : "Unable to load personnel records.",
        );
      },
    );

    return () => unsubscribe();
  }, [isAdmin]);

  // Personnel search and status filters.
  const visiblePersonnel = useMemo(() => {
    const keyword = search.trim().toLowerCase();

    return personnel.filter((person) => {
      const matchesSearch = [
        person.displayName,
        person.email,
        person.role,
      ].some((value) => value.toLowerCase().includes(keyword));

      const matchesStatus =
        filter === "All" ||
        (filter === "Active" && person.active) ||
        (filter === "Inactive" && !person.active);

      return matchesSearch && matchesStatus;
    });
  }, [personnel, search, filter]);

  const activeCount = personnel.filter((person) => person.active).length;

  const staffCount = personnel.filter(
    (person) => person.role === "staff",
  ).length;

  function updateDraft(values: Partial<StaffDraft>) {
    setDraft((previous) => ({
      ...previous,
      ...values,
    }));

    setFormError("");
  }

  function openAddForm() {
    setEditing(null);
    setDraft({ ...EMPTY_DRAFT });
    setFormError("");
    setModalVisible(true);
  }

  function openEditForm(person: PersonnelProfile) {
    if (person.role !== "staff") {
      Alert.alert(
        "Administrator account",
        "Administrator profiles cannot be edited here.",
      );
      return;
    }

    setEditing(person);

    setDraft({
      uid: person.uid,
      displayName: person.displayName,
      email: person.email,
      active: person.active,
    });

    setFormError("");
    setModalVisible(true);
  }

  function closeForm() {
    if (saving) return;

    setModalVisible(false);
    setEditing(null);
    setFormError("");
  }

  // Save changes using the existing Firebase service.
  async function commitForm() {
    if (saving) return;

    setSaving(true);
    setFormError("");

    try {
      if (editing) {
        await updateStaffProfile(editing.uid, {
          displayName: draft.displayName,
          active: draft.active,
        });
      } else {
        await createStaffProfile({
          uid: draft.uid,
          displayName: draft.displayName,
          email: draft.email,
          active: draft.active,
        });
      }

      setModalVisible(false);
      setEditing(null);

      Alert.alert(
        "Success",
        editing
          ? "Staff profile updated successfully."
          : "Staff profile registered successfully.",
      );
    } catch (caughtError: unknown) {
      console.error("Staff management error:", caughtError);

      const message =
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to save the staff profile.";

      setFormError(
        message.toLowerCase().includes("permission")
          ? "Permission denied. Verify your administrator access and Firestore rules."
          : message,
      );
    } finally {
      setSaving(false);
    }
  }

  function confirmSave() {
    if (saving) return;

    if (!draft.displayName.trim()) {
      setFormError("Personnel name is required.");
      return;
    }

    if (!editing && (!draft.uid.trim() || !draft.email.trim())) {
      setFormError("Firebase UID and email address are required.");
      return;
    }

    const message = editing
      ? `Save changes for ${editing.displayName}?\n\n` +
        `Account status: ${draft.active ? "Active" : "Inactive"}`
      : `Register ${draft.displayName.trim()} as Staff?\n\n` +
        `Email: ${draft.email.trim()}\n` +
        `UID: ${draft.uid.trim()}\n\n` +
        "Confirm that the UID and email match the existing Firebase Authentication account.";

    Alert.alert(
      editing ? "Confirm changes" : "Confirm staff profile",
      message,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Confirm",
          onPress: () => {
            void commitForm();
          },
        },
      ],
    );
  }

  function goBack() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)/more");
    }
  }

  return (
    <Page>
      <Pressable
        style={styles.back}
        onPress={goBack}
        accessibilityRole="button"
      >
        <Ionicons name="arrow-back" size={20} color={colors.primary} />
        <BodyText size={13} weight="semibold" tone={colors.primary}>
          More
        </BodyText>
      </Pressable>

      <BodyText size={13} weight="semibold" tone={colors.secondary}>
        CocoonTrack
      </BodyText>

      <BodyText
        size={27}
        weight="bold"
        tone={colors.primary}
        style={styles.title}
      >
        Staff management
      </BodyText>

      <BodyText size={13} tone={colors.muted} style={styles.subtitle}>
        Manage authorized PTRI personnel.
      </BodyText>

      {checkingRole ? (
        <Surface style={styles.messageCard}>
          <ActivityIndicator color={colors.primary} />
          <BodyText size={13} tone={colors.muted}>
            Checking account permissions...
          </BodyText>
        </Surface>
      ) : !isAdmin ? (
        <Surface style={styles.messageCard}>
          <Ionicons
            name="lock-closed-outline"
            size={32}
            color={colors.secondary}
          />

          <BodyText size={17} weight="bold" tone={colors.primary}>
            Administrator access required
          </BodyText>

          <BodyText size={12} tone={colors.muted} style={styles.centeredText}>
            Only administrators can manage personnel profiles.
          </BodyText>
        </Surface>
      ) : (
        <>
          {/* Personnel overview */}
          <View style={styles.statsRow}>
            <Surface style={styles.statCard}>
              <View style={styles.iconBox}>
                <Ionicons
                  name="people-outline"
                  size={20}
                  color={colors.secondary}
                />
              </View>

              <BodyText size={12} tone={colors.muted}>
                Total personnel
              </BodyText>

              <BodyText
                size={23}
                weight="bold"
                tone={colors.primary}
                style={styles.statValue}
              >
                {personnel.length}
              </BodyText>
            </Surface>

            <Surface style={styles.statCard}>
              <View style={styles.iconBox}>
                <Ionicons
                  name="checkmark-circle-outline"
                  size={20}
                  color={colors.secondary}
                />
              </View>

              <BodyText size={12} tone={colors.muted}>
                Active accounts
              </BodyText>

              <BodyText
                size={23}
                weight="bold"
                tone={colors.primary}
                style={styles.statValue}
              >
                {activeCount}
              </BodyText>
            </Surface>
          </View>

          {/* Directory heading */}
          <View style={styles.sectionHeader}>
            <BodyText size={17} weight="bold" tone={colors.primary}>
              Personnel directory
            </BodyText>

            <BodyText size={11} tone={colors.secondary}>
              {staffCount} staff
            </BodyText>
          </View>

          {/* Register staff */}
          <Pressable
            style={styles.addButton}
            onPress={openAddForm}
            accessibilityRole="button"
          >
            <Ionicons
              name="person-add-outline"
              size={19}
              color={colors.surface}
            />

            <BodyText size={13} weight="bold" tone={colors.surface}>
              Add staff profile
            </BodyText>
          </Pressable>

          {/* Search */}
          <View style={styles.searchBox}>
            <Ionicons name="search-outline" size={19} color={colors.muted} />

            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search personnel or email"
              placeholderTextColor="#9BA79D"
              autoCorrect={false}
              style={styles.searchInput}
            />
          </View>

          {/* Filters */}
          <View style={styles.filters}>
            {FILTERS.map((option) => (
              <Pressable
                key={option}
                style={[
                  styles.filterButton,
                  filter === option && styles.activeFilter,
                ]}
                onPress={() => setFilter(option)}
                accessibilityRole="button"
              >
                <BodyText
                  size={12}
                  weight="semibold"
                  tone={filter === option ? colors.surface : colors.secondary}
                >
                  {option}
                </BodyText>
              </Pressable>
            ))}
          </View>

          {/* Loading */}
          {loading && (
            <Surface style={styles.messageCard}>
              <ActivityIndicator color={colors.primary} />
              <BodyText size={12} tone={colors.muted}>
                Loading personnel...
              </BodyText>
            </Surface>
          )}

          {/* Firebase error */}
          {!loading && error !== "" && (
            <Surface style={styles.messageCard}>
              <Ionicons
                name="alert-circle-outline"
                color={colors.danger}
                size={28}
              />
              <BodyText
                size={12}
                tone={colors.danger}
                style={styles.centeredText}
              >
                {error}
              </BodyText>
            </Surface>
          )}

          {/* Personnel cards */}
          {!loading && !error && (
            <View style={styles.directory}>
              {visiblePersonnel.map((person) => (
                <Surface key={person.uid} style={styles.personCard}>
                  <View style={styles.personRow}>
                    <View style={styles.avatar}>
                      <Ionicons
                        name="person-outline"
                        size={21}
                        color={colors.secondary}
                      />
                    </View>

                    <View style={styles.personInfo}>
                      <BodyText size={14} weight="bold" tone={colors.primary}>
                        {person.displayName}
                      </BodyText>

                      <BodyText
                        size={11}
                        tone={colors.muted}
                        style={styles.emailText}
                      >
                        {person.email || "Email not recorded"}
                      </BodyText>
                    </View>
                  </View>

                  <View style={styles.personDivider} />

                  <View style={styles.badgeRow}>
                    <View style={styles.roleBadge}>
                      <BodyText
                        size={11}
                        weight="semibold"
                        tone={colors.secondary}
                      >
                        {person.role === "admin" ? "Administrator" : "Staff"}
                      </BodyText>
                    </View>

                    <View
                      style={[
                        styles.statusBadge,
                        !person.active && styles.inactiveBadge,
                      ]}
                    >
                      <BodyText
                        size={11}
                        weight="semibold"
                        tone={person.active ? colors.secondary : colors.muted}
                      >
                        {person.active ? "Active" : "Inactive"}
                      </BodyText>
                    </View>
                  </View>

                  <BodyText
                    size={11}
                    tone={colors.muted}
                    style={styles.uidText}
                  >
                    UID: {person.uid.slice(0, 14)}…
                  </BodyText>

                  {person.role === "staff" && (
                    <Pressable
                      style={styles.editButton}
                      onPress={() => openEditForm(person)}
                      accessibilityRole="button"
                    >
                      <Ionicons
                        name="create-outline"
                        size={17}
                        color={colors.primary}
                      />

                      <BodyText
                        size={12}
                        weight="semibold"
                        tone={colors.primary}
                      >
                        Edit staff
                      </BodyText>
                    </Pressable>
                  )}
                </Surface>
              ))}

              {visiblePersonnel.length === 0 && (
                <Surface style={styles.messageCard}>
                  <Ionicons
                    name="people-outline"
                    size={29}
                    color={colors.secondary}
                  />

                  <BodyText
                    size={13}
                    tone={colors.muted}
                    style={styles.centeredText}
                  >
                    No matching personnel found.
                  </BodyText>
                </Surface>
              )}
            </View>
          )}
        </>
      )}

      {/* Add / Edit personnel modal */}
      <Modal
        visible={modalVisible}
        animationType="slide"
        onRequestClose={closeForm}
      >
        <SafeAreaView style={styles.modalRoot}>
          <KeyboardAvoidingView
            style={styles.modalKeyboard}
            behavior={Platform.OS === "ios" ? "padding" : undefined}
          >
            <ScrollView
              contentContainerStyle={styles.modalContent}
              keyboardShouldPersistTaps="handled"
            >
              <Pressable
                style={styles.closeRow}
                onPress={closeForm}
                disabled={saving}
              >
                <Ionicons name="close" size={23} color={colors.primary} />

                <BodyText size={13} weight="semibold" tone={colors.primary}>
                  Cancel
                </BodyText>
              </Pressable>

              <BodyText size={13} weight="semibold" tone={colors.secondary}>
                CocoonTrack
              </BodyText>

              <BodyText
                size={25}
                weight="bold"
                tone={colors.primary}
                style={styles.modalTitle}
              >
                {editing ? "Edit staff" : "Add staff profile"}
              </BodyText>

              <BodyText
                size={12}
                tone={colors.muted}
                style={styles.modalSubtitle}
              >
                {editing
                  ? "Update personnel information and access."
                  : "Link an existing Firebase login account."}
              </BodyText>

              <Surface style={styles.formCard}>
                <BodyText
                  size={15}
                  weight="bold"
                  tone={colors.primary}
                  style={styles.formHeading}
                >
                  Personnel information
                </BodyText>

                <BodyText
                  size={12}
                  weight="semibold"
                  tone={colors.text}
                  style={styles.inputLabel}
                >
                  Full name *
                </BodyText>

                <TextInput
                  style={styles.input}
                  value={draft.displayName}
                  onChangeText={(value) => updateDraft({ displayName: value })}
                  placeholder="Enter personnel name"
                  placeholderTextColor="#9BA79D"
                  maxLength={80}
                  editable={!saving}
                />

                <BodyText
                  size={12}
                  weight="semibold"
                  tone={colors.text}
                  style={styles.inputLabel}
                >
                  Email address *
                </BodyText>

                <TextInput
                  style={[styles.input, editing && styles.lockedInput]}
                  value={draft.email}
                  onChangeText={(value) => updateDraft({ email: value })}
                  placeholder="staff@example.com"
                  placeholderTextColor="#9BA79D"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!saving && !editing}
                />

                <BodyText
                  size={12}
                  weight="semibold"
                  tone={colors.text}
                  style={styles.inputLabel}
                >
                  Firebase Authentication UID *
                </BodyText>

                <TextInput
                  style={[styles.input, editing && styles.lockedInput]}
                  value={draft.uid}
                  onChangeText={(value) => updateDraft({ uid: value })}
                  placeholder="Paste Firebase user UID"
                  placeholderTextColor="#9BA79D"
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!saving && !editing}
                />

                <BodyText size={11} tone={colors.muted} style={styles.helper}>
                  {editing
                    ? "The account UID and email cannot be changed here."
                    : "Copy the UID from Firebase Authentication. Verify it matches this person's email."}
                </BodyText>

                <BodyText
                  size={12}
                  weight="semibold"
                  tone={colors.text}
                  style={styles.inputLabel}
                >
                  Account role
                </BodyText>

                <View style={styles.readOnlyField}>
                  <BodyText size={13} weight="semibold" tone={colors.primary}>
                    Staff
                  </BodyText>

                  <Ionicons
                    name="lock-closed-outline"
                    size={17}
                    color={colors.muted}
                  />
                </View>

                <View style={styles.statusControl}>
                  <View style={styles.statusText}>
                    <BodyText size={13} weight="semibold" tone={colors.primary}>
                      Active account
                    </BodyText>

                    <BodyText
                      size={11}
                      tone={colors.muted}
                      style={styles.statusDescription}
                    >
                      Inactive staff cannot access protected Firestore records.
                    </BodyText>
                  </View>

                  <Switch
                    value={draft.active}
                    onValueChange={(value) => updateDraft({ active: value })}
                    disabled={saving}
                    trackColor={{
                      false: "#CBD5CD",
                      true: "#9BB4A0",
                    }}
                    thumbColor={draft.active ? colors.primary : "#FFFFFF"}
                  />
                </View>
              </Surface>

              {formError !== "" && (
                <View style={styles.errorBox}>
                  <Ionicons
                    name="alert-circle-outline"
                    color={colors.danger}
                    size={18}
                  />

                  <BodyText
                    size={12}
                    tone={colors.danger}
                    style={styles.errorText}
                  >
                    {formError}
                  </BodyText>
                </View>
              )}

              <Pressable
                style={[styles.saveButton, saving && styles.disabledButton]}
                onPress={confirmSave}
                disabled={saving}
                accessibilityRole="button"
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
                      {editing ? "Save changes" : "Register staff profile"}
                    </BodyText>
                  </>
                )}
              </Pressable>
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </Page>
  );
}

const styles = StyleSheet.create({
  back: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    marginBottom: 26,
  },
  title: {
    marginTop: 5,
  },
  subtitle: {
    marginTop: 7,
    marginBottom: 24,
  },
  statsRow: {
    flexDirection: "row",
    gap: 10,
  },
  statCard: {
    flex: 1,
    padding: 15,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 11,
  },
  statValue: {
    marginTop: 9,
  },
  sectionHeader: {
    marginTop: 29,
    marginBottom: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  addButton: {
    height: 49,
    borderRadius: radius.small,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 9,
    marginBottom: 15,
  },
  searchBox: {
    height: 51,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.small,
    backgroundColor: colors.surface,
  },
  searchInput: {
    flex: 1,
    height: "100%",
    fontSize: 13,
    color: colors.text,
  },
  filters: {
    flexDirection: "row",
    gap: 8,
    marginTop: 12,
    marginBottom: 18,
  },
  filterButton: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    backgroundColor: colors.surface,
  },
  activeFilter: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  directory: {
    gap: 12,
    paddingBottom: 12,
  },
  personCard: {
    padding: 16,
  },
  personRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
  },
  avatar: {
    width: 44,
    height: 44,
    backgroundColor: colors.primarySoft,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  personInfo: {
    flex: 1,
  },
  emailText: {
    marginTop: 4,
  },
  personDivider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: 14,
  },
  badgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 9,
  },
  roleBadge: {
    backgroundColor: colors.primarySoft,
    borderRadius: 8,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  statusBadge: {
    backgroundColor: colors.primarySoft,
    borderRadius: 8,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  inactiveBadge: {
    backgroundColor: "#F0F1EF",
  },
  uidText: {
    marginTop: 13,
  },
  editButton: {
    height: 41,
    borderRadius: radius.small,
    marginTop: 16,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 7,
  },
  messageCard: {
    padding: 27,
    gap: 12,
    marginTop: 10,
    alignItems: "center",
  },
  centeredText: {
    textAlign: "center",
    lineHeight: 19,
  },
  modalRoot: {
    flex: 1,
    backgroundColor: colors.background,
  },
  modalKeyboard: {
    flex: 1,
  },
  modalContent: {
    padding: 23,
    paddingBottom: 40,
  },
  closeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    marginBottom: 25,
  },
  modalTitle: {
    marginTop: 5,
  },
  modalSubtitle: {
    marginTop: 7,
    marginBottom: 24,
  },
  formCard: {
    padding: 18,
  },
  formHeading: {
    marginBottom: 18,
  },
  inputLabel: {
    marginBottom: 9,
  },
  input: {
    height: 51,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.small,
    backgroundColor: colors.surface,
    paddingHorizontal: 13,
    color: colors.text,
    fontSize: 13,
    marginBottom: 19,
  },
  lockedInput: {
    backgroundColor: colors.primarySoft,
    color: colors.secondary,
  },
  helper: {
    marginTop: -11,
    marginBottom: 20,
    lineHeight: 17,
  },
  readOnlyField: {
    height: 50,
    borderRadius: radius.small,
    paddingHorizontal: 14,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "space-between",
    flexDirection: "row",
  },
  statusControl: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 24,
    gap: 12,
  },
  statusText: {
    flex: 1,
  },
  statusDescription: {
    marginTop: 5,
    lineHeight: 17,
  },
  errorBox: {
    flexDirection: "row",
    gap: 9,
    padding: 13,
    marginTop: 16,
    borderRadius: radius.small,
    backgroundColor: "#FBEAEA",
  },
  errorText: {
    flex: 1,
    lineHeight: 18,
  },
  saveButton: {
    height: 53,
    marginTop: 22,
    borderRadius: radius.small,
    backgroundColor: colors.primary,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 9,
  },
  disabledButton: {
    opacity: 0.6,
  },
});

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
  createAdminAccount,
  subscribeToPersonnel,
  type PersonnelProfile,
} from "@/features/staff/staffService";

import { colors, radius } from "@/theme/tokens";

// ==========================================
// TYPES
// ==========================================

type StatusFilter = "All" | "Active" | "Inactive";

type AdminDraft = {
  displayName: string;
  email: string;
};

const EMPTY_DRAFT: AdminDraft = {
  displayName: "",
  email: "",
};

const FILTERS: StatusFilter[] = ["All", "Active", "Inactive"];

// ==========================================
// ADMIN MANAGEMENT SCREEN
// ==========================================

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

  const [draft, setDraft] = useState<AdminDraft>(EMPTY_DRAFT);

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  // ========================================
  // CHECK ADMINISTRATOR PERMISSIONS
  // ========================================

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

  // ========================================
  // LOAD ADMINISTRATOR DIRECTORY
  // ========================================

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
        // Show administrators only.
        // Existing Staff records are not deleted.
        const administrators = records.filter(
          (person) => person.role === "admin",
        );

        setPersonnel(administrators);
        setLoading(false);
        setError("");
      },
      (firebaseError) => {
        console.error("Administrator directory error:", firebaseError);

        setLoading(false);

        setError(
          firebaseError.code === "permission-denied"
            ? "You do not have permission to view administrator accounts."
            : "Unable to load administrator accounts.",
        );
      },
    );

    return () => unsubscribe();
  }, [isAdmin]);

  // ========================================
  // SEARCH AND FILTERS
  // ========================================

  const visiblePersonnel = useMemo(() => {
    const keyword = search.trim().toLowerCase();

    return personnel.filter((person) => {
      const matchesSearch = [person.displayName, person.email].some((value) =>
        value.toLowerCase().includes(keyword),
      );

      const matchesStatus =
        filter === "All" ||
        (filter === "Active" && person.active) ||
        (filter === "Inactive" && !person.active);

      return matchesSearch && matchesStatus;
    });
  }, [personnel, search, filter]);

  const activeCount = personnel.filter((person) => person.active).length;

  // ========================================
  // FORM HELPERS
  // ========================================

  function updateDraft(values: Partial<AdminDraft>) {
    setDraft((previous) => ({
      ...previous,
      ...values,
    }));

    setFormError("");
  }

  function openAddForm() {
    if (!isAdmin) return;

    setDraft({ ...EMPTY_DRAFT });
    setFormError("");
    setModalVisible(true);
  }

  function closeForm() {
    if (saving) return;

    setModalVisible(false);
    setDraft({ ...EMPTY_DRAFT });
    setFormError("");
  }

  // ========================================
  // CREATE ADMINISTRATOR
  // ========================================

  async function commitForm() {
    if (saving || !isAdmin) return;

    setSaving(true);
    setFormError("");

    try {
      const result = await createAdminAccount({
        displayName: draft.displayName.trim(),
        email: draft.email.trim().toLowerCase(),
      });

      // Account and Firestore profile created.
      setModalVisible(false);
      setDraft({ ...EMPTY_DRAFT });

      if (result.setupEmailSent) {
        Alert.alert(
          "Administrator created",
          "The new administrator account was created successfully.\n\n" +
            `A password-setup email was requested for ${result.email}.\n\n` +
            "Ask the recipient to check their inbox and spam folder.",
        );
      } else {
        Alert.alert(
          "Administrator created — email failed",
          "The administrator account and Firestore profile were created, " +
            "but Firebase could not send the password-setup email.\n\n" +
            `Email: ${result.email}\n\n` +
            "Do not create the account again. The recipient will need " +
            "another password-reset email.",
        );
      }
    } catch (caughtError: unknown) {
      console.error("Admin Management error:", caughtError);

      const message =
        caughtError instanceof Error
          ? caughtError.message
          : "Unable to create administrator account.";

      setFormError(
        message.toLowerCase().includes("permission")
          ? "Permission denied. Verify your administrator access and Firestore Security Rules."
          : message,
      );
    } finally {
      setSaving(false);
    }
  }

  function confirmSave() {
    if (saving || !isAdmin) return;

    const displayName = draft.displayName.trim();
    const email = draft.email.trim().toLowerCase();

    if (displayName.length < 2 || displayName.length > 80) {
      setFormError("Administrator name must contain 2 to 80 characters.");
      return;
    }

    if (
      email.length < 5 ||
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      setFormError("Enter a valid email address.");
      return;
    }

    Alert.alert(
      "Create administrator?",
      `Name: ${displayName}\n` +
        `Email: ${email}\n\n` +
        "This account will have full administrator access to CocoonTrack.\n\n" +
        "The recipient will be sent a link to set their own password.",
      [
        {
          text: "Cancel",
          style: "cancel",
        },
        {
          text: "Create administrator",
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

  // ========================================
  // SCREEN
  // ========================================

  return (
    <Page>
      {/* Back navigation */}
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
        Admin management
      </BodyText>

      <BodyText size={13} tone={colors.muted} style={styles.subtitle}>
        Manage authorized PTRI administrator accounts.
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
            Only active administrators can manage administrator accounts.
          </BodyText>
        </Surface>
      ) : (
        <>
          {/* ADMINISTRATOR OVERVIEW */}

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
                Total administrators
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
                Active administrators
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

          {/* DIRECTORY HEADING */}

          <View style={styles.sectionHeader}>
            <BodyText size={17} weight="bold" tone={colors.primary}>
              Administrator directory
            </BodyText>

            <BodyText size={11} tone={colors.secondary}>
              {personnel.length} admin(s)
            </BodyText>
          </View>

          {/* ADD ADMINISTRATOR */}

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
              Add administrator
            </BodyText>
          </Pressable>

          {/* SEARCH */}

          <View style={styles.searchBox}>
            <Ionicons name="search-outline" size={19} color={colors.muted} />

            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search administrator or email"
              placeholderTextColor="#9BA79D"
              autoCorrect={false}
              style={styles.searchInput}
            />
          </View>

          {/* STATUS FILTERS */}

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

          {/* LOADING */}

          {loading && (
            <Surface style={styles.messageCard}>
              <ActivityIndicator color={colors.primary} />

              <BodyText size={12} tone={colors.muted}>
                Loading administrators...
              </BodyText>
            </Surface>
          )}

          {/* DIRECTORY ERROR */}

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

          {/* ADMINISTRATOR CARDS */}

          {!loading && !error && (
            <View style={styles.directory}>
              {visiblePersonnel.map((person) => (
                <Surface key={person.uid} style={styles.personCard}>
                  <View style={styles.personRow}>
                    <View style={styles.avatar}>
                      <Ionicons
                        name="shield-checkmark-outline"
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
                        Administrator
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
                    No matching administrators found.
                  </BodyText>
                </Surface>
              )}
            </View>
          )}
        </>
      )}

      {/* ======================================
          ADD ADMINISTRATOR MODAL
         ====================================== */}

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
              {/* CLOSE */}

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
                Add administrator
              </BodyText>

              <BodyText
                size={12}
                tone={colors.muted}
                style={styles.modalSubtitle}
              >
                Create an administrator account. The recipient will set their
                password by email.
              </BodyText>

              {/* FORM */}

              <Surface style={styles.formCard}>
                <BodyText
                  size={15}
                  weight="bold"
                  tone={colors.primary}
                  style={styles.formHeading}
                >
                  Administrator information
                </BodyText>

                {/* FULL NAME */}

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
                  onChangeText={(value) =>
                    updateDraft({
                      displayName: value,
                    })
                  }
                  placeholder="Enter administrator name"
                  placeholderTextColor="#9BA79D"
                  maxLength={80}
                  editable={!saving}
                />

                {/* EMAIL */}

                <BodyText
                  size={12}
                  weight="semibold"
                  tone={colors.text}
                  style={styles.inputLabel}
                >
                  Email address *
                </BodyText>

                <TextInput
                  style={styles.input}
                  value={draft.email}
                  onChangeText={(value) =>
                    updateDraft({
                      email: value,
                    })
                  }
                  placeholder="admin@example.com"
                  placeholderTextColor="#9BA79D"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  maxLength={254}
                  editable={!saving}
                />

                {/* FIXED ACCOUNT ROLE */}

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
                    Administrator
                  </BodyText>

                  <Ionicons
                    name="lock-closed-outline"
                    size={17}
                    color={colors.muted}
                  />
                </View>

                {/* EMAIL SETUP INFORMATION */}

                <View style={styles.infoRow}>
                  <Ionicons
                    name="mail-outline"
                    size={20}
                    color={colors.secondary}
                  />

                  <View style={styles.infoText}>
                    <BodyText size={12} weight="semibold" tone={colors.primary}>
                      Password setup by email
                    </BodyText>

                    <BodyText
                      size={11}
                      tone={colors.muted}
                      style={styles.infoDescription}
                    >
                      Firebase will generate the account UID automatically and
                      request an email link so the new administrator can choose
                      their password.
                    </BodyText>
                  </View>
                </View>
              </Surface>

              {/* FORM ERROR */}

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

              {/* SUBMIT */}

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
                      name="mail-outline"
                      size={20}
                      color={colors.surface}
                    />

                    <BodyText size={14} weight="bold" tone={colors.surface}>
                      Create administrator & send email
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

// ==========================================
// STYLES
// ==========================================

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
    lineHeight: 18,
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

  readOnlyField: {
    height: 50,
    borderRadius: radius.small,
    paddingHorizontal: 14,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "space-between",
    flexDirection: "row",
  },

  infoRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 11,
    marginTop: 21,
  },

  infoText: {
    flex: 1,
  },

  infoDescription: {
    marginTop: 6,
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
    minHeight: 53,
    paddingHorizontal: 12,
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

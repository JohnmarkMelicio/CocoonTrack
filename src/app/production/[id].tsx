import { useEffect, useState } from "react";

import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

import { router, useLocalSearchParams } from "expo-router";

import Ionicons from "@expo/vector-icons/Ionicons";

import { doc, getDoc } from "firebase/firestore";

import { db } from "@/services/firebase/config";

import { BodyText, Page, Surface } from "@/components/ui/kit";

import {
  subscribeToProductionRecord,
  type ProductionRecord,
} from "@/features/production/productionService";

import { colors, radius } from "@/theme/tokens";

// ==========================================
// REUSABLE INFORMATION ROW
// ==========================================

function InformationRow({
  label,
  value,
  last = false,
}: {
  label: string;
  value: string;
  last?: boolean;
}) {
  return (
    <View style={[styles.informationRow, last && styles.lastRow]}>
      <BodyText size={12} tone={colors.muted} style={styles.informationLabel}>
        {label}
      </BodyText>

      <BodyText
        size={12}
        weight="semibold"
        tone={colors.text}
        style={styles.informationValue}
      >
        {value}
      </BodyText>
    </View>
  );
}

// ==========================================
// PRODUCTION DETAILS SCREEN
// ==========================================

export default function ProductionDetailsScreen() {
  const { id } = useLocalSearchParams<{
    id: string;
  }>();

  const recordId = typeof id === "string" ? id : "";

  const [record, setRecord] = useState<ProductionRecord | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [recordedByName, setRecordedByName] = useState("");

  // ==========================================
  // LOAD PRODUCTION RECORD FROM FIRESTORE
  // ==========================================

  useEffect(() => {
    if (!recordId) {
      setError("Invalid production record.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");

    const unsubscribe = subscribeToProductionRecord(
      recordId,

      (item) => {
        setRecord(item);
        setError("");
        setLoading(false);
      },

      (firebaseError) => {
        console.error("Production details error:", firebaseError);

        setError(
          firebaseError.code === "permission-denied"
            ? "You do not have permission to view this record."
            : "Unable to load the production record.",
        );

        setRecord(null);
        setLoading(false);
      },
    );

    return () => unsubscribe();
  }, [recordId]);

  // ==========================================
  // LOAD PERSONNEL INFORMATION
  // ==========================================

  useEffect(() => {
    // Always use a string for the Firebase UID.
    // This prevents the TypeScript error.
    const uid: string = record?.recordedBy ?? "";

    setRecordedByName("");

    if (!uid) {
      return;
    }

    let cancelled = false;

    async function loadPersonnel() {
      try {
        // Read the user profile from Firestore.
        const userReference = doc(db, "users", uid);

        const userSnapshot = await getDoc(userReference);

        if (!cancelled && userSnapshot.exists()) {
          const userData = userSnapshot.data();

          const name = userData.displayName;

          if (typeof name === "string" && name.trim().length > 0) {
            setRecordedByName(name);
          }
        }
      } catch (firebaseError) {
        console.warn("Unable to load personnel information:", firebaseError);

        // If another user's profile is restricted,
        // the application will display a fallback ID.
      }
    }

    void loadPersonnel();

    return () => {
      cancelled = true;
    };
  }, [record?.recordedBy]);

  // ==========================================
  // NAVIGATION
  // ==========================================

  function goBack() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)/production");
    }
  }

  // ==========================================
  // LOADING SCREEN
  // ==========================================

  if (loading) {
    return (
      <Page>
        <View style={styles.stateContainer}>
          <ActivityIndicator size="large" color={colors.primary} />

          <BodyText size={13} tone={colors.muted} style={styles.stateText}>
            Loading production details...
          </BodyText>
        </View>
      </Page>
    );
  }

  // ==========================================
  // ERROR OR MISSING RECORD
  // ==========================================

  if (error || !record) {
    return (
      <Page>
        <Pressable style={styles.backButton} onPress={goBack}>
          <Ionicons name="arrow-back" size={21} color={colors.primary} />

          <BodyText size={13} weight="semibold" tone={colors.primary}>
            Production
          </BodyText>
        </Pressable>

        <Surface style={styles.stateContainer}>
          <Ionicons
            name="document-text-outline"
            size={37}
            color={colors.secondary}
          />

          <BodyText
            size={18}
            weight="bold"
            tone={colors.primary}
            style={styles.stateText}
          >
            {error ? "Unable to load record" : "Record not found"}
          </BodyText>

          <BodyText size={12} tone={colors.muted} style={styles.stateText}>
            {error || "The requested production record does not exist."}
          </BodyText>
        </Surface>

        <Pressable
          style={styles.primaryButton}
          onPress={() => router.replace("/(tabs)/production")}
        >
          <BodyText size={14} weight="bold" tone={colors.surface}>
            Back to production
          </BodyText>
        </Pressable>
      </Page>
    );
  }

  // Show the personnel name, or a fallback user ID.
  const personnel = recordedByName || `User ${record.recordedBy.slice(0, 8)}…`;

  // ==========================================
  // MAIN PRODUCTION DETAILS UI
  // ==========================================

  return (
    <Page>
      {/* Back navigation */}
      <Pressable
        style={styles.backButton}
        onPress={goBack}
        accessibilityRole="button"
      >
        <Ionicons name="arrow-back" size={21} color={colors.primary} />

        <BodyText size={13} weight="semibold" tone={colors.primary}>
          Production
        </BodyText>
      </Pressable>

      {/* Page heading */}
      <BodyText size={13} weight="semibold" tone={colors.secondary}>
        CocoonTrack
      </BodyText>

      <BodyText
        size={27}
        weight="bold"
        tone={colors.primary}
        style={styles.pageTitle}
      >
        Production details
      </BodyText>

      <BodyText size={13} tone={colors.muted} style={styles.subtitle}>
        View recorded production information.
      </BodyText>

      {/* Production summary card */}
      <View style={styles.hero}>
        <View style={styles.heroHeader}>
          <View style={styles.heroIcon}>
            <Ionicons
              name={
                record.product === "Cocoon" ? "leaf-outline" : "layers-outline"
              }
              size={27}
              color={colors.surface}
            />
          </View>

          <View style={styles.heroBadge}>
            <BodyText size={11} weight="semibold" tone={colors.surface}>
              {record.product}
              {record.isDemo ? " · Sample" : ""}
            </BodyText>
          </View>
        </View>

        <BodyText size={12} tone="#DCE9DC" style={styles.heroLabel}>
          Production batch
        </BodyText>

        <BodyText
          size={25}
          weight="bold"
          tone={colors.surface}
          style={styles.batchNumber}
        >
          {record.batchId}
        </BodyText>

        <View style={styles.heroDivider} />

        <BodyText size={12} tone="#DCE9DC">
          Quantity produced
        </BodyText>

        <BodyText
          size={31}
          weight="bold"
          tone={colors.surface}
          style={styles.quantity}
        >
          {record.quantityProducedKg.toFixed(3)}
          <BodyText size={15} tone="#DCE9DC">
            {" "}
            kg
          </BodyText>
        </BodyText>
      </View>

      {/* Record information */}
      <BodyText
        size={17}
        weight="bold"
        tone={colors.primary}
        style={styles.sectionTitle}
      >
        Record information
      </BodyText>

      <BodyText size={12} tone={colors.muted} style={styles.sectionCaption}>
        Information about this production activity
      </BodyText>

      <Surface style={styles.detailsCard}>
        <InformationRow label="Production record ID" value={record.id} />

        <InformationRow label="Batch ID" value={record.batchId} />

        <InformationRow label="Product" value={record.product} />

        <InformationRow label="Production date" value={record.productionDate} />

        <InformationRow
          label="Quantity produced"
          value={`${record.quantityProducedKg.toFixed(3)} kg`}
        />

        <InformationRow label="Recorded by" value={personnel} />

        <InformationRow label="Date recorded" value={record.createdAt} last />
      </Surface>

      {/* Production notes */}
      <BodyText
        size={17}
        weight="bold"
        tone={colors.primary}
        style={styles.notesTitle}
      >
        Production notes
      </BodyText>

      <Surface style={styles.notesCard}>
        <BodyText
          size={13}
          tone={record.notes.trim() ? colors.text : colors.muted}
          style={styles.notesText}
        >
          {record.notes.trim() || "No additional notes recorded."}
        </BodyText>
      </Surface>

      {/* Back button */}
      <Pressable
        style={styles.outlineButton}
        onPress={goBack}
        accessibilityRole="button"
      >
        <Ionicons name="arrow-back-outline" size={19} color={colors.primary} />

        <BodyText size={13} weight="semibold" tone={colors.primary}>
          Back to production
        </BodyText>
      </Pressable>
    </Page>
  );
}

// ==========================================
// STYLES
// ==========================================

const styles = StyleSheet.create({
  backButton: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 9,
    marginBottom: 27,
  },

  pageTitle: {
    marginTop: 5,
    letterSpacing: -0.6,
  },

  subtitle: {
    marginTop: 7,
    marginBottom: 23,
  },

  hero: {
    padding: 21,
    backgroundColor: colors.primary,
    borderRadius: radius.large,
    marginBottom: 29,
  },

  heroHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  heroIcon: {
    width: 46,
    height: 46,
    backgroundColor: "#405B46",
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },

  heroBadge: {
    borderWidth: 1,
    borderColor: "#729078",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },

  heroLabel: {
    marginTop: 17,
  },

  batchNumber: {
    marginTop: 5,
  },

  heroDivider: {
    height: 1,
    backgroundColor: "#607C67",
    marginVertical: 20,
  },

  quantity: {
    marginTop: 6,
  },

  sectionTitle: {
    marginBottom: 6,
  },

  sectionCaption: {
    marginBottom: 14,
  },

  detailsCard: {
    paddingHorizontal: 17,
    paddingVertical: 3,
  },

  informationRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.faint,
  },

  lastRow: {
    borderBottomWidth: 0,
  },

  informationLabel: {
    flex: 1,
    paddingRight: 12,
  },

  informationValue: {
    flex: 1.25,
    textAlign: "right",
  },

  notesTitle: {
    marginTop: 26,
    marginBottom: 13,
  },

  notesCard: {
    padding: 18,
  },

  notesText: {
    lineHeight: 21,
  },

  outlineButton: {
    minHeight: 51,
    marginTop: 23,
    marginBottom: 13,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: radius.small,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 9,
  },

  primaryButton: {
    minHeight: 51,
    borderRadius: radius.small,
    backgroundColor: colors.primary,
    justifyContent: "center",
    alignItems: "center",
    marginTop: 16,
  },

  stateContainer: {
    alignItems: "center",
    justifyContent: "center",
    padding: 28,
    marginBottom: 18,
  },

  stateText: {
    marginTop: 12,
    textAlign: "center",
  },
});

import React, { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { ActionButton, BodyText, Page, SectionHeading, Surface } from '@/components/ui/kit';
import { useAuth } from '@/features/auth/AuthProvider';
import { colors } from '@/theme/tokens';

export default function MoreScreen() {
  const { user, logOut } = useAuth();
  const [busy, setBusy] = useState(false);

  const confirmLogout = () => {
    Alert.alert('Sign out', 'Do you want to sign out of CocoonTrack?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out',
        style: 'destructive',
        onPress: async () => {
          if (busy) return;
          setBusy(true);
          try {
            await logOut();
            // The route guard automatically returns to Login.
          } catch {
            Alert.alert('Sign-out failed', 'Please try again.');
            setBusy(false);
          }
        },
      },
    ]);
  };

  return (
    <Page>
      <BodyText size={13} weight="semibold" tone={colors.secondary}>CocoonTrack</BodyText>
      <BodyText size={27} weight="bold" tone={colors.primary} style={styles.title}>
        More
      </BodyText>
      <BodyText size={13} tone={colors.muted} style={styles.subtitle}>
        Your account and app information.
      </BodyText>

      <SectionHeading title="Signed-in account" />
      <Surface style={styles.accountCard}>
        <View style={styles.userIcon}>
          <Ionicons name="person-outline" size={25} color={colors.secondary} />
        </View>
        <View style={{ flex: 1 }}>
          <BodyText weight="semibold" size={14} tone={colors.primary}>
            {user?.email ?? 'Signed-in user'}
          </BodyText>
          <BodyText size={11} tone={colors.muted} style={{ marginTop: 4 }}>
            Signed in through Firebase Authentication
          </BodyText>
        </View>
      </Surface>

      <View style={styles.infoBox}>
        <Ionicons name="information-circle-outline" size={19} color={colors.secondary} />
        <BodyText size={12} tone={colors.muted} style={{ flex: 1, lineHeight: 19 }}>
          Inventory and production screens still show demo data. Firebase database integration and staff permissions are next.
        </BodyText>
      </View>

      <ActionButton
        label={busy ? 'Signing out...' : 'Sign out'}
        icon="log-out-outline"
        variant="outline"
        onPress={confirmLogout}
      />
    </Page>
  );
}

const styles = StyleSheet.create({
  title: { letterSpacing: -0.6, marginTop: 6 },
  subtitle: { marginTop: 7, marginBottom: 26 },
  accountCard: { flexDirection: 'row', gap: 13, alignItems: 'center', marginBottom: 20 },
  userIcon: { height: 46, width: 46, borderRadius: 14, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  infoBox: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', backgroundColor: colors.primarySoft, borderRadius: 12, padding: 15, marginBottom: 22 },
});

import React, { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { FirebaseError } from 'firebase/app';
import { sendPasswordResetEmail, signInWithEmailAndPassword } from 'firebase/auth';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';

import { ActionButton, BodyText, Surface } from '@/components/ui/kit';
import { REMEMBER_SESSION_KEY } from '@/features/auth/AuthProvider';
import { auth } from '@/services/firebase/config';
import { colors, fonts, radius } from '@/theme/tokens';

function describeSignInError(error: unknown) {
  if (error instanceof FirebaseError) {
    switch (error.code) {
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
      case 'auth/invalid-login-credentials':
        return 'Email or password is incorrect. Try again.';
      case 'auth/user-disabled':
        return 'This account has been disabled. Contact your administrator.';
      case 'auth/too-many-requests':
        return 'Too many attempts. Try again later.';
      case 'auth/network-request-failed':
        return 'Please check your internet connection and try again.';
    }
  }
  return 'Could not sign in. Please try again.';
}

export default function LoginScreen() {
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [resettingPassword, setResettingPassword] = useState(false);

  const isValidEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

  const signIn = async () => {
    if (signingIn) return;
    const normalizedEmail = email.trim();
    if (!normalizedEmail || !password) {
      Alert.alert('Missing information', 'Enter your email and password.');
      return;
    }
    if (!isValidEmail(normalizedEmail)) {
      Alert.alert('Invalid email', 'Please enter a valid email address.');
      return;
    }

    setSigningIn(true);
    try {
      // Firebase handles authentication; this preference is only for app restarts.
      await AsyncStorage.setItem(REMEMBER_SESSION_KEY, rememberMe ? 'yes' : 'no');
      await signInWithEmailAndPassword(auth, normalizedEmail, password);
      setPassword('');
      // AuthProvider and Stack.Protected perform navigation after authentication succeeds.
    } catch (error) {
      Alert.alert('Sign-in failed', describeSignInError(error));
    } finally {
      setSigningIn(false);
    }
  };

  const handleForgotPassword = async () => {
    if (resettingPassword) return;
    const normalizedEmail = email.trim();
    if (!isValidEmail(normalizedEmail)) {
      Alert.alert('Email required', 'Enter your valid email address first, then tap Forgot password.');
      return;
    }
    setResettingPassword(true);
    try {
      await sendPasswordResetEmail(auth, normalizedEmail);
      Alert.alert('Check your email', 'If the address is eligible, Firebase will send password-reset instructions.');
    } catch (error) {
      if (error instanceof FirebaseError && error.code === 'auth/network-request-failed') {
        Alert.alert('Connection error', 'Please check your internet connection.');
      } else if (error instanceof FirebaseError && error.code === 'auth/too-many-requests') {
        Alert.alert('Please try later', 'Too many reset attempts. Try again later.');
      } else {
        Alert.alert('Reset unavailable', 'Unable to request a password reset at this time.');
      }
    } finally {
      setResettingPassword(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <StatusBar barStyle="dark-content" backgroundColor={colors.background} />
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 30 },
        ]}
      >
        <View style={styles.brandBlock}>
          <View style={styles.brandIcon}>
            <Ionicons name="leaf-outline" size={31} color={colors.surface} />
          </View>
          <BodyText size={29} weight="bold" tone={colors.primary} style={styles.brandName}>
            CocoonTrack
          </BodyText>
          <BodyText size={13} tone={colors.secondary} style={styles.tagline}>
            Cocoon & Raw Silk Production and Inventory
          </BodyText>
          <BodyText size={11} tone={colors.muted} style={styles.institute}>
            Philippine Textile Research Institute
          </BodyText>
        </View>

        <Surface style={styles.formCard}>
          <View style={styles.cardTop}>
            <View>
              <BodyText size={24} weight="bold" tone={colors.primary}>Welcome back</BodyText>
              <BodyText size={12} tone={colors.muted} style={styles.intro}>
                Sign in to continue to CocoonTrack
              </BodyText>
            </View>
            <View style={styles.cardIcon}>
              <Ionicons name="shield-checkmark-outline" size={22} color={colors.secondary} />
            </View>
          </View>

          <BodyText weight="semibold" size={12} style={styles.label}>
            Email address
          </BodyText>
          <View style={styles.inputRow}>
            <Ionicons name="mail-outline" size={19} color={colors.muted} />
            <TextInput
              style={styles.input}
              placeholder="you@example.com"
              placeholderTextColor="#9BA79D"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              value={email}
              onChangeText={setEmail}
              accessibilityLabel="Email address"
            />
          </View>

          <BodyText weight="semibold" size={12} style={styles.label}>
            Password
          </BodyText>
          <View style={styles.inputRow}>
            <Ionicons name="lock-closed-outline" size={19} color={colors.muted} />
            <TextInput
              style={styles.input}
              placeholder="Enter password"
              placeholderTextColor="#9BA79D"
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              value={password}
              onChangeText={setPassword}
              accessibilityLabel="Password"
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
              onPress={() => setShowPassword((previous) => !previous)}
              hitSlop={8}
            >
              <Ionicons
                name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                size={20}
                color={colors.secondary}
              />
            </Pressable>
          </View>

          <View style={styles.options}>
            <Pressable
              style={styles.rememberRow}
              onPress={() => setRememberMe((previous) => !previous)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: rememberMe }}
            >
              <View style={[styles.checkbox, rememberMe && styles.checkboxActive]}>
                {rememberMe && <Ionicons name="checkmark" color={colors.surface} size={14} />}
              </View>
              <BodyText size={12}>Remember me</BodyText>
            </Pressable>
            <Pressable hitSlop={8} onPress={handleForgotPassword} disabled={resettingPassword}>
              <BodyText size={12} weight="semibold" tone={colors.secondary}>
                {resettingPassword ? 'Sending...' : 'Forgot password?'}
              </BodyText>
            </Pressable>
          </View>

          <ActionButton
            label={signingIn ? 'Signing in...' : 'Sign in'}
            icon="arrow-forward"
            onPress={signIn}
          />

          <View style={styles.secureNotice}>
            <Ionicons name="information-circle-outline" size={17} color={colors.secondary} />
            <BodyText size={11} tone={colors.muted} style={{ flex: 1, lineHeight: 17 }}>
              Sign-in uses Firebase Authentication. Only registered test accounts can sign in.
            </BodyText>
          </View>
        </Surface>

        <BodyText size={11} tone={colors.muted} style={styles.footer}>
          CocoonTrack · Android application
        </BodyText>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 20 },
  brandBlock: { alignItems: 'center', marginBottom: 30 },
  brandIcon: {
    width: 66, height: 66, borderRadius: 20, backgroundColor: colors.primary,
    justifyContent: 'center', alignItems: 'center', marginBottom: 13,
  },
  brandName: { letterSpacing: -0.7 },
  tagline: { textAlign: 'center', maxWidth: 300, lineHeight: 20, marginTop: 8 },
  institute: { textAlign: 'center', marginTop: 8 },
  formCard: { padding: 22, borderRadius: radius.large },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 22 },
  cardIcon: {
    width: 40, height: 40, borderRadius: 12, backgroundColor: colors.primarySoft,
    alignItems: 'center', justifyContent: 'center', marginLeft: 8,
  },
  intro: { marginTop: 7, lineHeight: 18 },
  label: { marginBottom: 8 },
  inputRow: {
    backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border,
    borderRadius: radius.small, height: 52, paddingHorizontal: 13,
    flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 20,
  },
  input: { flex: 1, height: '100%', color: colors.text, fontFamily: fonts.regular, fontSize: 13 },
  options: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 22 },
  rememberRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  checkbox: {
    height: 19, width: 19, borderRadius: 5, borderWidth: 1,
    borderColor: colors.secondary, justifyContent: 'center', alignItems: 'center',
  },
  checkboxActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  secureNotice: {
    marginTop: 18, backgroundColor: colors.faint, borderRadius: 10,
    padding: 12, flexDirection: 'row', alignItems: 'flex-start', gap: 8,
  },
  footer: { textAlign: 'center', marginTop: 22 },
});

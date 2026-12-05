import Ionicons from "@expo/vector-icons/Ionicons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { FirebaseError } from "firebase/app";
import {
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
} from "firebase/auth";
import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  ImageBackground,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BodyText } from "@/components/ui/kit";
import { REMEMBER_SESSION_KEY } from "@/features/auth/AuthProvider";
import { auth } from "@/services/firebase/config";
import { colors, fonts } from "@/theme/tokens";

// Static artwork only. Paths assume this file is src/app/login.tsx.
const cocoonSilkIcon = require("../../../assets/images/cocoon-silk-icon.png");
const silkTopArt = require("../../../assets/images/login-silk-top.png");
const landscapeArt = require("../../../assets/images/login-landscape.png");
const bannerArt = require("../../../assets/images/login-cocoon-banner.png");
const silkFooterArt = require("../../../assets/images/login-silk-footer.png");

const palette = {
  background: "#F7F8F4",
  green: colors.primary,
  mutedGreen: colors.secondary,
  cream: "#F3F1E8",
  paleGreen: "#EBF1E9",
  border: "#DCE5DC",
  white: "#FFFFFF",
};

function describeSignInError(error: unknown): string {
  if (error instanceof FirebaseError) {
    switch (error.code) {
      case "auth/invalid-credential":
      case "auth/wrong-password":
      case "auth/user-not-found":
      case "auth/invalid-login-credentials":
        return "Email or password is incorrect. Try again.";
      case "auth/user-disabled":
        return "This account has been disabled. Contact your administrator.";
      case "auth/too-many-requests":
        return "Too many attempts. Try again later.";
      case "auth/network-request-failed":
        return "Please check your internet connection and try again.";
    }
  }
  return "Could not sign in. Please try again.";
}

export default function LoginScreen() {
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [resettingPassword, setResettingPassword] = useState(false);

  const isValidEmail = (value: string): boolean =>
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

  // Keep the exact sign-in and Remember Me behavior from the existing screen.
  const signIn = async () => {
    if (signingIn) return;
    const normalizedEmail = email.trim();

    if (!normalizedEmail || !password) {
      Alert.alert("Missing information", "Enter your email and password.");
      return;
    }
    if (!isValidEmail(normalizedEmail)) {
      Alert.alert("Invalid email", "Please enter a valid email address.");
      return;
    }

    setSigningIn(true);
    try {
      // AuthProvider reads this value on the first Firebase auth event.
      await AsyncStorage.setItem(
        REMEMBER_SESSION_KEY,
        rememberMe ? "yes" : "no",
      );
      await signInWithEmailAndPassword(auth, normalizedEmail, password);
      setPassword("");
      // AuthProvider / protected routing handles navigation after sign-in.
    } catch (error) {
      Alert.alert("Sign-in failed", describeSignInError(error));
    } finally {
      setSigningIn(false);
    }
  };

  const handleForgotPassword = async () => {
    if (resettingPassword) return;
    const normalizedEmail = email.trim();

    if (!isValidEmail(normalizedEmail)) {
      Alert.alert(
        "Email required",
        "Enter your valid email address first, then tap Forgot password.",
      );
      return;
    }

    setResettingPassword(true);
    try {
      await sendPasswordResetEmail(auth, normalizedEmail);
      Alert.alert(
        "Check your email",
        "If the address is eligible, Firebase will send password-reset instructions.",
      );
    } catch (error) {
      if (
        error instanceof FirebaseError &&
        error.code === "auth/network-request-failed"
      ) {
        Alert.alert(
          "Connection error",
          "Please check your internet connection.",
        );
      } else if (
        error instanceof FirebaseError &&
        error.code === "auth/too-many-requests"
      ) {
        Alert.alert(
          "Please try later",
          "Too many reset attempts. Try again later.",
        );
      } else {
        Alert.alert(
          "Reset unavailable",
          "Unable to request a password reset at this time.",
        );
      }
    } finally {
      setResettingPassword(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <StatusBar barStyle="dark-content" backgroundColor={palette.background} />

      {/* Decorative silk illustrations; they don't intercept touches. */}
      <Image
        source={silkTopArt}
        resizeMode="stretch"
        style={styles.silkTop}
        accessibilityElementsHidden
        importantForAccessibility="no"
      />
      <Image
        source={silkFooterArt}
        resizeMode="stretch"
        style={styles.silkFooter}
        accessibilityElementsHidden
        importantForAccessibility="no"
      />

      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 27 },
        ]}
      >
        {/* The original Cocoon and Raw Silk icon from assets/images. */}
        <View style={styles.brandBlock}>
          <View style={styles.logoFrame}>
            <Image
              source={cocoonSilkIcon}
              style={styles.logoImage}
              resizeMode="contain"
              accessibilityLabel="Cocoons and raw silk emblem"
            />
          </View>

          <BodyText
            size={34}
            weight="bold"
            tone={colors.primary}
            style={styles.brandName}
          >
            CocoonTrack
          </BodyText>
          <BodyText size={12} tone={colors.secondary} style={styles.tagline}>
            Cocoon & Raw Silk Production and Inventory
          </BodyText>
          <View style={styles.instituteRow}>
            <View style={styles.instituteRule} />
            <BodyText size={10} tone={colors.muted} style={styles.institute}>
              Philippine Textile Research Institute
            </BodyText>
            <View style={styles.instituteRule} />
          </View>
        </View>

        <Image
          source={landscapeArt}
          resizeMode="stretch"
          style={styles.landscape}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />

        <View style={styles.formCard}>
          {/* Decorative cocoon/leaf/banner art is a separate local PNG. */}
          <ImageBackground
            source={bannerArt}
            imageStyle={styles.bannerImage}
            resizeMode="stretch"
            style={styles.welcomeBanner}
          >
            <BodyText
              size={25}
              weight="bold"
              tone="#FFFFFF"
              style={styles.welcomeTitle}
            >
              Welcome back
            </BodyText>
            <BodyText size={12} tone="#F2F5E9" style={styles.welcomeSubtitle}>
              Sign in to continue to CocoonTrack
            </BodyText>
            <View style={styles.bannerShield}>
              <Ionicons
                name="shield-checkmark-outline"
                color="#47773B"
                size={24}
              />
            </View>
          </ImageBackground>

          <View style={styles.formBody}>
            <BodyText
              size={13}
              weight="semibold"
              tone={colors.text}
              style={styles.label}
            >
              Email address
            </BodyText>
            <View style={styles.inputRow}>
              <Ionicons
                name="mail-outline"
                size={20}
                color={colors.secondary}
              />
              <TextInput
                style={styles.input}
                placeholder="you@example.com"
                placeholderTextColor="#9BA79D"
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                textContentType="emailAddress"
                value={email}
                onChangeText={setEmail}
                accessibilityLabel="Email address"
                editable={!signingIn}
              />
            </View>

            <BodyText
              size={13}
              weight="semibold"
              tone={colors.text}
              style={styles.label}
            >
              Password
            </BodyText>
            <View style={styles.inputRow}>
              <Ionicons
                name="lock-closed-outline"
                size={20}
                color={colors.secondary}
              />
              <TextInput
                style={styles.input}
                placeholder="Enter password"
                placeholderTextColor="#9BA79D"
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="password"
                textContentType="password"
                value={password}
                onChangeText={setPassword}
                accessibilityLabel="Password"
                editable={!signingIn}
                onSubmitEditing={() => {
                  void signIn();
                }}
                returnKeyType="go"
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  showPassword ? "Hide password" : "Show password"
                }
                onPress={() => setShowPassword((previous) => !previous)}
                hitSlop={12}
                style={styles.eyeButton}
              >
                <Ionicons
                  name={showPassword ? "eye-off-outline" : "eye-outline"}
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
                disabled={signingIn}
              >
                <View
                  style={[styles.checkbox, rememberMe && styles.checkboxActive]}
                >
                  {rememberMe && (
                    <Ionicons name="checkmark" color="#FFFFFF" size={14} />
                  )}
                </View>
                <BodyText size={12} tone={colors.text}>
                  Remember me
                </BodyText>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                hitSlop={8}
                onPress={() => {
                  void handleForgotPassword();
                }}
                disabled={resettingPassword || signingIn}
              >
                <BodyText size={12} weight="semibold" tone={colors.secondary}>
                  {resettingPassword ? "Sending..." : "Forgot password?"}
                </BodyText>
              </Pressable>
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Sign in"
              onPress={() => {
                void signIn();
              }}
              disabled={signingIn || resettingPassword}
              style={({ pressed }) => [
                styles.signInButton,
                (pressed || signingIn) && styles.signInPressed,
              ]}
            >
              {signingIn ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Ionicons name="arrow-forward" size={20} color="#FFFFFF" />
              )}
              <BodyText size={15} weight="bold" tone="#FFFFFF">
                {signingIn ? "Signing in..." : "Sign in"}
              </BodyText>
            </Pressable>
          </View>
        </View>

        <BodyText size={11} tone={colors.muted} style={styles.footer}>
          CocoonTrack · Android application
        </BodyText>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: palette.background,
  },
  silkTop: {
    position: "absolute",
    top: 0,
    left: 0,
    width: "100%",
    height: 180,
    opacity: 0.68,
  },
  silkFooter: {
    position: "absolute",
    bottom: 0,
    left: 0,
    width: "100%",
    height: 165,
    opacity: 0.72,
  },
  content: {
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 15,
  },
  brandBlock: {
    width: "100%",
    maxWidth: 520,
    alignItems: "center",
    marginBottom: 5,
  },
  logoFrame: {
    width: 90,
    height: 90,
    borderRadius: 27,
    backgroundColor: palette.green,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 11,
    shadowColor: palette.green,
    shadowOpacity: 0.18,
    shadowOffset: { width: 0, height: 5 },
    shadowRadius: 11,
    elevation: 4,
  },
  logoImage: { width: 90, height: 90, borderRadius: 27 },
  brandName: {
    fontFamily: Platform.OS === "ios" ? "Georgia" : "serif",
    fontWeight: "bold",
    letterSpacing: -1.35,
    textAlign: "center",
  },
  tagline: {
    textAlign: "center",
    maxWidth: 330,
    lineHeight: 20,
    marginTop: 3,
  },
  instituteRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    marginTop: 7,
  },
  instituteRule: {
    width: 19,
    height: 1,
    backgroundColor: "#A5B5A6",
  },
  institute: { textAlign: "center" },
  landscape: {
    width: "112%",
    maxWidth: 590,
    height: 84,
    marginBottom: -20,
    opacity: 0.84,
  },
  formCard: {
    width: "100%",
    maxWidth: 520,
    backgroundColor: palette.white,
    borderRadius: 25,
    borderColor: "#E1E8E1",
    borderWidth: 1,
    overflow: "hidden",
    elevation: 6,
    shadowColor: "#193F2B",
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 7 },
  },
  welcomeBanner: {
    height: 147,
    paddingHorizontal: 22,
    paddingTop: 23,
    overflow: "hidden",
  },
  bannerImage: {
    borderTopLeftRadius: 25,
    borderTopRightRadius: 25,
  },
  welcomeTitle: {
    fontFamily: Platform.OS === "ios" ? "Georgia" : "serif",
    fontWeight: "bold",
    letterSpacing: -0.6,
    maxWidth: "65%",
  },
  welcomeSubtitle: {
    marginTop: 4,
    lineHeight: 17,
    maxWidth: "61%",
  },
  bannerShield: {
    position: "absolute",
    left: 26,
    bottom: 4,
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "#F7F8F1",
    borderColor: "#D8E4D8",
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    elevation: 2,
  },
  formBody: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 20,
  },
  label: {
    marginBottom: 9,
  },
  inputRow: {
    borderWidth: 1,
    borderColor: "#D5DED3",
    borderRadius: 13,
    backgroundColor: "#FCFDFB",
    height: 53,
    paddingHorizontal: 13,
    flexDirection: "row",
    gap: 10,
    alignItems: "center",
    marginBottom: 15,
  },
  input: {
    flex: 1,
    height: "100%",
    color: colors.text,
    fontFamily: fonts.regular,
    fontSize: 13,
  },
  eyeButton: { paddingVertical: 8, paddingLeft: 3 },
  options: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 19,
    gap: 9,
  },
  rememberRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  checkbox: {
    height: 20,
    width: 20,
    borderRadius: 5,
    borderWidth: 1.3,
    borderColor: colors.secondary,
    backgroundColor: palette.white,
    justifyContent: "center",
    alignItems: "center",
  },
  checkboxActive: {
    backgroundColor: palette.green,
    borderColor: palette.green,
  },
  signInButton: {
    height: 54,
    borderRadius: 13,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#183F2A",
    shadowColor: "#163A24",
    shadowOpacity: 0.19,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  signInPressed: { opacity: 0.8 },
  secureNotice: {
    marginTop: 17,
    padding: 12,
    borderRadius: 11,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 9,
    backgroundColor: palette.paleGreen,
  },
  noticeText: { flex: 1, lineHeight: 17 },
  footer: {
    textAlign: "center",
    marginTop: 23,
    marginBottom: 8,
  },
});

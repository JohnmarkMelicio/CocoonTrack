import { Stack } from "expo-router";

import { ActivityIndicator, View } from "react-native";

import { useFonts } from "expo-font";

import { SafeAreaProvider } from "react-native-safe-area-context";

import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from "@expo-google-fonts/inter";

import { AuthProvider, useAuth } from "@/features/auth/AuthProvider";

import { colors } from "@/theme/tokens";

function RootNavigator() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <View
        style={{
          flex: 1,
          justifyContent: "center",
          alignItems: "center",
          backgroundColor: colors.background,
        }}
      >
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: {
          backgroundColor: colors.background,
        },
      }}
    >
      <Stack.Screen name="index" />

      {/* Authentication */}
      <Stack.Protected guard={!user}>
        <Stack.Screen name="(auth)/login" />
      </Stack.Protected>

      {/* Authenticated application */}
      <Stack.Protected guard={!!user}>
        <Stack.Screen name="(tabs)" />

        {/* Inventory */}
        <Stack.Screen name="inventory/[id]" />
        <Stack.Screen name="inventory/add" />
        <Stack.Screen name="inventory/edit/[id]" />

        {/* Production */}
        <Stack.Screen name="production/add" />
        <Stack.Screen name="production/[id]" />

        {/* Reports */}
        <Stack.Screen name="reports" />

        {/* Staff Management */}
        <Stack.Screen name="staff" />

        {/* Farmer Management */}
        <Stack.Screen name="farmers" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  if (!fontsLoaded) {
    return null;
  }

  return (
    <SafeAreaProvider>
      <AuthProvider>
        <RootNavigator />
      </AuthProvider>
    </SafeAreaProvider>
  );
}

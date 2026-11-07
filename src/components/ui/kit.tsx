import React, { type ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  type TextProps,
  type TextStyle,
  View,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors, fonts, radius } from '@/theme/tokens';

type Weight = keyof typeof fonts;

type BodyTextProps = TextProps & {
  children: ReactNode;
  size?: number;
  weight?: Weight;
  tone?: string;
  style?: TextStyle | TextStyle[];
};

export function BodyText({
  children,
  size = 14,
  weight = 'regular',
  tone = colors.text,
  style,
  ...rest
}: BodyTextProps) {
  return (
    <Text
      {...rest}
      style={[{ color: tone, fontFamily: fonts[weight], fontSize: size }, style]}
    >
      {children}
    </Text>
  );
}

export function Page({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.page}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.background} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.pageContent,
          { paddingTop: insets.top + 18 },
          style,
        ]}
      >
        {children}
      </ScrollView>
    </View>
  );
}

export function Surface({
  children,
  style,
}: {
  children: ReactNode;
  style?: ViewStyle | ViewStyle[];
}) {
  return <View style={[styles.surface, style]}>{children}</View>;
}

export function SectionHeading({
  title,
  caption,
}: {
  title: string;
  caption?: string;
}) {
  return (
    <View style={styles.sectionHeading}>
      <BodyText size={18} weight="bold" tone={colors.primary}>{title}</BodyText>
      {caption ? <BodyText size={12} tone={colors.muted}>{caption}</BodyText> : null}
    </View>
  );
}

export function LabelPill({ text }: { text: string }) {
  return (
    <View style={styles.pill}>
      <BodyText size={11} weight="semibold" tone={colors.secondary}>{text}</BodyText>
    </View>
  );
}

export function ActionButton({
  label,
  onPress,
  icon,
  variant = 'primary',
}: {
  label: string;
  onPress: () => void;
  icon?: React.ComponentProps<typeof Ionicons>['name'];
  variant?: 'primary' | 'outline';
}) {
  const outlined = variant === 'outline';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        outlined && styles.outlineButton,
        pressed && styles.pressed,
      ]}
    >
      {icon && <Ionicons name={icon} size={18} color={outlined ? colors.primary : colors.surface} />}
      <BodyText size={14} weight="semibold" tone={outlined ? colors.primary : colors.surface}>
        {label}
      </BodyText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  pageContent: { paddingHorizontal: 20, paddingBottom: 38 },
  surface: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.medium,
    padding: 18,
  },
  sectionHeading: { gap: 5, marginBottom: 14 },
  pill: {
    backgroundColor: colors.primarySoft,
    borderRadius: 8,
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  button: {
    minHeight: 52,
    borderRadius: radius.small,
    paddingHorizontal: 16,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  outlineButton: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pressed: { opacity: 0.82 },
});

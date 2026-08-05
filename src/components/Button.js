import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { colors, radii, spacing, touchTarget } from '../theme';
import AppText from './AppText';

const VARIANTS = {
  primary: { background: colors.primary, pressed: colors.primaryPressed, text: colors.white },
  secondary: { background: colors.primarySoft, pressed: colors.border, text: colors.primary },
  danger: { background: colors.dangerSoft, pressed: colors.border, text: colors.danger },
  ghost: { background: 'transparent', pressed: colors.surfaceSoft, text: colors.inkMuted },
};

export default function Button({
  title,
  children,
  onPress,
  variant = 'primary',
  pending = false,
  disabled = false,
  accessibilityLabel,
  style,
  textStyle,
  ...props
}) {
  const palette = VARIANTS[variant] || VARIANTS.primary;
  const unavailable = disabled || pending;
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel || title}
      accessibilityRole="button"
      accessibilityState={{ busy: pending, disabled: unavailable }}
      disabled={unavailable}
      onPress={onPress}
      style={({ pressed, focused }) => [
        styles.base,
        { backgroundColor: pressed ? palette.pressed : palette.background },
        unavailable && styles.disabled,
        focused && styles.focused,
        style,
      ]}
      {...props}
    >
      <View style={styles.inner}>
        {pending ? <ActivityIndicator color={palette.text} style={styles.spinner} /> : null}
        <AppText variant="label" style={[{ color: palette.text, textAlign: 'center' }, textStyle]}>
          {pending ? (title ? `${title}中` : '处理中') : (children || title)}
        </AppText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radii.md,
    justifyContent: 'center',
    minHeight: Math.max(touchTarget, 48),
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
  },
  inner: { alignItems: 'center', flexDirection: 'row', justifyContent: 'center' },
  spinner: { marginRight: spacing.sm },
  disabled: { opacity: 0.55 },
  focused: { borderColor: colors.focus, borderWidth: 2 },
});


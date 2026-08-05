import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, radii, spacing } from '../theme';

export default function Card({ children, onPress, accessibilityLabel, style, tone = 'default', ...props }) {
  const toneStyle = tone === 'primary' ? styles.primary : null;
  if (onPress) {
    return <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed, focused }) => [
        styles.card,
        toneStyle,
        pressed && styles.pressed,
        focused && styles.focused,
        style,
      ]}
      {...props}
    >
      {children}
    </Pressable>;
  }
  return (
    <View style={[styles.card, toneStyle, style]} {...props}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radii.lg,
    borderWidth: 1,
    gap: spacing.md,
    padding: spacing.lg,
  },
  pressed: { backgroundColor: colors.surfaceSoft },
  primary: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  focused: { borderColor: colors.focus, borderWidth: 2 },
});

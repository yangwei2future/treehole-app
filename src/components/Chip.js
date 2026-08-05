import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { colors, radii, spacing, touchTarget } from '../theme';
import AppText from './AppText';

export default function Chip({ label, children, selected = false, onPress, disabled = false, style, accessibilityLabel, ...props }) {
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel || `${label || children}${selected ? '，已选中' : ''}`}
      accessibilityRole="button"
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed, focused }) => [
        styles.base,
        selected ? styles.selected : styles.idle,
        pressed && styles.pressed,
        focused && styles.focused,
        disabled && styles.disabled,
        style,
      ]}
      {...props}
    >
      <AppText variant="label" style={{ color: selected ? colors.white : colors.inkMuted }}>
        {label || children}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    borderRadius: radii.full,
    justifyContent: 'center',
    minHeight: touchTarget,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  selected: { backgroundColor: colors.primary },
  idle: { backgroundColor: colors.surfaceSoft },
  pressed: { opacity: 0.82 },
  focused: { borderColor: colors.focus, borderWidth: 2 },
  disabled: { opacity: 0.55 },
});

import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, spacing, touchTarget } from '../theme';
import AppText from './AppText';

export default function AppHeader({ title, subtitle, action, actionLabel, onAction, children, style }) {
  const actionText = typeof action === 'string' ? action : actionLabel;
  const actionContent = actionText && onAction ? (
    <Pressable
      accessibilityRole="button"
      onPress={onAction}
      style={({ focused }) => [styles.actionButton, focused && styles.focused]}
    >
      <AppText variant="label" color="primary">{actionText}</AppText>
    </Pressable>
  ) : actionText ? <AppText variant="label" color="inkMuted">{actionText}</AppText> : action;
  return (
    <View accessibilityRole="header" style={[styles.container, style]}>
      <View style={styles.copy}>
        <AppText variant="title">{title}</AppText>
        {subtitle ? <AppText color="inkMuted" style={styles.subtitle}>{subtitle}</AppText> : null}
      </View>
      {actionContent || children ? <View style={styles.action}>{actionContent || children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 56,
    paddingVertical: spacing.sm,
  },
  copy: { flex: 1, paddingRight: spacing.md },
  subtitle: { marginTop: spacing.xs },
  action: { flexShrink: 0 },
  actionButton: { alignItems: 'center', justifyContent: 'center', minHeight: touchTarget, paddingHorizontal: spacing.sm },
  focused: { borderColor: colors.focus, borderRadius: 8, borderWidth: 2 },
});

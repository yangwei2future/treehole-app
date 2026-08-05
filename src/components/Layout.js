import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, spacing, touchTarget } from '../theme';
import AppText from './AppText';

export function Section({ title, action, children, style }) {
  return (
    <View style={[styles.section, style]}>
      {title || action ? (
        <View style={styles.sectionHeader}>
          {title ? <AppText variant="heading">{title}</AppText> : <View />}
          {action}
        </View>
      ) : null}
      {children}
    </View>
  );
}

export function Row({ title, subtitle, detail, onPress, children, style, accessibilityLabel, horizontal = false, ...props }) {
  if (horizontal && !title && !subtitle && !detail) {
    return <View style={[styles.horizontal, style]} {...props}>{children}</View>;
  }
  const content = <>
    <View style={styles.rowCopy}>
      {title ? <AppText variant="label">{title}</AppText> : null}
      {subtitle ? <AppText color="inkMuted" style={styles.subtitle}>{subtitle}</AppText> : null}
    </View>
    {detail ? <AppText color="inkMuted" variant="meta">{detail}</AppText> : children}
  </>;
  if (onPress) {
    return <Pressable
      accessibilityLabel={accessibilityLabel || title}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed, focused }) => [
        styles.row,
        pressed && styles.pressed,
        focused && styles.focused,
        style,
      ]}
      {...props}
    >
      {content}
    </Pressable>;
  }
  return (
    <View style={[styles.row, style]} {...props}>{content}</View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.md, marginBottom: spacing.xxl },
  horizontal: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  sectionHeader: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  row: {
    alignItems: 'center',
    borderBottomColor: colors.border,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: touchTarget,
    paddingVertical: spacing.md,
  },
  rowCopy: { flex: 1, paddingRight: spacing.md },
  subtitle: { marginTop: spacing.xs },
  pressed: { opacity: 0.75 },
  focused: { borderColor: colors.focus, borderWidth: 2 },
});

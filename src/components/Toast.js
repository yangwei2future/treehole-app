import React from 'react';
import { StyleSheet, View } from 'react-native';
import { colors, radii, spacing } from '../theme';
import AppText from './AppText';

export default function Toast({ message, visible = Boolean(message), style }) {
  if (!visible || !message) return null;
  return (
    <View accessibilityLiveRegion="polite" accessibilityRole="alert" style={[styles.toast, style]}>
      <AppText numberOfLines={2} style={styles.text}>{message}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  toast: { backgroundColor: colors.ink, borderRadius: radii.md, padding: spacing.md },
  text: { color: colors.white },
});


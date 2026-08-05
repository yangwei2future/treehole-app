import React from 'react';
import { StyleSheet, View } from 'react-native';
import { colors, radii, spacing } from '../theme';
import AppText from './AppText';

const TONES = {
  neutral: { background: colors.surfaceSoft, foreground: colors.inkMuted },
  support: { background: colors.supportSoft, foreground: colors.supportText },
  success: { background: colors.successSoft, foreground: colors.success },
  warning: { background: colors.warningSoft, foreground: colors.warning },
  danger: { background: colors.dangerSoft, foreground: colors.danger },
};

export default function Notice({ children, message, tone = 'neutral', style }) {
  const palette = TONES[tone] || TONES.neutral;
  return (
    <View style={[styles.base, { backgroundColor: palette.background }, style]}>
      <AppText style={{ color: palette.foreground }}>{message || children}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  base: { borderRadius: radii.md, padding: spacing.lg },
});


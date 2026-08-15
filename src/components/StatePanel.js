import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { colors, radii, spacing } from '../theme';
import AppText from './AppText';
import Button from './Button';

const DEFAULTS = {
  loading: ['正在准备', '请稍等一下。'],
  empty: ['这里还很安静', '暂时没有内容。'],
  error: ['没有连上服务', '内容还在，稍后再试。'],
  unavailable: ['内容不可用', '它可能已被移除，或你没有访问权限。'],
};

export default function StatePanel({
  state = 'empty',
  title,
  message,
  actionLabel,
  onAction,
  children,
  compact = false,
  style,
}) {
  const defaults = DEFAULTS[state] || DEFAULTS.empty;
  return (
    <View
      accessibilityLiveRegion={state === 'loading' ? 'polite' : 'assertive'}
      style={[styles.panel, compact && styles.compact, style]}
    >
      {state === 'loading' ? <ActivityIndicator color={colors.primary} style={styles.loader} /> : null}
      <AppText variant="heading" style={styles.title}>{title || defaults[0]}</AppText>
      <AppText color="inkMuted" style={styles.message}>{message || defaults[1]}</AppText>
      {children}
      {onAction ? (
        <Button title={actionLabel || '再试一次'} onPress={onAction} variant="secondary" style={styles.action} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    alignItems: 'center',
    backgroundColor: colors.surfaceSoft,
    borderRadius: radii.lg,
    justifyContent: 'center',
    minHeight: 200,
    padding: spacing.xxl,
  },
  compact: { minHeight: 120, padding: spacing.lg },
  loader: { marginBottom: spacing.md },
  title: { textAlign: 'center' },
  message: { marginTop: spacing.sm, textAlign: 'center' },
  action: { marginTop: spacing.lg },
});


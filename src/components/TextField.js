import React, { forwardRef } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { colors, radii, spacing, typography } from '../theme';
import AppText from './AppText';

const TextField = forwardRef(function TextField(
  { label, error, helperText, style, inputStyle, multiline = false, ...props },
  ref,
) {
  return (
    <View style={[styles.container, style]}>
      {label ? <AppText variant="label" style={styles.label}>{label}</AppText> : null}
      <TextInput
        ref={ref}
        accessibilityLabel={props.accessibilityLabel || label}
        accessibilityState={{ invalid: Boolean(error) }}
        allowFontScaling
        multiline={multiline}
        placeholderTextColor={colors.inkMuted}
        style={[styles.input, multiline && styles.multiline, error && styles.errorInput, inputStyle]}
        {...props}
      />
      {error ? <AppText color="danger" variant="meta" accessibilityLiveRegion="polite">{error}</AppText> : null}
      {!error && helperText ? <AppText color="inkMuted" variant="meta">{helperText}</AppText> : null}
    </View>
  );
});

export default TextField;

const styles = StyleSheet.create({
  container: { gap: spacing.xs },
  label: { color: colors.ink },
  input: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radii.md,
    borderWidth: 1,
    color: colors.ink,
    minHeight: 52,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    ...typography.body,
  },
  multiline: { minHeight: 128, textAlignVertical: 'top' },
  errorInput: { borderColor: colors.danger, borderWidth: 2 },
});


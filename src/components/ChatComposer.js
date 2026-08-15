import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, spacing, typography } from '../theme';
import AppText from './AppText';

export default function ChatComposer({
  value,
  onChangeText,
  onSend,
  placeholder = '发消息',
  maxLength = 500,
  disabled = false,
  pending = false,
  error,
  onPickImage,
  imagePending = false,
  onFocus,
}) {
  const unavailable = disabled || pending || !value.trim();

  return (
    <View style={styles.wrapper}>
      <View style={styles.bar}>
        {onPickImage ? <Pressable
          accessibilityLabel="发送图片"
          accessibilityRole="button"
          accessibilityState={{ busy:imagePending, disabled:disabled || imagePending }}
          disabled={disabled || imagePending}
          onPress={onPickImage}
          style={({ pressed }) => [styles.mediaButton, pressed && styles.keyboardButtonPressed]}
        >
          {imagePending ? <ActivityIndicator color={colors.primary} size="small" /> : <Ionicons color={colors.ink} name="image-outline" size={25} />}
        </Pressable> : null}
        <TextInput
          accessibilityLabel={placeholder}
          blurOnSubmit={false}
          enterKeyHint="enter"
          maxLength={maxLength}
          multiline
          onChangeText={onChangeText}
          onFocus={onFocus}
          placeholder={placeholder}
          placeholderTextColor={colors.inkMuted}
          style={styles.input}
          value={value}
        />
        <Pressable
          accessibilityLabel="发送"
          accessibilityRole="button"
          accessibilityState={{ busy: pending, disabled: unavailable }}
          disabled={unavailable}
          onPress={onSend}
          style={({ pressed }) => [styles.send, pressed && !unavailable && styles.sendPressed, unavailable && styles.sendDisabled]}
        >
          {pending ? <ActivityIndicator color={colors.white} size="small" /> : <AppText variant="label" style={styles.sendText}>发送</AppText>}
        </Pressable>
      </View>
      {error ? <AppText color="danger" variant="meta" accessibilityLiveRegion="polite" style={styles.error}>{error}</AppText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    backgroundColor: '#F1F1F1',
    borderTopColor: '#E2E2E2',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingBottom: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
  },
  bar: { alignItems: 'flex-end', flexDirection: 'row', gap: spacing.sm },
  input: {
    ...typography.body,
    backgroundColor: colors.white,
    borderColor: '#E4E4E4',
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    color: colors.ink,
    flex: 1,
    maxHeight: 104,
    minHeight: 40,
    paddingHorizontal: spacing.md,
    paddingVertical: 9,
    textAlignVertical: 'center',
  },
  send: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: 6,
    height: 40,
    justifyContent: 'center',
    minWidth: 64,
    paddingHorizontal: spacing.md,
  },
  sendPressed: { backgroundColor: colors.primaryPressed },
  sendDisabled: { backgroundColor: colors.primary, opacity:0.32 },
  sendText: { color: colors.white },
  keyboardButtonPressed: { opacity: 0.55 },
  mediaButton: {
    alignItems: 'center',
    backgroundColor: colors.white,
    borderColor: '#E4E4E4',
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  error: { paddingHorizontal: spacing.xs, paddingTop: spacing.xs },
});

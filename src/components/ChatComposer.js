import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, StyleSheet, TextInput, View } from 'react-native';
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
}) {
  const unavailable = disabled || pending || !value.trim();
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
    const hidden = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => { shown.remove(); hidden.remove(); };
  }, []);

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
          placeholder={placeholder}
          placeholderTextColor={colors.inkMuted}
          style={styles.input}
          value={value}
        />
        {keyboardVisible ? <Pressable
          accessibilityLabel="收起键盘"
          accessibilityRole="button"
          onPress={Keyboard.dismiss}
          style={({ pressed }) => [styles.keyboardButton, pressed && styles.keyboardButtonPressed]}
        >
          <Ionicons color={colors.inkMuted} name="chevron-down" size={24} />
        </Pressable> : null}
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
  keyboardButton: {
    alignItems: 'center',
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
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

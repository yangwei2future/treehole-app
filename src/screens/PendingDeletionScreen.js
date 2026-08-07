import React, { useState } from 'react';
import { StyleSheet } from 'react-native';
import { AppHeader, AppText, Button, Card, Notice, Screen, TextField } from '../components';
import { useSession } from '../session/SessionContext';
import { spacing } from '../theme';

function dueLabel(value) {
  if (!value) return '冷静期结束前';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '冷静期结束前' : `${date.toLocaleDateString('zh-CN')} ${date.toLocaleTimeString('zh-CN', { hour:'2-digit', minute:'2-digit' })} 前`;
}

export default function PendingDeletionScreen() {
  const { deletionDueAt, maskedPhone, deletionRecoverable, requestRecoveryCode, cancelDeletion } = useSession();
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [debugCode, setDebugCode] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const run = async (action) => {
    if (pending) return;
    setPending(true); setError('');
    try { await action(); } catch (nextError) { setError(nextError?.message || '操作没有完成，请稍后再试。'); }
    finally { setPending(false); }
  };
  const send = () => run(async () => {
    if (!/^1\d{10}$/.test(phone.trim())) throw new Error('请输入申请注销时使用的 11 位手机号。');
    const result = await requestRecoveryCode(phone.trim());
    setDebugCode(result.debugCode || '');
    if (result.debugCode) setCode(result.debugCode);
  });
  const restore = () => {
    if (!/^1\d{10}$/.test(phone.trim())) return setError('请输入申请注销时使用的 11 位手机号。');
    if (!/^\d{6}$/.test(code.trim())) return setError('请输入 6 位验证码。');
    return run(() => cancelDeletion(phone.trim(), code.trim()));
  };
  return <Screen scroll keyboardAvoiding>
    <AppHeader title="账号正在冷静期" subtitle="当前账号已暂停使用" />
    <Notice tone="warning">{deletionRecoverable ? '如果不操作，账号将在冷静期结束后永久删除。' : '账号已进入永久删除阶段，现在无法恢复。'}</Notice>
    {deletionRecoverable ? <Card>
      <AppText variant="heading">仍然想保留账号？</AppText>
      <AppText>在 {dueLabel(deletionDueAt)}，用原手机号{maskedPhone ? `（${maskedPhone}）` : ''}验证即可恢复原账号。</AppText>
      <TextField
        label="原手机号"
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
        autoComplete="tel"
        maxLength={11}
        action={<Button title="获取验证码" variant="secondary" onPress={send} pending={pending} style={styles.codeButton} />}
      />
      {debugCode ? <Notice tone="support">本次验证码：{debugCode}</Notice> : null}
      <TextField label="恢复验证码" value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} secureTextEntry />
      <Button title="恢复我的账号" onPress={restore} pending={pending} disabled={pending} />
    </Card> : null}
    {error ? <Notice tone="danger" accessibilityLiveRegion="assertive">{error}</Notice> : null}
    <AppText variant="meta">此页面只允许查看注销状态和恢复账号，不能访问社区内容。</AppText>
  </Screen>;
}

const styles = StyleSheet.create({
  codeButton: { paddingHorizontal: spacing.md },
});

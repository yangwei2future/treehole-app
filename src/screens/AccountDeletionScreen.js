import React, { useState } from 'react';
import { StyleSheet } from 'react-native';
import { AppHeader, AppText, Button, Card, Notice, Screen, TextField } from '../components';
import { useSession } from '../session/SessionContext';
import { spacing } from '../theme';

export default function AccountDeletionScreen({ navigation }) {
  const { requestDeletionCode, requestDeletion } = useSession();
  const [code, setCode] = useState('');
  const [debugCode, setDebugCode] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const run = async (action) => {
    if (pending) return;
    setPending(true); setError('');
    try { await action(); } catch (nextError) { setError(nextError?.message || '操作没有完成，请稍后再试。'); }
    finally { setPending(false); }
  };
  const sendCode = () => run(async () => {
    const result = await requestDeletionCode();
    setDebugCode(result.debugCode || '');
    if (result.debugCode) setCode(result.debugCode);
  });
  const submit = () => {
    if (!/^\d{6}$/.test(code.trim())) return setError('请输入 6 位验证码。');
    if (!confirmed) return setError('请先确认你了解注销后的影响。');
    return run(() => requestDeletion(code.trim()));
  };
  return <Screen scroll keyboardAvoiding>
    <AppHeader title="注销账号" subtitle="申请后有 7 天冷静期" onBack={navigation.goBack} />
    <Notice tone="danger">申请后会立即退出且无法继续聊天。7 天内可以用原手机号验证码恢复；到期后将永久删除。</Notice>
    <Card>
      <AppText variant="heading">永久删除时会发生什么</AppText>
      <AppText>你的手机号、昵称、头像、简介和未被接收的树洞会被清除。</AppText>
      <AppText>对方已收到的聊天会保留，但身份统一显示为“已注销用户”，会话变为只读。</AppText>
      {debugCode ? <Notice tone="support">本次验证码：{debugCode}</Notice> : null}
      <TextField
        label="验证码"
        value={code}
        onChangeText={setCode}
        keyboardType="number-pad"
        maxLength={6}
        secureTextEntry
        action={<Button title="获取验证码" variant="secondary" onPress={sendCode} pending={pending} style={styles.codeButton} />}
      />
      <Button title={confirmed ? '已了解注销影响' : '我已了解注销影响'} variant="ghost" onPress={() => setConfirmed((value) => !value)} accessibilityState={{ checked:confirmed }} />
    </Card>
    {error ? <Notice tone="danger" accessibilityLiveRegion="assertive">{error}</Notice> : null}
    <Button title="申请注销账号" variant="danger" onPress={submit} pending={pending} disabled={pending} />
  </Screen>;
}

const styles = StyleSheet.create({
  codeButton: { paddingHorizontal: spacing.md },
});

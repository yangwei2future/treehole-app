import React, { useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import { accountApi } from '../services/api';
import { createIdempotencyKey } from '../services/idempotency';
import { getInstallationId } from '../session/installation';
import { useSession } from '../session/SessionContext';
import { AppHeader, AppText, Button, Card, Notice, Screen, TextField } from '../components';
import { spacing } from '../theme';

const validCode = (value) => /^\d{6}$/.test(value.trim());
const validPhone = (value) => /^1\d{10}$/.test(value.trim());

export default function PhoneChangeScreen({ navigation }) {
  const { logout } = useSession();
  const [step, setStep] = useState('current');
  const [currentCode, setCurrentCode] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newCode, setNewCode] = useState('');
  const [debugCode, setDebugCode] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const changeTicketRef = useRef(null);
  const requestKeyRef = useRef(createIdempotencyKey('phone-change'));

  const run = async (action) => {
    if (pending) return;
    setPending(true); setError('');
    try { await action(); } catch (nextError) { setError(nextError?.message || '操作没有完成，请稍后再试。'); }
    finally { setPending(false); }
  };
  const installation = () => getInstallationId();

  const sendCurrent = () => run(async () => {
    const result = await accountApi.requestCurrentPhoneCode(await installation());
    setDebugCode(result.debugCode || '');
    if (result.debugCode) setCurrentCode(result.debugCode);
  });
  const verifyCurrent = () => {
    if (!validCode(currentCode)) return setError('请输入发到当前手机号的 6 位验证码。');
    return run(async () => {
      const result = await accountApi.verifyCurrentPhoneCode(currentCode.trim(), await installation());
      changeTicketRef.current = result.changeTicket;
      if (!changeTicketRef.current) throw new Error('当前手机号验证结果无效，请重新获取验证码。');
      setDebugCode(''); setStep('new');
    });
  };
  const sendNew = () => {
    if (!validPhone(newPhone)) return setError('请输入新的 11 位手机号。');
    return run(async () => {
      const result = await accountApi.requestNewPhoneCode(changeTicketRef.current, newPhone.trim(), await installation());
      setDebugCode(result.debugCode || '');
      if (result.debugCode) setNewCode(result.debugCode);
    });
  };
  const complete = () => {
    if (!validPhone(newPhone)) return setError('请输入新的 11 位手机号。');
    if (!validCode(newCode)) return setError('请输入发到新手机号的 6 位验证码。');
    return run(async () => {
      await accountApi.completePhoneChange(changeTicketRef.current, newPhone.trim(), newCode.trim(), await installation(), { idempotencyKey:requestKeyRef.current });
      navigation.goBack();
      await logout('手机号已更换，请使用新手机号重新登录。');
    });
  };

  return <Screen scroll keyboardAvoiding>
    <AppHeader title="更换手机号" subtitle={step === 'current' ? '先确认是你本人' : '再验证新的手机号'} onBack={navigation.goBack} />
    <Notice tone="warning">更换完成后，当前登录会立即退出。你的匿名身份、聊天和金币不会改变。</Notice>
    {error ? <Notice tone="danger" accessibilityLiveRegion="assertive">{error}</Notice> : null}
    {debugCode ? <Notice tone="support">本次验证码：{debugCode}</Notice> : null}
    {step === 'current' ? <Card>
      <AppText variant="heading">验证当前手机号</AppText>
      <TextField
        label="当前手机号验证码"
        value={currentCode}
        onChangeText={setCurrentCode}
        keyboardType="number-pad"
        maxLength={6}
        secureTextEntry
        action={<Button title="获取验证码" variant="secondary" onPress={sendCurrent} pending={pending} style={styles.codeButton} />}
      />
      <Button title="验证并继续" onPress={verifyCurrent} disabled={pending} />
    </Card> : <Card>
      <AppText variant="heading">绑定新手机号</AppText>
      <TextField
        label="新手机号"
        value={newPhone}
        onChangeText={setNewPhone}
        keyboardType="phone-pad"
        autoComplete="tel"
        maxLength={11}
        action={<Button title="获取验证码" variant="secondary" onPress={sendNew} pending={pending} style={styles.codeButton} />}
      />
      <TextField label="新手机号验证码" value={newCode} onChangeText={setNewCode} keyboardType="number-pad" maxLength={6} secureTextEntry />
      <Button title="确认更换并重新登录" onPress={complete} disabled={pending} />
    </Card>}
  </Screen>;
}

const styles = StyleSheet.create({
  codeButton: { paddingHorizontal: spacing.md },
});

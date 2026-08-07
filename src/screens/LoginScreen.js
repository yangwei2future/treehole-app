import React, { useState } from 'react';
import { AppHeader, AppText, Button, Card, Notice, Screen, TextField } from '../components';
import { useSession } from '../session/SessionContext';

export default function LoginScreen() {
  const { login, requestLoginCode, notice } = useSession();
  const [phone, setPhone] = useState('13800000001');
  const [code, setCode] = useState('');
  const [codePending, setCodePending] = useState(false);
  const [debugCode, setDebugCode] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    if (!/^1\d{10}$/.test(phone.trim())) return setError('请输入 11 位手机号。');
    if (!/^\d{6}$/.test(code.trim())) return setError('请输入 6 位验证码。');
    if (pending) return;
    setPending(true);
    setError('');
    try { await login({ phone: phone.trim(), code: code.trim() }); }
    catch (nextError) { setError(nextError?.message || '登录服务暂时不可用，请稍后再试。'); }
    finally { setPending(false); }
  };

  const sendCode = async () => {
    if (!/^1\d{10}$/.test(phone.trim())) return setError('请输入 11 位手机号。');
    if (codePending) return;
    setCodePending(true);
    setError('');
    try {
      const result = await requestLoginCode(phone.trim());
      setDebugCode(result.debug_code || '');
      if (result.debug_code) setCode(result.debug_code);
    } catch (nextError) {
      setError(nextError?.message || '验证码生成失败，请稍后再试。');
    } finally {
      setCodePending(false);
    }
  };

  return (
    <Screen scroll keyboardAvoiding>
      <AppHeader title="欢迎来到 Quiet Hollow" subtitle="一处安静的匿名同伴倾听空间" />
      <Notice tone="support">当前为开发环境，验证码由服务器随机生成并显示在本页。</Notice>
      {notice ? <Notice tone="warning" accessibilityLiveRegion="assertive">{notice}</Notice> : null}
      {debugCode ? <Notice tone="support">本次验证码：{debugCode}，5 分钟内有效且只能使用一次。</Notice> : null}
      {error ? <Notice tone="danger" accessibilityLiveRegion="assertive">{error}</Notice> : null}
      <Card>
        <TextField label="手机号" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" maxLength={11} />
        <Button title="获取验证码" variant="secondary" onPress={sendCode} pending={codePending} disabled={codePending || pending} />
        <TextField label="验证码" value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} secureTextEntry />
        <Button title="登录 / 注册" onPress={submit} pending={pending} disabled={pending} accessibilityLabel="登录或注册 Quiet Hollow" />
      </Card>
      <AppText variant="meta">你的文字会匿名出现，对方只会看到你选择公开的信息。</AppText>
    </Screen>
  );
}

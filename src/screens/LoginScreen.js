import React, { useState } from 'react';
import { AppHeader, AppText, Button, Card, Notice, Screen, TextField } from '../components';
import { useSession } from '../session/SessionContext';

export default function LoginScreen() {
  const { login } = useSession();
  const [phone, setPhone] = useState('13800000001');
  const [code, setCode] = useState('246810');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    if (!/^1\d{10}$/.test(phone.trim())) return setError('请输入 11 位演示手机号。');
    if (!/^\d{6}$/.test(code.trim())) return setError('请输入 6 位演示验证码。');
    if (pending) return;
    setPending(true);
    setError('');
    try { await login({ phone: phone.trim(), code: code.trim() }); }
    catch (nextError) { setError(nextError?.message || '演示服务暂时不可用，请稍后再试。'); }
    finally { setPending(false); }
  };

  return (
    <Screen scroll keyboardAvoiding>
      <AppHeader title="欢迎来到 Quiet Hollow" subtitle="一处安静的匿名同伴倾听空间" />
      <Notice tone="support">这是受控演示，不是真实短信登录，也不提供治疗或实时危机救援。</Notice>
      {error ? <Notice tone="danger" accessibilityLiveRegion="assertive">{error}</Notice> : null}
      <Card>
        <TextField label="演示手机号" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" maxLength={11} />
        <TextField label="演示验证码" value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} secureTextEntry />
        <Button title="进入演示" onPress={submit} pending={pending} disabled={pending} accessibilityLabel="进入 Quiet Hollow 演示" />
      </Card>
      <AppText variant="meta">你的文字会匿名出现，对方只会看到你选择公开的信息。</AppText>
    </Screen>
  );
}

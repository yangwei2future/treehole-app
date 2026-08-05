import React, { useState } from 'react';
import { Pressable } from 'react-native';
import { AppHeader, AppText, Button, Card, Notice, Screen } from '../components';
import { useSession } from '../session/SessionContext';

export default function SafetyGateScreen() {
  const { acceptAgreement, logout, user } = useSession();
  const [adult, setAdult] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const requiredVersion = user?.requiredAgreementVersion || user?.agreement?.requiredVersion;

  const submit = async () => {
    if (!adult || !agreed || pending) return;
    setPending(true); setError('');
    try { await acceptAgreement(requiredVersion); }
    catch (nextError) { setError(nextError?.message || '没有保存成功，请再试一次。'); }
    finally { setPending(false); }
  };
  const Check = ({ value, onPress, children }) => (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: value }} aria-checked={value} onPress={onPress} style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <AppText>{value ? '☑' : '☐'}</AppText><AppText>{children}</AppText>
    </Pressable>
  );

  return (
    <Screen scroll>
      <AppHeader title="进入前，先确认边界" subtitle="协议版本由服务端确认，本地缓存不会绕过这一步" />
      <Card>
        <AppText variant="heading">这里能做什么</AppText>
        <AppText>匿名分享心事，在双方同意后进行一对一同伴倾听。</AppText>
        <AppText variant="heading">这里不能做什么</AppText>
        <AppText>这里不是治疗、实时监控或危机救援服务，也不能保证绝对匿名。</AppText>
      </Card>
      <Notice tone="warning">如果你或他人正处于即时危险，请立即联系你所在地的紧急服务。</Notice>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Check value={adult} onPress={() => setAdult((value) => !value)}>我已满 18 周岁</Check>
      <Check value={agreed} onPress={() => setAgreed((value) => !value)}>我理解匿名范围，并愿意遵守社区约定</Check>
      <Button title="确认并进入" onPress={submit} pending={pending} disabled={!adult || !agreed || pending} />
      <Button title="暂不进入，退出登录" variant="ghost" onPress={logout} disabled={pending} />
    </Screen>
  );
}

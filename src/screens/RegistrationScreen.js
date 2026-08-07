import React, { useState } from 'react';
import { Pressable } from 'react-native';
import { AppHeader, AppText, Button, Card, Notice, Screen } from '../components';
import { useSession } from '../session/SessionContext';

function Check({ value, onPress, children }) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: value }}
      onPress={onPress}
      style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12 }}
    >
      <AppText>{value ? '☑' : '☐'}</AppText>
      <AppText>{children}</AppText>
    </Pressable>
  );
}

export default function RegistrationScreen() {
  const { completeRegistration, logout } = useSession();
  const [adult, setAdult] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    if (!adult || !accepted || pending) return;
    setPending(true);
    setError('');
    try { await completeRegistration({ age18: adult, accepted }); }
    catch (nextError) { setError(nextError?.message || '注册没有完成，请重新获取验证码。'); }
    finally { setPending(false); }
  };

  return (
    <Screen scroll>
      <AppHeader title="创建你的社区身份" subtitle="手机号只用于登录，不会展示给其他人" />
      <Card>
        <AppText variant="heading">确认后即可进入</AppText>
        <AppText>系统会为你随机生成一个可修改的昵称，并创建独立的收取币和发布币钱包。</AppText>
      </Card>
      {error ? <Notice tone="danger" accessibilityLiveRegion="assertive">{error}</Notice> : null}
      <Check value={adult} onPress={() => setAdult((value) => !value)}>我确认自己已满 18 周岁</Check>
      <Check value={accepted} onPress={() => setAccepted((value) => !value)}>我已阅读并同意用户协议、隐私政策和社区规范</Check>
      <Button title="确认注册" onPress={submit} pending={pending} disabled={!adult || !accepted || pending} />
      <Button title="返回登录" variant="ghost" onPress={logout} disabled={pending} />
    </Screen>
  );
}

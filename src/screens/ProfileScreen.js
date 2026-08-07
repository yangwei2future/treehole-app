import React from 'react';
import { RefreshControl } from 'react-native';
import { AppHeader, AppText, Button, Card, Screen, Section, StatePanel, UserAvatar } from '../components';
import { useSession } from '../session/SessionContext';
import useProfile from '../features/profile/useProfile';

const GENDER_LABELS = { female:'女', male:'男', other:'其他' };

export default function ProfileScreen({ navigation }) {
  const { logout } = useSession();
  const sections = useProfile();
  const profile = sections.profile.data;
  const genderLabel = GENDER_LABELS[profile?.gender] || '';
  const refreshing = sections.profile.refreshing || sections.coins.refreshing;
  const refresh = async () => Promise.all([sections.profile.refresh(), sections.coins.refresh()]);

  return (
    <Screen scroll refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
      <AppHeader title="我的" subtitle="只有你选择公开的匿名资料" />
      <Section title="匿名身份">
        {sections.profile.loading && !profile ? <StatePanel state="loading" title="正在加载资料" /> : null}
        {sections.profile.error && !profile ? <StatePanel state="error" title="资料暂时没加载出来" message={sections.profile.error.message} actionLabel="重试" onAction={sections.profile.reload} /> : null}
        {profile ? <Card>
          <UserAvatar uri={profile.avatar} size={72} />
          <AppText variant="heading">{profile.nickname || '匿名来客'}</AppText>
          <AppText>{profile.bio || '还没有写简介。'}</AppText>
          <AppText variant="meta">{[profile.city, genderLabel].filter(Boolean).join(' · ') || '未公开城市或性别'}</AppText>
          <Button title="编辑匿名资料" variant="secondary" onPress={() => navigation.navigate('EditProfile')} />
        </Card> : null}
      </Section>
      <Section title="消息">
        <Button title="历史消息" variant="secondary" onPress={() => navigation.navigate('HistoryMessages')} />
      </Section>
      <Section title="金币">
        {sections.coins.loading ? <StatePanel state="loading" title="正在核对余额" /> : null}
        {sections.coins.error ? <StatePanel state="error" title="余额暂时不可用" message="为避免显示陈旧余额，这一块暂时隐藏。" actionLabel="重试" onAction={sections.coins.reload} /> : null}
        {!sections.coins.loading && !sections.coins.error ? <Card>
          <AppText variant="heading">收取币 {sections.coins.data?.receiveBalance ?? 0} 枚</AppText>
          <AppText variant="heading">投递币 {sections.coins.data?.publishBalance ?? 0} 枚</AppText>
          <AppText variant="meta">每天分别补足到 15 枚</AppText>
        </Card> : null}
      </Section>
      <Section title="帮助与安全">
        <Button title="安全中心与社区边界" variant="secondary" onPress={() => navigation.navigate('SafetyCenter')} />
        <Button title="更换手机号" variant="secondary" onPress={() => navigation.navigate('PhoneChange')} />
        <Button title="注销账号" variant="danger" onPress={() => navigation.navigate('AccountDeletion')} />
        <Button title="退出账号" variant="danger" onPress={() => logout()} />
      </Section>
    </Screen>
  );
}

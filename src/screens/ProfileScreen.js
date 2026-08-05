import React from 'react';
import { RefreshControl } from 'react-native';
import { AppHeader, AppText, Button, Card, Notice, Screen, Section, StatePanel } from '../components';
import { useSession } from '../session/SessionContext';
import useProfile from '../features/profile/useProfile';
import { listItems, relativeTime } from './screenUtils';

const LEDGER_LABELS = { daily_refresh: '每日补足', post_slots: '额外回应名额', invitation_charge: '倾听邀请', invitation_refund: '邀请退款' };

export default function ProfileScreen({ navigation }) {
  const { logout } = useSession();
  const sections = useProfile();
  const profile = sections.profile.data;
  const ledger = listItems(sections.ledger.data);
  const refreshing = sections.profile.refreshing || sections.coins.refreshing || sections.ledger.refreshing;
  const refresh = async () => Promise.all([sections.profile.refresh(), sections.coins.refresh(), sections.ledger.refresh()]);

  return (
    <Screen scroll refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
      <AppHeader title="我的" subtitle="只有你选择公开的匿名资料" />
      <Section title="匿名身份">
        {sections.profile.loading && !profile ? <StatePanel state="loading" title="正在加载资料" /> : null}
        {sections.profile.error && !profile ? <StatePanel state="error" title="资料暂时没加载出来" message={sections.profile.error.message} actionLabel="重试" onAction={sections.profile.reload} /> : null}
        {profile ? <Card>
          <AppText variant="heading">{profile.nickname || '匿名来客'}</AppText>
          <AppText>{profile.bio || '还没有写简介。'}</AppText>
          <AppText variant="meta">{[profile.city, profile.gender].filter(Boolean).join(' · ') || '未公开城市或性别'}</AppText>
          <Button title="编辑匿名资料" variant="secondary" onPress={() => navigation.navigate('EditProfile')} />
        </Card> : null}
      </Section>
      <Section title="金币">
        {sections.coins.loading ? <StatePanel state="loading" title="正在核对余额" /> : null}
        {sections.coins.error ? <StatePanel state="error" title="余额暂时不可用" message="为避免显示陈旧余额，这一块暂时隐藏。" actionLabel="重试" onAction={sections.coins.reload} /> : null}
        {!sections.coins.loading && !sections.coins.error ? <Card>
          <AppText variant="heading">{sections.coins.data?.balance ?? 0} 枚</AppText>
          <AppText>每日按等级补足，不会覆盖已有账本记录。</AppText>
        </Card> : null}
        {sections.ledger.error ? <Notice tone="warning">最近明细没有加载出来，其他账户功能仍可使用。</Notice> : null}
        {ledger.map((item) => <Card key={String(item.id)}>
          <AppText>{LEDGER_LABELS[item.eventType] || item.description || '金币变动'}</AppText>
          <AppText variant="label">{Number(item.amount) > 0 ? '+' : ''}{item.amount} 枚</AppText>
          <AppText variant="meta">{relativeTime(item.createdAt)}</AppText>
        </Card>)}
      </Section>
      <Section title="帮助与安全">
        <Button title="安全中心与社区边界" variant="secondary" onPress={() => navigation.navigate('SafetyCenter')} />
        <Button title="退出当前设备" variant="danger" onPress={logout} />
      </Section>
    </Screen>
  );
}

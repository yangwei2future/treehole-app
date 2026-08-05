import React from 'react';
import { RefreshControl, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppHeader, AppText, Button, Card, Screen, Section, StatePanel, UserAvatar } from '../components';
import { useSession } from '../session/SessionContext';
import useProfile from '../features/profile/useProfile';
import { colors, radii, spacing } from '../theme';

function CoinBalance({ receiveBalance = 0, publishBalance = 0 }) {
  return (
    <View
      accessibilityLabel={`收取币 ${receiveBalance} 枚，投递币 ${publishBalance} 枚，每天分别补足到 15 枚`}
      style={styles.coinCard}
    >
      <View style={styles.coinHeader}>
        <View style={styles.coinMark}>
          <Ionicons name="sparkles" size={16} color={colors.primary} />
        </View>
        <AppText variant="label" color="inkMuted">当前余额</AppText>
      </View>

      <View style={styles.balanceRow}>
        <View style={styles.balanceItem}>
          <View style={styles.valueLine}>
            <AppText style={styles.balanceValue}>{receiveBalance}</AppText>
            <AppText variant="meta" color="inkMuted">枚</AppText>
          </View>
          <AppText variant="label">收取币</AppText>
          <AppText variant="meta" color="inkMuted">用来打开树洞</AppText>
        </View>

        <View style={styles.balanceDivider} />

        <View style={styles.balanceItem}>
          <View style={styles.valueLine}>
            <AppText style={styles.balanceValue}>{publishBalance}</AppText>
            <AppText variant="meta" color="inkMuted">枚</AppText>
          </View>
          <AppText variant="label">投递币</AppText>
          <AppText variant="meta" color="inkMuted">用来投递树洞</AppText>
        </View>
      </View>

      <View style={styles.refillNote}>
        <Ionicons name="sunny-outline" size={15} color={colors.supportText} />
        <AppText variant="meta" color="supportText">每天会分别补足至 15 枚</AppText>
      </View>
    </View>
  );
}

export default function ProfileScreen({ navigation }) {
  const { logout } = useSession();
  const sections = useProfile();
  const profile = sections.profile.data;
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
          <AppText variant="meta">{[profile.city, profile.gender].filter(Boolean).join(' · ') || '未公开城市或性别'}</AppText>
          <Button title="编辑匿名资料" variant="secondary" onPress={() => navigation.navigate('EditProfile')} />
        </Card> : null}
      </Section>
      <Section title="消息">
        <Button title="历史消息" variant="secondary" onPress={() => navigation.navigate('HistoryMessages')} />
      </Section>
      <Section title="金币">
        {sections.coins.loading ? <StatePanel state="loading" title="正在核对余额" /> : null}
        {sections.coins.error ? <StatePanel state="error" title="余额暂时不可用" message="为避免显示陈旧余额，这一块暂时隐藏。" actionLabel="重试" onAction={sections.coins.reload} /> : null}
        {!sections.coins.loading && !sections.coins.error ? (
          <CoinBalance
            receiveBalance={sections.coins.data?.receiveBalance ?? 0}
            publishBalance={sections.coins.data?.publishBalance ?? 0}
          />
        ) : null}
      </Section>
      <Section title="帮助与安全">
        <Button title="安全中心与社区边界" variant="secondary" onPress={() => navigation.navigate('SafetyCenter')} />
        <Button title="退出账号" variant="danger" onPress={logout} />
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  coinCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radii.xl,
    borderWidth: 1,
    overflow: 'hidden',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
  },
  coinHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
  },
  coinMark: {
    alignItems: 'center',
    backgroundColor: colors.primarySoft,
    borderRadius: radii.full,
    height: 32,
    justifyContent: 'center',
    width: 32,
  },
  balanceRow: {
    alignItems: 'stretch',
    flexDirection: 'row',
    paddingVertical: spacing.xl,
  },
  balanceItem: {
    flex: 1,
    gap: spacing.xs,
  },
  balanceDivider: {
    backgroundColor: colors.border,
    marginHorizontal: spacing.lg,
    width: StyleSheet.hairlineWidth,
  },
  valueLine: {
    alignItems: 'baseline',
    flexDirection: 'row',
    gap: spacing.xs,
  },
  balanceValue: {
    color: colors.ink,
    fontSize: 32,
    fontVariant: ['tabular-nums'],
    fontWeight: '700',
    lineHeight: 38,
  },
  refillNote: {
    alignItems: 'center',
    backgroundColor: colors.supportSoft,
    flexDirection: 'row',
    gap: spacing.sm,
    marginHorizontal: -spacing.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
});

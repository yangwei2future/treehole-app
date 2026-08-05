import React, { useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { AppText, Notice, Screen, StatePanel } from '../components';
import usePosts from '../features/posts/usePosts';
import { coinsApi, postsApi } from '../services/api';
import { colors, radii, shadows, spacing, touchTarget } from '../theme';
import { listItems } from './screenUtils';

export function greetingForHour(hour) {
  if (hour >= 5 && hour < 11) return '早上好';
  if (hour >= 11 && hour < 13) return '中午好';
  if (hour >= 13 && hour < 18) return '下午好';
  if (hour >= 18 && hour < 24) return '晚上好';
  return '夜深了';
}

function ActionCard({ icon, eyebrow, title, subtitle, tone = 'primary', onPress, pending }) {
  const primary = tone === 'primary';
  return (
    <Pressable
      accessibilityLabel={title}
      accessibilityRole="button"
      accessibilityState={{ busy: pending, disabled: pending }}
      disabled={pending}
      onPress={onPress}
      style={({ pressed, focused }) => [
        styles.actionCard,
        primary ? styles.actionPrimary : styles.actionSecondary,
        pressed && styles.pressed,
        focused && styles.focused,
        pending && styles.disabled,
      ]}
    >
      <View style={[styles.actionIcon, primary ? styles.actionIconPrimary : styles.actionIconSecondary]}>
        <Ionicons name={icon} size={22} color={primary ? colors.white : colors.primary} />
      </View>
      <AppText variant="meta" style={[styles.actionEyebrow, primary && styles.onPrimaryMuted]}>{eyebrow}</AppText>
      <AppText variant="heading" style={primary ? styles.onPrimary : null}>{pending ? '正在寻找…' : title}</AppText>
      <AppText variant="meta" style={primary ? styles.onPrimaryMuted : styles.actionSubtitle}>{subtitle}</AppText>
      <View style={[styles.actionArrow, primary && styles.actionArrowPrimary]}>
        <Ionicons name="arrow-forward" size={16} color={primary ? colors.white : colors.primary} />
      </View>
    </Pressable>
  );
}

function PostCard({ post, onPress, onSwap, swapping }) {
  const occupied = post.occupied ?? post.occupiedSlots ?? 0;
  const capacity = post.maxResponses ?? post.responseSlots ?? 1;
  const reason = post.eligibilityReason || (post.isAuthor ? '这是你投递的树洞' : occupied >= capacity ? '回应名额已满' : '');
  const remaining = Math.max(0, capacity - occupied);

  return (
    <View style={styles.postCard}>
      <View style={styles.blindBox}>
        <View style={styles.blindIcon}>
          <Ionicons name="mail-unread-outline" size={30} color={colors.primary} />
        </View>
        <AppText variant="heading" style={styles.blindTitle}>一个还没打开的树洞</AppText>
        <AppText color="inkMuted" style={styles.blindCopy}>不看主题，不挑内容。此刻遇见谁，就先听谁说。</AppText>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="打开这个树洞" disabled={!remaining} onPress={onPress} style={({ pressed }) => [styles.openButton, pressed && styles.pressed, !remaining && styles.disabled]}>
        <AppText variant="label" style={styles.onPrimary}>{remaining ? '打开这个树洞' : '这个树洞已被听见'}</AppText>
        {remaining ? <Ionicons name="arrow-forward" size={17} color={colors.white} /> : null}
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="换一个树洞" disabled={swapping} onPress={onSwap} style={({ pressed }) => [styles.swapButton, pressed && styles.pressed, swapping && styles.disabled]}>
        <Ionicons name="shuffle-outline" size={17} color={colors.primary} />
        <AppText variant="label" style={styles.swapText}>{swapping ? '正在换一个…' : '换一个'}</AppText>
      </Pressable>

      {reason ? <View style={styles.reason}><AppText variant="meta" color="inkMuted">{reason}</AppText></View> : null}
    </View>
  );
}

export default function DiscoverScreen({ navigation }) {
  const [balances, setBalances] = useState(null);
  const [assignedPost, setAssignedPost] = useState(null);
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState('');
  const [swapping, setSwapping] = useState(false);
  const [swapFeedback, setSwapFeedback] = useState('');
  const [seenPostIds, setSeenPostIds] = useState([]);
  const query = usePosts('random', 6);
  const items = listItems(query.data);
  const post = assignedPost;

  React.useEffect(() => {
    if (!assignedPost && items[0]) {
      setAssignedPost(items[0]);
      setSeenPostIds([String(items[0].id)]);
    }
  }, [assignedPost, items]);

  React.useEffect(() => {
    if (!swapFeedback) return undefined;
    const timer = setTimeout(() => setSwapFeedback(''), 1000);
    return () => clearTimeout(timer);
  }, [swapFeedback]);

  const openPost = async () => {
    if (!post || opening) return;
    setOpening(true); setOpenError('');
    try {
      await postsApi.open(String(post.id));
      setBalances(await coinsApi.summary().catch(() => balances));
      navigation.navigate('PostDetail', { postId:String(post.id) });
    } catch (error) {
      setOpenError(error?.message || '这个树洞暂时没有打开，请稍后再试。');
    } finally { setOpening(false); }
  };

  const swapPost = async () => {
    if (swapping) return;
    setOpenError(''); setSwapFeedback('');
    const localNext = items.find((item) => String(item.id) !== String(post?.id) && !seenPostIds.includes(String(item.id)));
    if (localNext) {
      const nextSeen = [...seenPostIds, String(localNext.id)];
      setAssignedPost(localNext);
      setSeenPostIds(nextSeen);
      setSwapFeedback('换好了');
      if (items.filter((item) => !nextSeen.includes(String(item.id))).length <= 1) {
        query.refresh().catch(() => {});
      }
      return;
    }
    setSwapping(true);
    try {
      const result = await query.refresh();
      const refreshed = listItems(result);
      const next = refreshed.find((item) => String(item.id) !== String(post?.id));
      if (next) {
        setAssignedPost(next);
        setSeenPostIds([String(next.id)]);
        setSwapFeedback('换好了');
      } else setOpenError('暂时没有其他树洞，可以稍后再试。');
    } finally { setSwapping(false); }
  };

  React.useEffect(() => {
    coinsApi.summary().then(setBalances).catch(() => setBalances(null));
  }, []);

  return (
    <Screen
      scroll
      contentContainerStyle={styles.content}
    >
      <View pointerEvents="none" style={styles.ambientOne} />
      <View pointerEvents="none" style={styles.ambientTwo} />

      <View accessibilityRole="header" style={styles.header}>
        <View style={styles.headerCopy}>
          <AppText variant="meta" style={styles.greeting}>{greetingForHour(new Date().getHours())}，匿名旅人</AppText>
          <AppText variant="title" style={styles.title}>心事可以慢慢说</AppText>
          <AppText color="inkMuted" style={styles.subtitle}>这里没有催促，只有恰好愿意听的人。</AppText>
        </View>
        {balances ? (
          <View accessibilityLabel={`收取币 ${balances.receiveBalance} 枚，投递币 ${balances.publishBalance} 枚`} style={styles.balance}>
            <View style={styles.coin}><Ionicons name="sparkles" size={14} color="#986B28" /></View>
            <AppText variant="meta" style={styles.balanceText}>收 {balances.receiveBalance} · 发 {balances.publishBalance}</AppText>
          </View>
        ) : null}
      </View>

      <View style={styles.actions}>
        <ActionCard
          eyebrow="把心事留在这里"
          icon="create-outline"
          title="想说点什么"
          subtitle="匿名投递，按自己的节奏"
          onPress={() => navigation.navigate('Compose')}
        />
      </View>

      <View style={styles.feedHeader}>
        <View>
          <AppText variant="heading">随机树洞</AppText>
          <AppText variant="meta" color="inkMuted" style={styles.feedSubtitle}>看不见内容，但可以选择此刻遇见的那一个</AppText>
        </View>
        <View style={styles.liveMark}><View style={styles.liveDot} /><AppText variant="meta" style={styles.liveText}>此刻</AppText></View>
      </View>

      {query.loading && !items.length ? <StatePanel state="loading" title="正在遇见一个树洞" /> : null}
      {query.error && !items.length ? <StatePanel state="error" title="暂时没有连上" message={query.error.message} actionLabel="再试一次" onAction={query.reload} /> : null}
      {!query.loading && !query.error && !items.length ? <StatePanel state="empty" title="这一批暂时很安静" message="也许，你可以先留下此刻的心事。" actionLabel="写下心事" onAction={() => navigation.navigate('Compose')} /> : null}
      {query.error && items.length ? <Notice tone="warning">筛选没有更新，仍显示上一批内容。可以再试一次。</Notice> : null}
      {openError ? <Notice tone="warning">{openError}</Notice> : null}
      {swapFeedback ? (
        <View accessibilityLiveRegion="polite" accessibilityRole="alert" style={styles.toast}>
          <Ionicons name="checkmark-circle" size={18} color={colors.white} />
          <AppText variant="label" style={styles.toastText}>{swapFeedback}</AppText>
        </View>
      ) : null}

      {post ? <View style={styles.postList}><PostCard post={post} onPress={openPost} onSwap={swapPost} swapping={swapping} /></View> : null}

    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: 0,
    maxWidth: 560,
    overflow: Platform.OS === 'web' ? 'hidden' : 'visible',
    paddingBottom: 40,
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  ambientOne: { position: 'absolute', right: -72, top: -64, width: 208, height: 208, borderRadius: 104, backgroundColor: '#EEE9FF', opacity: 0.72 },
  ambientTwo: { position: 'absolute', left: -92, top: 214, width: 180, height: 180, borderRadius: 90, backgroundColor: '#FFF0E7', opacity: 0.52 },
  header: { alignItems: 'flex-start', flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 24, paddingTop: 8 },
  headerCopy: { flex: 1, paddingRight: 12 },
  greeting: { color: colors.primary, fontWeight: '600', letterSpacing: 0.5, marginBottom: 8 },
  title: { fontSize: 28, lineHeight: 36, letterSpacing: -0.6 },
  subtitle: { fontSize: 14, lineHeight: 22, marginTop: 4 },
  balance: { alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.84)', borderColor: '#EEE8D9', borderRadius: radii.full, borderWidth: 1, flexDirection: 'row', gap: 6, minHeight: 44, paddingHorizontal: 12, ...shadows.floating },
  coin: { alignItems: 'center', backgroundColor: '#FAEAC7', borderRadius: 12, height: 24, justifyContent: 'center', width: 24 },
  balanceText: { color: '#745224' },
  actions: { flexDirection: 'row', gap: 12, marginBottom: 28 },
  actionCard: { borderRadius: 24, flex: 1, minHeight: 152, padding: 16, position: 'relative', ...shadows.floating },
  actionPrimary: { backgroundColor: colors.primary },
  actionSecondary: { backgroundColor: 'rgba(255,255,255,0.92)', borderColor: '#E4DEEF', borderWidth: 1 },
  actionIcon: { alignItems: 'center', borderRadius: 16, height: 44, justifyContent: 'center', marginBottom: 16, width: 44 },
  actionIconPrimary: { backgroundColor: 'rgba(255,255,255,0.18)' },
  actionIconSecondary: { backgroundColor: colors.primarySoft },
  actionEyebrow: { color: colors.inkMuted, marginBottom: 4 },
  actionSubtitle: { color: colors.inkMuted, lineHeight: 18, marginTop: 4, paddingRight: 20 },
  actionArrow: { alignItems: 'center', backgroundColor: colors.primarySoft, borderRadius: 14, bottom: 12, height: 28, justifyContent: 'center', position: 'absolute', right: 12, width: 28 },
  actionArrowPrimary: { backgroundColor: 'rgba(255,255,255,0.16)' },
  onPrimary: { color: colors.white },
  onPrimaryMuted: { color: 'rgba(255,255,255,0.76)' },
  pressed: { opacity: 0.78, transform: [{ scale: 0.985 }] },
  focused: { borderColor: colors.focus, borderWidth: 2 },
  disabled: { opacity: 0.58 },
  feedHeader: { alignItems: 'flex-end', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 16 },
  feedSubtitle: { marginTop: 4 },
  liveMark: { alignItems: 'center', backgroundColor: colors.successSoft, borderRadius: radii.full, flexDirection: 'row', gap: 6, paddingHorizontal: 10, paddingVertical: 6 },
  liveDot: { backgroundColor: colors.success, borderRadius: 4, height: 7, width: 7 },
  liveText: { color: colors.success, fontWeight: '600' },
  filterScroll: { marginHorizontal: -20, marginBottom: 20 },
  filters: { gap: 8, paddingHorizontal: 20 },
  filterChip: { alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.82)', borderColor: colors.border, borderRadius: radii.full, borderWidth: 1, flexDirection: 'row', gap: 6, minHeight: touchTarget, paddingHorizontal: 16 },
  filterChipSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  filterText: { color: colors.inkMuted },
  postList: { gap: 12 },
  postCard: { backgroundColor: 'rgba(255,255,255,0.94)', borderColor: 'rgba(229,225,234,0.9)', borderRadius: 24, borderWidth: 1, padding: 20, ...shadows.floating },
  postCardPressed: { backgroundColor: colors.surfaceSoft, transform: [{ scale: 0.992 }] },
  blindBox: { alignItems: 'center', paddingHorizontal: 8, paddingVertical: 16 },
  blindIcon: { alignItems: 'center', backgroundColor: colors.primarySoft, borderRadius: 30, height: 60, justifyContent: 'center', marginBottom: 18, width: 60 },
  blindTitle: { marginBottom: 8, textAlign: 'center' },
  blindCopy: { lineHeight: 23, marginBottom: 14, textAlign: 'center' },
  openButton: { alignItems: 'center', backgroundColor: colors.primary, borderRadius: 14, flexDirection: 'row', gap: 8, justifyContent: 'center', marginTop: 12, minHeight: 48 },
  swapButton: { alignItems: 'center', borderRadius: 14, flexDirection: 'row', gap: 7, justifyContent: 'center', marginTop: 8, minHeight: 44 },
  swapText: { color: colors.primary },
  toast: { alignItems: 'center', alignSelf: 'center', backgroundColor: 'rgba(35,31,43,0.92)', borderRadius: 20, flexDirection: 'row', gap: 7, paddingHorizontal: 16, paddingVertical: 10, position: 'absolute', top: 104, zIndex: 20, ...shadows.floating },
  toastText: { color: colors.white },
  postTopline: { alignItems: 'center', flexDirection: 'row' },
  topicIcon: { alignItems: 'center', borderRadius: 18, height: 36, justifyContent: 'center', width: 36 },
  postMetaCopy: { flex: 1, marginLeft: 12 },
  moreCircle: { alignItems: 'center', backgroundColor: colors.canvas, borderRadius: 16, height: 32, justifyContent: 'center', width: 32 },
  postBody: { fontSize: 16, lineHeight: 26, marginTop: 16 },
  postFooter: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginTop: 20 },
  preferencePill: { alignItems: 'center', backgroundColor: colors.primarySoft, borderRadius: radii.full, flexDirection: 'row', gap: 5, paddingHorizontal: 10, paddingVertical: 7 },
  preferenceText: { color: colors.primary, fontWeight: '600' },
  remaining: { color: colors.success, fontWeight: '600' },
  full: { color: colors.inkMuted, fontWeight: '600' },
  reason: { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth, marginTop: 16, paddingTop: 12 },
  feedEnd: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', marginTop: 32, paddingBottom: 8 },
  endLine: { backgroundColor: colors.border, height: StyleSheet.hairlineWidth, width: 48 },
  endIcon: { alignItems: 'center', backgroundColor: colors.primarySoft, borderRadius: 18, height: 36, justifyContent: 'center', marginHorizontal: 12, width: 36 },
  endText: { marginTop: 12, textAlign: 'center', width: '100%' },
});

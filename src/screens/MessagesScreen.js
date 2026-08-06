import React from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { AppText, Screen, StatePanel, UserAvatar } from '../components';
import useMessagesOverview from '../features/messages/useMessagesOverview';
import { colors, spacing } from '../theme';
import { listItems, relativeTime } from './screenUtils';

export function ConversationRow({ conversation, onPress }) {
  const unread = Number(conversation.unreadCount || 0);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`与${conversation.nickname || '匿名倾听者'}的会话${unread ? `，${unread}条未读消息` : ''}`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={styles.avatarWrap}>
        <UserAvatar uri={conversation.avatar} size={48} />
        {unread ? <View style={styles.badge}><AppText variant="meta" style={styles.badgeText}>{unread > 99 ? '99+' : unread}</AppText></View> : null}
      </View>
      <View style={styles.copy}>
        <View style={styles.topline}>
          <AppText variant="label" numberOfLines={1}>{conversation.nickname || '匿名倾听者'}</AppText>
          <AppText variant="meta" color="inkMuted">{relativeTime(conversation.lastMessageAt)}</AppText>
        </View>
        <View style={styles.previewLine}>
          <AppText color="inkMuted" numberOfLines={1} style={styles.preview}>{conversation.lastMessage || '打开对话，说声你好'}</AppText>
        </View>
      </View>
      <Ionicons name="chevron-forward" size={17} color={colors.inkDisabled} />
    </Pressable>
  );
}

export default function MessagesScreen({ navigation }) {
  const overview = useMessagesOverview();
  const conversations = listItems(overview.conversations.data).filter((item) => !item.readOnly || item.system);
  const loading = overview.conversations.loading;
  const refreshing = overview.conversations.refreshing;
  const itemsEmpty = !conversations.length;
  const refresh = overview.conversations.refresh;

  return (
    <Screen scroll contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />}>
      <View accessibilityRole="header" style={styles.header}>
        <AppText variant="title">消息</AppText>
      </View>

      {loading && itemsEmpty ? <StatePanel state="loading" title="正在加载消息" /> : null}
      {!loading && overview.conversations.error && itemsEmpty ? <StatePanel state="error" title="消息暂时没有加载出来" actionLabel="重试" onAction={refresh} /> : null}
      {!loading && !overview.conversations.error && itemsEmpty ? (
        <StatePanel state="empty" title="还没有消息" message="去发现一条想回应的树洞吧。" actionLabel="去发现" onAction={() => navigation.navigate('Discover')} />
      ) : null}

      {!itemsEmpty ? (
        <View style={styles.list}>
          {conversations.map((conversation) => <ConversationRow key={`conversation-${conversation.id}`} conversation={conversation} onPress={() => navigation.navigate('Chat', { conversationId: String(conversation.id) })} />)}
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.md, maxWidth: 560, paddingBottom: 32, paddingHorizontal: 18, paddingTop: 8 },
  header: { paddingBottom: 8, paddingTop: 8 },
  list: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 18, borderWidth: 1, overflow: 'hidden' },
  row: { alignItems: 'center', borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', minHeight: 78, paddingHorizontal: 14, paddingVertical: 13 },
  pressed: { backgroundColor: colors.surfaceSoft },
  copy: { flex: 1, marginLeft: 12, minWidth: 0 },
  avatarWrap: { position:'relative' },
  topline: { alignItems: 'center', flexDirection: 'row', gap: 8, justifyContent: 'space-between' },
  previewLine: { alignItems: 'center', flexDirection: 'row', marginTop: 5 },
  preview: { flex: 1, fontSize: 14, lineHeight: 20, marginTop: 4 },
  badge: { alignItems:'center', backgroundColor:colors.primary, borderColor:colors.surface, borderRadius:11, borderWidth:2, justifyContent:'center', minHeight:22, minWidth:22, paddingHorizontal:5, position:'absolute', right:-8, top:-7 },
  badgeText: { color: colors.white, fontSize: 10, fontWeight: '700', lineHeight:14 },
});

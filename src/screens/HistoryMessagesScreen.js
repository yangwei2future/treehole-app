import React from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { AppText, Screen, StatePanel } from '../components';
import useMessagesOverview from '../features/messages/useMessagesOverview';
import { colors, spacing } from '../theme';
import { listItems } from './screenUtils';
import { ConversationRow } from './MessagesScreen';

export default function HistoryMessagesScreen({ navigation }) {
  const overview = useMessagesOverview();
  const conversations = listItems(overview.conversations.data).filter((item) => item.readOnly);
  const refreshing = overview.conversations.refreshing;

  return (
    <Screen scroll contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={overview.conversations.refresh} tintColor={colors.primary} />}>
      <View accessibilityRole="header" style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="返回"
          hitSlop={8}
          onPress={navigation.goBack}
          style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
        >
          <Ionicons name="chevron-back" size={25} color={colors.ink} />
        </Pressable>
        <View style={styles.headerCopy}>
          <AppText variant="title">历史消息</AppText>
          <AppText color="inkMuted" style={styles.subtitle}>已经结束的对话仍可查看</AppText>
        </View>
      </View>
      {overview.conversations.loading && !conversations.length ? <StatePanel state="loading" title="正在加载历史消息" /> : null}
      {overview.conversations.error && !conversations.length ? <StatePanel state="error" title="历史消息暂时没有加载出来" actionLabel="重试" onAction={overview.conversations.reload} /> : null}
      {!overview.conversations.loading && !overview.conversations.error && !conversations.length ? <StatePanel state="empty" title="还没有历史消息" message="结束的会话会保留在这里。" /> : null}
      {conversations.length ? <View style={styles.list}>{conversations.map((conversation) => <ConversationRow key={String(conversation.id)} conversation={conversation} onPress={() => navigation.navigate('Chat', { conversationId: String(conversation.id) })} />)}</View> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.md, maxWidth: 560, paddingBottom: 32, paddingHorizontal: 18 },
  header: { alignItems: 'center', flexDirection: 'row', minHeight: 72, paddingVertical: spacing.sm },
  backButton: { alignItems: 'center', borderRadius: 22, height: 44, justifyContent: 'center', marginRight: 8, width: 44 },
  pressed: { backgroundColor: colors.surfaceSoft },
  headerCopy: { flex: 1 },
  subtitle: { marginTop: 2 },
  list: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 18, borderWidth: 1, overflow: 'hidden' },
});

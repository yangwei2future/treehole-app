import React, { useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Animated, Modal, PanResponder, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { AppText, Button, Notice, Screen, StatePanel, UserAvatar } from '../components';
import useMessagesOverview from '../features/messages/useMessagesOverview';
import { colors, spacing } from '../theme';
import { listItems, relativeTime } from './screenUtils';
import { conversationsApi } from '../services/api';

const DELETE_WIDTH = 88;

export function ConversationRow({ conversation, onPress, onDelete }) {
  const unread = Number(conversation.unreadCount || 0);
  const translateX = useRef(new Animated.Value(0)).current;
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_event, gesture) => Math.abs(gesture.dx) > 10 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.2,
    onPanResponderMove: (_event, gesture) => translateX.setValue(Math.max(-DELETE_WIDTH, Math.min(0, gesture.dx))),
    onPanResponderRelease: (_event, gesture) => Animated.spring(translateX, { toValue:gesture.dx < -36 ? -DELETE_WIDTH : 0, useNativeDriver:true, damping:24, stiffness:260 }).start(),
    onPanResponderTerminate: () => Animated.spring(translateX, { toValue:0, useNativeDriver:true }).start(),
  })).current;
  return (
    <View style={styles.swipeRow}>
      <Pressable accessibilityLabel={`删除与${conversation.nickname || '匿名倾听者'}的会话`} accessibilityRole="button" onPress={onDelete} style={styles.deleteAction}>
        <AppText variant="label" style={styles.deleteText}>删除</AppText>
      </Pressable>
      <Animated.View style={{ transform:[{ translateX }] }} {...pan.panHandlers}>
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
      </Animated.View>
    </View>
  );
}

function DeleteConversationModal({ conversation, pending, error, onCancel, onConfirm }) {
  const visible = Boolean(conversation);
  return <Modal transparent visible={visible} animationType="fade" statusBarTranslucent onRequestClose={onCancel}>
    <View style={styles.modalRoot} accessibilityViewIsModal>
      <Pressable accessibilityLabel="取消删除" style={styles.modalBackdrop} onPress={onCancel} disabled={pending} />
      <View style={styles.deleteSheet}>
        <View style={styles.sheetHandle} />
        <View style={styles.deleteIcon}>
          <Ionicons name="trash-outline" size={26} color={colors.danger} />
        </View>
        <AppText variant="heading" style={styles.deleteTitle}>删除这段会话？</AppText>
        <AppText color="inkMuted" style={styles.deleteDescription}>
          删除后将找不到与{conversation?.nickname || '匿名倾听者'}的会话，之前的聊天记录也会消失。
        </AppText>
        {error ? <Notice tone="danger">{error}</Notice> : null}
        <View style={styles.modalActions}>
          <Button title="取消" variant="secondary" onPress={onCancel} disabled={pending} style={styles.modalButton} />
          <Button title="确认删除" variant="danger" onPress={onConfirm} pending={pending} disabled={pending} style={styles.modalButton} />
        </View>
      </View>
    </View>
  </Modal>;
}

export default function MessagesScreen({ navigation }) {
  const overview = useMessagesOverview();
  const conversations = listItems(overview.conversations.data).filter((item) => !item.readOnly || item.system);
  const loading = overview.conversations.loading;
  const refreshing = overview.conversations.refreshing;
  const itemsEmpty = !conversations.length;
  const refresh = overview.conversations.refresh;
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deletePending, setDeletePending] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const openDelete = (conversation) => { setDeleteError(''); setDeleteTarget(conversation); };
  const closeDelete = () => { if (!deletePending) { setDeleteTarget(null); setDeleteError(''); } };
  const confirmDelete = async () => {
    if (!deleteTarget || deletePending) return;
    setDeletePending(true); setDeleteError('');
    try {
      await conversationsApi.remove(String(deleteTarget.id));
      overview.conversations.setData((current) => ({ ...current, items:listItems(current).filter((item) => String(item.id) !== String(deleteTarget.id)) }));
      setDeleteTarget(null);
    } catch (error) {
      setDeleteError(error.message || '暂时无法删除，请稍后再试。');
    } finally {
      setDeletePending(false);
    }
  };

  return (
    <Screen scroll contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} />}>
      <DeleteConversationModal conversation={deleteTarget} pending={deletePending} error={deleteError} onCancel={closeDelete} onConfirm={confirmDelete} />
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
          {conversations.map((conversation) => <ConversationRow key={`conversation-${conversation.id}`} conversation={conversation} onPress={() => navigation.navigate('Chat', { conversationId: String(conversation.id) })} onDelete={() => openDelete(conversation)} />)}
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.md, maxWidth: 560, paddingBottom: 32, paddingHorizontal: 18, paddingTop: 8 },
  header: { paddingBottom: 8, paddingTop: 8 },
  list: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 18, borderWidth: 1, overflow: 'hidden' },
  swipeRow: { backgroundColor:colors.surface, overflow:'hidden', position:'relative' },
  deleteAction: { alignItems:'center', backgroundColor:colors.danger, bottom:0, justifyContent:'center', position:'absolute', right:0, top:0, width:DELETE_WIDTH },
  deleteText: { color:colors.white },
  row: { alignItems: 'center', backgroundColor:colors.surface, borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', minHeight: 78, paddingHorizontal: 14, paddingVertical: 13 },
  pressed: { backgroundColor: colors.surfaceSoft },
  copy: { flex: 1, marginLeft: 12, minWidth: 0 },
  avatarWrap: { position:'relative' },
  topline: { alignItems: 'center', flexDirection: 'row', gap: 8, justifyContent: 'space-between' },
  previewLine: { alignItems: 'center', flexDirection: 'row', marginTop: 5 },
  preview: { flex: 1, fontSize: 14, lineHeight: 20, marginTop: 4 },
  badge: { alignItems:'center', backgroundColor:colors.primary, borderColor:colors.surface, borderRadius:11, borderWidth:2, justifyContent:'center', minHeight:22, minWidth:22, paddingHorizontal:5, position:'absolute', right:-8, top:-7 },
  badgeText: { color: colors.white, fontSize: 10, fontWeight: '700', lineHeight:14 },
  modalRoot: { flex:1, justifyContent:'flex-end' },
  modalBackdrop: { backgroundColor:'rgba(28, 23, 38, 0.28)', bottom:0, left:0, position:'absolute', right:0, top:0 },
  deleteSheet: { backgroundColor:colors.surface, borderTopLeftRadius:28, borderTopRightRadius:28, gap:12, paddingBottom:32, paddingHorizontal:24, paddingTop:8 },
  sheetHandle: { alignSelf:'center', backgroundColor:colors.border, borderRadius:2, height:4, marginBottom:8, width:40 },
  deleteIcon: { alignItems:'center', alignSelf:'center', backgroundColor:'rgba(213, 68, 84, 0.08)', borderRadius:28, height:56, justifyContent:'center', width:56 },
  deleteTitle: { textAlign:'center' },
  deleteDescription: { lineHeight:22, paddingHorizontal:8, textAlign:'center' },
  modalActions: { flexDirection:'row', gap:12, marginTop:8 },
  modalButton: { flex:1 },
});

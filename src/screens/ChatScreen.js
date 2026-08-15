import React, { useEffect, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { FlatList, Image, Keyboard, Modal, Pressable, StyleSheet, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { AppText, Button, ChatComposer, Notice, Screen, StatePanel, UserAvatar } from '../components';
import { useSession } from '../session/SessionContext';
import useConversation from '../features/chat/useConversation';
import { safetyApi } from '../services/api';
import { colors, spacing } from '../theme';
import { relativeTime } from './screenUtils';

const MAX_IMAGE_EDGE = 1920;

async function normalizeChatImage(image) {
  const context = ImageManipulator.manipulate(image.uri);
  const width = Number(image.width) || 0;
  const height = Number(image.height) || 0;
  if (Math.max(width, height) > MAX_IMAGE_EDGE) {
    context.resize(width >= height ? { width:MAX_IMAGE_EDGE, height:null } : { width:null, height:MAX_IMAGE_EDGE });
  }
  const rendered = await context.renderAsync();
  const normalized = await rendered.saveAsync({ base64:true, compress:0.78, format:SaveFormat.JPEG });
  if (!normalized.base64 || !normalized.uri) throw new Error('图片转换失败，请换一张图片。');
  return {
    bytes:Math.ceil(normalized.base64.length * 0.75),
    dataUrl:`data:image/jpeg;base64,${normalized.base64}`,
    previewUri:normalized.uri,
  };
}

function ConversationHeader({ title, city, navigation, onSafety }) {
  return (
    <View style={styles.header}>
      <Pressable accessibilityLabel="返回" accessibilityRole="button" onPress={navigation.goBack} style={({ pressed }) => [styles.headerButton, pressed && styles.pressed]}>
        <Ionicons name="chevron-back" size={28} color={colors.ink} />
      </Pressable>
      <View style={styles.headerCopy}><AppText variant="heading" numberOfLines={1} style={styles.headerTitle}>{title}</AppText>{city ? <AppText variant="meta" color="inkMuted" numberOfLines={1} style={styles.headerCity}>{city}</AppText> : null}</View>
      <Pressable accessibilityLabel="安全" accessibilityRole="button" onPress={onSafety} style={({ pressed }) => [styles.headerButton, pressed && styles.pressed]}>
        <Ionicons name="ellipsis-horizontal" size={25} color={colors.ink} />
      </Pressable>
    </View>
  );
}

function MessageBubble({ message, mine, myAvatar, otherAvatar, navigation }) {
  const body = message.text || message.content;
  const imageMessage = message.type === 'image' && message.mediaUrl;
  return (
    <View style={[styles.messageRow, mine && styles.mineRow]} accessibilityLabel={`${mine ? '我发送的' : '对方发送的'}消息，${message.status === 'failed' ? '发送失败' : '已送达'}`}>
      {!mine ? <UserAvatar uri={otherAvatar} size={38} /> : null}
      <View style={[styles.messageColumn, mine && styles.mineColumn]}>
        {imageMessage ? <View style={[styles.imageBubble, mine ? styles.mineImageBubble : styles.otherImageBubble]}>
          <Image accessibilityLabel="聊天图片" resizeMode="cover" source={{ uri:message.mediaUrl }} style={styles.messageImage} />
          {message.status === 'pending' ? <View style={styles.imagePending}><AppText variant="meta" style={styles.imagePendingText}>上传中</AppText></View> : null}
        </View> : <View style={[styles.bubble, mine ? styles.mineBubble : styles.otherBubble]}>
          <AppText style={styles.messageText}>{body}</AppText>
        </View>}
        {message.status === 'failed' ? <View style={styles.failedRow}>
          <AppText variant="meta" color="danger">未送达</AppText>
          <Pressable accessibilityRole="button" accessibilityLabel="重试这条消息" onPress={() => navigation.retryMessage(message)}><AppText variant="meta" color="primary">重新发送</AppText></Pressable>
        </View> : null}
      </View>
      {mine ? <UserAvatar uri={myAvatar} size={38} /> : null}
    </View>
  );
}

function SafetyActionsModal({ visible, blocked, blocking, confirming, error, onClose, onReport, onStartBlock, onCancelBlock, onConfirmBlock }) {
  return (
    <Modal transparent visible={visible} animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.modalRoot} accessibilityViewIsModal>
        <Pressable accessibilityLabel="关闭安全操作" style={styles.modalBackdrop} onPress={onClose} />
        <View style={styles.safetySheet} accessibilityRole="menu" accessibilityLabel="安全操作">
          <View style={styles.sheetHandle} />
          <View style={styles.sheetHeader}>
            <View style={styles.sheetHeaderCopy}>
              <AppText variant="heading">安全操作</AppText>
              <AppText variant="meta" color="inkMuted">保护自己，也帮助维护友善的聊天环境</AppText>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="关闭" onPress={onClose} style={({ pressed }) => [styles.closeButton, pressed && styles.pressed]}>
              <Ionicons name="close" size={22} color={colors.inkMuted} />
            </Pressable>
          </View>

          {!confirming ? <View style={styles.safetyActions}>
            <Pressable accessibilityRole="button" accessibilityLabel="举报这段会话" style={({ pressed }) => [styles.safetyAction, pressed && styles.actionPressed]} onPress={onReport}>
              <View style={styles.actionIcon}><Ionicons name="flag-outline" size={21} color={colors.ink} /></View>
              <View style={styles.actionCopy}>
                <AppText style={styles.actionTitle}>举报这段会话</AppText>
                <AppText variant="meta" color="inkMuted">选择原因并提交给社区审核</AppText>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.inkMuted} />
            </Pressable>
            {!blocked ? <Pressable accessibilityRole="button" accessibilityLabel="屏蔽并结束互动" style={({ pressed }) => [styles.safetyAction, pressed && styles.actionPressed]} onPress={onStartBlock} disabled={blocking}>
              <View style={[styles.actionIcon, styles.dangerIcon]}><Ionicons name="ban-outline" size={21} color={colors.danger} /></View>
              <View style={styles.actionCopy}>
                <AppText color="danger" style={styles.actionTitle}>屏蔽并结束互动</AppText>
                <AppText variant="meta" color="inkMuted">对方无法再与你继续聊天</AppText>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.inkMuted} />
            </Pressable> : <View style={styles.blockedNote}><Ionicons name="checkmark-circle-outline" size={20} color={colors.inkMuted} /><AppText color="inkMuted">这段会话已经结束</AppText></View>}
          </View> : <View style={styles.confirmContent}>
            <View style={styles.confirmIcon}><Ionicons name="shield-outline" size={28} color={colors.danger} /></View>
            <AppText variant="heading" style={styles.confirmTitle}>确认屏蔽对方？</AppText>
            <AppText color="inkMuted" style={styles.confirmDescription}>确认后将立即结束互动，这段旧会话会永久保持只读，且无法恢复。</AppText>
            {error ? <Notice tone="danger">{error}</Notice> : null}
            <Button title="确认屏蔽并结束" variant="danger" onPress={onConfirmBlock} pending={blocking} disabled={blocking} />
            <Button title="取消" variant="ghost" onPress={onCancelBlock} disabled={blocking} />
          </View>}
        </View>
      </View>
    </Modal>
  );
}

export default function ChatScreen({ route, navigation }) {
  const conversationId = typeof route?.params?.conversationId === 'string' ? route.params.conversationId : '';
  const { user, token } = useSession();
  const chat = useConversation(conversationId, { token });
  const [text, setText] = useState('');
  const [blocking, setBlocking] = useState(false);
  const [safetyError, setSafetyError] = useState('');
  const [safetyOpen, setSafetyOpen] = useState(false);
  const [safetyFeedback, setSafetyFeedback] = useState('');
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [imagePending, setImagePending] = useState(false);
  const [composerError, setComposerError] = useState('');
  const scrollRef = useRef(null);
  const keyboardVisible = useRef(false);
  const listLaidOut = useRef(false);
  const contentLaidOut = useRef(false);
  const initialRevealPending = useRef(true);
  const blocked = Boolean(chat.conversation?.blocked || chat.conversation?.readOnly);

  const revealLatestMessage = (animated = true) => {
    requestAnimationFrame(() => scrollRef.current?.scrollToEnd?.({ animated }));
  };

  const revealInitialLatest = () => {
    if (!initialRevealPending.current || !listLaidOut.current || !contentLaidOut.current || chat.loading || !chat.messages.length) return;
    initialRevealPending.current = false;
    // FlatList needs both its viewport and rows measured before scrollToEnd is reliable on Android.
    requestAnimationFrame(() => requestAnimationFrame(() => scrollRef.current?.scrollToEnd?.({ animated:false })));
  };

  const send = async () => {
    const body = text.trim();
    if (!body || body.length > 500) return;
    setText('');
    const result = await chat.send(body);
    if (!result) setText(body);
    else setTimeout(() => revealLatestMessage(true), 0);
  };
  const pickImage = async () => {
    if (imagePending) return;
    setComposerError('');
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes:['images'], allowsEditing:false, quality:1, base64:false, selectionLimit:1 });
      if (result.canceled) return;
      const image = result.assets?.[0];
      if (!image?.uri) return setComposerError('这张图片读取失败，请换一张。');
      setImagePending(true);
      const normalized = await normalizeChatImage(image);
      if (normalized.bytes > 3_000_000) return setComposerError('图片处理后仍然过大，请换一张图片。');
      const sent = await chat.sendImage(normalized.dataUrl, normalized.previewUri);
      if (!sent) setComposerError('图片没有发送成功，可以点图片下方重新发送。');
      else setTimeout(() => revealLatestMessage(true), 0);
    } catch (error) {
      setComposerError(error.message || '图片没有发送成功。');
    } finally {
      setImagePending(false);
    }
  };
  const block = async () => {
    if (blocking) return;
    setBlocking(true); setSafetyError(''); setSafetyFeedback('');
    try { await safetyApi.blockTarget('conversation', conversationId); setSafetyFeedback('已屏蔽并结束互动，这段旧会话会永久保持只读。'); setSafetyOpen(false); setConfirmBlock(false); await chat.reload(); }
    catch (error) { setSafetyError(error.message); }
    finally { setBlocking(false); }
  };

  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => {
      keyboardVisible.current = true;
      // Wait for Android's adjustResize layout pass before measuring the end.
      setTimeout(() => revealLatestMessage(true), 50);
    });
    const hidden = Keyboard.addListener('keyboardDidHide', () => { keyboardVisible.current = false; });
    return () => { shown.remove(); hidden.remove(); };
  }, []);

  useEffect(() => {
    listLaidOut.current = false;
    contentLaidOut.current = false;
    initialRevealPending.current = true;
  }, [conversationId]);

  if (!conversationId) return <Screen><StatePanel state="unavailable" title="会话暂时不可用" actionLabel="返回消息" onAction={() => navigation.navigate('Main', { screen: 'Messages' })} /></Screen>;
  if (chat.loading && !chat.messages.length) return <Screen><StatePanel state="loading" title="正在加载对话" /></Screen>;
  if (chat.error && !chat.messages.length) return <Screen><StatePanel state={chat.error.status === 404 ? 'unavailable' : 'error'} title="会话暂时不可用" message={chat.error.status === 404 ? '它可能不存在，或你没有访问权限。' : chat.error.message} actionLabel="返回消息" onAction={() => navigation.navigate('Main', { screen: 'Messages' })} /></Screen>;

  const retryNavigation = { retryMessage:(message) => message.type === 'image' ? chat.sendImage(message.uploadData, message.previewUri || message.mediaUrl, message) : chat.send(message.text, message) };
  return (
    <Screen keyboardAvoiding contentContainerStyle={styles.screen}>
      <ConversationHeader title={chat.conversation?.nickname || '匿名旅人'} city={chat.conversation?.city} navigation={navigation} onSafety={() => { setSafetyError(''); setConfirmBlock(false); setSafetyOpen(true); }} />
      <SafetyActionsModal
        visible={safetyOpen}
        blocked={blocked}
        blocking={blocking}
        confirming={confirmBlock}
        error={safetyError}
        onClose={() => { if (!blocking) { setSafetyOpen(false); setConfirmBlock(false); setSafetyError(''); } }}
        onReport={() => { setSafetyOpen(false); navigation.navigate('Report', { targetType:'conversation', targetId:conversationId }); }}
        onStartBlock={() => setConfirmBlock(true)}
        onCancelBlock={() => { setConfirmBlock(false); setSafetyError(''); }}
        onConfirmBlock={block}
      />
      {safetyFeedback ? <Notice tone="success" accessibilityLiveRegion="polite">{safetyFeedback}</Notice> : null}
      <FlatList
        ref={scrollRef}
        contentContainerStyle={styles.messages}
        data={chat.messages}
        keyExtractor={(message) => String(message.id || message.clientId)}
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={!chat.loading ? <View style={styles.empty}><AppText color="inkMuted">说句你好，开始这段对话</AppText></View> : null}
        ListHeaderComponent={chat.nextCursor ? <Button title="查看更早消息" variant="ghost" onPress={chat.loadOlder} pending={chat.loading} /> : null}
        maintainVisibleContentPosition={{ minIndexForVisible:0 }}
        onContentSizeChange={() => {
          contentLaidOut.current = true;
          revealInitialLatest();
          if (keyboardVisible.current) revealLatestMessage(false);
        }}
        onLayout={() => {
          listLaidOut.current = true;
          revealInitialLatest();
        }}
        onScrollBeginDrag={() => {
          Keyboard.dismiss();
        }}
        renderItem={({ item:message, index }) => {
          const mine = message.mine ?? String(message.senderId) === String(user?.id);
          const previous = chat.messages[index - 1];
          const showTime = !previous || new Date(message.createdAt).getTime() - new Date(previous.createdAt).getTime() > 5 * 60 * 1000;
          return <View style={styles.messageItem}>
            {showTime ? <AppText variant="meta" color="inkMuted" style={styles.time}>{relativeTime(message.createdAt)}</AppText> : null}
            <MessageBubble message={message} mine={mine} myAvatar={user?.avatar} otherAvatar={chat.conversation?.avatar} navigation={retryNavigation} />
          </View>;
        }}
        showsVerticalScrollIndicator={false}
        style={styles.messageList}
      />
      {blocked ? <View style={styles.readOnly}><AppText color="inkMuted" style={styles.readOnlyText}>{chat.conversation?.system ? '此会话仅用于查看社区通知记录，双方均不能发送消息' : '这段会话已结束'}</AppText></View> : <ChatComposer value={text} onChangeText={setText} onFocus={() => revealLatestMessage(true)} onSend={send} onPickImage={pickImage} imagePending={imagePending} maxLength={500} error={composerError} />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor:'#EDEDED', gap:0, maxWidth:'100%', paddingBottom:0, paddingHorizontal:0 },
  header: { alignItems:'center', backgroundColor:'#F7F7F7', borderBottomColor:'#DADADA', borderBottomWidth:StyleSheet.hairlineWidth, flexDirection:'row', height:60, paddingHorizontal:8 },
  headerButton: { alignItems:'center', height:48, justifyContent:'center', width:48 },
  headerCopy:{ alignItems:'center', flex:1, justifyContent:'center' },
  headerTitle: { fontSize:17, lineHeight:22, textAlign:'center' },
  headerCity:{ lineHeight:16, textAlign:'center' },
  pressed: { opacity:0.45 },
  modalRoot: { flex:1, justifyContent:'flex-end' },
  modalBackdrop: { backgroundColor:'rgba(23, 19, 31, 0.34)', bottom:0, left:0, position:'absolute', right:0, top:0 },
  safetySheet: { backgroundColor:colors.surface, borderTopLeftRadius:24, borderTopRightRadius:24, paddingBottom:24, paddingHorizontal:20, shadowColor:'#4A3E68', shadowOffset:{ width:0, height:-8 }, shadowOpacity:0.12, shadowRadius:24 },
  sheetHandle: { alignSelf:'center', backgroundColor:colors.border, borderRadius:2, height:4, marginBottom:16, marginTop:8, width:40 },
  sheetHeader: { alignItems:'flex-start', flexDirection:'row', gap:12, marginBottom:16 },
  sheetHeaderCopy: { flex:1, gap:4 },
  closeButton: { alignItems:'center', backgroundColor:colors.canvas, borderRadius:20, height:40, justifyContent:'center', width:40 },
  safetyActions: { borderColor:colors.border, borderRadius:16, borderWidth:StyleSheet.hairlineWidth, overflow:'hidden' },
  safetyAction: { alignItems:'center', backgroundColor:colors.surface, flexDirection:'row', gap:12, minHeight:76, paddingHorizontal:16, paddingVertical:12 },
  actionPressed: { backgroundColor:colors.canvas },
  actionIcon: { alignItems:'center', backgroundColor:colors.canvas, borderRadius:20, height:40, justifyContent:'center', width:40 },
  dangerIcon: { backgroundColor:'rgba(213, 68, 84, 0.08)' },
  actionCopy: { flex:1, gap:2 },
  actionTitle: { fontWeight:'600' },
  blockedNote: { alignItems:'center', flexDirection:'row', gap:8, justifyContent:'center', minHeight:64, padding:16 },
  confirmContent: { gap:12, paddingTop:4 },
  confirmIcon: { alignItems:'center', alignSelf:'center', backgroundColor:'rgba(213, 68, 84, 0.08)', borderRadius:28, height:56, justifyContent:'center', width:56 },
  confirmTitle: { textAlign:'center' },
  confirmDescription: { lineHeight:22, marginBottom:4, textAlign:'center' },
  messages: { flexGrow:1, paddingBottom:20, paddingHorizontal:16, paddingTop:16 },
  messageList: { flex:1 },
  messageItem: { gap:16, paddingBottom:16 },
  time: { alignSelf:'center', backgroundColor:'rgba(0,0,0,0.06)', borderRadius:4, overflow:'hidden', paddingHorizontal:8, paddingVertical:3 },
  messageRow: { alignItems:'flex-start', flexDirection:'row', gap:10, justifyContent:'flex-start' },
  mineRow: { justifyContent:'flex-end' },
  messageColumn: { alignItems:'flex-start', maxWidth:'72%' },
  mineColumn: { alignItems:'flex-end' },
  bubble: { borderRadius:8, maxWidth:'100%', paddingHorizontal:13, paddingVertical:10 },
  otherBubble: { backgroundColor:'#FFFFFF', borderTopLeftRadius:3 },
  mineBubble: { backgroundColor:'#D9D2FF', borderTopRightRadius:3 },
  messageText: { fontSize:16, lineHeight:23 },
  imageBubble: { borderRadius:10, overflow:'hidden', position:'relative' },
  mineImageBubble: { borderTopRightRadius:3 },
  otherImageBubble: { borderTopLeftRadius:3 },
  messageImage: { backgroundColor:'#D9D9D9', height:180, width:180 },
  imagePending: { alignItems:'center', backgroundColor:'rgba(0,0,0,0.42)', bottom:0, justifyContent:'center', left:0, position:'absolute', right:0, top:0 },
  imagePendingText: { color:colors.white },
  failedRow: { flexDirection:'row', gap:10, marginTop:4 },
  empty: { alignItems:'center', flex:1, justifyContent:'center', minHeight:240 },
  readOnly: { backgroundColor:'#F1F1F1', borderTopColor:'#DADADA', borderTopWidth:StyleSheet.hairlineWidth, padding:16 },
  readOnlyText: { textAlign:'center' },
});

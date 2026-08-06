import React, { useEffect, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppText, Button, Card, ChatComposer, Notice, Screen, StatePanel, UserAvatar } from '../components';
import { useSession } from '../session/SessionContext';
import useConversation from '../features/chat/useConversation';
import { safetyApi } from '../services/api';
import { colors, spacing } from '../theme';
import { relativeTime } from './screenUtils';

function GenderMark({ gender }) {
  if (!['female', 'male'].includes(gender)) return null;
  const female = gender === 'female';
  return <View accessibilityLabel={female ? '女性' : '男性'} style={[styles.genderMark, female ? styles.femaleMark : styles.maleMark]}>
    <Ionicons name={female ? 'female' : 'male'} size={12} color={female ? '#D65A8C' : '#3984D8'} />
  </View>;
}

function ConversationHeader({ title, gender, navigation, onSafety }) {
  return (
    <View style={styles.header}>
      <Pressable accessibilityLabel="返回" accessibilityRole="button" onPress={navigation.goBack} style={({ pressed }) => [styles.headerButton, pressed && styles.pressed]}>
        <Ionicons name="chevron-back" size={28} color={colors.ink} />
      </Pressable>
      <View style={styles.headerIdentity}>
        <AppText variant="heading" numberOfLines={1} style={styles.headerTitle}>{title}</AppText>
        <GenderMark gender={gender} />
      </View>
      <Pressable accessibilityLabel="安全" accessibilityRole="button" onPress={onSafety} style={({ pressed }) => [styles.headerButton, pressed && styles.pressed]}>
        <Ionicons name="ellipsis-horizontal" size={25} color={colors.ink} />
      </Pressable>
    </View>
  );
}

function MessageBubble({ message, mine, myAvatar, otherAvatar, navigation }) {
  const body = message.text || message.content;
  return (
    <View style={[styles.messageRow, mine && styles.mineRow]} accessibilityLabel={`${mine ? '我发送的' : '对方发送的'}消息，${message.status === 'failed' ? '发送失败' : '已送达'}`}>
      {!mine ? <UserAvatar uri={otherAvatar} size={38} /> : null}
      <View style={[styles.messageColumn, mine && styles.mineColumn]}>
        <View style={[styles.bubble, mine ? styles.mineBubble : styles.otherBubble]}>
          <AppText style={styles.messageText}>{body}</AppText>
        </View>
        {message.status === 'pending' ? <AppText variant="meta" color="inkMuted">发送中…</AppText> : null}
        {message.status === 'failed' ? <View style={styles.failedRow}>
          <AppText variant="meta" color="danger">未送达</AppText>
          <Pressable accessibilityRole="button" accessibilityLabel="重试这条消息" onPress={() => navigation.retryMessage(message)}><AppText variant="meta" color="primary">重新发送</AppText></Pressable>
        </View> : null}
      </View>
      {mine ? <UserAvatar uri={myAvatar} size={38} /> : null}
    </View>
  );
}

export default function ChatScreen({ route, navigation }) {
  const conversationId = typeof route?.params?.conversationId === 'string' ? route.params.conversationId : '';
  const { user } = useSession();
  const chat = useConversation(conversationId);
  const [text, setText] = useState('');
  const [blocking, setBlocking] = useState(false);
  const [safetyError, setSafetyError] = useState('');
  const [safetyOpen, setSafetyOpen] = useState(false);
  const [safetyFeedback, setSafetyFeedback] = useState('');
  const [confirmBlock, setConfirmBlock] = useState(false);
  const scrollRef = useRef(null);
  const initialScrollDone = useRef(false);
  const blocked = Boolean(chat.conversation?.blocked || chat.conversation?.readOnly);

  const send = async () => {
    const body = text.trim();
    if (!body || body.length > 500) return;
    setText('');
    const result = await chat.send(body);
    if (!result) setText(body);
    else setTimeout(() => scrollRef.current?.scrollToEnd?.({ animated:true }), 0);
  };
  const block = async () => {
    if (blocking) return;
    setBlocking(true); setSafetyError(''); setSafetyFeedback('');
    try { await safetyApi.blockTarget('conversation', conversationId); setSafetyFeedback('已屏蔽并结束互动，这段旧会话会永久保持只读。'); setSafetyOpen(false); setConfirmBlock(false); await chat.reload(); }
    catch (error) { setSafetyError(error.message); }
    finally { setBlocking(false); }
  };

  useEffect(() => {
    if (!chat.loading && chat.messages.length && !initialScrollDone.current) {
      initialScrollDone.current = true;
      const timer = setTimeout(() => scrollRef.current?.scrollToEnd?.({ animated:false }), 0);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [chat.loading, chat.messages.length]);

  if (!conversationId) return <Screen><StatePanel state="unavailable" title="会话暂时不可用" actionLabel="返回消息" onAction={() => navigation.navigate('Main', { screen: 'Messages' })} /></Screen>;
  if (chat.loading && !chat.messages.length) return <Screen><StatePanel state="loading" title="正在加载对话" /></Screen>;
  if (chat.error && !chat.messages.length) return <Screen><StatePanel state={chat.error.status === 404 ? 'unavailable' : 'error'} title="会话暂时不可用" message={chat.error.status === 404 ? '它可能不存在，或你没有访问权限。' : chat.error.message} actionLabel="返回消息" onAction={() => navigation.navigate('Main', { screen: 'Messages' })} /></Screen>;

  const retryNavigation = { retryMessage:(message) => chat.send(message.text, message) };
  return (
    <Screen keyboardAvoiding contentContainerStyle={styles.screen}>
      <ConversationHeader title={chat.conversation?.nickname || '匿名旅人'} gender={chat.conversation?.gender} navigation={navigation} onSafety={() => setSafetyOpen((value) => !value)} />
      {safetyOpen ? <View style={styles.safetyPanel}><Card>
        <AppText variant="heading">安全操作</AppText>
        <Button title="举报这段会话" variant="secondary" onPress={() => navigation.navigate('Report', { targetType:'conversation', targetId:conversationId })} />
        {!blocked && !confirmBlock ? <Button title="屏蔽并结束互动" variant="danger" onPress={() => setConfirmBlock(true)} disabled={blocking} /> : null}
        {confirmBlock ? <>
          <Notice tone="warning">确认后这段会话会永久只读。</Notice>
          <Button title="确认屏蔽并结束" variant="danger" onPress={block} pending={blocking} disabled={blocking} />
          <Button title="取消" variant="ghost" onPress={() => setConfirmBlock(false)} disabled={blocking} />
        </> : null}
      </Card></View> : null}
      {safetyFeedback ? <Notice tone="success" accessibilityLiveRegion="polite">{safetyFeedback}</Notice> : null}
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.messages}
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {chat.nextCursor ? <Button title="查看更早消息" variant="ghost" onPress={chat.loadOlder} pending={chat.loading} /> : null}
        {chat.messages.map((message, index) => {
          const mine = message.mine ?? String(message.senderId) === String(user?.id);
          const previous = chat.messages[index - 1];
          const showTime = !previous || new Date(message.createdAt).getTime() - new Date(previous.createdAt).getTime() > 5 * 60 * 1000;
          return <React.Fragment key={String(message.id || message.clientId)}>
            {showTime ? <AppText variant="meta" color="inkMuted" style={styles.time}>{relativeTime(message.createdAt)}</AppText> : null}
            <MessageBubble message={message} mine={mine} myAvatar={user?.avatar} otherAvatar={chat.conversation?.avatar} navigation={retryNavigation} />
          </React.Fragment>;
        })}
        {!chat.messages.length && !chat.loading ? <View style={styles.empty}><AppText color="inkMuted">说句你好，开始这段对话</AppText></View> : null}
      </ScrollView>
      {blocked ? <View style={styles.readOnly}><AppText color="inkMuted" style={styles.readOnlyText}>这段会话已结束</AppText></View> : <ChatComposer value={text} onChangeText={setText} onSend={send} maxLength={500} />}
      {safetyError ? <Notice tone="danger">{safetyError}</Notice> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor:'#EDEDED', gap:0, maxWidth:'100%', paddingBottom:0, paddingHorizontal:0 },
  header: { alignItems:'center', backgroundColor:'#F7F7F7', borderBottomColor:'#DADADA', borderBottomWidth:StyleSheet.hairlineWidth, flexDirection:'row', height:56, paddingHorizontal:8 },
  headerButton: { alignItems:'center', height:48, justifyContent:'center', width:48 },
  headerIdentity: { alignItems:'flex-start', flex:1, flexDirection:'row', justifyContent:'center', minWidth:0 },
  headerTitle: { fontSize:17, lineHeight:24, maxWidth:'82%', textAlign:'center' },
  genderMark: { alignItems:'center', borderRadius:8, height:16, justifyContent:'center', marginLeft:2, marginTop:-3, width:16 },
  femaleMark: { backgroundColor:'#FBE8F0' },
  maleMark: { backgroundColor:'#E6F1FC' },
  pressed: { opacity:0.45 },
  safetyPanel: { backgroundColor:'#EDEDED', padding:12 },
  messages: { flexGrow:1, gap:16, paddingBottom:20, paddingHorizontal:16, paddingTop:16 },
  time: { alignSelf:'center', backgroundColor:'rgba(0,0,0,0.06)', borderRadius:4, overflow:'hidden', paddingHorizontal:8, paddingVertical:3 },
  messageRow: { alignItems:'flex-start', flexDirection:'row', gap:10, justifyContent:'flex-start' },
  mineRow: { justifyContent:'flex-end' },
  messageColumn: { alignItems:'flex-start', maxWidth:'72%' },
  mineColumn: { alignItems:'flex-end' },
  bubble: { borderRadius:8, maxWidth:'100%', paddingHorizontal:13, paddingVertical:10 },
  otherBubble: { backgroundColor:'#FFFFFF', borderTopLeftRadius:3 },
  mineBubble: { backgroundColor:'#D9D2FF', borderTopRightRadius:3 },
  messageText: { fontSize:16, lineHeight:23 },
  failedRow: { flexDirection:'row', gap:10, marginTop:4 },
  empty: { alignItems:'center', flex:1, justifyContent:'center', minHeight:240 },
  readOnly: { backgroundColor:'#F1F1F1', borderTopColor:'#DADADA', borderTopWidth:StyleSheet.hairlineWidth, padding:16 },
  readOnlyText: { textAlign:'center' },
});

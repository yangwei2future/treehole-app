import React, { useEffect, useRef, useState } from 'react';
import { AppHeader, AppText, Button, Card, Notice, Screen, StatePanel, TextField } from '../components';
import { useSession } from '../session/SessionContext';
import useConversation from '../features/chat/useConversation';
import { safetyApi } from '../services/api';
import { relativeTime } from './screenUtils';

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
    if (!result) setText('');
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

  return (
    <Screen scroll keyboardAvoiding scrollRef={scrollRef}>
      <AppHeader title={chat.conversation?.nickname || '匿名对话'} subtitle={chat.conversation?.postSummary || '一对一同伴倾听'} action="安全" onAction={() => setSafetyOpen((value) => !value)} />
      {safetyOpen ? <Card>
        <AppText variant="heading">安全操作</AppText>
        <AppText variant="meta">举报不会自动屏蔽。屏蔽后旧会话永久只读，解除屏蔽也不会恢复这次同意。</AppText>
        <Button title="举报这段会话" variant="secondary" onPress={() => navigation.navigate('Report', { targetType: 'conversation', targetId: conversationId })} />
        {!blocked && !confirmBlock ? <Button title="屏蔽并结束互动" variant="danger" onPress={() => setConfirmBlock(true)} disabled={blocking} /> : null}
        {confirmBlock ? <Card>
          <Notice tone="warning">确认后这段会话会永久只读；即使以后解除屏蔽，也不会恢复这次同意。</Notice>
          <Button title="确认屏蔽并结束" variant="danger" onPress={block} pending={blocking} disabled={blocking} />
          <Button title="取消" variant="ghost" onPress={() => setConfirmBlock(false)} disabled={blocking} />
        </Card> : null}
        <Button title="收起安全操作" variant="ghost" onPress={() => setSafetyOpen(false)} />
      </Card> : null}
      {safetyFeedback ? <Notice tone="success" accessibilityLiveRegion="polite">{safetyFeedback}</Notice> : null}
      {chat.nextCursor ? <Button title="加载更早消息" variant="ghost" onPress={chat.loadOlder} pending={chat.loading} /> : null}
      {chat.messages.map((message) => {
        const mine = message.mine ?? String(message.senderId) === String(user?.id);
        return <Card key={String(message.id || message.clientId)} tone={mine ? 'primary' : 'default'} accessibilityLabel={`${mine ? '我发送的' : '对方发送的'}消息，${message.status === 'failed' ? '发送失败' : '已送达'}`}>
          <AppText>{message.text || message.content}</AppText>
          <AppText variant="meta">{relativeTime(message.createdAt)} {message.status === 'pending' ? '· 正在发送' : message.status === 'failed' ? '· 未送达' : ''}</AppText>
          {!mine && message.id ? <Button title="举报这条消息" variant="ghost" onPress={() => navigation.navigate('Report', { targetType: 'message', targetId: String(message.id) })} /> : null}
          {message.status === 'failed' ? <Button title="重试这条消息" variant="secondary" onPress={() => chat.send(message.text, message)} /> : null}
        </Card>;
      })}
      {!chat.messages.length && !chat.loading ? <StatePanel state="empty" title="对话刚刚开始" message="先用一句简单的话继续倾听。" /> : null}
      {blocked ? <Notice tone="warning">这段旧会话已永久只读。解除屏蔽只恢复未来可见性，不会恢复这次同意。</Notice> : <>
        <TextField label="写一条消息" value={text} onChangeText={setText} multiline maxLength={500} helperText={`${text.length}/500`} />
        <Button title="发送" onPress={send} disabled={!text.trim()} />
      </>}
      {safetyError ? <Notice tone="danger">{safetyError}</Notice> : null}
    </Screen>
  );
}

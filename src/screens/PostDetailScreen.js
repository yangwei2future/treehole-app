import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppHeader, AppText, Button, Card, ChatComposer, Notice, Screen, StatePanel, UserAvatar } from '../components';
import { useSession } from '../session/SessionContext';
import usePost from '../features/posts/usePost';
import { postsApi, safetyApi } from '../services/api';
import { clearDraft, invitationDraftKey, loadDraft, saveDraft } from '../features/shared/draftStore';
import { inspectContent, validateText } from '../features/shared/contentGuard';

export default function PostDetailScreen({ route, navigation }) {
  const postId = typeof route?.params?.postId === 'string' ? route.params.postId : '';
  const { user } = useSession();
  const query = usePost(postId);
  const post = query.data;
  const draftKey = invitationDraftKey(user?.id || 'anonymous', postId || 'missing');
  const [response, setResponse] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [safetyOpen, setSafetyOpen] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const guard = useMemo(() => inspectContent(response), [response]);

  useEffect(() => { loadDraft(draftKey).then((draft) => { if (draft?.response) setResponse(draft.response); }); }, [draftKey]);
  useEffect(() => { const timer = setTimeout(() => { if (response.trim()) saveDraft(draftKey, { response }).catch(() => {}); }, 250); return () => clearTimeout(timer); }, [draftKey, response]);

  const submit = async () => {
    const validation = validateText(response);
    if (validation) return setError(validation);
    if (pending) return;
    setPending(true); setError('');
    try {
      const conversation = await postsApi.startConversation(postId, guard.value);
      setResponse(''); await clearDraft(draftKey);
      navigation.replace('Chat', { conversationId:String(conversation.conversationId) });
    } catch (nextError) { setError(nextError?.message || '消息没有送达，草稿仍在这里。'); if (nextError?.status === 409) await query.reload(); }
    finally { setPending(false); }
  };

  if (!postId) return <Screen><StatePanel state="unavailable" title="内容暂时不可用" message="链接缺少必要信息。" actionLabel="返回" onAction={navigation.goBack} /></Screen>;
  if (query.loading && !post) return <Screen><StatePanel state="loading" title="正在打开树洞" /></Screen>;
  if (query.error && !post) return <Screen><StatePanel state={query.error.status === 404 ? 'unavailable' : 'error'} title="内容暂时不可用" message={query.error.status === 404 ? '它可能已离开，或你没有访问权限。' : query.error.message} actionLabel="返回" onAction={navigation.goBack} /></Screen>;

  const eligibility = post?.eligibility || post?.eligibilityReason || (post?.isAuthor ? '这是你投递的树洞，不能和自己聊天。' : Number(post?.remaining) <= 0 ? '这棵树洞已经被接走了。' : '');
  const canInvite = post?.canInvite !== false && !eligibility && !blocked;
  const blockAuthor = async () => {
    if (blocking) return;
    setBlocking(true); setError('');
    try {
      await safetyApi.blockTarget('post', postId);
      setBlocked(true); setSafetyOpen(false); setConfirmBlock(false);
    } catch (nextError) { setError(nextError?.message || '屏蔽没有完成，请再试一次。'); }
    finally { setBlocking(false); }
  };
  return (
    <Screen scroll keyboardAvoiding contentContainerStyle={styles.screenContent}>
      <AppHeader title="匿名旅人" subtitle="一对一倾听" action="安全" onAction={() => setSafetyOpen((value) => !value)} />
      {safetyOpen ? <Card>
        <AppText variant="heading">安全操作</AppText>
        <AppText variant="meta">举报与屏蔽彼此独立。屏蔽后双方未来内容互相隐藏，旧会话不会恢复为可写。</AppText>
        <Button title="举报这条树洞" variant="secondary" onPress={() => navigation.navigate('Report', { targetType: 'post', targetId: postId })} />
        {!post?.isAuthor && !confirmBlock ? <Button title="屏蔽这位用户" variant="danger" onPress={() => setConfirmBlock(true)} disabled={blocking} /> : null}
        {confirmBlock ? <Card>
          <Notice tone="warning">确认后双方未来内容会互相隐藏，已有会话将永久只读。</Notice>
          <Button title="确认屏蔽" variant="danger" onPress={blockAuthor} pending={blocking} disabled={blocking} />
          <Button title="取消" variant="ghost" onPress={() => setConfirmBlock(false)} disabled={blocking} />
        </Card> : null}
        <Button title="收起安全操作" variant="ghost" onPress={() => setSafetyOpen(false)} />
      </Card> : null}
      {blocked ? <Notice tone="success" accessibilityLiveRegion="polite">已屏蔽这位用户。之后不会再向你展示对方的新内容。</Notice> : null}
      <View style={styles.chatArea}>
        <View style={styles.messageRow}>
          <UserAvatar uri={post?.authorAvatar} size={40} />
          <View style={styles.leftBubble}>
            <AppText>{post?.text || post?.content}</AppText>
          </View>
        </View>
      </View>
      <AppText variant="meta" color="inkMuted" style={styles.costHint}>已消耗 1 枚收取币 · 发出第一句话后直接开始聊天</AppText>
      {eligibility ? <StatePanel state="unavailable" title="现在不能开始聊天" message={typeof eligibility === 'string' ? eligibility : '这棵树洞目前不可回应。'} /> : null}
      {canInvite ? <View style={styles.composer}>
        {guard.contactWarning ? <Notice tone="warning">建议删除联系方式，保护彼此身份。</Notice> : null}
        {guard.crisisWarning ? <Notice tone="danger">若有人正处于即时危险，请联系所在地紧急服务。这里不是实时救援服务。</Notice> : null}
        <ChatComposer value={response} onChangeText={setResponse} onSend={submit} maxLength={200} pending={pending} disabled={!guard.valid} error={error} />
      </View> : null}
    </Screen>
  );
}

const styles=StyleSheet.create({
  screenContent:{ flexGrow:1 },
  chatArea:{ backgroundColor:'#F4F3F7', borderRadius:20, flexGrow:1, gap:20, minHeight:280, padding:16 },
  messageRow:{ alignItems:'flex-start', flexDirection:'row', gap:10, maxWidth:'88%' },
  leftBubble:{ backgroundColor:'#FFFFFF', borderRadius:16, borderTopLeftRadius:4, flexShrink:1, padding:14 },
  costHint:{ textAlign:'center' },
  composer:{ borderRadius:12, gap:8, overflow:'hidden' },
});

import React, { useEffect, useMemo, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppText, Button, Card, ChatComposer, Notice, Screen, StatePanel, UserAvatar } from '../components';
import { useSession } from '../session/SessionContext';
import usePost from '../features/posts/usePost';
import { postsApi, safetyApi } from '../services/api';
import { clearDraft, invitationDraftKey, loadDraft, saveDraft } from '../features/shared/draftStore';
import { inspectContent, validateText } from '../features/shared/contentGuard';
import { colors } from '../theme';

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
    <Screen keyboardAvoiding contentContainerStyle={styles.screenContent}>
      <View style={styles.header}>
        <Pressable accessibilityLabel="返回" accessibilityRole="button" onPress={navigation.goBack} style={({ pressed }) => [styles.headerButton, pressed && styles.pressed]}>
          <Ionicons name="chevron-back" size={28} color={colors.ink} />
        </Pressable>
        <View style={styles.headerCopy}><AppText variant="heading" numberOfLines={1} style={styles.headerTitle}>{post?.authorNickname || '匿名旅人'}</AppText>{post?.authorCity ? <AppText variant="meta" color="inkMuted" numberOfLines={1} style={styles.headerCity}>{post.authorCity}</AppText> : null}</View>
        <Pressable accessibilityLabel="安全" accessibilityRole="button" onPress={() => setSafetyOpen((value) => !value)} style={({ pressed }) => [styles.headerButton, pressed && styles.pressed]}>
          <Ionicons name="ellipsis-horizontal" size={25} color={colors.ink} />
        </Pressable>
      </View>
      {safetyOpen ? <View style={styles.safetyPanel}><Card>
        <AppText variant="heading">安全操作</AppText>
        <Button title="举报这条树洞" variant="secondary" onPress={() => navigation.navigate('Report', { targetType: 'post', targetId: postId })} />
        {!post?.isAuthor && !confirmBlock ? <Button title="屏蔽这位用户" variant="danger" onPress={() => setConfirmBlock(true)} disabled={blocking} /> : null}
        {confirmBlock ? <Card>
          <Notice tone="warning">确认后双方未来内容会互相隐藏，已有会话将永久只读。</Notice>
          <Button title="确认屏蔽" variant="danger" onPress={blockAuthor} pending={blocking} disabled={blocking} />
          <Button title="取消" variant="ghost" onPress={() => setConfirmBlock(false)} disabled={blocking} />
        </Card> : null}
      </Card></View> : null}
      {blocked ? <Notice tone="success" accessibilityLiveRegion="polite">已屏蔽这位用户。之后不会再向你展示对方的新内容。</Notice> : null}
      <ScrollView contentContainerStyle={styles.chatArea} keyboardDismissMode="interactive" keyboardShouldPersistTaps="handled">
        <AppText variant="meta" color="inkMuted" style={styles.systemMessage}>已接到这棵树洞</AppText>
        <View style={styles.messageRow}>
          <UserAvatar uri={post?.authorAvatar} size={38} />
          <View style={styles.leftBubble}>
            <AppText>{post?.text || post?.content}</AppText>
          </View>
        </View>
        {eligibility ? <StatePanel state="unavailable" title="现在不能开始聊天" message={typeof eligibility === 'string' ? eligibility : '这棵树洞目前不可回应。'} /> : null}
      </ScrollView>
      {canInvite ? <View>
        {guard.contactWarning ? <Notice tone="warning">建议删除联系方式，保护彼此身份。</Notice> : null}
        {guard.crisisWarning ? <Notice tone="danger">若有人正处于即时危险，请联系所在地紧急服务。这里不是实时救援服务。</Notice> : null}
        <ChatComposer value={response} onChangeText={setResponse} onSend={submit} maxLength={200} pending={pending} disabled={!guard.valid} error={error} />
      </View> : null}
    </Screen>
  );
}

const styles=StyleSheet.create({
  screenContent:{ backgroundColor:'#EDEDED', gap:0, maxWidth:'100%', paddingBottom:0, paddingHorizontal:0 },
  header:{ alignItems:'center', backgroundColor:'#F7F7F7', borderBottomColor:'#DADADA', borderBottomWidth:StyleSheet.hairlineWidth, flexDirection:'row', height:60, paddingHorizontal:8 },
  headerButton:{ alignItems:'center', height:48, justifyContent:'center', width:48 },
  headerCopy:{ alignItems:'center', flex:1, justifyContent:'center' },
  headerTitle:{ fontSize:17, lineHeight:22, textAlign:'center' },
  headerCity:{ lineHeight:16, textAlign:'center' },
  pressed:{ opacity:0.45 },
  safetyPanel:{ padding:12 },
  chatArea:{ flexGrow:1, gap:16, padding:16 },
  systemMessage:{ alignSelf:'center', backgroundColor:'rgba(0,0,0,0.06)', borderRadius:4, overflow:'hidden', paddingHorizontal:8, paddingVertical:3 },
  messageRow:{ alignItems:'flex-start', flexDirection:'row', gap:10 },
  leftBubble:{ backgroundColor:'#FFFFFF', borderRadius:8, borderTopLeftRadius:3, flexShrink:1, maxWidth:'72%', paddingHorizontal:13, paddingVertical:10 },
});

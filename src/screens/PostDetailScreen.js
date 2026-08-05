import React, { useEffect, useMemo, useState } from 'react';
import { AppHeader, AppText, Button, Card, Notice, Screen, StatePanel, TextField } from '../components';
import { useSession } from '../session/SessionContext';
import usePost from '../features/posts/usePost';
import { invitationsApi, safetyApi } from '../services/api';
import { clearDraft, invitationDraftKey, loadDraft, saveDraft } from '../features/shared/draftStore';
import { inspectContent, validateText } from '../features/shared/contentGuard';
import { relativeTime } from './screenUtils';

export default function PostDetailScreen({ route, navigation }) {
  const postId = typeof route?.params?.postId === 'string' ? route.params.postId : '';
  const { user } = useSession();
  const query = usePost(postId);
  const post = query.data;
  const draftKey = invitationDraftKey(user?.id || 'anonymous', postId || 'missing');
  const [response, setResponse] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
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
      const invitation = await invitationsApi.create(postId, guard.value);
      setResult(invitation); setResponse(''); await clearDraft(draftKey); await query.reload();
    } catch (nextError) { setError(nextError?.message || '邀请没有送达，回应草稿仍在这里。'); if (nextError?.status === 409) await query.reload(); }
    finally { setPending(false); }
  };

  if (!postId) return <Screen><StatePanel state="unavailable" title="内容暂时不可用" message="链接缺少必要信息。" actionLabel="返回" onAction={navigation.goBack} /></Screen>;
  if (query.loading && !post) return <Screen><StatePanel state="loading" title="正在打开树洞" /></Screen>;
  if (query.error && !post) return <Screen><StatePanel state={query.error.status === 404 ? 'unavailable' : 'error'} title="内容暂时不可用" message={query.error.status === 404 ? '它可能已离开，或你没有访问权限。' : query.error.message} actionLabel="返回" onAction={navigation.goBack} /></Screen>;

  const eligibility = post?.eligibility || post?.eligibilityReason || (post?.isAuthor ? '这是你投递的树洞，不能邀请自己。' : Number(post?.remaining) <= 0 ? '回应名额已满。' : '');
  const canInvite = post?.canInvite !== false && !eligibility && !result && !blocked;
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
    <Screen scroll keyboardAvoiding>
      <AppHeader title={post?.topic || '一条树洞'} subtitle={relativeTime(post?.createdAt)} action="安全" onAction={() => setSafetyOpen((value) => !value)} />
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
      <Card>
        <AppText>{post?.text || post?.content}</AppText>
        <AppText variant="meta">回应偏好：{post?.responsePreference || '只想被听见'}</AppText>
        <AppText variant="meta">剩余名额：{post?.remaining ?? '以服务端为准'}</AppText>
      </Card>
      <Notice tone="support">倾听邀请消耗 1 枚金币。对方接受后，你们才能继续聊天；拒绝、撤回或 24 小时过期会退款。</Notice>
      {result ? <Notice tone="success">邀请已送达，正在等待对方回应。接受前不会开启私聊。</Notice> : null}
      {eligibility ? <StatePanel state="unavailable" title="现在不能发送邀请" message={typeof eligibility === 'string' ? eligibility : '这条树洞目前不可回应。'} /> : null}
      {canInvite ? <>
        <TextField label="第一句回应" value={response} onChangeText={setResponse} multiline maxLength={200} helperText={`${response.length}/200 · 先用一句话让对方知道你愿意听`} error={error} />
        {guard.contactWarning ? <Notice tone="warning">建议删除联系方式，保护彼此身份。</Notice> : null}
        {guard.crisisWarning ? <Notice tone="danger">若有人正处于即时危险，请联系所在地紧急服务。这里不是实时救援服务。</Notice> : null}
        <Button title="消耗 1 枚金币，发送邀请" onPress={submit} pending={pending} disabled={pending || !guard.valid} />
      </> : null}
    </Screen>
  );
}

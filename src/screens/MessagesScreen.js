import React, { useState } from 'react';
import { RefreshControl } from 'react-native';
import { AppHeader, AppText, Button, Card, Notice, Row, Screen, Section, StatePanel } from '../components';
import useMessagesOverview from '../features/messages/useMessagesOverview';
import { invitationsApi, safetyApi } from '../services/api';
import { listItems, relativeTime } from './screenUtils';

export default function MessagesScreen({ navigation }) {
  const overview = useMessagesOverview();
  const invitations = listItems(overview.invitations.data).filter((invitation) => invitation.status !== 'blocked');
  const conversations = listItems(overview.conversations.data);
  const [pendingId, setPendingId] = useState('');
  const [feedback, setFeedback] = useState('');
  const [safetyId, setSafetyId] = useState('');
  const [confirmBlockId, setConfirmBlockId] = useState('');

  const transition = async (invitation, action) => {
    if (pendingId) return;
    setPendingId(String(invitation.id)); setFeedback('');
    try {
      const result = await invitationsApi.transition(String(invitation.id), action);
      await overview.invitations.reload();
      if (action === 'accept' && result?.conversationId) navigation.navigate('Chat', { conversationId: String(result.conversationId) });
      else setFeedback(action === 'reject' ? '已拒绝，1 枚金币会退还给邀请者。' : '邀请已撤回，金币与名额已释放。');
    } catch (error) {
      setFeedback(error?.status === 409 ? '状态刚刚发生变化，列表已经刷新。' : error?.message || '操作没有完成，请再试一次。');
      await overview.invitations.reload();
    } finally { setPendingId(''); }
  };

  const refresh = async () => Promise.all([overview.invitations.refresh(), overview.conversations.refresh()]);
  const blockInvitationUser = async (invitation) => {
    if (pendingId) return;
    setPendingId(String(invitation.id)); setFeedback('');
    try {
      await safetyApi.blockTarget('invitation', String(invitation.id));
      setFeedback('已屏蔽这位用户，相关待处理邀请已隐藏。旧会话会保持只读。');
      setSafetyId(''); setConfirmBlockId('');
      await overview.invitations.reload();
    } catch (error) { setFeedback(error?.message || '屏蔽没有完成，请再试一次。'); }
    finally { setPendingId(''); }
  };
  return (
    <Screen scroll refreshControl={<RefreshControl refreshing={overview.invitations.refreshing || overview.conversations.refreshing} onRefresh={refresh} />}>
      <AppHeader title="消息" subtitle="邀请与会话彼此独立" />
      {feedback ? <Notice tone="support" accessibilityLiveRegion="polite">{feedback}</Notice> : null}
      <Section title="待处理邀请">
        {overview.invitations.loading && !invitations.length ? <StatePanel state="loading" title="正在加载邀请" /> : null}
        {overview.invitations.error && !invitations.length ? <StatePanel state="error" title="邀请暂时没加载出来" message={overview.invitations.error.message} actionLabel="重试" onAction={overview.invitations.reload} /> : null}
        {!overview.invitations.loading && !overview.invitations.error && !invitations.length ? <StatePanel state="empty" title="没有待处理邀请" message="收到新的倾听邀请后会出现在这里。" /> : null}
        {invitations.map((invitation) => {
          const isOwner = invitation.role === 'author' || invitation.canAccept;
          const waiting = pendingId === String(invitation.id);
          return <Card key={String(invitation.id)}>
            <AppText variant="label">倾听邀请 · {relativeTime(invitation.createdAt)}</AppText>
            <AppText>{invitation.firstMessage || invitation.postSummary || '有人愿意听你说。'}</AppText>
            <AppText variant="meta">状态：{invitation.status || 'pending'} · 1 枚金币已占用</AppText>
            {invitation.status === 'pending' ? <Row horizontal>
              {isOwner ? <><Button title="接受" onPress={() => transition(invitation, 'accept')} pending={waiting} disabled={Boolean(pendingId)} /><Button title="拒绝" variant="secondary" onPress={() => transition(invitation, 'reject')} disabled={Boolean(pendingId)} /></> : <Button title="撤回邀请" variant="secondary" onPress={() => transition(invitation, 'cancel')} pending={waiting} disabled={Boolean(pendingId)} />}
            </Row> : <Notice tone="neutral">这个邀请已经结束，不能再次操作。</Notice>}
            <Button title="安全操作" variant="ghost" onPress={() => setSafetyId((current) => current === String(invitation.id) ? '' : String(invitation.id))} />
            {safetyId === String(invitation.id) ? <Card>
              <AppText variant="meta">举报与屏蔽彼此独立。屏蔽会立即结束双方新的触达。</AppText>
              <Button title="举报这条邀请" variant="secondary" onPress={() => navigation.navigate('Report', { targetType: 'invitation', targetId: String(invitation.id) })} />
              {confirmBlockId !== String(invitation.id) ? <Button title="屏蔽这位用户" variant="danger" onPress={() => setConfirmBlockId(String(invitation.id))} disabled={Boolean(pendingId)} /> : <Card>
                <Notice tone="warning">确认后双方新的触达会立即停止，已有会话将永久只读。</Notice>
                <Button title="确认屏蔽" variant="danger" onPress={() => blockInvitationUser(invitation)} pending={waiting} disabled={Boolean(pendingId)} />
                <Button title="取消" variant="ghost" onPress={() => setConfirmBlockId('')} disabled={Boolean(pendingId)} />
              </Card>}
              <Button title="收起安全操作" variant="ghost" onPress={() => setSafetyId('')} />
            </Card> : null}
          </Card>;
        })}
      </Section>
      <Section title="现有会话">
        {overview.conversations.loading && !conversations.length ? <StatePanel state="loading" title="正在加载会话" /> : null}
        {overview.conversations.error && !conversations.length ? <StatePanel state="error" title="会话暂时没加载出来" message={overview.conversations.error.message} actionLabel="重试" onAction={overview.conversations.reload} /> : null}
        {!overview.conversations.loading && !overview.conversations.error && !conversations.length ? <StatePanel state="empty" title="还没有会话" message="双方同意后，会话才会在这里出现。" /> : null}
        {conversations.map((conversation) => <Card key={String(conversation.id)} onPress={() => navigation.navigate('Chat', { conversationId: String(conversation.id) })} accessibilityLabel={`会话，${conversation.readOnly ? '只读' : '可继续'}`}>
          <AppText variant="label">{conversation.nickname || '匿名倾听者'} · {relativeTime(conversation.lastMessageAt)}</AppText>
          <AppText>{conversation.postSummary || '关联树洞'}</AppText>
          <AppText variant="meta">{conversation.lastMessage || (conversation.readOnly ? '会话已只读' : '打开继续聊天')}</AppText>
        </Card>)}
      </Section>
    </Screen>
  );
}

import React, { useState } from 'react';
import { AppHeader, AppText, Button, Card, Notice, Screen, Section, StatePanel } from '../components';
import { useSession } from '../session/SessionContext';
import useBlocks from '../features/safety/useBlocks';
import { safetyApi } from '../services/api';
import { listItems } from './screenUtils';

export default function SafetyCenterScreen() {
  const { acceptedAgreementVersion, requiredAgreementVersion } = useSession();
  const query = useBlocks();
  const blocks = listItems(query.data);
  const [pendingId, setPendingId] = useState('');
  const [feedback, setFeedback] = useState('');

  const unblock = async (targetUserId) => {
    if (pendingId) return;
    setPendingId(targetUserId); setFeedback('');
    try { await safetyApi.unblock(targetUserId); setFeedback('已解除屏蔽。只恢复未来可见性，旧会话仍保持只读。'); await query.reload(); }
    catch (error) { setFeedback(error.message); }
    finally { setPendingId(''); }
  };

  return (
    <Screen scroll>
      <AppHeader title="安全中心" subtitle="随时重新查看社区与危机边界" />
      <Notice tone="danger">如果你或他人正处于即时危险，请立即联系所在地的紧急服务。这里不是实时监控或危机救援服务。</Notice>
      <Section title="社区约定">
        <Card>
          <AppText>尊重对方边界，不骚扰、不威胁、不交换联系方式，不把同伴倾听当作医疗建议。</AppText>
          <AppText variant="meta">已接受版本：{acceptedAgreementVersion || '—'} · 当前版本：{requiredAgreementVersion || '—'}</AppText>
        </Card>
      </Section>
      <Section title="已屏蔽用户">
        {feedback ? <Notice tone="support">{feedback}</Notice> : null}
        {query.loading && !blocks.length ? <StatePanel state="loading" title="正在加载屏蔽名单" /> : null}
        {query.error && !blocks.length ? <StatePanel state="error" title="屏蔽名单暂时不可用" message={query.error.message} actionLabel="重试" onAction={query.reload} /> : null}
        {!query.loading && !query.error && !blocks.length ? <StatePanel state="empty" title="没有已屏蔽用户" /> : null}
        {blocks.map((block) => <Card key={String(block.userId || block.id)}>
          <AppText>{block.nickname || '匿名用户'}</AppText>
          <AppText variant="meta">旧会话保持永久只读</AppText>
          <Button title="解除屏蔽" variant="secondary" pending={pendingId === String(block.userId)} onPress={() => unblock(String(block.userId))} />
        </Card>)}
      </Section>
    </Screen>
  );
}

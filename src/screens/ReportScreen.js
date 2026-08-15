import React, { useState } from 'react';
import { AppHeader, AppText, Button, Card, Chip, Notice, Row, Screen, StatePanel, TextField } from '../components';
import { safetyApi } from '../services/api';

const REASONS = [
  { key: 'harassment', code: 'harassment', label: '骚扰/威胁' },
  { key: 'sexual', code: 'sexual', label: '色情内容' },
  { key: 'hate', code: 'hate', label: '仇恨攻击' },
  { key: 'contact', code: 'contact', label: '泄露身份或联系方式' },
  { key: 'minor', code: 'minor', label: '疑似未成年人风险' },
  { key: 'self_harm', code: 'self_harm', label: '自伤或即时危险' },
  { key: 'spam', code: 'spam', label: '垃圾内容' },
  { key: 'other', code: 'other', label: '其他' },
];

export default function ReportScreen({ route, navigation }) {
  const targetType = typeof route?.params?.targetType === 'string' ? route.params.targetType : '';
  const targetId = typeof route?.params?.targetId === 'string' ? route.params.targetId : '';
  const [reasonKey, setReasonKey] = useState('');
  const [detail, setDetail] = useState('');
  const [step, setStep] = useState('reason');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState('');

  const submit = async () => {
    const selectedReason = REASONS.find((item) => item.key === reasonKey);
    if (!selectedReason || pending) return;
    setPending(true); setError('');
    try {
      const result = await safetyApi.report({ target_type: targetType, target_id: targetId, reason: selectedReason.code, detail: detail.trim() || undefined });
      setReceipt(String(result?.reportId || result?.receiptId || result?.id || '已受理'));
      setStep('received');
    } catch (nextError) { setError(nextError.message); }
    finally { setPending(false); }
  };

  if (!targetType || !targetId) return <Screen><StatePanel state="unavailable" title="无法提交举报" message="缺少必要的目标信息。" actionLabel="关闭" onAction={navigation.goBack} /></Screen>;
  if (step === 'received') return <Screen scroll><AppHeader title="举报已收到" /><Notice tone="success">受理编号：{receipt}</Notice><AppText>已自动为你屏蔽对方，之后不会再向你展示对方的新内容。</AppText><AppText>社区规范助手会在消息列表发送受理回执；如果举报内容核实属实，社区会按照规范进行处理。</AppText><Button title="完成" onPress={navigation.goBack} /></Screen>;

  return (
    <Screen scroll keyboardAvoiding role="dialog" accessibilityLabel="举报" accessibilityViewIsModal>
      <AppHeader title="举报" subtitle="提交举报后会自动屏蔽对方" />
      {error ? <Notice tone="danger" accessibilityLiveRegion="assertive">{error}</Notice> : null}
      {step === 'reason' ? <>
        <AppText variant="heading">发生了什么？</AppText>
        <Row horizontal accessibilityRole="radiogroup" accessibilityLabel="举报原因">{REASONS.map((item) => <Chip key={item.key} selected={reasonKey === item.key} onPress={() => setReasonKey(item.key)}>{item.label}</Chip>)}</Row>
        <Button title="下一步" onPress={() => setStep('detail')} disabled={!reasonKey} />
      </> : null}
      {step === 'detail' ? <>
        <TextField label="补充说明（可选）" value={detail} onChangeText={setDetail} multiline maxLength={200} helperText={`${detail.length}/200`} />
        <Notice tone="neutral">提交后将自动屏蔽对方。服务端只会附带目标 ID、类型、原因、时间和经脱敏且限长的必要快照，不会上传整段私聊。</Notice>
        <Row horizontal><Button title="上一步" variant="secondary" onPress={() => setStep('reason')} /><Button title="检查并提交" onPress={() => setStep('review')} /></Row>
      </> : null}
      {step === 'review' ? <>
        <Card><AppText variant="heading">请确认</AppText><AppText>原因：{REASONS.find((item) => item.key === reasonKey)?.label}</AppText>{detail ? <AppText>说明：{detail}</AppText> : null}</Card>
        <Button title="提交举报" onPress={submit} pending={pending} disabled={pending} />
        <Button title="返回修改" variant="secondary" onPress={() => setStep('detail')} disabled={pending} />
      </> : null}
    </Screen>
  );
}

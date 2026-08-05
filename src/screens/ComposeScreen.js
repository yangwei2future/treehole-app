import React, { useEffect, useMemo, useState } from 'react';
import { Alert } from 'react-native';
import { AppHeader, AppText, Button, Card, Chip, Notice, Row, Screen, TextField } from '../components';
import { useSession } from '../session/SessionContext';
import { coinsApi, postsApi } from '../services/api';
import { clearDraft, composeDraftKey, loadDraft, saveDraft } from '../features/shared/draftStore';
import { inspectContent, validateText } from '../features/shared/contentGuard';

const TOPICS = [{ value: 'relationship', label: '关系' }, { value: 'work', label: '工作' }, { value: 'family', label: '家庭' }, { value: 'emotion', label: '情绪' }, { value: 'other', label: '其他' }];
const PREFERENCES = [{ value: 'listen', label: '只想被听见' }, { value: 'advice', label: '希望得到建议' }, { value: 'either', label: '都可以' }];

export default function ComposeScreen({ navigation }) {
  const { user } = useSession();
  const key = composeDraftKey(user?.id || 'anonymous');
  const [topic, setTopic] = useState(TOPICS[0].value);
  const [responsePreference, setPreference] = useState(PREFERENCES[0].value);
  const [text, setText] = useState('');
  const [slots, setSlots] = useState(1);
  const [balance, setBalance] = useState(null);
  const [restored, setRestored] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const guard = useMemo(() => inspectContent(text), [text]);
  const cost = (slots - 1) * 5;

  useEffect(() => {
    let active = true;
    Promise.all([loadDraft(key), coinsApi.summary().catch(() => null)]).then(([draft, coin]) => {
      if (!active) return;
      if (draft) { setTopic(draft.topic || TOPICS[0].value); setPreference(draft.responsePreference || PREFERENCES[0].value); setText(draft.text || ''); setSlots(Number(draft.slots) || 1); setRestored(true); }
      setBalance(coin?.balance ?? null);
    });
    return () => { active = false; };
  }, [key]);

  useEffect(() => {
    const timer = setTimeout(() => { if (text.trim()) saveDraft(key, { topic, responsePreference, text, slots }).catch(() => {}); }, 250);
    return () => clearTimeout(timer);
  }, [key, topic, responsePreference, text, slots]);

  useEffect(() => navigation.addListener('beforeRemove', (event) => {
    if (!text.trim() || pending) return;
    event.preventDefault();
    Alert.alert('保留这份草稿？', '普通返回会自动保留。只有选择放弃才会清除。', [
      { text: '继续编辑', style: 'cancel' },
      { text: '保存并返回', onPress: () => navigation.dispatch(event.data.action) },
      { text: '放弃', style: 'destructive', onPress: async () => { await clearDraft(key); setText(''); navigation.dispatch(event.data.action); } },
    ]);
  }), [navigation, text, pending, key]);

  const submit = async () => {
    const validation = validateText(text);
    if (validation) return setError(validation);
    if (balance != null && balance < cost) return setError('金币不足，草稿已经保留。可以减少回应名额后再试。');
    if (pending) return;
    setPending(true); setError('');
    try {
      await postsApi.create({ topic, response_preference: responsePreference, text: guard.value, max_responses: slots });
      await clearDraft(key);
      setText('');
      navigation.navigate('Main', { screen: 'Discover', params: { published: true } });
    } catch (nextError) { setError(nextError?.message || '没有投递成功，草稿仍在这里。'); }
    finally { setPending(false); }
  };

  return (
    <Screen scroll keyboardAvoiding>
      <AppHeader title="放进树洞" subtitle="你可以慢慢写，草稿会保留在这台设备上" />
      {restored ? <Notice tone="support">已恢复上次未完成的草稿。</Notice> : null}
      <AppText variant="label">主题</AppText>
      <Row horizontal>{TOPICS.map((item) => <Chip key={item.value} selected={topic === item.value} onPress={() => setTopic(item.value)}>{item.label}</Chip>)}</Row>
      <AppText variant="label">希望怎样被回应</AppText>
      <Row horizontal>{PREFERENCES.map((item) => <Chip key={item.value} selected={responsePreference === item.value} onPress={() => setPreference(item.value)}>{item.label}</Chip>)}</Row>
      <TextField label="你的心事" value={text} onChangeText={setText} multiline maxLength={200} helperText={`${text.length}/200 · 对方只会看到你选择公开的信息`} error={error} />
      {guard.contactWarning ? <Notice tone="warning">文字里好像有联系方式。建议删除后再发布，避免暴露身份。</Notice> : null}
      {guard.crisisWarning ? <Notice tone="danger">如果你或他人正处于即时危险，请立即联系所在地的紧急服务。这里不是实时救援服务。</Notice> : null}
      <Card>
        <AppText variant="heading">回应名额与费用</AppText>
        <Row horizontal>{[1, 2, 3].map((value) => <Chip key={value} selected={slots === value} onPress={() => setSlots(value)}>{value} 个</Chip>)}</Row>
        <AppText>当前余额：{balance == null ? '以服务端为准' : `${balance} 枚`}</AppText>
        <AppText>本次成本：{cost} 枚（首个免费，额外每个 5 枚）</AppText>
        {balance != null ? <AppText>提交后预计：{balance - cost} 枚</AppText> : null}
      </Card>
      <Button title="确认投递" onPress={submit} pending={pending} disabled={pending || !guard.valid} />
    </Screen>
  );
}

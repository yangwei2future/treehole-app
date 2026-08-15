import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Modal, Pressable, StyleSheet, View } from 'react-native';
import { AppHeader, AppText, Button, Card, Chip, Notice, Row, Screen, TextField } from '../components';
import { useSession } from '../session/SessionContext';
import { coinsApi, postsApi } from '../services/api';
import { clearDraft, composeDraftKey, loadDraft, saveDraft } from '../features/shared/draftStore';
import { inspectContent, validateText } from '../features/shared/contentGuard';
import { colors, radii, shadows, spacing } from '../theme';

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
  const [leaving, setLeaving] = useState(false);
  const [leaveAction, setLeaveAction] = useState(null);
  const [error, setError] = useState('');
  const allowLeave = useRef(false);
  const guard = useMemo(() => inspectContent(text), [text]);
  const cost = 1;

  useEffect(() => {
    let active = true;
    Promise.all([loadDraft(key), coinsApi.summary().catch(() => null)]).then(([draft, coin]) => {
      if (!active) return;
      if (draft) { setTopic(draft.topic || TOPICS[0].value); setPreference(draft.responsePreference || PREFERENCES[0].value); setText(draft.text || ''); setSlots(Number(draft.slots) || 1); setRestored(true); }
      setBalance(coin?.publishBalance ?? null);
    });
    return () => { active = false; };
  }, [key]);

  useEffect(() => {
    const timer = setTimeout(() => { if (text.trim()) saveDraft(key, { topic, responsePreference, text, slots }).catch(() => {}); }, 250);
    return () => clearTimeout(timer);
  }, [key, topic, responsePreference, text, slots]);

  useEffect(() => navigation.addListener('beforeRemove', (event) => {
    if (allowLeave.current || !text.trim() || pending) return;
    event.preventDefault();
    Keyboard.dismiss();
    setLeaveAction(event.data.action);
  }), [navigation, text, pending, key]);

  const closeLeavePrompt = () => { if (!leaving) setLeaveAction(null); };
  const finishLeaving = (action) => {
    allowLeave.current = true;
    setLeaveAction(null);
    navigation.dispatch(action);
  };
  const saveAndLeave = async () => {
    if (!leaveAction || leaving) return;
    const action = leaveAction;
    setLeaving(true); setError('');
    try {
      await saveDraft(key, { topic, responsePreference, text, slots });
      finishLeaving(action);
    } catch (_nextError) {
      setLeaveAction(null);
      setError('草稿暂时没有保存，请再试一次。');
    } finally { setLeaving(false); }
  };
  const discardAndLeave = async () => {
    if (!leaveAction || leaving) return;
    const action = leaveAction;
    setLeaving(true); setError('');
    try {
      await clearDraft(key);
      setText('');
      finishLeaving(action);
    } catch (_nextError) {
      setLeaveAction(null);
      setError('草稿暂时没有清除，请再试一次。');
    } finally { setLeaving(false); }
  };

  const submit = async () => {
    const validation = validateText(text);
    if (validation) return setError(validation);
    if (balance != null && balance < cost) return setError('投递币不足，草稿已经保留。');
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
        <AppText variant="heading">回应名额</AppText>
        <Row horizontal>{[1, 2, 3].map((value) => <Chip key={value} selected={slots === value} onPress={() => setSlots(value)}>{value} 个</Chip>)}</Row>
        <AppText>投递币：{balance == null ? '以服务端为准' : `${balance} 枚`}</AppText>
        <AppText>本次投递消耗 1 枚</AppText>
      </Card>
      <Button title="消耗 1 枚投递币，确认投递" onPress={submit} pending={pending} disabled={pending || !guard.valid} />
      <Modal transparent visible={Boolean(leaveAction)} animationType="fade" statusBarTranslucent onRequestClose={closeLeavePrompt}>
        <View style={styles.modalRoot} accessibilityViewIsModal>
          <Pressable accessibilityLabel="继续编辑" style={styles.modalBackdrop} onPress={closeLeavePrompt} disabled={leaving} />
          <View style={styles.draftSheet}>
            <View style={styles.sheetHandle} />
            <View style={styles.draftIcon}>
              <Ionicons name="document-text-outline" size={25} color={colors.primary} />
            </View>
            <AppText variant="heading" style={styles.draftTitle}>先把这段话留在这里？</AppText>
            <AppText color="inkMuted" style={styles.draftDescription}>保存后，下次回来可以接着写。</AppText>
            <Button title="保存草稿并退出" onPress={saveAndLeave} pending={leaving} disabled={leaving} style={styles.primaryAction} />
            <Button title="继续写" variant="secondary" onPress={closeLeavePrompt} disabled={leaving} style={styles.secondaryAction} />
            <Pressable accessibilityRole="button" accessibilityLabel="不保存并退出" onPress={discardAndLeave} disabled={leaving} style={styles.discardAction}>
              <AppText variant="label" color="inkMuted">不保存，直接退出</AppText>
            </Pressable>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  modalRoot: { flex:1, justifyContent:'flex-end' },
  modalBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor:'rgba(37, 34, 43, 0.28)' },
  draftSheet: {
    backgroundColor:colors.surface,
    borderTopLeftRadius:28,
    borderTopRightRadius:28,
    paddingBottom:spacing.xxxl,
    paddingHorizontal:spacing.xxl,
    paddingTop:spacing.sm,
    ...shadows.floating,
  },
  sheetHandle: { alignSelf:'center', backgroundColor:colors.border, borderRadius:radii.full, height:4, marginBottom:spacing.xl, width:40 },
  draftIcon: { alignItems:'center', alignSelf:'center', backgroundColor:colors.primarySoft, borderRadius:radii.full, height:52, justifyContent:'center', width:52 },
  draftTitle: { marginTop:spacing.lg, textAlign:'center' },
  draftDescription: { marginTop:spacing.xs, textAlign:'center' },
  primaryAction: { marginTop:spacing.xxl },
  secondaryAction: { marginTop:spacing.md },
  discardAction: { alignItems:'center', justifyContent:'center', minHeight:48, marginTop:spacing.xs },
});

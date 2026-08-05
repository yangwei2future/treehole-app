import React, { useEffect, useMemo, useState } from 'react';
import { Alert } from 'react-native';
import { AppHeader, AppText, Button, Card, Chip, Notice, Row, Screen, StatePanel, TextField } from '../components';
import { useSession } from '../session/SessionContext';
import { profileApi } from '../services/api';

const GENDERS = [{ value: '', label: '不公开' }, { value: 'female', label: '女性' }, { value: 'male', label: '男性' }, { value: 'other', label: '其他' }];

export default function EditProfileScreen({ navigation }) {
  const { updateUser } = useSession();
  const [original, setOriginal] = useState(null);
  const [nickname, setNickname] = useState('');
  const [bio, setBio] = useState('');
  const [city, setCity] = useState('');
  const [gender, setGender] = useState('');
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  const apply = (profile) => { setOriginal(profile); setNickname(profile?.nickname || ''); setBio(profile?.bio || ''); setCity(profile?.city || ''); setGender(profile?.gender || ''); };
  useEffect(() => { let active = true; profileApi.get().then((data) => { if (active) apply(data); }).catch((nextError) => { if (active) setError(nextError.message); }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, []);
  const payload = useMemo(() => ({ nickname: nickname.trim(), bio: bio.trim(), city: city.trim(), gender }), [nickname, bio, city, gender]);
  const dirty = original && Object.entries(payload).some(([key, value]) => (original[key] || '') !== value);

  useEffect(() => navigation.addListener('beforeRemove', (event) => {
    if (!dirty || pending) return;
    event.preventDefault();
    Alert.alert('尚未保存', '要继续编辑，还是放弃这些修改？', [{ text: '继续编辑', style: 'cancel' }, { text: '放弃修改', style: 'destructive', onPress: () => navigation.dispatch(event.data.action) }]);
  }), [navigation, dirty, pending]);

  const save = async () => {
    if (!payload.nickname || payload.nickname.length > 20) return setError('昵称需要 1–20 个字。');
    if (payload.bio.length > 100) return setError('简介最多 100 个字。');
    if (payload.city.length > 20) return setError('城市最多 20 个字。');
    if (pending) return;
    setPending(true); setError('');
    try {
      const updated = await profileApi.update(payload, original.version);
      apply(updated); updateUser(updated); navigation.goBack();
    } catch (nextError) {
      if (nextError.status === 409) {
        const latest = await profileApi.get().catch(() => null);
        const matches = latest && Object.entries(payload).every(([key, value]) => (latest[key] || '') === value);
        if (matches) { apply(latest); updateUser(latest); navigation.goBack(); return; }
        setOriginal(latest || original); setError('资料在另一处被更新。你的输入仍在，请核对后再次保存。');
      } else setError(nextError.message);
    } finally { setPending(false); }
  };

  if (loading) return <Screen><StatePanel state="loading" title="正在加载资料" /></Screen>;
  return (
    <Screen scroll keyboardAvoiding>
      <AppHeader title="编辑匿名资料" subtitle="不要填写手机号、精确地址或其他联系方式" />
      {error ? <Notice tone="danger" accessibilityLiveRegion="assertive">{error}</Notice> : null}
      <Card>
        <TextField label="匿名昵称" value={nickname} onChangeText={setNickname} maxLength={20} helperText={`${nickname.length}/20`} />
        <TextField label="简介" value={bio} onChangeText={setBio} multiline maxLength={100} helperText={`${bio.length}/100`} />
        <TextField label="城市（可不填，不要写精确地址）" value={city} onChangeText={setCity} maxLength={20} />
        <AppText variant="label">性别</AppText>
        <Row horizontal>{GENDERS.map((item) => <Chip key={item.label} selected={gender === item.value} onPress={() => setGender(item.value)}>{item.label}</Chip>)}</Row>
      </Card>
      <Button title="保存修改" onPress={save} pending={pending} disabled={pending || !dirty} />
    </Screen>
  );
}

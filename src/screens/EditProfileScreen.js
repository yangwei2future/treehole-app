import React, { useEffect, useMemo, useState } from 'react';
import { Alert, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { AppHeader, AppText, Button, Card, Chip, Notice, Row, Screen, StatePanel, TextField, UserAvatar } from '../components';
import { useSession } from '../session/SessionContext';
import { profileApi } from '../services/api';

const GENDERS = [{ value: '', label: '不公开' }, { value: 'female', label: '女性' }, { value: 'male', label: '男性' }, { value: 'other', label: '其他' }];

export default function EditProfileScreen({ navigation }) {
  const { updateUser } = useSession();
  const [original, setOriginal] = useState(null);
  const [nickname, setNickname] = useState('');
  const [bio, setBio] = useState('');
  const [gender, setGender] = useState('');
  const [avatar, setAvatar] = useState(null);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  const apply = (profile) => { setOriginal(profile); setNickname(profile?.nickname || ''); setBio(profile?.bio || ''); setGender(profile?.gender || ''); setAvatar(profile?.avatar || null); };
  useEffect(() => { let active = true; profileApi.get().then((data) => { if (active) apply(data); }).catch((nextError) => { if (active) setError(nextError.message); }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, []);
  const payload = useMemo(() => ({ nickname: nickname.trim(), bio: bio.trim(), gender }), [nickname, bio, gender]);
  const dirty = original && (Object.entries(payload).some(([key, value]) => (original[key] || '') !== value) || (original.avatar || null) !== avatar);

  useEffect(() => navigation.addListener('beforeRemove', (event) => {
    if (!dirty || pending) return;
    event.preventDefault();
    Alert.alert('尚未保存', '要继续编辑，还是放弃这些修改？', [{ text: '继续编辑', style: 'cancel' }, { text: '放弃修改', style: 'destructive', onPress: () => navigation.dispatch(event.data.action) }]);
  }), [navigation, dirty, pending]);

  const save = async () => {
    if (!payload.nickname || payload.nickname.length > 20) return setError('昵称需要 1–20 个字。');
    if (payload.bio.length > 100) return setError('简介最多 100 个字。');
    if (pending) return;
    setPending(true); setError('');
    try {
      let updated = await profileApi.update(payload, original.version);
      if ((original.avatar || null) !== avatar) updated = await profileApi.updateAvatar(avatar);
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

  const pickAvatar = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes:['images'], allowsEditing:true, aspect:[1,1], quality:0.35, base64:true });
    if (result.canceled) return;
    const image=result.assets?.[0];
    if (!image?.base64) return setError('头像读取失败，请换一张图片。');
    if (image.fileSize && image.fileSize > 450000) return setError('头像不能超过 450KB，请选择更小的图片。');
    setAvatar(`data:${image.mimeType || 'image/jpeg'};base64,${image.base64}`);
  };

  if (loading) return <Screen><StatePanel state="loading" title="正在加载资料" /></Screen>;
  return (
    <Screen scroll keyboardAvoiding>
      <AppHeader title="编辑匿名资料" subtitle="不要填写手机号、精确地址或其他联系方式" />
      {error ? <Notice tone="danger" accessibilityLiveRegion="assertive">{error}</Notice> : null}
      <Card>
        <View style={{ alignItems:'center', gap:12 }}>
          <UserAvatar uri={avatar} size={88} />
          <Button title="从相册选择头像" variant="secondary" onPress={pickAvatar} />
          {avatar ? <Button title="移除头像" variant="ghost" onPress={() => setAvatar(null)} /> : null}
        </View>
        <TextField label="匿名昵称" value={nickname} onChangeText={setNickname} maxLength={20} helperText={`仅支持文字和表情 · ${nickname.length}/20`} />
        <TextField label="简介" value={bio} onChangeText={setBio} multiline maxLength={100} helperText={`${bio.length}/100`} />
        <View>
          <AppText variant="label">城市</AppText>
          <AppText color="inkMuted">{original?.city || '当前网络暂时无法识别'}</AppText>
          <AppText variant="meta" color="inkMuted">根据当前网络 IP 自动识别，不能手动修改。</AppText>
        </View>
        <AppText variant="label">性别</AppText>
        <Row horizontal>{GENDERS.map((item) => <Chip key={item.label} selected={gender === item.value} onPress={() => setGender(item.value)}>{item.label}</Chip>)}</Row>
      </Card>
      <Button title="保存修改" onPress={save} pending={pending} disabled={pending || !dirty} />
    </Screen>
  );
}

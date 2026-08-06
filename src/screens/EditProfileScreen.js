import React, { useEffect, useMemo, useState } from 'react';
import { Alert, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { AppHeader, AppText, Button, Card, Chip, Notice, Row, Screen, StatePanel, TextField, UserAvatar } from '../components';
import { useSession } from '../session/SessionContext';
import { profileApi } from '../services/api';

const GENDERS = [{ value: '', label: '不公开' }, { value: 'female', label: '女' }, { value: 'male', label: '男' }, { value: 'other', label: '其他' }];
const MAX_AVATAR_BYTES = 2_000_000;
const bytesFromBase64 = (value) => Math.ceil(String(value || '').length * 0.75);

async function compressedAvatar(image) {
  const first = ImageManipulator.manipulate(image.uri);
  if (Math.max(image.width || 0, image.height || 0) > 1024) first.resize({ width:1024, height:null });
  const rendered = await first.renderAsync();
  let result = await rendered.saveAsync({ base64:true, compress:0.72, format:SaveFormat.JPEG });
  if (bytesFromBase64(result.base64) > MAX_AVATAR_BYTES) {
    const retry = ImageManipulator.manipulate(result.uri);
    retry.resize({ width:768, height:null });
    result = await (await retry.renderAsync()).saveAsync({ base64:true, compress:0.55, format:SaveFormat.JPEG });
  }
  return result;
}

export default function EditProfileScreen({ navigation }) {
  const { updateUser } = useSession();
  const [original, setOriginal] = useState(null);
  const [nickname, setNickname] = useState('');
  const [bio, setBio] = useState('');
  const [gender, setGender] = useState('');
  const [avatar, setAvatar] = useState(null);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [processingAvatar, setProcessingAvatar] = useState(false);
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
    if (processingAvatar) return;
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes:['images'], allowsEditing:true, aspect:[1,1], quality:1 });
    if (result.canceled) return;
    const image=result.assets?.[0];
    if (!image?.uri) return setError('头像读取失败，请换一张图片。');
    setProcessingAvatar(true); setError('');
    try {
      const compressed = await compressedAvatar(image);
      if (!compressed.base64) throw new Error('NO_IMAGE_DATA');
      if (bytesFromBase64(compressed.base64) > MAX_AVATAR_BYTES) return setError('图片压缩后仍超过 2MB，请换一张图片。');
      setAvatar(`data:image/jpeg;base64,${compressed.base64}`);
    } catch (_error) {
      setError('图片处理失败，请换一张图片再试。');
    } finally { setProcessingAvatar(false); }
  };

  if (loading) return <Screen><StatePanel state="loading" title="正在加载资料" /></Screen>;
  return (
    <Screen scroll keyboardAvoiding>
      <AppHeader title="编辑匿名资料" subtitle="不要填写手机号、精确地址或其他联系方式" />
      {error ? <Notice tone="danger" accessibilityLiveRegion="assertive">{error}</Notice> : null}
      <Card>
        <View style={{ alignItems:'center', gap:12 }}>
          <UserAvatar uri={avatar} size={88} />
          <Button title={processingAvatar ? '正在压缩头像' : '从相册选择头像'} variant="secondary" onPress={pickAvatar} pending={processingAvatar} disabled={processingAvatar || pending} />
          {avatar ? <Button title="移除头像" variant="ghost" onPress={() => setAvatar(null)} disabled={processingAvatar || pending} /> : null}
        </View>
        <TextField label="匿名昵称" value={nickname} onChangeText={setNickname} maxLength={20} helperText={`${nickname.length}/20`} />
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

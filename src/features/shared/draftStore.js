import AsyncStorage from '@react-native-async-storage/async-storage';

const PREFIX = '@quiet-hollow/draft';

export const composeDraftKey = (userId) => `${PREFIX}/compose/${String(userId)}`;
export const invitationDraftKey = (userId, postId) => `${PREFIX}/invitation/${String(userId)}/${String(postId)}`;

export async function loadDraft(key) {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (_error) {
    return null;
  }
}

export async function saveDraft(key, value) {
  await AsyncStorage.setItem(key, JSON.stringify({ ...value, savedAt: new Date().toISOString() }));
}

export async function clearDraft(key) {
  await AsyncStorage.removeItem(key);
}

export async function clearUserDrafts(userId) {
  const keys = await AsyncStorage.getAllKeys();
  const ownPrefix = `${PREFIX}/`;
  const own = keys.filter((key) => key.startsWith(ownPrefix) && key.includes(`/${String(userId)}`));
  if (own.length) await AsyncStorage.multiRemove(own);
}

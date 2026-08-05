jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

import AsyncStorage from '@react-native-async-storage/async-storage';
import { clearDraft, composeDraftKey, invitationDraftKey, loadDraft, saveDraft } from '../draftStore';

describe('user-scoped drafts', () => {
  beforeEach(() => AsyncStorage.clear());

  it('keeps compose and invitation drafts isolated by user and post', async () => {
    const compose = composeDraftKey('7');
    const invitation = invitationDraftKey('7', '12');
    expect(compose).not.toBe(invitation);
    await saveDraft(compose, { text: '一份草稿' });
    await saveDraft(invitation, { response: '我愿意听' });
    expect((await loadDraft(compose)).text).toBe('一份草稿');
    expect((await loadDraft(invitation)).response).toBe('我愿意听');
    await clearDraft(compose);
    expect(await loadDraft(compose)).toBeNull();
    expect(await loadDraft(invitation)).not.toBeNull();
  });
});

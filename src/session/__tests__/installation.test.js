jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

import { getInstallationId, INSTALLATION_ID_KEY } from '../installation';

test('creates one stable installation id and persists it outside token storage', async () => {
  const storage = { getItem: jest.fn().mockResolvedValue(null), setItem: jest.fn().mockResolvedValue(undefined) };
  const first = await getInstallationId(storage, () => 'installation-123');
  expect(first).toBe('installation-123');
  expect(storage.setItem).toHaveBeenCalledWith(INSTALLATION_ID_KEY, 'installation-123');

  storage.getItem.mockResolvedValue('installation-123');
  expect(await getInstallationId(storage, () => 'different')).toBe('installation-123');
});

import { createSessionStorage } from '../storage';

test('web session adapter keeps refresh tokens in memory and never writes Web Storage', async () => {
  const values = new Map();
  const webStorage = {
    getItem: jest.fn((key) => values.get(key) || null),
    setItem: jest.fn((key, value) => values.set(key, value)),
    removeItem: jest.fn((key) => values.delete(key)),
  };
  const storage = createSessionStorage({ platform: 'web', webStorage, key: 'token' });

  await storage.setRefreshToken('demo-refresh');
  expect(await storage.getRefreshToken()).toBe('demo-refresh');
  expect(webStorage.setItem).not.toHaveBeenCalled();
  expect(await createSessionStorage({ platform: 'web', webStorage, key: 'token' }).getRefreshToken()).toBeNull();
  await storage.removeRefreshToken();
  expect(await storage.getRefreshToken()).toBeNull();
  await storage.setRecoveryToken('recovery');
  expect(await storage.getRecoveryToken()).toBe('recovery');
  await storage.removeRecoveryToken();
  expect(await storage.getRecoveryToken()).toBeNull();
  expect(webStorage.removeItem).not.toHaveBeenCalled();
});

test('native session adapter delegates to SecureStore async methods', async () => {
  const secureStore = {
    WHEN_UNLOCKED: 1,
    getItemAsync: jest.fn().mockResolvedValue('native-token'),
    setItemAsync: jest.fn().mockResolvedValue(undefined),
    deleteItemAsync: jest.fn().mockResolvedValue(undefined),
  };
  const storage = createSessionStorage({ platform: 'ios', secureStore, key: 'token' });

  expect(await storage.getRefreshToken()).toBe('native-token');
  await storage.setRefreshToken('next-token');
  expect(secureStore.setItemAsync).toHaveBeenCalledWith('token', 'next-token', { keychainAccessible: 1 });
  await storage.removeRefreshToken();
  expect(secureStore.deleteItemAsync).toHaveBeenCalledWith('token');
  await storage.setRecoveryToken('recovery');
  expect(secureStore.setItemAsync).toHaveBeenCalledWith('quiet-hollow.account-recovery-token', 'recovery', { keychainAccessible: 1 });
  await storage.removeRecoveryToken();
  expect(secureStore.deleteItemAsync).toHaveBeenCalledWith('quiet-hollow.account-recovery-token');
});


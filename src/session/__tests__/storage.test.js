import { createSessionStorage } from '../storage';

test('web session adapter is session-scoped and replaceable', async () => {
  const values = new Map();
  const webStorage = {
    getItem: jest.fn((key) => values.get(key) || null),
    setItem: jest.fn((key, value) => values.set(key, value)),
    removeItem: jest.fn((key) => values.delete(key)),
  };
  const storage = createSessionStorage({ platform: 'web', webStorage, key: 'token' });

  await storage.setToken('demo-token');
  expect(await storage.getToken()).toBe('demo-token');
  await storage.removeToken();
  expect(await storage.getToken()).toBeNull();
});

test('native session adapter delegates to SecureStore async methods', async () => {
  const secureStore = {
    WHEN_UNLOCKED: 1,
    getItemAsync: jest.fn().mockResolvedValue('native-token'),
    setItemAsync: jest.fn().mockResolvedValue(undefined),
    deleteItemAsync: jest.fn().mockResolvedValue(undefined),
  };
  const storage = createSessionStorage({ platform: 'ios', secureStore, key: 'token' });

  expect(await storage.getToken()).toBe('native-token');
  await storage.setToken('next-token');
  expect(secureStore.setItemAsync).toHaveBeenCalledWith('token', 'next-token', { keychainAccessible: 1 });
  await storage.removeToken();
  expect(secureStore.deleteItemAsync).toHaveBeenCalledWith('token');
});


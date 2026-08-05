import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

export const SESSION_TOKEN_KEY = 'quiet-hollow.session-token';

function getWebSessionStorage() {
  try {
    return globalThis?.sessionStorage || null;
  } catch (error) {
    return null;
  }
}

export function createSessionStorage({
  platform = Platform.OS,
  secureStore = SecureStore,
  webStorage = getWebSessionStorage(),
  key = SESSION_TOKEN_KEY,
} = {}) {
  if (platform === 'web') {
    return {
      async getToken() {
        return webStorage?.getItem(key) || null;
      },
      async setToken(token) {
        if (!webStorage) throw new Error('SESSION_STORAGE_UNAVAILABLE');
        webStorage.setItem(key, token);
      },
      async removeToken() {
        webStorage?.removeItem(key);
      },
    };
  }

  return {
    async getToken() {
      return secureStore.getItemAsync(key);
    },
    async setToken(token) {
      await secureStore.setItemAsync(key, token, {
        keychainAccessible: secureStore.WHEN_UNLOCKED,
      });
    },
    async removeToken() {
      await secureStore.deleteItemAsync(key);
    },
  };
}

export const sessionStorage = createSessionStorage();


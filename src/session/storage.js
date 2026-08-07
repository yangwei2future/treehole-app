import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

export const SESSION_TOKEN_KEY = 'quiet-hollow.refresh-token';

export function createSessionStorage({
  platform = Platform.OS,
  secureStore = SecureStore,
  key = SESSION_TOKEN_KEY,
} = {}) {
  if (platform === 'web') {
    // The web preview deliberately has no durable login. Keeping this value in
    // the adapter closure prevents refresh credentials from reaching Web
    // Storage, where injected JavaScript could recover them after a reload.
    let inMemoryRefreshToken = null;
    return {
      async getRefreshToken() {
        return inMemoryRefreshToken;
      },
      async setRefreshToken(token) {
        inMemoryRefreshToken = token || null;
      },
      async removeRefreshToken() {
        inMemoryRefreshToken = null;
      },
    };
  }

  return {
    async getRefreshToken() {
      return secureStore.getItemAsync(key);
    },
    async setRefreshToken(token) {
      await secureStore.setItemAsync(key, token, {
        keychainAccessible: secureStore.WHEN_UNLOCKED,
      });
    },
    async removeRefreshToken() {
      await secureStore.deleteItemAsync(key);
    },
  };
}

export const sessionStorage = createSessionStorage();


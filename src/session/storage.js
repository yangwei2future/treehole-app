import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

export const SESSION_TOKEN_KEY = 'quiet-hollow.refresh-token';
export const RECOVERY_TOKEN_KEY = 'quiet-hollow.account-recovery-token';

export function createSessionStorage({
  platform = Platform.OS,
  secureStore = SecureStore,
  key = SESSION_TOKEN_KEY,
  recoveryKey = RECOVERY_TOKEN_KEY,
} = {}) {
  if (platform === 'web') {
    // The web preview deliberately has no durable login. Keeping this value in
    // the adapter closure prevents refresh credentials from reaching Web
    // Storage, where injected JavaScript could recover them after a reload.
    let inMemoryRefreshToken = null;
    let inMemoryRecoveryToken = null;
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
      async getRecoveryToken() { return inMemoryRecoveryToken; },
      async setRecoveryToken(token) { inMemoryRecoveryToken = token || null; },
      async removeRecoveryToken() { inMemoryRecoveryToken = null; },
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
    async getRecoveryToken() { return secureStore.getItemAsync(recoveryKey); },
    async setRecoveryToken(token) {
      await secureStore.setItemAsync(recoveryKey, token, { keychainAccessible: secureStore.WHEN_UNLOCKED });
    },
    async removeRecoveryToken() { await secureStore.deleteItemAsync(recoveryKey); },
  };
}

export const sessionStorage = createSessionStorage();


import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';

export const INSTALLATION_ID_KEY = 'quiet-hollow.installation-id';

let installationFlight = null;

export function getInstallationId(storage = AsyncStorage, createId = Crypto.randomUUID) {
  if (!installationFlight) {
    installationFlight = (async () => {
      const existing = await storage.getItem(INSTALLATION_ID_KEY);
      if (existing) return existing;
      const created = createId();
      await storage.setItem(INSTALLATION_ID_KEY, created);
      return created;
    })().finally(() => {
      installationFlight = null;
    });
  }
  return installationFlight;
}

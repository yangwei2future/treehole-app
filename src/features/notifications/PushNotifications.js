import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import React, { useEffect } from 'react';
import { Platform } from 'react-native';
import { pushApi } from '../../services/api';
import { useSession } from '../../session';
import { navigationRef, ROUTES } from '../../navigation/routes';
import { colors } from '../../theme';

const INSTALLATION_ID_KEY = 'quiet-hollow.push-installation-id';
export const PUSH_TOKEN_KEY = 'quiet-hollow.expo-push-token';
const PUSH_SUPPORTED = Platform.OS !== 'web' && Constants.appOwnership !== 'expo';
// Loading expo-notifications itself throws in Expo Go on Android SDK 53+.
// Keep Expo Go usable while enabling the native module in development/release builds.
const Notifications = PUSH_SUPPORTED ? require('expo-notifications') : null;

Notifications?.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound:false,
    shouldSetBadge:true,
    shouldShowBanner:false,
    shouldShowList:false,
  }),
});

async function installationId() {
  const existing = await AsyncStorage.getItem(INSTALLATION_ID_KEY);
  if (existing) return existing;
  const created = Crypto.randomUUID();
  await AsyncStorage.setItem(INSTALLATION_ID_KEY, created);
  return created;
}

function openNotification(notification) {
  const data = notification?.request?.content?.data;
  if (data?.type !== 'conversation' || !data.conversationId) return;
  const navigate = () => navigationRef.navigate(ROUTES.Chat, { conversationId:String(data.conversationId) });
  if (navigationRef.isReady()) navigate();
  else setTimeout(() => navigationRef.isReady() && navigate(), 500);
}

async function registerDevice() {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('messages', {
      name:'聊天消息',
      description:'收到新的聊天回复时提醒你',
      importance:Notifications.AndroidImportance.HIGH,
      vibrationPattern:[0, 180, 120, 180],
      lightColor:colors.primary,
    });
  }
  const existing = await Notifications.getPermissionsAsync();
  const permissions = existing.status === 'granted' ? existing : await Notifications.requestPermissionsAsync();
  if (permissions.status !== 'granted') return null;

  // Android Expo Go no longer supports remote push. Permission is still requested,
  // and registration continues automatically in a development/release build.
  const projectId = Constants.expoConfig?.extra?.eas?.projectId
    || Constants.easConfig?.projectId
    || process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
  if (!projectId) return null;
  const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  await pushApi.register({ token, installation_id:await installationId(), platform:Platform.OS });
  await AsyncStorage.setItem(PUSH_TOKEN_KEY, token);
  return token;
}

export default function PushNotifications() {
  const { isAuthenticated, needsAgreement } = useSession();

  useEffect(() => {
    if (!isAuthenticated || needsAgreement || !PUSH_SUPPORTED) return undefined;
    let active = true;
    registerDevice().catch((error) => {
      if (active) console.warn('Push registration failed', error?.message || error);
    });
    const tokenSubscription = Notifications.addPushTokenListener(async ({ data }) => {
      if (!active || !data) return;
      try {
        await pushApi.register({ token:data, installation_id:await installationId(), platform:Platform.OS });
        await AsyncStorage.setItem(PUSH_TOKEN_KEY, data);
      }
      catch (error) { console.warn('Push token refresh failed', error?.message || error); }
    });
    return () => {
      active = false;
      tokenSubscription.remove();
    };
  }, [isAuthenticated, needsAgreement]);

  useEffect(() => {
    if (!PUSH_SUPPORTED) return undefined;
    const lastResponse = Notifications.getLastNotificationResponse();
    if (lastResponse?.notification) openNotification(lastResponse.notification);
    const subscription = Notifications.addNotificationResponseReceivedListener((response) => openNotification(response.notification));
    return () => subscription.remove();
  }, []);

  return null;
}

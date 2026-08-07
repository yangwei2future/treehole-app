import React from 'react';
import { DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';
import { RootNavigator, linking } from './src/navigation';
import { SessionProvider, useSession } from './src/session';
import LaunchScreen from './src/screens/LaunchScreen';
import LoginScreen from './src/screens/LoginScreen';
import SafetyGateScreen from './src/screens/SafetyGateScreen';
import RegistrationScreen from './src/screens/RegistrationScreen';
import PendingDeletionScreen from './src/screens/PendingDeletionScreen';
import { colors } from './src/theme';
import PushNotifications from './src/features/notifications/PushNotifications';
import { navigationRef } from './src/navigation/routes';

const navigationTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: colors.canvas,
    border: colors.border,
    card: colors.surface,
    notification: colors.support,
    primary: colors.primary,
    text: colors.ink,
  },
};

function AppNavigation() {
  const { status, needsAgreement } = useSession();

  if (status === 'restoring') return <LaunchScreen />;
  if (status === 'anonymous') return <LoginScreen />;
  if (status === 'registration') return <RegistrationScreen />;
  if (status === 'pending_deletion') return <PendingDeletionScreen />;
  if (needsAgreement) return <SafetyGateScreen />;

  return (
    <NavigationContainer ref={navigationRef} linking={linking} theme={navigationTheme}>
      <StatusBar style="dark" />
      <PushNotifications />
      <RootNavigator />
    </NavigationContainer>
  );
}

export default function App() {
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <SessionProvider>
        <AppNavigation />
      </SessionProvider>
    </SafeAreaProvider>
  );
}

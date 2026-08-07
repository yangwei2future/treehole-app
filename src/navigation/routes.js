import { createNavigationContainerRef } from '@react-navigation/native';

export const navigationRef = createNavigationContainerRef();

export const ROUTES = Object.freeze({
  Launch: 'Launch',
  Login: 'Login',
  SafetyGate: 'SafetyGate',
  Main: 'Main',
  Discover: 'Discover',
  Messages: 'Messages',
  Profile: 'Profile',
  Compose: 'Compose',
  PostDetail: 'PostDetail',
  Chat: 'Chat',
  HistoryMessages: 'HistoryMessages',
  EditProfile: 'EditProfile',
  Settings: 'Settings',
  AccountSecurity: 'AccountSecurity',
  SafetyCenter: 'SafetyCenter',
  PhoneChange: 'PhoneChange',
  AccountDeletion: 'AccountDeletion',
  Report: 'Report',
});

export const linking = {
  prefixes: ['treehole://'],
  config: {
    screens: {
      Login: 'login',
      SafetyGate: 'safety',
      Main: {
        path: '',
        screens: {
          Messages: '',
          Discover: 'discover',
          Profile: 'profile',
        },
      },
      Compose: 'compose',
      PostDetail: 'posts/:postId',
      Chat: 'conversations/:conversationId',
      HistoryMessages: 'profile/messages/history',
      EditProfile: 'profile/edit',
      Settings: 'profile/settings',
      AccountSecurity: 'profile/settings/account-security',
      SafetyCenter: 'safety-center',
      PhoneChange: 'profile/phone',
      AccountDeletion: 'profile/delete-account',
      Report: 'report/:targetType/:targetId',
    },
  },
};


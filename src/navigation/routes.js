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
  EditProfile: 'EditProfile',
  SafetyCenter: 'SafetyCenter',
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
          Discover: '',
          Messages: 'messages',
          Profile: 'profile',
        },
      },
      Compose: 'compose',
      PostDetail: 'posts/:postId',
      Chat: 'conversations/:conversationId',
      EditProfile: 'profile/edit',
      SafetyCenter: 'safety-center',
      Report: 'report/:targetType/:targetId',
    },
  },
};


import React from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Pressable } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { colors, typography } from '../theme';
import ChatScreen from '../screens/ChatScreen';
import ComposeScreen from '../screens/ComposeScreen';
import DiscoverScreen from '../screens/DiscoverScreen';
import EditProfileScreen from '../screens/EditProfileScreen';
import HistoryMessagesScreen from '../screens/HistoryMessagesScreen';
import MessagesScreen from '../screens/MessagesScreen';
import PostDetailScreen from '../screens/PostDetailScreen';
import ProfileScreen from '../screens/ProfileScreen';
import ReportScreen from '../screens/ReportScreen';
import SafetyCenterScreen from '../screens/SafetyCenterScreen';
import PhoneChangeScreen from '../screens/PhoneChangeScreen';
import AccountDeletionScreen from '../screens/AccountDeletionScreen';
import SettingsScreen from '../screens/SettingsScreen';
import AccountSecurityScreen from '../screens/AccountSecurityScreen';
import { ROUTES } from './routes';
import { UnreadProvider, useUnread } from '../features/messages/UnreadContext';

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

const TAB_ICONS = {
  Messages: 'chatbubble-outline',
  Discover: 'sparkles-outline',
  Profile: 'person-circle-outline',
};

function TabIcon({ routeName, color }) {
  const name = TAB_ICONS[routeName] || 'ellipse-outline';
  return (
    <Ionicons
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      name={name}
      color={color}
      size={20}
    />
  );
}

function StableTabButton({ children, style, ...props }) {
  return <Pressable {...props} android_ripple={{ color:'transparent' }} style={style}>{children}</Pressable>;
}

export function MainTabs() {
  const { totalUnread } = useUnread();
  return (
    <Tab.Navigator
      initialRouteName={ROUTES.Messages}
      screenOptions={({ route }) => ({
        animation: 'none',
        headerShown: false,
        tabBarButton: (props) => <StableTabButton {...props} />,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.inkMuted,
        tabBarLabelStyle: {
          ...typography.label,
          fontSize: 11,
          lineHeight: 15,
          marginTop: 3,
        },
        tabBarStyle: {
          backgroundColor: 'rgba(255, 255, 255, 0.96)',
          borderTopColor: 'rgba(229, 225, 234, 0.72)',
          height: 72,
          paddingTop: 8,
          paddingBottom: 10,
          shadowColor: '#4A3E68',
          shadowOffset: { width: 0, height: -6 },
          shadowOpacity: 0.06,
          shadowRadius: 20,
          elevation: 12,
        },
        tabBarIconStyle: { marginTop: 1 },
        tabBarItemStyle: { height: 54 },
        tabBarBadgeStyle: { backgroundColor:colors.primary, color:colors.white, fontSize:10, fontWeight:'700', minWidth:18 },
        tabBarIcon: (props) => <TabIcon routeName={route.name} {...props} />,
      })}
    >
      <Tab.Screen
        name={ROUTES.Messages}
        component={MessagesScreen}
        options={{ title: '消息', tabBarAccessibilityLabel: `消息标签页${totalUnread ? `，${totalUnread}条未读` : ''}`, tabBarBadge:totalUnread ? (totalUnread > 99 ? '99+' : totalUnread) : undefined }}
      />
      <Tab.Screen
        name={ROUTES.Discover}
        component={DiscoverScreen}
        options={{ title: '发现', tabBarAccessibilityLabel: '发现标签页' }}
      />
      <Tab.Screen
        name={ROUTES.Profile}
        component={ProfileScreen}
        options={{ title: '我的', tabBarAccessibilityLabel: '我的标签页' }}
      />
    </Tab.Navigator>
  );
}

function AppNavigator() {
  return (
    <Stack.Navigator screenOptions={{ contentStyle: { backgroundColor: colors.canvas }, headerShown: false }}>
      <Stack.Screen name={ROUTES.Main} component={MainTabs} />
      <Stack.Screen name={ROUTES.Compose} component={ComposeScreen} />
      <Stack.Screen name={ROUTES.PostDetail} component={PostDetailScreen} />
      <Stack.Screen name={ROUTES.Chat} component={ChatScreen} options={{ animation:'none' }} />
      <Stack.Screen name={ROUTES.HistoryMessages} component={HistoryMessagesScreen} />
      <Stack.Screen name={ROUTES.EditProfile} component={EditProfileScreen} />
      <Stack.Screen name={ROUTES.Settings} component={SettingsScreen} />
      <Stack.Screen name={ROUTES.AccountSecurity} component={AccountSecurityScreen} />
      <Stack.Screen name={ROUTES.SafetyCenter} component={SafetyCenterScreen} />
      <Stack.Screen name={ROUTES.PhoneChange} component={PhoneChangeScreen} />
      <Stack.Screen name={ROUTES.AccountDeletion} component={AccountDeletionScreen} />
      <Stack.Screen name={ROUTES.Report} component={ReportScreen} options={{ presentation: 'modal' }} />
    </Stack.Navigator>
  );
}

export default function RootNavigator() {
  return <UnreadProvider><AppNavigator /></UnreadProvider>;
}

import React from 'react';
import { Ionicons } from '@expo/vector-icons';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { colors, typography } from '../theme';
import ChatScreen from '../screens/ChatScreen';
import ComposeScreen from '../screens/ComposeScreen';
import DiscoverScreen from '../screens/DiscoverScreen';
import EditProfileScreen from '../screens/EditProfileScreen';
import MessagesScreen from '../screens/MessagesScreen';
import PostDetailScreen from '../screens/PostDetailScreen';
import ProfileScreen from '../screens/ProfileScreen';
import ReportScreen from '../screens/ReportScreen';
import SafetyCenterScreen from '../screens/SafetyCenterScreen';
import { ROUTES } from './routes';

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

const TAB_ICONS = {
  Discover: ['leaf-outline', 'leaf'],
  Messages: ['chatbubbles-outline', 'chatbubbles'],
  Profile: ['person-circle-outline', 'person-circle'],
};

function TabIcon({ routeName, focused, color }) {
  const names = TAB_ICONS[routeName] || ['ellipse-outline', 'ellipse'];
  return (
    <Ionicons
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      name={names[focused ? 1 : 0]}
      color={color}
      size={20}
    />
  );
}

export function MainTabs() {
  return (
    <Tab.Navigator
      initialRouteName={ROUTES.Discover}
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.inkMuted,
        tabBarLabelStyle: {
          ...typography.label,
          fontSize: 12,
          lineHeight: 16,
          marginBottom: 2,
        },
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          height: 64,
          paddingTop: 6,
          paddingBottom: 8,
        },
        tabBarIconStyle: { marginTop: 2 },
        tabBarItemStyle: { height: 56 },
        tabBarIcon: (props) => <TabIcon routeName={route.name} {...props} />,
      })}
    >
      <Tab.Screen
        name={ROUTES.Discover}
        component={DiscoverScreen}
        options={{ title: '发现', tabBarAccessibilityLabel: '发现标签页' }}
      />
      <Tab.Screen
        name={ROUTES.Messages}
        component={MessagesScreen}
        options={{ title: '消息', tabBarAccessibilityLabel: '消息标签页' }}
      />
      <Tab.Screen
        name={ROUTES.Profile}
        component={ProfileScreen}
        options={{ title: '我的', tabBarAccessibilityLabel: '我的标签页' }}
      />
    </Tab.Navigator>
  );
}

export default function RootNavigator() {
  return (
    <Stack.Navigator screenOptions={{ contentStyle: { backgroundColor: colors.canvas }, headerShown: false }}>
      <Stack.Screen name={ROUTES.Main} component={MainTabs} />
      <Stack.Screen name={ROUTES.Compose} component={ComposeScreen} />
      <Stack.Screen name={ROUTES.PostDetail} component={PostDetailScreen} />
      <Stack.Screen name={ROUTES.Chat} component={ChatScreen} />
      <Stack.Screen name={ROUTES.EditProfile} component={EditProfileScreen} />
      <Stack.Screen name={ROUTES.SafetyCenter} component={SafetyCenterScreen} />
      <Stack.Screen name={ROUTES.Report} component={ReportScreen} options={{ presentation: 'modal' }} />
    </Stack.Navigator>
  );
}

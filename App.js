import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Text } from 'react-native';
import HomeScreen from './src/screens/HomeScreen';
import GateScreen from './src/screens/GateScreen';
import TreeholeScreen from './src/screens/TreeholeScreen';
import PostScreen from './src/screens/PostScreen';
import ChatScreen from './src/screens/ChatScreen';
import ConversationsScreen from './src/screens/ConversationsScreen';
import ProfileScreen from './src/screens/ProfileScreen';

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

function TabIcon({ label, focused }) {
  const icons = { Treehole: '🌳', Messages: '💬', Profile: '👤' };
  return <Text style={{ fontSize: 20, opacity: focused ? 1 : 0.5 }}>{icons[label]}</Text>;
}

function MainTabs() {
  return (
    <Tab.Navigator screenOptions={({ route }) => ({
      tabBarIcon: ({ focused }) => <TabIcon label={route.name} focused={focused} />,
      tabBarActiveTintColor: '#6C5CE7',
      headerShown: false,
    })}>
      <Tab.Screen name="Treehole" component={TreeholeScreen} options={{ tabBarLabel: '树洞' }} />
      <Tab.Screen name="Messages" component={ConversationsScreen} options={{ tabBarLabel: '消息' }} />
      <Tab.Screen name="Profile" component={ProfileScreen} options={{ tabBarLabel: '我的' }} />
    </Tab.Navigator>
  );
}

export default function App() {
  return (
    <NavigationContainer>
      <Stack.Navigator screenOptions={{ headerStyle: { backgroundColor: '#F8F8FB' }, headerTintColor: '#6C5CE7' }}>
        <Stack.Screen name="Home" component={HomeScreen} options={{ headerShown: false }} />
        <Stack.Screen name="Gate" component={GateScreen} options={{ title: '年龄确认' }} />
        <Stack.Screen name="Main" component={MainTabs} options={{ headerShown: false }} />
        <Stack.Screen name="Post" component={PostScreen} options={{ title: '树洞' }} />
        <Stack.Screen name="Chat" component={ChatScreen} options={{ title: '对话' }} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme';

export default function UserAvatar({ uri, size = 44 }) {
  if (uri) return <Image accessibilityLabel="用户头像" source={{ uri }} style={{ borderRadius:size / 2, height:size, width:size }} />;
  return <View accessibilityLabel="默认头像" style={[styles.fallback, { borderRadius:size / 2, height:size, width:size }]}><Ionicons name="person-outline" size={size * 0.5} color={colors.primary} /></View>;
}

const styles = StyleSheet.create({ fallback:{ alignItems:'center', backgroundColor:colors.primarySoft, justifyContent:'center' } });

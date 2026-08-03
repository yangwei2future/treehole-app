import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { user, coins } from '../services/api';

export default function ProfileScreen() {
  const [profile, setProfile] = useState(null);
  const [coinLedger, setCoinLedger] = useState([]);

  const load = async () => {
    const p = await user.profile();
    if (p.code === 0) setProfile(p.user);
    const c = await coins.refresh();
    const l = await coins.ledger();
    setCoinLedger(l.records || []);
  };

  useEffect(() => { load(); }, []);

  if (!profile) return <View style={s.container}><Text>加载中...</Text></View>;

  return (
    <View style={s.container}>
      <View style={s.card}>
        <Text style={s.name}>{profile.nickname || '未设置昵称'}</Text>
        <Text style={s.bio}>{profile.bio || '未设置简介'}</Text>
        <Text style={s.info}>{profile.city} · {profile.gender || '未设置'}</Text>
      </View>
      <View style={s.card}>
        <Text style={s.label}>金币余额: {profile.coins}</Text>
        <Text style={s.label}>会员等级: {profile.tier}</Text>
      </View>
      <Text style={s.section}>金币明细</Text>
      {coinLedger.slice(0, 10).map((r, i) => (
        <View key={i} style={s.ledgerItem}><Text>{r.type}: {r.amount}</Text></View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex:1, padding:16, backgroundColor:'#F8F8FB' },
  card: { backgroundColor:'#fff', padding:20, borderRadius:12, marginBottom:12 },
  name: { fontSize:24, fontWeight:'700', color:'#6C5CE7' },
  bio: { fontSize:15, color:'#8E8E93', marginTop:4 },
  info: { fontSize:13, color:'#8E8E93', marginTop:4 },
  label: { fontSize:16, marginBottom:4 },
  section: { fontSize:16, fontWeight:'600', marginVertical:8 },
  ledgerItem: { backgroundColor:'#fff', padding:12, marginVertical:2, borderRadius:8 },
});

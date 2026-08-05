import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import { auth, setToken } from '../services/api';

export default function HomeScreen({ navigation }) {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');

  const login = async () => {
    if (!phone) return Alert.alert('请输入手机号');
    const r = await auth.login(phone, code || '246810');
    if (r.code === 0) { setToken(r.token); navigation.replace('Gate'); }
    else Alert.alert(r.message);
  };

  return (
    <View style={s.container}>
      <Text style={s.title}>树洞</Text>
      <Text style={s.subtitle}>把想说的话，放进树洞里</Text>
      <TextInput style={s.input} placeholder="手机号" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
      <TextInput style={s.input} placeholder="验证码（演示填 246810）" value={code} onChangeText={setCode} keyboardType="number-pad" />
      <TouchableOpacity style={s.btn} onPress={login}><Text style={s.btnText}>登录</Text></TouchableOpacity>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex:1, justifyContent:'center', padding:40, backgroundColor:'#F8F8FB' },
  title: { fontSize:42, fontWeight:'700', textAlign:'center', color:'#6C5CE7', marginBottom:12 },
  subtitle: { fontSize:16, color:'#8E8E93', textAlign:'center', marginBottom:40 },
  input: { backgroundColor:'#fff', borderRadius:12, padding:16, fontSize:16, marginBottom:16, borderWidth:1, borderColor:'#E0E0E0' },
  btn: { backgroundColor:'#6C5CE7', borderRadius:12, padding:16, alignItems:'center' },
  btnText: { color:'#fff', fontSize:18, fontWeight:'600' },
});

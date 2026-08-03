import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Switch } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

export default function GateScreen({ navigation }) {
  const [agreed, setAgreed] = useState(false);
  const confirm = async () => {
    if (!agreed) return;
    await AsyncStorage.setItem('adult_verified', '1');
    navigation.replace('Main');
  };
  return (
    <View style={s.container}>
      <Text style={s.title}>请在开始前确认</Text>
      <Text style={s.desc}>你已年满 18 周岁。本产品不替代医疗、心理治疗或紧急救援。</Text>
      <View style={s.row}><Switch value={agreed} onValueChange={setAgreed} /><Text style={s.label}>我已年满 18 周岁</Text></View>
      <TouchableOpacity style={[s.btn, !agreed && s.btnDisabled]} disabled={!agreed} onPress={confirm}><Text style={s.btnText}>确认并进入</Text></TouchableOpacity>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex:1, justifyContent:'center', padding:40, backgroundColor:'#F8F8FB' },
  title: { fontSize:28, fontWeight:'700', textAlign:'center', marginBottom:20, color:'#6C5CE7' },
  desc: { fontSize:15, color:'#8E8E93', textAlign:'center', marginBottom:40, lineHeight:22 },
  row: { flexDirection:'row', alignItems:'center', marginBottom:40 },
  label: { marginLeft:12, fontSize:16 },
  btn: { backgroundColor:'#6C5CE7', borderRadius:12, padding:16, alignItems:'center' },
  btnDisabled: { opacity: 0.4 },
  btnText: { color:'#fff', fontSize:18, fontWeight:'600' },
});

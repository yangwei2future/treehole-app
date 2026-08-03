import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import { posts, conversations } from '../services/api';

export default function PostScreen({ route, navigation }) {
  const { mode = 'create', post } = route.params || {};
  const [text, setText] = useState('');
  const [maxFishers, setMaxFishers] = useState(1);

  const submit = async () => {
    if (!text.trim()) return Alert.alert('请输入内容');
    if (mode === 'create') {
      const r = await posts.create(text, maxFishers);
      if (r.code === 0) { Alert.alert('已放进树洞'); navigation.goBack(); }
      else Alert.alert(r.message);
    } else {
      const r = await posts.fish(post.id);
      if (r.code !== 0) return Alert.alert(r.message);
      const cr = await conversations.create(post.id, text);
      if (cr.code === 0) navigation.replace('Chat', { conversationId: cr.conversation_id });
    }
  };

  return (
    <View style={s.container}>
      <TextInput style={s.textarea} value={text} onChangeText={setText} placeholder={mode==='create'?'写点什么放进树洞里...':'回复这条消息...'} multiline maxLength={200} />
      {mode === 'create' && (
        <View style={s.row}>
          <Text style={s.label}>可捞人数: {maxFishers}人</Text>
          <TouchableOpacity onPress={() => setMaxFishers(m => m+1)}><Text style={s.link}>+1 (5金币)</Text></TouchableOpacity>
        </View>
      )}
      <TouchableOpacity style={s.btn} onPress={submit}><Text style={s.btnText}>{mode==='create'?'放进树洞':'发送回复'}</Text></TouchableOpacity>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex:1, padding:20, backgroundColor:'#F8F8FB' },
  textarea: { flex:1, backgroundColor:'#fff', borderRadius:12, padding:16, fontSize:16, borderWidth:1, borderColor:'#E0E0E0', textAlignVertical:'top' },
  row: { flexDirection:'row', alignItems:'center', gap:12, marginVertical:12 },
  label: { fontSize:14, color:'#8E8E93' },
  link: { color:'#6C5CE7', fontSize:14 },
  btn: { backgroundColor:'#6C5CE7', borderRadius:12, padding:16, alignItems:'center', marginBottom:20 },
  btnText: { color:'#fff', fontSize:18, fontWeight:'600' },
});

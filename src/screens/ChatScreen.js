import React, { useEffect, useState, useRef } from 'react';
import { View, Text, TextInput, FlatList, TouchableOpacity, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { conversations, reports } from '../services/api';

export default function ChatScreen({ route, navigation }) {
  const { conversationId } = route.params;
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const flatRef = useRef();

  const load = async () => {
    const r = await conversations.messages(conversationId);
    setMessages(r.messages || []);
  };

  useEffect(() => { load(); const t = setInterval(load, 5000); return () => clearInterval(t); }, [conversationId]);

  const send = async () => {
    if (!text.trim()) return;
    const r = await conversations.send(conversationId, text);
    if (r.code === 0) { setText(''); load(); }
  };

  return (
    <KeyboardAvoidingView style={s.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <FlatList ref={flatRef} data={messages} keyExtractor={i => String(i.id)} onContentSizeChange={() => flatRef.current?.scrollToEnd()}
        renderItem={({ item }) => (
          <View style={[s.bubble, item.sender_id === 999 ? s.mine : s.other]}>
            <Text style={s.msgText}>{item.text}</Text>
          </View>
        )}
      />
      <View style={s.inputRow}>
        <TextInput style={s.input} value={text} onChangeText={setText} placeholder="输入消息..." multiline />
        <TouchableOpacity style={s.sendBtn} onPress={send}><Text style={s.sendText}>发送</Text></TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  container: { flex:1, backgroundColor:'#F8F8FB' },
  bubble: { maxWidth:'80%', padding:12, borderRadius:16, marginHorizontal:12, marginVertical:4 },
  mine: { alignSelf:'flex-end', backgroundColor:'#6C5CE7' },
  other: { alignSelf:'flex-start', backgroundColor:'#fff' },
  msgText: { fontSize:15 },
  inputRow: { flexDirection:'row', padding:8, backgroundColor:'#fff', alignItems:'flex-end', borderTopWidth:1, borderColor:'#F0F0F0' },
  input: { flex:1, backgroundColor:'#F8F8FB', borderRadius:20, paddingHorizontal:16, paddingVertical:8, fontSize:15, maxHeight:100 },
  sendBtn: { marginLeft:8, backgroundColor:'#6C5CE7', borderRadius:20, paddingHorizontal:20, paddingVertical:10 },
  sendText: { color:'#fff', fontWeight:'600' },
});

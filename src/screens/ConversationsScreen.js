import React, { useEffect, useState } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet } from 'react-native';
import { conversations as api } from '../services/api';

export default function ConversationsScreen({ navigation }) {
  const [list, setList] = useState([]);
  const load = async () => { const r = await api.list(); setList(r.conversations || []); };
  useEffect(() => { const u = navigation.addListener('focus', load); return u; }, [navigation]);
  return (
    <View style={s.container}>
      <FlatList data={list} keyExtractor={i => String(i.id)}
        renderItem={({ item }) => (
          <TouchableOpacity style={s.item} onPress={() => navigation.navigate('Chat', { conversationId: item.id })}>
            <Text style={s.itemText}>会话 {item.id}</Text>
          </TouchableOpacity>
        )}
        ListEmptyComponent={<Text style={s.empty}>还没有会话</Text>}
      />
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex:1, backgroundColor:'#F8F8FB' },
  item: { backgroundColor:'#fff', padding:16, marginHorizontal:12, marginVertical:4, borderRadius:12 },
  itemText: { fontSize:15 },
  empty: { textAlign:'center', color:'#8E8E93', marginTop:60 },
});

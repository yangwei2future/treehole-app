import React, { useEffect, useState } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, RefreshControl } from 'react-native';
import { posts as api, coins } from '../services/api';

export default function TreeholeScreen({ navigation }) {
  const [filter, setFilter] = useState('random');
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try { const r = await api.list(filter); setList(r.posts || []); } catch {}
    setLoading(false);
  };

  useEffect(() => { load(); coins.refresh(); }, [filter]);
  useEffect(() => { const u = navigation.addListener('focus', load); return u; }, [navigation]);

  const fish = (post) => navigation.navigate('Post', { post, mode: 'fish' });

  return (
    <View style={s.container}>
      <View style={s.bar}>
        {['random','city','gender'].map(f => (
          <TouchableOpacity key={f} onPress={() => setFilter(f)} style={[s.chip, filter===f && s.chipActive]}>
            <Text style={[s.chipText, filter===f && s.chipTextActive]}>{f==='random'?'随机':f==='city'?'同城':'同性别'}</Text>
          </TouchableOpacity>
        ))}
        <TouchableOpacity style={s.postBtn} onPress={() => navigation.navigate('Post', { mode: 'create' })}>
          <Text style={s.postBtnText}>+ 投递</Text>
        </TouchableOpacity>
      </View>
      <FlatList data={list} keyExtractor={i => String(i.id)} refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
        renderItem={({ item }) => (
          <TouchableOpacity style={s.card} onPress={() => fish(item)}>
            <Text style={s.cardText} numberOfLines={3}>{item.text}</Text>
            <Text style={s.meta}>{item.city} · {item.gender} · {item.fished_count}/{item.max_fishers}人已捞 · {item.status==='已捞完'?'[已捞完]':''}</Text>
          </TouchableOpacity>
        )}
        ListEmptyComponent={<Text style={s.empty}>树洞里还没有消息，去投递一条吧</Text>}
      />
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex:1, backgroundColor:'#F8F8FB' },
  bar: { flexDirection:'row', padding:12, gap:8, alignItems:'center', backgroundColor:'#fff', borderBottomWidth:1, borderColor:'#F0F0F0' },
  chip: { paddingHorizontal:16, paddingVertical:8, borderRadius:20, backgroundColor:'#F0EDFF' },
  chipActive: { backgroundColor:'#6C5CE7' },
  chipText: { fontSize:14, color:'#6C5CE7' },
  chipTextActive: { color:'#fff' },
  postBtn: { marginLeft:'auto', backgroundColor:'#6C5CE7', paddingHorizontal:20, paddingVertical:8, borderRadius:20 },
  postBtnText: { color:'#fff', fontSize:14, fontWeight:'600' },
  card: { backgroundColor:'#fff', marginHorizontal:12, marginVertical:6, padding:16, borderRadius:12 },
  cardText: { fontSize:15, lineHeight:22, marginBottom:8 },
  meta: { fontSize:12, color:'#8E8E93' },
  empty: { textAlign:'center', color:'#8E8E93', marginTop:60, fontSize:15 },
});

import React, { useState } from 'react';
import { RefreshControl } from 'react-native';
import { AppHeader, AppText, Button, Card, Chip, Notice, Row, Screen, Section, StatePanel } from '../components';
import usePosts from '../features/posts/usePosts';
import { coinsApi } from '../services/api';
import { listItems, relativeTime } from './screenUtils';

const FILTERS = [{ key: 'random', label: '全部' }, { key: 'topic:relationship', label: '关系' }, { key: 'topic:work', label: '工作' }, { key: 'city', label: '同城' }, { key: 'gender', label: '相同性别' }];

export default function DiscoverScreen({ navigation }) {
  const [filter, setFilter] = useState('random');
  const [balance, setBalance] = useState(null);
  const [listenFeedback, setListenFeedback] = useState('');
  const query = usePosts(filter);
  const items = listItems(query.data);
  React.useEffect(() => { coinsApi.summary().then((data) => setBalance(data?.balance)).catch(() => setBalance(null)); }, []);

  const refreshListeningBatch = async () => {
    setListenFeedback('');
    const result = await query.refresh();
    setListenFeedback(result ? '已换一批树洞，可以慢慢看看。' : '暂时没换到新内容，可以稍后再试。');
  };

  return (
    <Screen scroll refreshControl={<RefreshControl refreshing={query.refreshing} onRefresh={query.refresh} />}>
      <AppHeader title="发现" subtitle="有限的一批内容，慢慢看" action={balance == null ? undefined : `${balance} 枚`} />
      <Card>
        <AppText variant="heading">今天更需要哪一种？</AppText>
        <Button title="想说点什么" onPress={() => navigation.navigate('Compose')} />
        <Button title="安静听一听" variant="secondary" onPress={refreshListeningBatch} pending={query.refreshing} disabled={query.refreshing} />
      </Card>
      {listenFeedback ? <Notice tone="support" accessibilityLiveRegion="polite">{listenFeedback}</Notice> : null}
      <Section title="筛选">
        <Row horizontal accessibilityRole="radiogroup">
          {FILTERS.map((item) => <Chip key={item.key} selected={filter === item.key} onPress={() => setFilter(item.key)} accessibilityLabel={`${item.label}筛选${filter === item.key ? '，已选中' : ''}`}>{item.label}</Chip>)}
        </Row>
      </Section>
      {(filter === 'city' || filter === 'gender') && query.error?.status === 422 ? <Notice tone="warning">需要先在个人资料中补充对应的非精确信息。</Notice> : null}
      {query.loading && !items.length ? <StatePanel state="loading" title="正在找一批树洞" /> : null}
      {query.error && !items.length ? <StatePanel state="error" title="暂时没有连上" message={query.error.message} actionLabel="再试一次" onAction={query.reload} /> : null}
      {!query.loading && !query.error && !items.length ? <StatePanel state="empty" title="这一批暂时没有内容" message="你也可以先写下自己的心事。" actionLabel="去投递" onAction={() => navigation.navigate('Compose')} /> : null}
      {query.error && items.length ? <Notice tone="warning">筛选没有更新，仍显示上一批内容。可以再试一次。</Notice> : null}
      {items.map((post) => {
        const occupied = post.occupied ?? post.occupiedSlots ?? 0;
        const capacity = post.maxResponses ?? post.responseSlots ?? 1;
        const reason = post.eligibilityReason || (post.isAuthor ? '这是你投递的树洞' : occupied >= capacity ? '回应名额已满' : '');
        return (
          <Card key={String(post.id)} onPress={() => navigation.navigate('PostDetail', { postId: String(post.id) })} accessibilityLabel={`树洞，${post.topic || '未分类'}，${reason || '可查看详情'}`}>
            <AppText variant="label">{post.topic || '心事'} · {relativeTime(post.createdAt)}</AppText>
            <AppText>{post.summary || post.text || post.content}</AppText>
            <AppText variant="meta">回应偏好：{post.responsePreference || '只想被听见'}　名额 {occupied}/{capacity}</AppText>
            {reason ? <Notice tone="neutral">{reason}</Notice> : null}
          </Card>
        );
      })}
      {items.length ? <AppText variant="meta">这一批看到这里了。下拉可以刷新，不会自动无限加载。</AppText> : null}
    </Screen>
  );
}

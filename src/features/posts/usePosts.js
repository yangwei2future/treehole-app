import { useCallback } from 'react';
import { postsApi } from '../../services/api';
import useFocusQuery from '../shared/useFocusQuery';

export default function usePosts(filter) {
  const loader = useCallback((signal) => {
    const topic = filter.startsWith('topic:') ? filter.slice(6) : undefined;
    return postsApi.list({ filter: topic ? 'random' : filter, topic, limit: 20 }, signal);
  }, [filter]);
  return useFocusQuery(loader, [filter], { initialData: { items: [], nextCursor: null } });
}

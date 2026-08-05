import { useCallback } from 'react';
import { postsApi } from '../../services/api';
import useFocusQuery from '../shared/useFocusQuery';

export default function usePosts(filter, limit = 1) {
  const loader = useCallback((signal) => {
    const topic = filter.startsWith('topic:') ? filter.slice(6) : undefined;
    return postsApi.list({ filter: topic ? 'random' : filter, topic, limit }, signal);
  }, [filter, limit]);
  return useFocusQuery(loader, [filter, limit], { initialData: { items: [], nextCursor: null } });
}

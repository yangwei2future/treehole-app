import { useCallback } from 'react';
import { postsApi } from '../../services/api';
import useFocusQuery from '../shared/useFocusQuery';

export default function usePost(postId) {
  const valid = typeof postId === 'string' && postId.length > 0;
  const loader = useCallback((signal) => postsApi.get(postId, signal), [postId]);
  return useFocusQuery(loader, [postId], { enabled: valid });
}

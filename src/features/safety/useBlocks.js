import { useCallback } from 'react';
import { safetyApi } from '../../services/api';
import useFocusQuery from '../shared/useFocusQuery';

export default function useBlocks() {
  const loader = useCallback((signal) => safetyApi.blocks(signal), []);
  return useFocusQuery(loader, [], { initialData: { items: [] } });
}

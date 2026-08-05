import { useCallback } from 'react';
import { coinsApi, profileApi } from '../../services/api';
import useFocusQuery from '../shared/useFocusQuery';

export default function useProfile() {
  const profileLoader = useCallback((signal) => profileApi.get(signal), []);
  const coinLoader = useCallback(async (signal) => {
    await coinsApi.refresh({ signal });
    return coinsApi.summary(signal);
  }, []);
  const ledgerLoader = useCallback((signal) => coinsApi.ledger({ limit: 3 }, signal), []);
  return {
    profile: useFocusQuery(profileLoader),
    coins: useFocusQuery(coinLoader),
    ledger: useFocusQuery(ledgerLoader, [], { initialData: { items: [], nextCursor: null } }),
  };
}

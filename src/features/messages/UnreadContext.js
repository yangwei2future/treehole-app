import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useSession } from '../../session/SessionContext';
import { conversationsApi } from '../../services/api';
import { getRealtimeSocket } from '../../services/realtime';

const UnreadContext = createContext({ totalUnread:0, revision:0, refresh:async () => {} });

export function UnreadProvider({ children }) {
  const { token, isAuthenticated, needsAgreement } = useSession();
  const [totalUnread, setTotalUnread] = useState(0);
  const [revision, setRevision] = useState(0);

  const refresh = useCallback(async () => {
    if (!isAuthenticated || needsAgreement) return 0;
    try {
      const result = await conversationsApi.unread();
      const total = Number(result?.totalUnread || 0);
      setTotalUnread(total);
      return total;
    } catch (_error) {
      return null;
    }
  }, [isAuthenticated, needsAgreement]);

  useEffect(() => {
    if (!isAuthenticated || needsAgreement || !token) {
      setTotalUnread(0);
      return undefined;
    }
    const socket = getRealtimeSocket(token);
    const handleUnread = (payload = {}) => {
      if (Number.isFinite(Number(payload.totalUnread))) setTotalUnread(Math.max(0, Number(payload.totalUnread)));
      else refresh();
      setRevision((value) => value + 1);
    };
    const handleConnect = () => refresh();
    socket?.on('unread:changed', handleUnread);
    socket?.on('connect', handleConnect);
    refresh();
    return () => {
      socket?.off('unread:changed', handleUnread);
      socket?.off('connect', handleConnect);
    };
  }, [isAuthenticated, needsAgreement, refresh, token]);

  const value = useMemo(() => ({ totalUnread, revision, refresh }), [refresh, revision, totalUnread]);
  return <UnreadContext.Provider value={value}>{children}</UnreadContext.Provider>;
}

export function useUnread() {
  return useContext(UnreadContext);
}

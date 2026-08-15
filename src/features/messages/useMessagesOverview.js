import { useCallback } from 'react';
import { conversationsApi, invitationsApi } from '../../services/api';
import useFocusQuery from '../shared/useFocusQuery';
import { useUnread } from './UnreadContext';

export default function useMessagesOverview() {
  const { revision } = useUnread();
  const invitationLoader = useCallback((signal) => invitationsApi.list({ limit: 20 }, signal), []);
  const conversationLoader = useCallback((signal) => conversationsApi.list({ limit: 20 }, signal), []);
  return {
    invitations: useFocusQuery(invitationLoader, [], { initialData: { items: [], nextCursor: null } }),
    conversations: useFocusQuery(conversationLoader, [revision], { initialData: { items: [], nextCursor: null } }),
  };
}

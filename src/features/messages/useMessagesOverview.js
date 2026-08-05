import { useCallback } from 'react';
import { conversationsApi, invitationsApi } from '../../services/api';
import useFocusQuery from '../shared/useFocusQuery';

export default function useMessagesOverview() {
  const invitationLoader = useCallback((signal) => invitationsApi.list({ limit: 20 }, signal), []);
  const conversationLoader = useCallback((signal) => conversationsApi.list({ limit: 20 }, signal), []);
  return {
    invitations: useFocusQuery(invitationLoader, [], { initialData: { items: [], nextCursor: null } }),
    conversations: useFocusQuery(conversationLoader, [], { initialData: { items: [], nextCursor: null } }),
  };
}

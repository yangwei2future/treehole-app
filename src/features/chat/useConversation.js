import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { conversationsApi, createIdempotencyKey } from '../../services/api';

function itemsOf(data) { return Array.isArray(data?.items) ? data.items : []; }

export function mergeMessages(existing, incoming) {
  const merged = new Map();
  for (const message of [...existing, ...incoming]) {
    const key = String(message.id || message.clientId);
    merged.set(key, { ...(merged.get(key) || {}), ...message });
  }
  return [...merged.values()].sort((left, right) => {
    const time = new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime();
    return time || String(left.id || left.clientId).localeCompare(String(right.id || right.clientId), undefined, { numeric: true });
  });
}

export default function useConversation(conversationId, { pollMs = 5000 } = {}) {
  const [messages, setMessages] = useState([]);
  const [conversation, setConversation] = useState(null);
  const [nextCursor, setNextCursor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const controller = useRef(null);
  const timer = useRef(null);
  const focused = useRef(false);

  const load = useCallback(async ({ older = false, quiet = false } = {}) => {
    if (!conversationId) return;
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    if (!quiet) setLoading(true);
    try {
      const data = await conversationsApi.messages(conversationId, older ? { cursor: nextCursor, limit: 30 } : { limit: 30 }, current.signal);
      if (current.signal.aborted) return;
      setConversation(data?.conversation || null);
      setNextCursor(data?.nextCursor ?? null);
      const page = [...itemsOf(data)].reverse();
      setMessages((existing) => mergeMessages(existing, page));
      setError(null);
    } catch (nextError) {
      if (nextError?.name !== 'AbortError') setError(nextError);
    } finally {
      if (!current.signal.aborted) setLoading(false);
    }
  }, [conversationId, nextCursor]);

  useFocusEffect(useCallback(() => {
    focused.current = true;
    load();
    const poll = () => {
      timer.current = setTimeout(async () => {
        if (!focused.current) return;
        await load({ quiet: true });
        if (focused.current) poll();
      }, pollMs);
    };
    poll();
    return () => {
      focused.current = false;
      controller.current?.abort();
      clearTimeout(timer.current);
    };
  }, [conversationId, pollMs]));

  useEffect(() => () => clearTimeout(timer.current), []);

  const send = useCallback(async (text, retry = null) => {
    const body = String(text || '').trim();
    if (!body) return null;
    const clientId = retry?.clientId || createIdempotencyKey('message');
    const optimistic = { id: retry?.id || clientId, clientId, text: body, mine: true, status: 'pending', createdAt: new Date().toISOString() };
    setMessages((current) => retry ? current.map((item) => item.clientId === clientId ? optimistic : item) : [...current, optimistic]);
    try {
      const sent = await conversationsApi.send(conversationId, body, { idempotencyKey: clientId });
      setMessages((current) => current.map((item) => item.clientId === clientId ? { ...sent, clientId, status: 'sent' } : item));
      return sent;
    } catch (sendError) {
      setMessages((current) => current.map((item) => item.clientId === clientId ? { ...item, status: 'failed', error: sendError.message } : item));
      return null;
    }
  }, [conversationId]);

  return { conversation, messages, loading, error, nextCursor, reload: load, loadOlder: () => load({ older: true }), send };
}

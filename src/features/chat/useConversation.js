import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { conversationsApi, createIdempotencyKey } from '../../services/api';
import { getRealtimeSocket, sendRealtimeMessage } from '../../services/realtime';
import { normalizeDto } from '../../services/http';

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

export default function useConversation(conversationId, { fallbackPollMs = 15000, token = null } = {}) {
  const [messages, setMessages] = useState([]);
  const [conversation, setConversation] = useState(null);
  const [nextCursor, setNextCursor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const controller = useRef(null);
  const timer = useRef(null);
  const focused = useRef(false);

  const markRead = useCallback(async () => {
    if (!conversationId) return null;
    try { return await conversationsApi.markRead(conversationId); }
    catch (_error) { return null; }
  }, [conversationId]);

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
      if (!older) markRead();
      setError(null);
    } catch (nextError) {
      if (nextError?.name !== 'AbortError') setError(nextError);
    } finally {
      if (!current.signal.aborted) setLoading(false);
    }
  }, [conversationId, markRead, nextCursor]);

  useFocusEffect(useCallback(() => {
    focused.current = true;
    load();
    const activeSocket = getRealtimeSocket(token);
    const joinConversation = () => {
      activeSocket?.emit('conversation:join', { conversationId }, () => {
        if (focused.current) load({ quiet: true });
      });
    };
    const receiveMessage = (message) => {
      if (String(message?.conversationId) !== String(conversationId)) return;
      setMessages((current) => mergeMessages(current, [{ ...normalizeDto(message), status: 'sent' }]));
      markRead();
    };
    activeSocket?.on('connect', joinConversation);
    activeSocket?.on('message:new', receiveMessage);
    if (activeSocket?.connected) joinConversation();

    const fallbackPoll = () => {
      timer.current = setTimeout(async () => {
        if (!focused.current) return;
        if (!activeSocket?.connected) await load({ quiet: true });
        if (focused.current) fallbackPoll();
      }, fallbackPollMs);
    };
    fallbackPoll();
    return () => {
      focused.current = false;
      controller.current?.abort();
      clearTimeout(timer.current);
      activeSocket?.off('connect', joinConversation);
      activeSocket?.off('message:new', receiveMessage);
      activeSocket?.emit('conversation:leave', { conversationId });
    };
  }, [conversationId, fallbackPollMs, load, markRead, token]));

  useEffect(() => () => clearTimeout(timer.current), []);

  const send = useCallback(async (text, retry = null) => {
    const body = String(text || '').trim();
    if (!body) return null;
    const clientId = retry?.clientId || createIdempotencyKey('message');
    const optimistic = { id: retry?.id || clientId, clientId, text: body, mine: true, status: 'pending', createdAt: new Date().toISOString() };
    setMessages((current) => retry ? current.map((item) => item.clientId === clientId ? optimistic : item) : [...current, optimistic]);
    try {
      const activeSocket = getRealtimeSocket(token);
      let sent;
      if (activeSocket?.connected) {
        try {
          sent = await sendRealtimeMessage(activeSocket, { conversationId, text: body, clientId });
        } catch (socketError) {
          // A transport can close after the server committed and pushed the message but
          // before its ACK reaches this device. Replaying the same idempotency key over
          // HTTP tells us whether it committed without ever creating a duplicate.
          if (socketError?.code) throw socketError;
          sent = await conversationsApi.send(conversationId, body, { idempotencyKey: clientId });
        }
      } else {
        sent = await conversationsApi.send(conversationId, body, { idempotencyKey: clientId });
      }
      setMessages((current) => current.map((item) => item.clientId === clientId ? { ...sent, clientId, status: 'sent' } : item));
      return sent;
    } catch (sendError) {
      setMessages((current) => current.map((item) => item.clientId === clientId ? { ...item, status: 'failed', error: sendError.message } : item));
      return null;
    }
  }, [conversationId, token]);

  const sendImage = useCallback(async (image, localUri, retry = null) => {
    const uploadData = retry?.uploadData || image;
    const previewUri = retry?.previewUri || localUri;
    if (!uploadData || !previewUri) return null;
    const clientId = retry?.clientId || createIdempotencyKey('message-image');
    const optimistic = { id:retry?.id || clientId, clientId, type:'image', mediaUrl:previewUri, previewUri, uploadData, mine:true, status:'pending', createdAt:new Date().toISOString() };
    setMessages((current) => retry ? current.map((item) => item.clientId === clientId ? optimistic : item) : [...current, optimistic]);
    try {
      const sent = await conversationsApi.sendImage(conversationId, uploadData, { idempotencyKey:clientId });
      setMessages((current) => current.map((item) => item.clientId === clientId ? { ...sent, clientId, status:'sent' } : item));
      return sent;
    } catch (sendError) {
      setMessages((current) => current.map((item) => item.clientId === clientId ? { ...item, status:'failed', error:sendError.message } : item));
      return null;
    }
  }, [conversationId]);

  return { conversation, messages, loading, error, nextCursor, reload: load, loadOlder: () => load({ older: true }), send, sendImage };
}

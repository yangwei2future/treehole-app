import { io } from 'socket.io-client';

const API_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3001/api';
const SOCKET_URL = API_URL.replace(/\/api\/?$/, '');
const realtimeState = globalThis.__TREEHOLE_REALTIME_STATE__ || { socket: null, token: null };
globalThis.__TREEHOLE_REALTIME_STATE__ = realtimeState;

export function getRealtimeSocket(token) {
  if (!token) return null;
  if (realtimeState.socket && realtimeState.token === token) return realtimeState.socket;
  realtimeState.socket?.disconnect();
  realtimeState.token = token;
  realtimeState.socket = io(SOCKET_URL, {
    auth: { token },
    autoConnect: true,
    reconnection: true,
    reconnectionDelay: 500,
    reconnectionDelayMax: 3000,
    // Start with the most emulator-friendly handshake, then upgrade to WebSocket.
    transports: ['polling', 'websocket'],
    tryAllTransports: true,
  });
  realtimeState.socket.on('connect_error', (error) => {
    console.warn('Realtime connection failed', error?.message || 'unknown');
  });
  return realtimeState.socket;
}

export function disconnectRealtime() {
  realtimeState.socket?.disconnect();
  realtimeState.socket = null;
  realtimeState.token = null;
}

export function sendRealtimeMessage(activeSocket, payload, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    if (!activeSocket?.connected) {
      reject(new Error('SOCKET_NOT_CONNECTED'));
      return;
    }
    activeSocket.timeout(timeoutMs).emit('message:send', payload, (error, response) => {
      if (error) reject(error);
      else if (!response?.ok) reject(Object.assign(new Error(response?.error?.message || '消息没有送达。'), response?.error));
      else resolve(response.message);
    });
  });
}

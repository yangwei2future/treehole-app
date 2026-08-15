import { io } from 'socket.io-client';

const API_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3001/api';
const SOCKET_URL = API_URL.replace(/\/api\/?$/, '');
const realtimeState = globalThis.__TREEHOLE_REALTIME_STATE__ || {
  socket: null,
  token: null,
  refreshFlight: null,
  handlers: { getAccessToken: () => null, refreshAccessToken: null, onSessionRevoked: () => {} },
};
globalThis.__TREEHOLE_REALTIME_STATE__ = realtimeState;

function refreshAndReconnect(socket) {
  if (!realtimeState.handlers.refreshAccessToken) return Promise.reject(new Error('SESSION_REFRESH_UNAVAILABLE'));
  if (!realtimeState.refreshFlight) {
    realtimeState.refreshFlight = Promise.resolve(realtimeState.handlers.refreshAccessToken())
      .then((nextToken) => {
        if (realtimeState.socket !== socket || !nextToken) throw new Error('SESSION_REVOKED');
        realtimeState.token = nextToken;
        socket.auth = { token: nextToken };
        socket.connect();
        if (socket.connected) return nextToken;
        if (typeof socket.once !== 'function') return nextToken;
        return new Promise((resolve, reject) => {
          const timer=setTimeout(()=>{socket.off?.('connect',onConnect);reject(new Error('SOCKET_RECONNECT_TIMEOUT'));},4000);
          const onConnect=()=>{clearTimeout(timer);resolve(nextToken);};
          socket.once('connect',onConnect);
        });
      })
      .finally(() => { realtimeState.refreshFlight = null; });
  }
  return realtimeState.refreshFlight;
}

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
  const socket = realtimeState.socket;
  realtimeState.socket.on('connect_error', (error) => {
    const code = error?.data?.code;
    if (['UNAUTHENTICATED', 'TOKEN_EXPIRED'].includes(code) && realtimeState.handlers.refreshAccessToken) {
      if (!realtimeState.refreshFlight) {
        refreshAndReconnect(socket)
          .catch(() => realtimeState.handlers.onSessionRevoked?.())
      }
      return;
    }
    console.warn('Realtime connection failed', error?.message || 'unknown');
  });
  realtimeState.socket.on('session:revoked', () => realtimeState.handlers.onSessionRevoked?.());
  realtimeState.socket.on('session.revoked', () => realtimeState.handlers.onSessionRevoked?.());
  return realtimeState.socket;
}

export function setRealtimeSessionHandlers(next = {}) {
  realtimeState.handlers = {
    getAccessToken: next.getAccessToken || (() => null),
    refreshAccessToken: next.refreshAccessToken || null,
    onSessionRevoked: next.onSessionRevoked || (() => {}),
  };
}

export function disconnectRealtime() {
  realtimeState.socket?.disconnect();
  realtimeState.socket = null;
  realtimeState.token = null;
}

export function sendRealtimeMessage(activeSocket, payload, timeoutMs = 4000, attempt = 0) {
  return new Promise((resolve, reject) => {
    if (!activeSocket?.connected) {
      reject(new Error('SOCKET_NOT_CONNECTED'));
      return;
    }
    activeSocket.timeout(timeoutMs).emit('message:send', payload, (error, response) => {
      if (error) reject(error);
      else if (!response?.ok) {
        const failure=Object.assign(new Error(response?.error?.message || '消息没有送达。'),response?.error);
        if(response?.error?.code==='TOKEN_EXPIRED'&&attempt===0) {
          refreshAndReconnect(activeSocket)
            .then(()=>sendRealtimeMessage(activeSocket,payload,timeoutMs,1))
            .then(resolve,reject);
        } else reject(failure);
      }
      else resolve(response.message);
    });
  });
}

const mockIo = jest.fn();

jest.mock('socket.io-client', () => ({ io: (...args) => mockIo(...args) }));

function createSocket() {
  const listeners = {};
  return {
    auth: null,
    connected: false,
    on: jest.fn((event, handler) => { listeners[event] = handler; }),
    disconnect: jest.fn(),
    connect: jest.fn(),
    emit: jest.fn(),
    listeners,
  };
}

describe('realtime authentication recovery', () => {
  beforeEach(() => {
    jest.resetModules();
    mockIo.mockReset();
    delete globalThis.__TREEHOLE_REALTIME_STATE__;
  });

  it('reads connect_error data.code, single-flights refresh and reconnects with the new token once', async () => {
    const socket = createSocket();
    mockIo.mockReturnValue(socket);
    let resolveRefresh;
    const refreshAccessToken = jest.fn(() => new Promise((resolve) => { resolveRefresh = resolve; }));
    const { getRealtimeSocket, setRealtimeSessionHandlers } = require('../realtime');
    setRealtimeSessionHandlers({ refreshAccessToken, onSessionRevoked: jest.fn() });
    getRealtimeSocket('expired-token');

    socket.listeners.connect_error({ message: 'unauthorized', data: { code: 'TOKEN_EXPIRED' } });
    socket.listeners.connect_error({ message: 'unauthorized', data: { code: 'TOKEN_EXPIRED' } });
    expect(refreshAccessToken).toHaveBeenCalledTimes(1);

    resolveRefresh('fresh-token');
    await Promise.resolve();
    await Promise.resolve();
    expect(socket.auth).toEqual({ token: 'fresh-token' });
    expect(socket.connect).toHaveBeenCalledTimes(1);
  });

  it('does not replay an outbound message while recovering the connection', async () => {
    const socket = createSocket();
    mockIo.mockReturnValue(socket);
    const { getRealtimeSocket, setRealtimeSessionHandlers } = require('../realtime');
    setRealtimeSessionHandlers({ refreshAccessToken: jest.fn().mockResolvedValue('fresh-token') });
    getRealtimeSocket('expired-token');

    socket.listeners.connect_error({ data: { code: 'TOKEN_EXPIRED' } });
    await Promise.resolve();
    await Promise.resolve();
    expect(socket.emit).not.toHaveBeenCalled();
    expect(socket.connect).toHaveBeenCalledTimes(1);
  });

  it('refreshes an event-level expired token and retries once with the same client id', async () => {
    const socket=createSocket();
    socket.connected=true;
    let emissions=0;
    socket.timeout=jest.fn(()=>socket);
    socket.emit=jest.fn((_event,payload,callback)=>{
      emissions+=1;
      expect(payload.clientId).toBe('message-client-1');
      callback(null,emissions===1?{ok:false,error:{code:'TOKEN_EXPIRED',message:'expired'}}:{ok:true,message:{id:'42'}});
    });
    mockIo.mockReturnValue(socket);
    const {getRealtimeSocket,setRealtimeSessionHandlers,sendRealtimeMessage}=require('../realtime');
    setRealtimeSessionHandlers({refreshAccessToken:jest.fn().mockResolvedValue('fresh-token')});
    const active=getRealtimeSocket('expired-token');
    await expect(sendRealtimeMessage(active,{conversationId:'1',text:'hello',clientId:'message-client-1'})).resolves.toEqual({id:'42'});
    expect(socket.emit).toHaveBeenCalledTimes(2);
    expect(socket.auth).toEqual({token:'fresh-token'});
  });
});

const jwt = require('jsonwebtoken');
const { Server } = require('socket.io');

function publicSocketError(error) {
  const status = Number(error?.status || 500);
  return {
    code: error?.code || (status >= 500 ? 'INTERNAL_ERROR' : 'MESSAGE_SEND_FAILED'),
    message: status >= 500 ? '消息暂时没有送达，请重试。' : (error?.message || '消息没有送达。'),
  };
}

function authError(code) {
  const error=new Error(code);
  error.code=code;
  error.data={code};
  return error;
}

async function authenticateSocket(socket, { pool, config }) {
  const tokenValue = socket.handshake.auth?.token;
  if (typeof tokenValue !== 'string' || !tokenValue) throw authError('UNAUTHENTICATED');
  let token;
  try { token=config.tokenService?config.tokenService.verifyAccess(tokenValue):jwt.verify(tokenValue,config.jwtSecret); }
  catch (error) {
    if(error?.name==='TokenExpiredError') throw authError('TOKEN_EXPIRED');
    if(!config.allowLegacyJwt||!config.jwtSecret) throw authError('UNAUTHENTICATED');
    try { token=jwt.verify(tokenValue,config.jwtSecret); } catch(inner){ if(inner?.name==='TokenExpiredError')throw authError('TOKEN_EXPIRED'); throw authError('UNAUTHENTICATED'); }
  }
  if(token.typ==='access') {
    const result=await pool.query(`SELECT u.session_version,u.status,u.account_status,rs.required_agreement_version,
      EXISTS(SELECT 1 FROM agreements a WHERE a.user_id=u.id AND a.agreement_version=rs.required_agreement_version) accepted
      FROM app_users u CROSS JOIN runtime_state rs WHERE u.id=$1 AND rs.singleton=true`,[String(token.sub)]);
    const state=result.rows[0];
    if(!state||state.status!=='active'||state.account_status!=='active'||Number(state.session_version)!==Number(token.session_version)) throw authError('SESSION_REVOKED');
    if(!state.accepted) throw authError('AGREEMENT_REQUIRED');
    return String(token.sub);
  }
  if(!config.allowLegacyJwt) throw authError('UNAUTHENTICATED');
  const result = await pool.query(
    `SELECT rs.epoch, rs.required_agreement_version,u.account_status,
            EXISTS (
              SELECT 1 FROM agreements a
              WHERE a.user_id=$1 AND a.agreement_version=rs.required_agreement_version
            ) accepted
       FROM runtime_state rs
       LEFT JOIN app_users u ON u.id=$1
      WHERE rs.singleton=true`,
    [String(token.sub)],
  );
  const state = result.rows[0];
  if (!state?.account_status || state.account_status === 'suspended' || Number(token.epoch) !== Number(state.epoch) || !state.accepted) throw authError('UNAUTHENTICATED');
  return String(token.sub);
}

function attachRealtime({ server, pool, config, services, pushNotifications }) {
  const io = new Server(server, {
    path: '/socket.io',
    cors: { origin: config.allowedOrigins, credentials: false },
    transports: ['polling', 'websocket'],
  });

  io.use(async (socket, next) => {
    try {
      socket.data.userId = await authenticateSocket(socket, { pool, config:{...config,tokenService:config.tokenService} });
      socket.data.sentAt = [];
      next();
    } catch (error) {
      next(authError(error?.code||error?.data?.code||'UNAUTHENTICATED'));
    }
  });

  io.on('connection', (socket) => {
    socket.join(`user:${socket.data.userId}`);
    socket.join(`account:${socket.data.userId}`);
    console.log(JSON.stringify({ code: 'SOCKET_CONNECTED', socket_id: socket.id, user_id: socket.data.userId }));
    socket.on('disconnect', (reason) => {
      console.log(JSON.stringify({ code: 'SOCKET_DISCONNECTED', socket_id: socket.id, user_id: socket.data.userId, reason }));
    });
    socket.on('conversation:join', async ({ conversationId } = {}, acknowledge = () => {}) => {
      try {
        await authenticateSocket(socket,{pool,config:{...config,tokenService:config.tokenService}});
        const id = String(conversationId || '');
        await services.listMessages(socket.data.userId, id, { limit: 1 });
        await socket.join(`conversation:${id}`);
        console.log(JSON.stringify({ code: 'SOCKET_JOINED', socket_id: socket.id, user_id: socket.data.userId, conversation_id: id, room_size: io.sockets.adapter.rooms.get(`conversation:${id}`)?.size || 0 }));
        acknowledge({ ok: true });
      } catch (error) {
        acknowledge({ ok: false, error: publicSocketError(error) });
      }
    });

    socket.on('conversation:leave', ({ conversationId } = {}) => {
      const id = String(conversationId || '');
      if (id) socket.leave(`conversation:${id}`);
    });

    socket.on('message:send', async ({ conversationId, text, clientId } = {}, acknowledge = () => {}) => {
      const now = Date.now();
      socket.data.sentAt = socket.data.sentAt.filter((time) => now - time < 60_000);
      if (socket.data.sentAt.length >= 30) {
        acknowledge({ ok: false, error: { code: 'RATE_LIMITED', message: '操作有些频繁，请稍后再试。' } });
        return;
      }
      socket.data.sentAt.push(now);
      try {
        await authenticateSocket(socket,{pool,config:{...config,tokenService:config.tokenService}});
        const id = String(conversationId || '');
        const message = await services.sendMessage(socket.data.userId, id, { text }, String(clientId || ''));
        const payload = {
          ...message,
          senderId: message.sender_id,
          createdAt: message.created_at,
          conversationId: id,
          clientId: String(clientId || ''),
        };
        delete payload.sender_id;
        delete payload.created_at;
        acknowledge({ ok: true, message: payload });
        const roomSize = io.sockets.adapter.rooms.get(`conversation:${id}`)?.size || 0;
        socket.to(`conversation:${id}`).emit('message:new', payload);
        const recipients = await services.unreadRecipients(id, socket.data.userId);
        for (const recipient of recipients) {
          io.to(`user:${recipient.user_id}`).emit('unread:changed', {
            conversationId:id,
            conversationUnread:Number(recipient.conversation_unread),
            totalUnread:Number(recipient.total_unread),
          });
        }
        Promise.resolve(pushNotifications?.notifyConversationMessage(id, socket.data.userId, message))
          .catch((error) => console.error(JSON.stringify({ code:'PUSH_SEND_FAILED', conversation_id:id, message:error.message })));
        console.log(JSON.stringify({ code: 'SOCKET_MESSAGE_SENT', socket_id: socket.id, user_id: socket.data.userId, conversation_id: id, message_id: payload.id, room_size: roomSize, duration_ms: Date.now() - now }));
      } catch (error) {
        acknowledge({ ok: false, error: publicSocketError(error) });
      }
    });
  });

  return io;
}

module.exports = { attachRealtime, authenticateSocket, publicSocketError };

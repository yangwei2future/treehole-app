const express = require('express');
const path = require('path');
const fs = require('fs');
const { requestContext, cors, authenticate, requireCurrentAgreement, createRateLimiter, errorHandler } = require('./middleware');
const { requireIdempotencyKey } = require('./utils/contracts');
const { resolveCityFromRequest } = require('./utils/geoIp');
const { Repositories } = require('./repositories');
const { UnitOfWork } = require('./db/unitOfWork');
const { createServices } = require('./services');
const { createAdminRouter } = require('./admin');
const { LocalAvatarStore } = require('./storage/avatarStore');
const { LocalMessageImageStore } = require('./storage/messageImageStore');
const { createPushNotifications } = require('./pushNotifications');
const { createDevelopmentOtp } = require('./auth/developmentOtp');

const route = (handler) => (req, res, next) => Promise.resolve(handler(req, res)).catch(next);
const ok = (res, data, status = 200) => res.status(status).json({ code: 0, data });
const REQUIRED_SCHEMA_VERSION = '018_push_notification_tokens.sql';

function createApp(deps) {
  const { pool, config } = deps;
  const repos = deps.repos || new Repositories();
  const unitOfWork = deps.unitOfWork || new UnitOfWork(pool);
  const avatarRoot = config.avatarStorageDir || path.join(__dirname,'..','storage','avatars');
  const avatarStore = deps.avatarStore || new LocalAvatarStore({ root:avatarRoot });
  const messageImageRoot = config.messageImageStorageDir || path.join(__dirname,'..','storage','messages');
  const messageImageStore = deps.messageImageStore || new LocalMessageImageStore({ root:messageImageRoot });
  const developmentOtp = deps.developmentOtp || (config.demoMode ? createDevelopmentOtp({ clock:deps.clock }) : null);
  const services = deps.services || createServices({ pool, unitOfWork, repos, config, clock: deps.clock, avatarStore, messageImageStore, developmentOtp });
  const pushNotifications = deps.pushNotifications || createPushNotifications({ pool, accessToken:config.expoAccessToken });
  const auth = authenticate({ jwtSecret: config.jwtSecret, pool });
  const productAccess = [auth, requireCurrentAgreement({ pool })];
  const operationLimit = (operation, limit = 30) => createRateLimiter({ limit, key: (req) => `${req.userId}:${operation}` });
  const loginLimit = createRateLimiter({ limit: 8, key: (req) => req.ip });
  const agreementLimit = operationLimit('agreement.accept', 8);
  const postLimit = operationLimit('post.write', 12);
  const invitationLimit = operationLimit('invitation.write', 20);
  const messageLimit = operationLimit('message.send', 30);
  const blockLimit = operationLimit('block.write', 12);
  const profileLimit = operationLimit('profile.write', 8);
  const coinLimit = operationLimit('coin.refresh', 8);
  const reportLimit = operationLimit('report.create', 12);
  const cityRefreshLimit = operationLimit('session.city-refresh', 12);
  const app = express();
  app.locals.services = services;
  app.locals.pushNotifications = pushNotifications;
  app.set('trust proxy', config.trustProxy ? 1 : false);
  app.disable('x-powered-by');
  app.use(requestContext, cors(config.allowedOrigins));
  const notifyUnread = async (conversationId, senderId) => {
    const io = app.locals.io;
    if (!io) return;
    const recipients = await services.unreadRecipients(conversationId, senderId);
    for (const recipient of recipients) {
      io.to(`user:${recipient.user_id}`).emit('unread:changed', {
        conversationId:String(conversationId),
        conversationUnread:Number(recipient.conversation_unread),
        totalUnread:Number(recipient.total_unread),
      });
    }
  };
  const sendPush = (conversationId, senderId, message) => {
    Promise.resolve(pushNotifications.notifyConversationMessage(conversationId, senderId, message))
      .catch((error) => console.error(JSON.stringify({ code:'PUSH_SEND_FAILED', conversation_id:String(conversationId), message:error.message })));
  };
  app.put('/api/push-token', express.json({ limit:'4kb' }), ...productAccess, route(async(req,res)=>ok(res,await pushNotifications.register(req.userId,req.body))));
  app.delete('/api/push-token', express.json({ limit:'4kb' }), ...productAccess, route(async(req,res)=>ok(res,await pushNotifications.unregister(req.userId,req.body.token))));
  app.put('/api/profile/avatar', express.json({ limit:'768kb' }), ...productAccess, profileLimit, route(async(req,res)=>ok(res,await services.updateAvatar(req.userId,req.body.avatar))));
  app.post('/api/conversations/:id/images', express.json({ limit:'5mb' }), ...productAccess, messageLimit, route(async(req,res)=> {
    const message = await services.sendImage(req.userId, req.params.id, req.body, requireIdempotencyKey(req));
    const payload = { ...message, senderId:message.sender_id, createdAt:message.created_at, mediaUrl:message.media_url, conversationId:String(req.params.id) };
    delete payload.sender_id; delete payload.created_at; delete payload.media_url;
    req.app.locals.io?.to(`conversation:${req.params.id}`).except(`user:${req.userId}`).emit('message:new', payload);
    await notifyUnread(req.params.id, req.userId);
    sendPush(req.params.id, req.userId, message);
    return ok(res, message, 201);
  }));
  app.use(express.json({ limit: '32kb' }));
  app.use('/api/admin', createAdminRouter({
    pool,
    config,
    getSocketCount: () => app.locals.io?.engine?.clientsCount || 0,
  }));

  app.get('/health', (_req, res) => ok(res, { status: 'ok' }));
  app.get('/ready', route(async (_req, res) => {
    const applied = await pool.query('SELECT version FROM schema_migrations WHERE version=$1', [REQUIRED_SCHEMA_VERSION]);
    if (!applied.rows[0]) return res.status(503).json({ code: 'NOT_READY', message: '数据库尚未迁移到所需版本' });
    return ok(res, { status: 'ready', schema_version: applied.rows[0].version });
  }));

  app.post('/api/auth/code', loginLimit, route(async (req, res) => ok(res, await services.requestLoginCode(req.body))));
  app.post('/api/auth/login', loginLimit, route(async (req, res) => ok(res, await services.login({ ...req.body, city:await resolveCityFromRequest(req, config), key: requireIdempotencyKey(req) }))));
  app.get('/api/session', auth, route(async (req, res) => ok(res, await services.session(req.userId))));
  app.post('/api/session/city', auth, cityRefreshLimit, route(async (req, res) => {
    const due = await services.claimCityRefresh(req.userId);
    if (due) await services.syncProfileCity(req.userId, await resolveCityFromRequest(req, config));
    const session = await services.session(req.userId);
    return ok(res, { refreshed:due, user:session.user });
  }));
  app.post('/api/agreements', auth, agreementLimit, route(async (req, res) => ok(res, await services.acceptAgreement(req.userId, req.body.version, requireIdempotencyKey(req)))));

  // All product data routes require the server-authoritative current agreement.
  // Login, session bootstrap and agreement acceptance remain reachable without it.
  app.get('/api/posts', ...productAccess, route(async (req, res) => ok(res, await services.listPosts(req.userId, req.query))));
  app.post('/api/posts', ...productAccess, postLimit, route(async (req, res) => ok(res, await services.publishPost(req.userId, req.body, requireIdempotencyKey(req)), 201)));
  app.get('/api/posts/:id', ...productAccess, route(async (req, res) => ok(res, await services.getPost(req.userId, req.params.id))));
  app.post('/api/posts/:id/open', ...productAccess, postLimit, route(async (req, res) => ok(res, await services.openPost(req.userId, req.params.id, requireIdempotencyKey(req)))));
  app.post('/api/posts/:id/conversation', ...productAccess, messageLimit, route(async (req, res) => {
    const result = await services.startConversation(req.userId, req.params.id, req.body, requireIdempotencyKey(req));
    await notifyUnread(result.conversation_id, req.userId);
    sendPush(result.conversation_id, req.userId, result.message);
    return ok(res, result, 201);
  }));
  app.post('/api/posts/:id/invitations', ...productAccess, invitationLimit, route(async (req, res) => ok(res, await services.createInvitation(req.userId, req.params.id, req.body, requireIdempotencyKey(req)), 201)));

  app.get('/api/invitations', ...productAccess, route(async (req, res) => ok(res, await services.listInvitations(req.userId))));
  for (const action of ['accept','reject','cancel']) app.post(`/api/invitations/:id/${action}`, ...productAccess, invitationLimit, route(async (req, res) => ok(res, await services.transitionInvitation(req.userId, req.params.id, action, requireIdempotencyKey(req)))));

  app.get('/api/conversations', ...productAccess, route(async (req, res) => ok(res, await services.listConversations(req.userId))));
  app.get('/api/conversations/unread', ...productAccess, route(async (req, res) => ok(res, await services.unreadSummary(req.userId))));
  app.get('/api/conversations/:id/messages', ...productAccess, route(async (req, res) => ok(res, await services.listMessages(req.userId, req.params.id, req.query))));
  app.put('/api/conversations/:id/read', ...productAccess, route(async (req, res) => {
    const result = await services.markConversationRead(req.userId, req.params.id);
    req.app.locals.io?.to(`user:${req.userId}`).emit('unread:changed', { conversationId:String(req.params.id), conversationUnread:0, totalUnread:Number(result.total_unread) });
    return ok(res, result);
  }));
  app.post('/api/conversations/:id/messages', ...productAccess, messageLimit, route(async (req, res) => {
    const message = await services.sendMessage(req.userId, req.params.id, req.body, requireIdempotencyKey(req));
    const payload = { ...message, senderId:message.sender_id, createdAt:message.created_at, conversationId:String(req.params.id) };
    delete payload.sender_id; delete payload.created_at;
    req.app.locals.io?.to(`conversation:${req.params.id}`).except(`user:${req.userId}`).emit('message:new', payload);
    await notifyUnread(req.params.id, req.userId);
    sendPush(req.params.id, req.userId, message);
    return ok(res, message, 201);
  }));

  app.get('/api/blocks', ...productAccess, route(async (req, res) => ok(res, await services.listBlocks(req.userId))));
  app.post('/api/blocks', ...productAccess, blockLimit, route(async (req, res) => ok(res, req.body.target_type
    ? await services.setBlockTarget(req.userId, req.body.target_type, req.body.target_id, requireIdempotencyKey(req))
    : await services.setBlock(req.userId, req.body.blocked_user_id, true, requireIdempotencyKey(req)))));
  app.delete('/api/blocks/:userId', ...productAccess, blockLimit, route(async (req, res) => ok(res, await services.setBlock(req.userId, req.params.userId, false, requireIdempotencyKey(req)))));

  app.get('/api/profile', ...productAccess, route(async (req, res) => ok(res, await services.profile(req.userId))));
  app.put('/api/profile', ...productAccess, profileLimit, route(async (req, res) => ok(res, await services.updateProfile(req.userId, req.body, req.get('If-Match')))));
  app.get('/api/coins/summary', ...productAccess, route(async (req, res) => ok(res, await services.coinSummary(req.userId))));
  app.post('/api/coins/refresh', ...productAccess, coinLimit, route(async (req, res) => ok(res, await services.refreshCoins(req.userId, requireIdempotencyKey(req)))));
  app.get('/api/coins/ledger', ...productAccess, route(async (req, res) => ok(res, await services.ledger(req.userId, req.query))));
  app.post('/api/reports', ...productAccess, reportLimit, route(async (req, res) => ok(res, await services.report(req.userId, req.body, requireIdempotencyKey(req)), 201)));

  // Compatibility aliases for the brownfield client while it migrates to v2 paths.
  app.get('/api/user/profile', ...productAccess, route(async (req, res) => ok(res, await services.profile(req.userId))));
  app.put('/api/user/profile', ...productAccess, profileLimit, route(async (req, res) => ok(res, await services.updateProfile(req.userId, req.body, req.get('If-Match')))));

  // API misses must never fall through to the Web SPA, even when dist exists.
  app.use('/api', (_req, res) => res.status(404).json({ code: 'NOT_FOUND', message: '接口不存在' }));

  const dist = path.join(__dirname, '..', '..', 'dist');
  app.use('/admin', express.static(path.join(__dirname, '..', 'admin'), { index:'index.html' }));
  app.use('/uploads/avatars', express.static(avatarRoot, { immutable:true, maxAge:'30d' }));
  app.use('/uploads/messages', express.static(messageImageRoot, { immutable:true, maxAge:'30d' }));
  if (fs.existsSync(dist)) {
    app.use(express.static(dist));
    app.get('*splat', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }
  app.use((_req, res) => res.status(404).json({ code: 'NOT_FOUND', message: '接口不存在' }));
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };

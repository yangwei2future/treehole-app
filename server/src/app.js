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
const { createPhoneCrypto } = require('./account/phoneCrypto');
const { createTokenService } = require('./account/tokenService');
const { RedisOtpStore, MemoryOtpStore } = require('./account/otpStore');
const { DevelopmentSmsGateway } = require('./account/smsGateway');
const { createAccountService } = require('./account/accountService');
const { createAccountLifecycleService } = require('./account/accountLifecycleService');
const { createDeletionLedger } = require('./deletion/deletionLedger');
const { createDeletionWorker } = require('./deletion/deletionWorker');
const { createAdminDeletionRouter } = require('./deletion/adminDeletionRouter');
const { AppError } = require('./errors');

const route = (handler) => (req, res, next) => Promise.resolve(handler(req, res)).catch(next);
const ok = (res, data, status = 200) => res.status(status).json({ code: 0, data });
const REQUIRED_SCHEMA_VERSION = '021_account_lifecycle.sql';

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
  const phoneCrypto=deps.phoneCrypto||createPhoneCrypto({ hmacKey:config.phoneHmacKey||`${config.jwtSecret}:phone-hmac`,hmacKeys:config.phoneHmacReadKeys||{},encryptionKey:config.phoneEncryptionKey||`${config.jwtSecret}:phone-encryption`,hmacKeyVersion:config.phoneHmacKeyVersion||'1',cipherKeyVersion:config.phoneCipherKeyVersion||'1' });
  const tokenService=deps.tokenService||createTokenService(config,deps.clock);
  const otpStore=deps.otpStore||(deps.redisClient?new RedisOtpStore({client:deps.redisClient,secret:config.otpHmacKey,clock:deps.clock}):new MemoryOtpStore({secret:config.otpHmacKey,clock:deps.clock}));
  const useDevelopmentSms=config.developmentSmsGateway!==false;
  if(!useDevelopmentSms&&!deps.smsGateway) throw new Error('Aliyun SmsGateway is not implemented; refusing to start without a real adapter');
  const smsGateway=deps.smsGateway||(useDevelopmentSms?new DevelopmentSmsGateway():null);
  const accountService=deps.accountService||createAccountService({pool,unitOfWork,config,phoneCrypto,tokenService,otpStore,smsGateway,clock:deps.clock,onSessionRevoked:(accountId)=>{
    const io=app?.locals?.io;
    if(!io)return;
    const room=`account:${accountId}`;
    io.to(room).emit('session:revoked',{code:'SESSION_REVOKED'});
    io.in(room).disconnectSockets(true);
  }});
  const auth = authenticate({ jwtSecret: config.jwtSecret, pool, tokenService, allowLegacyJwt:config.allowLegacyJwt });
  const revokeSession=(accountId)=>{
    const io=app?.locals?.io;if(!io)return;const room='account:'+accountId;
    io.to(room).emit('session:revoked',{code:'SESSION_REVOKED'});io.in(room).disconnectSockets(true);
  };
  const deletionLedger=deps.deletionLedger||createDeletionLedger({...config,nodeEnv:config.nodeEnv||'test',deletionLedgerMode:config.deletionLedgerMode||'local',deletionLedgerFile:config.deletionLedgerFile||path.join(__dirname,'..','storage','deletion-ledger.jsonl'),deletionLedgerSigningKey:config.deletionLedgerSigningKey||(String(config.jwtSecret||'test')+':deletion-ledger')},{fetchImpl:deps.fetchImpl});
  const deletionWorker=deps.deletionWorker||createDeletionWorker({pool,unitOfWork,ledger:deletionLedger,avatarStore,onSessionRevoked:revokeSession});
  const accountLifecycleService=deps.accountLifecycleService||createAccountLifecycleService({pool,unitOfWork,phoneCrypto,otpStore,smsGateway,accountService,responseEncryptionKey:config.refreshResponseKey||config.phoneEncryptionKey||config.jwtSecret,clock:deps.clock,onSessionRevoked:revokeSession});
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
  app.locals.accountService=accountService;
  app.locals.tokenService=tokenService;
  app.locals.deletionWorker=deletionWorker;
  app.locals.accountLifecycleService=accountLifecycleService;
  app.set('trust proxy', config.trustProxy ? 1 : false);
  app.disable('x-powered-by');
  app.disable('etag');
  app.use(requestContext, cors(config.allowedOrigins));
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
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
  app.use('/api/admin/account-deletions', createAdminDeletionRouter({pool,config,deletionWorker}));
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

  app.post('/api/auth/code', route(async()=>{throw new AppError(410,'AUTH_API_UPGRADED','请更新客户端后重新登录');}));
  app.post('/api/auth/login', route(async()=>{throw new AppError(410,'AUTH_API_UPGRADED','请更新客户端后重新登录');}));
  app.post('/api/auth/otp/request', loginLimit, route(async(req,res)=>ok(res,await accountService.requestOtp(req.body,{ip:req.ip}))));
  app.post('/api/auth/otp/verify', loginLimit, route(async(req,res)=>ok(res,await accountService.verifyOtp(req.body,await resolveCityFromRequest(req,config)))));
  app.post('/api/auth/register/complete', loginLimit, route(async(req,res)=>ok(res,await accountService.completeRegistration(req.body,requireIdempotencyKey(req),await resolveCityFromRequest(req,config)),201)));
  app.post('/api/auth/refresh', loginLimit, route(async(req,res)=>ok(res,await accountService.refresh(req.body))));
  app.post('/api/auth/logout', auth, route(async(req,res)=>ok(res,await accountService.logout(req.userId))));
  const lifecycleAuth=(req,_res,next)=>{try{const value=req.get('Authorization')||'';if(!value.startsWith('Bearer '))throw new Error('missing');const token=tokenService.verifyAccess(value.slice(7));req.userId=String(token.sub);req.sessionVersion=Number(token.session_version);return next();}catch(_error){return next(new AppError(401,'UNAUTHENTICATED','登录状态已失效，请重新登录'));}};
  app.post('/api/account/phone-change/current/request',auth,route(async(req,res)=>ok(res,await accountLifecycleService.requestCurrentPhoneOtp(req.userId,req.body,{ip:req.ip}))));
  app.post('/api/account/phone-change/current/verify',auth,route(async(req,res)=>ok(res,await accountLifecycleService.verifyCurrentPhoneOtp(req.userId,req.body))));
  app.post('/api/account/phone-change/new/request',auth,route(async(req,res)=>ok(res,await accountLifecycleService.requestNewPhoneOtp(req.body,{ip:req.ip},req.userId))));
  app.post('/api/account/phone-change/complete',lifecycleAuth,route(async(req,res)=>ok(res,await accountLifecycleService.completePhoneChange(req.body,requireIdempotencyKey(req),req.userId,req.sessionVersion))));
  app.post('/api/account/deletion/otp/request',auth,route(async(req,res)=>ok(res,await accountLifecycleService.requestDeletionOtp(req.userId,req.body,{ip:req.ip}))));
  app.post('/api/account/deletion/request',lifecycleAuth,route(async(req,res)=>ok(res,await accountLifecycleService.requestDeletion(req.userId,req.body,requireIdempotencyKey(req),req.sessionVersion))));
  app.get('/api/account/status',route(async(req,res)=>{const value=req.get('Authorization')||'';if(!value.startsWith('Bearer '))throw new AppError(401,'RECOVERY_TICKET_INVALID','恢复凭证无效或已过期');return ok(res,await accountLifecycleService.status(value.slice(7),req.query.installation_id));}));
  app.post('/api/account/deletion/recovery/otp/request',route(async(req,res)=>ok(res,await accountLifecycleService.requestRecoveryOtp(req.body,{ip:req.ip}))));
  app.post('/api/account/deletion/cancel',route(async(req,res)=>ok(res,await accountLifecycleService.cancelDeletion(req.body,requireIdempotencyKey(req)))));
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
  app.delete('/api/conversations/:id', ...productAccess, route(async (req, res) => {
    const result = await services.deleteConversation(req.userId, req.params.id);
    const unread = await services.unreadSummary(req.userId);
    req.app.locals.io?.to(`user:${req.userId}`).emit('unread:changed', { conversationId:String(req.params.id), conversationUnread:0, totalUnread:Number(unread.total_unread) });
    return ok(res, result);
  }));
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

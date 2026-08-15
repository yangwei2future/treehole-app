const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { AppError } = require('../errors');

function requestContext(req, res, next) {
  req.requestId = req.get('X-Request-Id') || crypto.randomUUID();
  res.set('X-Request-Id', req.requestId);
  req.startedAt = Date.now();
  res.on('finish', () => console.log(JSON.stringify({ request_id: req.requestId, route: req.route?.path || req.path, code: res.locals.errorCode || 'OK', status: res.statusCode, duration_ms: Date.now() - req.startedAt })));
  next();
}

function cors(origins) {
  return (req, res, next) => {
    const origin = req.get('Origin');
    if (origin && origins.includes(origin)) res.set('Access-Control-Allow-Origin', origin).set('Vary', 'Origin');
    res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type, Idempotency-Key, If-Match, X-Request-Id, X-Admin-Token');
    res.set('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    return next();
  };
}

function authenticate({ jwtSecret, pool, tokenService = null, allowLegacyJwt = false }) {
  return async (req, _res, next) => {
    try {
      const header = req.get('Authorization') || '';
      if (!header.startsWith('Bearer ')) throw new Error('missing');
      let token;
      try { token = tokenService ? tokenService.verifyAccess(header.slice(7)) : jwt.verify(header.slice(7),jwtSecret); }
      catch (error) {
        if(!allowLegacyJwt||!jwtSecret) throw error;
        token=jwt.verify(header.slice(7),jwtSecret);
      }
      if (token.typ === 'access') {
        const account=await pool.query(`SELECT session_version,status,account_status FROM app_users WHERE id=$1`,[String(token.sub)]);
        if(!account.rows[0]||account.rows[0].status!=='active'||account.rows[0].account_status!=='active'||Number(account.rows[0].session_version)!==Number(token.session_version)) throw new AppError(401,'SESSION_REVOKED','账号已在其他设备登录，请重新登录');
        req.userId=String(token.sub);
        req.sessionVersion=Number(token.session_version);
        return next();
      }
      if(!allowLegacyJwt) throw new Error('legacy_disabled');
      const epoch = await pool.query(
        `SELECT rs.epoch,u.account_status
           FROM runtime_state rs
           LEFT JOIN app_users u ON u.id=$1
          WHERE rs.singleton=true`,
        [String(token.sub)],
      );
      if (!epoch.rows[0]?.account_status || Number(token.epoch) !== Number(epoch.rows[0].epoch)) throw new Error('epoch');
      if (epoch.rows[0].account_status === 'suspended') return next(new AppError(403, 'ACCOUNT_SUSPENDED', '账号已被社区封禁'));
      req.userId = String(token.sub);
      next();
    } catch (error) {
      next(error instanceof AppError ? error : new AppError(401, 'UNAUTHENTICATED', '登录状态已失效，请重新登录'));
    }
  };
}

function requireCurrentAgreement({ pool }) {
  return async (req, _res, next) => {
    try {
      const result = await pool.query(
        `SELECT rs.required_agreement_version,
                EXISTS (
                  SELECT 1 FROM agreements a
                  WHERE a.user_id=$1
                    AND a.agreement_version=rs.required_agreement_version
                ) AS accepted
           FROM runtime_state rs
          WHERE rs.singleton=true`,
        [req.userId],
      );
      if (!result.rows[0]?.accepted) {
        return next(new AppError(428, 'AGREEMENT_REQUIRED', '请先确认当前版本的社区约定'));
      }
      return next();
    } catch (error) {
      return next(error);
    }
  };
}

function createRateLimiter({ windowMs = 60_000, limit = 30, key = (req) => req.userId || req.ip, clock = Date }) {
  const buckets = new Map();
  let requestsSinceSweep = 0;
  return (req, _res, next) => {
    const now = clock.now();
    requestsSinceSweep += 1;
    if (requestsSinceSweep >= 128) {
      for (const [storedKey, bucket] of buckets) if (bucket.until <= now) buckets.delete(storedKey);
      requestsSinceSweep = 0;
    }
    const bucketKey = key(req);
    const current = buckets.get(bucketKey);
    if (!current || current.until <= now) buckets.set(bucketKey, { count: 1, until: now + windowMs });
    else if (current.count >= limit) return next(new AppError(429, 'RATE_LIMITED', '操作太频繁，请稍后再试'));
    else current.count += 1;
    return next();
  };
}

function errorHandler(error, _req, res, _next) {
  if (error?.type === 'entity.parse.failed') {
    res.locals.errorCode = 'INVALID_JSON';
    return res.status(400).json({ code:'INVALID_JSON', message:'请求内容不是有效的 JSON' });
  }
  if (error?.type === 'entity.too.large') {
    res.locals.errorCode = 'PAYLOAD_TOO_LARGE';
    return res.status(413).json({ code:'PAYLOAD_TOO_LARGE', message:'请求内容过大' });
  }
  const expected = error instanceof AppError;
  const status = expected ? error.status : (['40001', '40P01'].includes(error.code) ? 503 : 500);
  const code = expected ? error.code : (status === 503 ? 'RETRYABLE_CONFLICT' : 'INTERNAL_ERROR');
  res.locals.errorCode = code;
  const body = { code, message: expected ? error.message : (status === 503 ? '状态正在更新，请稍后重试' : '服务暂时不可用') };
  if (expected && error.fieldErrors) body.field_errors = error.fieldErrors;
  res.status(status).json(body);
}

module.exports = { requestContext, cors, authenticate, requireCurrentAgreement, createRateLimiter, errorHandler };

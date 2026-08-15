const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

function createTokenService(config, clock = Date) {
  const accessTtlSeconds = Number(config.accessTokenTtlSeconds || 900);
  const refreshRollingSeconds = Number(config.refreshTokenRollingSeconds || 30 * 86400);
  const refreshAbsoluteSeconds = Number(config.refreshTokenAbsoluteSeconds || 180 * 86400);
  const signOptions = config.jwtPrivateKey
    ? { algorithm:'RS256', keyid:config.jwtKeyId || 'primary' }
    : { algorithm:'HS256' };
  const signingKey = config.jwtPrivateKey || config.jwtSecret;
  const verifyKey = config.jwtPublicKey || config.jwtSecret;

  function access(accountId, sessionVersion) {
    return jwt.sign(
      { typ:'access', session_version:Number(sessionVersion), jti:crypto.randomUUID() },
      signingKey,
      { ...signOptions, subject:String(accountId), issuer:'treehole-api', audience:'treehole-app', expiresIn:accessTtlSeconds },
    );
  }
  function refresh(absoluteExpiresAt = null) {
    const token = crypto.randomBytes(48).toString('base64url');
    const now = clock.now();
    const absolute = absoluteExpiresAt || new Date(now + refreshAbsoluteSeconds * 1000);
    const rolling = new Date(Math.min(now + refreshRollingSeconds * 1000, new Date(absolute).getTime()));
    return { token, tokenHash:hashToken(token), expiresAt:rolling, absoluteExpiresAt:new Date(absolute) };
  }
  function verifyAccess(token) {
    return jwt.verify(token, verifyKey, { algorithms:[signOptions.algorithm], issuer:'treehole-api', audience:'treehole-app' });
  }
  return { access, refresh, verifyAccess, hashToken, accessTtlSeconds };
}

module.exports = { createTokenService, hashToken };

function readConfig(env = process.env) {
  const required = ['DATABASE_URL', 'JWT_SECRET', 'ALLOWED_ORIGINS'];
  const missing = required.filter((name) => !env[name]);
  if (missing.length) throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  if (env.NODE_ENV === 'production' && env.DEMO_MODE === 'true') throw new Error('DEMO_MODE cannot run in production');
  if (env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET must be at least 32 characters');
  return {
    databaseUrl: env.DATABASE_URL,
    jwtSecret: env.JWT_SECRET,
    allowedOrigins: env.ALLOWED_ORIGINS.split(',').map((value) => value.trim()).filter(Boolean),
    demoMode: env.DEMO_MODE === 'true',
    demoCode: env.DEMO_CODE || '246810',
    host: env.HOST || '127.0.0.1',
    port: Number(env.PORT || 3001),
    requiredAgreementVersion: env.AGREEMENT_VERSION || '2026-08-04',
    trustProxy: env.TRUST_PROXY === 'true',
    geoIpLookupUrl: env.GEOIP_LOOKUP_URL || 'https://ipapi.co/{ip}/json/',
    geoIpTimeoutMs: Number(env.GEOIP_TIMEOUT_MS || 2000),
    avatarStorageDir: env.AVATAR_STORAGE_DIR || require('node:path').join(__dirname, '..', 'storage', 'avatars'),
    messageImageStorageDir: env.MESSAGE_IMAGE_STORAGE_DIR || require('node:path').join(__dirname, '..', 'storage', 'messages'),
    adminToken: env.ADMIN_TOKEN || null,
    expoAccessToken: env.EXPO_ACCESS_TOKEN || null,
  };
}

module.exports = { readConfig };

function readConfig(env = process.env) {
  const required = ['DATABASE_URL', 'ALLOWED_ORIGINS'];
  const missing = required.filter((name) => !env[name]);
  if (missing.length) throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  if (!env.JWT_SECRET && !(env.JWT_PRIVATE_KEY && env.JWT_PUBLIC_KEY)) throw new Error('Missing JWT signing configuration');
  if (env.JWT_SECRET && env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET must be at least 32 characters');
  if(env.ADMIN_DELETION_SESSION_SECRET&&env.ADMIN_DELETION_SESSION_SECRET.length<32)throw new Error('ADMIN_DELETION_SESSION_SECRET must be at least 32 characters');
  if (env.NODE_ENV === 'production') {
    if (env.DEMO_MODE === 'true' || env.SMS_GATEWAY !== 'aliyun') throw new Error('Production requires the Aliyun SMS gateway');
    for (const name of ['JWT_PRIVATE_KEY','JWT_PUBLIC_KEY','PHONE_HMAC_KEY','PHONE_ENCRYPTION_KEY','REFRESH_RESPONSE_KEY','OTP_HMAC_KEY','REDIS_URL']) if (!env[name]) throw new Error(`Missing required production variable: ${name}`);
    if(env.DELETION_LEDGER_MODE!=='external'||!env.DELETION_LEDGER_URL||!env.DELETION_LEDGER_SIGNING_KEY) throw new Error('Production requires an independently hosted deletion ledger');
    if(new URL(env.DELETION_LEDGER_URL).protocol!=='https:') throw new Error('Production deletion ledger must use HTTPS');
  }
  const legacySecret=env.JWT_SECRET || '';
  let phoneHmacReadKeys={};
  if(env.PHONE_HMAC_READ_KEYS){
    try{phoneHmacReadKeys=JSON.parse(env.PHONE_HMAC_READ_KEYS);}catch(_error){throw new Error('PHONE_HMAC_READ_KEYS must be a JSON object');}
    if(!phoneHmacReadKeys||Array.isArray(phoneHmacReadKeys)||typeof phoneHmacReadKeys!=='object'||Object.values(phoneHmacReadKeys).some((value)=>typeof value!=='string'||!value))throw new Error('PHONE_HMAC_READ_KEYS must be a JSON object');
  }
  return {
    databaseUrl: env.DATABASE_URL,
    jwtSecret: env.JWT_SECRET || null,
    jwtPrivateKey:env.JWT_PRIVATE_KEY?.replace(/\\n/g,'\n') || null,
    jwtPublicKey:env.JWT_PUBLIC_KEY?.replace(/\\n/g,'\n') || null,
    jwtKeyId:env.JWT_KEY_ID || 'primary',
    phoneHmacKey:env.PHONE_HMAC_KEY || `${legacySecret}:phone-hmac`,
    phoneHmacReadKeys,
    phoneEncryptionKey:env.PHONE_ENCRYPTION_KEY || `${legacySecret}:phone-encryption`,
    refreshResponseKey:env.REFRESH_RESPONSE_KEY || `${legacySecret}:refresh-response`,
    phoneHmacKeyVersion:env.PHONE_HMAC_KEY_VERSION || '1',
    phoneCipherKeyVersion:env.PHONE_CIPHER_KEY_VERSION || '1',
    otpHmacKey:env.OTP_HMAC_KEY || `${legacySecret}:otp`,
    redisUrl:env.REDIS_URL || 'redis://127.0.0.1:6379',
    developmentSmsGateway:env.SMS_GATEWAY !== 'aliyun',
    allowLegacyJwt:env.NODE_ENV !== 'production' && env.ALLOW_LEGACY_JWT === 'true',
    allowedOrigins: env.ALLOWED_ORIGINS.split(',').map((value) => value.trim()).filter(Boolean),
    demoMode: env.DEMO_MODE === 'true',
    host: env.HOST || '127.0.0.1',
    port: Number(env.PORT || 3001),
    requiredAgreementVersion: String(env.AGREEMENT_VERSION || '2026-08-04').trim(),
    trustProxy: env.TRUST_PROXY === 'true',
    geoIpLookupUrl: env.GEOIP_LOOKUP_URL || 'https://ipapi.co/{ip}/json/',
    geoIpTimeoutMs: Number(env.GEOIP_TIMEOUT_MS || 2000),
    avatarStorageDir: env.AVATAR_STORAGE_DIR || require('node:path').join(__dirname, '..', 'storage', 'avatars'),
    messageImageStorageDir: env.MESSAGE_IMAGE_STORAGE_DIR || require('node:path').join(__dirname, '..', 'storage', 'messages'),
    adminToken: env.ADMIN_TOKEN || null,
    expoAccessToken: env.EXPO_ACCESS_TOKEN || null,
    nodeEnv:env.NODE_ENV||'development',
    deletionLedgerMode:env.DELETION_LEDGER_MODE||'local',
    deletionLedgerUrl:env.DELETION_LEDGER_URL||null,
    deletionLedgerFile:env.DELETION_LEDGER_FILE||require('node:path').join(__dirname,'..','storage','deletion-ledger.jsonl'),
    deletionLedgerSigningKey:env.DELETION_LEDGER_SIGNING_KEY||`${legacySecret}:deletion-ledger`,
    deletionLedgerTimeoutMs:Number(env.DELETION_LEDGER_TIMEOUT_MS||10_000),
    adminDeletionSessionSecret:env.ADMIN_DELETION_SESSION_SECRET||null,
  };
}

module.exports = { readConfig };

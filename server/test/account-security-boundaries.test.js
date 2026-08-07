const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const jwt=require('jsonwebtoken');
const { readConfig }=require('../src/config');
const { createApp }=require('../src/app');
const { createTokenService }=require('../src/account/tokenService');
const { createPhoneCrypto }=require('../src/account/phoneCrypto');
const { authenticate }=require('../src/middleware');
const { authenticateSocket }=require('../src/realtime');

test('production configuration cannot instantiate a development SMS gateway or HS access signer',()=>{
  const {privateKey,publicKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048,privateKeyEncoding:{type:'pkcs8',format:'pem'},publicKeyEncoding:{type:'spki',format:'pem'}});
  const config=readConfig({NODE_ENV:'production',DATABASE_URL:'postgres://unused',ALLOWED_ORIGINS:'https://example.com',SMS_GATEWAY:'aliyun',JWT_PRIVATE_KEY:privateKey,JWT_PUBLIC_KEY:publicKey,PHONE_HMAC_KEY:'h',PHONE_ENCRYPTION_KEY:'e',REFRESH_RESPONSE_KEY:'r',OTP_HMAC_KEY:'o',REDIS_URL:'redis://unused',DELETION_LEDGER_MODE:'external',DELETION_LEDGER_URL:'https://ledger.example.com/commands',DELETION_LEDGER_SIGNING_KEY:'ledger-key'});
  assert.equal(config.developmentSmsGateway,false);
  assert.throws(()=>createApp({pool:{},config,services:{},redisClient:{}}),/Aliyun SmsGateway is not implemented/);
  const tokens=createTokenService(config);
  const access=tokens.access('1',1);
  assert.equal(jwt.decode(access,{complete:true}).header.alg,'RS256');
});

test('production fails closed without an independently hosted deletion ledger',()=>{
  const {privateKey,publicKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048,privateKeyEncoding:{type:'pkcs8',format:'pem'},publicKeyEncoding:{type:'spki',format:'pem'}});
  assert.throws(()=>readConfig({NODE_ENV:'production',DATABASE_URL:'postgres://unused',ALLOWED_ORIGINS:'https://example.com',SMS_GATEWAY:'aliyun',JWT_PRIVATE_KEY:privateKey,JWT_PUBLIC_KEY:publicKey,PHONE_HMAC_KEY:'h',PHONE_ENCRYPTION_KEY:'e',REFRESH_RESPONSE_KEY:'r',OTP_HMAC_KEY:'o',REDIS_URL:'redis://unused'}),/independently hosted deletion ledger/);
});

test('phone HMAC rotation exposes the current write version and every configured read version',()=>{
  const config=readConfig({DATABASE_URL:'postgres://unused',ALLOWED_ORIGINS:'http://localhost',JWT_SECRET:'phone-rotation-secret-that-is-long-enough',PHONE_HMAC_KEY:'current-key',PHONE_HMAC_KEY_VERSION:'2',PHONE_HMAC_READ_KEYS:JSON.stringify({'1':'old-key'})});
  const phoneCrypto=createPhoneCrypto({hmacKey:config.phoneHmacKey,hmacKeys:config.phoneHmacReadKeys,hmacKeyVersion:config.phoneHmacKeyVersion,encryptionKey:'encryption-key'});
  assert.equal(phoneCrypto.protect('13800138000').phoneHmacKeyVersion,'2');
  assert.deepEqual(phoneCrypto.candidates('13800138000').map((item)=>item.phoneHmacKeyVersion).sort(),['1','2']);
  assert.equal(phoneCrypto.matches('13800138000','1',phoneCrypto.candidates('13800138000').find((item)=>item.phoneHmacKeyVersion==='1').phoneHmac),true);
  assert.throws(()=>readConfig({DATABASE_URL:'postgres://unused',ALLOWED_ORIGINS:'http://localhost',JWT_SECRET:'phone-rotation-secret-that-is-long-enough',PHONE_HMAC_READ_KEYS:'[]'}),/JSON object/);
});

test('legacy seven-day JWT is rejected unless the explicit non-production compatibility flag is enabled',async()=>{
  const secret='legacy-boundary-secret-that-is-long-enough';
  const legacy=jwt.sign({epoch:1},secret,{subject:'7',expiresIn:'7d'});
  const pool={query:async()=>({rows:[{epoch:1,account_status:'active'}]})};
  const invoke=(allowLegacyJwt)=>new Promise((resolve)=>{
    const middleware=authenticate({jwtSecret:secret,pool,tokenService:createTokenService({jwtSecret:secret}),allowLegacyJwt});
    middleware({get:()=>`Bearer ${legacy}`},{},(error)=>resolve(error));
  });
  assert.equal((await invoke(false)).code,'UNAUTHENTICATED');
  assert.equal(await invoke(true),undefined);
});

test('socket access authentication rejects accounts missing the current agreement',async()=>{
  const secret='socket-boundary-secret-that-is-long-enough';
  const tokenService=createTokenService({jwtSecret:secret});
  const socket={handshake:{auth:{token:tokenService.access('8',2)}}};
  const pool={query:async()=>({rows:[{session_version:2,status:'active',account_status:'active',required_agreement_version:'v2',accepted:false}]})};
  await assert.rejects(()=>authenticateSocket(socket,{pool,config:{tokenService,allowLegacyJwt:false}}),(error)=>error.code==='AGREEMENT_REQUIRED');
});

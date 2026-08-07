const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const { Pool }=require('pg');
const { UnitOfWork }=require('../src/db/unitOfWork');
const { createPhoneCrypto }=require('../src/account/phoneCrypto');
const { createTokenService }=require('../src/account/tokenService');
const { MemoryOtpStore }=require('../src/account/otpStore');
const { DevelopmentSmsGateway }=require('../src/account/smsGateway');
const { createAccountService }=require('../src/account/accountService');

const databaseUrl=process.env.TEST_DATABASE_URL;
if(!databaseUrl)test('core account session requires TEST_DATABASE_URL',()=>assert.fail('TEST_DATABASE_URL is required; account invariants must not be skipped'));
else {
  const pool=new Pool({connectionString:databaseUrl});
  const config={jwtSecret:'core-account-test-secret-is-long-enough',phoneEncryptionKey:'test-phone-encryption',refreshResponseKey:'test-refresh-response',requiredAgreementVersion:'2026-08-04',developmentSmsGateway:true};
  const phoneCrypto=createPhoneCrypto({hmacKey:'test-phone-hmac',encryptionKey:config.phoneEncryptionKey});
  const tokenService=createTokenService(config);
  const otpStore=new MemoryOtpStore();
  const codes=[];
  const smsGateway={sendCode:async()=>{const code=String(410000+codes.length);codes.push(code);return {code};}};
  const service=createAccountService({pool,unitOfWork:new UnitOfWork(pool),config,phoneCrypto,tokenService,otpStore,smsGateway});
  const phone=`139${String(Date.now()).slice(-8)}`;
  const installation='account-session-test-installation';
  let first;
  let registrationTicket;
  let registrationBody;
  const registrationKey=crypto.randomUUID();

  test.after(async()=>pool.end());
  test('new phone verifies into an intent and registration atomically creates one account and token pair',async()=>{
    await service.requestOtp({phone,installation_id:installation},{ip:'127.0.0.1'});
    const verified=await service.verifyOtp({phone,code:codes.at(-1),installation_id:installation});
    assert.equal(verified.next,'registration');
    registrationTicket=verified.registration_ticket;
    registrationBody={registration_ticket:registrationTicket,installation_id:installation,age_18:true,user_agreement_version:'2026-08-04',privacy_policy_version:'2026-08-04',community_guidelines_version:'2026-08-04'};
    first=await service.completeRegistration(registrationBody,registrationKey);
    assert.equal(first.next,'authenticated');
    assert.ok(first.access_token&&first.refresh_token);
    const balances=await pool.query(`SELECT wallet_type,sum(amount)::int balance FROM coin_ledger_v2 WHERE user_id=$1 GROUP BY wallet_type`,[first.user.id]);
    assert.deepEqual(Object.fromEntries(balances.rows.map((r)=>[r.wallet_type,r.balance])),{publish:15,receive:15});
    const retry=await service.completeRegistration(registrationBody,registrationKey);
    assert.equal(retry.refresh_token,first.refresh_token);
    await assert.rejects(()=>service.completeRegistration({...registrationBody,installation_id:'different-installation'},registrationKey),(error)=>error.code==='IDEMPOTENCY_CONFLICT');
    await assert.rejects(()=>service.completeRegistration(registrationBody,crypto.randomUUID()),(error)=>error.code==='IDEMPOTENCY_CONFLICT');
  });
  test('refresh rotates once and exact request retry returns the same encrypted response',async()=>{
    const requestId=crypto.randomUUID();
    const rotated=await service.refresh({refresh_token:first.refresh_token,refresh_request_id:requestId});
    const retry=await service.refresh({refresh_token:first.refresh_token,refresh_request_id:requestId});
    assert.equal(retry.refresh_token,rotated.refresh_token);
    assert.notEqual(rotated.refresh_token,first.refresh_token);
  });
  test('a second OTP login advances the session version and invalidates the previous access token',async()=>{
    const oldClaims=tokenService.verifyAccess(first.access_token);
    await pool.query(`INSERT INTO push_notification_tokens(user_id,expo_push_token,installation_id,platform) VALUES($1,$2,$3,'android') ON CONFLICT(user_id,installation_id) DO UPDATE SET expo_push_token=excluded.expo_push_token`,[first.user.id,'ExponentPushToken[core-session-old-install]','old-installation']);
    await service.requestOtp({phone,installation_id:'second-installation-0001'},{ip:'127.0.0.2'});
    const second=await service.verifyOtp({phone,code:codes.at(-1),installation_id:'second-installation-0001'});
    const newClaims=tokenService.verifyAccess(second.access_token);
    assert.ok(Number(newClaims.session_version)>Number(oldClaims.session_version));
    assert.equal(Number((await pool.query(`SELECT count(*) FROM push_notification_tokens WHERE user_id=$1 AND installation_id='old-installation'`,[first.user.id])).rows[0].count),0);
    assert.ok(Number((await pool.query(`SELECT count(*) FROM account_security_events WHERE account_id=$1`,[first.user.id])).rows[0].count)>=2);
  });
  test('a suspended account cannot issue a new session and is never reactivated by login',async()=>{
    await pool.query(`UPDATE app_users SET account_status='suspended' WHERE id=$1`,[first.user.id]);
    await service.requestOtp({phone,installation_id:'suspended-installation-1'},{ip:'127.0.0.3'});
    await assert.rejects(()=>service.verifyOtp({phone,code:codes.at(-1),installation_id:'suspended-installation-1'}),(error)=>error.code==='ACCOUNT_UNAVAILABLE');
    const state=(await pool.query(`SELECT account_status,status FROM app_users WHERE id=$1`,[first.user.id])).rows[0];
    assert.deepEqual(state,{account_status:'suspended',status:'active'});
    await pool.query(`UPDATE app_users SET account_status='active' WHERE id=$1`,[first.user.id]);
  });
}

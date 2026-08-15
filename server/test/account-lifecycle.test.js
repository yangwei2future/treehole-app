const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const express=require('express');
const jwt=require('jsonwebtoken');
const {Pool}=require('pg');
const {migrate}=require('../src/db/migrate');
const {UnitOfWork}=require('../src/db/unitOfWork');
const {createPhoneCrypto}=require('../src/account/phoneCrypto');
const {MemoryOtpStore}=require('../src/account/otpStore');
const {createTokenService}=require('../src/account/tokenService');
const {createAccountService}=require('../src/account/accountService');
const {createAccountLifecycleService}=require('../src/account/accountLifecycleService');
const {LocalSignedFileDeletionLedger,ExternalHttpDeletionLedger}=require('../src/deletion/deletionLedger');
const {createDeletionWorker}=require('../src/deletion/deletionWorker');
const {createAdminDeletionRouter}=require('../src/deletion/adminDeletionRouter');
const {errorHandler}=require('../src/middleware');

const databaseUrl=process.env.TEST_DATABASE_URL;
if(!databaseUrl)test('account lifecycle requires TEST_DATABASE_URL',()=>assert.fail('TEST_DATABASE_URL is required; lifecycle invariants must not be skipped'));
else{
  const pool=new Pool({connectionString:databaseUrl});
  const unitOfWork=new UnitOfWork(pool);
  const config={jwtSecret:'account-lifecycle-test-secret-long-enough',phoneEncryptionKey:'lifecycle-phone-encryption',refreshResponseKey:'lifecycle-response-encryption',requiredAgreementVersion:'2026-08-04',developmentSmsGateway:true};
  const phoneCrypto=createPhoneCrypto({hmacKey:'lifecycle-phone-hmac',encryptionKey:config.phoneEncryptionKey});
  const otpStore=new MemoryOtpStore();
  const codes=[];
  const smsGateway={sendCode:async({purpose})=>{const code=String(520000+codes.length);codes.push({purpose,code});return{code};}};
  const tokenService=createTokenService(config);
  const accountService=createAccountService({pool,unitOfWork,config,phoneCrypto,tokenService,otpStore,smsGateway});
  const service=createAccountLifecycleService({pool,unitOfWork,phoneCrypto,otpStore,smsGateway,accountService,responseEncryptionKey:config.refreshResponseKey});
  const installation='lifecycle-test-installation';
  const phoneA=`137${String(Date.now()).slice(-8)}`;
  const phoneB=`136${String(Date.now()+1).slice(-8)}`;
  let accountId,accessToken;

  async function register(phone){
    await accountService.requestOtp({phone,installation_id:installation},{ip:'127.0.0.1'});
    const verified=await accountService.verifyOtp({phone,code:codes.at(-1).code,installation_id:installation});
    if(verified.next==='authenticated')return verified;
    return accountService.completeRegistration({registration_ticket:verified.registration_ticket,installation_id:installation,age_18:true,user_agreement_version:'2026-08-04',privacy_policy_version:'2026-08-04',community_guidelines_version:'2026-08-04'},crypto.randomUUID());
  }
  test.before(async()=>{await migrate(pool);const session=await register(phoneA);accountId=session.user.id;accessToken=session.access_token;});
  test.after(async()=>pool.end());

  test('double OTP phone change preserves account and assets, exactly replays, and revokes old access',async()=>{
    const before=(await pool.query(`SELECT session_version FROM app_users WHERE id=$1`,[accountId])).rows[0];
    await service.requestCurrentPhoneOtp(accountId,{installation_id:installation},{ip:'127.0.0.1'});
    const current=await service.verifyCurrentPhoneOtp(accountId,{installation_id:installation,code:codes.at(-1).code});
    await assert.rejects(()=>service.requestNewPhoneOtp({change_ticket:current.change_ticket,new_phone:phoneB,installation_id:installation},{ip:'127.0.0.1'},'999999'),(error)=>error.code==='PHONE_CHANGE_FORBIDDEN');
    await service.requestNewPhoneOtp({change_ticket:current.change_ticket,new_phone:phoneB,installation_id:installation},{ip:'127.0.0.1'});
    const key=crypto.randomUUID();
    const changed=await service.completePhoneChange({change_ticket:current.change_ticket,new_phone:phoneB,new_code:codes.at(-1).code,installation_id:installation},key,accountId);
    const retry=await service.completePhoneChange({change_ticket:current.change_ticket,new_phone:phoneB,new_code:'000000',installation_id:installation},key,accountId);
    assert.deepEqual(retry,changed);
    await assert.rejects(()=>service.completePhoneChange({change_ticket:current.change_ticket,new_phone:phoneA,new_code:'000000',installation_id:installation},key,accountId),(error)=>error.code==='IDEMPOTENCY_CONFLICT');
    const after=(await pool.query(`SELECT session_version FROM app_users WHERE id=$1`,[accountId])).rows[0];
    assert.ok(Number(after.session_version)>Number(before.session_version));
    assert.equal(tokenService.verifyAccess(accessToken).sub,String(accountId));
    const protectedB=phoneCrypto.protect(phoneB);
    assert.equal(String((await pool.query(`SELECT account_id FROM phone_credentials WHERE phone_hmac=$1`,[protectedB.phoneHmac])).rows[0].account_id),String(accountId));
    assert.equal(Number((await pool.query(`SELECT COALESCE(sum(amount),0) balance FROM coin_ledger_v2 WHERE user_id=$1`,[accountId])).rows[0].balance),30);
  });

  test('deletion request is exact on stale-token retry and cancellation restores the same account with a token pair',async()=>{
    const login=await register(phoneB);accessToken=login.access_token;
    await service.requestDeletionOtp(accountId,{installation_id:installation},{ip:'127.0.0.1'});
    const key=crypto.randomUUID();
    const currentVersion=Number((await pool.query('SELECT session_version FROM app_users WHERE id=$1',[accountId])).rows[0].session_version);
    await assert.rejects(()=>service.requestDeletion(accountId,{installation_id:installation,code:codes.at(-1).code},key,currentVersion-1),(error)=>error.code==='SESSION_REVOKED');
    let [pending,retry]=await Promise.all([
      service.requestDeletion(accountId,{installation_id:installation,code:codes.at(-1).code},key,currentVersion),
      service.requestDeletion(accountId,{installation_id:installation,code:codes.at(-1).code},key,currentVersion),
    ]);
    assert.deepEqual(retry,pending);
    await assert.rejects(()=>service.requestDeletion(accountId,{installation_id:'different-installation',code:'000000'},key),(error)=>error.code==='IDEMPOTENCY_CONFLICT');
    assert.equal((await service.status(pending.recovery_ticket,installation)).recoverable,true);
    await accountService.requestOtp({phone:phoneB,installation_id:installation},{ip:'127.0.0.2'});
    const sameInstall=await accountService.verifyOtp({phone:phoneB,code:codes.at(-1).code,installation_id:installation});
    assert.equal(sameInstall.recovery_ticket,pending.recovery_ticket);
    await accountService.requestOtp({phone:phoneB,installation_id:'reinstalled-device-01'},{ip:'127.0.0.2'});
    const rediscovered=await accountService.verifyOtp({phone:phoneB,code:codes.at(-1).code,installation_id:'reinstalled-device-01'});
    assert.equal(rediscovered.next,'pending_deletion');
    assert.notEqual(rediscovered.recovery_ticket,pending.recovery_ticket);
    await assert.rejects(()=>service.status(pending.recovery_ticket,installation),(error)=>error.code==='RECOVERY_TICKET_INVALID');
    pending={...pending,recovery_ticket:rediscovered.recovery_ticket};
    const recoveryInstallation='reinstalled-device-01';
    assert.equal((await service.status(pending.recovery_ticket,recoveryInstallation)).recoverable,true);
    await service.requestRecoveryOtp({recovery_ticket:pending.recovery_ticket,phone:phoneB,installation_id:recoveryInstallation},{ip:'127.0.0.1'});
    const cancelKey=crypto.randomUUID();
    const versionBeforeRestore=Number((await pool.query('SELECT session_version FROM app_users WHERE id=$1',[accountId])).rows[0].session_version);
    const [restored,restoredRetry]=await Promise.all([
      service.cancelDeletion({recovery_ticket:pending.recovery_ticket,phone:phoneB,code:codes.at(-1).code,installation_id:recoveryInstallation},cancelKey),
      service.cancelDeletion({recovery_ticket:pending.recovery_ticket,phone:phoneB,code:codes.at(-1).code,installation_id:recoveryInstallation},cancelKey),
    ]);
    assert.equal(restored.next,'authenticated');assert.equal(restored.user.id,String(accountId));assert.equal(restoredRetry.refresh_token,restored.refresh_token);
    const restoredAccount=(await pool.query(`SELECT status,session_version FROM app_users WHERE id=$1`,[accountId])).rows[0];
    assert.equal(restoredAccount.status,'active');assert.equal(Number(restoredAccount.session_version),versionBeforeRestore+1);
  });

  test('worker confirms ledger, tombstones one identity, retains delivered chat, and retries external avatar cleanup',async()=>{
    const other=await register(`135${String(Date.now()+2).slice(-8)}`);
    const post=(await pool.query(`INSERT INTO posts_v2(author_id,topic,response_preference,body,max_responses) VALUES($1,'other','either','retained post',1) RETURNING id`,[accountId])).rows[0];
    const invitation=(await pool.query(`INSERT INTO invitations(post_id,inviter_id,post_author_id,first_message,status,expires_at) VALUES($1,$2,$3,'hello','accepted',now()+interval '1 day') RETURNING id`,[post.id,other.user.id,accountId])).rows[0];
    const conversation=(await pool.query(`INSERT INTO conversations_v2(invitation_id) VALUES($1) RETURNING id`,[invitation.id])).rows[0];
    await pool.query(`INSERT INTO conversation_members(conversation_id,user_id) VALUES($1,$2),($1,$3)`,[conversation.id,accountId,other.user.id]);
    await pool.query(`INSERT INTO messages_v2(conversation_id,sender_id,body) VALUES($1,$2,'keep this delivered message')`,[conversation.id,accountId]);
    await pool.query(`UPDATE app_users SET avatar_data='/uploads/avatars/test-avatar.png' WHERE id=$1`,[accountId]);
    await service.requestDeletionOtp(accountId,{installation_id:installation},{ip:'127.0.0.1'});
    const pending=await service.requestDeletion(accountId,{installation_id:installation,code:codes.at(-1).code},crypto.randomUUID());
    const request=(await pool.query(`UPDATE deletion_requests SET execute_after=now()-interval '1 second' WHERE recovery_ticket_hash=$1 RETURNING id`,[crypto.createHash('sha256').update(pending.recovery_ticket).digest('hex')])).rows[0];
    const dir=await fs.mkdtemp(path.join(os.tmpdir(),'treehole-ledger-'));
    const ledger=new LocalSignedFileDeletionLedger({file:path.join(dir,'ledger.jsonl'),signingKey:'ledger-test-key'});
    let attempts=0;
    const worker=createDeletionWorker({pool,unitOfWork,ledger,avatarStore:{remove:async()=>{attempts+=1;if(attempts===1)throw new Error('object store unavailable');}}});
    await worker.claimRequest(request.id);
    assert.deepEqual(await service.status(pending.recovery_ticket,installation),{status:'executing',deletion_deadline:(await pool.query('SELECT execute_after FROM deletion_requests WHERE id=$1',[request.id])).rows[0].execute_after,recoverable:false});
    await assert.rejects(()=>worker.runRequest(request.id),/object store unavailable/);
    const retryState=(await pool.query(`SELECT state,attempt_count,next_attempt_at>now() delayed FROM deletion_requests WHERE id=$1`,[request.id])).rows[0];
    assert.deepEqual({state:retryState.state,attempt_count:retryState.attempt_count,delayed:retryState.delayed},{state:'scheduled',attempt_count:1,delayed:true});
    let state=(await pool.query(`SELECT status,purge_completed_at,nickname,city,avatar_data FROM app_users WHERE id=$1`,[accountId])).rows[0];
    assert.equal(state.status,'deleted');assert.equal(state.purge_completed_at,null);assert.equal(state.nickname,'已注销用户');assert.equal(state.city,null);assert.equal(state.avatar_data,null);
    await worker.claimRequest(request.id);await worker.runRequest(request.id);
    state=(await pool.query(`SELECT purge_completed_at FROM app_users WHERE id=$1`,[accountId])).rows[0];assert.ok(state.purge_completed_at);
    assert.equal((await pool.query(`SELECT permanently_read_only FROM conversations_v2 WHERE id=$1`,[conversation.id])).rows[0].permanently_read_only,true);
    assert.equal((await pool.query(`SELECT body FROM messages_v2 WHERE conversation_id=$1`,[conversation.id])).rows[0].body,'keep this delivered message');
    assert.equal((await pool.query(`SELECT body,content_state FROM posts_v2 WHERE id=$1`,[post.id])).rows[0].body,'retained post');
    await assert.rejects(()=>pool.query(`INSERT INTO messages_v2(conversation_id,sender_id,body) VALUES($1,$2,'must fail')`,[conversation.id,other.user.id]),(error)=>error.code==='23514'&&error.constraint==='messages_v2_conversation_read_only');
    assert.equal(Number((await pool.query(`SELECT count(*) FROM phone_credentials WHERE account_id=$1`,[accountId])).rows[0].count),0);
    assert.equal((await fs.readFile(path.join(dir,'ledger.jsonl'),'utf8')).trim().split('\n').length,1);
    const replacement=await register(phoneB);
    assert.notEqual(replacement.user.id,String(accountId));
  });

  test('admin deletion permanently banlists the phone while keeping a per-account tombstone',async()=>{
    const phone=`134${String(Date.now()+3).slice(-8)}`;
    const target=await register(phone);
    const generation=1,key=crypto.randomUUID();
    const request=(await pool.query(`INSERT INTO deletion_requests(account_id,deletion_generation,request_kind,state,execute_after,idempotency_key,result_response,admin_actor,admin_rule_code) VALUES($1,$2,'admin','scheduled',now(),$3,$4,'moderator-1','ABUSE_CONFIRMED') RETURNING id`,[target.user.id,generation,key,{deleted:true,deletion_generation:generation}])).rows[0];
    await pool.query(`INSERT INTO admin_deletion_audit(admin_actor,target_account_id,rule_code,request_id,request_hash,deletion_request_id) VALUES('moderator-1',$1,'ABUSE_CONFIRMED',$2,$3,$4)`,[target.user.id,key,crypto.randomBytes(32).toString('hex'),request.id]);
    const dir=await fs.mkdtemp(path.join(os.tmpdir(),'treehole-admin-ledger-'));
    const worker=createDeletionWorker({pool,unitOfWork,ledger:new LocalSignedFileDeletionLedger({file:path.join(dir,'ledger.jsonl'),signingKey:'admin-ledger-key'}),avatarStore:{remove:async()=>{}}});
    await worker.claimRequest(request.id);await worker.runRequest(request.id);
    const protectedPhone=phoneCrypto.protect(phone);
    assert.equal(Number((await pool.query(`SELECT count(*) FROM phone_banlist WHERE phone_hmac=$1`,[protectedPhone.phoneHmac])).rows[0].count),1);
    assert.deepEqual((await pool.query(`SELECT status,nickname FROM app_users WHERE id=$1`,[target.user.id])).rows[0],{status:'deleted',nickname:'已注销用户'});
    await accountService.requestOtp({phone,installation_id:'banned-phone-device'},{ip:'127.0.0.3'});
    await assert.rejects(()=>accountService.verifyOtp({phone,code:codes.at(-1).code,installation_id:'banned-phone-device'}),(error)=>error.code==='PHONE_PERMANENTLY_BLOCKED');
  });

  test('admin ledger confirmation survives avatar cleanup failure without changing the signed command',async()=>{
    const phone=`133${String(Date.now()+4).slice(-8)}`,target=await register(phone),key=crypto.randomUUID();
    await pool.query(`UPDATE app_users SET avatar_data='/uploads/avatars/admin-retry.png' WHERE id=$1`,[target.user.id]);
    const request=(await pool.query(`INSERT INTO deletion_requests(account_id,deletion_generation,request_kind,state,execute_after,idempotency_key,result_response,admin_actor,admin_rule_code) VALUES($1,1,'admin','scheduled',now(),$2,'{}','moderator-2','SAFETY_DELETE') RETURNING id`,[target.user.id,key])).rows[0];
    const dir=await fs.mkdtemp(path.join(os.tmpdir(),'treehole-admin-retry-')),file=path.join(dir,'ledger.jsonl');let attempts=0;
    const worker=createDeletionWorker({pool,unitOfWork,ledger:new LocalSignedFileDeletionLedger({file,signingKey:'retry-key'}),avatarStore:{remove:async()=>{if(++attempts===1)throw new Error('avatar unavailable');}}});
    await worker.claimRequest(request.id);await assert.rejects(()=>worker.runRequest(request.id),/avatar unavailable/);
    await worker.claimRequest(request.id);await worker.runRequest(request.id);
    assert.equal((await fs.readFile(file,'utf8')).trim().split('\n').length,1);
    assert.equal((await pool.query(`SELECT state FROM deletion_requests WHERE id=$1`,[request.id])).rows[0].state,'completed');
  });

  test('admin deletion rejects user tokens and requires a recent independently signed admin session',async()=>{
    const phone=`132${String(Date.now()+5).slice(-8)}`,target=await register(phone);
    await service.requestDeletionOtp(target.user.id,{installation_id:installation},{ip:'127.0.0.1'});
    await service.requestDeletion(target.user.id,{installation_id:installation,code:codes.at(-1).code},crypto.randomUUID());
    const pendingId=(await pool.query(`SELECT id FROM deletion_requests WHERE account_id=$1 AND state='scheduled'`,[target.user.id])).rows[0].id;
    const dir=await fs.mkdtemp(path.join(os.tmpdir(),'treehole-admin-route-'));
    const worker=createDeletionWorker({pool,unitOfWork,ledger:new LocalSignedFileDeletionLedger({file:path.join(dir,'ledger.jsonl'),signingKey:'route-ledger-key'}),avatarStore:{remove:async()=>{}}});
    const secret='independent-admin-session-secret-is-long-enough';
    const app=express();app.use(express.json());app.use('/admin/account-deletions',createAdminDeletionRouter({pool,config:{adminDeletionSessionSecret:secret},deletionWorker:worker}));app.use(errorHandler);
    const server=await new Promise((resolve)=>{const instance=app.listen(0,'127.0.0.1',()=>resolve(instance));});
    try{
      const url=`http://127.0.0.1:${server.address().port}/admin/account-deletions`,body=JSON.stringify({target_account_id:target.user.id,confirm_account_id:target.user.id,rule_code:'ABUSE_CONFIRMED'});
      const denied=await fetch(url,{method:'POST',headers:{'content-type':'application/json','authorization':`Bearer ${target.access_token}`,'idempotency-key':crypto.randomUUID()},body});assert.equal(denied.status,401);
      const adminToken=jwt.sign({typ:'admin_session',permissions:['account:delete'],auth_time:Math.floor(Date.now()/1000)},secret,{algorithm:'HS256',issuer:'treehole-admin',audience:'treehole-admin-api',subject:'moderator-route',expiresIn:'10m'});
      const key=crypto.randomUUID(),accepted=await fetch(url,{method:'POST',headers:{'content-type':'application/json','authorization':`Bearer ${adminToken}`,'idempotency-key':key},body});assert.equal(accepted.status,200);
      const upgraded=(await pool.query(`SELECT id,request_kind,state FROM deletion_requests WHERE account_id=$1 ORDER BY id DESC LIMIT 1`,[target.user.id])).rows[0];assert.equal(String(upgraded.id),String(pendingId));assert.equal(upgraded.request_kind,'admin');assert.equal(upgraded.state,'completed');
      const replay=await fetch(url,{method:'POST',headers:{'content-type':'application/json','authorization':`Bearer ${adminToken}`,'idempotency-key':key},body});assert.equal(replay.status,200);
      const conflict=await fetch(url,{method:'POST',headers:{'content-type':'application/json','authorization':`Bearer ${adminToken}`,'idempotency-key':key},body:JSON.stringify({target_account_id:target.user.id,confirm_account_id:target.user.id,rule_code:'DIFFERENT_RULE'})});assert.equal(conflict.status,409);
      assert.equal((await pool.query(`SELECT status FROM app_users WHERE id=$1`,[target.user.id])).rows[0].status,'deleted');
    }finally{await new Promise((resolve)=>server.close(resolve));}
  });

  test('local signed ledger serializes concurrent append of one command',async()=>{
    const dir=await fs.mkdtemp(path.join(os.tmpdir(),'treehole-ledger-concurrent-')),file=path.join(dir,'ledger.jsonl');
    const ledger=new LocalSignedFileDeletionLedger({file,signingKey:'concurrency-key'});
    const command={command_id:'same-command',account_id:'99',deletion_generation:1,request_kind:'user',requested_at:new Date().toISOString()};
    const results=await Promise.all(Array.from({length:8},()=>ledger.append(command)));
    assert.equal(results.filter((row)=>!row.replayed).length,1);
    assert.equal((await fs.readFile(file,'utf8')).trim().split('\n').length,1);
  });

  test('external deletion ledger has a bounded request timeout',async()=>{
    const ledger=new ExternalHttpDeletionLedger({url:'https://ledger.example.test/commands',signingKey:'timeout-key',timeoutMs:20,fetchImpl:(_url,options)=>new Promise((_resolve,reject)=>options.signal.addEventListener('abort',()=>reject(options.signal.reason),{once:true}))});
    const started=Date.now();
    await assert.rejects(()=>ledger.append({command_id:'timeout-command',account_id:'1',deletion_generation:1,request_kind:'user',requested_at:new Date()}));
    assert.ok(Date.now()-started<500);
  });

  test('a failed deletion backs off without starving the next due task',async()=>{
    const first=await register(`131${String(Date.now()+6).slice(-8)}`),second=await register(`130${String(Date.now()+7).slice(-8)}`);
    const one=(await pool.query(`INSERT INTO deletion_requests(account_id,deletion_generation,request_kind,state,execute_after,next_attempt_at,idempotency_key,result_response,admin_actor,admin_rule_code) VALUES($1,1,'admin','scheduled',now(),now(),$2,'{}','worker-test','RULE_ONE') RETURNING id`,[first.user.id,crypto.randomUUID()])).rows[0];
    const two=(await pool.query(`INSERT INTO deletion_requests(account_id,deletion_generation,request_kind,state,execute_after,next_attempt_at,idempotency_key,result_response,admin_actor,admin_rule_code) VALUES($1,1,'admin','scheduled',now(),now(),$2,'{}','worker-test','RULE_TWO') RETURNING id`,[second.user.id,crypto.randomUUID()])).rows[0];
    let failed=false;
    const worker=createDeletionWorker({pool,unitOfWork,ledger:{append:async(command)=>{if(String(command.account_id)===String(first.user.id)&&!failed){failed=true;throw new Error('temporary ledger outage');}return{commandId:command.command_id,confirmedAt:new Date().toISOString()};}},avatarStore:{remove:async()=>{}}});
    await assert.rejects(()=>worker.runOnce(),/temporary ledger outage/);
    const completed=await worker.runOnce();assert.equal(completed.account_id,String(second.user.id));
    const states=await pool.query(`SELECT id,state,attempt_count,next_attempt_at>now() delayed FROM deletion_requests WHERE id=ANY($1) ORDER BY id`,[[one.id,two.id]]);
    assert.deepEqual(states.rows.map((row)=>({state:row.state,attempt_count:row.attempt_count,delayed:row.delayed})),[{state:'scheduled',attempt_count:1,delayed:true},{state:'completed',attempt_count:0,delayed:false}]);
  });
}

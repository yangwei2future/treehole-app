const crypto=require('node:crypto');
const { AppError, validation }=require('../errors');
const { canonicalHash }=require('../utils/contracts');

const hashOpaque=(value)=>crypto.createHash('sha256').update(String(value)).digest('hex');
const validInstallation=(value)=>typeof value==='string'&&value.length>=8&&value.length<=128;
function cipherFor(secret){const key=crypto.createHash('sha256').update(String(secret)).digest();return{encrypt(value){const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,iv),body=Buffer.concat([cipher.update(JSON.stringify(value)),cipher.final()]);return Buffer.concat([iv,cipher.getAuthTag(),body]).toString('base64');},decrypt(value){const bytes=Buffer.from(value,'base64'),decipher=crypto.createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));decipher.setAuthTag(bytes.subarray(12,28));return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString());}};}

function createAccountLifecycleService({pool,unitOfWork,phoneCrypto,otpStore,smsGateway,accountService,responseEncryptionKey='test-lifecycle-response-key',clock=Date,onSessionRevoked=()=>{}}){
  const responseCipher=cipherFor(responseEncryptionKey);
  async function withOperationLock(key,work){
    const client=await pool.connect();
    try{
      await client.query('SELECT pg_advisory_lock(hashtextextended($1,0))',[String(key)]);
      return await work();
    }finally{
      await client.query('SELECT pg_advisory_unlock(hashtextextended($1,0))',[String(key)]).catch(()=>{});
      client.release();
    }
  }
  async function assertCurrentSession(accountId,sessionVersion){
    if(sessionVersion===null)return;
    const row=(await pool.query('SELECT session_version,status,account_status FROM app_users WHERE id=$1',[accountId])).rows[0];
    if(!row||row.status!=='active'||row.account_status!=='active'||Number(row.session_version)!==Number(sessionVersion))throw new AppError(401,'SESSION_REVOKED','账号已在其他设备登录，请重新登录');
  }
  async function credential(db,accountId,lock=false){
    const row=(await db.query(`SELECT pc.*,u.status,u.session_version FROM phone_credentials pc JOIN app_users u ON u.id=pc.account_id WHERE pc.account_id=$1 ${lock?'FOR UPDATE OF pc,u':''}`,[accountId])).rows[0];
    if(!row)throw new AppError(409,'PHONE_CREDENTIAL_UNAVAILABLE','当前账号没有可用手机号凭证');
    return row;
  }
  async function sendOtp({purpose,protectedPhone,installationId,context}){
    const reservation=await otpStore.reserve({purpose,phoneHmac:protectedPhone.phoneHmac,ip:context?.ip,installationId});
    try{const sent=await smsGateway.sendCode({phone:protectedPhone.normalized,purpose});await otpStore.commit(reservation,sent.code);return sent;}catch(error){await otpStore.rollback(reservation);throw error;}
  }
  async function assertAvailable(db,protectedPhone,excludeAccountId=null){
    for(const candidate of phoneCrypto.candidates(protectedPhone.normalized)){
      const ban=(await db.query(`SELECT 1 FROM phone_banlist WHERE phone_hmac_key_version=$1 AND phone_hmac=$2`,[candidate.phoneHmacKeyVersion,candidate.phoneHmac])).rows[0];
      if(ban)throw new AppError(403,'PHONE_PERMANENTLY_BLOCKED','该手机号无法注册或换绑');
      const used=(await db.query(`SELECT account_id FROM phone_credentials WHERE phone_hmac_key_version=$1 AND phone_hmac=$2`,[candidate.phoneHmacKeyVersion,candidate.phoneHmac])).rows[0];
      if(used&&String(used.account_id)!==String(excludeAccountId))throw new AppError(409,'PHONE_ALREADY_REGISTERED','该手机号已经绑定其他账号');
    }
  }
  return {
    async requestCurrentPhoneOtp(accountId,{installation_id:installationId}={},context={}){
      if(!validInstallation(installationId))throw validation({installation_id:['安装标识无效']});
      const row=await credential(pool,accountId);
      const phone=phoneCrypto.decrypt(row.phone_ciphertext);
      const sent=await sendOtp({purpose:'phone_change_current',protectedPhone:phoneCrypto.protect(phone),installationId,context});
      return {expires_in:300,...(sent.code?{debug_code:sent.code}:{})};
    },
    async verifyCurrentPhoneOtp(accountId,{code,installation_id:installationId}={}){
      if(!validInstallation(installationId)||!/^[0-9]{6}$/.test(String(code||'')))throw new AppError(422,'OTP_INVALID','验证码不正确或已过期');
      const row=await credential(pool,accountId);
      const currentPhone=phoneCrypto.protect(phoneCrypto.decrypt(row.phone_ciphertext));
      if(!await otpStore.verify({purpose:'phone_change_current',phoneHmac:currentPhone.phoneHmac,code}))throw new AppError(422,'OTP_INVALID','验证码不正确或已过期');
      const ticket=crypto.randomBytes(48).toString('base64url');
      await pool.query(`INSERT INTO phone_change_intents(account_id,ticket_hash,installation_id,current_phone_hmac,current_phone_hmac_key_version,expires_at) VALUES($1,$2,$3,$4,$5,now()+interval '10 minutes')`,[accountId,hashOpaque(ticket),installationId,row.phone_hmac,row.phone_hmac_key_version]);
      return {change_ticket:ticket,expires_in:600};
    },
    async requestNewPhoneOtp({change_ticket:ticket,new_phone:newPhone,installation_id:installationId}={},context={},authenticatedAccountId=null){
      if(!validInstallation(installationId)||typeof ticket!=='string')throw new AppError(422,'PHONE_CHANGE_TICKET_INVALID','换绑凭证无效或已过期');
      const protectedPhone=phoneCrypto.protect(newPhone);
      const intent=(await pool.query(`SELECT * FROM phone_change_intents WHERE ticket_hash=$1 AND consumed_at IS NULL AND expires_at>now()`,[hashOpaque(ticket)])).rows[0];
      if(!intent||intent.installation_id!==installationId)throw new AppError(422,'PHONE_CHANGE_TICKET_INVALID','换绑凭证无效或已过期');
      if(authenticatedAccountId!==null&&String(intent.account_id)!==String(authenticatedAccountId))throw new AppError(403,'PHONE_CHANGE_FORBIDDEN','换绑凭证不属于当前账号');
      await assertAvailable(pool,protectedPhone,intent.account_id);
      await pool.query(`UPDATE phone_change_intents SET new_phone_hmac=$2,new_phone_hmac_key_version=$3,new_phone_ciphertext=$4,new_cipher_key_version=$5 WHERE id=$1`,[intent.id,protectedPhone.phoneHmac,String(protectedPhone.phoneHmacKeyVersion),protectedPhone.phoneCiphertext,String(protectedPhone.cipherKeyVersion)]);
      const purpose=`phone_change_new:${intent.id}`;
      const sent=await sendOtp({purpose,protectedPhone,installationId,context});
      return {expires_in:300,...(sent.code?{debug_code:sent.code}:{})};
    },
    async completePhoneChange({change_ticket:ticket,new_phone:newPhone,new_code:code,installation_id:installationId}={},idempotencyKey,authenticatedAccountId=null,authenticatedSessionVersion=null){
      if(!idempotencyKey)throw new AppError(400,'IDEMPOTENCY_KEY_REQUIRED','缺少请求标识');
      return withOperationLock(`phone-change:${hashOpaque(ticket||'')}`,async()=>{
      const protectedPhone=phoneCrypto.protect(newPhone);
      const requestHash=canonicalHash({new_phone:protectedPhone.normalized,installation_id:installationId});
      const preflight=(await pool.query(`SELECT * FROM phone_change_intents WHERE ticket_hash=$1`,[hashOpaque(ticket||'')])).rows[0];
      if(!preflight||new Date(preflight.expires_at).getTime()<clock.now()||preflight.installation_id!==installationId)throw new AppError(422,'PHONE_CHANGE_TICKET_INVALID','换绑凭证无效或已过期');
      if(authenticatedAccountId!==null&&String(preflight.account_id)!==String(authenticatedAccountId))throw new AppError(403,'PHONE_CHANGE_FORBIDDEN','换绑凭证不属于当前账号');
      if(!preflight.consumed_at)await assertCurrentSession(preflight.account_id,authenticatedSessionVersion);
      if(!preflight.consumed_at&&!await otpStore.verify({purpose:`phone_change_new:${preflight.id}`,phoneHmac:protectedPhone.phoneHmac,code}))throw new AppError(422,'OTP_INVALID','验证码不正确或已过期');
      const result=await unitOfWork.withTransaction(async(db)=>{
        const intent=(await db.query(`SELECT * FROM phone_change_intents WHERE ticket_hash=$1 FOR UPDATE`,[hashOpaque(ticket||'')])).rows[0];
        if(!intent||new Date(intent.expires_at).getTime()<clock.now()||intent.installation_id!==installationId)throw new AppError(422,'PHONE_CHANGE_TICKET_INVALID','换绑凭证无效或已过期');
        if(intent.consumed_at){if(intent.idempotency_key===idempotencyKey&&intent.request_hash===requestHash)return intent.result_response;throw new AppError(409,'IDEMPOTENCY_CONFLICT','换绑凭证已经使用或请求参数不一致');}
        if(authenticatedSessionVersion!==null){
          const account=(await db.query('SELECT session_version,status,account_status FROM app_users WHERE id=$1 FOR UPDATE',[intent.account_id])).rows[0];
          if(!account||account.status!=='active'||account.account_status!=='active'||Number(account.session_version)!==Number(authenticatedSessionVersion))throw new AppError(401,'SESSION_REVOKED','账号已在其他设备登录，请重新登录');
        }
        if(intent.new_phone_hmac!==protectedPhone.phoneHmac)throw new AppError(422,'PHONE_CHANGE_TICKET_INVALID','新手机号与已验证号码不一致');
        const current=await credential(db,intent.account_id,true);
        if(current.phone_hmac!==intent.current_phone_hmac)throw new AppError(409,'PHONE_CREDENTIAL_CHANGED','手机号已经发生变化');
        await assertAvailable(db,protectedPhone,intent.account_id);
        await db.query(`UPDATE phone_credentials SET phone_hmac=$2,phone_hmac_key_version=$3,phone_ciphertext=$4,cipher_key_version=$5,changed_at=now() WHERE account_id=$1`,[intent.account_id,protectedPhone.phoneHmac,String(protectedPhone.phoneHmacKeyVersion),protectedPhone.phoneCiphertext,String(protectedPhone.cipherKeyVersion)]);
        await db.query(`UPDATE app_users SET session_version=session_version+1,updated_at=now() WHERE id=$1`,[intent.account_id]);
        await db.query(`UPDATE refresh_sessions SET revoked_at=COALESCE(revoked_at,now()),revocation_reason=COALESCE(revocation_reason,'phone_changed') WHERE account_id=$1`,[intent.account_id]);
        await db.query(`DELETE FROM push_notification_tokens WHERE user_id=$1`,[intent.account_id]);
        const response={phone_changed:true,requires_login:true};
        await db.query(`UPDATE phone_change_intents SET consumed_at=now(),idempotency_key=$2,request_hash=$3,result_response=$4 WHERE id=$1`,[intent.id,idempotencyKey,requestHash,response]);
        await db.query(`INSERT INTO account_security_events(account_id,event_type,metadata) VALUES($1,'phone.changed','{}')`,[intent.account_id]);
        await db.query(`INSERT INTO account_outbox_events(id,account_id,event_type,payload) VALUES($1,$2,'account.phone_changed.v1','{}')`,[crypto.randomUUID(),intent.account_id]);
        return {...response,__accountId:String(intent.account_id)};
      });
      setImmediate(()=>onSessionRevoked(result.__accountId)); delete result.__accountId; return result;
      });
    },
    async requestDeletionOtp(accountId,{installation_id:installationId}={},context={}){
      if(!validInstallation(installationId))throw validation({installation_id:['安装标识无效']});
      const row=await credential(pool,accountId); const phone=phoneCrypto.decrypt(row.phone_ciphertext);
      const sent=await sendOtp({purpose:'account_deletion',protectedPhone:phoneCrypto.protect(phone),installationId,context});
      return {expires_in:300,...(sent.code?{debug_code:sent.code}:{})};
    },
    async requestDeletion(accountId,{code,installation_id:installationId}={},idempotencyKey,authenticatedSessionVersion=null){
      if(!idempotencyKey)throw new AppError(400,'IDEMPOTENCY_KEY_REQUIRED','缺少请求标识');
      if(!validInstallation(installationId))throw validation({installation_id:['安装标识无效']});
      return withOperationLock(`account-deletion:${accountId}`,async()=>{
      const requestHash=canonicalHash({installation_id:installationId});
      const existing=(await pool.query(`SELECT request_hash,encrypted_response,response_expires_at FROM deletion_requests WHERE account_id=$1 AND idempotency_key=$2`,[accountId,idempotencyKey])).rows[0];
      if(existing&&existing.request_hash!==requestHash)throw new AppError(409,'IDEMPOTENCY_CONFLICT','同一个请求标识不能用于不同参数');
      if(existing?.encrypted_response&&new Date(existing.response_expires_at).getTime()>=clock.now())return responseCipher.decrypt(existing.encrypted_response);
      if(existing)throw new AppError(409,'IDEMPOTENCY_RESPONSE_EXPIRED','原请求已成功，响应重放窗口已过期');
      await assertCurrentSession(accountId,authenticatedSessionVersion);
      const row=await credential(pool,accountId);
      const deletionPhone=phoneCrypto.protect(phoneCrypto.decrypt(row.phone_ciphertext));
      if(!await otpStore.verify({purpose:'account_deletion',phoneHmac:deletionPhone.phoneHmac,code}))throw new AppError(422,'OTP_INVALID','验证码不正确或已过期');
      const recoveryTicket=crypto.randomBytes(48).toString('base64url');
      const response=await unitOfWork.withTransaction(async(db)=>{
        const account=(await db.query(`SELECT status,account_status,session_version FROM app_users WHERE id=$1 FOR UPDATE`,[accountId])).rows[0];
        if(!account||account.status!=='active'||account.account_status!=='active')throw new AppError(409,'ACCOUNT_NOT_ACTIVE','账号当前不可申请注销');
        if(authenticatedSessionVersion!==null&&Number(account.session_version)!==Number(authenticatedSessionVersion))throw new AppError(401,'SESSION_REVOKED','账号已在其他设备登录，请重新登录');
        const generation=Number((await db.query(`SELECT COALESCE(max(deletion_generation),0)+1 generation FROM deletion_requests WHERE account_id=$1`,[accountId])).rows[0].generation);
        const inserted=(await db.query(`INSERT INTO deletion_requests(account_id,deletion_generation,request_kind,state,execute_after,idempotency_key,request_hash,recovery_ticket_hash,recovery_ticket_ciphertext,recovery_installation_id,recovery_expires_at) VALUES($1,$2,'user','scheduled',now()+interval '7 days',$3,$4,$5,$6,$7,now()+interval '7 days') RETURNING id,execute_after`,[accountId,generation,idempotencyKey,requestHash,hashOpaque(recoveryTicket),responseCipher.encrypt(recoveryTicket),installationId])).rows[0];
        const stable={status:'pending_deletion',deletion_deadline:new Date(inserted.execute_after).toISOString(),recovery_ticket:recoveryTicket};
        await db.query(`UPDATE deletion_requests SET result_response=$2,encrypted_response=$3,response_expires_at=now()+interval '5 minutes' WHERE id=$1`,[inserted.id,{status:stable.status,deletion_deadline:stable.deletion_deadline},responseCipher.encrypt(stable)]);
        await db.query(`UPDATE app_users SET status='pending_deletion',access_disabled_at=now(),session_version=session_version+1,updated_at=now() WHERE id=$1`,[accountId]);
        await db.query(`UPDATE refresh_sessions SET revoked_at=COALESCE(revoked_at,now()),revocation_reason=COALESCE(revocation_reason,'deletion_requested') WHERE account_id=$1`,[accountId]);
        await db.query('DELETE FROM push_notification_tokens WHERE user_id=$1',[accountId]);
        await db.query(`INSERT INTO account_security_events(account_id,event_type,metadata) VALUES($1,'account.deletion_requested',$2)`,[accountId,{generation}]);
        await db.query(`INSERT INTO account_outbox_events(id,account_id,event_type,payload) VALUES($1,$2,'account.deletion_requested.v1',$3)`,[crypto.randomUUID(),accountId,{generation}]);
        return stable;
      });
      setImmediate(()=>onSessionRevoked(String(accountId))); return response;
      });
    },
    async status(recoveryTicket,installationId){
      if(!validInstallation(installationId))throw new AppError(401,'RECOVERY_TICKET_INVALID','恢复凭证无效或已过期');
      const row=(await pool.query(`SELECT request_kind,state,execute_after,claimed_at FROM deletion_requests WHERE recovery_ticket_hash=$1 AND recovery_installation_id=$2 AND recovery_expires_at>now() ORDER BY id DESC LIMIT 1`,[hashOpaque(recoveryTicket||''),installationId])).rows[0];
      if(!row)throw new AppError(401,'RECOVERY_TICKET_INVALID','恢复凭证无效或已过期');
      return {status:row.request_kind==='user'&&row.state==='scheduled'?'pending_deletion':row.state,deletion_deadline:row.execute_after,recoverable:row.request_kind==='user'&&row.state==='scheduled'&&!row.claimed_at};
    },
    async requestRecoveryOtp({recovery_ticket:ticket,phone,installation_id:installationId}={},context={}){
      if(!validInstallation(installationId))throw validation({installation_id:['安装标识无效']});
      const protectedPhone=phoneCrypto.protect(phone);
      const row=(await pool.query(`SELECT dr.id,pc.phone_hmac,pc.phone_hmac_key_version FROM deletion_requests dr JOIN phone_credentials pc ON pc.account_id=dr.account_id WHERE dr.recovery_ticket_hash=$1 AND dr.recovery_installation_id=$2 AND dr.request_kind='user' AND dr.state='scheduled' AND dr.recovery_expires_at>now()`,[hashOpaque(ticket||''),installationId])).rows[0];
      if(!row||!phoneCrypto.matches(phone,row.phone_hmac_key_version,row.phone_hmac))throw new AppError(422,'RECOVERY_UNAVAILABLE','无法恢复该账号');
      const sent=await sendOtp({purpose:`deletion_recovery:${row.id}`,protectedPhone,installationId,context});
      return {expires_in:300,...(sent.code?{debug_code:sent.code}:{})};
    },
    async cancelDeletion({recovery_ticket:ticket,phone,code,installation_id:installationId}={},idempotencyKey){
      if(!idempotencyKey)throw new AppError(400,'IDEMPOTENCY_KEY_REQUIRED','缺少请求标识');
      if(!validInstallation(installationId))throw validation({installation_id:['安装标识无效']});
      return withOperationLock(`deletion-recovery:${hashOpaque(ticket||'')}`,async()=>{
      const protectedPhone=phoneCrypto.protect(phone);
      const cancelRequestHash=canonicalHash({phone:protectedPhone.normalized,installation_id:installationId});
      const preflight=(await pool.query(`SELECT dr.*,pc.phone_hmac,pc.phone_hmac_key_version FROM deletion_requests dr JOIN phone_credentials pc ON pc.account_id=dr.account_id WHERE dr.recovery_ticket_hash=$1 AND dr.recovery_installation_id=$2`,[hashOpaque(ticket||''),installationId])).rows[0];
      if(!preflight)throw new AppError(422,'RECOVERY_UNAVAILABLE','无法恢复该账号');
      if(!preflight.cancelled_at&&(!phoneCrypto.matches(phone,preflight.phone_hmac_key_version,preflight.phone_hmac)||!await otpStore.verify({purpose:`deletion_recovery:${preflight.id}`,phoneHmac:protectedPhone.phoneHmac,code})))throw new AppError(422,'OTP_INVALID','验证码不正确或已过期');
      const result=await unitOfWork.withTransaction(async(db)=>{
        const request=(await db.query(`SELECT dr.*,pc.phone_hmac,pc.phone_hmac_key_version FROM deletion_requests dr JOIN phone_credentials pc ON pc.account_id=dr.account_id WHERE dr.recovery_ticket_hash=$1 AND dr.recovery_installation_id=$2 FOR UPDATE OF dr`,[hashOpaque(ticket||''),installationId])).rows[0];
        if(!request)throw new AppError(422,'RECOVERY_UNAVAILABLE','无法恢复该账号');
        if(request.cancelled_at){
          if(request.cancel_idempotency_key!==idempotencyKey||request.cancel_request_hash!==cancelRequestHash)throw new AppError(409,'IDEMPOTENCY_CONFLICT','注销申请已经处理或请求参数不一致');
          if(!request.cancel_encrypted_response||new Date(request.cancel_response_expires_at).getTime()<clock.now())throw new AppError(409,'IDEMPOTENCY_RESPONSE_EXPIRED','账号已恢复，请重新登录');
          return responseCipher.decrypt(request.cancel_encrypted_response);
        }
        if(request.request_kind!=='user'||request.state!=='scheduled'||request.claimed_at||new Date(request.recovery_expires_at).getTime()<clock.now())throw new AppError(409,'DELETION_ALREADY_EXECUTING','账号已进入永久删除阶段，无法恢复');
        if(!phoneCrypto.matches(phone,request.phone_hmac_key_version,request.phone_hmac))throw new AppError(422,'OTP_INVALID','验证码不正确或已过期');
        const stable={restored:true,next:'authenticated'};
        await db.query(`UPDATE app_users SET status='active',access_disabled_at=NULL,updated_at=now() WHERE id=$1`,[request.account_id]);
        await db.query(`INSERT INTO account_security_events(account_id,event_type,metadata) VALUES($1,'account.deletion_cancelled',$2)`,[request.account_id,{generation:Number(request.deletion_generation)}]);
        if(!accountService?.issueSessionInTransaction)throw new Error('Account session issuer is unavailable');
        const session=await accountService.issueSessionInTransaction(db,request.account_id,installationId);
        const response={...stable,...session};
        await db.query(`UPDATE deletion_requests SET state='cancelled',cancelled_at=now(),cancel_idempotency_key=$2,cancel_request_hash=$3,cancel_result_response=$4,cancel_encrypted_response=$5,cancel_response_expires_at=now()+interval '5 minutes' WHERE id=$1`,[request.id,idempotencyKey,cancelRequestHash,stable,responseCipher.encrypt(response)]);
        return response;
      });
      setImmediate(()=>onSessionRevoked(String(result.user.id)));
      return result;
      });
    },
    async assertPhoneNotBanned(protectedPhone){return assertAvailable(pool,protectedPhone,null);},
  };
}

module.exports={createAccountLifecycleService};

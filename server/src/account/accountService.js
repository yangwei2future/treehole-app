const crypto = require('node:crypto');
const { AppError, validation } = require('../errors');
const { generateNickname } = require('../utils/nickname');
const { phoneHash } = require('../db/demo');
const { canonicalHash } = require('../utils/contracts');

const hashOpaque = (value) => crypto.createHash('sha256').update(String(value)).digest('hex');
function responseCipher(secret) {
  const key=crypto.createHash('sha256').update(String(secret)).digest();
  return {
    encrypt(value){const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,iv),body=Buffer.concat([cipher.update(JSON.stringify(value)),cipher.final()]);return Buffer.concat([iv,cipher.getAuthTag(),body]).toString('base64');},
    decrypt(value){const bytes=Buffer.from(value,'base64'),decipher=crypto.createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));decipher.setAuthTag(bytes.subarray(12,28));return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString('utf8'));},
  };
}
const userDto = (row) => ({ id:String(row.id), nickname:row.nickname, bio:row.bio, city:row.city, gender:row.gender, avatar:row.avatar_data||null, tier:row.tier, version:row.profile_version });

function createAccountService({ pool, unitOfWork, config, phoneCrypto, tokenService, otpStore, smsGateway, clock=Date, onSessionRevoked=()=>{} }) {
  const requiredVersion = config.requiredAgreementVersion;
  const replayCipher=responseCipher(config.refreshResponseKey||config.phoneEncryptionKey||config.jwtSecret);
  async function findCredential(db,phone){
    let found=null;
    for(const candidate of phoneCrypto.candidates(phone)){
      const row=(await db.query(`SELECT pc.account_id,pc.phone_hmac,pc.phone_hmac_key_version,u.status,u.account_status FROM phone_credentials pc JOIN app_users u ON u.id=pc.account_id WHERE pc.phone_hmac_key_version=$1 AND pc.phone_hmac=$2`,[candidate.phoneHmacKeyVersion,candidate.phoneHmac])).rows[0];
      if(row){
        if(found&&String(found.account_id)!==String(row.account_id))throw new AppError(409,'PHONE_CREDENTIAL_CONFLICT','手机号凭证正在迁移，请稍后重试');
        found=row;
      }
    }
    return found;
  }
  async function isBanned(db,phone){
    for(const candidate of phoneCrypto.candidates(phone))if((await db.query('SELECT 1 FROM phone_banlist WHERE phone_hmac_key_version=$1 AND phone_hmac=$2',[candidate.phoneHmacKeyVersion,candidate.phoneHmac])).rows[0])return true;
    return false;
  }

  async function sessionPayload(db, accountId) {
    const user=(await db.query('SELECT * FROM app_users WHERE id=$1',[accountId])).rows[0];
    if(!user) throw new AppError(401,'UNAUTHENTICATED','登录状态已失效，请重新登录');
    const accepted=(await db.query('SELECT agreement_version FROM agreements WHERE user_id=$1 ORDER BY accepted_at DESC LIMIT 1',[accountId])).rows[0];
    return { user:userDto(user), required_agreement_version:requiredVersion, accepted_agreement_version:accepted?.agreement_version||null };
  }

  async function issueSession(db, accountId, installationId, notify=true) {
    const state=(await db.query(`UPDATE app_users SET session_version=session_version+1,updated_at=now() WHERE id=$1 AND status='active' AND account_status='active' RETURNING session_version`,[accountId])).rows[0];
    if(!state) throw new AppError(401,'ACCOUNT_UNAVAILABLE','账号不可用');
    await db.query(`UPDATE refresh_sessions SET revoked_at=now(),revocation_reason='new_login' WHERE account_id=$1 AND revoked_at IS NULL`,[accountId]);
    await db.query(`DELETE FROM push_notification_tokens WHERE user_id=$1 AND installation_id<>$2`,[accountId,installationId]);
    const refresh=tokenService.refresh();
    await db.query(`INSERT INTO refresh_sessions(account_id,token_hash,session_version,installation_id,rolling_expires_at,absolute_expires_at) VALUES($1,$2,$3,$4,$5,$6)`,[accountId,refresh.tokenHash,state.session_version,installationId,refresh.expiresAt,refresh.absoluteExpiresAt]);
    await db.query(`INSERT INTO account_security_events(account_id,event_type,metadata) VALUES($1,'session.issued',$2)`,[accountId,{session_version:Number(state.session_version)}]);
    const result={ next:'authenticated', access_token:tokenService.access(accountId,state.session_version), refresh_token:refresh.token, expires_in:tokenService.accessTtlSeconds, ...(await sessionPayload(db,accountId)) };
    if(notify)setImmediate(()=>onSessionRevoked(String(accountId)));
    return result;
  }

  return {
    async requestOtp({ phone, installation_id:installationId }={}, context={}) {
      if(typeof installationId!=='string'||installationId.length<8||installationId.length>128) throw validation({ installation_id:['安装标识无效'] });
      const protectedPhone=phoneCrypto.protect(phone);
      const reservation=await otpStore.reserve({ purpose:'login',phoneHmac:protectedPhone.phoneHmac,ip:context.ip,installationId });
      let sent;
      try {
        sent=await smsGateway.sendCode({ phone:protectedPhone.normalized, purpose:'login' });
        await otpStore.commit(reservation,sent.code);
      } catch(error) {
        await otpStore.rollback(reservation);
        throw error;
      }
      const result={ expires_in:300 };
      if(config.developmentSmsGateway) result.debug_code=sent.code;
      return result;
    },
    async verifyOtp({ phone, code, installation_id:installationId }={}, city=null) {
      if(typeof installationId!=='string'||installationId.length<8||installationId.length>128) throw validation({ installation_id:['安装标识无效'] });
      if(!/^\d{6}$/.test(String(code||''))) throw new AppError(422,'OTP_INVALID','验证码不正确或已过期');
      const protectedPhone=phoneCrypto.protect(phone);
      if(!await otpStore.verify({ purpose:'login',phoneHmac:protectedPhone.phoneHmac,code })) throw new AppError(422,'OTP_INVALID','验证码不正确或已过期');
      return unitOfWork.withTransaction(async(db)=>{
        if(await isBanned(db,phone)) throw new AppError(403,'PHONE_PERMANENTLY_BLOCKED','该手机号无法注册或登录');
        let credential=await findCredential(db,phone);
        if(!credential){
          const local=protectedPhone.normalized.slice(3);
          const legacy=(await db.query(`SELECT id,status,account_status FROM app_users WHERE phone_hash=$1 AND phone_hash NOT LIKE 'system:%'`,[phoneHash(local)])).rows[0];
          if(legacy){
            await db.query(`INSERT INTO phone_credentials(account_id,phone_hmac,phone_hmac_key_version,phone_ciphertext,cipher_key_version) VALUES($1,$2,$3,$4,$5) ON CONFLICT(account_id) DO UPDATE SET phone_hmac=excluded.phone_hmac,phone_hmac_key_version=excluded.phone_hmac_key_version,phone_ciphertext=excluded.phone_ciphertext,cipher_key_version=excluded.cipher_key_version,changed_at=now()`,[legacy.id,protectedPhone.phoneHmac,String(protectedPhone.phoneHmacKeyVersion),protectedPhone.phoneCiphertext,String(protectedPhone.cipherKeyVersion)]);
            credential={account_id:legacy.id,status:legacy.status,account_status:legacy.account_status};
          }
        }
        if(credential) {
          if(credential.phone_hmac_key_version!==String(protectedPhone.phoneHmacKeyVersion)){
            await db.query(`UPDATE phone_credentials SET phone_hmac=$2,phone_hmac_key_version=$3,phone_ciphertext=$4,cipher_key_version=$5,changed_at=now() WHERE account_id=$1`,[credential.account_id,protectedPhone.phoneHmac,String(protectedPhone.phoneHmacKeyVersion),protectedPhone.phoneCiphertext,String(protectedPhone.cipherKeyVersion)]);
          }
          if(credential.status==='pending_deletion'){
            const deletion=(await db.query(`SELECT * FROM deletion_requests WHERE account_id=$1 AND state='scheduled' AND recovery_expires_at>now() FOR UPDATE`,[credential.account_id])).rows[0];
            if(!deletion)throw new AppError(401,'ACCOUNT_UNAVAILABLE','账号不可用');
            let ticket;
            if(deletion.recovery_installation_id===installationId&&deletion.recovery_ticket_ciphertext){
              ticket=replayCipher.decrypt(deletion.recovery_ticket_ciphertext);
            }else{
              ticket=crypto.randomBytes(48).toString('base64url');
              await db.query(`UPDATE deletion_requests SET recovery_ticket_hash=$2,recovery_ticket_ciphertext=$3,recovery_installation_id=$4 WHERE id=$1`,[deletion.id,hashOpaque(ticket),replayCipher.encrypt(ticket),installationId]);
            }
            return {next:'pending_deletion',status:'pending_deletion',recovery_ticket:ticket,deletion_deadline:deletion.execute_after};
          }
          if(credential.status!=='active'||credential.account_status!=='active') throw new AppError(401,'ACCOUNT_UNAVAILABLE','账号不可用');
          return issueSession(db,credential.account_id,installationId);
        }
        const ticket=crypto.randomBytes(48).toString('base64url');
        await db.query(`INSERT INTO registration_intents(ticket_hash,phone_hmac,phone_hmac_key_version,phone_ciphertext,cipher_key_version,installation_id,expires_at) VALUES($1,$2,$3,$4,$5,$6,now()+interval '10 minutes')`,[hashOpaque(ticket),protectedPhone.phoneHmac,String(protectedPhone.phoneHmacKeyVersion),protectedPhone.phoneCiphertext,String(protectedPhone.cipherKeyVersion),installationId]);
        return { next:'registration',registration_ticket:ticket,expires_in:600 };
      });
    },
    async completeRegistration(body={}, idempotencyKey, city=null) {
      if(!idempotencyKey) throw new AppError(400,'IDEMPOTENCY_KEY_REQUIRED','缺少请求标识');
      const { registration_ticket:ticket, installation_id:installationId }=body;
      if(typeof ticket!=='string'||ticket.length<32) throw new AppError(422,'REGISTRATION_TICKET_INVALID','注册凭证无效或已过期');
      if(body.age_18!==true) throw validation({ age_18:['仅限已满18周岁的用户'] });
      for(const field of ['user_agreement_version','privacy_policy_version','community_guidelines_version']) if(body[field]!==requiredVersion) throw new AppError(409,'AGREEMENT_VERSION_CHANGED','协议已更新，请重新确认');
      const requestHash=canonicalHash({installation_id:installationId,age_18:body.age_18,user_agreement_version:body.user_agreement_version,privacy_policy_version:body.privacy_policy_version,community_guidelines_version:body.community_guidelines_version});
      return unitOfWork.withTransaction(async(db)=>{
        const intent=(await db.query(`SELECT * FROM registration_intents WHERE ticket_hash=$1 FOR UPDATE`,[hashOpaque(ticket)])).rows[0];
        if(!intent||new Date(intent.expires_at).getTime()<clock.now()) throw new AppError(422,'REGISTRATION_TICKET_INVALID','注册凭证无效或已过期');
        if(intent.consumed_at){
          if(intent.completion_idempotency_key!==idempotencyKey||intent.completion_request_hash!==requestHash) throw new AppError(409,'IDEMPOTENCY_CONFLICT','同一个注册凭证不能用于不同请求');
          if(!intent.encrypted_response||new Date(intent.response_expires_at).getTime()<clock.now()) throw new AppError(422,'REGISTRATION_TICKET_INVALID','注册凭证已使用');
          return replayCipher.decrypt(intent.encrypted_response);
        }
        if(intent.installation_id!==installationId) throw new AppError(422,'REGISTRATION_TICKET_INVALID','注册凭证无效或已过期');
        const intentPhone=phoneCrypto.decrypt(intent.phone_ciphertext);
        const duplicate=await findCredential(db,intentPhone);
        if(duplicate) throw new AppError(409,'PHONE_ALREADY_REGISTERED','该手机号已经注册，请重新登录');
        if(await isBanned(db,intentPhone)) throw new AppError(403,'PHONE_PERMANENTLY_BLOCKED','该手机号无法注册或登录');
        const user=(await db.query(`INSERT INTO app_users(phone_hash,nickname,city,city_checked_at) VALUES($1,$2,$3,now()) RETURNING id`,[`credential:${crypto.randomUUID()}`,generateNickname(),city])).rows[0];
        await db.query(`INSERT INTO phone_credentials(account_id,phone_hmac,phone_hmac_key_version,phone_ciphertext,cipher_key_version) VALUES($1,$2,$3,$4,$5)`,[user.id,intent.phone_hmac,intent.phone_hmac_key_version,intent.phone_ciphertext,intent.cipher_key_version]);
        await db.query(`INSERT INTO coin_ledger_v2(user_id,event_type,event_key,amount,wallet_type) VALUES($1,'signup','receive:initial',15,'receive'),($1,'signup','publish:initial',15,'publish')`,[user.id]);
        await db.query(`INSERT INTO agreements(user_id,agreement_version) VALUES($1,$2) ON CONFLICT DO NOTHING`,[user.id,requiredVersion]);
        const consents=[['age_18','self-declaration-v1'],['user_agreement',requiredVersion],['privacy_policy',requiredVersion],['community_guidelines',requiredVersion]];
        for(const [type,version] of consents) await db.query(`INSERT INTO consent_acceptances(account_id,consent_type,version,source) VALUES($1,$2,$3,'registration') ON CONFLICT DO NOTHING`,[user.id,type,version]);
        const response=await issueSession(db,user.id,installationId);
        await db.query(`UPDATE registration_intents SET consumed_at=now(),created_account_id=$2,completion_idempotency_key=$3,completion_request_hash=$4,encrypted_response=$5,response_expires_at=now()+interval '5 minutes' WHERE id=$1`,[intent.id,user.id,idempotencyKey,requestHash,replayCipher.encrypt(response)]);
        await db.query(`INSERT INTO account_security_events(account_id,event_type,metadata) VALUES($1,'account.registered',$2)`,[user.id,{consent_version:requiredVersion}]);
        return response;
      });
    },
    async refresh({ refresh_token:refreshToken, refresh_request_id:requestId }={}) {
      if(typeof refreshToken!=='string'||typeof requestId!=='string'||requestId.length<8) throw new AppError(401,'UNAUTHENTICATED','登录状态已失效，请重新登录');
      const outcome=await unitOfWork.withTransaction(async(db)=>{
        const row=(await db.query(`SELECT * FROM refresh_sessions WHERE token_hash=$1 FOR UPDATE`,[tokenService.hashToken(refreshToken)])).rows[0];
        if(!row) throw new AppError(401,'UNAUTHENTICATED','登录状态已失效，请重新登录');
        if(row.revoked_at){
          if(row.revocation_reason==='rotated'&&row.rotation_request_id===requestId&&row.encrypted_response&&new Date(row.response_expires_at).getTime()>=clock.now()) return replayCipher.decrypt(row.encrypted_response);
          await db.query(`UPDATE app_users SET session_version=session_version+1,updated_at=now() WHERE id=$1`,[row.account_id]);
          await db.query(`UPDATE refresh_sessions SET revoked_at=COALESCE(revoked_at,now()),revocation_reason=COALESCE(revocation_reason,'refresh_replay') WHERE account_id=$1`,[row.account_id]);
          await db.query(`INSERT INTO account_security_events(account_id,event_type,metadata) VALUES($1,'refresh.replay_detected',$2)`,[row.account_id,{session_version:Number(row.session_version)}]);
          return { __sessionRevoked:true };
        }
        const now=clock.now();
        if(new Date(row.rolling_expires_at).getTime()<now||new Date(row.absolute_expires_at).getTime()<now) throw new AppError(401,'UNAUTHENTICATED','登录状态已失效，请重新登录');
        const account=(await db.query(`SELECT session_version,status,account_status FROM app_users WHERE id=$1 FOR UPDATE`,[row.account_id])).rows[0];
        if(!account||account.status!=='active'||account.account_status!=='active'||Number(account.session_version)!==Number(row.session_version)) throw new AppError(401,'SESSION_REVOKED','账号已在其他设备登录，请重新登录');
        const next=tokenService.refresh(row.absolute_expires_at);
        const response={ access_token:tokenService.access(row.account_id,row.session_version),refresh_token:next.token,expires_in:tokenService.accessTtlSeconds,...(await sessionPayload(db,row.account_id)) };
        await db.query(`UPDATE refresh_sessions SET revoked_at=now(),revocation_reason='rotated',last_rotated_at=now(),rotation_request_id=$2,encrypted_response=$3,response_expires_at=now()+interval '60 seconds' WHERE id=$1`,[row.id,requestId,replayCipher.encrypt(response)]);
        await db.query(`INSERT INTO refresh_sessions(account_id,token_hash,session_version,installation_id,rolling_expires_at,absolute_expires_at) VALUES($1,$2,$3,$4,$5,$6)`,[row.account_id,next.tokenHash,row.session_version,row.installation_id,next.expiresAt,next.absoluteExpiresAt]);
        return response;
      });
      if(outcome.__sessionRevoked) throw new AppError(401,'SESSION_REVOKED','账号已在其他设备登录，请重新登录');
      return outcome;
    },
    async logout(accountId) {
      await unitOfWork.withTransaction(async(db)=>{
        await db.query(`UPDATE app_users SET session_version=session_version+1,updated_at=now() WHERE id=$1`,[accountId]);
        await db.query(`UPDATE refresh_sessions SET revoked_at=COALESCE(revoked_at,now()),revocation_reason=COALESCE(revocation_reason,'logout') WHERE account_id=$1`,[accountId]);
        await db.query(`DELETE FROM push_notification_tokens WHERE user_id=$1`,[accountId]);
        await db.query(`INSERT INTO account_security_events(account_id,event_type,metadata) VALUES($1,'session.logged_out','{}')`,[accountId]);
      });
      setImmediate(()=>onSessionRevoked(String(accountId)));
      return { logged_out:true };
    },
    async issueSessionInTransaction(db,accountId,installationId){return issueSession(db,accountId,installationId,false);},
    async issueSessionForAccount(accountId,installationId){return unitOfWork.withTransaction((db)=>issueSession(db,accountId,installationId));},
  };
}

module.exports={ createAccountService };

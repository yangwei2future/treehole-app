const crypto=require('node:crypto');

function createDeletionWorker({pool,unitOfWork,ledger,avatarStore=null,onSessionRevoked=()=>{},leaseMs=60_000,workerId=crypto.randomUUID()}){
  const selectWithPhone=`SELECT dr.*,pc.phone_hmac,pc.phone_hmac_key_version FROM deletion_requests dr LEFT JOIN phone_credentials pc ON pc.account_id=dr.account_id`;

  async function claimDue(){
    return unitOfWork.withTransaction(async(db)=>{
      const row=(await db.query(`${selectWithPhone}
        WHERE ((dr.state='scheduled' AND dr.execute_after<=now() AND dr.next_attempt_at<=now()) OR (dr.state='executing' AND dr.lease_expires_at<=now()))
        ORDER BY COALESCE(dr.next_attempt_at,dr.execute_after),dr.execute_after,dr.id FOR UPDATE OF dr SKIP LOCKED LIMIT 1`)).rows[0];
      if(!row)return null;
      const claimed=(await db.query(`UPDATE deletion_requests SET state='executing',claimed_at=COALESCE(claimed_at,now()),lease_owner=$2,lease_expires_at=now()+($3::int*interval '1 millisecond'),failure_code=NULL WHERE id=$1 RETURNING *`,[row.id,workerId,leaseMs])).rows[0];
      return {...row,...claimed};
    });
  }

  async function claimRequest(id){
    return unitOfWork.withTransaction(async(db)=>{
      const row=(await db.query(`${selectWithPhone} WHERE dr.id=$1 FOR UPDATE OF dr`,[id])).rows[0];
      if(!row)return null;
      if(row.state==='completed')return row;
      if(row.state==='executing'&&row.lease_expires_at&&new Date(row.lease_expires_at).getTime()>Date.now()&&row.lease_owner!==workerId)throw new Error('DELETION_LEASE_HELD');
      if(!['scheduled','executing'].includes(row.state))throw new Error('DELETION_NOT_EXECUTABLE');
      const claimed=(await db.query(`UPDATE deletion_requests SET state='executing',claimed_at=COALESCE(claimed_at,now()),lease_owner=$2,lease_expires_at=now()+($3::int*interval '1 millisecond'),failure_code=NULL WHERE id=$1 RETURNING *`,[id,workerId,leaseMs])).rows[0];
      return {...row,...claimed};
    });
  }

  async function purge(request){
    if(request.state!=='executing'||request.lease_owner!==workerId)throw new Error('DELETION_LEASE_REQUIRED');
    const commandId=request.ledger_command_id||crypto.createHash('sha256').update(`${request.account_id}:${request.deletion_generation}`).digest('hex');
    const confirmation=request.ledger_confirmed_at?{commandId:request.ledger_command_id,confirmedAt:request.ledger_confirmed_at,replayed:true}:await ledger.append({command_id:commandId,account_id:request.account_id,deletion_generation:request.deletion_generation,request_kind:request.request_kind,requested_at:request.requested_at,phone_ban_hmac:request.request_kind==='admin'?request.phone_hmac:null,phone_ban_hmac_key_version:request.request_kind==='admin'?request.phone_hmac_key_version:null});
    let avatar=null;
    await unitOfWork.withTransaction(async(db)=>{
      const locked=(await db.query(`SELECT * FROM deletion_requests WHERE id=$1 FOR UPDATE`,[request.id])).rows[0];
      if(!locked||locked.state==='completed')return;
      if(locked.state!=='executing'||locked.lease_owner!==workerId||new Date(locked.lease_expires_at).getTime()<=Date.now())throw new Error('DELETION_LEASE_LOST');
      const account=(await db.query(`SELECT avatar_data,deleted_at FROM app_users WHERE id=$1 FOR UPDATE`,[request.account_id])).rows[0];
      avatar=locked.avatar_cleanup_path||account?.avatar_data||null;
      if(request.request_kind==='admin'&&request.phone_hmac)await db.query(`INSERT INTO phone_banlist(phone_hmac_key_version,phone_hmac,deletion_request_id,rule_code) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING`,[request.phone_hmac_key_version,request.phone_hmac,request.id,request.admin_rule_code||'ADMIN_DELETE']);
      await db.query(`UPDATE conversations_v2 c SET permanently_read_only=true WHERE EXISTS(SELECT 1 FROM conversation_members cm WHERE cm.conversation_id=c.id AND cm.user_id=$1)`,[request.account_id]);
      await db.query(`UPDATE posts_v2 p SET content_state='removed' WHERE p.author_id=$1 AND NOT EXISTS(SELECT 1 FROM invitations i JOIN conversations_v2 c ON c.invitation_id=i.id WHERE i.post_id=p.id)`,[request.account_id]);
      await db.query(`DELETE FROM invitations i WHERE (i.inviter_id=$1 OR i.post_author_id=$1) AND NOT EXISTS(SELECT 1 FROM conversations_v2 c WHERE c.invitation_id=i.id)`,[request.account_id]);
      await db.query(`DELETE FROM posts_v2 p WHERE p.author_id=$1 AND NOT EXISTS(SELECT 1 FROM invitations i JOIN conversations_v2 c ON c.invitation_id=i.id WHERE i.post_id=p.id)`,[request.account_id]);
      await db.query(`DELETE FROM phone_change_intents WHERE account_id=$1`,[request.account_id]);
      await db.query(`DELETE FROM registration_intents WHERE created_account_id=$1 OR (created_account_id IS NULL AND phone_hmac=$2)`,[request.account_id,request.phone_hmac||'']);
      await db.query(`DELETE FROM refresh_sessions WHERE account_id=$1`,[request.account_id]);
      await db.query(`DELETE FROM push_notification_tokens WHERE user_id=$1`,[request.account_id]);
      await db.query(`DELETE FROM phone_credentials WHERE account_id=$1`,[request.account_id]);
      const balances=(await db.query(`SELECT wallet_type,COALESCE(sum(amount),0)::int balance FROM coin_ledger_v2 WHERE user_id=$1 GROUP BY wallet_type`,[request.account_id])).rows;
      for(const balance of balances)if(Number(balance.balance)!==0)await db.query(`INSERT INTO coin_ledger_v2(user_id,event_type,event_key,amount,wallet_type) VALUES($1,'account_deleted',$2,$3,$4) ON CONFLICT DO NOTHING`,[request.account_id,`deletion:${request.deletion_generation}:${balance.wallet_type}`,-Number(balance.balance),balance.wallet_type]);
      if(!account?.deleted_at){
        await db.query(`UPDATE app_users SET status='deleted',account_status='suspended',session_version=session_version+1,access_disabled_at=COALESCE(access_disabled_at,now()),deleted_at=now(),phone_hash=$2,nickname='已注销用户',bio='',city=NULL,gender=NULL,avatar_data=NULL,profile_version=profile_version+1,updated_at=now() WHERE id=$1`,[request.account_id,`deleted:${request.account_id}:${request.deletion_generation}`]);
        await db.query(`INSERT INTO account_outbox_events(id,account_id,event_type,payload) VALUES($1,$2,'account.deleted.v1',$3)`,[crypto.randomUUID(),request.account_id,{generation:Number(request.deletion_generation),kind:request.request_kind}]);
        await db.query(`INSERT INTO account_security_events(account_id,event_type,metadata) VALUES($1,'account.deleted',$2)`,[request.account_id,{generation:Number(request.deletion_generation),kind:request.request_kind}]);
      }
      await db.query(`UPDATE deletion_requests SET ledger_command_id=$2,ledger_confirmed_at=COALESCE(ledger_confirmed_at,$3),completed_at=COALESCE(completed_at,now()),avatar_cleanup_path=COALESCE(avatar_cleanup_path,$4),failure_code=NULL WHERE id=$1`,[request.id,confirmation.commandId,confirmation.confirmedAt,avatar]);
    });
    if(avatar&&avatarStore?.remove)await avatarStore.remove(avatar);
    await unitOfWork.withTransaction(async(db)=>{
      const result=await db.query(`UPDATE deletion_requests SET state='completed',purge_completed_at=now(),avatar_cleanup_path=NULL,failure_code=NULL,lease_owner=NULL,lease_expires_at=NULL WHERE id=$1 AND state='executing' AND lease_owner=$2`,[request.id,workerId]);
      if(result.rowCount!==1)throw new Error('DELETION_LEASE_LOST');
      await db.query(`UPDATE app_users SET purge_completed_at=now(),updated_at=now() WHERE id=$1 AND status='deleted'`,[request.account_id]);
    });
    setImmediate(()=>onSessionRevoked(String(request.account_id)));
    return{account_id:String(request.account_id),state:'completed',deletion_generation:Number(request.deletion_generation)};
  }

  async function recordFailure(request,error){
    const attempt=Number(request.attempt_count||0)+1,delaySeconds=Math.min(3600,Math.max(1,2**Math.min(attempt,12)));
    await pool.query(`UPDATE deletion_requests SET state='scheduled',attempt_count=$2,next_attempt_at=now()+($3::int*interval '1 second'),failure_code=$4,lease_owner=NULL,lease_expires_at=NULL WHERE id=$1 AND state='executing' AND lease_owner=$5`,[request.id,attempt,delaySeconds,String(error.code||error.message||'DELETION_FAILED').slice(0,100),workerId]);
  }
  async function runClaimed(request){if(!request)return null;if(request.state==='completed')return{account_id:String(request.account_id),state:'completed',deletion_generation:Number(request.deletion_generation)};try{return await purge(request);}catch(error){await recordFailure(request,error).catch(()=>{});throw error;}}
  async function runOnce(){return runClaimed(await claimDue());}
  async function runRequest(id){
    const request=(await pool.query(`${selectWithPhone} WHERE dr.id=$1`,[id])).rows[0];
    if(!request)return null;
    if(request.state==='completed')return{account_id:String(request.account_id),state:'completed',deletion_generation:Number(request.deletion_generation)};
    if(request.state!=='executing'||request.lease_owner!==workerId)throw new Error('DELETION_LEASE_REQUIRED');
    return runClaimed(request);
  }
  return{claimDue,claimRequest,purge,runOnce,runRequest,workerId};
}

module.exports={createDeletionWorker};

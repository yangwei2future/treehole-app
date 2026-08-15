const crypto=require('node:crypto');
const express=require('express');
const jwt=require('jsonwebtoken');
const {AppError,validation}=require('../errors');

function createAdminDeletionRouter({pool,config,deletionWorker}){
  const router=express.Router();
  router.use((req,_res,next)=>{
    try{
      if(!config.adminDeletionSessionSecret)return next(new AppError(503,'ADMIN_DELETION_DISABLED','管理员删除能力尚未配置'));
      const header=req.get('Authorization')||'';if(!header.startsWith('Bearer '))throw new Error('missing');
      const session=jwt.verify(header.slice(7),config.adminDeletionSessionSecret,{algorithms:['HS256'],issuer:'treehole-admin',audience:'treehole-admin-api'});
      if(session.typ!=='admin_session'||typeof session.sub!=='string'||session.sub.length>100)throw new Error('claims');
      const permissions=Array.isArray(session.permissions)?session.permissions:[];
      if(!permissions.includes('account:delete'))return next(new AppError(403,'ADMIN_PERMISSION_DENIED','管理员没有账号删除权限'));
      if(!Number.isFinite(Number(session.auth_time))||Date.now()/1000-Number(session.auth_time)>5*60)return next(new AppError(401,'ADMIN_REAUTHENTICATION_REQUIRED','请重新验证管理员身份'));
      req.adminActor=session.sub;return next();
    }catch(error){return next(error instanceof AppError?error:new AppError(401,'ADMIN_UNAUTHENTICATED','管理员删除会话无效'));}
  });
  router.post('/',async(req,res,next)=>{
    try{
      const idempotencyKey=String(req.get('Idempotency-Key')||'');
      if(!idempotencyKey)throw new AppError(400,'IDEMPOTENCY_KEY_REQUIRED','缺少请求标识');
      const target=String(req.body.target_account_id||''),confirm=String(req.body.confirm_account_id||''),rule=String(req.body.rule_code||'').trim();
      if(!/^\d+$/.test(target)||target!==confirm)throw validation({confirm_account_id:['请准确确认目标账号']});
      if(!/^[A-Z0-9_]{3,64}$/.test(rule))throw validation({rule_code:['规则代码格式无效']});
      const requestHash=crypto.createHash('sha256').update(JSON.stringify({target_account_id:target,confirm_account_id:confirm,rule_code:rule})).digest('hex');
      const existing=(await pool.query(`SELECT dr.id,dr.state,dr.deletion_generation,a.request_hash FROM admin_deletion_audit a JOIN deletion_requests dr ON dr.id=a.deletion_request_id WHERE a.request_id=$1`,[idempotencyKey])).rows[0];
      if(existing){if(existing.request_hash!==requestHash)throw new AppError(409,'IDEMPOTENCY_CONFLICT','同一请求标识不能用于不同删除参数');if(existing.state!=='completed'){await deletionWorker.claimRequest(existing.id);await deletionWorker.runRequest(existing.id);}return res.json({code:0,data:{deleted:true,deletion_generation:Number(existing.deletion_generation)}});}
      const client=await pool.connect();let request;
      try{
        await client.query('BEGIN');
        const account=(await client.query(`SELECT status FROM app_users WHERE id=$1 FOR UPDATE`,[target])).rows[0];
        if(!account)throw new AppError(404,'NOT_FOUND','目标账号不存在');
        const open=(await client.query(`SELECT * FROM deletion_requests WHERE account_id=$1 AND state IN ('scheduled','executing') FOR UPDATE`,[target])).rows[0];
        if(open){
          if(open.state==='executing'&&open.ledger_confirmed_at)throw new AppError(409,'DELETION_ALREADY_EXECUTING','账号已进入不可变的永久删除阶段');
          if(open.state==='executing'&&open.lease_expires_at&&new Date(open.lease_expires_at).getTime()>Date.now())throw new AppError(409,'DELETION_ALREADY_EXECUTING','删除任务正在执行，请稍后重试');
          request=(await client.query(`UPDATE deletion_requests SET request_kind='admin',state='scheduled',execute_after=now(),next_attempt_at=now(),idempotency_key=$2,request_hash=$3,result_response=$4,encrypted_response=NULL,response_expires_at=NULL,recovery_ticket_hash=NULL,recovery_ticket_ciphertext=NULL,recovery_installation_id=NULL,recovery_expires_at=NULL,admin_actor=$5,admin_rule_code=$6,lease_owner=NULL,lease_expires_at=NULL,failure_code=NULL WHERE id=$1 RETURNING id,deletion_generation`,[open.id,idempotencyKey,requestHash,{deleted:true,deletion_generation:Number(open.deletion_generation)},req.adminActor,rule])).rows[0];
        }else{
          const generation=Number((await client.query(`SELECT COALESCE(max(deletion_generation),0)+1 generation FROM deletion_requests WHERE account_id=$1`,[target])).rows[0].generation);
          request=(await client.query(`INSERT INTO deletion_requests(account_id,deletion_generation,request_kind,state,execute_after,next_attempt_at,idempotency_key,request_hash,result_response,admin_actor,admin_rule_code) VALUES($1,$2,'admin','scheduled',now(),now(),$3,$4,$5,$6,$7) RETURNING id,deletion_generation`,[target,generation,idempotencyKey,requestHash,{deleted:true,deletion_generation:generation},req.adminActor,rule])).rows[0];
        }
        await client.query(`INSERT INTO admin_deletion_audit(admin_actor,target_account_id,rule_code,request_id,request_hash,deletion_request_id) VALUES($1,$2,$3,$4,$5,$6)`,[req.adminActor,target,rule,idempotencyKey,requestHash,request.id]);
        await client.query('COMMIT');
      }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
      await deletionWorker.claimRequest(request.id);
      await deletionWorker.runRequest(request.id);
      return res.json({code:0,data:{deleted:true,deletion_generation:Number(request.deletion_generation)}});
    }catch(error){return next(error);}
  });
  return router;
}

module.exports={createAdminDeletionRouter};

const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { AppError, conflict, validation } = require('../errors');
const { canonicalHash, encodeCursor, decodeCursor, guardedText, nicknameText, normalizeText, redactReportSnapshot } = require('../utils/contracts');
const { generateNickname } = require('../utils/nickname');
const { phoneHash } = require('../db/demo');

const iso = (value) => new Date(value).toISOString();
const userDto = (row) => ({ id:String(row.id), nickname:row.nickname, bio:row.bio, city:row.city, gender:row.gender, avatar:row.avatar_data||null, tier:row.tier, version:row.profile_version });
const postDto = (row, userId) => ({ id:String(row.id), topic:row.topic, response_preference:row.response_preference, text:row.body, author_nickname:row.author_nickname||'匿名旅人', author_avatar:row.author_avatar||null, author_city:row.author_city||null, max_responses:row.max_responses, occupied:Number(row.occupied || 0), remaining:Math.max(0,row.max_responses-Number(row.occupied||0)), is_author:String(row.author_id)===String(userId), created_at:iso(row.created_at) });
const blindPostDto = (row, userId) => { const post=postDto(row,userId); return { id:post.id, max_responses:post.max_responses, occupied:post.occupied, remaining:post.remaining, is_author:post.is_author, created_at:post.created_at }; };
const invitationDto = (row, userId) => ({ id:String(row.id), post_id:String(row.post_id), first_message:row.first_message, post_summary:(row.post_body||'').slice(0,80), status:row.status, role:String(row.inviter_id)===String(userId)?'inviter':'author', expires_at:iso(row.expires_at), created_at:iso(row.created_at), conversation_id:row.conversation_id?String(row.conversation_id):null });
const conversationDto = (row) => ({ id:String(row.id), invitation_id:String(row.invitation_id), post_id:String(row.post_id), nickname:row.nickname||'匿名旅人', avatar:row.avatar_data||null, city:row.city||null, system:row.phone_hash==='system:community-guidelines-assistant', post_summary:(row.post_body||'').slice(0,80), read_only:row.permanently_read_only, last_message:row.last_message_type==='image'?'[图片]':(row.last_message||''), last_message_at:iso(row.last_message_at), unread_count:Number(row.unread_count||0) });
const messageDto = (row) => ({ id:String(row.id), sender_id:String(row.sender_id), type:row.message_type||'text', text:row.message_type==='image'?'':row.body, media_url:row.media_url||null, created_at:iso(row.created_at) });
const COMMUNITY_ASSISTANT_HASH = 'system:community-guidelines-assistant';
const reportAcknowledgement = (nickname) => `我们已经收到你对「${nickname}」的举报，并已自动为你屏蔽该账号。如果举报内容核实属实，社区会按照规范进行处理。感谢你帮助维护社区安全。`;

function restoreIdempotentError(result) {
  const stored = result?.__idempotent_error;
  if (stored) throw new AppError(stored.status, stored.code, stored.message, stored.fieldErrors);
  return result;
}

async function idempotent(db, actorId, operation, key, body, command, responseStatus = 200) {
  const hash = canonicalHash(body);
  await db.query(`DELETE FROM idempotency_keys WHERE actor_id=$1 AND operation=$2 AND key=$3 AND created_at < now() - interval '24 hours'`, [actorId, operation, key]);
  const claim = await db.query(`INSERT INTO idempotency_keys(actor_id,operation,key,request_hash) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING key`, [actorId, operation, key, hash]);
  if (!claim.rows[0]) {
    const prior = await db.query('SELECT request_hash,response_status,response_body FROM idempotency_keys WHERE actor_id=$1 AND operation=$2 AND key=$3', [actorId, operation, key]);
    if (!prior.rows[0] || prior.rows[0].request_hash !== hash) throw conflict('IDEMPOTENCY_CONFLICT', '同一个请求标识不能用于不同内容');
    if (!prior.rows[0].response_body) throw conflict('REQUEST_IN_PROGRESS', '请求正在处理中');
    return prior.rows[0].response_body;
  }
  let response;
  await db.query('SAVEPOINT idempotent_command');
  try {
    response = await command();
    if (response?.__idempotent_error) responseStatus = response.__idempotent_error.status;
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    await db.query('ROLLBACK TO SAVEPOINT idempotent_command');
    response = { __idempotent_error:{ status:error.status, code:error.code, message:error.message, fieldErrors:error.fieldErrors } };
    responseStatus = error.status;
  }
  await db.query('RELEASE SAVEPOINT idempotent_command');
  await db.query('UPDATE idempotency_keys SET response_status=$4,response_body=$5 WHERE actor_id=$1 AND operation=$2 AND key=$3', [actorId, operation, key, responseStatus, response]);
  return response;
}

function createServices({ pool, unitOfWork, repos, config, clock = Date, avatarStore = null, messageImageStore = null, developmentOtp = null }) {
  async function lockUsers(db, ids) {
    const ordered = [...new Set(ids.map(Number))].sort((a, b) => a - b);
    for (const id of ordered) await repos.userById(db, id, true);
  }

  async function applyBlock(db, userId, blockedId, active) {
    await lockUsers(db,[userId,blockedId]);
    await db.query(`INSERT INTO blocks(blocker_id,blocked_id,active) VALUES($1,$2,$3) ON CONFLICT(blocker_id,blocked_id) DO UPDATE SET active=excluded.active,updated_at=now()`, [userId,blockedId,active]);
    if (active) {
      const pending = await db.query(`UPDATE invitations SET status='blocked',updated_at=now() WHERE status='pending' AND ((inviter_id=$1 AND post_author_id=$2) OR (inviter_id=$2 AND post_author_id=$1)) RETURNING id,inviter_id`, [userId,blockedId]);
      await db.query(`UPDATE conversations_v2 c SET permanently_read_only=true WHERE EXISTS(SELECT 1 FROM conversation_members a JOIN conversation_members b ON b.conversation_id=a.conversation_id WHERE a.conversation_id=c.id AND a.user_id=$1 AND b.user_id=$2)`, [userId,blockedId]);
    }
    return { blocked_user_id:String(blockedId), active };
  }

  async function reconcileTargetPost(db, postId, viewerId, extraUserIds = []) {
    const observed = await repos.scopedPostAnchor(db,postId,viewerId);
    const due = await db.query(`SELECT id,inviter_id FROM invitations WHERE post_id=$1 AND status='pending' AND expires_at<=$2 ORDER BY id`,[postId,new Date(clock.now())]);
    await lockUsers(db,[observed.author_id,...extraUserIds,...due.rows.map((row)=>row.inviter_id)]);
    const post = await repos.scopedPostAnchor(db,postId,viewerId,true);
    for (const candidate of due.rows) {
      const locked = await db.query(`SELECT id,inviter_id FROM invitations WHERE id=$1 AND status='pending' AND expires_at<=$2 FOR UPDATE`,[candidate.id,new Date(clock.now())]);
      if (!locked.rows[0]) continue;
      await db.query(`UPDATE invitations SET status='expired',updated_at=now() WHERE id=$1`,[candidate.id]);
    }
    return post;
  }

  async function sendReportAcknowledgement(db, userId, targetNickname) {
    const assistant = (await db.query('SELECT id FROM app_users WHERE phone_hash=$1', [COMMUNITY_ASSISTANT_HASH])).rows[0];
    if (!assistant) throw new AppError(503, 'COMMUNITY_ASSISTANT_UNAVAILABLE', '社区规范助手暂时不可用');
    let conversation = (await db.query(
      `SELECT c.id
         FROM conversations_v2 c
         JOIN conversation_members reporter ON reporter.conversation_id=c.id AND reporter.user_id=$1
         JOIN conversation_members helper ON helper.conversation_id=c.id AND helper.user_id=$2
        WHERE c.permanently_read_only=false
        ORDER BY c.id
        LIMIT 1`,
      [userId,assistant.id],
    )).rows[0];
    if (!conversation) {
      const post = (await db.query(`SELECT id FROM posts_v2 WHERE author_id=$1 AND body='社区规范通知' ORDER BY id LIMIT 1`, [assistant.id])).rows[0];
      if (!post) throw new AppError(503, 'COMMUNITY_ASSISTANT_UNAVAILABLE', '社区规范助手暂时不可用');
      const invitation = (await db.query(
        `INSERT INTO invitations(post_id,inviter_id,post_author_id,first_message,status,expires_at)
         VALUES($1,$2,$3,'举报回执','accepted',now()) RETURNING id`,
        [post.id,userId,assistant.id],
      )).rows[0];
      conversation = (await db.query('INSERT INTO conversations_v2(invitation_id,permanently_read_only) VALUES($1,false) RETURNING id', [invitation.id])).rows[0];
      await db.query('INSERT INTO conversation_members(conversation_id,user_id) VALUES($1,$2),($1,$3)', [conversation.id,userId,assistant.id]);
    }
    const message = (await db.query(
      `INSERT INTO messages_v2(conversation_id,sender_id,body)
       VALUES($1,$2,$3) RETURNING id,sender_id,body,message_type,media_url,created_at`,
      [conversation.id,assistant.id,reportAcknowledgement(targetNickname)],
    )).rows[0];
    await db.query('UPDATE conversations_v2 SET last_message_at=$2,permanently_read_only=true WHERE id=$1', [conversation.id,message.created_at]);
    return { conversation_id:String(conversation.id), message:messageDto(message) };
  }

  return {
    async requestLoginCode({ phone } = {}) {
      if (!config.demoMode || !developmentOtp) throw new AppError(403, 'DEMO_LOGIN_DISABLED', '开发验证码未启用');
      if (!/^1\d{10}$/.test(String(phone || ''))) throw validation({ phone:['请输入 11 位手机号'] });
      const issued = developmentOtp.issue(phone);
      return { debug_code:issued.code, expires_in:issued.expiresInSeconds };
    },
    async login({ phone, code, city, key }) {
      if (!config.demoMode) throw new AppError(403, 'DEMO_LOGIN_DISABLED', '演示登录未开启');
      if (!/^1\d{10}$/.test(String(phone || '')) || !developmentOtp?.verify(phone, code)) throw validation({ phone:['请输入 11 位手机号'], code:['验证码不正确或已过期，请重新获取'] });
      const outcome = await unitOfWork.withTransaction(async (db) => {
        const hash = phoneHash(phone);
        const nickname = generateNickname();
        let result = await db.query(`INSERT INTO app_users(phone_hash,city,nickname,city_checked_at) VALUES($1,$2,$3,now()) ON CONFLICT(phone_hash) DO UPDATE SET city=COALESCE(excluded.city,app_users.city),city_checked_at=now(),updated_at=now() RETURNING id,nickname,bio,city,gender,avatar_data,tier,profile_version`, [hash,city||null,nickname]);
        const user = result.rows[0];
        await db.query(`INSERT INTO coin_ledger_v2(user_id,event_type,event_key,amount,wallet_type) VALUES($1,'signup','receive:initial',15,'receive'),($1,'signup','publish:initial',15,'publish') ON CONFLICT DO NOTHING`, [user.id]);
        const epoch = (await db.query('SELECT epoch,required_agreement_version FROM runtime_state WHERE singleton=true')).rows[0];
        const accepted = await db.query('SELECT agreement_version FROM agreements WHERE user_id=$1 ORDER BY accepted_at DESC LIMIT 1',[user.id]);
        const data = { token:jwt.sign({ epoch:Number(epoch.epoch) },config.jwtSecret,{subject:String(user.id),expiresIn:'7d'}), user:userDto(user), required_agreement_version:epoch.required_agreement_version, accepted_agreement_version:accepted.rows[0]?.agreement_version||null };
        return idempotent(db,user.id,'auth.login.v1',key,{phone_hash:hash},async()=>data);
      });
      return restoreIdempotentError(outcome);
    },
    async session(userId) {
      const user = await repos.userById(pool,userId);
      const runtime = (await pool.query('SELECT required_agreement_version FROM runtime_state WHERE singleton=true')).rows[0];
      const accepted = await pool.query('SELECT agreement_version FROM agreements WHERE user_id=$1 ORDER BY accepted_at DESC LIMIT 1',[userId]);
      return { user:userDto(user), required_agreement_version:runtime.required_agreement_version, accepted_agreement_version:accepted.rows[0]?.agreement_version||null };
    },
    async acceptAgreement(userId, version, key) {
      const outcome = await unitOfWork.withTransaction((db)=>idempotent(db,userId,'agreement.accept.v1',key,{version},async()=>{
        const runtime=(await db.query('SELECT required_agreement_version FROM runtime_state WHERE singleton=true')).rows[0];
        if(version!==runtime.required_agreement_version) throw conflict('AGREEMENT_VERSION_CHANGED','社区约定已更新，请重新查看');
        await db.query('INSERT INTO agreements(user_id,agreement_version) VALUES($1,$2) ON CONFLICT DO NOTHING',[userId,version]);
        return { accepted_agreement_version:version, accepted_at:new Date(clock.now()).toISOString() };
      }));
      return restoreIdempotentError(outcome);
    },
    async listPosts(userId,{filter='random',topic,cursor,limit=12,seed:requestedSeed}) {
      const take=Math.min(Math.max(Number(limit)||12,1),20), decoded=decodeCursor(cursor);
      const user=await repos.userById(pool,userId);
      if(filter==='city'&&!user.city) throw validation({filter:['请先完善城市信息']});
      if(filter==='gender'&&!user.gender) throw validation({filter:['请先完善性别信息']});
      const params=[userId,take+1], where=[`p.content_state='active'`,`p.author_id<>$1`,`NOT EXISTS (SELECT 1 FROM post_opens po WHERE po.user_id=$1 AND po.post_id=p.id)`,`NOT EXISTS (SELECT 1 FROM blocks b WHERE b.active AND ((b.blocker_id=$1 AND b.blocked_id=p.author_id) OR (b.blocker_id=p.author_id AND b.blocked_id=$1)))`];
      if(topic){params.push(topic);where.push(`p.topic=$${params.length}`);} if(filter==='city'){params.push(user.city);where.push(`p.city=$${params.length}`);} if(filter==='gender'){params.push(user.gender);where.push(`p.gender=$${params.length}`);}
      const random = filter === 'random';
      const seed = random && typeof requestedSeed === 'string' && requestedSeed.length <= 64 ? requestedSeed : random ? crypto.randomUUID() : null;
      let rankSql = 'p.created_at', orderSql = 'p.created_at DESC,p.id DESC';
      if (random) {
        params.push(seed);
        rankSql = `md5($${params.length} || ':' || p.id::text)`;
        orderSql = 'rank ASC,p.id ASC';
        if (decoded) {
          if (typeof decoded.rank !== 'string' || !/^[a-f0-9]{32}$/.test(decoded.rank) || !/^\d+$/.test(String(decoded.id || ''))) throw validation({ cursor:['游标无效'] });
          params.push(decoded.rank, decoded.id);
          where.push(`(${rankSql},p.id)>($${params.length-1},$${params.length})`);
        }
      } else if (decoded) {
        if (!decoded.at || !/^\d+$/.test(String(decoded.id || ''))) throw validation({ cursor:['游标无效'] });
        params.push(decoded.at,decoded.id);where.push(`(p.created_at,p.id)<($${params.length-1},$${params.length})`);
      }
      const result=await pool.query(`SELECT p.*,${rankSql} rank,COALESCE((SELECT count(*) FROM invitations i WHERE i.post_id=p.id AND i.status IN('pending','accepted')),0)::int occupied FROM posts_v2 p JOIN app_users author ON author.id=p.author_id WHERE author.status='active' AND author.account_status='active' AND ${where.join(' AND ')} ORDER BY ${orderSql} LIMIT $2`,params);
      const more=result.rows.length>take, rows=result.rows.slice(0,take), last=rows.at(-1);
      return {items:rows.map((row)=>blindPostDto(row,userId)),seed,next_cursor:more?encodeCursor(random?{rank:last.rank,id:String(last.id)}:{at:iso(last.created_at),id:String(last.id)}):null};
    },
    async getPost(userId,id) {
      return unitOfWork.withTransaction(async(db)=>{
        await reconcileTargetPost(db,id,userId);
        const post=await repos.scopedPost(db,id,userId);
        if(String(post.author_id)!==String(userId)){
          const opened=await db.query('SELECT 1 FROM post_opens WHERE user_id=$1 AND post_id=$2',[userId,id]);
          if(!opened.rows[0])throw new AppError(404,'NOT_FOUND','请先打开这个树洞');
        }
        return postDto(post,userId);
      });
    },
    async openPost(userId,id,key){
      const outcome=await unitOfWork.withTransaction((db)=>idempotent(db,userId,'post.open.v1',key,{post_id:String(id)},async()=>{
        await repos.userById(db,userId,true);
        const post=await reconcileTargetPost(db,id,userId,[userId]);
        if(String(post.author_id)===String(userId))return postDto({...post,occupied:0},userId);
        const existing=await db.query('SELECT 1 FROM post_opens WHERE user_id=$1 AND post_id=$2',[userId,id]);
        if(!existing.rows[0]){
          if(await repos.balance(db,userId,'receive')<1)throw conflict('INSUFFICIENT_RECEIVE_COINS','收取币不足');
          await db.query('INSERT INTO post_opens(user_id,post_id) VALUES($1,$2)',[userId,id]);
          await db.query(`INSERT INTO coin_ledger_v2(user_id,event_type,event_key,amount,wallet_type) VALUES($1,'open_charge',$2,-1,'receive')`,[userId,`open_charge:${id}`]);
        }
        const occupied=Number((await db.query(`SELECT count(*)::int occupied FROM invitations WHERE post_id=$1 AND status IN('pending','accepted')`,[id])).rows[0].occupied);
        return postDto({...post,occupied},userId);
      }));
      return restoreIdempotentError(outcome);
    },
    async publishPost(userId,body,key) {
      const topic=['emotion','relationship','work','family','other'].includes(body.topic)?body.topic:null;
      const pref=['listen','advice','either'].includes(body.response_preference)?body.response_preference:null;
      const text=guardedText(body.text, 'text',1,200), max=Number(body.max_responses||1);
      if(!topic||!pref||!Number.isInteger(max)||max<1||max>3) throw validation({form:['请选择有效主题、回应偏好与名额']});
      const outcome = await unitOfWork.withTransaction(async(db)=>idempotent(db,userId,'post.publish.v1',key,{topic,response_preference:pref,text,max_responses:max},async()=>{
        const user=await repos.userById(db,userId,true), balance=await repos.balance(db,userId,'publish');
        if(balance<1) throw conflict('INSUFFICIENT_PUBLISH_COINS','投递币不足');
        const result=await db.query(`INSERT INTO posts_v2(author_id,topic,response_preference,body,max_responses,city,gender) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`,[userId,topic,pref,text,max,user.city,user.gender]);
        await db.query(`INSERT INTO coin_ledger_v2(user_id,event_type,event_key,amount,wallet_type) VALUES($1,'post_charge',$2,-1,'publish')`,[userId,`post_charge:${result.rows[0].id}`]);
        return postDto({...result.rows[0],occupied:0},userId);
      },201));
      return restoreIdempotentError(outcome);
    },
    async createInvitation(userId,postId,body,key) {
      const firstMessage=guardedText(body.first_message||body.text,'first_message',1,300);
      await this.expireDue(50);
      const outcome = await unitOfWork.withTransaction(async(db)=>idempotent(db,userId,'invitation.create.v1',key,{post_id:String(postId),first_message:firstMessage},async()=>{
        const post=await reconcileTargetPost(db,postId,userId,[userId]);
        if(String(post.author_id)===String(userId)) throw conflict('OWN_POST','不能回应自己的树洞');
        const opened=await db.query('SELECT 1 FROM post_opens WHERE user_id=$1 AND post_id=$2',[userId,postId]);
        if(!opened.rows[0]){
          if(await repos.balance(db,userId,'receive')<1)throw conflict('INSUFFICIENT_RECEIVE_COINS','收取币不足');
          await db.query('INSERT INTO post_opens(user_id,post_id) VALUES($1,$2)',[userId,postId]);
          await db.query(`INSERT INTO coin_ledger_v2(user_id,event_type,event_key,amount,wallet_type) VALUES($1,'open_charge',$2,-1,'receive')`,[userId,`open_charge:${postId}`]);
        }
        const occupied = Number((await db.query(`SELECT count(*)::int occupied FROM invitations WHERE post_id=$1 AND status IN('pending','accepted')`,[postId])).rows[0].occupied);
        if(occupied>=post.max_responses) throw conflict('POST_FULL','回应名额已满');
        let result; try { result=await db.query(`INSERT INTO invitations(post_id,inviter_id,post_author_id,first_message,expires_at) VALUES($1,$2,$3,$4,$5) RETURNING *`,[postId,userId,post.author_id,firstMessage,new Date(clock.now()+24*3600*1000)]); } catch(error){if(error.code==='23505')throw conflict('ALREADY_INVITED','你已经回应过这条树洞');throw error;}
        return invitationDto({...result.rows[0],post_body:post.body},userId);
      },201));
      return restoreIdempotentError(outcome);
    },
    async startConversation(userId,postId,body,key) {
      const firstMessage=guardedText(body.first_message||body.text,'first_message',1,500);
      const outcome=await unitOfWork.withTransaction(async(db)=>idempotent(db,userId,'conversation.start.v1',key,{post_id:String(postId),first_message:firstMessage},async()=>{
        const post=await reconcileTargetPost(db,postId,userId,[userId]);
        if(String(post.author_id)===String(userId))throw conflict('OWN_POST','不能回应自己的树洞');
        const opened=await db.query('SELECT 1 FROM post_opens WHERE user_id=$1 AND post_id=$2',[userId,postId]);
        if(!opened.rows[0])throw conflict('POST_NOT_OPENED','请先打开这个树洞');
        const occupied=Number((await db.query(`SELECT count(*)::int occupied FROM invitations WHERE post_id=$1 AND status IN('pending','accepted')`,[postId])).rows[0].occupied);
        if(occupied>=post.max_responses)throw conflict('POST_FULL','回应名额已满');
        let invitation;
        try {
          invitation=(await db.query(`INSERT INTO invitations(post_id,inviter_id,post_author_id,first_message,status,expires_at) VALUES($1,$2,$3,$4,'accepted',$5) RETURNING *`,[postId,userId,post.author_id,firstMessage,new Date(clock.now())])).rows[0];
        } catch(error) {
          if(error.code==='23505')throw conflict('ALREADY_CONNECTED','你已经接过这棵树洞');
          throw error;
        }
        const conversation=(await db.query('INSERT INTO conversations_v2(invitation_id) VALUES($1) RETURNING *',[invitation.id])).rows[0];
        await db.query('INSERT INTO conversation_members(conversation_id,user_id) VALUES($1,$2),($1,$3)',[conversation.id,userId,post.author_id]);
        const originMessage=(await db.query(`INSERT INTO messages_v2(conversation_id,sender_id,body,created_at) VALUES($1,$2,$3,$4) RETURNING id`,[conversation.id,post.author_id,post.body,post.created_at])).rows[0];
        const message=(await db.query(`INSERT INTO messages_v2(conversation_id,sender_id,body) VALUES($1,$2,$3) RETURNING id,sender_id,body,created_at`,[conversation.id,userId,firstMessage])).rows[0];
        await db.query(`INSERT INTO conversation_reads(conversation_id,user_id,last_read_message_id) VALUES($1,$2,$3),($1,$4,$5)`,[conversation.id,userId,message.id,post.author_id,originMessage.id]);
        return {
          conversation_id:String(conversation.id),
          message:{id:String(message.id),sender_id:String(message.sender_id),text:message.body,created_at:iso(message.created_at)},
        };
      },201));
      return restoreIdempotentError(outcome);
    },
    async listInvitations(userId){await this.expireDue(50);const result=await pool.query(`SELECT i.*,p.body post_body,c.id conversation_id FROM invitations i JOIN posts_v2 p ON p.id=i.post_id LEFT JOIN conversations_v2 c ON c.invitation_id=i.id WHERE $1 IN(i.inviter_id,i.post_author_id) AND i.status<>'blocked' AND NOT EXISTS (SELECT 1 FROM blocks b WHERE b.active AND ((b.blocker_id=i.inviter_id AND b.blocked_id=i.post_author_id) OR (b.blocker_id=i.post_author_id AND b.blocked_id=i.inviter_id))) ORDER BY i.created_at DESC`,[userId]);return {items:result.rows.map((row)=>invitationDto(row,userId)),next_cursor:null};},
    async transitionInvitation(userId, id, action, key) {
      const result = await unitOfWork.withTransaction((db) => idempotent(db, userId, 'invitation.transition.v1', key, { id:String(id), action }, async () => {
        const observed = await repos.scopedInvitation(db, id, userId);
        await lockUsers(db,[observed.inviter_id,observed.post_author_id]);
        await repos.scopedPostAnchor(db,observed.post_id,userId,true);
        const inv = await repos.scopedInvitation(db, id, userId, true);
        if (inv.status !== 'pending') throw conflict('INVITATION_CHANGED', '邀请状态刚刚发生变化');
        if (new Date(inv.expires_at).getTime() <= clock.now()) {
          await db.query(`UPDATE invitations SET status='expired',updated_at=now() WHERE id=$1`, [id]);
          return { __idempotent_error:{ status:409, code:'INVITATION_EXPIRED', message:'邀请已过期' } };
        }
        let status;
        if (action === 'accept' && String(userId) === String(inv.post_author_id)) status = 'accepted';
        else if (action === 'reject' && String(userId) === String(inv.post_author_id)) status = 'rejected';
        else throw new AppError(404, 'NOT_FOUND', '内容不存在或你无权查看');
        await db.query('UPDATE invitations SET status=$2,updated_at=now() WHERE id=$1', [id, status]);
        let conversationId = null;
        if (status === 'accepted') {
          const conv = (await db.query('INSERT INTO conversations_v2(invitation_id) VALUES($1) RETURNING id', [id])).rows[0];
          conversationId = String(conv.id);
          await db.query('INSERT INTO conversation_members(conversation_id,user_id) VALUES($1,$2),($1,$3)', [conv.id, inv.inviter_id, inv.post_author_id]);
        }
        return { ...invitationDto({ ...inv, status }, userId), conversation_id:conversationId };
      }));
      return restoreIdempotentError(result);
    },
    async expireDue(limit=50){const due=await pool.query(`SELECT id,post_id,inviter_id,post_author_id FROM invitations WHERE status='pending' AND expires_at<=$1 ORDER BY expires_at LIMIT $2`,[new Date(clock.now()),Math.min(Number(limit)||50,100)]);let count=0;for(const row of due.rows)count+=await unitOfWork.withTransaction(async(db)=>{await lockUsers(db,[row.inviter_id,row.post_author_id]);await db.query('SELECT id FROM posts_v2 WHERE id=$1 FOR UPDATE',[row.post_id]);const locked=await db.query(`SELECT id,inviter_id FROM invitations WHERE id=$1 AND status='pending' AND expires_at<=$2 FOR UPDATE`,[row.id,new Date(clock.now())]);if(!locked.rows[0])return 0;await db.query(`UPDATE invitations SET status='expired',updated_at=now() WHERE id=$1`,[row.id]);return 1;});return {expired:count};},
    async listConversations(userId){const result=await pool.query(`SELECT c.*,i.post_id,p.body post_body,other.user_id other_user_id,u.nickname,u.avatar_data,u.city,u.phone_hash,(SELECT body FROM messages_v2 m WHERE m.conversation_id=c.id AND m.content_state='active' ORDER BY m.created_at DESC,m.id DESC LIMIT 1) last_message,(SELECT message_type FROM messages_v2 m WHERE m.conversation_id=c.id AND m.content_state='active' ORDER BY m.created_at DESC,m.id DESC LIMIT 1) last_message_type,(SELECT count(*)::int FROM messages_v2 m LEFT JOIN conversation_reads cr ON cr.conversation_id=c.id AND cr.user_id=$1 WHERE m.conversation_id=c.id AND m.sender_id<>$1 AND m.content_state='active' AND m.id>COALESCE(cr.last_read_message_id,0)) unread_count FROM conversations_v2 c JOIN invitations i ON i.id=c.invitation_id JOIN posts_v2 p ON p.id=i.post_id JOIN conversation_members cm ON cm.conversation_id=c.id AND cm.user_id=$1 AND cm.deleted_at IS NULL JOIN conversation_members other ON other.conversation_id=c.id AND other.user_id<>$1 JOIN app_users u ON u.id=other.user_id ORDER BY c.last_message_at DESC,c.id DESC`,[userId]);return {items:result.rows.map(conversationDto),next_cursor:null};},
    async unreadSummary(userId){const result=await pool.query(`SELECT count(*)::int total_unread FROM conversation_members cm JOIN messages_v2 m ON m.conversation_id=cm.conversation_id AND m.sender_id<>cm.user_id AND m.content_state='active' LEFT JOIN conversation_reads cr ON cr.conversation_id=cm.conversation_id AND cr.user_id=cm.user_id WHERE cm.user_id=$1 AND cm.deleted_at IS NULL AND m.id>COALESCE(cr.last_read_message_id,0)`,[userId]);return result.rows[0];},
    async deleteConversation(userId,conversationId){return unitOfWork.withTransaction(async(db)=>{const member=(await db.query(`UPDATE conversation_members SET deleted_at=COALESCE(deleted_at,now()) WHERE conversation_id=$1 AND user_id=$2 RETURNING conversation_id`,[conversationId,userId])).rows[0];if(!member)throw new AppError(404,'NOT_FOUND','会话不存在或已经无法访问');await db.query(`UPDATE conversations_v2 SET permanently_read_only=true WHERE id=$1`,[conversationId]);await db.query(`INSERT INTO conversation_reads(conversation_id,user_id,last_read_message_id,read_at) SELECT $1,$2,MAX(id),now() FROM messages_v2 WHERE conversation_id=$1 ON CONFLICT(conversation_id,user_id) DO UPDATE SET last_read_message_id=GREATEST(COALESCE(conversation_reads.last_read_message_id,0),COALESCE(excluded.last_read_message_id,0)),read_at=now()`,[conversationId,userId]);return {deleted:true,conversation_id:String(conversationId)};});},
    async unreadRecipients(conversationId,senderId){const result=await pool.query(`SELECT cm.user_id,(SELECT count(*)::int FROM messages_v2 m LEFT JOIN conversation_reads cr ON cr.conversation_id=cm.conversation_id AND cr.user_id=cm.user_id WHERE m.conversation_id=cm.conversation_id AND m.sender_id<>cm.user_id AND m.content_state='active' AND m.id>COALESCE(cr.last_read_message_id,0)) conversation_unread,(SELECT count(*)::int FROM conversation_members mine JOIN messages_v2 m ON m.conversation_id=mine.conversation_id AND m.sender_id<>mine.user_id AND m.content_state='active' LEFT JOIN conversation_reads cr ON cr.conversation_id=mine.conversation_id AND cr.user_id=mine.user_id WHERE mine.user_id=cm.user_id AND m.id>COALESCE(cr.last_read_message_id,0)) total_unread FROM conversation_members cm WHERE cm.conversation_id=$1 AND cm.user_id<>$2`,[conversationId,senderId]);return result.rows;},
    async markConversationRead(userId,conversationId){await repos.scopedConversation(pool,conversationId,userId);await pool.query(`INSERT INTO conversation_reads(conversation_id,user_id,last_read_message_id,read_at) SELECT $1,$2,MAX(id),now() FROM messages_v2 WHERE conversation_id=$1 ON CONFLICT(conversation_id,user_id) DO UPDATE SET last_read_message_id=GREATEST(COALESCE(conversation_reads.last_read_message_id,0),COALESCE(excluded.last_read_message_id,0)),read_at=now()`,[conversationId,userId]);return this.unreadSummary(userId);},
    async listMessages(userId,conversationId,{cursor,limit=30}){const conv=await repos.scopedConversation(pool,conversationId,userId);const take=Math.min(Math.max(Number(limit)||30,1),50),decoded=decodeCursor(cursor),params=[conversationId,take+1];let cursorSql='';if(decoded){params.push(decoded.at,decoded.id);cursorSql=`AND (m.created_at,m.id)<($3,$4)`;}const result=await pool.query(`SELECT m.id,m.sender_id,m.body,m.message_type,m.media_url,m.created_at FROM messages_v2 m WHERE m.conversation_id=$1 AND m.content_state='active' ${cursorSql} ORDER BY m.created_at DESC,m.id DESC LIMIT $2`,params);const more=result.rows.length>take,rows=result.rows.slice(0,take),last=rows.at(-1);return {conversation:conversationDto(conv),items:rows.map(messageDto),next_cursor:more?encodeCursor({at:iso(last.created_at),id:String(last.id)}):null};},
    async sendMessage(userId, conversationId, body, key) {
      const text = guardedText(body.text, 'text', 1, 500);
      const outcome = await unitOfWork.withTransaction((db) => idempotent(db, userId, 'message.send.v1', key, { conversation_id:String(conversationId), text }, async () => {
        const conv = await repos.scopedConversation(db, conversationId, userId, true);
        if (conv.permanently_read_only) throw conflict('CONVERSATION_READ_ONLY', '这段对话已结束，不能再发送消息');
        const result = await db.query(`INSERT INTO messages_v2(conversation_id,sender_id,body) VALUES($1,$2,$3) RETURNING id,sender_id,body,created_at`, [conversationId, userId, text]);
        await db.query('UPDATE conversations_v2 SET last_message_at=now() WHERE id=$1', [conversationId]);
        const row = result.rows[0];
        return messageDto({ ...row, message_type:'text', media_url:null });
      },201));
      return restoreIdempotentError(outcome);
    },
    async sendImage(userId, conversationId, body, key) {
      if (!messageImageStore) throw new AppError(503, 'IMAGE_STORAGE_UNAVAILABLE', '图片服务暂时不可用');
      const image = String(body.image || '');
      let savedPath = null;
      try {
        const outcome = await unitOfWork.withTransaction((db) => idempotent(db, userId, 'message.image.v1', key, { conversation_id:String(conversationId), image_hash:canonicalHash(image) }, async () => {
          const conv = await repos.scopedConversation(db, conversationId, userId, true);
          if (conv.permanently_read_only) throw conflict('CONVERSATION_READ_ONLY', '这段对话已结束，不能再发送消息');
          try { savedPath = await messageImageStore.save(image); }
          catch (_error) { throw validation({ image:['请选择 JPG、PNG 或 WebP 图片，大小不能超过 3MB'] }, '图片无法发送'); }
          const result = await db.query(`INSERT INTO messages_v2(conversation_id,sender_id,body,message_type,media_url) VALUES($1,$2,'[图片]','image',$3) RETURNING id,sender_id,body,message_type,media_url,created_at`, [conversationId, userId, savedPath]);
          await db.query('UPDATE conversations_v2 SET last_message_at=now() WHERE id=$1', [conversationId]);
          return messageDto(result.rows[0]);
        },201));
        return restoreIdempotentError(outcome);
      } catch (error) {
        if (savedPath) await messageImageStore.remove(savedPath).catch(() => {});
        throw error;
      }
    },
    async setBlock(userId, blockedId, active, key) {
      if (String(userId) === String(blockedId)) throw validation({ blocked_user_id:['不能屏蔽自己'] });
      const outcome = await unitOfWork.withTransaction((db) => idempotent(db, userId, 'block.set.v1', key, { blocked_user_id:String(blockedId), active }, async () => {
        return applyBlock(db,userId,blockedId,active);
      }));
      return restoreIdempotentError(outcome);
    },
    async setBlockTarget(userId, targetType, targetId, key) {
      if (!['post','invitation','conversation'].includes(targetType) || !/^\d+$/.test(String(targetId || ''))) throw validation({ target_type:['请选择有效的屏蔽对象'] });
      const outcome = await unitOfWork.withTransaction((db) => idempotent(db,userId,'block.target.v1',key,{ target_type:targetType, target_id:String(targetId) },async()=>{
        let blockedId;
        if (targetType === 'post') blockedId = (await repos.scopedPostAnchor(db,targetId,userId)).author_id;
        else if (targetType === 'invitation') {
          const invitation = await repos.scopedInvitation(db,targetId,userId);
          blockedId = String(invitation.inviter_id) === String(userId) ? invitation.post_author_id : invitation.inviter_id;
        } else blockedId = (await repos.scopedConversation(db,targetId,userId)).other_user_id;
        return applyBlock(db,userId,blockedId,true);
      }));
      return restoreIdempotentError(outcome);
    },
    async listBlocks(userId) {
      const result = await pool.query(`SELECT u.id,u.nickname,b.created_at FROM blocks b JOIN app_users u ON u.id=b.blocked_id WHERE b.blocker_id=$1 AND b.active ORDER BY b.created_at DESC`, [userId]);
      return { items:result.rows.map((row) => ({ user_id:String(row.id), nickname:row.nickname, created_at:iso(row.created_at) })), next_cursor:null };
    },
    async profile(userId){const user=await repos.userById(pool,userId);return userDto(user);},
    async claimCityRefresh(userId){const result=await pool.query(`UPDATE app_users SET city_checked_at=now() WHERE id=$1 AND (city_checked_at IS NULL OR city_checked_at<=now()-interval '2 hours') RETURNING id`,[userId]);return Boolean(result.rows[0]);},
    async syncProfileCity(userId,city){if(!city)return;await pool.query(`UPDATE app_users SET city=$1,updated_at=now() WHERE id=$2 AND city IS DISTINCT FROM $1`,[city,userId]);},
    async updateAvatar(userId,avatar){if(!avatarStore)throw new AppError(503,'AVATAR_STORAGE_UNAVAILABLE','头像存储暂时不可用');const current=await repos.userById(pool,userId);let stored=null;try{if(avatar)stored=await avatarStore.save(avatar);}catch(error){if(error.message?.startsWith('INVALID_AVATAR'))throw validation({avatar:['头像仅支持 JPG、PNG 或 WebP，且不能超过 450KB']});throw error;}const result=await pool.query(`UPDATE app_users SET avatar_data=$1,updated_at=now() WHERE id=$2 RETURNING id,nickname,bio,city,gender,avatar_data,tier,profile_version`,[stored,userId]);if(current.avatar_data&&current.avatar_data!==stored)await avatarStore.remove(current.avatar_data);return userDto(result.rows[0]);},
    async updateProfile(userId,body,version){if(!/^\d+$/.test(String(version||'')))throw validation({version:['需要有效的 If-Match 版本']});const nickname=nicknameText(body.nickname),bio=normalizeText(body.bio||'');if(bio.length>100)throw validation({bio:['简介最多 100 个字符']});const gender=body.gender||null;if(gender&&!['female','male','other'].includes(gender))throw validation({gender:['请选择有效选项']});const result=await pool.query(`UPDATE app_users SET nickname=$1,bio=$2,gender=$3,profile_version=profile_version+1,updated_at=now() WHERE id=$4 AND profile_version=$5 RETURNING id,nickname,bio,city,gender,avatar_data,tier,profile_version`,[nickname,bio,gender,userId,Number(version)]);if(!result.rows[0])throw conflict('PROFILE_VERSION_CONFLICT','资料已在其他位置更新');return userDto(result.rows[0]);},
    async coinSummary(userId){const receive=await repos.balance(pool,userId,'receive'),publish=await repos.balance(pool,userId,'publish');return {balance:receive,receive_balance:receive,publish_balance:publish};},
    async refreshCoins(userId, key) {
      const outcome = await unitOfWork.withTransaction((db) => idempotent(db, userId, 'coin.refresh.v1', key, {}, async () => {
        const user = await repos.userById(db, userId, true);
        const receive = await repos.balance(db,userId,'receive'), publish = await repos.balance(db,userId,'publish');
        const allowance = 15;
        const date = new Intl.DateTimeFormat('en-CA', { timeZone:'Asia/Shanghai', year:'numeric', month:'2-digit', day:'2-digit' }).format(new Date(clock.now()));
        await db.query(`INSERT INTO coin_ledger_v2(user_id,event_type,event_key,amount,business_date,wallet_type) VALUES($1,'daily_refresh',$2,$3,$4,'receive'),($1,'daily_refresh',$5,$6,$4,'publish') ON CONFLICT DO NOTHING`, [userId,`receive:${date}`,Math.max(0,allowance-receive),date,`publish:${date}`,Math.max(0,allowance-publish)]);
        return { receive_balance:await repos.balance(db,userId,'receive'), publish_balance:await repos.balance(db,userId,'publish'), business_date:date, allowance };
      }));
      return restoreIdempotentError(outcome);
    },
    async ledger(userId,{cursor,limit=20}){const take=Math.min(Math.max(Number(limit)||20,1),50),decoded=decodeCursor(cursor),params=[userId,take+1];let cursorSql='';if(decoded){params.push(decoded.at,decoded.id);cursorSql='AND (created_at,id)<($3,$4)';}const result=await pool.query(`SELECT id,event_type,wallet_type,amount,created_at FROM coin_ledger_v2 WHERE user_id=$1 AND wallet_type IN('receive','publish') ${cursorSql} ORDER BY created_at DESC,id DESC LIMIT $2`,params);const more=result.rows.length>take,rows=result.rows.slice(0,take),last=rows.at(-1);return {items:rows.map((row)=>({id:String(row.id),event_type:row.event_type,wallet_type:row.wallet_type,amount:row.amount,created_at:iso(row.created_at)})),next_cursor:more?encodeCursor({at:iso(last.created_at),id:String(last.id)}):null};},
    async report(userId, body, key) {
      const type=body.target_type, reason=body.reason, id=String(body.target_id||'');
      if (!['post','invitation','conversation','message','user'].includes(type) || !['harassment','contact','self_harm','hate','spam','sexual','minor','other'].includes(reason) || !/^\d+$/.test(id)) throw validation({ form:['请选择有效的举报对象与原因'] });
      const detail = normalizeText(body.detail||'');
      if (detail.length > 200) throw validation({ detail:['补充说明最多 200 个字符'] });
      const outcome = await unitOfWork.withTransaction((db) => idempotent(db,userId,'report.create.v1',key,{target_type:type,target_id:id,reason,detail},async () => {
        let snapshot, targetUserId;
        if (type === 'post') { const target=await repos.scopedPost(db,id,userId); snapshot=target.body; targetUserId=target.author_id; }
        else if (type === 'invitation') { const target=await repos.scopedInvitation(db,id,userId); snapshot=target.first_message; targetUserId=String(target.inviter_id)===String(userId)?target.post_author_id:target.inviter_id; }
        else if (type === 'conversation') {
          const target=await repos.scopedConversation(db,id,userId);
          targetUserId=target.other_user_id;
          const recent = await db.query(`SELECT body FROM messages_v2 WHERE conversation_id=$1 AND content_state='active' ORDER BY created_at DESC,id DESC LIMIT 3`,[id]);
          snapshot = recent.rows.map((row)=>row.body).reverse().join('\n');
        }
        else if (type === 'message') {
          const result = await db.query(`SELECT m.body,m.sender_id FROM messages_v2 m JOIN conversation_members cm ON cm.conversation_id=m.conversation_id AND cm.user_id=$2 WHERE m.id=$1`, [id,userId]);
          if (!result.rows[0]) throw new AppError(404,'NOT_FOUND','内容不存在或你无权查看');
          snapshot = result.rows[0].body;
          targetUserId = result.rows[0].sender_id;
        } else { await repos.userById(db,id); snapshot='user profile'; targetUserId=id; }
        if (String(targetUserId) === String(userId)) throw validation({ form:['不能举报自己'] });
        const targetUser = await repos.userById(db,targetUserId);
        const result = await db.query(`INSERT INTO reports_v2(reporter_id,target_type,target_id,reason,detail,redacted_snapshot,subject_user_id) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,created_at`, [userId,type,id,reason,detail,redactReportSnapshot(snapshot),targetUserId]);
        const block = await applyBlock(db,userId,targetUserId,true);
        const acknowledgement = await sendReportAcknowledgement(db,userId,targetUser.nickname);
        return { report_id:String(result.rows[0].id), status:'received', created_at:iso(result.rows[0].created_at), auto_blocked:true, blocked_user_id:block.blocked_user_id, assistant_conversation_id:acknowledgement.conversation_id, assistant_message:acknowledgement.message };
      },201));
      return restoreIdempotentError(outcome);
    },
  };
}

module.exports = { createServices, idempotent, userDto, postDto, invitationDto, conversationDto, messageDto };

const test = require('node:test');
const assert = require('node:assert/strict');
const { Pool } = require('pg');
const { UnitOfWork } = require('../src/db/unitOfWork');
const { Repositories } = require('../src/repositories');
const { createServices } = require('../src/services');
const { createDevelopmentOtp } = require('../src/auth/developmentOtp');

const databaseUrl = process.env.TEST_DATABASE_URL;
if (!databaseUrl) {
  test('database integration requires TEST_DATABASE_URL', () => {
    assert.fail('TEST_DATABASE_URL is required; database invariants must not be skipped');
  });
} else {
  const pool = new Pool({ connectionString:databaseUrl });
  const config = { jwtSecret:'integration-secret-that-is-long-enough', demoMode:true, requiredAgreementVersion:'2026-08-04' };
  let now = Date.parse('2026-08-05T00:00:00Z');
  const messageImageStore = { save:async () => '/uploads/messages/integration-test.jpg', remove:async () => {} };
  const clock = { now:() => now };
  const services = createServices({ pool, unitOfWork:new UnitOfWork(pool), repos:new Repositories(), config, clock, messageImageStore, developmentOtp:createDevelopmentOtp({ clock }) });
  const runId = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const phoneStem = String(Date.now()).slice(-6);
  const key = (name) => `${name}-${runId}`;
  let one;
  let two;
  let three;
  let four;
  let five;
  let six;
  let seven;

  const loginWithDevelopmentCode = async (phone, loginKey) => {
    const issued = await services.requestLoginCode({ phone });
    return services.login({ phone, code:issued.debug_code, key:loginKey });
  };

  test.before(async () => {
    one = await loginWithDevelopmentCode(`137${phoneStem}01`, key('login-one'));
    two = await loginWithDevelopmentCode(`137${phoneStem}02`, key('login-two'));
    three = await loginWithDevelopmentCode(`137${phoneStem}03`, key('login-three'));
    four = await loginWithDevelopmentCode(`137${phoneStem}04`, key('login-four'));
    five = await loginWithDevelopmentCode(`137${phoneStem}05`, key('login-five'));
    six = await loginWithDevelopmentCode(`137${phoneStem}06`, key('login-six'));
    seven = await loginWithDevelopmentCode(`137${phoneStem}07`, key('login-seven'));
  });
  test.after(async () => pool.end());

  test('a new account gets a generated nickname and keeps it on later logins', async () => {
    assert.notEqual(one.user.nickname, '匿名旅人');
    const signedInAgain = await loginWithDevelopmentCode(`137${phoneStem}01`, key('login-one-again'));
    assert.equal(signedInAgain.user.nickname, one.user.nickname);
  });

  test('city refresh can be claimed only once within two hours', async () => {
    await pool.query(`UPDATE app_users SET city_checked_at=now()-interval '3 hours' WHERE id=$1`, [one.user.id]);
    assert.equal(await services.claimCityRefresh(one.user.id), true);
    assert.equal(await services.claimCityRefresh(one.user.id), false);
  });

  test('publish is replay-safe and payload mismatch conflicts', async () => {
    const body = { topic:'emotion', response_preference:'listen', text:'想找个人安静听一听', max_responses:1 };
    const before = await services.coinSummary(one.user.id);
    const replayKey = key('publish-replay');
    const first = await services.publishPost(one.user.id, body, replayKey);
    const second = await services.publishPost(one.user.id, body, replayKey);
    assert.equal(first.id, second.id);
    const after = await services.coinSummary(one.user.id);
    assert.equal(after.publish_balance, before.publish_balance - 1);
    assert.equal(after.receive_balance, before.receive_balance);
    await assert.rejects(() => services.publishPost(one.user.id, { ...body, text:'不同内容' }, replayKey), /同一个请求标识/);
  });

  test('invitation charges once, reject does not refund and does not create conversation', async () => {
    const post = await services.publishPost(one.user.id, { topic:'work', response_preference:'either', text:'工作上有些困惑', max_responses:1 }, key('post-invite'));
    const before = (await services.coinSummary(two.user.id)).balance;
    const publishBefore = (await services.coinSummary(two.user.id)).publish_balance;
    const inviteKey = key('invite-once');
    await services.openPost(two.user.id,post.id,key('open-invite'));
    assert.equal((await services.coinSummary(two.user.id)).balance,before-1);
    const invite = await services.createInvitation(two.user.id, post.id, { first_message:'我愿意听你说' }, inviteKey);
    const replay = await services.createInvitation(two.user.id, post.id, { first_message:'我愿意听你说' }, inviteKey);
    assert.equal(invite.id, replay.id);
    assert.equal((await services.coinSummary(two.user.id)).balance, before - 1);
    await services.transitionInvitation(one.user.id, invite.id, 'reject', key('reject-once'));
    assert.equal((await services.coinSummary(two.user.id)).balance, before - 1);
    assert.equal((await services.coinSummary(two.user.id)).publish_balance, publishBefore);
    const conversations = await services.listConversations(one.user.id);
    assert.equal(conversations.items.some((item) => item.invitation_id === invite.id), false);
  });

  test('an opened treehole starts a conversation immediately with the first message', async () => {
    const post = await services.publishPost(one.user.id, { topic:'emotion', response_preference:'listen', text:'直接开始聊天，不需要再次确认', max_responses:1 }, key('post-direct-chat'));
    await services.openPost(seven.user.id, post.id, key('open-direct-chat'));
    const started = await services.startConversation(seven.user.id, post.id, { text:'我愿意听你慢慢说' }, key('start-direct-chat'));
    const messages = await services.listMessages(one.user.id, started.conversation_id, { limit:30 });

    assert.equal(messages.items.length, 2);
    assert.equal(messages.items[0].text, '我愿意听你慢慢说');
    assert.equal(messages.items[0].sender_id, seven.user.id);
    assert.equal(messages.items[1].text, '直接开始聊天，不需要再次确认');
    assert.equal(messages.items[1].sender_id, one.user.id);
    const authorConversation = (await services.listConversations(one.user.id)).items.find((item) => item.id === started.conversation_id);
    assert.equal(authorConversation.unread_count, 1);
    assert.equal((await services.unreadSummary(one.user.id)).total_unread >= 1, true);
    assert.equal((await services.unreadSummary(seven.user.id)).total_unread, 0);
    await services.markConversationRead(one.user.id, started.conversation_id);
    assert.equal((await services.listConversations(one.user.id)).items.find((item) => item.id === started.conversation_id).unread_count, 0);

    const deleted = await services.deleteConversation(one.user.id, started.conversation_id);
    assert.equal(deleted.deleted, true);
    assert.equal((await services.listConversations(one.user.id)).items.some((item) => item.id === started.conversation_id), false);
    await assert.rejects(() => services.listMessages(one.user.id, started.conversation_id, { limit:30 }), (error) => error?.code === 'NOT_FOUND');
    const otherCopy = (await services.listConversations(seven.user.id)).items.find((item) => item.id === started.conversation_id);
    assert.equal(otherCopy.read_only, true);
  });

  test('an opened treehole is discarded from later random draws without refunding its coin', async () => {
    const post = await services.publishPost(one.user.id, { topic:'family', response_preference:'listen', text:'这条树洞退出后不应再次抽到', max_responses:3 }, key('post-discard-after-open'));
    const before = await services.coinSummary(six.user.id);

    await services.openPost(six.user.id, post.id, key('open-discard-after-open'));
    const afterOpen = await services.coinSummary(six.user.id);
    const laterDraw = await services.listPosts(six.user.id, { filter:'random', limit:20, seed:'discard-after-open' });

    assert.equal(afterOpen.receive_balance, before.receive_balance - 1);
    assert.equal(laterDraw.items.some((item) => item.id === post.id), false);
  });

  test('an image message is durable and appears as an image in conversation history', async () => {
    const post = await services.publishPost(one.user.id, { topic:'other', response_preference:'listen', text:'验证图片消息', max_responses:1 }, key('post-image-chat'));
    await services.openPost(two.user.id, post.id, key('open-image-chat'));
    const started = await services.startConversation(two.user.id, post.id, { text:'先建立会话' }, key('start-image-chat'));
    const sent = await services.sendImage(two.user.id, started.conversation_id, { image:'data:image/jpeg;base64,test' }, key('send-image'));
    const replay = await services.sendImage(two.user.id, started.conversation_id, { image:'data:image/jpeg;base64,test' }, key('send-image'));
    const history = await services.listMessages(one.user.id, started.conversation_id, { limit:30 });

    assert.equal(sent.id, replay.id);
    assert.equal(sent.type, 'image');
    assert.equal(sent.media_url, '/uploads/messages/integration-test.jpg');
    assert.equal(history.items.filter((item) => item.id === sent.id).length, 1);
    assert.equal((await services.listConversations(one.user.id)).items.find((item) => item.id === started.conversation_id).last_message, '[图片]');
  });

  test('an inviter cannot withdraw a pending invitation', async () => {
    const post = await services.publishPost(one.user.id, { topic:'emotion', response_preference:'listen', text:'验证邀请不能撤回', max_responses:1 }, key('post-no-withdraw'));
    const before = (await services.coinSummary(four.user.id)).balance;
    const invite = await services.createInvitation(four.user.id, post.id, { first_message:'发出后就是一次确定的选择' }, key('invite-no-withdraw'));
    await assert.rejects(() => services.transitionInvitation(four.user.id, invite.id, 'cancel', key('cancel-disallowed')), (error) => error?.code === 'NOT_FOUND');
    const state = await pool.query('SELECT status FROM invitations WHERE id=$1', [invite.id]);
    assert.equal(state.rows[0].status, 'pending');
    assert.equal((await services.coinSummary(four.user.id)).balance, before - 1);
    await services.transitionInvitation(one.user.id, invite.id, 'reject', key('reject-no-withdraw'));
  });

  test('blocking a pending invitation does not refund its coin', async () => {
    const post = await services.publishPost(one.user.id, { topic:'other', response_preference:'either', text:'验证屏蔽不会退款', max_responses:1 }, key('post-block-pending'));
    const before = (await services.coinSummary(five.user.id)).balance;
    const invite = await services.createInvitation(five.user.id, post.id, { first_message:'这枚金币已经花出' }, key('invite-block-pending'));
    await services.setBlock(one.user.id, five.user.id, true, key('block-pending'));
    const state = await pool.query('SELECT status FROM invitations WHERE id=$1', [invite.id]);
    assert.equal(state.rows[0].status, 'blocked');
    assert.equal((await services.coinSummary(five.user.id)).balance, before - 1);
    await services.setBlock(one.user.id, five.user.id, false, key('unblock-pending'));
  });

  test('accept creates one conversation and block makes it permanently read-only', async () => {
    const post = await services.publishPost(one.user.id, { topic:'family', response_preference:'advice', text:'和家人的沟通有点难', max_responses:1 }, key('post-accept'));
    const invite = await services.createInvitation(two.user.id, post.id, { first_message:'也许我能陪你梳理一下' }, key('invite-accept'));
    const accepted = await services.transitionInvitation(one.user.id, invite.id, 'accept', key('accept-once'));
    await services.sendMessage(one.user.id, accepted.conversation_id, { text:'谢谢你愿意听' }, key('message-once'));
    const blockKey = key('block-once');
    await services.setBlockTarget(one.user.id, 'conversation', accepted.conversation_id, blockKey);
    await services.setBlockTarget(one.user.id, 'conversation', accepted.conversation_id, blockKey);
    assert.equal((await services.listInvitations(one.user.id)).items.some((item) => item.id === invite.id), false);
    assert.equal((await services.listInvitations(two.user.id)).items.some((item) => item.id === invite.id), false);
    await assert.rejects(() => services.sendMessage(two.user.id, accepted.conversation_id, { text:'还能说话吗' }, key('message-blocked')), /已结束/);
    await services.setBlock(one.user.id, two.user.id, false, key('unblock-once'));
    await assert.rejects(() => services.sendMessage(two.user.id, accepted.conversation_id, { text:'解除后呢' }, key('message-unblocked')), /已结束/);
  });

  test('two inviters racing for the final slot yield exactly one charge', async () => {
    const post = await services.publishPost(one.user.id, { topic:'other', response_preference:'either', text:'只开放最后一个回应名额', max_responses:1 }, key('post-race'));
    const beforeTwo = (await services.coinSummary(two.user.id)).balance;
    const beforeThree = (await services.coinSummary(three.user.id)).balance;
    const raceTwoKey = key('race-two');
    const raceThreeKey = key('race-three');
    const outcomes = await Promise.allSettled([
      services.createInvitation(two.user.id, post.id, { first_message:'来自第二位用户' }, raceTwoKey),
      services.createInvitation(three.user.id, post.id, { first_message:'来自第三位用户' }, raceThreeKey),
    ]);
    assert.equal(outcomes.filter((item) => item.status === 'fulfilled').length, 1);
    assert.equal(outcomes.filter((item) => item.status === 'rejected' && item.reason?.code === 'POST_FULL').length, 1);
    const active = await pool.query(`SELECT count(*)::int count FROM invitations WHERE post_id=$1 AND status IN('pending','accepted')`, [post.id]);
    assert.equal(active.rows[0].count, 1);
    const spent = (beforeTwo - (await services.coinSummary(two.user.id)).balance) + (beforeThree - (await services.coinSummary(three.user.id)).balance);
    assert.equal(spent, 1);
    const replayRows = await pool.query(`SELECT response_status,count(*)::int count FROM idempotency_keys WHERE operation='invitation.create.v1' AND key=ANY($1) GROUP BY response_status ORDER BY response_status`, [[raceTwoKey,raceThreeKey]]);
    assert.deepEqual(replayRows.rows, [{ response_status:201, count:1 }, { response_status:409, count:1 }]);
  });

  test('an expired invitation remains spent and cannot create a conversation', async () => {
    const post = await services.publishPost(one.user.id, { topic:'emotion', response_preference:'listen', text:'过期边界验证', max_responses:1 }, key('post-expiry'));
    const before = (await services.coinSummary(three.user.id)).balance;
    const invite = await services.createInvitation(three.user.id, post.id, { first_message:'我愿意听你说说' }, key('invite-expiry'));
    now += 25 * 60 * 60 * 1000;
    const expiredKey = key('accept-expired');
    await assert.rejects(() => services.transitionInvitation(one.user.id, invite.id, 'accept', expiredKey), (error) => error?.code === 'INVITATION_EXPIRED');
    await assert.rejects(() => services.transitionInvitation(one.user.id, invite.id, 'accept', expiredKey), (error) => error?.code === 'INVITATION_EXPIRED');
    const state = await pool.query('SELECT status FROM invitations WHERE id=$1', [invite.id]);
    assert.equal(state.rows[0].status, 'expired');
    assert.equal((await services.coinSummary(three.user.id)).balance, before - 1);
    const conversations = await services.listConversations(one.user.id);
    assert.equal(conversations.items.some((item) => item.invitation_id === invite.id), false);
    const stored = await pool.query(`SELECT response_status FROM idempotency_keys WHERE actor_id=$1 AND operation='invitation.transition.v1' AND key=$2`,[one.user.id,expiredKey]);
    assert.equal(stored.rows[0].response_status,409);
  });

  test('target-post reconciliation is not starved by a global expiry backlog', async () => {
    const backlogPosts = await pool.query(`INSERT INTO posts_v2(author_id,topic,response_preference,body,max_responses)
      SELECT $1,'other','either','expiry backlog ' || value,1 FROM generate_series(1,51) value RETURNING id`,[one.user.id]);
    for (const post of backlogPosts.rows) {
      await pool.query(`INSERT INTO invitations(post_id,inviter_id,post_author_id,first_message,expires_at) VALUES($1,$2,$3,'old due invite',$4)`,[post.id,two.user.id,one.user.id,new Date(now-48*60*60*1000)]);
    }
    const target = await services.publishPost(one.user.id,{ topic:'other',response_preference:'either',text:'目标帖过期占位必须就地释放',max_responses:1 },key('target-expiry-post'));
    const old = await services.createInvitation(six.user.id,target.id,{ first_message:'即将过期的目标邀请' },key('target-old-invite'));
    now += 25*60*60*1000;
    const replacement = await services.createInvitation(seven.user.id,target.id,{ first_message:'接替已经过期的占位' },key('target-replacement'));
    assert.equal(replacement.status,'pending');
    const oldState = await pool.query('SELECT status FROM invitations WHERE id=$1',[old.id]);
    assert.equal(oldState.rows[0].status,'expired');
    const active = await pool.query(`SELECT count(*)::int count FROM invitations WHERE post_id=$1 AND status IN('pending','accepted')`,[target.id]);
    assert.equal(active.rows[0].count,1);
  });

  test('reporting automatically blocks the target and sends one assistant acknowledgement', async () => {
    const post = await services.publishPost(six.user.id,{ topic:'other',response_preference:'listen',text:'用于验证举报闭环的内容',max_responses:1 },key('report-target-post'));
    const reportKey = key('report-with-block');
    const first = await services.report(one.user.id,{ target_type:'post',target_id:post.id,reason:'spam' },reportKey);
    const replay = await services.report(one.user.id,{ target_type:'post',target_id:post.id,reason:'spam' },reportKey);
    assert.equal(first.report_id,replay.report_id);
    assert.equal(first.auto_blocked,true);
    assert.equal(first.blocked_user_id,six.user.id);
    const storedReport = await pool.query('SELECT subject_user_id FROM reports_v2 WHERE id=$1',[first.report_id]);
    assert.equal(String(storedReport.rows[0].subject_user_id),six.user.id);
    const subject = await pool.query('SELECT account_status FROM app_users WHERE id=$1',[six.user.id]);
    assert.equal(subject.rows[0].account_status,'active');
    const block = await pool.query('SELECT active FROM blocks WHERE blocker_id=$1 AND blocked_id=$2',[one.user.id,six.user.id]);
    assert.equal(block.rows[0].active,true);
    const messages = await services.listMessages(one.user.id,first.assistant_conversation_id,{ limit:30 });
    assert.equal(messages.conversation.nickname,'社区规范助手');
    assert.equal(messages.conversation.system,true);
    assert.equal(messages.conversation.read_only,true);
    assert.equal(messages.items.filter((item)=>item.text.includes(`对「${six.user.nickname}」的举报`)).length,1);
    await assert.rejects(() => services.sendMessage(one.user.id,first.assistant_conversation_id,{ text:'用户不能回复' },key('reporter-reply-assistant')),/只读|不能再发送/);
    const assistant = await pool.query(`SELECT id FROM app_users WHERE phone_hash='system:community-guidelines-assistant'`);
    await assert.rejects(() => services.sendMessage(String(assistant.rows[0].id),first.assistant_conversation_id,{ text:'助手也不能走普通消息接口' },key('assistant-normal-reply')),/只读|不能再发送/);

    const conversationPost = await services.publishPost(six.user.id,{ topic:'other',response_preference:'listen',text:'用于验证会话举报冻结',max_responses:1 },key('report-conversation-post'));
    await services.openPost(seven.user.id,conversationPost.id,key('report-conversation-open'));
    const started = await services.startConversation(seven.user.id,conversationPost.id,{ text:'建立待举报会话' },key('report-conversation-start'));
    await services.report(seven.user.id,{ target_type:'conversation',target_id:started.conversation_id,reason:'harassment' },key('report-conversation'));
    const frozen = await pool.query('SELECT permanently_read_only FROM conversations_v2 WHERE id=$1',[started.conversation_id]);
    assert.equal(frozen.rows[0].permanently_read_only,true);
    assert.equal((await pool.query('SELECT account_status FROM app_users WHERE id=$1',[six.user.id])).rows[0].account_status,'active');
    await assert.rejects(() => services.sendMessage(six.user.id,started.conversation_id,{ text:'举报后不可发送' },key('reported-user-send')),/只读|已结束|不能再发送/);
    await assert.rejects(() => services.sendMessage(seven.user.id,started.conversation_id,{ text:'举报人也不可发送' },key('reporter-send')),/只读|已结束|不能再发送/);
  });

  test('daily refresh creates only one business event', async () => {
    const a = await services.refreshCoins(one.user.id, key('refresh-a'));
    const b = await services.refreshCoins(one.user.id, key('refresh-b'));
    assert.equal(a.receive_balance, b.receive_balance);
    assert.equal(a.publish_balance, b.publish_balance);
    const count = await pool.query(`SELECT count(*)::int count FROM coin_ledger_v2 WHERE user_id=$1 AND event_type='daily_refresh' AND business_date=$2`, [one.user.id,a.business_date]);
    assert.equal(count.rows[0].count, 2);
  });

  test('seeded discovery is stable, exclusive and omits stable author ids', async () => {
    const first = await services.listPosts(three.user.id, { filter:'random', limit:2, seed:key('discover-seed') });
    const replay = await services.listPosts(three.user.id, { filter:'random', limit:2, seed:first.seed });
    assert.deepEqual(replay.items.map((item) => item.id), first.items.map((item) => item.id));
    assert.equal(Object.hasOwn(first.items[0] || {}, 'author_id'), false);
    assert.equal(Object.hasOwn(first.items[0] || {}, 'text'), false);
    assert.equal(Object.hasOwn(first.items[0] || {}, 'topic'), false);
    assert.equal(Object.hasOwn(first.items[0] || {}, 'response_preference'), false);
    if (first.next_cursor) {
      const next = await services.listPosts(three.user.id, { filter:'random', limit:2, seed:first.seed, cursor:first.next_cursor });
      assert.equal(next.items.some((item) => first.items.some((seen) => seen.id === item.id)), false);
    }
  });
}

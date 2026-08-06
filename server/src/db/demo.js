const crypto = require('crypto');
const { Pool } = require('pg');

function assertDemo(databaseUrl, demoMode) {
  const database = new URL(databaseUrl).pathname.slice(1);
  if (!demoMode || !/(demo|test)/i.test(database)) throw new Error('seed/reset require DEMO_MODE=true and a database name containing demo or test');
}
const phoneHash = (phone) => crypto.createHash('sha256').update(phone).digest('hex');

async function seed(pool) {
  const users = [
    ['13800000001','晚风','愿意安静听你说','上海','female'],
    ['13800000002','小岛','今天也慢慢来','上海','male'],
    ['13800000003','远山','不急着给答案','杭州','other'],
  ];
  const userIds = [];
  for (const row of users) {
    const result = await pool.query(`INSERT INTO app_users(phone_hash,nickname,bio,city,gender) VALUES($1,$2,$3,$4,$5) ON CONFLICT(phone_hash) DO UPDATE SET nickname=excluded.nickname RETURNING id`, [phoneHash(row[0]), ...row.slice(1)]);
    userIds.push(result.rows[0].id);
  }
  await pool.query(`INSERT INTO coin_ledger_v2(user_id,event_type,event_key,amount,wallet_type)
    SELECT id,'demo_seed','receive:initial',15,'receive' FROM app_users ON CONFLICT DO NOTHING`);
  await pool.query(`INSERT INTO coin_ledger_v2(user_id,event_type,event_key,amount,wallet_type)
    SELECT id,'demo_seed','publish:initial',15,'publish' FROM app_users ON CONFLICT DO NOTHING`);
  const count = await pool.query('SELECT count(*)::int count FROM posts_v2');
  if (!count.rows[0].count) {
    const posts = [
      [0,'emotion','listen','最近总觉得有点累，想找个人安静听一听。',2],
      [1,'relationship','either','有一段关系让我反复想起，不急着得到答案。',1],
      [2,'work','advice','工作上的选择有些犹豫，想听听不同角度。',2],
      [0,'family','listen','和家人的沟通有点难，先让我慢慢说完。',1],
      [1,'emotion','either','今天完成了一件小事，想安静记录一下。',3],
    ];
    for (const [index,topic,preference,body,maxResponses] of posts) {
      await pool.query(`INSERT INTO posts_v2(author_id,topic,response_preference,body,max_responses,city,gender) SELECT id,$2,$3,$4,$5,city,gender FROM app_users WHERE id=$1`,[userIds[index],topic,preference,body,maxResponses]);
    }
  }
}

async function reset(pool) {
  await pool.query('BEGIN');
  try {
    await pool.query('TRUNCATE reports_v2, messages_v2, conversation_members, conversations_v2, invitations, posts_v2, blocks, agreements, idempotency_keys, coin_ledger_v2, app_users RESTART IDENTITY CASCADE');
    await pool.query('UPDATE runtime_state SET epoch=epoch+1, updated_at=now() WHERE singleton=true');
    await pool.query('COMMIT');
  } catch (error) { await pool.query('ROLLBACK'); throw error; }
}

async function run(command) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required');
  assertDemo(url, process.env.DEMO_MODE === 'true');
  const pool = new Pool({ connectionString: url });
  try {
    if (command === 'reset') await reset(pool);
    await seed(pool);
    console.log(`${command} complete`);
  } finally { await pool.end(); }
}
if (require.main === module) run(process.argv[2] || 'seed').catch((error) => { console.error(error.message); process.exitCode = 1; });
module.exports = { assertDemo, seed, reset, phoneHash };

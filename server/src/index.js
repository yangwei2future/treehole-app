const express = require('express');
const path = require('path');
const app = express();

app.use((req, res, next) => { res.header("Access-Control-Allow-Origin", "*"); res.header("Access-Control-Allow-Headers", "*"); res.header("Access-Control-Allow-Methods", "*"); next(); });
app.use(express.json());

const PORT = process.env.PORT || 3001;
const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.DATABASE_URL || 'postgres://localhost:5432/treehole' });

// ====== AUTH ======
function authenticate(req, res, next) {
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  try { req.userId = require('jsonwebtoken').verify(token, process.env.JWT_SECRET || 'dev-secret').id; next(); }
  catch { res.status(401).json({ code: 1001, message: '未登录' }); }
}

// ====== API ROUTES ======
app.post('/api/auth/login', async (req, res) => {
  const { phone } = req.body;
  let user = await pool.query('SELECT * FROM users WHERE phone = $1', [phone]);
  if (user.rows.length === 0) {
    user = await pool.query(`INSERT INTO users (phone, nickname, avatar, bio, city, gender, tier, coins, last_coin_refresh)
      VALUES ($1,'','','','未知地区','','FREE',3,'') RETURNING *`, [phone]);
  }
  const token = require('jsonwebtoken').sign({ id: user.rows[0].id }, process.env.JWT_SECRET || 'dev-secret');
  res.json({ code: 0, token, user: user.rows[0] });
});

app.get('/api/user/profile', authenticate, async (req, res) => {
  const u = await pool.query('SELECT * FROM users WHERE id = $1', [req.userId]);
  res.json({ code: 0, user: u.rows[0] });
});

app.put('/api/user/profile', authenticate, async (req, res) => {
  const { nickname, avatar, bio, gender } = req.body;
  await pool.query('UPDATE users SET nickname=$1, avatar=$2, bio=$3, gender=$4 WHERE id=$5', [nickname, avatar, bio, gender, req.userId]);
  res.json({ code: 0 });
});

app.post('/api/posts', authenticate, async (req, res) => {
  const { text, max_fishers = 1 } = req.body;
  const u = await pool.query('SELECT * FROM users WHERE id = $1', [req.userId]);
  const r = await pool.query(`INSERT INTO posts (author_id, text, max_fishers, fished_count, city, gender, status, created_at)
    VALUES ($1,$2,$3,0,$4,$5,$6,NOW()) RETURNING id`, [req.userId, text, max_fishers, u.rows[0].city, u.rows[0].gender, '待捞']);
  res.json({ code: 0, post_id: r.rows[0].id });
});

app.get('/api/posts', authenticate, async (req, res) => {
  const { filter = 'random', page = 1, pageSize = 20 } = req.query;
  const u = await pool.query('SELECT * FROM users WHERE id = $1', [req.userId]);
  let conditions = ["author_id != $1", "status IN ('待捞','已捞完')"];
  const params = [req.userId];
  if (filter === 'city') { conditions.push('city = $2'); params.push(u.rows[0].city); }
  if (filter === 'gender') { conditions.push('gender = $2'); params.push(u.rows[0].gender); }
  const myFished = await pool.query('SELECT post_id FROM fishes WHERE fisher_id = $1', [req.userId]);
  if (myFished.rows.length > 0) { conditions.push('id NOT IN (' + myFished.rows.map(r => r.post_id).join(',') + ')'); }
  const count = await pool.query('SELECT COUNT(*) FROM posts WHERE ' + conditions.join(' AND '), params);
  const list = await pool.query('SELECT * FROM posts WHERE ' + conditions.join(' AND ') + ' ORDER BY created_at DESC LIMIT $' + (params.length + 1) + ' OFFSET $' + (params.length + 2), [...params, pageSize, (page - 1) * pageSize]);
  res.json({ code: 0, posts: list.rows, total: parseInt(count.rows[0].count) });
});

app.post('/api/posts/:id/fish', authenticate, async (req, res) => {
  const { id } = req.params;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const post = await client.query('SELECT * FROM posts WHERE id = $1 FOR UPDATE', [id]);
    if (!post.rows[0] || post.rows[0].fished_count >= post.rows[0].max_fishers) { await client.query('ROLLBACK'); return res.json({ code: 3002, message: '已捞完' }); }
    const user = await client.query('SELECT * FROM users WHERE id = $1 FOR UPDATE', [req.userId]);
    if (user.rows[0].coins < 1) { await client.query('ROLLBACK'); return res.json({ code: 2001, message: '金币不足' }); }
    await client.query('UPDATE users SET coins = coins - 1 WHERE id = $1', [req.userId]);
    await client.query('UPDATE posts SET fished_count = fished_count + 1 WHERE id = $1', [id]);
    await client.query('INSERT INTO fishes (post_id, fisher_id, status, fished_at) VALUES ($1,$2,$3,NOW())', [id, req.userId, '已捞取']);
    await client.query('INSERT INTO coin_ledger (user_id, type, amount, created_at) VALUES ($1,$2,$3,NOW())', [req.userId, '捞取', -1]);
    await client.query('COMMIT');
    res.json({ code: 0 });
  } catch (e) { await client.query('ROLLBACK'); res.status(500).json({ code: 9999, message: e.message }); }
  finally { client.release(); }
});

app.post('/api/conversations', authenticate, async (req, res) => {
  const { post_id, text } = req.body;
  const post = await pool.query('SELECT * FROM posts WHERE id = $1', [post_id]);
  if (!post.rows[0]) return res.json({ code: 3001 });
  const conv = await pool.query('INSERT INTO conversations (post_id, users, last_message_at) VALUES ($1,$2,NOW()) RETURNING id', [post_id, [req.userId, post.rows[0].author_id]]);
  await pool.query('INSERT INTO messages (conversation_id, sender_id, text, status, created_at) VALUES ($1,$2,$3,$4,NOW())', [conv.rows[0].id, req.userId, text, '已送达']);
  await pool.query("UPDATE fishes SET status = '已回复' WHERE post_id = $1 AND fisher_id = $2", [post_id, req.userId]);
  res.json({ code: 0, conversation_id: conv.rows[0].id });
});

app.get('/api/conversations', authenticate, async (req, res) => {
  const convs = await pool.query('SELECT * FROM conversations WHERE $1 = ANY(users) ORDER BY last_message_at DESC', [req.userId]);
  res.json({ code: 0, conversations: convs.rows });
});

app.get('/api/conversations/:id/messages', authenticate, async (req, res) => {
  const msgs = await pool.query('SELECT * FROM messages WHERE conversation_id = $1 ORDER BY created_at ASC', [req.params.id]);
  res.json({ code: 0, messages: msgs.rows });
});

app.post('/api/conversations/:id/messages', authenticate, async (req, res) => {
  const { text } = req.body;
  const r = await pool.query('INSERT INTO messages (conversation_id, sender_id, text, status, created_at) VALUES ($1,$2,$3,$4,NOW()) RETURNING id', [req.params.id, req.userId, text, '已送达']);
  await pool.query('UPDATE conversations SET last_message_at = NOW() WHERE id = $1', [req.params.id]);
  res.json({ code: 0, message_id: r.rows[0].id });
});

app.post('/api/coins/refresh', authenticate, async (req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  const u = await pool.query('SELECT * FROM users WHERE id = $1', [req.userId]);
  if (u.rows[0].last_coin_refresh === today) return res.json({ code: 0, coins: u.rows[0].coins });
  const daily = u.rows[0].tier === 'L2' ? 25 : u.rows[0].tier === 'L1' ? 10 : 3;
  await pool.query('UPDATE users SET coins = $1, last_coin_refresh = $2 WHERE id = $3', [daily, today, req.userId]);
  await pool.query('INSERT INTO coin_ledger (user_id, type, amount, created_at) VALUES ($1,$2,$3,NOW())', [req.userId, '每日刷新', daily]);
  res.json({ code: 0, coins: daily, refreshed: true });
});

app.get('/api/coins/ledger', authenticate, async (req, res) => {
  const r = await pool.query('SELECT * FROM coin_ledger WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50', [req.userId]);
  res.json({ code: 0, records: r.rows });
});

app.post('/api/reports', authenticate, async (req, res) => {
  await pool.query('INSERT INTO reports (reporter_id, target_type, target_id, reason, status, created_at) VALUES ($1,$2,$3,$4,$5,NOW())', [req.userId, req.body.target_type, req.body.target_id, req.body.reason, '待处理']);
  res.json({ code: 0, message: '举报已受理' });
});

// ====== STATIC & SPA FALLBACK ======
app.use(express.static(path.join(__dirname, '..', '..', 'dist')));
app.use((req, res) => { res.sendFile(path.join(__dirname, '..', '..', 'dist', 'index.html')); });

app.listen(PORT, () => console.log('Treehole on http://localhost:' + PORT));

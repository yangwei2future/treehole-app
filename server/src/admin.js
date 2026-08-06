const crypto = require('node:crypto');
const express = require('express');
const { AppError, conflict, validation } = require('./errors');

const ACTIONS = new Set(['dismiss','warn','remove_content','suspend_user']);

function safeEqual(left, right) {
  const a = Buffer.from(String(left || ''));
  const b = Buffer.from(String(right || ''));
  return a.length === b.length && crypto.timingSafeEqual(a,b);
}

function adminAuth(config) {
  return (req,_res,next) => {
    if (!config.adminToken) return next(new AppError(503,'ADMIN_DISABLED','运营后台尚未配置'));
    if (!safeEqual(req.get('X-Admin-Token'),config.adminToken)) return next(new AppError(401,'ADMIN_UNAUTHENTICATED','管理员口令不正确'));
    return next();
  };
}

function createAdminRouter({ pool, config, getSocketCount = () => 0 }) {
  const router = express.Router();
  router.use(adminAuth(config));

  router.get('/overview', async (_req,res,next) => {
    const started = Date.now();
    try {
      const metrics = await pool.query(`SELECT
        (SELECT count(*)::int FROM app_users WHERE phone_hash NOT LIKE 'system:%') users_total,
        (SELECT count(*)::int FROM app_users WHERE created_at>=current_date AND phone_hash NOT LIKE 'system:%') users_today,
        (SELECT count(*)::int FROM app_users WHERE account_status='suspended') users_suspended,
        (SELECT count(*)::int FROM posts_v2 WHERE content_state='active') posts_active,
        (SELECT count(*)::int FROM posts_v2 WHERE created_at>=current_date AND content_state='active') posts_today,
        (SELECT count(*)::int FROM conversations_v2) conversations_total,
        (SELECT count(*)::int FROM messages_v2 WHERE created_at>=current_date AND content_state='active') messages_today,
        (SELECT count(*)::int FROM reports_v2 WHERE status='received') reports_pending,
        (SELECT count(*)::int FROM reports_v2 WHERE reviewed_at>=current_date) reports_reviewed_today`);
      const trend = await pool.query(`SELECT series_day::date::text AS day,COALESCE(count(r.id),0)::int AS count FROM generate_series(current_date-6,current_date,interval '1 day') AS days(series_day) LEFT JOIN reports_v2 r ON r.created_at>=series_day AND r.created_at<series_day+interval '1 day' GROUP BY series_day ORDER BY series_day`);
      const reasons = await pool.query(`SELECT reason,count(*)::int count FROM reports_v2 WHERE created_at>=now()-interval '30 days' GROUP BY reason ORDER BY count DESC,reason LIMIT 6`);
      const migration = await pool.query('SELECT version FROM schema_migrations ORDER BY applied_at DESC LIMIT 1');
      return res.json({ code:0,data:{ ...metrics.rows[0], report_trend:trend.rows, report_reasons:reasons.rows, system:{ database:'healthy', database_latency_ms:Date.now()-started, socket_connections:Number(getSocketCount()||0), uptime_seconds:Math.floor(process.uptime()), schema_version:migration.rows[0]?.version||null } } });
    } catch (error) { return next(error); }
  });

  router.get('/reports', async (req,res,next) => {
    try {
      const status = req.query.status === 'resolved' ? 'resolved' : 'received';
      const result = await pool.query(`SELECT r.id,r.target_type,r.target_id,r.reason,r.detail,r.status,r.resolution,r.created_at,r.reviewed_at,reporter.nickname reporter_nickname,subject.id subject_user_id,subject.nickname subject_nickname,subject.account_status FROM reports_v2 r JOIN app_users reporter ON reporter.id=r.reporter_id LEFT JOIN app_users subject ON subject.id=r.subject_user_id WHERE ($1='received' AND r.status='received') OR ($1='resolved' AND r.status='resolved') ORDER BY CASE WHEN r.status='received' THEN r.created_at END ASC,r.created_at DESC,r.id DESC LIMIT 100`,[status]);
      return res.json({ code:0,data:{ items:result.rows.map((row)=>({ ...row,id:String(row.id),target_id:String(row.target_id),subject_user_id:row.subject_user_id?String(row.subject_user_id):null })) } });
    } catch (error) { return next(error); }
  });

  router.get('/reports/:id', async (req,res,next) => {
    try {
      const result = await pool.query(`SELECT r.*,reporter.nickname reporter_nickname,subject.nickname subject_nickname,subject.account_status FROM reports_v2 r JOIN app_users reporter ON reporter.id=r.reporter_id LEFT JOIN app_users subject ON subject.id=r.subject_user_id WHERE r.id=$1`,[req.params.id]);
      if (!result.rows[0]) throw new AppError(404,'NOT_FOUND','举报工单不存在');
      const row=result.rows[0];
      return res.json({ code:0,data:{ ...row,id:String(row.id),reporter_id:String(row.reporter_id),target_id:String(row.target_id),subject_user_id:row.subject_user_id?String(row.subject_user_id):null } });
    } catch (error) { return next(error); }
  });

  router.post('/reports/:id/resolve', async (req,res,next) => {
    const action=String(req.body.action||''), note=String(req.body.note||'').trim();
    if (!ACTIONS.has(action)) return next(validation({action:['请选择有效的处理动作']}));
    if (note.length>500) return next(validation({note:['处理备注最多 500 个字符']}));
    const client=await pool.connect();
    try {
      await client.query('BEGIN');
      const report=(await client.query('SELECT * FROM reports_v2 WHERE id=$1 FOR UPDATE',[req.params.id])).rows[0];
      if (!report) throw new AppError(404,'NOT_FOUND','举报工单不存在');
      if (report.status!=='received') throw conflict('REPORT_ALREADY_RESOLVED','该举报已经处理完成');
      if (action==='remove_content') {
        if (report.target_type==='post') await client.query(`UPDATE posts_v2 SET content_state='removed' WHERE id=$1`,[report.target_id]);
        else if (report.target_type==='message') await client.query(`UPDATE messages_v2 SET content_state='removed' WHERE id=$1`,[report.target_id]);
        else throw validation({action:['只有树洞或消息举报可以直接下架内容']});
      }
      if (action==='suspend_user') {
        if (!report.subject_user_id) throw validation({action:['该举报没有可封禁的目标账号']});
        await client.query(`UPDATE app_users SET account_status='suspended',updated_at=now() WHERE id=$1`,[report.subject_user_id]);
        await client.query(`UPDATE conversations_v2 c SET permanently_read_only=true WHERE EXISTS(SELECT 1 FROM conversation_members m WHERE m.conversation_id=c.id AND m.user_id=$1)`,[report.subject_user_id]);
      }
      const resolution={ dismiss:'dismissed',warn:'warned',remove_content:'content_removed',suspend_user:'user_suspended' }[action];
      const updated=(await client.query(`UPDATE reports_v2 SET status='resolved',resolution=$2,review_note=$3,reviewed_at=now() WHERE id=$1 RETURNING id,status,resolution,reviewed_at`,[report.id,resolution,note])).rows[0];
      await client.query('COMMIT');
      return res.json({ code:0,data:{ ...updated,id:String(updated.id) } });
    } catch (error) { await client.query('ROLLBACK'); return next(error); }
    finally { client.release(); }
  });

  return router;
}

module.exports = { createAdminRouter };

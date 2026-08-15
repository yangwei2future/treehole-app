const { notFound } = require('../errors');

class Repositories {
  async userById(db, id, lock = false) {
    const result = await db.query(`SELECT id,nickname,bio,city,gender,avatar_data,tier,profile_version,created_at FROM app_users WHERE id=$1 ${lock ? 'FOR UPDATE' : ''}`, [id]);
    if (!result.rows[0]) throw notFound();
    return result.rows[0];
  }
  async balance(db, userId, walletType = 'receive') {
    const result = await db.query('SELECT COALESCE(SUM(amount),0)::int balance FROM coin_ledger_v2 WHERE user_id=$1 AND wallet_type=$2', [userId,walletType]);
    return result.rows[0].balance;
  }
  async scopedPost(db, id, userId, lock = false) {
    const result = await db.query(`SELECT p.*,u.nickname author_nickname,u.avatar_data author_avatar,u.city author_city,COALESCE((SELECT count(*) FROM invitations i WHERE i.post_id=p.id AND i.status IN ('pending','accepted')),0)::int occupied FROM posts_v2 p JOIN app_users u ON u.id=p.author_id WHERE p.id=$1 AND p.content_state='active' AND u.status='active' AND u.account_status='active' AND NOT EXISTS (SELECT 1 FROM blocks b WHERE b.active AND ((b.blocker_id=$2 AND b.blocked_id=p.author_id) OR (b.blocker_id=p.author_id AND b.blocked_id=$2))) ${lock ? 'FOR UPDATE OF p' : ''}`, [id, userId]);
    if (!result.rows[0]) throw notFound();
    return result.rows[0];
  }
  async scopedPostAnchor(db, id, userId, lock = false) {
    const result = await db.query(`SELECT p.*,u.nickname author_nickname,u.avatar_data author_avatar,u.city author_city FROM posts_v2 p JOIN app_users u ON u.id=p.author_id WHERE p.id=$1 AND p.content_state='active' AND u.status='active' AND u.account_status='active' AND NOT EXISTS (SELECT 1 FROM blocks b WHERE b.active AND ((b.blocker_id=$2 AND b.blocked_id=p.author_id) OR (b.blocker_id=p.author_id AND b.blocked_id=$2))) ${lock ? 'FOR UPDATE OF p' : ''}`, [id, userId]);
    if (!result.rows[0]) throw notFound();
    return result.rows[0];
  }
  async scopedInvitation(db, id, userId, lock = false) {
    const result = await db.query(`SELECT i.*,p.body AS post_body FROM invitations i JOIN posts_v2 p ON p.id=i.post_id WHERE i.id=$1 AND $2 IN(i.inviter_id,i.post_author_id) ${lock ? 'FOR UPDATE OF i' : ''}`, [id, userId]);
    if (!result.rows[0]) throw notFound();
    return result.rows[0];
  }
  async scopedConversation(db, id, userId, lock = false) {
    const result = await db.query(`SELECT c.*,i.post_id,i.inviter_id,i.post_author_id,p.body AS post_body,other.user_id AS other_user_id,u.nickname,u.avatar_data,u.city,u.phone_hash FROM conversations_v2 c JOIN invitations i ON i.id=c.invitation_id JOIN posts_v2 p ON p.id=i.post_id JOIN conversation_members cm ON cm.conversation_id=c.id AND cm.user_id=$2 AND cm.deleted_at IS NULL JOIN conversation_members other ON other.conversation_id=c.id AND other.user_id<>$2 JOIN app_users u ON u.id=other.user_id WHERE c.id=$1 ${lock ? 'FOR UPDATE OF c' : ''}`, [id, userId]);
    if (!result.rows[0]) throw notFound();
    return result.rows[0];
  }
}

module.exports = { Repositories };

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const EXPO_TOKEN_PATTERN = /^(ExponentPushToken|ExpoPushToken)\[[^\]]+\]$/;

function createPushNotifications({ pool, fetchImpl = globalThis.fetch, accessToken = null }) {
  async function register(userId, { token, installation_id: installationId, platform }) {
    const normalizedToken = String(token || '').trim();
    const normalizedInstallationId = String(installationId || '').trim();
    if (!EXPO_TOKEN_PATTERN.test(normalizedToken)) throw Object.assign(new Error('推送令牌无效'), { status:422, code:'VALIDATION_FAILED' });
    if (!normalizedInstallationId || normalizedInstallationId.length > 128 || !['android','ios'].includes(platform)) {
      throw Object.assign(new Error('设备信息无效'), { status:422, code:'VALIDATION_FAILED' });
    }
    await pool.query('DELETE FROM push_notification_tokens WHERE expo_push_token=$1 AND user_id<>$2', [normalizedToken, userId]);
    await pool.query(
      `INSERT INTO push_notification_tokens(user_id,expo_push_token,installation_id,platform)
       VALUES($1,$2,$3,$4)
       ON CONFLICT(user_id,installation_id) DO UPDATE SET
         expo_push_token=excluded.expo_push_token,platform=excluded.platform,updated_at=now()`,
      [userId, normalizedToken, normalizedInstallationId, platform],
    );
    await pool.query(
      `DELETE FROM push_notification_tokens
        WHERE user_id=$1 AND installation_id=$2 AND expo_push_token<>$3`,
      [userId, normalizedInstallationId, normalizedToken],
    );
    return { registered:true };
  }

  async function unregister(userId, token) {
    await pool.query('DELETE FROM push_notification_tokens WHERE user_id=$1 AND expo_push_token=$2', [userId, String(token || '')]);
    return { registered:false };
  }

  async function notifyConversationMessage(conversationId, senderId, message) {
    if (typeof fetchImpl !== 'function') return;
    const result = await pool.query(
      `SELECT DISTINCT pt.expo_push_token,u.nickname,
              (SELECT count(*)::int
                 FROM conversation_members mine
                 JOIN messages_v2 m ON m.conversation_id=mine.conversation_id
                  AND m.sender_id<>mine.user_id AND m.content_state='active'
                 LEFT JOIN conversation_reads cr ON cr.conversation_id=mine.conversation_id AND cr.user_id=mine.user_id
                WHERE mine.user_id=pt.user_id AND m.id>COALESCE(cr.last_read_message_id,0)) total_unread
         FROM conversation_members cm
         JOIN push_notification_tokens pt ON pt.user_id=cm.user_id
         JOIN app_users u ON u.id=$2
        WHERE cm.conversation_id=$1 AND cm.user_id<>$2`,
      [conversationId, senderId],
    );
    if (!result.rows.length) return;
    const preview = message?.type === 'image' || message?.message_type === 'image' ? '[图片]' : String(message?.text || message?.body || '发来一条消息').slice(0, 100);
    const payloads = result.rows.map((row) => ({
      to:row.expo_push_token,
      title:row.nickname || '新消息',
      body:preview,
      sound:'default',
      channelId:'messages',
      badge:Number(row.total_unread) || 1,
      data:{ type:'conversation', conversationId:String(conversationId), url:`treehole://conversations/${conversationId}` },
    }));
    const headers = { Accept:'application/json', 'Content-Type':'application/json' };
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    const response = await fetchImpl(EXPO_PUSH_URL, {
      method:'POST',
      headers,
      body:JSON.stringify(payloads),
    });
    if (!response.ok) throw new Error(`Expo push request failed: ${response.status}`);
    const tickets = await response.json().catch(() => null);
    const invalidTokens = (tickets?.data || []).flatMap((ticket, index) =>
      ticket?.details?.error === 'DeviceNotRegistered' ? [payloads[index].to] : []);
    if (invalidTokens.length) await pool.query('DELETE FROM push_notification_tokens WHERE expo_push_token=ANY($1::text[])', [invalidTokens]);
  }

  return { register, unregister, notifyConversationMessage };
}

module.exports = { createPushNotifications, EXPO_TOKEN_PATTERN };

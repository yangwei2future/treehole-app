INSERT INTO app_users(phone_hash,nickname,bio,tier)
VALUES(
  'system:community-guidelines-assistant',
  '社区规范助手',
  '负责发送举报受理与社区安全相关通知',
  'L2'
)
ON CONFLICT(phone_hash) DO UPDATE
SET nickname=excluded.nickname,
    bio=excluded.bio,
    tier=excluded.tier,
    updated_at=now();

INSERT INTO posts_v2(author_id,topic,response_preference,body,max_responses,content_state)
SELECT id,'other','listen','社区规范通知',1,'hidden'
FROM app_users
WHERE phone_hash='system:community-guidelines-assistant'
  AND NOT EXISTS (
    SELECT 1
    FROM posts_v2
    WHERE author_id=app_users.id
      AND body='社区规范通知'
  );

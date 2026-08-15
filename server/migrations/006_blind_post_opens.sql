CREATE TABLE IF NOT EXISTS post_opens (
  user_id bigint NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  post_id bigint NOT NULL REFERENCES posts_v2(id) ON DELETE CASCADE,
  opened_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id,post_id)
);

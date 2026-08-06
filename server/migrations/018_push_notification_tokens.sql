CREATE TABLE push_notification_tokens (
  id bigserial PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  expo_push_token text NOT NULL UNIQUE,
  installation_id text NOT NULL,
  platform text NOT NULL CHECK (platform IN ('android', 'ios')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, installation_id)
);

CREATE INDEX push_notification_tokens_user_id_idx
  ON push_notification_tokens(user_id);

COMMENT ON TABLE push_notification_tokens IS '用户设备的 Expo 推送令牌；同一安装切换账号时令牌会重新绑定';
COMMENT ON COLUMN push_notification_tokens.user_id IS '当前接收通知的用户 ID';
COMMENT ON COLUMN push_notification_tokens.expo_push_token IS 'Expo Push Service 设备令牌';
COMMENT ON COLUMN push_notification_tokens.installation_id IS '客户端本次应用安装的稳定随机标识';
COMMENT ON COLUMN push_notification_tokens.platform IS '设备平台：android 或 ios';
COMMENT ON COLUMN push_notification_tokens.created_at IS '首次登记时间';
COMMENT ON COLUMN push_notification_tokens.updated_at IS '最近一次登记时间';

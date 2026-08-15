ALTER TABLE refresh_sessions
  ADD COLUMN IF NOT EXISTS rotation_request_id text,
  ADD COLUMN IF NOT EXISTS encrypted_response text,
  ADD COLUMN IF NOT EXISTS response_expires_at timestamptz;

COMMENT ON COLUMN refresh_sessions.rotation_request_id IS '成功轮换请求标识，用于短时网络重试，不得使用 Token';
COMMENT ON COLUMN refresh_sessions.encrypted_response IS '轮换结果的短时加密副本，仅供相同请求精确重放';
COMMENT ON COLUMN refresh_sessions.response_expires_at IS '相同轮换请求允许精确重放的截止时间';

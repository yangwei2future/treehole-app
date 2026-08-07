ALTER TABLE app_users
  ADD COLUMN IF NOT EXISTS session_version bigint NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'pending_deletion', 'deleted')),
  ADD COLUMN IF NOT EXISTS access_disabled_at timestamptz,
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz,
  ADD COLUMN IF NOT EXISTS purge_completed_at timestamptz;

CREATE TABLE IF NOT EXISTS phone_credentials (
  account_id bigint PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
  phone_hmac text NOT NULL,
  phone_hmac_key_version text NOT NULL,
  phone_ciphertext text,
  cipher_key_version text,
  changed_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((phone_ciphertext IS NULL) = (cipher_key_version IS NULL)),
  UNIQUE (phone_hmac_key_version, phone_hmac)
);

CREATE TABLE IF NOT EXISTS registration_intents (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ticket_hash text NOT NULL UNIQUE,
  phone_hmac text NOT NULL,
  phone_hmac_key_version text NOT NULL,
  phone_ciphertext text NOT NULL,
  cipher_key_version text NOT NULL,
  installation_id text NOT NULL,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_account_id bigint REFERENCES app_users(id) ON DELETE SET NULL,
  completion_idempotency_key text,
  completion_request_hash text,
  encrypted_response text,
  response_expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (expires_at > created_at),
  CHECK (
    (consumed_at IS NULL AND created_account_id IS NULL)
    OR (consumed_at IS NOT NULL AND created_account_id IS NOT NULL)
  ),
  CHECK (
    (encrypted_response IS NULL AND response_expires_at IS NULL)
    OR (encrypted_response IS NOT NULL AND response_expires_at IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS registration_intents_expiry_idx
  ON registration_intents(expires_at)
  WHERE consumed_at IS NULL;

CREATE INDEX IF NOT EXISTS registration_intents_phone_idx
  ON registration_intents(phone_hmac_key_version, phone_hmac, created_at DESC);

CREATE TABLE IF NOT EXISTS refresh_sessions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id bigint NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  session_version bigint NOT NULL,
  installation_id text NOT NULL,
  issued_at timestamptz NOT NULL DEFAULT now(),
  last_rotated_at timestamptz NOT NULL DEFAULT now(),
  rolling_expires_at timestamptz NOT NULL,
  absolute_expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  revocation_reason text,
  CHECK (session_version > 0),
  CHECK (rolling_expires_at > issued_at),
  CHECK (absolute_expires_at >= rolling_expires_at),
  CHECK ((revoked_at IS NULL) = (revocation_reason IS NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS refresh_sessions_one_active_per_account_idx
  ON refresh_sessions(account_id)
  WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS refresh_sessions_account_history_idx
  ON refresh_sessions(account_id, issued_at DESC);

CREATE TABLE IF NOT EXISTS consent_acceptances (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id bigint NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  consent_type text NOT NULL CHECK (
    consent_type IN ('age_18', 'user_agreement', 'privacy_policy', 'community_guidelines')
  ),
  version text NOT NULL,
  source text NOT NULL,
  evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_id, consent_type, version)
);

CREATE INDEX IF NOT EXISTS consent_acceptances_account_idx
  ON consent_acceptances(account_id, accepted_at DESC);

CREATE TABLE IF NOT EXISTS account_security_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id bigint REFERENCES app_users(id) ON DELETE SET NULL,
  event_type text NOT NULL,
  request_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS account_security_events_account_created_idx
  ON account_security_events(account_id, created_at DESC);

-- Existing development accounts only have the historical SHA-256 lookup value.
-- Preserve it as an explicitly versioned legacy credential so the rollout can
-- authenticate and replace it after the next successful OTP verification.
-- System principals are deliberately not login-capable and receive no credential.
INSERT INTO phone_credentials (
  account_id,
  phone_hmac,
  phone_hmac_key_version,
  phone_ciphertext,
  cipher_key_version,
  changed_at
)
SELECT
  id,
  phone_hash,
  'legacy-sha256',
  NULL,
  NULL,
  updated_at
FROM app_users
WHERE phone_hash NOT LIKE 'system:%'
ON CONFLICT DO NOTHING;

-- The pre-019 database contains development/demo users only. Keep them usable
-- without inventing identity documents or birth dates; the source and evidence
-- make this compatibility grant distinguishable from a production declaration.
INSERT INTO consent_acceptances (account_id, consent_type, version, source, evidence, accepted_at)
SELECT
  users.id,
  consent.consent_type,
  CASE
    WHEN consent.consent_type = 'age_18' THEN 'self-declaration-v1'
    ELSE state.required_agreement_version
  END,
  'legacy_development_backfill',
  jsonb_build_object('legacy_demo_account', true),
  users.created_at
FROM app_users AS users
CROSS JOIN runtime_state AS state
CROSS JOIN (
  VALUES
    ('age_18'::text),
    ('user_agreement'::text),
    ('privacy_policy'::text),
    ('community_guidelines'::text)
) AS consent(consent_type)
WHERE users.phone_hash NOT LIKE 'system:%'
ON CONFLICT DO NOTHING;

COMMENT ON COLUMN app_users.session_version IS '账号当前会话版本；登录、退出或安全事件递增后使旧令牌失效';
COMMENT ON COLUMN app_users.status IS '账号生命周期状态：active、pending_deletion 或 deleted';
COMMENT ON COLUMN app_users.access_disabled_at IS '账号业务访问被禁用的时间';
COMMENT ON COLUMN app_users.deleted_at IS '账号被永久墓碑化的时间';
COMMENT ON COLUMN app_users.purge_completed_at IS '账号关联敏感数据完成物理清理的时间';

COMMENT ON TABLE phone_credentials IS '账号的版本化手机号查询凭证和加密密文；系统账号无此记录';
COMMENT ON COLUMN phone_credentials.account_id IS '凭证所属内部账号 ID';
COMMENT ON COLUMN phone_credentials.phone_hmac IS '手机号的 keyed-HMAC 查询值；legacy-sha256 仅用于开发数据过渡';
COMMENT ON COLUMN phone_credentials.phone_hmac_key_version IS '生成手机号查询值的密钥版本';
COMMENT ON COLUMN phone_credentials.phone_ciphertext IS '采用 AES-GCM 加密的 E.164 手机号密文；legacy 记录为空';
COMMENT ON COLUMN phone_credentials.cipher_key_version IS '手机号密文使用的加密密钥版本；legacy 记录为空';
COMMENT ON COLUMN phone_credentials.changed_at IS '手机号凭证最近一次更新或迁移时间';

COMMENT ON TABLE registration_intents IS 'OTP 验证成功后创建的一次性首次注册意图，PostgreSQL 为持久真相';
COMMENT ON COLUMN registration_intents.id IS '注册意图内部主键';
COMMENT ON COLUMN registration_intents.ticket_hash IS '客户端高熵注册票据的服务端哈希，绝不保存票据明文';
COMMENT ON COLUMN registration_intents.phone_hmac IS '待注册手机号的 keyed-HMAC 查询值';
COMMENT ON COLUMN registration_intents.phone_hmac_key_version IS '待注册手机号 HMAC 的密钥版本';
COMMENT ON COLUMN registration_intents.phone_ciphertext IS '待注册 E.164 手机号的 AES-GCM 密文';
COMMENT ON COLUMN registration_intents.cipher_key_version IS '待注册手机号密文的加密密钥版本';
COMMENT ON COLUMN registration_intents.installation_id IS '发起注册的应用安装实例标识';
COMMENT ON COLUMN registration_intents.expires_at IS '注册票据失效时间，默认业务有效期为十分钟';
COMMENT ON COLUMN registration_intents.consumed_at IS '注册事务成功消费票据的时间';
COMMENT ON COLUMN registration_intents.created_account_id IS '该注册意图最终创建的内部账号 ID';
COMMENT ON COLUMN registration_intents.completion_idempotency_key IS '完成注册请求的幂等键';
COMMENT ON COLUMN registration_intents.completion_request_hash IS '完成注册请求规范化参数的哈希';
COMMENT ON COLUMN registration_intents.encrypted_response IS '短期保存的加密 Token 响应，用于相同幂等请求精确重放';
COMMENT ON COLUMN registration_intents.response_expires_at IS '加密 Token 响应允许重放的截止时间';
COMMENT ON COLUMN registration_intents.created_at IS '注册意图创建时间';

COMMENT ON TABLE refresh_sessions IS '单设备会话的 Refresh Token 哈希及轮换状态';
COMMENT ON COLUMN refresh_sessions.id IS 'Refresh 会话内部主键';
COMMENT ON COLUMN refresh_sessions.account_id IS '会话所属内部账号 ID';
COMMENT ON COLUMN refresh_sessions.token_hash IS '当前 Refresh Token 的加密哈希，禁止保存明文';
COMMENT ON COLUMN refresh_sessions.session_version IS '签发该会话时对应的账号会话版本';
COMMENT ON COLUMN refresh_sessions.installation_id IS '持有该会话的应用安装实例标识';
COMMENT ON COLUMN refresh_sessions.issued_at IS 'Refresh 会话首次签发时间';
COMMENT ON COLUMN refresh_sessions.last_rotated_at IS 'Refresh Token 最近一次成功轮换时间';
COMMENT ON COLUMN refresh_sessions.rolling_expires_at IS '滚动有效期截止时间，业务目标为最近轮换后三十天';
COMMENT ON COLUMN refresh_sessions.absolute_expires_at IS '绝对有效期截止时间，业务上限为首次签发后一百八十天';
COMMENT ON COLUMN refresh_sessions.revoked_at IS '会话被撤销的时间，空值表示仍可参与验证';
COMMENT ON COLUMN refresh_sessions.revocation_reason IS '会话撤销原因，不得包含 Token 或手机号';

COMMENT ON TABLE consent_acceptances IS '账号的成年声明和各类协议接受证据';
COMMENT ON COLUMN consent_acceptances.id IS '接受记录内部主键';
COMMENT ON COLUMN consent_acceptances.account_id IS '接受声明或协议的内部账号 ID';
COMMENT ON COLUMN consent_acceptances.consent_type IS '证据类型：成年声明、用户协议、隐私政策或社区规范';
COMMENT ON COLUMN consent_acceptances.version IS '所接受声明或协议的版本';
COMMENT ON COLUMN consent_acceptances.source IS '接受来源，例如 registration 或 legacy_development_backfill';
COMMENT ON COLUMN consent_acceptances.evidence IS '不含身份证和出生日期的最小化声明证据';
COMMENT ON COLUMN consent_acceptances.accepted_at IS '用户确认声明或协议的服务端时间';

COMMENT ON TABLE account_security_events IS '登录、令牌重放和账号安全操作的最小化审计事件';
COMMENT ON COLUMN account_security_events.id IS '安全事件内部主键';
COMMENT ON COLUMN account_security_events.account_id IS '事件关联的内部账号 ID，账号清理后可为空';
COMMENT ON COLUMN account_security_events.event_type IS '安全事件类型代码';
COMMENT ON COLUMN account_security_events.request_id IS '关联请求标识，不得使用访问令牌作为标识';
COMMENT ON COLUMN account_security_events.metadata IS '不含手机号、验证码、Token 和聊天正文的结构化元数据';
COMMENT ON COLUMN account_security_events.created_at IS '安全事件发生时间';

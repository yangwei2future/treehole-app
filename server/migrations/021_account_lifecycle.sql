CREATE TABLE IF NOT EXISTS phone_change_intents (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id bigint NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  ticket_hash text NOT NULL UNIQUE,
  installation_id text NOT NULL,
  current_phone_hmac text NOT NULL,
  current_phone_hmac_key_version text NOT NULL,
  new_phone_hmac text,
  new_phone_hmac_key_version text,
  new_phone_ciphertext text,
  new_cipher_key_version text,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  idempotency_key text,
  request_hash text,
  result_response jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (expires_at > created_at),
  CHECK ((new_phone_hmac IS NULL) = (new_phone_ciphertext IS NULL))
);
CREATE INDEX IF NOT EXISTS phone_change_intents_account_idx ON phone_change_intents(account_id, created_at DESC);

CREATE TABLE IF NOT EXISTS deletion_requests (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id bigint NOT NULL REFERENCES app_users(id),
  deletion_generation integer NOT NULL,
  request_kind text NOT NULL CHECK (request_kind IN ('user','admin')),
  state text NOT NULL CHECK (state IN ('scheduled','executing','completed','cancelled','failed')),
  requested_at timestamptz NOT NULL DEFAULT now(),
  execute_after timestamptz NOT NULL,
  claimed_at timestamptz,
  lease_owner text,
  lease_expires_at timestamptz,
  attempt_count integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  cancelled_at timestamptz,
  purge_completed_at timestamptz,
  avatar_cleanup_path text,
  ledger_command_id text,
  ledger_confirmed_at timestamptz,
  failure_code text,
  idempotency_key text NOT NULL,
  request_hash text,
  result_response jsonb,
  encrypted_response text,
  response_expires_at timestamptz,
  recovery_ticket_hash text,
  recovery_ticket_ciphertext text,
  recovery_installation_id text,
  recovery_expires_at timestamptz,
  cancel_idempotency_key text,
  cancel_request_hash text,
  cancel_result_response jsonb,
  cancel_encrypted_response text,
  cancel_response_expires_at timestamptz,
  admin_actor text,
  admin_rule_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_id, deletion_generation),
  UNIQUE (account_id, idempotency_key)
);
CREATE UNIQUE INDEX IF NOT EXISTS deletion_requests_one_open_idx ON deletion_requests(account_id) WHERE state IN ('scheduled','executing');
CREATE INDEX IF NOT EXISTS deletion_requests_due_idx ON deletion_requests(next_attempt_at, execute_after, id) WHERE state='scheduled';

CREATE TABLE IF NOT EXISTS phone_banlist (
  phone_hmac_key_version text NOT NULL,
  phone_hmac text NOT NULL,
  deletion_request_id bigint NOT NULL REFERENCES deletion_requests(id),
  rule_code text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (phone_hmac_key_version, phone_hmac)
);

CREATE TABLE IF NOT EXISTS admin_deletion_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  admin_actor text NOT NULL,
  target_account_id bigint NOT NULL,
  rule_code text NOT NULL,
  request_id text NOT NULL UNIQUE,
  request_hash text NOT NULL,
  deletion_request_id bigint REFERENCES deletion_requests(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS account_outbox_events (
  id uuid PRIMARY KEY,
  account_id bigint NOT NULL,
  event_type text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  delivered_at timestamptz
);
CREATE INDEX IF NOT EXISTS account_outbox_pending_idx ON account_outbox_events(created_at, id) WHERE delivered_at IS NULL;

CREATE OR REPLACE FUNCTION enforce_conversation_permanent_read_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM conversations_v2 WHERE id=NEW.conversation_id AND permanently_read_only=true) THEN
    RAISE EXCEPTION 'conversation is permanently read only' USING ERRCODE='23514',CONSTRAINT='messages_v2_conversation_read_only';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS messages_v2_permanent_read_only_guard ON messages_v2;
CREATE TRIGGER messages_v2_permanent_read_only_guard BEFORE INSERT OR UPDATE ON messages_v2 FOR EACH ROW EXECUTE FUNCTION enforce_conversation_permanent_read_only();

COMMENT ON TABLE phone_change_intents IS '手机号双验证码换绑的 PostgreSQL 一次性操作意图';
COMMENT ON COLUMN phone_change_intents.ticket_hash IS '客户端高熵换绑票据的 SHA-256 哈希';
COMMENT ON COLUMN phone_change_intents.current_phone_hmac IS '完成当前手机号验证时绑定的 HMAC';
COMMENT ON COLUMN phone_change_intents.new_phone_ciphertext IS '通过新号码 OTP 后待替换的 E.164 手机号密文';
COMMENT ON COLUMN phone_change_intents.id IS '换绑意图内部主键';
COMMENT ON COLUMN phone_change_intents.account_id IS '发起换绑的内部账号 ID';
COMMENT ON COLUMN phone_change_intents.installation_id IS '发起敏感操作的安装实例标识';
COMMENT ON COLUMN phone_change_intents.current_phone_hmac_key_version IS '当前手机号 HMAC 的密钥版本';
COMMENT ON COLUMN phone_change_intents.new_phone_hmac IS '通过 OTP 的新手机号 HMAC';
COMMENT ON COLUMN phone_change_intents.new_phone_hmac_key_version IS '新手机号 HMAC 的密钥版本';
COMMENT ON COLUMN phone_change_intents.new_cipher_key_version IS '新手机号密文的加密密钥版本';
COMMENT ON COLUMN phone_change_intents.expires_at IS '换绑票据截止时间';
COMMENT ON COLUMN phone_change_intents.consumed_at IS '换绑成功消费时间';
COMMENT ON COLUMN phone_change_intents.idempotency_key IS '换绑完成请求幂等键';
COMMENT ON COLUMN phone_change_intents.request_hash IS '换绑完成请求规范化参数哈希，用于拒绝同键异参';
COMMENT ON COLUMN phone_change_intents.result_response IS '换绑完成的非敏感稳定响应';
COMMENT ON COLUMN phone_change_intents.created_at IS '换绑意图创建时间';
COMMENT ON TABLE deletion_requests IS '用户冷静期注销与管理员立即删除的幂等任务状态';
COMMENT ON COLUMN deletion_requests.deletion_generation IS '同一账号递增的删除代次，与账号 ID 组成任务幂等键';
COMMENT ON COLUMN deletion_requests.state IS 'scheduled、executing、completed、cancelled 或 failed';
COMMENT ON COLUMN deletion_requests.ledger_command_id IS '独立签名删除账本返回的命令标识';
COMMENT ON COLUMN deletion_requests.recovery_ticket_hash IS '受限恢复票据哈希，不保存票据明文';
COMMENT ON COLUMN deletion_requests.recovery_ticket_ciphertext IS '当前受限恢复票据的加密副本，用于同安装实例重新验证';
COMMENT ON COLUMN deletion_requests.recovery_installation_id IS '当前恢复票据绑定的安装实例标识';
COMMENT ON COLUMN deletion_requests.id IS '删除请求内部主键';
COMMENT ON COLUMN deletion_requests.account_id IS '被删除或申请注销的内部账号 ID';
COMMENT ON COLUMN deletion_requests.request_kind IS 'user 表示用户注销，admin 表示管理员永久删除';
COMMENT ON COLUMN deletion_requests.requested_at IS '服务端收到删除请求的时间';
COMMENT ON COLUMN deletion_requests.execute_after IS '允许 worker 领取任务的时间';
COMMENT ON COLUMN deletion_requests.claimed_at IS 'worker 原子认领时间；认领后不可恢复';
COMMENT ON COLUMN deletion_requests.lease_owner IS '当前 worker 租约持有者随机标识';
COMMENT ON COLUMN deletion_requests.lease_expires_at IS 'worker 租约截止时间，过期后可被其他实例接管';
COMMENT ON COLUMN deletion_requests.attempt_count IS '任务累计失败尝试次数，用于指数退避';
COMMENT ON COLUMN deletion_requests.next_attempt_at IS '失败后允许下一次领取的服务端时间';
COMMENT ON COLUMN deletion_requests.completed_at IS '主库墓碑化完成时间';
COMMENT ON COLUMN deletion_requests.cancelled_at IS '冷静期内恢复账号的时间';
COMMENT ON COLUMN deletion_requests.purge_completed_at IS '敏感资料物理清理完成时间';
COMMENT ON COLUMN deletion_requests.avatar_cleanup_path IS '待幂等删除的本地头像对象路径；完成后清空';
COMMENT ON COLUMN deletion_requests.ledger_confirmed_at IS '独立删除账本确认时间';
COMMENT ON COLUMN deletion_requests.failure_code IS '最近失败的稳定错误代码，不含敏感信息';
COMMENT ON COLUMN deletion_requests.idempotency_key IS '创建删除请求的幂等键';
COMMENT ON COLUMN deletion_requests.request_hash IS '创建删除请求规范化参数哈希，用于拒绝同键异参';
COMMENT ON COLUMN deletion_requests.result_response IS '创建请求的非敏感稳定响应';
COMMENT ON COLUMN deletion_requests.encrypted_response IS '含恢复票据的创建响应加密副本';
COMMENT ON COLUMN deletion_requests.response_expires_at IS '创建请求加密响应允许精确重放的截止时间';
COMMENT ON COLUMN deletion_requests.recovery_expires_at IS '受限恢复票据过期时间，等于冷静期截止';
COMMENT ON COLUMN deletion_requests.cancel_idempotency_key IS '取消注销请求的幂等键';
COMMENT ON COLUMN deletion_requests.cancel_request_hash IS '取消注销请求规范化参数哈希，用于拒绝同键异参';
COMMENT ON COLUMN deletion_requests.cancel_result_response IS '取消注销的非敏感稳定响应';
COMMENT ON COLUMN deletion_requests.cancel_encrypted_response IS '恢复登录 Token 响应的短期加密副本';
COMMENT ON COLUMN deletion_requests.cancel_response_expires_at IS '恢复 Token 精确重放截止时间';
COMMENT ON COLUMN deletion_requests.admin_actor IS '管理员内部主体标识，不使用普通用户账号';
COMMENT ON COLUMN deletion_requests.admin_rule_code IS '管理员删除依据的规则代码';
COMMENT ON COLUMN deletion_requests.created_at IS '删除任务创建时间';
COMMENT ON TABLE phone_banlist IS '管理员永久删除号码的版本化 HMAC 封禁集合，不保存手机号';
COMMENT ON COLUMN phone_banlist.phone_hmac_key_version IS '封禁号码 HMAC 的密钥版本';
COMMENT ON COLUMN phone_banlist.phone_hmac IS '永久封禁号码的 keyed-HMAC';
COMMENT ON COLUMN phone_banlist.deletion_request_id IS '产生封禁的管理员删除请求';
COMMENT ON COLUMN phone_banlist.rule_code IS '管理员判定规则代码';
COMMENT ON COLUMN phone_banlist.created_at IS '永久封禁记录创建时间';
COMMENT ON TABLE admin_deletion_audit IS '管理员删除的最小化永久审计，不含聊天正文和手机号';
COMMENT ON COLUMN admin_deletion_audit.id IS '管理员删除审计内部主键';
COMMENT ON COLUMN admin_deletion_audit.admin_actor IS '独立管理会话主体';
COMMENT ON COLUMN admin_deletion_audit.target_account_id IS '目标内部账号 ID';
COMMENT ON COLUMN admin_deletion_audit.rule_code IS '删除依据规则代码';
COMMENT ON COLUMN admin_deletion_audit.request_id IS '管理员请求幂等标识';
COMMENT ON COLUMN admin_deletion_audit.request_hash IS '管理员删除目标、确认值与规则代码的规范化请求哈希';
COMMENT ON COLUMN admin_deletion_audit.deletion_request_id IS '对应删除任务';
COMMENT ON COLUMN admin_deletion_audit.created_at IS '审计记录创建时间';
COMMENT ON TABLE account_outbox_events IS '账号外部副作用与实时会话失效的事务 outbox';
COMMENT ON COLUMN account_outbox_events.payload IS '不得包含手机号、验证码、Token 或聊天正文的最小事件数据';
COMMENT ON COLUMN account_outbox_events.id IS '全局唯一事件 ID，消费者据此幂等';
COMMENT ON COLUMN account_outbox_events.account_id IS '事件关联内部账号 ID';
COMMENT ON COLUMN account_outbox_events.event_type IS '过去式版本化事件类型';
COMMENT ON COLUMN account_outbox_events.created_at IS '事件与领域事务同时创建的时间';
COMMENT ON COLUMN account_outbox_events.delivered_at IS '外部消费者确认投递时间';

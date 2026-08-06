CREATE TABLE IF NOT EXISTS conversation_reads (
  conversation_id bigint NOT NULL REFERENCES conversations_v2(id) ON DELETE CASCADE,
  user_id bigint NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  last_read_message_id bigint,
  read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id,user_id)
);

CREATE INDEX IF NOT EXISTS conversation_reads_user_idx
  ON conversation_reads(user_id,conversation_id);

INSERT INTO conversation_reads(conversation_id,user_id,last_read_message_id)
SELECT member.conversation_id,member.user_id,MAX(message.id)
FROM conversation_members member
LEFT JOIN messages_v2 message ON message.conversation_id=member.conversation_id
GROUP BY member.conversation_id,member.user_id
ON CONFLICT(conversation_id,user_id) DO NOTHING;

COMMENT ON TABLE conversation_reads IS '用户在每个会话中的已读位置，用于计算会话和消息标签未读数量';
COMMENT ON COLUMN conversation_reads.conversation_id IS '会话 ID';
COMMENT ON COLUMN conversation_reads.user_id IS '读取该会话的用户 ID';
COMMENT ON COLUMN conversation_reads.last_read_message_id IS '用户最后读到的消息 ID，空值表示尚未读取任何消息';
COMMENT ON COLUMN conversation_reads.read_at IS '最近一次标记会话已读的时间';

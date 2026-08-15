ALTER TABLE conversation_members
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

CREATE INDEX IF NOT EXISTS conversation_members_visible_idx
  ON conversation_members(user_id, conversation_id)
  WHERE deleted_at IS NULL;

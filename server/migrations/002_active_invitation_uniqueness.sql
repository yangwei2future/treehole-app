ALTER TABLE invitations DROP CONSTRAINT IF EXISTS invitations_post_id_inviter_id_key;
CREATE UNIQUE INDEX IF NOT EXISTS invitations_one_active_per_user_post
  ON invitations(post_id, inviter_id)
  WHERE status IN ('pending','accepted');

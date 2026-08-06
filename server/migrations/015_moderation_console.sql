ALTER TABLE app_users
  ADD COLUMN IF NOT EXISTS account_status text NOT NULL DEFAULT 'active'
    CHECK (account_status IN ('active','suspended'));

ALTER TABLE reports_v2
  ADD COLUMN IF NOT EXISTS subject_user_id bigint REFERENCES app_users(id),
  ADD COLUMN IF NOT EXISTS resolution text,
  ADD COLUMN IF NOT EXISTS review_note text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz;

CREATE INDEX IF NOT EXISTS reports_status_created_idx ON reports_v2(status,created_at DESC,id DESC);
CREATE INDEX IF NOT EXISTS reports_subject_created_idx ON reports_v2(subject_user_id,created_at DESC,id DESC);

COMMENT ON COLUMN app_users.account_status IS '账号运营状态：active 正常、suspended 已封禁';
COMMENT ON COLUMN reports_v2.subject_user_id IS '举报所对应的被举报用户 ID';
COMMENT ON COLUMN reports_v2.resolution IS '运营处理结论：dismissed、warned、content_removed 或 user_suspended';
COMMENT ON COLUMN reports_v2.review_note IS '运营人员填写的内部处理备注';
COMMENT ON COLUMN reports_v2.reviewed_at IS '举报完成运营处理的时间';

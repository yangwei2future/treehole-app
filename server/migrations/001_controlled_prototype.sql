CREATE TABLE IF NOT EXISTS runtime_state (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  epoch bigint NOT NULL DEFAULT 1,
  required_agreement_version text NOT NULL DEFAULT '2026-08-04',
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO runtime_state (singleton) VALUES (true) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS app_users (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  phone_hash text NOT NULL UNIQUE,
  nickname text NOT NULL DEFAULT '匿名旅人',
  bio text NOT NULL DEFAULT '',
  city text,
  gender text CHECK (gender IN ('female','male','other') OR gender IS NULL),
  tier text NOT NULL DEFAULT 'FREE' CHECK (tier IN ('FREE','L1','L2')),
  profile_version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS agreements (
  user_id bigint NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  agreement_version text NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, agreement_version)
);

CREATE TABLE IF NOT EXISTS posts_v2 (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  author_id bigint NOT NULL REFERENCES app_users(id),
  topic text NOT NULL CHECK (topic IN ('emotion','relationship','work','family','other')),
  response_preference text NOT NULL CHECK (response_preference IN ('listen','advice','either')),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 200),
  max_responses smallint NOT NULL CHECK (max_responses BETWEEN 1 AND 3),
  city text,
  gender text,
  content_state text NOT NULL DEFAULT 'active' CHECK (content_state IN ('active','hidden','removed')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS invitations (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  post_id bigint NOT NULL REFERENCES posts_v2(id),
  inviter_id bigint NOT NULL REFERENCES app_users(id),
  post_author_id bigint NOT NULL REFERENCES app_users(id),
  first_message text NOT NULL CHECK (char_length(first_message) BETWEEN 1 AND 300),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','rejected','expired','cancelled','blocked')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (post_id, inviter_id)
);
CREATE INDEX IF NOT EXISTS invitations_due_idx ON invitations(expires_at) WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS conversations_v2 (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  invitation_id bigint NOT NULL UNIQUE REFERENCES invitations(id),
  permanently_read_only boolean NOT NULL DEFAULT false,
  last_message_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS conversation_members (
  conversation_id bigint NOT NULL REFERENCES conversations_v2(id) ON DELETE CASCADE,
  user_id bigint NOT NULL REFERENCES app_users(id),
  PRIMARY KEY (conversation_id, user_id)
);
CREATE TABLE IF NOT EXISTS messages_v2 (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  conversation_id bigint NOT NULL REFERENCES conversations_v2(id) ON DELETE CASCADE,
  sender_id bigint NOT NULL REFERENCES app_users(id),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 500),
  content_state text NOT NULL DEFAULT 'active' CHECK (content_state IN ('active','hidden','removed')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS messages_cursor_idx ON messages_v2(conversation_id, created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS coin_ledger_v2 (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES app_users(id),
  event_type text NOT NULL,
  event_key text NOT NULL,
  amount integer NOT NULL,
  business_date date,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, event_type, event_key)
);
CREATE UNIQUE INDEX IF NOT EXISTS coin_daily_refresh_unique ON coin_ledger_v2(user_id, event_type, business_date) WHERE event_type='daily_refresh';

CREATE TABLE IF NOT EXISTS blocks (
  blocker_id bigint NOT NULL REFERENCES app_users(id),
  blocked_id bigint NOT NULL REFERENCES app_users(id),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);

CREATE TABLE IF NOT EXISTS reports_v2 (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reporter_id bigint NOT NULL REFERENCES app_users(id),
  target_type text NOT NULL CHECK (target_type IN ('post','invitation','message','user')),
  target_id bigint NOT NULL,
  reason text NOT NULL CHECK (reason IN ('harassment','contact','self_harm','hate','spam','other')),
  detail text NOT NULL DEFAULT '',
  redacted_snapshot text NOT NULL,
  status text NOT NULL DEFAULT 'received',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  actor_id bigint NOT NULL REFERENCES app_users(id),
  operation text NOT NULL,
  key text NOT NULL,
  request_hash text NOT NULL,
  response_status integer,
  response_body jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (actor_id, operation, key)
);

CREATE INDEX IF NOT EXISTS posts_discover_idx ON posts_v2(created_at DESC, id DESC) WHERE content_state='active';
CREATE INDEX IF NOT EXISTS ledger_user_cursor_idx ON coin_ledger_v2(user_id, created_at DESC, id DESC);

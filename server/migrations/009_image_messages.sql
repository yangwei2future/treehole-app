ALTER TABLE messages_v2
  ADD COLUMN IF NOT EXISTS message_type text NOT NULL DEFAULT 'text'
    CHECK (message_type IN ('text', 'image')),
  ADD COLUMN IF NOT EXISTS media_url text;

ALTER TABLE messages_v2
  DROP CONSTRAINT IF EXISTS messages_v2_media_shape_check;

ALTER TABLE messages_v2
  ADD CONSTRAINT messages_v2_media_shape_check CHECK (
    (message_type = 'text' AND media_url IS NULL)
    OR
    (message_type = 'image' AND media_url LIKE '/uploads/messages/%')
  );

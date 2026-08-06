INSERT INTO messages_v2(conversation_id, sender_id, body, created_at)
SELECT c.id, i.post_author_id, p.body, p.created_at
FROM conversations_v2 c
JOIN invitations i ON i.id = c.invitation_id
JOIN posts_v2 p ON p.id = i.post_id
WHERE NOT EXISTS (
  SELECT 1
  FROM messages_v2 m
  WHERE m.conversation_id = c.id
    AND m.sender_id = i.post_author_id
    AND m.body = p.body
);

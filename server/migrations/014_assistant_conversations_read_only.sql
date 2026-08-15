UPDATE conversations_v2 AS conversation
SET permanently_read_only=true
WHERE EXISTS (
  SELECT 1
  FROM conversation_members member
  JOIN app_users assistant ON assistant.id=member.user_id
  WHERE member.conversation_id=conversation.id
    AND assistant.phone_hash='system:community-guidelines-assistant'
);

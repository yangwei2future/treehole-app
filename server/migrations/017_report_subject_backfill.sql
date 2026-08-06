UPDATE reports_v2 report
SET subject_user_id = CASE report.target_type
  WHEN 'post' THEN (
    SELECT post.author_id FROM posts_v2 post WHERE post.id=report.target_id
  )
  WHEN 'invitation' THEN (
    SELECT CASE
      WHEN invitation.inviter_id=report.reporter_id THEN invitation.post_author_id
      ELSE invitation.inviter_id
    END
    FROM invitations invitation
    WHERE invitation.id=report.target_id
  )
  WHEN 'conversation' THEN (
    SELECT member.user_id
    FROM conversation_members member
    WHERE member.conversation_id=report.target_id
      AND member.user_id<>report.reporter_id
    ORDER BY member.user_id
    LIMIT 1
  )
  WHEN 'message' THEN (
    SELECT message.sender_id FROM messages_v2 message WHERE message.id=report.target_id
  )
  WHEN 'user' THEN report.target_id
END
WHERE report.subject_user_id IS NULL;

COMMENT ON COLUMN reports_v2.subject_user_id IS '举报所对应的被举报用户 ID；历史数据已依据举报目标回填';

COMMENT ON TABLE runtime_state IS '系统运行时全局状态，每个数据库仅保留一条记录';
COMMENT ON COLUMN runtime_state.singleton IS '固定为 true 的单例主键';
COMMENT ON COLUMN runtime_state.epoch IS '全局会话版本号，递增后使现有 JWT 全部失效';
COMMENT ON COLUMN runtime_state.required_agreement_version IS '当前要求用户接受的社区协议版本';
COMMENT ON COLUMN runtime_state.updated_at IS '运行时状态最后更新时间';

COMMENT ON TABLE schema_migrations IS '数据库迁移执行记录，用于版本追踪和校验';
COMMENT ON COLUMN schema_migrations.version IS '迁移文件名及唯一版本标识';
COMMENT ON COLUMN schema_migrations.checksum IS '迁移文件内容的 SHA-256 校验值';
COMMENT ON COLUMN schema_migrations.applied_at IS '迁移成功执行时间';

COMMENT ON TABLE app_users IS '用户账号及公开资料主表';
COMMENT ON COLUMN app_users.id IS '用户唯一标识';
COMMENT ON COLUMN app_users.phone_hash IS '手机号的 SHA-256 哈希，用于演示账号唯一识别';
COMMENT ON COLUMN app_users.nickname IS '用户公开昵称';
COMMENT ON COLUMN app_users.bio IS '用户公开简介';
COMMENT ON COLUMN app_users.city IS '根据登录请求 IP 解析并归一化的省市信息';
COMMENT ON COLUMN app_users.gender IS '用户选择的性别：female、male、other 或空';
COMMENT ON COLUMN app_users.tier IS '用户等级：FREE、L1 或 L2';
COMMENT ON COLUMN app_users.profile_version IS '用户资料乐观锁版本号';
COMMENT ON COLUMN app_users.created_at IS '用户首次创建时间';
COMMENT ON COLUMN app_users.updated_at IS '用户资料最后更新时间';
COMMENT ON COLUMN app_users.avatar_data IS '头像文件的服务端相对访问路径，空值表示默认头像';

COMMENT ON TABLE agreements IS '用户接受社区协议的版本记录';
COMMENT ON COLUMN agreements.user_id IS '接受协议的用户 ID';
COMMENT ON COLUMN agreements.agreement_version IS '已接受的协议版本号';
COMMENT ON COLUMN agreements.accepted_at IS '用户接受协议的时间';

COMMENT ON TABLE posts_v2 IS '用户发布的匿名树洞内容';
COMMENT ON COLUMN posts_v2.id IS '树洞唯一标识';
COMMENT ON COLUMN posts_v2.author_id IS '树洞发布者用户 ID';
COMMENT ON COLUMN posts_v2.topic IS '树洞话题：emotion、relationship、work、family 或 other';
COMMENT ON COLUMN posts_v2.response_preference IS '期望回应方式：listen、advice 或 either';
COMMENT ON COLUMN posts_v2.body IS '树洞正文';
COMMENT ON COLUMN posts_v2.max_responses IS '允许接收该树洞的最大用户数';
COMMENT ON COLUMN posts_v2.city IS '发布树洞时的用户省市快照';
COMMENT ON COLUMN posts_v2.gender IS '发布树洞时的用户性别快照';
COMMENT ON COLUMN posts_v2.content_state IS '内容状态：active、hidden 或 removed';
COMMENT ON COLUMN posts_v2.created_at IS '树洞发布时间';

COMMENT ON TABLE post_opens IS '用户已打开树洞的去重记录，用于盲盒换一换和防止重复展示';
COMMENT ON COLUMN post_opens.user_id IS '打开树洞的用户 ID';
COMMENT ON COLUMN post_opens.post_id IS '被打开的树洞 ID';
COMMENT ON COLUMN post_opens.opened_at IS '树洞首次打开时间';

COMMENT ON TABLE invitations IS '树洞接收关系及接收者发送的第一句话';
COMMENT ON COLUMN invitations.id IS '树洞接收关系唯一标识';
COMMENT ON COLUMN invitations.post_id IS '被接收的树洞 ID';
COMMENT ON COLUMN invitations.inviter_id IS '接收树洞并发起聊天的用户 ID';
COMMENT ON COLUMN invitations.post_author_id IS '树洞原作者用户 ID';
COMMENT ON COLUMN invitations.first_message IS '接收者向树洞作者发送的第一句话';
COMMENT ON COLUMN invitations.status IS '关系状态：pending、accepted、rejected、expired、cancelled 或 blocked';
COMMENT ON COLUMN invitations.expires_at IS '待处理关系的过期时间';
COMMENT ON COLUMN invitations.created_at IS '关系创建时间';
COMMENT ON COLUMN invitations.updated_at IS '关系最后更新时间';

COMMENT ON TABLE conversations_v2 IS '由树洞接收关系建立的一对一会话';
COMMENT ON COLUMN conversations_v2.id IS '会话唯一标识';
COMMENT ON COLUMN conversations_v2.invitation_id IS '产生该会话的树洞接收关系 ID';
COMMENT ON COLUMN conversations_v2.permanently_read_only IS '会话是否已永久结束并保持只读';
COMMENT ON COLUMN conversations_v2.last_message_at IS '会话最后一条消息时间，用于列表排序';
COMMENT ON COLUMN conversations_v2.created_at IS '会话创建时间';

COMMENT ON TABLE conversation_members IS '会话与参与用户的多对多关系';
COMMENT ON COLUMN conversation_members.conversation_id IS '会话 ID';
COMMENT ON COLUMN conversation_members.user_id IS '会话参与者用户 ID';

COMMENT ON TABLE messages_v2 IS '一对一会话中的文字和图片消息';
COMMENT ON COLUMN messages_v2.id IS '消息唯一标识';
COMMENT ON COLUMN messages_v2.conversation_id IS '消息所属会话 ID';
COMMENT ON COLUMN messages_v2.sender_id IS '消息发送者用户 ID';
COMMENT ON COLUMN messages_v2.body IS '文字正文或图片消息的占位正文';
COMMENT ON COLUMN messages_v2.content_state IS '消息内容状态：active、hidden 或 removed';
COMMENT ON COLUMN messages_v2.created_at IS '消息发送时间';
COMMENT ON COLUMN messages_v2.message_type IS '消息类型：text 或 image';
COMMENT ON COLUMN messages_v2.media_url IS '图片消息的服务端相对访问路径，文字消息为空';

COMMENT ON TABLE coin_ledger_v2 IS '用户发布币和收取币的不可变流水账';
COMMENT ON COLUMN coin_ledger_v2.id IS '金币流水唯一标识';
COMMENT ON COLUMN coin_ledger_v2.user_id IS '金币所属用户 ID';
COMMENT ON COLUMN coin_ledger_v2.event_type IS '金币业务事件类型，例如 signup、daily_refresh 或消费事件';
COMMENT ON COLUMN coin_ledger_v2.event_key IS '业务事件唯一键，用于防止重复入账或扣款';
COMMENT ON COLUMN coin_ledger_v2.amount IS '金币变动数量，正数为增加，负数为扣减';
COMMENT ON COLUMN coin_ledger_v2.business_date IS '每日发放等按自然日去重业务对应的日期';
COMMENT ON COLUMN coin_ledger_v2.created_at IS '金币流水创建时间';
COMMENT ON COLUMN coin_ledger_v2.wallet_type IS '钱包类型：publish 为发布币，receive 为收取币，legacy 为历史兼容值';

COMMENT ON TABLE blocks IS '用户之间的拉黑关系';
COMMENT ON COLUMN blocks.blocker_id IS '发起拉黑的用户 ID';
COMMENT ON COLUMN blocks.blocked_id IS '被拉黑的用户 ID';
COMMENT ON COLUMN blocks.active IS '拉黑关系当前是否生效';
COMMENT ON COLUMN blocks.created_at IS '拉黑关系首次创建时间';
COMMENT ON COLUMN blocks.updated_at IS '拉黑关系最后更新时间';

COMMENT ON TABLE reports_v2 IS '用户提交的内容或账号举报记录';
COMMENT ON COLUMN reports_v2.id IS '举报唯一标识';
COMMENT ON COLUMN reports_v2.reporter_id IS '提交举报的用户 ID';
COMMENT ON COLUMN reports_v2.target_type IS '举报目标类型：post、invitation、conversation、message 或 user';
COMMENT ON COLUMN reports_v2.target_id IS '举报目标的业务 ID';
COMMENT ON COLUMN reports_v2.reason IS '举报原因代码';
COMMENT ON COLUMN reports_v2.detail IS '举报人补充说明';
COMMENT ON COLUMN reports_v2.redacted_snapshot IS '提交举报时生成的脱敏证据快照';
COMMENT ON COLUMN reports_v2.status IS '举报处理状态';
COMMENT ON COLUMN reports_v2.created_at IS '举报提交时间';

COMMENT ON TABLE idempotency_keys IS '写操作幂等结果缓存，用于防止重复请求、重复扣币和重复创建数据';
COMMENT ON COLUMN idempotency_keys.actor_id IS '发起写操作的用户 ID';
COMMENT ON COLUMN idempotency_keys.operation IS '幂等操作类型及版本';
COMMENT ON COLUMN idempotency_keys.key IS '客户端为本次操作生成的幂等键';
COMMENT ON COLUMN idempotency_keys.request_hash IS '规范化请求参数的哈希，用于识别同键不同请求';
COMMENT ON COLUMN idempotency_keys.response_status IS '首次执行产生的 HTTP 状态码';
COMMENT ON COLUMN idempotency_keys.response_body IS '首次执行产生的响应数据';
COMMENT ON COLUMN idempotency_keys.created_at IS '幂等记录创建时间';

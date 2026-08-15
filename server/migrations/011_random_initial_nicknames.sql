ALTER TABLE app_users ALTER COLUMN nickname DROP DEFAULT;

ALTER TABLE app_users
  ADD CONSTRAINT app_users_nickname_text_check CHECK (
    char_length(btrim(nickname)) BETWEEN 1 AND 20
    AND nickname !~ '[[:cntrl:]]'
  );

WITH nickname_parts AS (
  SELECT
    ARRAY[
      '安静','薄荷','初晴','春日','岛屿','冬青','风铃','海盐',
      '琥珀','橘子','蓝莓','林间','麦田','棉花','柠檬','清晨',
      '山茶','松果','晚风','微光','雾里','星河','雨后','云边'
    ]::text[] AS prefixes,
    ARRAY[
      '白鸽','贝壳','灯塔','飞鸟','海豚','鲸鱼','橘猫','流星',
      '芦苇','麦穗','木舟','蒲公英','青鸟','山雀','松鼠','小鹿',
      '小熊','萤火','月亮','纸船','钟摆','种子','竹笛','紫藤'
    ]::text[] AS suffixes
)
UPDATE app_users AS users
SET nickname = parts.prefixes[((users.id - 1) % array_length(parts.prefixes, 1))::integer + 1]
  || parts.suffixes[(((users.id - 1) / array_length(parts.prefixes, 1)) % array_length(parts.suffixes, 1))::integer + 1],
    updated_at = now()
FROM nickname_parts AS parts
WHERE users.nickname = '匿名旅人';

COMMENT ON COLUMN app_users.nickname IS '用户公开昵称，新账号首次创建时由服务端随机生成，用户后续可自行修改';

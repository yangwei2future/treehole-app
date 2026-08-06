ALTER TABLE app_users
  ADD COLUMN IF NOT EXISTS city_checked_at timestamptz;

COMMENT ON COLUMN app_users.city_checked_at IS '最近一次尝试根据登录请求 IP 刷新城市的时间，用于两小时刷新节流';

UPDATE app_users
SET city_checked_at = updated_at
WHERE city IS NOT NULL
  AND city_checked_at IS NULL;

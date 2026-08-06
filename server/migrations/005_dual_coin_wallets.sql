ALTER TABLE coin_ledger_v2
  ADD COLUMN IF NOT EXISTS wallet_type text NOT NULL DEFAULT 'legacy';

DROP INDEX IF EXISTS coin_daily_refresh_unique;
CREATE UNIQUE INDEX IF NOT EXISTS coin_daily_refresh_wallet_unique
  ON coin_ledger_v2(user_id, event_type, wallet_type, business_date)
  WHERE event_type='daily_refresh';

INSERT INTO coin_ledger_v2(user_id,event_type,event_key,amount,wallet_type)
SELECT id,'dual_wallet_grant','receive:initial',15,'receive' FROM app_users
ON CONFLICT DO NOTHING;

INSERT INTO coin_ledger_v2(user_id,event_type,event_key,amount,wallet_type)
SELECT id,'dual_wallet_grant','publish:initial',15,'publish' FROM app_users
ON CONFLICT DO NOTHING;

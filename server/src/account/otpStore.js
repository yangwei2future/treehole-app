const crypto = require('node:crypto');
const { AppError } = require('../errors');

const digest = (secret, purpose, phoneHmac, code) => crypto
  .createHmac('sha256', secret)
  .update(`${purpose}:${phoneHmac}:${code}`)
  .digest('hex');

const RESERVE_SCRIPT = `
-- otp_reserve
for i=1,#KEYS do
  local current=redis.call('HLEN',KEYS[i])
  if current>=tonumber(ARGV[(i-1)*2+3]) then return 0 end
end
for i=1,#KEYS do
  redis.call('HSET',KEYS[i],ARGV[1],'1')
  if redis.call('HLEN',KEYS[i])==1 then redis.call('EXPIRE',KEYS[i],ARGV[(i-1)*2+2]) end
end
return 1`;

const ROLLBACK_SCRIPT = `
-- otp_rollback
local codeKey=KEYS[1]
if redis.call('HGET',codeKey,'reservation_id')==ARGV[1] then redis.call('DEL',codeKey) end
for i=2,#KEYS do
  redis.call('HDEL',KEYS[i],ARGV[1])
  if redis.call('HLEN',KEYS[i])==0 then redis.call('DEL',KEYS[i]) end
end
return 1`;

const COMMIT_SCRIPT = `
-- otp_commit
redis.call('HSET',KEYS[1],'reservation_id',ARGV[1],'hash',ARGV[2],'attempts','0')
redis.call('EXPIRE',KEYS[1],ARGV[3])
return 1`;

const VERIFY_SCRIPT = `
-- otp_verify
local stored=redis.call('HGET',KEYS[1],'hash')
if not stored then return 0 end
local attempts=redis.call('HINCRBY',KEYS[1],'attempts',1)
if stored==ARGV[1] then redis.call('DEL',KEYS[1]); return 1 end
if attempts>=tonumber(ARGV[2]) then redis.call('DEL',KEYS[1]) end
return 0`;

function limitKeys({ phoneHmac, ip, installationId }) {
  const hash = (value) => crypto.createHash('sha256').update(value || 'unknown').digest('hex');
  return [
    [`otp:v2:cooldown:${phoneHmac}`, 60, 1],
    [`otp:v2:phone-hour:${phoneHmac}`, 3600, 5],
    [`otp:v2:phone-day:${phoneHmac}`, 86400, 10],
    [`otp:v2:ip-hour:${hash(ip)}`, 3600, 20],
    [`otp:v2:install-day:${hash(installationId)}`, 86400, 10],
  ];
}

class RedisOtpStore {
  constructor({ client, secret }) { this.client = client; this.secret = secret; }

  async reserve({ purpose = 'login', phoneHmac, ip, installationId }) {
    const limits = limitKeys({ phoneHmac, ip, installationId });
    const id = crypto.randomUUID();
    const allowed = await this.client.eval(RESERVE_SCRIPT, {
      keys: limits.map(([key]) => key),
      arguments: [id, ...limits.flatMap(([, ttl, maximum]) => [String(ttl), String(maximum)])],
    });
    if (Number(allowed) !== 1) throw new AppError(429, 'RATE_LIMITED', '操作太频繁，请稍后再试');
    return {
      id,
      codeKey: `otp:code:${purpose}:${phoneHmac}`,
      limitKeys: limits.map(([key]) => key),
      purpose,
      phoneHmac,
    };
  }

  async commit(reservation, code) {
    await this.client.eval(COMMIT_SCRIPT, {
      keys: [reservation.codeKey],
      arguments: [reservation.id, digest(this.secret, reservation.purpose, reservation.phoneHmac, code), '300'],
    });
  }

  async rollback(reservation) {
    await this.client.eval(ROLLBACK_SCRIPT, {
      keys: [reservation.codeKey, ...reservation.limitKeys],
      arguments: [reservation.id],
    });
  }

  async verify({ purpose = 'login', phoneHmac, code }) {
    const result = await this.client.eval(VERIFY_SCRIPT, {
      keys: [`otp:code:${purpose}:${phoneHmac}`],
      arguments: [digest(this.secret, purpose, phoneHmac, String(code)), '5'],
    });
    return Number(result) === 1;
  }
}

class MemoryOtpStore {
  constructor({ secret = 'test-otp-secret', clock = Date } = {}) {
    this.secret = secret;
    this.clock = clock;
    this.records = new Map();
  }

  async reserve({ purpose = 'login', phoneHmac }) {
    return { id: crypto.randomUUID(), key: `${purpose}:${phoneHmac}`, purpose, phoneHmac };
  }

  async commit(reservation, code) {
    this.records.set(reservation.key, {
      reservationId: reservation.id,
      hash: digest(this.secret, reservation.purpose, reservation.phoneHmac, code),
      attempts: 0,
      expiresAt: this.clock.now() + 300000,
    });
  }

  async rollback(reservation) {
    if (this.records.get(reservation.key)?.reservationId === reservation.id) this.records.delete(reservation.key);
  }

  async verify({ purpose = 'login', phoneHmac, code }) {
    const key = `${purpose}:${phoneHmac}`;
    const record = this.records.get(key);
    if (!record || record.expiresAt < this.clock.now()) {
      this.records.delete(key);
      return false;
    }
    record.attempts += 1;
    const actual = digest(this.secret, purpose, phoneHmac, String(code));
    const valid = actual.length === record.hash.length
      && crypto.timingSafeEqual(Buffer.from(actual), Buffer.from(record.hash));
    if (valid || record.attempts >= 5) this.records.delete(key);
    return valid;
  }
}

module.exports = { RedisOtpStore, MemoryOtpStore };

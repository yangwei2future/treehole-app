const crypto = require('node:crypto');

function createDevelopmentOtp({ ttlMs = 5 * 60 * 1000, clock = Date } = {}) {
  const codes = new Map();
  return {
    issue(phone) {
      const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
      codes.set(String(phone), { code, expiresAt:clock.now() + ttlMs });
      return { code, expiresInSeconds:Math.floor(ttlMs / 1000) };
    },
    verify(phone, candidate) {
      const key = String(phone);
      const record = codes.get(key);
      if (!record || record.expiresAt < clock.now() || record.code !== String(candidate)) return false;
      codes.delete(key);
      return true;
    },
  };
}

module.exports = { createDevelopmentOtp };

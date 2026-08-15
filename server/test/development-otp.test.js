const test = require('node:test');
const assert = require('node:assert/strict');
const { createDevelopmentOtp } = require('../src/auth/developmentOtp');

test('development OTP is random-shaped, single-use and expires', () => {
  let now = 1_000;
  const otp = createDevelopmentOtp({ ttlMs:300_000, clock:{ now:() => now } });
  const first = otp.issue('13800000001');
  assert.match(first.code, /^\d{6}$/);
  assert.equal(first.expiresInSeconds, 300);
  assert.equal(otp.verify('13800000001', first.code), true);
  assert.equal(otp.verify('13800000001', first.code), false);
  const second = otp.issue('13800000001');
  now += 300_001;
  assert.equal(otp.verify('13800000001', second.code), false);
});

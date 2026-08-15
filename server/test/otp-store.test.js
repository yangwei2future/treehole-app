const test = require('node:test');
const assert = require('node:assert/strict');
const { RedisOtpStore, MemoryOtpStore } = require('../src/account/otpStore');
const { createAccountService } = require('../src/account/accountService');

test('Redis OTP reserves all rate-limit counters before committing a code', async () => {
  const calls = [];
  const client = {
    async eval(script, options) {
      calls.push({ script, options });
      return 1;
    },
  };
  const store = new RedisOtpStore({ client, secret: 'otp-test-secret' });
  const reservation = await store.reserve({ phoneHmac: 'phone-hmac', ip: '127.0.0.1', installationId: 'installation-1' });

  assert.match(calls[0].script, /otp_reserve/);
  assert.equal(calls[0].options.keys.length, 5);
  assert.equal(calls.length, 1);

  await store.commit(reservation, '123456');
  assert.match(calls[1].script, /otp_commit/);
  assert.deepEqual(calls[1].options.keys, ['otp:code:login:phone-hmac']);
  assert.notEqual(calls[1].options.arguments[1], '123456');
});

test('Redis OTP rejects a denied reservation without writing a code', async () => {
  const calls = [];
  const client = { async eval(script, options) { calls.push({ script, options }); return 0; } };
  const store = new RedisOtpStore({ client, secret: 'otp-test-secret' });

  await assert.rejects(
    store.reserve({ phoneHmac: 'limited-phone', ip: '127.0.0.1', installationId: 'installation-1' }),
    (error) => error.code === 'RATE_LIMITED',
  );
  assert.equal(calls.length, 1);
  assert.match(calls[0].script, /otp_reserve/);
});

test('Redis OTP rollback removes only its code and releases every reserved counter', async () => {
  const calls = [];
  const client = { async eval(script, options) { calls.push({ script, options }); return 1; } };
  const store = new RedisOtpStore({ client, secret: 'otp-test-secret' });
  const reservation = await store.reserve({ phoneHmac: 'phone-hmac', ip: '127.0.0.1', installationId: 'installation-1' });

  await store.rollback(reservation);

  assert.match(calls[1].script, /otp_rollback/);
  assert.equal(calls[1].options.arguments[0], reservation.id);
  assert.deepEqual(calls[1].options.keys, [reservation.codeKey, ...reservation.limitKeys]);
});

test('Redis OTP verification is one atomic Lua evaluation', async () => {
  const calls = [];
  const client = { async eval(script, options) { calls.push({ script, options }); return 1; } };
  const store = new RedisOtpStore({ client, secret: 'otp-test-secret' });

  assert.equal(await store.verify({ phoneHmac: 'phone-hmac', code: '123456' }), true);
  assert.equal(calls.length, 1);
  assert.match(calls[0].script, /otp_verify/);
  assert.match(calls[0].script, /HINCRBY/);
  assert.match(calls[0].script, /DEL/);
  assert.notEqual(calls[0].options.arguments[0], '123456');
});

test('Memory OTP is single-use and invalidates after five failed attempts', async () => {
  const store = new MemoryOtpStore({ secret: 'otp-test-secret' });
  const first = await store.reserve({ phoneHmac: 'one', ip: '127.0.0.1', installationId: 'install-one' });
  await store.commit(first, '123456');
  assert.equal(await store.verify({ phoneHmac: 'one', code: '123456' }), true);
  assert.equal(await store.verify({ phoneHmac: 'one', code: '123456' }), false);

  const second = await store.reserve({ phoneHmac: 'two', ip: '127.0.0.2', installationId: 'install-two' });
  await store.commit(second, '654321');
  for (let attempt = 0; attempt < 5; attempt += 1) {
    assert.equal(await store.verify({ phoneHmac: 'two', code: '000000' }), false);
  }
  assert.equal(await store.verify({ phoneHmac: 'two', code: '654321' }), false);
});

test('account service reserves before send and rolls back a failed SMS send', async () => {
  const events = [];
  const reservation = { id: 'reservation-1' };
  const otpStore = {
    async reserve() { events.push('reserve'); return reservation; },
    async commit() { events.push('commit'); },
    async rollback(value) { assert.equal(value, reservation); events.push('rollback'); },
  };
  const smsGateway = {
    async sendCode() { events.push('send'); throw new Error('provider unavailable'); },
  };
  const service = createAccountService({
    pool: {},
    unitOfWork: {},
    config: { requiredAgreementVersion: 'v1', jwtSecret: 'secret' },
    phoneCrypto: { protect: () => ({ normalized: '+8613900000000', phoneHmac: 'phone-hmac' }) },
    tokenService: {},
    otpStore,
    smsGateway,
  });

  await assert.rejects(
    service.requestOtp({ phone: '13900000000', installation_id: 'installation-1' }, { ip: '127.0.0.1' }),
    /provider unavailable/,
  );
  assert.deepEqual(events, ['reserve', 'send', 'rollback']);
});

const test = require('node:test');
const assert = require('node:assert/strict');
const { createRateLimiter } = require('../src/middleware');
const { guardedText, nicknameText, canonicalHash, encodeCursor, decodeCursor, redactReportSnapshot } = require('../src/utils/contracts');
const { AppError } = require('../src/errors');
const { readConfig } = require('../src/config');
const { assertDemo } = require('../src/db/demo');

test('content guard normalizes safe content and rejects contact information', () => {
  assert.equal(guardedText('  你好\n 世界  ', 'text', 1, 20), '你好 世界');
  assert.throws(() => guardedText('加微信 abcdef', 'text', 1, 30), (error) => error instanceof AppError && error.status === 422);
  assert.equal(nicknameText('  星河小鹿🌙  '), '星河小鹿🌙');
  assert.throws(() => nicknameText('两行\n昵称'), (error) => error instanceof AppError && error.status === 422);
  assert.throws(() => nicknameText('data:image/png;base64,abc'), (error) => error instanceof AppError && error.status === 422);
});

test('canonical hashes ignore object key order and cursors round trip', () => {
  assert.equal(canonicalHash({ b:2, a:1 }), canonicalHash({ a:1, b:2 }));
  assert.deepEqual(decodeCursor(encodeCursor({ at:'2026-01-01', id:'4' })), { at:'2026-01-01', id:'4' });
});

test('report evidence is redacted and bounded', () => {
  const value = redactReportSnapshot(`联系 13800138000 或 https://example.com ${'字'.repeat(600)}`);
  assert.equal(value.includes('13800138000'), false);
  assert.equal(value.includes('https://'), false);
  assert.ok(value.length <= 500);
});

test('configuration has no secret or origin fallback', () => {
  assert.throws(() => readConfig({}), /Missing required/);
  assert.throws(() => readConfig({ DATABASE_URL:'postgres://x/test', JWT_SECRET:'short', ALLOWED_ORIGINS:'http://localhost:8081' }), /32 characters/);
});

test('agreement version ignores accidental environment whitespace', () => {
  const config = readConfig({
    DATABASE_URL:'postgres://x/test',
    JWT_SECRET:'agreement-version-secret-that-is-long-enough',
    ALLOWED_ORIGINS:'http://localhost:8081',
    AGREEMENT_VERSION:'2026-08-04\r',
  });
  assert.equal(config.requiredAgreementVersion, '2026-08-04');
});

test('destructive demo commands require both guards', () => {
  assert.throws(() => assertDemo('postgres://localhost/treehole', true), /demo or test/);
  assert.throws(() => assertDemo('postgres://localhost/treehole_demo', false), /DEMO_MODE/);
  assert.doesNotThrow(() => assertDemo('postgres://localhost/treehole_demo', true));
});

test('operation limiter cannot be bypassed by changing resource paths', () => {
  const limiter = createRateLimiter({ limit:2, key:(req) => `${req.userId}:message.send`, clock:{ now:() => 1000 } });
  const errors = [];
  const next = (error) => errors.push(error || null);
  limiter({ userId:'7', path:'/api/conversations/1/messages' }, null, next);
  limiter({ userId:'7', path:'/api/conversations/2/messages' }, null, next);
  limiter({ userId:'7', path:'/api/conversations/3/messages' }, null, next);
  assert.equal(errors[0], null);
  assert.equal(errors[1], null);
  assert.equal(errors[2]?.status, 429);
});

const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { createApp } = require('../src/app');

async function withServer(run) {
  const pool = { query:async (sql) => ({ rows:sql.includes('schema_migrations') ? [{ version:'004_report_reason_codes.sql' }] : [{ epoch:1,account_status:'active' }] }) };
  const config = { jwtSecret:'test-secret-that-is-at-least-32-bytes', allowedOrigins:['http://localhost:8081'], allowLegacyJwt:true };
  const services = { requestLoginCode:async () => ({ debug_code:'123456', expires_in:300 }), login:async () => ({ token:'token', user:{ id:'1' }, required_agreement_version:'v1', accepted_agreement_version:null }) };
  const server = createApp({ pool, config, services }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  try { await run(`http://127.0.0.1:${server.address().port}`); } finally { await new Promise((resolve) => server.close(resolve)); }
}

test('health and ready use success envelope', () => withServer(async (url) => {
  const health = await fetch(`${url}/health`).then((response) => response.json());
  const ready = await fetch(`${url}/ready`).then((response) => response.json());
  assert.deepEqual(health, { code:0, data:{ status:'ok' } });
  assert.equal(ready.code, 0);
  assert.equal(ready.data.schema_version, '004_report_reason_codes.sql');
}));

test('validation and unknown routes never leak internals', () => withServer(async (url) => {
  const invalid = await fetch(`${url}/api/auth/login`, { method:'POST', headers:{ 'Content-Type':'application/json' }, body:'{}' });
  assert.equal(invalid.status, 410);
  assert.equal((await invalid.json()).code, 'AUTH_API_UPGRADED');
  const missing = await fetch(`${url}/api/unknown`);
  assert.equal(missing.status, 404);
  assert.deepEqual(await missing.json(), { code:'NOT_FOUND', message:'接口不存在' });
}));

test('dynamic API responses are never replaced by an empty 304 response', () => withServer(async (url) => {
  const response = await fetch(`${url}/api/unknown`, { headers:{ 'If-None-Match':'*' } });
  const body = await response.json();

  assert.equal(response.status, 404);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('etag'), null);
  assert.equal(body.code, 'NOT_FOUND');
}));

test('CORS reflects only allowlisted origins', () => withServer(async (url) => {
  const allowed = await fetch(`${url}/health`, { headers:{ Origin:'http://localhost:8081' } });
  const denied = await fetch(`${url}/health`, { headers:{ Origin:'https://evil.example' } });
  assert.equal(allowed.headers.get('access-control-allow-origin'), 'http://localhost:8081');
  assert.equal(denied.headers.get('access-control-allow-origin'), null);
}));

test('product routes require the server-authoritative agreement', () => withServer(async (url) => {
  const token = jwt.sign(
    { epoch:1 },
    'test-secret-that-is-at-least-32-bytes',
    { subject:'1', expiresIn:'5m' },
  );
  const response = await fetch(`${url}/api/posts`, {
    headers:{ Authorization:`Bearer ${token}` },
  });
  assert.equal(response.status, 428);
  assert.equal((await response.json()).code, 'AGREEMENT_REQUIRED');
}));

test('malformed and oversized JSON use stable client-error envelopes', () => withServer(async (url) => {
  const malformed = await fetch(`${url}/api/auth/login`, { method:'POST', headers:{ 'Content-Type':'application/json' }, body:'{' });
  assert.equal(malformed.status, 400);
  assert.equal((await malformed.json()).code, 'INVALID_JSON');
  const oversized = await fetch(`${url}/api/auth/login`, { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify({ phone:'1'.repeat(40_000) }) });
  assert.equal(oversized.status, 413);
  assert.equal((await oversized.json()).code, 'PAYLOAD_TOO_LARGE');
}));

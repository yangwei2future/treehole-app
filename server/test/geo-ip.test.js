const test = require('node:test');
const assert = require('node:assert/strict');
const { cleanCity, formatCityDistrict, isPrivateIp, normalizeIp, resolveCityFromRequest } = require('../src/utils/geoIp');

test('IP normalization rejects invalid input and identifies private networks', () => {
  assert.equal(normalizeIp('::ffff:203.0.113.8'), '203.0.113.8');
  assert.equal(normalizeIp('not-an-ip'), '');
  assert.equal(isPrivateIp('10.0.2.2'), true);
  assert.equal(isPrivateIp('192.168.1.2'), true);
  assert.equal(isPrivateIp('8.8.8.8'), false);
});

test('trusted proxy city wins without sending the IP to a lookup provider', async () => {
  const req = { ip:'203.0.113.8', get:(name) => name === 'cf-ipcity' ? 'Shanghai' : undefined };
  const city = await resolveCityFromRequest(req, { trustProxy:true, geoIpLookupUrl:'https://example.test/{ip}' }, async () => assert.fail('lookup must not run'));
  assert.equal(city, 'Shanghai');
});

test('public IP resolves to a city while private IP stays local', async () => {
  const provider = async () => ({ ok:true, json:async () => ({ regionName:'北京市', city:'北京市', district:'顺义区' }) });
  const config = { trustProxy:false, geoIpLookupUrl:'https://example.test/{ip}', geoIpTimeoutMs:100 };
  assert.equal(await resolveCityFromRequest({ ip:'8.8.8.8', get:() => undefined }, config, provider), '北京顺义');
  assert.equal(await resolveCityFromRequest({ ip:'10.0.2.2', get:() => undefined }, config, async () => assert.fail('lookup must not run')), null);
  assert.equal(cleanCity('x'.repeat(21)), null);
  assert.equal(formatCityDistrict('上海市', '黄浦区'), '上海黄浦');
  assert.equal(formatCityDistrict('杭州市', '西湖区'), '杭州西湖');
});

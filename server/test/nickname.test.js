const test = require('node:test');
const assert = require('node:assert/strict');
const { generateNickname, PREFIXES, SUFFIXES } = require('../src/utils/nickname');

test('generated nickname combines one prefix and one suffix', () => {
  const picks = [2, 5];
  const nickname = generateNickname(() => picks.shift());
  assert.equal(nickname, `${PREFIXES[2]}${SUFFIXES[5]}`);
  assert.ok(nickname.length >= 4 && nickname.length <= 20);
  assert.notEqual(nickname, '匿名旅人');
});

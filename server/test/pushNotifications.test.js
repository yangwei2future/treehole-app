const test = require('node:test');
const assert = require('node:assert/strict');
const { createPushNotifications } = require('../src/pushNotifications');

test('register validates Expo tokens and rebinds an installation', async () => {
  const queries = [];
  const pool = { query:async (sql, params) => { queries.push({ sql, params }); return { rows:[] }; } };
  const push = createPushNotifications({ pool, fetchImpl:async () => ({ ok:true, json:async () => ({ data:[] }) }) });
  await assert.rejects(() => push.register('1', { token:'bad', installation_id:'phone', platform:'android' }));
  await push.register('1', { token:'ExpoPushToken[test-token]', installation_id:'phone', platform:'android' });
  assert.equal(queries.length, 3);
  assert.match(queries[1].sql, /ON CONFLICT\(user_id,installation_id\)/);
});

test('message push contains conversation deep link and unread badge', async () => {
  let request;
  const pool = {
    query:async (sql) => sql.includes('SELECT DISTINCT')
      ? { rows:[{ expo_push_token:'ExpoPushToken[test-token]', nickname:'晚风', total_unread:3 }] }
      : { rows:[] },
  };
  const push = createPushNotifications({
    pool,
    fetchImpl:async (_url, options) => { request=JSON.parse(options.body); return { ok:true, json:async () => ({ data:[{ status:'ok' }] }) }; },
  });
  await push.notifyConversationMessage('29', '1', { text:'晚上好' });
  assert.equal(request[0].title, '晚风');
  assert.equal(request[0].badge, 3);
  assert.equal(request[0].data.url, 'treehole://conversations/29');
});

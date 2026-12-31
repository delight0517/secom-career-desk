'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { openStore } = require('../src/store.cjs');
const { createServer } = require('../src/server.cjs');
test('authenticated smoke reads without updating token usage', async () => {
  const store = openStore(':memory:');
  const user = store.createUser('test@example.com');
  const token = store.issueToken(user.id, 'test', 'mcp');
  const server = createServer(store);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + server.address().port + '/v1/readonly-smoke';
  try {
    const headers = { Authorization: 'Bearer ' + token };
    const response = await fetch(url, { headers });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { service: 'secom', schema: 1, ok: true });
    assert.equal(store.db.prepare('SELECT last_used_at FROM tokens LIMIT 1').get().last_used_at, null);
    assert.equal((await fetch(url)).status, 401);
    assert.equal((await fetch(url, { method: 'POST', headers })).status, 405);
    assert.equal(store.db.prepare('SELECT last_used_at FROM tokens LIMIT 1').get().last_used_at, null);
  } finally {
    await new Promise(resolve => server.close(resolve));
    store.db.close();
  }
});

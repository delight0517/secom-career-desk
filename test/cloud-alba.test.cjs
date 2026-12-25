'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { openStore } = require('../cloud/src/store.cjs');
const { createServer } = require('../cloud/src/server.cjs');
const { prepareAlba } = require('../cloud/src/alba.cjs');

test('alba: overlap is exact, and no promise when the schedule is unknown', () => {
  const listing = '카페 주말 13:00~18:00 시급 10,500원';
  const free = prepareAlba({ listing, company: '카페', busy: '토 09:00~13:00' });
  assert.deepEqual(free.overlap, { workDays: 2, clashDays: [] });
  assert.match(free.message, /근무가 가능합니다/);
  const clash = prepareAlba({ listing, company: '카페', busy: '토 17:00~19:00, 월 09:00~12:00' });
  assert.deepEqual(clash.overlap.clashDays, ['토']);
  assert.doesNotMatch(clash.message, /근무가 가능합니다/);
  const unknown = prepareAlba({ listing, company: '카페' });
  assert.equal(unknown.overlap, null);
  assert.doesNotMatch(unknown.message, /근무가 가능합니다/);
  assert.equal(unknown.pay, '10500');
  assert.deepEqual(prepareAlba({ listing: '일 22:00~06:00', company: 'x', busy: '월 05:00~07:00' }).overlap.clashDays, ['일']);
});

test('alba over MCP with a URL token; other scopes and default mode are refused', async () => {
  const store = openStore(':memory:');
  const user = store.createUser('a@example.com');
  const mcpToken = store.issueToken(user.id, 'chatgpt', 'mcp');
  const allToken = store.issueToken(user.id, 'pc', 'all');
  const run = async (options, path, body) => {
    const server = createServer(store, { allowedOrigins: [], ...options });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const text = await res.text();
    await new Promise((r) => server.close(r));
    return { status: res.status, body: JSON.parse(text) };
  };
  const call = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'prepare_alba_application', arguments: { listing: '평일 18~22시', company: '편의점', save: true } } };
  const ok = await run({ urlToken: true }, `/mcp/${mcpToken}`, call);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.result.structuredContent.saved, true);
  assert.equal(ok.body.result.structuredContent.sent, false);
  assert.equal(store.list(user.id, 'application')[0].data.status, '지원 준비');
  assert.equal((await run({ urlToken: true }, `/mcp/${allToken}`, call)).status, 403);
  assert.equal((await run({ urlToken: false }, `/mcp/${mcpToken}`, call)).status, 401);
});

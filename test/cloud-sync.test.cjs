'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { openStore } = require('../cloud/src/store.cjs');
const { createServer } = require('../cloud/src/server.cjs');
const { createCloudSync, applicationsAdapter, profileAdapter } = require('../cloud-sync-core.cjs');

const memoryStorage = (init = {}) => {
  const map = new Map(Object.entries(init));
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
};

async function setup() {
  const store = openStore(':memory:');
  const server = createServer(store, { allowedOrigins: [] });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const user = store.createUser('a@example.com');
  const token = store.issueToken(user.id, 'pc', 'sync');
  const mcpToken = store.issueToken(user.id, 'claude', 'mcp');
  let n = 0;
  const mcp = async (name, args = {}) => {
    const res = await fetch(`${baseUrl}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${mcpToken}`, 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: args } }) });
    const body = await res.json();
    return JSON.parse(body.result.content[0].text);
  };
  const desktop = (storage, state = {}) => createCloudSync({ baseUrl, token, device: 'test-pc', adapters: [applicationsAdapter(storage), profileAdapter(storage)], state });
  return { store, server, baseUrl, user, token, mcp, desktop, close: () => new Promise((r) => server.close(r)) };
}

const app = (id, company, updatedAt, extra = {}) => ({ id, company, role: '개발자', status: '관심', createdAt: updatedAt, updatedAt, ...extra });

test('desktop data reaches the agent, and agent edits come back to the desktop', async () => {
  const s = await setup();
  try {
    const storage = memoryStorage({
      'secom-career-desk-v1': JSON.stringify([app('11111111-1111-4111-8111-111111111111', '세콤전자', '2026-12-01T00:00:00.000Z')]),
      'secom-career-profile-v1': '백엔드 신입, 서울 희망',
    });
    const sync = s.desktop(storage);
    const first = await sync.syncOnce();
    assert.equal(first.pushed, 2);

    const listed = await s.mcp('list_applications', {});
    assert.equal(listed.items[0].company, '세콤전자');
    assert.match((await s.mcp('get_profile')).text, /백엔드 신입/);

    await s.mcp('upsert_application', { id: '11111111-1111-4111-8111-111111111111', nextAction: '자소서 초안 검토' });
    await s.mcp('append_profile_note', { text: '포트폴리오 링크 추가 예정' });

    const second = await sync.syncOnce();
    assert.equal(second.pulled, 2);
    assert.equal(second.pushed, 0, 'pulled records are not pushed back');
    const local = JSON.parse(storage.getItem('secom-career-desk-v1'));
    assert.equal(local[0].nextAction, '자소서 초안 검토');
    assert.match(storage.getItem('secom-career-profile-v1'), /포트폴리오 링크/);

    const third = await sync.syncOnce();
    assert.deepEqual([third.pulled, third.pushed], [0, 0], 'nothing changes when nothing changed');
  } finally { await s.close(); }
});

test('newer edit wins in both directions and deletions sync', async () => {
  const s = await setup();
  try {
    const id = '22222222-2222-4222-8222-222222222222';
    const pc = memoryStorage({ 'secom-career-desk-v1': JSON.stringify([app(id, 'A사', '2026-12-01T00:00:00.000Z')]) });
    const sync = s.desktop(pc);
    await sync.syncOnce();

    // Older local edit loses to the server's newer copy.
    s.store.push(s.user.id, [{ kind: 'application', id, data: app(id, 'A사(서버)', '2026-12-05T00:00:00.000Z'), updatedAt: '2026-12-05T00:00:00.000Z' }], 'phone');
    pc.setItem('secom-career-desk-v1', JSON.stringify([app(id, 'A사(PC)', '2026-12-03T00:00:00.000Z')]));
    await sync.syncOnce();
    assert.equal(JSON.parse(pc.getItem('secom-career-desk-v1'))[0].company, 'A사(서버)');

    // Removing it on the PC removes it on the server.
    pc.setItem('secom-career-desk-v1', '[]');
    const r = await sync.syncOnce();
    assert.equal(r.pushed, 1);
    assert.equal(s.store.get(s.user.id, 'application', id), null);

    // A second device starting fresh does not resurrect it.
    const other = memoryStorage();
    await s.desktop(other).syncOnce();
    assert.deepEqual(JSON.parse(other.getItem('secom-career-desk-v1') || '[]'), []);
  } finally { await s.close(); }
});

test('client refuses bad settings and surfaces server errors', async () => {
  assert.throws(() => createCloudSync({ baseUrl: 'ftp://x', token: 'sck_aaaaaaaaaaaaaaaaaaaaaaaa' }), /baseUrl/);
  assert.throws(() => createCloudSync({ baseUrl: 'http://x', token: 'nope' }), /token/);
  const s = await setup();
  try {
    const bad = createCloudSync({ baseUrl: s.baseUrl, token: 'sck_' + 'x'.repeat(30), adapters: [] });
    await assert.rejects(bad.syncOnce(), (e) => e.status === 401);
    const sync = s.desktop(memoryStorage());
    assert.deepEqual(await sync.listCommands(), []);
    assert.throws(() => sync.completeCommand('cmd_x', 'approved'), /invalid status/);
  } finally { await s.close(); }
});

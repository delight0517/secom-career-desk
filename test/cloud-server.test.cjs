'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { openStore } = require('../cloud/src/store.cjs');
const { createServer } = require('../cloud/src/server.cjs');

async function setup() {
  const store = openStore(':memory:');
  const server = createServer(store, { allowedOrigins: [] });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const a = store.createUser('a@example.com');
  const b = store.createUser('b@example.com');
  const tokens = {
    aAll: store.issueToken(a.id, 'a laptop', 'all'),
    aSync: store.issueToken(a.id, 'a desktop', 'sync'),
    aMcp: store.issueToken(a.id, 'a claude', 'mcp'),
    bAll: store.issueToken(b.id, 'b', 'all'),
  };
  const call = async (path, { token, method = 'GET', body, headers = {} } = {}) => {
    const res = await fetch(base + path, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers }, body: body !== undefined ? JSON.stringify(body) : undefined });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
  let n = 0;
  const mcp = async (token, name, args = {}) => {
    const r = await call('/mcp', { token, method: 'POST', body: { jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: args } } });
    assert.equal(r.status, 200);
    const result = r.body.result;
    if (result.isError) throw new Error(result.content[0].text);
    return result.structuredContent;
  };
  return { store, server, call, mcp, tokens, a, b, close: () => new Promise((r) => server.close(r)) };
}

test('auth: missing, wrong scope, browser origin are refused', async () => {
  const t = await setup();
  try {
    assert.equal((await t.call('/v1/sync')).status, 401);
    assert.equal((await t.call('/v1/sync', { token: 'sck_nope' })).status, 401);
    assert.equal((await t.call('/v1/sync', { token: t.tokens.aMcp })).status, 403);
    assert.equal((await t.call('/mcp', { token: t.tokens.aSync, method: 'POST', body: { jsonrpc: '2.0', id: 1, method: 'ping' } })).status, 403);
    assert.equal((await t.call('/v1/sync', { token: t.tokens.aAll, headers: { origin: 'https://evil.example' } })).status, 403);
    const token = t.store.issueToken(t.a.id, 'temp', 'all');
    assert.equal((await t.call('/v1/sync', { token })).status, 200);
    t.store.revokeToken(token);
    assert.equal((await t.call('/v1/sync', { token })).status, 401);
  } finally { await t.close(); }
});

test('mcp: initialize and 16 tools listed', async () => {
  const t = await setup();
  try {
    const init = await t.call('/mcp', { token: t.tokens.aMcp, method: 'POST', body: { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } } });
    assert.equal(init.body.result.protocolVersion, '2025-06-18');
    const list = await t.call('/mcp', { token: t.tokens.aMcp, method: 'POST', body: { jsonrpc: '2.0', id: 2, method: 'tools/list' } });
    assert.equal(list.body.result.tools.length, 16);
    const note = await t.call('/mcp', { token: t.tokens.aMcp, method: 'POST', body: { jsonrpc: '2.0', method: 'notifications/initialized' } });
    assert.equal(note.status, 202);
  } finally { await t.close(); }
});

test('agent write reaches desktop pull; desktop push reaches agent', async () => {
  const t = await setup();
  try {
    const created = await t.mcp(t.tokens.aMcp, 'upsert_application', { company: '넥슨', role: '게임 기획', deadline: '2099-01-10' });
    const pull = await t.call('/v1/sync?since=0', { token: t.tokens.aSync });
    assert.ok(pull.body.changes.some((c) => c.kind === 'application' && c.id === created.item.id && c.data.company === '넥슨'));
    const since = pull.body.rev;

    const push = await t.call('/v1/sync', { token: t.tokens.aSync, method: 'POST', body: { device: 'ReskTop', changes: [
      { kind: 'application', id: 'desk-1', data: { company: '크래프톤', role: '레벨 디자인', status: '지원 완료', followup: '2000-01-01' }, updatedAt: new Date().toISOString() },
      { kind: 'profile', id: 'main', data: { text: '게임 기획 신입' }, updatedAt: new Date().toISOString() },
    ] } });
    assert.equal(push.body.applied.length, 2);
    const list = await t.mcp(t.tokens.aMcp, 'list_applications', { query: '크래프톤' });
    assert.equal(list.total, 1);
    const sched = await t.mcp(t.tokens.aMcp, 'list_schedule', { days: 365 });
    assert.ok(sched.events.find((e) => e.applicationId === 'desk-1').overdue);
    assert.equal((await t.mcp(t.tokens.aMcp, 'get_profile')).text, '게임 기획 신입');
    await t.mcp(t.tokens.aMcp, 'append_profile_note', { text: '포트폴리오 3개 준비' });
    const again = await t.call(`/v1/sync?since=${since}`, { token: t.tokens.aSync });
    assert.ok(again.body.changes.some((c) => c.kind === 'profile' && c.data.text.includes('포트폴리오 3개 준비')));
  } finally { await t.close(); }
});

test('sync: older write loses and comes back as a conflict', async () => {
  const t = await setup();
  try {
    const newer = new Date().toISOString();
    const older = new Date(Date.now() - 60000).toISOString();
    await t.call('/v1/sync', { token: t.tokens.aSync, method: 'POST', body: { changes: [{ kind: 'task', id: 't1', data: { title: 'new' }, updatedAt: newer }] } });
    const r = await t.call('/v1/sync', { token: t.tokens.aSync, method: 'POST', body: { changes: [{ kind: 'task', id: 't1', data: { title: 'old' }, updatedAt: older }] } });
    assert.equal(r.body.applied.length, 0);
    assert.equal(r.body.conflicts[0].data.title, 'new');
    const bad = await t.call('/v1/sync', { token: t.tokens.aSync, method: 'POST', body: { changes: [{ kind: 'password', id: 'x', data: {}, updatedAt: newer }] } });
    assert.equal(bad.status, 400);
  } finally { await t.close(); }
});

test('accounts are isolated', async () => {
  const t = await setup();
  try {
    const mine = await t.mcp(t.tokens.aAll, 'upsert_application', { company: '비밀회사', role: '기획' });
    assert.equal((await t.mcp(t.tokens.bAll, 'list_applications')).total, 0);
    await assert.rejects(t.mcp(t.tokens.bAll, 'get_application', { id: mine.item.id }), /찾지 못했습니다/);
    assert.equal((await t.call('/v1/sync?since=0', { token: t.tokens.bAll })).body.changes.length, 0);
  } finally { await t.close(); }
});

test('mail draft and library file become desktop commands; nothing is sent', async () => {
  const t = await setup();
  try {
    const mail = await t.mcp(t.tokens.aMcp, 'open_mail_draft_for_review', { to: 'hr@example.com', subject: '지원', text: '안녕하세요' });
    assert.equal(mail.sent, false);
    const s1 = await t.mcp(t.tokens.aMcp, 'save_library_document', { name: '자기소개서', content: '연락처 010-1234-5678, me@example.com' });
    const s2 = await t.mcp(t.tokens.aMcp, 'save_library_document', { name: '자기소개서', content: '두 번째' });
    assert.equal(s1.fileName, '자기소개서.md');
    assert.equal(s2.fileName, '자기소개서 (2).md');
    const read = await t.mcp(t.tokens.aMcp, 'read_library_item', { id: s1.id });
    assert.ok(!read.preview.includes('010-1234-5678') && !read.preview.includes('me@example.com'));
    const cmds = await t.call('/v1/commands', { token: t.tokens.aSync });
    assert.deepEqual(cmds.body.commands.map((c) => c.type).sort(), ['open_mail_draft', 'save_library_file', 'save_library_file']);
    const done = await t.call(`/v1/commands/${mail.commandId}`, { token: t.tokens.aSync, method: 'POST', body: { status: 'done', result: { shown: true } } });
    assert.equal(done.status, 200);
    const other = await t.call(`/v1/commands/${s1.commandId}`, { token: t.tokens.bAll, method: 'POST', body: { status: 'done' } });
    assert.equal(other.status, 404);
    assert.equal((await t.mcp(t.tokens.aMcp, 'secom_status')).pendingDesktopCommands, 2);
  } finally { await t.close(); }
});

test('tasks: add, update, log', async () => {
  const t = await setup();
  try {
    const { task } = await t.mcp(t.tokens.aMcp, 'add_task', { title: '포트폴리오 PDF 정리', note: '시작' });
    const upd = await t.mcp(t.tokens.aMcp, 'update_task', { id: task.id, status: '진행 중', note: '목차 완료' });
    assert.equal(upd.task.status, '진행 중');
    assert.equal(upd.task.log.length, 2);
    assert.equal((await t.mcp(t.tokens.aMcp, 'list_tasks', { status: '진행 중' })).tasks.length, 1);
  } finally { await t.close(); }
});

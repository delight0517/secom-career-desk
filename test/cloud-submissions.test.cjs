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
  const user = store.createUser('a@example.com');
  const other = store.createUser('b@example.com');
  const t = {
    phone: store.issueToken(user.id, 'phone', 'sync'),
    agent: store.issueToken(user.id, 'claude', 'mcp'),
    otherPhone: store.issueToken(other.id, 'phone', 'sync'),
  };
  const call = async (path, token, method = 'GET', body) => {
    const res = await fetch(base + path, { method, headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
  let n = 0;
  const mcp = async (name, args = {}) => {
    const r = await call('/mcp', t.agent, 'POST', { jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: args } });
    const result = r.body.result;
    if (result.isError) throw new Error(result.content[0].text);
    return JSON.parse(result.content[0].text);
  };
  store.put(user.id, 'application', 'app-1', { id: 'app-1', company: '세콤카페', role: '주말 알바', status: '지원 준비' });
  store.put(user.id, 'library', 'lib-1', { name: '이력서.pdf', preview: '' });
  return { store, server, user, t, call, mcp, close: () => new Promise((r) => server.close(r)) };
}

test('agent prepares a packet but cannot approve it; only the phone can', async () => {
  const s = await setup();
  try {
    const listed = await s.call('/mcp', s.t.agent, 'POST', { jsonrpc: '2.0', id: 1, method: 'tools/list' });
    const names = listed.body.result.tools.map((x) => x.name);
    assert.ok(names.includes('prepare_submission') && names.includes('list_submissions'));
    assert.ok(!names.some((x) => /approve|decide|submit_application/.test(x)), 'no approval tool for agents');

    const p = await s.mcp('prepare_submission', { applicationId: 'app-1', method: 'email', to: 'jobs@example.com', subject: '주말 알바 지원', body: '안녕하세요, 지원합니다.', attachments: ['lib-1'] });
    assert.equal(p.state, '승인 대기');
    assert.equal(p.sent, false);
    assert.equal(p.company, '세콤카페');
    assert.deepEqual(p.attachments, [{ id: 'lib-1', name: '이력서.pdf' }]);
    assert.deepEqual(s.store.listCommands(s.user.id), [], 'nothing queued before approval');

    // The agent's token cannot reach the approval endpoint.
    assert.equal((await s.call(`/v1/submissions/${p.id}/decision`, s.t.agent, 'POST', { decision: 'approve' })).status, 403);
    // Another account cannot see or approve it.
    assert.equal((await s.call(`/v1/submissions/${p.id}/decision`, s.t.otherPhone, 'POST', { decision: 'approve' })).status, 404);
    assert.equal((await s.call('/v1/submissions', s.t.otherPhone)).body.items.length, 0);

    const inbox = await s.call('/v1/submissions?state=승인 대기', s.t.phone);
    assert.equal(inbox.body.items.length, 1);
    const ok = await s.call(`/v1/submissions/${p.id}/decision`, s.t.phone, 'POST', { decision: 'approve', device: '내 폰' });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.state, '승인됨');
    const cmds = s.store.listCommands(s.user.id);
    assert.equal(cmds.length, 1);
    assert.equal(cmds[0].type, 'submit_application');
    assert.equal(cmds[0].payload.to, 'jobs@example.com');

    // A decision is final.
    assert.equal((await s.call(`/v1/submissions/${p.id}/decision`, s.t.phone, 'POST', { decision: 'reject' })).status, 409);
    assert.equal((await s.mcp('list_submissions', { state: '승인됨' })).count, 1);
  } finally { await s.close(); }
});

test('reject queues nothing; bad packets are refused', async () => {
  const s = await setup();
  try {
    const p = await s.mcp('prepare_submission', { applicationId: 'app-1', method: 'site', url: 'https://jobs.example.com/apply/1', body: '지원 동기: ...' });
    assert.equal(p.to, '');
    const r = await s.call(`/v1/submissions/${p.id}/decision`, s.t.phone, 'POST', { decision: 'reject' });
    assert.equal(r.body.state, '거절됨');
    assert.deepEqual(s.store.listCommands(s.user.id), []);
    assert.equal((await s.call(`/v1/submissions/${p.id}/decision`, s.t.phone, 'POST', { decision: 'maybe' })).status, 400);

    await assert.rejects(s.mcp('prepare_submission', { applicationId: 'nope', method: 'email', to: 'a@b.co', body: 'x' }), /지원 기록/);
    await assert.rejects(s.mcp('prepare_submission', { applicationId: 'app-1', method: 'email', to: 'not-an-email', body: 'x' }), /받는 주소/);
    await assert.rejects(s.mcp('prepare_submission', { applicationId: 'app-1', method: 'site', url: 'http://plain.example.com', body: 'x' }), /https/);
    await assert.rejects(s.mcp('prepare_submission', { applicationId: 'app-1', method: 'email', to: 'a@b.co', body: 'x', attachments: ['missing'] }), /자료실/);
  } finally { await s.close(); }
});

test('phone records the send after approval and the application moves to 지원 완료', async () => {
  const s = await setup();
  try {
    const p = await s.mcp('prepare_submission', { applicationId: 'app-1', method: 'email', to: 'jobs@example.com', body: '지원합니다.' });
    assert.equal((await s.call(`/v1/submissions/${p.id}/result`, s.t.phone, 'POST', { result: '접수함' })).status, 409, 'not before approval');
    await s.call(`/v1/submissions/${p.id}/decision`, s.t.phone, 'POST', { decision: 'approve' });
    assert.equal((await s.call(`/v1/submissions/${p.id}/result`, s.t.agent, 'POST', { result: '접수함' })).status, 403, 'agent cannot record it');
    assert.equal((await s.call(`/v1/submissions/${p.id}/result`, s.t.phone, 'POST', { result: 'done' })).status, 400);
    const r = await s.call(`/v1/submissions/${p.id}/result`, s.t.phone, 'POST', { result: '접수함' });
    assert.equal(r.body.state, '접수함');
    assert.equal(s.store.get(s.user.id, 'application', 'app-1').data.status, '지원 완료');
  } finally { await s.close(); }
});

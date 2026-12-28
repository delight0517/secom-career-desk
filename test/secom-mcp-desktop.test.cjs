'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawn } = require('node:child_process');
const APP = path.join(__dirname, '..');
const LAUNCHER = path.join(__dirname, '..', 'mcp');
const core = require(path.join(APP, 'secom-mcp-core.cjs'));
const { startSecomMcpServer } = require(path.join(APP, 'secom-mcp-server.cjs'));

// ---------- renderer control in a fake page ----------
function makePage() {
  const store = new Map();
  const items = [{ id: 'a1', company: '넥슨', role: '게임 기획', status: '관심', deadline: '2000-01-01', followup: '', notes: '', workspaceId: 'w1' }];
  const workspaces = [{ id: 'w1', name: '게임 기획', field: '게임', roles: ['기획'] }];
  const tasks = [];
  let renders = 0, reviewed = null;
  const elements = { careerProfileText: { value: '기존 프로필' }, careerProfileStatus: { textContent: '' }, workspaceProposal: { scrollIntoView() {} }, chatTab: { clicks: 0, click() { this.clicks++; } } };
  const window = {};
  window.secomTrackerControl = { getItems: () => items, getWorkspaces: () => workspaces, saveAndRender: () => { renders++; store.set('secom-career-desk-v1', JSON.stringify(items)); } };
  window.secomTaskQueueControl = { list: () => tasks.slice(), add: ({ title }) => { const t = { id: 't' + (tasks.length + 1), title, status: '대기' }; tasks.unshift(t); return t; }, update: ({ id, status }) => { const t = tasks.find(x => x.id === id); if (!t) throw new Error('작업을 찾지 못했습니다.'); t.status = status; return t; } };
  window.secomReviewGoogleAction = (action, request) => { reviewed = { action, request }; };
  const context = { window, document: { getElementById: id => elements[id] || null, querySelector: sel => sel === '[data-view="chat"]' ? elements.chatTab : null }, localStorage: { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)) }, crypto: globalThis.crypto, URL, Date, console };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(APP, 'renderer', 'secom-control.js'), 'utf8'), context);
  return { control: context.window.secomControl, items, tasks, store, elements, get renders() { return renders; }, get reviewed() { return reviewed; } };
}

test('renderer: list, create, update, schedule', async () => {
  const page = makePage();
  let r = await page.control.call('list_applications', { query: '넥슨' });
  assert.equal(r.ok, true); assert.equal(r.value.total, 1);
  r = await page.control.call('upsert_application', { company: '크래프톤', role: '레벨 디자이너', status: '지원 준비', deadline: '2099-01-10' });
  assert.equal(r.ok, true); assert.equal(r.value.created, true); assert.equal(page.items.length, 2); assert.equal(page.renders, 1);
  const id = r.value.item.id;
  r = await page.control.call('upsert_application', { id, status: '지원 완료', appendNote: '포트폴리오 제출' });
  assert.equal(r.ok, true); assert.ok(r.value.item.appliedAt); assert.match(r.value.item.notes, /포트폴리오 제출/);
  r = await page.control.call('upsert_application', { company: 'x' });
  assert.equal(r.ok, false);
  r = await page.control.call('upsert_application', { company: 'x', role: 'y', url: 'javascript:alert(1)' });
  assert.equal(r.ok, false);
  r = await page.control.call('upsert_application', { company: 'x', role: 'y', workspaceId: 'nope' });
  assert.equal(r.ok, false);
  r = await page.control.call('list_schedule', { days: 365 * 100 > 365 ? 365 : 30 });
  assert.equal(r.ok, true);
  assert.ok(r.value.events.some(e => e.overdue && e.company === '넥슨'));
  r = await page.control.call('list_workspaces');
  assert.equal(r.value.workspaces[0].applications, 1);
});

test('renderer: profile append keeps old text; tasks; mail only opens review', async () => {
  const page = makePage();
  let r = await page.control.call('append_profile_note', { text: '게임 기획 지원 중' });
  assert.equal(r.ok, true);
  assert.match(page.elements.careerProfileText.value, /^기존 프로필\n\n.*게임 기획 지원 중$/);
  r = await page.control.call('add_task', { title: '자기소개서 초안' });
  assert.equal(r.ok, true);
  r = await page.control.call('update_task', { id: r.value.task.id, status: '진행 중' });
  assert.equal(r.value.task.status, '진행 중');
  r = await page.control.call('open_mail_draft_for_review', { to: 'a@b.com, c@d.com', subject: 's', text: 't' });
  assert.equal(r.ok, false, 'two recipients refused');
  r = await page.control.call('open_mail_draft_for_review', { to: 'hr@example.com', subject: '지원서', text: '안녕하세요', applicationId: 'a1' });
  assert.equal(r.ok, true); assert.equal(r.value.sent, false);
  assert.equal(page.reviewed.action.type, 'mail_draft');
  assert.equal(page.elements.chatTab.clicks, 1, 'switches to the chat view so the draft is visible');
});

// ---------- dispatcher ----------
test('dispatcher: initialize, list, arg checks, notifications', async () => {
  const calls = [];
  const d = core.createMcpDispatcher({ callTool: async (n, a) => { calls.push([n, a]); return { ok: 1 }; } });
  const init = await d.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
  assert.equal(init.result.protocolVersion, '2025-03-26');
  assert.equal(await d.handle({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
  const list = await d.handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  assert.equal(list.result.tools.length, core.TOOLS.length);
  assert.ok(!list.result.tools.some(t => /send_mail|delete/.test(t.name)), 'no send/delete tools');
  const bad = await d.handle({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'upsert_application', arguments: { status: '없는상태' } } });
  assert.equal(bad.result.isError, true); assert.equal(calls.length, 0);
  const badDate = await d.handle({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'upsert_application', arguments: { deadline: '12/31' } } });
  assert.equal(badDate.result.isError, true);
  const ok = await d.handle({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'list_schedule', arguments: { days: 7 } } });
  assert.deepEqual(ok.result.structuredContent, { ok: 1 });
  const unknown = await d.handle({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'nope' } });
  assert.equal(unknown.error.code, -32602);
});

// ---------- HTTP server + stdio launcher ----------
async function withServer(fn) {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'secom-mcp-'));
  fs.writeFileSync(path.join(userData, 'secom-mcp.json'), JSON.stringify({ version: 1, enabled: true, port: 47000 + Math.floor(Math.random() * 900) }));
  const handle = await startSecomMcpServer({ userData, backend: { callTool: async (n, a) => ({ tool: n, args: a }) } });
  try { await fn({ handle, userData, config: JSON.parse(fs.readFileSync(path.join(userData, 'secom-mcp.json'), 'utf8')) }); }
  finally { await handle.close(); }
}

test('http: auth, origin, host and MCP over POST', async () => {
  await withServer(async ({ handle, config }) => {
    const post = (body, headers = {}) => fetch(handle.url, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${config.token}`, ...headers }, body: JSON.stringify(body) });
    assert.equal((await post({ jsonrpc: '2.0', id: 1, method: 'ping' }, { authorization: 'Bearer wrong' })).status, 401);
    assert.equal((await post({ jsonrpc: '2.0', id: 1, method: 'ping' }, { origin: 'https://evil.example' })).status, 403);
    assert.equal((await fetch(handle.url, { method: 'GET', headers: { authorization: `Bearer ${config.token}` } })).status, 405);
    assert.equal((await post({ jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202);
    const r = await (await post({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'get_application', arguments: { id: 'a1' } } })).json();
    assert.deepEqual(r.result.structuredContent, { tool: 'get_application', args: { id: 'a1' } });
    assert.equal(config.activePort, handle.port);
    assert.ok(config.token.length >= 32);
  });
});

test('stdio launcher: connects without the app, forwards calls when it runs', async () => {
  await withServer(async ({ userData }) => {
    const run = (configFile, lines) => new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [path.join(LAUNCHER, 'secom-mcp-stdio.cjs')], { env: { ...process.env, SECOM_MCP_CONFIG: configFile } });
      let out = ''; child.stdout.on('data', d => out += d); child.on('error', reject);
      child.on('exit', () => resolve(out.trim().split('\n').filter(Boolean).map(JSON.parse)));
      child.stdin.end(lines.map(l => JSON.stringify(l)).join('\n') + '\n');
    });
    const msgs = [
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 2, method: 'tools/list' },
      { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'secom_status', arguments: {} } },
    ];
    const live = await run(path.join(userData, 'secom-mcp.json'), msgs);
    assert.equal(live.length, 3);
    assert.equal(live[2].result.structuredContent.tool, 'secom_status');
    const offline = await run(path.join(userData, 'missing.json'), msgs);
    assert.equal(offline[0].result.serverInfo.name, 'secom-career-desk');
    assert.equal(offline[1].result.tools.length, core.TOOLS.length);
    assert.equal(offline[2].result.isError, true);
  });
});

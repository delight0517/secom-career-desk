'use strict';
// Claude 플러그인(plugins/secom-career-desk)과 토큰 인증 확인.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { register } = require('node:module');
const { pathToFileURL } = require('node:url');
const { openStore } = require('../cloud/src/store.cjs');
const { createServer } = require('../cloud/src/server.cjs');

const ROOT = path.join(__dirname, '..');
const PLUGIN = path.join(ROOT, 'plugins', 'secom-career-desk');
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

test('plugin manifest, marketplace and MCP config are consistent and hold no secrets', () => {
  const market = readJson(path.join(ROOT, '.claude-plugin', 'marketplace.json'));
  const manifest = readJson(path.join(PLUGIN, '.claude-plugin', 'plugin.json'));
  const entry = market.plugins.find((p) => p.name === manifest.name);
  assert.ok(entry, 'marketplace lists the plugin');
  assert.equal(path.resolve(ROOT, entry.source), PLUGIN);
  const mcp = readJson(path.join(PLUGIN, '.mcp.json')).mcpServers;
  assert.deepEqual(Object.keys(mcp).sort(), ['secom', 'secom-cloud', 'secom-promo']);
  assert.match(mcp.secom.args[0], /^\$\{CLAUDE_PLUGIN_ROOT\}\//);
  assert.equal(mcp['secom-cloud'].headers.Authorization, 'Bearer ${SECOM_API_TOKEN:-}');
  for (const file of walk(PLUGIN)) assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /sck_[\w-]{20,}/, `${file} has a token`);
  for (const skill of fs.readdirSync(path.join(PLUGIN, 'skills'))) {
    const text = fs.readFileSync(path.join(PLUGIN, 'skills', skill, 'SKILL.md'), 'utf8');
    assert.match(text, new RegExp(`^---\\nname: ${skill}\\ndescription: .+\\n---\\n`), `${skill} front matter`);
  }
});

test('plugin ships the same desktop launcher and core as the app', () => {
  for (const [shipped, source] of [['secom-mcp-stdio.cjs', 'mcp/secom-mcp-stdio.cjs'], ['secom-mcp-core.cjs', 'secom-mcp-core.cjs']]) {
    assert.equal(fs.readFileSync(path.join(PLUGIN, 'server', shipped), 'utf8'), fs.readFileSync(path.join(ROOT, source), 'utf8'), `${shipped} out of date: copy ${source}`);
  }
});

test('cloud server: every MCP request needs an mcp-scoped Bearer token', async () => {
  const store = openStore(':memory:');
  const server = createServer(store, { allowedOrigins: [] });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/mcp`;
  const user = store.createUser('plugin@example.com');
  const mcpToken = store.issueToken(user.id, 'Claude 플러그인', 'mcp');
  const syncToken = store.issueToken(user.id, 'PC', 'sync');
  const post = (auth) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...(auth === undefined ? {} : { authorization: auth }) }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) });
  try {
    assert.equal((await post()).status, 401);
    assert.equal((await post('Bearer ')).status, 401); // SECOM_API_TOKEN이 비어 있을 때 플러그인이 보내는 모양
    assert.equal((await post('Bearer sck_wrong')).status, 401);
    assert.equal((await post(`Bearer ${syncToken}`)).status, 403);
    const ok = await post(`Bearer ${mcpToken}`);
    assert.equal(ok.status, 200);
    const names = (await ok.json()).result.tools.map((t) => t.name);
    assert.ok(names.includes('list_schedule') && names.includes('prepare_alba_application'));
    assert.ok(!names.some((n) => /delete|send/.test(n)));
  } finally { await new Promise((r) => server.close(r)); }
});

test('Cloudflare worker: header token for Claude, path key for ChatGPT, nothing else', async () => {
  // Node에는 cloudflare:workers와 timingSafeEqual이 없어 시험용으로만 채웁니다.
  register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, next) { return s === 'cloudflare:workers' ? { url: 'data:text/javascript,export class DurableObject {}', shortCircuit: true } : next(s, c); }`));
  if (!crypto.subtle.timingSafeEqual) crypto.subtle.timingSafeEqual = (a, b) => a.length === b.length && require('node:crypto').timingSafeEqual(a, b);
  const worker = (await import(pathToFileURL(path.join(ROOT, 'cloud', 'src', 'worker.mjs')).href)).default;
  const key = 'k'.repeat(40);
  const calls = [];
  const env = { SECOM_KEY: key, SECOM_DATA: { idFromName: () => 'owner', get: () => ({ mcp: async (payload, actor) => { calls.push(actor); return { jsonrpc: '2.0', id: payload.id, result: {} }; } }) } };
  const req = (p, auth) => worker.fetch(new Request(`https://x.example${p}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(auth ? { authorization: auth } : {}) }, body: '{"jsonrpc":"2.0","id":1,"method":"ping"}' }), env);
  assert.equal((await req('/mcp')).status, 401);
  assert.equal((await req('/mcp', 'Bearer ')).status, 401);
  assert.equal((await req('/mcp', `Bearer ${'x'.repeat(40)}`)).status, 401);
  assert.equal((await req(`/mcp/${'x'.repeat(40)}`)).status, 404);
  assert.equal((await req('/other', `Bearer ${key}`)).status, 404);
  assert.equal((await req('/mcp', `Bearer ${key}`)).status, 200);
  assert.equal((await req(`/mcp/${key}`)).status, 200);
  assert.deepEqual(calls, ['Claude (세콤 플러그인)', 'ChatGPT (세콤 MCP)']);
  assert.equal((await worker.fetch(new Request('https://x.example/mcp', { method: 'POST', headers: { authorization: `Bearer ${key}` } }), { ...env, SECOM_KEY: 'short' })).status, 401);
});

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]);
}

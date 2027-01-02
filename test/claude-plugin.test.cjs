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
  assert.deepEqual(Object.keys(mcp).sort(), ['secom', 'secom-benefits', 'secom-cloud', 'secom-places', 'secom-promo']);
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

test('Cloudflare worker: nothing opens without the key or an OAuth login', async () => {
  // Node에는 cloudflare:workers가 없어 시험용으로만 채웁니다.
  register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, next) { return s === 'cloudflare:workers' ? { url: 'data:text/javascript,export class DurableObject {}', shortCircuit: true } : next(s, c); }`));
  const worker = (await import(pathToFileURL(path.join(ROOT, 'cloud', 'src', 'worker.mjs')).href)).default;
  const key = 'k'.repeat(40);
  const used = new Set();
  const env = { SECOM_KEY: key, SECOM_DATA: { idFromName: () => 'owner', get: () => ({
    mcp: async (payload) => ({ jsonrpc: '2.0', id: payload.id, result: {} }),
    useOnce: async (id) => !used.has(id) && Boolean(used.add(id)),
  }) } };
  const base = 'https://x.example';
  const call = (p, init = {}) => worker.fetch(new Request(`${base}${p}`, init), env);
  const ping = (auth, p = '/mcp') => call(p, { method: 'POST', headers: { 'content-type': 'application/json', ...(auth ? { authorization: auth } : {}) }, body: '{"jsonrpc":"2.0","id":1,"method":"ping"}' });

  const denied = await ping();
  assert.equal(denied.status, 401);
  assert.match(denied.headers.get('www-authenticate'), /resource_metadata="https:\/\/x\.example\/\.well-known\//);
  assert.equal((await ping(`Bearer ${'x'.repeat(40)}`)).status, 401);
  assert.equal((await ping(undefined, `/mcp/${key}`)).status, 404);
  // 공개 지원 찾기 주소는 로그인 없이 열리지만 그 도구 하나만 보입니다.
  const open_ = await call('/public/benefits', { method: 'POST', body: '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' });
  assert.deepEqual((await open_.json()).result.tools.map((t) => t.name), ['find_benefits']);
  assert.equal((await ping(`Bearer ${key}`)).status, 200);

  const redirect = 'https://chatgpt.com/connector_platform_oauth_redirect';
  const register_ = (uri) => call('/oauth/register', { method: 'POST', body: JSON.stringify({ redirect_uris: [uri] }) });
  assert.equal((await register_('https://evil.example/cb')).status, 400);
  assert.equal((await register_('http://chatgpt.com/cb')).status, 400);
  const { client_id } = await (await register_(redirect)).json();
  const verifier = 'v'.repeat(64);
  const challenge = require('node:crypto').createHash('sha256').update(verifier).digest('base64url');
  const ask = { response_type: 'code', client_id, redirect_uri: redirect, state: 's1', code_challenge: challenge, code_challenge_method: 'S256', resource: `${base}/mcp` };
  assert.equal((await call(`/oauth/authorize?${new URLSearchParams(ask)}`)).status, 200);
  assert.equal((await call(`/oauth/authorize?${new URLSearchParams({ ...ask, redirect_uri: 'https://claude.ai/other' })}`)).status, 400);
  const submit = (secom_key) => call('/oauth/authorize', { method: 'POST', body: new URLSearchParams({ ...ask, secom_key }).toString() });
  assert.equal((await submit('wrong')).status, 401);
  const back = new URL((await submit(key)).headers.get('location'));
  assert.equal(back.searchParams.get('state'), 's1');
  assert.equal(back.searchParams.get('iss'), base);
  const token = (params) => call('/oauth/token', { method: 'POST', body: new URLSearchParams({ client_id, ...params }).toString() });
  const grant = { grant_type: 'authorization_code', code: back.searchParams.get('code'), redirect_uri: redirect };
  assert.equal((await token({ ...grant, code_verifier: 'wrong' })).status, 400);
  const got = await (await token({ ...grant, code_verifier: verifier })).json();
  assert.equal((await token({ ...grant, code_verifier: verifier })).status, 400, 'a code works once');
  assert.equal((await ping(`Bearer ${got.access_token}`)).status, 200);
  assert.equal((await ping(`Bearer ${got.refresh_token}`)).status, 401);
  assert.equal((await ping(`Bearer ${client_id}`)).status, 401);
  assert.equal((await token({ grant_type: 'refresh_token', refresh_token: got.refresh_token })).status, 200);
  env.SECOM_KEY = 'n'.repeat(40);
  assert.equal((await ping(`Bearer ${got.access_token}`)).status, 401, 'changing the key signs everything out');
  env.SECOM_KEY = 'short';
  assert.equal((await ping(`Bearer short`)).status, 503);
});

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]);
}

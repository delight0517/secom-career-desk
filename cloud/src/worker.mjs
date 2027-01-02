// 세콤을 Cloudflare 무료 요금제에 올리는 진입점. 어느 AI든 같은 주소 하나(/mcp)를 씁니다. 로그인 없이는 아무것도 안 열립니다.
//   Authorization: Bearer <SECOM_KEY>   헤더를 넣을 수 있는 곳 (Claude Code, Codex 등)
//   OAuth 로그인                        헤더를 못 넣는 곳 (ChatGPT, claude.ai). 로그인 화면에 SECOM_KEY를 한 번 넣습니다.
import { DurableObject } from 'cloudflare:workers';
import storeModule from './store.cjs';
import core from './secom-mcp-core.cjs';
import tools from './tools.cjs';
import alba from './alba.cjs';
import shifts from './shifts.cjs';
import submissions from './submissions.cjs';
import places from './places.cjs';
import { handleOAuth, open, keyMatches } from './oauth.mjs';

const MAX_BODY = 512 * 1024;
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers },
});

// store.cjs가 쓰는 node:sqlite 모양을 Durable Object SQLite에 맞춥니다.
const adapt = (storage) => ({
  exec: (sql) => { storage.sql.exec(sql); },
  prepare: (sql) => ({
    get: (...a) => storage.sql.exec(sql, ...a).toArray()[0],
    all: (...a) => storage.sql.exec(sql, ...a).toArray(),
    run: (...a) => { const c = storage.sql.exec(sql, ...a); c.toArray(); return { changes: c.rowsWritten }; },
  }),
  transaction: (fn) => storage.transactionSync(fn),
});

export class SecomData extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.store = storeModule.openStore(adapt(ctx.storage));
    const row = this.store.db.prepare('SELECT id FROM users LIMIT 1').get();
    this.userId = row ? row.id : this.store.createUser('owner@secom.local').id;
  }
  // 로그인 코드는 한 번만 씁니다.
  async useOnce(id, exp) {
    const sql = this.ctx.storage.sql;
    sql.exec('CREATE TABLE IF NOT EXISTS used_codes (id TEXT PRIMARY KEY, exp INTEGER NOT NULL)');
    sql.exec('DELETE FROM used_codes WHERE exp < ?', Math.floor(Date.now() / 1000));
    if (sql.exec('SELECT id FROM used_codes WHERE id = ?', id).toArray().length) return false;
    sql.exec('INSERT INTO used_codes (id, exp) VALUES (?, ?)', id, exp);
    return true;
  }
  async phone(req) {
    try { return submissions.phoneRoute(this.store, this.userId, req); }
    catch (e) { return { status: e.status || (/^invalid/.test(e.message) ? 400 : 500), body: { error: e.status || /^invalid/.test(e.message) ? e.message : 'internal error' } }; }
  }
  async mcp(payload, actor = '에이전트 (세콤 MCP)') {
    const backend = tools.createCloudBackend(this.store, this.userId, { actor });
    return core.createMcpDispatcher(backend, { extraTools: [alba.ALBA_TOOL, ...shifts.SHIFT_TOOLS, ...places.PLACE_TOOLS, ...submissions.SUBMISSION_TOOLS] }).handle(payload);
  }
}

export default {
  async fetch(request, env) {
    const { pathname, origin } = new URL(request.url);
    if (pathname === '/healthz') return json({ ok: true });
    // 열쇠가 없거나 짧게 설정되면 아무도 못 들어옵니다.
    if (!env.SECOM_KEY || env.SECOM_KEY.length < 32) return json({ error: 'not configured' }, 503);
    const data = () => env.SECOM_DATA.get(env.SECOM_DATA.idFromName('owner'));
    const auth = await handleOAuth(request, env, (id, exp) => data().useOnce(id, exp));
    if (auth) return auth;
    // 폰 승인함: 폰 열쇠(SECOM_PHONE_KEY)로만. AI 열쇠·로그인으로는 승인 주소에 못 들어옵니다.
    if (pathname.startsWith('/v1/submissions')) {
      const allow = env.PHONE_ORIGIN || 'https://delight0517.github.io';
      const cors = request.headers.get('origin') === allow ? { 'access-control-allow-origin': allow, vary: 'origin' } : {};
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors, 'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': 'authorization, content-type', 'access-control-max-age': '600' } });
      const h = String(request.headers.get('authorization') || '');
      const phoneKey = env.SECOM_PHONE_KEY || '';
      const ok = phoneKey.length >= 32 && h.startsWith('Bearer ') && await keyMatches({ SECOM_KEY: phoneKey }, h.slice(7).trim());
      if (!ok) return json({ error: 'unauthorized' }, 401, cors);
      let body = {};
      if (request.method === 'POST') { const t = await request.text(); if (t.length > MAX_BODY) return json({ error: 'body too large' }, 413, cors); try { body = t ? JSON.parse(t) : {}; } catch { return json({ error: 'invalid JSON' }, 400, cors); } }
      const r = await data().phone({ method: request.method, path: pathname, query: Object.fromEntries(new URL(request.url).searchParams), body, device: 'phone' });
      return json(r.body, r.status, cors);
    }
    if (pathname !== '/mcp') return json({ error: 'not found' }, 404);
    const header = String(request.headers.get('authorization') || '');
    const given = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const byKey = given && await keyMatches(env, given);
    const byLogin = !byKey && given ? await open(env, given, 'access') : null;
    if (!byKey && byLogin?.aud !== `${origin}/mcp`) {
      return json({ error: 'unauthorized' }, 401, { 'www-authenticate': `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp"` });
    }
    if (request.method !== 'POST') return json({ error: 'use POST' }, 405, { allow: 'POST' });
    if (!String(request.headers.get('content-type')).startsWith('application/json')) return json({ error: 'content-type must be application/json' }, 415);
    const text = await request.text();
    if (text.length > MAX_BODY) return json({ error: 'body too large' }, 413);
    let payload;
    try { payload = JSON.parse(text); } catch { return json({ error: 'invalid JSON' }, 400); }
    const reply = await data().mcp(payload, byKey ? '에이전트 (세콤 열쇠)' : '에이전트 (세콤 로그인)');
    return reply === null ? new Response(null, { status: 202 }) : json(reply);
  },
};

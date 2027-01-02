// 세콤을 Cloudflare 무료 요금제에 올리는 진입점. 어느 AI든 같은 주소 하나(/mcp)를 씁니다. 로그인 없이는 아무것도 안 열립니다.
//   Authorization: Bearer <SECOM_KEY>   헤더를 넣을 수 있는 곳 (Claude Code, Codex 등)
//   OAuth 로그인                        헤더를 못 넣는 곳 (ChatGPT, claude.ai). 로그인 화면에 열쇠를 한 번 넣습니다.
// 주인은 SECOM_KEY, 다른 사람은 각자의 열쇠(users.mjs)를 쓰고 자료 저장소가 서로 따로입니다.
import { DurableObject } from 'cloudflare:workers';
import storeModule from './store.cjs';
import core from './secom-mcp-core.cjs';
import tools from './tools.cjs';
import alba from './alba.cjs';
import shifts from './shifts.cjs';
import submissions from './submissions.cjs';
import places from './places.cjs';
import benefits from './benefits.cjs';
import { handleOAuth, open } from './oauth.mjs';
import { handleUsers, identify } from './users.mjs';

const MAX_BODY = 512 * 1024;
const DESKTOP_ONLY = ['open_mail_draft_for_review', 'save_library_document', 'prepare_submission', 'list_submissions'];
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
  // 사용자가 자기 자료를 지우면 모두 없애고, 그 열쇠는 다시 못 쓰게 표시만 남깁니다.
  async wipe() {
    await this.ctx.storage.deleteAll();
    await this.ctx.storage.put('deleted', true);
  }
  async mcp(payload, actor = '에이전트 (세콤 MCP)') {
    if (await this.ctx.storage.get('deleted')) return { deleted: true };
    const backend = tools.createCloudBackend(this.store, this.userId, { actor });
    const dispatcher = core.createMcpDispatcher(backend, { extraTools: [alba.ALBA_TOOL, ...shifts.SHIFT_TOOLS, ...places.PLACE_TOOLS, ...benefits.BENEFIT_TOOLS, ...submissions.SUBMISSION_TOOLS] });
    // PC 세콤이 있어야 끝나는 도구는 온라인 서버에서 감춥니다(아직 PC와 동기화가 없습니다).
    if (payload?.method === 'tools/call' && DESKTOP_ONLY.includes(payload.params?.name)) {
      return { jsonrpc: '2.0', id: payload.id, error: { code: -32602, message: `Unknown tool: ${payload.params.name}` } };
    }
    const reply = await dispatcher.handle(payload);
    if (reply?.result?.tools) reply.result.tools = reply.result.tools.filter((t) => !DESKTOP_ONLY.includes(t.name));
    return reply;
  }
}

export default {
  async fetch(request, env) {
    const { pathname, origin } = new URL(request.url);
    if (pathname === '/healthz') return json({ ok: true });
    // 누구나 쓰는 지원·혜택 찾기. 개인 자료와 이어져 있지 않고 아무것도 저장하지 않습니다.
    if (pathname === '/public/benefits') {
      if (request.method !== 'POST') return json({ error: 'use POST' }, 405, { allow: 'POST' });
      const body = await request.text();
      if (body.length > 4096) return json({ error: 'body too large' }, 413);
      let message;
      try { message = JSON.parse(body); } catch { return json({ error: 'invalid JSON' }, 400); }
      const reply = await benefits.createBenefitRpc()(message);
      return reply === null ? new Response(null, { status: 202 }) : json(reply);
    }
    // 열쇠가 없거나 짧게 설정되면 아무도 못 들어옵니다.
    if (!env.SECOM_KEY || env.SECOM_KEY.length < 32) return json({ error: 'not configured' }, 503);
    const dataFor = (who) => env.SECOM_DATA.get(env.SECOM_DATA.idFromName(who === 'owner' ? 'owner' : `user:${who}`));
    const handled = await handleOAuth(request, env, (id, exp) => dataFor('owner').useOnce(id, exp)) || await handleUsers(request, env, dataFor);
    if (handled) return handled;
    if (pathname !== '/mcp') return json({ error: 'not found' }, 404);
    const header = String(request.headers.get('authorization') || '');
    const given = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const byKey = given ? await identify(env, given) : null;
    const login = !byKey && given ? await open(env, given, 'access') : null;
    const who = byKey || (login?.aud === `${origin}/mcp` ? login.u : null);
    const denied = () => json({ error: 'unauthorized' }, 401, { 'www-authenticate': `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp"` });
    if (!who) return denied();
    if (request.method !== 'POST') return json({ error: 'use POST' }, 405, { allow: 'POST' });
    if (!String(request.headers.get('content-type')).startsWith('application/json')) return json({ error: 'content-type must be application/json' }, 415);
    const text = await request.text();
    if (text.length > MAX_BODY) return json({ error: 'body too large' }, 413);
    let payload;
    try { payload = JSON.parse(text); } catch { return json({ error: 'invalid JSON' }, 400); }
    if (Array.isArray(payload)) return json({ error: 'batch not supported' }, 400);
    const reply = await dataFor(who).mcp(payload, byKey ? '에이전트 (세콤 열쇠)' : '에이전트 (세콤 로그인)');
    if (reply?.deleted) return denied();
    return reply === null ? new Response(null, { status: 202 }) : json(reply);
  },
};

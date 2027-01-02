// 세콤을 Cloudflare 무료 요금제에 올리는 진입점. 혼자 쓰는 용도로, 모든 요청에 SECOM_KEY가 있어야 합니다.
//   POST /mcp/<SECOM_KEY>                         ChatGPT 커넥터용(헤더를 못 넣어서 주소가 곧 열쇠)
//   POST /mcp  + Authorization: Bearer <SECOM_KEY>  Claude 플러그인용(열쇠가 주소·기록에 남지 않음)
// 로그인(OAuth)은 다음 단계입니다.
import { DurableObject } from 'cloudflare:workers';
import storeModule from './store.cjs';
import core from './secom-mcp-core.cjs';
import tools from './tools.cjs';
import alba from './alba.cjs';
import shifts from './shifts.cjs';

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
    this.userId = row ? row.id : null;
  }
  async readonlySmoke() {
    if (!this.userId) return false;
    this.store.db.prepare('SELECT 1 FROM records WHERE user_id = ? LIMIT 1').get(this.userId);
    return true;
  }
  async mcp(payload, actor = 'ChatGPT (세콤 MCP)') {
    if (!this.userId) this.userId = this.store.createUser('owner@secom.local').id;
    const backend = tools.createCloudBackend(this.store, this.userId, { actor });
    return core.createMcpDispatcher(backend, { extraTools: [alba.ALBA_TOOL, ...shifts.SHIFT_TOOLS] }).handle(payload);
  }
}

const digest = async (v) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)));

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/healthz') return json({ ok: true });
    const inPath = (pathname.match(/^\/mcp\/([\w-]+)$/) || [])[1];
    const header = String(request.headers.get('authorization') || '');
    const inHeader = (pathname === '/mcp' || pathname === '/v1/readonly-smoke') && header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const given = inPath || inHeader;
    // 열쇠가 없거나 짧게 설정되면 아무도 못 들어옵니다.
    if (!given || !env.SECOM_KEY || env.SECOM_KEY.length < 32
      || !crypto.subtle.timingSafeEqual(await digest(given), await digest(env.SECOM_KEY))) {
      return (pathname === '/mcp' || pathname === '/v1/readonly-smoke') ? json({ error: 'unauthorized' }, 401, { 'www-authenticate': 'Bearer' }) : json({ error: 'not found' }, 404);
    }
    if (pathname === '/v1/readonly-smoke') {
      if (request.method !== 'GET') return json({ error: 'method not allowed' }, 405, { allow: 'GET' });
      const ok = await env.SECOM_DATA.get(env.SECOM_DATA.idFromName('owner')).readonlySmoke();
      return ok ? json({ service: 'secom', schema: 1, ok: true }) : json({ error: 'account unavailable' }, 503);
    }
    if (request.method !== 'POST') return json({ error: 'use POST' }, 405, { allow: 'POST' });
    if (!String(request.headers.get('content-type')).startsWith('application/json')) return json({ error: 'content-type must be application/json' }, 415);
    const text = await request.text();
    if (text.length > MAX_BODY) return json({ error: 'body too large' }, 413);
    let payload;
    try { payload = JSON.parse(text); } catch { return json({ error: 'invalid JSON' }, 400); }
    const actor = inHeader ? 'Claude (세콤 플러그인)' : 'ChatGPT (세콤 MCP)';
    const reply = await env.SECOM_DATA.get(env.SECOM_DATA.idFromName('owner')).mcp(payload, actor);
    return reply === null ? new Response(null, { status: 202 }) : json(reply);
  },
};

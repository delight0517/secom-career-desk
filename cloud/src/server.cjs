'use strict';
// Secom Cloud HTTP server.
//   POST /mcp                      remote MCP (Streamable HTTP, JSON responses) for agents. scope: mcp|all
//   GET  /v1/sync?since=<rev>      pull changes for the desktop app. scope: sync|all
//   POST /v1/sync                  push changes {device, changes:[{kind,id,data,updatedAt,deleted}]}
//   GET  /v1/commands              desktop-only actions waiting (mail draft review, library file save)
//   POST /v1/commands/:id          {status:'done'|'failed'|'dismissed', result}
//   GET  /healthz
// Auth: Authorization: Bearer sck_... (per device/agent, revocable). Browsers are
// refused unless their Origin is listed in SECOM_ALLOWED_ORIGINS.
const http = require('node:http');
const { createMcpDispatcher } = require('./secom-mcp-core.cjs');
const { createCloudBackend } = require('./tools.cjs');
const { ALBA_TOOL } = require('./alba.cjs');
const { SHIFT_TOOLS } = require('./shifts.cjs');
const { SUBMISSION_TOOLS, decideSubmission } = require('./submissions.cjs');
const { PLACE_TOOLS } = require('./places.cjs');
const { BENEFIT_TOOLS } = require('./benefits.cjs');

const MAX_BODY = 2 * 1024 * 1024;
const RATE_PER_MIN = 240;

function createServer(store, { allowedOrigins = (process.env.SECOM_ALLOWED_ORIGINS || '').split(',').filter(Boolean), urlToken = process.env.SECOM_URL_TOKEN === '1' } = {}) {
  const hits = new Map();
  const limited = (key) => {
    const minute = Math.floor(Date.now() / 60000);
    const entry = hits.get(key);
    if (!entry || entry.minute !== minute) { hits.set(key, { minute, n: 1 }); return false; }
    entry.n += 1;
    return entry.n > RATE_PER_MIN;
  };
  const send = (res, status, body, headers = {}) => {
    const text = body === undefined ? '' : JSON.stringify(body);
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers });
    res.end(text);
  };
  const readJson = (req) => new Promise((resolve, reject) => {
    const type = String(req.headers['content-type'] || '');
    if (!type.startsWith('application/json')) return reject(Object.assign(new Error('content-type must be application/json'), { status: 415 }));
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > MAX_BODY) { reject(Object.assign(new Error('body too large'), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null')); } catch { reject(Object.assign(new Error('invalid JSON'), { status: 400 })); } });
    req.on('error', reject);
  });
  const auth = (req, needed, pathToken) => {
    const header = String(req.headers.authorization || '');
    const token = pathToken || (header.startsWith('Bearer ') ? header.slice(7).trim() : '');
    const who = store.authenticate(token);
    if (!who) return { error: 401 };
    // 주소에 담긴 열쇠는 기록에 남기 쉬워서, AI 전용(mcp) 열쇠만 받습니다.
    if (pathToken ? who.scope !== needed : who.scope !== 'all' && who.scope !== needed) return { error: 403 };
    return who;
  };

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const origin = req.headers.origin;
      if (origin && !allowedOrigins.includes(origin)) return send(res, 403, { error: 'origin not allowed' });
      if (url.pathname === '/healthz') return send(res, 200, { ok: true });

      // ChatGPT 커넥터는 Authorization 헤더를 직접 넣을 수 없어, 켠 경우에만 /mcp/<열쇠> 를 받습니다.
      const pathToken = urlToken ? (url.pathname.match(/^\/mcp\/(sck_[\w-]+)$/) || [])[1] : undefined;
      const isMcp = url.pathname === '/mcp' || Boolean(pathToken);
      const who = auth(req, isMcp ? 'mcp' : 'sync', pathToken);
      if (who.error) return send(res, who.error, { error: who.error === 401 ? 'unauthorized' : 'forbidden' }, who.error === 401 ? { 'www-authenticate': 'Bearer' } : {});
      if (limited(who.userId)) return send(res, 429, { error: 'rate limited' }, { 'retry-after': '60' });

      if (isMcp) {
        if (req.method !== 'POST') return send(res, 405, { error: 'use POST' }, { allow: 'POST' });
        const payload = await readJson(req);
        const reply = await createMcpDispatcher(createCloudBackend(store, who.userId), { extraTools: [ALBA_TOOL, ...SHIFT_TOOLS, ...PLACE_TOOLS, ...BENEFIT_TOOLS, ...SUBMISSION_TOOLS] }).handle(payload);
        if (reply === null) { res.writeHead(202); return res.end(); }
        return send(res, 200, reply);
      }
      if (url.pathname === '/v1/sync' && req.method === 'GET') {
        return send(res, 200, store.pull(who.userId, Number(url.searchParams.get('since') || 0)));
      }
      if (url.pathname === '/v1/sync' && req.method === 'POST') {
        const body = await readJson(req);
        return send(res, 200, store.push(who.userId, body && body.changes, (body && body.device) || 'desktop'));
      }
      if (url.pathname === '/v1/commands' && req.method === 'GET') {
        return send(res, 200, { commands: store.listCommands(who.userId, url.searchParams.get('status') || 'pending') });
      }
      // 원서 접수 승인함: 사용자 기기(sync|all 토큰)에서만. MCP 도구에는 승인이 없습니다.
      if (url.pathname === '/v1/submissions' && req.method === 'GET') {
        const state = url.searchParams.get('state');
        return send(res, 200, { items: store.list(who.userId, 'submission').map((r) => ({ id: r.id, ...r.data })).filter((x) => !state || x.state === state) });
      }
      const d = url.pathname.match(/^\/v1\/submissions\/(sub_[\w-]+)\/decision$/);
      if (d && req.method === 'POST') {
        const body = await readJson(req);
        const result = decideSubmission(store, who.userId, d[1], body && body.decision, (body && body.device) || 'phone');
        return send(res, result ? 200 : 404, result || { error: 'no submission with that id' });
      }
      const m = url.pathname.match(/^\/v1\/commands\/(cmd_[\w-]+)$/);
      if (m && req.method === 'POST') {
        const body = await readJson(req);
        const ok = store.completeCommand(who.userId, m[1], body && body.status, body && body.result);
        return send(res, ok ? 200 : 404, ok ? { ok } : { error: 'no pending command with that id' });
      }
      return send(res, 404, { error: 'not found' });
    } catch (error) {
      const status = error.status || (/^(invalid|unknown kind|changes must|record too large)/.test(error.message) ? 400 : 500);
      return send(res, status, { error: status === 500 ? 'internal error' : error.message });
    }
  });
}

module.exports = { createServer };

if (require.main === module) {
  const { openStore } = require('./store.cjs');
  const store = openStore(process.env.SECOM_DB || 'secom-cloud.sqlite');
  const port = Number(process.env.PORT || 8787);
  const host = process.env.HOST || '127.0.0.1';
  createServer(store).listen(port, host, () => console.log(`Secom Cloud listening on http://${host}:${port}`));
}

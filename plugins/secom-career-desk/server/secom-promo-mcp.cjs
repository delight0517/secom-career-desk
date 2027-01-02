#!/usr/bin/env node
'use strict';
// 세콤 홍보 MCP(stdio). 세콤 앱이 꺼져 있어도 됩니다. 아무것도 올리지 않습니다:
// secom_promo_send_to_app 은 PC 세콤의 승인 대기 목록에 넣을 뿐이고, 승인과 올리기는 사람이 합니다.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const readline = require('node:readline');
const promo = require('./promo-core.js');

const home = () => process.env.USERPROFILE || process.env.HOME || os.homedir();
const stateFile = () => process.env.SECOM_PROMO_FILE || path.join(home(), '.secom', 'promo.json');
// 세콤 앱이 읽는 '에이전트가 쓴 초안' 파일.
const inboxFile = () => path.join(path.dirname(process.env.MOASIS_CATALOG_PATH || path.join(home(), '.moasis', 'app_catalog.json')), 'work_inbox.json');
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());

// 파일이 없을 때만 빈 값. 깨진 파일은 덮어쓰지 않고 멈춥니다.
function readJson(file, empty) {
  if (!fs.existsSync(file)) return empty;
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
}
function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(`${file}.tmp`, file);
}
const load = () => ({ items: [], custom: [], ...readJson(stateFile(), {}) });

const CHANNELS = ['threads', 'everytime', 'daangn'];
const str = { type: 'string' };
const TOOLS = [
  { name: 'secom_promo_targets', description: '홍보할 앱·전시회 목록과 실제 주소를 돌려줍니다.', inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'secom_promo_add_target', description: '홍보 대상을 추가합니다. line에는 확인한 사실만 적습니다.', inputSchema: { type: 'object', properties: { name: str, url: str, line: str }, required: ['name', 'url', 'line'], additionalProperties: false } },
  { name: 'secom_promo_draft', description: '오늘 초안을 하나 만듭니다(하루 한 개). more=true면 하나 더. 대기 초안 목록도 함께 돌려줍니다.', inputSchema: { type: 'object', properties: { targetId: str, more: { type: 'boolean' } }, additionalProperties: false } },
  { name: 'secom_promo_devlog', description: '공개 저장소의 최근 변경 제목으로 개발 일지 초안을 만듭니다. 올리지 않습니다.', inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'secom_promo_send_to_app', description: '고른 초안들을 PC 세콤의 승인 대기 목록에 넣습니다. 올리지 않습니다. 사용자가 세콤에서 승인하고 직접 올립니다.', inputSchema: { type: 'object', properties: { ids: { type: 'array', items: str }, channel: { type: 'string', enum: CHANNELS } }, required: ['ids', 'channel'], additionalProperties: false } },
  { name: 'secom_promo_status', description: '초안과 올린 글의 상태를 돌려줍니다(PC 세콤의 대기 목록 상태 포함).', inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
];

function appQueueFile() {
  if (process.env.SECOM_PROMO_QUEUE) return process.env.SECOM_PROMO_QUEUE;
  const base = process.platform === 'win32' ? (process.env.APPDATA || path.join(home(), 'AppData', 'Roaming'))
    : process.platform === 'darwin' ? path.join(home(), 'Library', 'Application Support') : (process.env.XDG_CONFIG_HOME || path.join(home(), '.config'));
  return ['Secom Career Desk', 'secom-career-desk'].map((n) => path.join(base, n, 'secom-promo-queue.json')).find((f) => fs.existsSync(f));
}

function call(name, args = {}) {
  const state = load();
  if (name === 'secom_promo_targets') return { targets: promo.allTargets(state.custom).map(({ id, name: n, url, lines }) => ({ id, name: n, url, lines })) };
  if (name === 'secom_promo_add_target') {
    const target = { id: `my-${Date.now()}`, name: String(args.name || '').trim().slice(0, 40), url: String(args.url || '').trim(), lines: [String(args.line || '').trim().slice(0, 200)] };
    if (!target.name || !target.lines[0] || !/^https:\/\/\S+$/.test(target.url)) throw new Error('name, https 주소, line이 모두 필요합니다.');
    writeJson(stateFile(), { ...state, custom: state.custom.concat(target) });
    return { added: target };
  }
  if (name === 'secom_promo_draft') {
    const { state: next, added } = promo.addDaily(state, today(), { force: Boolean(args.more || args.targetId), targetId: args.targetId });
    writeJson(stateFile(), next);
    return { added, waiting: next.items.filter((i) => i.state === '대기') };
  }
  if (name === 'secom_promo_send_to_app') {
    const ids = Array.isArray(args.ids) ? args.ids : [];
    const chosen = state.items.filter((i) => ids.includes(i.id));
    if (!ids.length || chosen.length !== ids.length) throw new Error('없는 초안 id가 있습니다.');
    if (!CHANNELS.includes(args.channel)) throw new Error(`channel은 ${CHANNELS.join(', ')} 중 하나입니다.`);
    const inbox = readJson(inboxFile(), { items: [] });
    if (!Array.isArray(inbox.items)) throw new Error('work_inbox.json 형식이 달라 쓰지 않았습니다.');
    const rows = chosen.map((i) => ({ id: `secom-promo:${i.id}:${args.channel}`, kind: 'post', app: i.name, channel: args.channel, text: i.text, checked: '' }));
    writeJson(inboxFile(), { ...inbox, items: inbox.items.filter((old) => !rows.some((r) => r.id === old.id)).concat(rows) });
    writeJson(stateFile(), { ...state, items: state.items.map((i) => (ids.includes(i.id) ? { ...i, state: '세콤 대기', channel: args.channel } : i)) });
    return { queuedInSecom: rows.length, posted: false, note: '세콤의 홍보 대기 목록에서 한 번에 승인한 뒤 직접 올리세요.' };
  }
  if (name === 'secom_promo_status') {
    const file = appQueueFile();
    const queue = file ? readJson(file, { items: [] }).items : [];
    return { drafts: state.items, secomQueue: queue.filter((i) => String(i.id).startsWith('secom-promo:')).map(({ id, state: s, at, url, reason }) => ({ id, state: s, at, url, reason })) };
  }
  throw new Error(`Unknown tool: ${name}`);
}

async function devlog() {
  const response = await fetch(promo.commitsUrl('delight0517/secom-career-desk'), { headers: { 'user-agent': 'secom-promo', accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`GitHub 응답 오류 (${response.status})`);
  const commits = await response.json();
  const { state, added } = promo.addDevlog(load(), today(), commits.map((c) => c.commit.message));
  writeJson(stateFile(), state);
  return { added };
}

async function handle(message) {
  const { id, method, params = {} } = message;
  if (id === undefined) return null;
  const ok = (result) => ({ jsonrpc: '2.0', id, result });
  if (method === 'initialize') return ok({ protocolVersion: params.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'secom-promo', version: '0.2.0' } });
  if (method === 'ping') return ok({});
  if (method === 'tools/list') return ok({ tools: TOOLS });
  if (method === 'tools/call') {
    try {
      const value = params.name === 'secom_promo_devlog' ? await devlog() : call(params.name, params.arguments);
      return ok({ content: [{ type: 'text', text: JSON.stringify(value, null, 2) }] });
    }
    catch (error) { return ok({ content: [{ type: 'text', text: error.message }], isError: true }); }
  }
  return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } };
}

readline.createInterface({ input: process.stdin, crlfDelay: Infinity }).on('line', async (line) => {
  if (!line.trim()) return;
  let reply;
  try { reply = await handle(JSON.parse(line)); } catch { reply = { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }; }
  if (reply) process.stdout.write(`${JSON.stringify(reply)}\n`);
});

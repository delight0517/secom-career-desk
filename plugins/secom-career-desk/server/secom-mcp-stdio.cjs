#!/usr/bin/env node
'use strict';
// Secom MCP stdio launcher for Claude Code, Claude Desktop and other MCP clients.
// It answers initialize/tools/list itself (so it connects even before Secom is
// open) and forwards each tool call to the running Secom app over its
// loopback endpoint, using the token Secom keeps in secom-mcp.json.
// Needs only Node.js 18+; no npm install.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const readline = require('node:readline');
// Works both from a standalone folder (core copied beside it) and from the
// app source tree (source/mcp/ next to source/secom-mcp-core.cjs).
const corePath = [path.join(__dirname, 'secom-mcp-core.cjs'), path.join(__dirname, '..', 'secom-mcp-core.cjs')].find(p => fs.existsSync(p));
if (!corePath) { process.stderr.write('secom-mcp-core.cjs not found next to the launcher\n'); process.exit(1); }
const { createMcpDispatcher } = require(corePath);

function defaultConfigFile() {
  if (process.env.SECOM_MCP_CONFIG) return process.env.SECOM_MCP_CONFIG;
  const home = os.homedir();
  const base = process.platform === 'win32' ? (process.env.APPDATA || path.join(home, 'AppData', 'Roaming'))
    : process.platform === 'darwin' ? path.join(home, 'Library', 'Application Support')
      : (process.env.XDG_CONFIG_HOME || path.join(home, '.config'));
  // 개발 실행(npm start)은 'secom-career-desk', 설치판은 productName 'Secom Career Desk' 폴더를 씁니다.
  // 둘 다 있으면 세콤이 가장 최근에 켜지며 쓴 쪽을 고릅니다.
  const candidates = ['Secom Career Desk', 'secom-career-desk'].map((name) => path.join(base, name, 'secom-mcp.json'));
  const found = candidates.filter((file) => fs.existsSync(file))
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  return found[0] || candidates[1];
}

function readConfig() {
  const file = defaultConfigFile();
  let config;
  try { config = JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch { throw new Error(`세콤 MCP 설정 파일이 없습니다(${file}). MCP가 들어간 세콤을 한 번 실행해 주세요.`); }
  if (config.enabled === false) throw new Error('세콤 MCP가 꺼져 있습니다. secom-mcp.json의 enabled를 true로 바꾸고 세콤을 다시 실행하세요.');
  const port = config.activePort || config.port;
  if (!config.token || !port) throw new Error('세콤 MCP 설정 파일이 올바르지 않습니다. 세콤을 다시 실행하세요.');
  return { url: `http://127.0.0.1:${port}/mcp`, token: config.token };
}

let nextId = 1;
const backend = {
  async callTool(name, args) {
    const { url, token } = readConfig();
    const body = { jsonrpc: '2.0', id: `stdio-${nextId++}`, method: 'tools/call', params: { name, arguments: args } };
    let response;
    try {
      response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) });
    } catch {
      throw new Error('세콤 앱에 연결하지 못했습니다. 세콤이 켜져 있는지 확인해 주세요.');
    }
    if (response.status === 401) throw new Error('세콤 MCP 토큰이 맞지 않습니다. 세콤을 다시 실행한 뒤 시도하세요.');
    if (!response.ok) throw new Error(`세콤 MCP 응답 오류 (${response.status})`);
    const reply = await response.json();
    if (reply.error) throw new Error(reply.error.message || '세콤 MCP 오류');
    const result = reply.result || {};
    if (result.isError) throw new Error((result.content && result.content[0] && result.content[0].text) || '세콤에서 처리하지 못했습니다.');
    if (result.structuredContent) return result.structuredContent;
    try { return JSON.parse(result.content[0].text); } catch { return { result: result.content && result.content[0] && result.content[0].text }; }
  },
};

const dispatcher = createMcpDispatcher(backend);
const write = (message) => { if (message) process.stdout.write(`${JSON.stringify(message)}\n`); };
const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
let pending = 0, closing = false;
rl.on('line', async (line) => {
  if (!line.trim()) return;
  let message;
  try { message = JSON.parse(line); }
  catch { write({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); return; }
  pending++;
  try { write(await dispatcher.handle(message)); }
  finally { pending--; if (closing && !pending) process.exit(0); }
});
rl.on('close', () => { closing = true; if (!pending) process.exit(0); });

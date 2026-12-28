'use strict';
// Loopback-only MCP endpoint for Secom (Streamable HTTP, JSON responses).
// Only this Windows/Mac user's own programs can reach it: it listens on
// 127.0.0.1, needs the bearer token kept in the app's user-data folder, and
// refuses any request that carries a browser Origin or a foreign Host header.

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { createMcpDispatcher } = require('./secom-mcp-core.cjs');

const CONFIG_NAME = 'secom-mcp.json';
const DEFAULT_PORT = 47335;
const MAX_BODY = 1024 * 1024;

function configPath(userData) { return path.join(userData, CONFIG_NAME); }

function readOrCreateConfig(userData) {
  fs.mkdirSync(userData, { recursive: true });
  const file = configPath(userData);
  let config = {};
  try { config = JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch { config = {}; }
  let changed = false;
  if (typeof config.token !== 'string' || config.token.length < 32) { config.token = crypto.randomBytes(32).toString('base64url'); changed = true; }
  if (!Number.isInteger(config.port) || config.port < 1024 || config.port > 65535) { config.port = DEFAULT_PORT; changed = true; }
  if (typeof config.enabled !== 'boolean') { config.enabled = true; changed = true; }
  if (config.version !== 1) { config.version = 1; changed = true; }
  if (changed) writeConfig(userData, config);
  return config;
}

function writeConfig(userData, config) {
  const file = configPath(userData);
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(config, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(temp, file);
}

function send(response, status, body, headers = {}) {
  const data = body === undefined ? Buffer.alloc(0) : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': data.length, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers });
  response.end(data);
}

function startSecomMcpServer({ userData, backend, host = '127.0.0.1', log = () => {} }) {
  const config = readOrCreateConfig(userData);
  if (!config.enabled || process.env.SECOM_MCP_DISABLE === '1') return Promise.resolve(null);
  const dispatcher = createMcpDispatcher(backend);
  const expected = Buffer.from(config.token);
  const authorized = (request) => {
    const supplied = Buffer.from(String(request.headers.authorization || '').replace(/^Bearer\s+/i, ''));
    return supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected);
  };
  let boundPort = 0;
  const server = http.createServer(async (request, response) => {
    const remote = request.socket.remoteAddress;
    if (remote !== '127.0.0.1' && remote !== '::ffff:127.0.0.1' && remote !== '::1') return send(response, 403, { error: 'Loopback access only.' });
    if (request.headers.origin) return send(response, 403, { error: 'Browser-origin requests are not accepted.' });
    const hostHeader = String(request.headers.host || '').toLowerCase();
    if (![`127.0.0.1:${boundPort}`, `localhost:${boundPort}`].includes(hostHeader)) return send(response, 403, { error: 'Unexpected Host header.' });
    const url = String(request.url || '').split('?')[0];
    if (url !== '/mcp') return send(response, 404, { error: 'Unknown endpoint. Use /mcp.' });
    if (!authorized(request)) return send(response, 401, { error: 'Bearer token required.' }, { 'www-authenticate': 'Bearer realm="secom"' });
    if (request.method !== 'POST') return send(response, 405, { error: 'Use POST.' }, { allow: 'POST' });
    let size = 0; const chunks = [];
    try {
      for await (const chunk of request) {
        size += chunk.length;
        if (size > MAX_BODY) return send(response, 413, { error: 'Request too large.' });
        chunks.push(chunk);
      }
    } catch { return; }
    let payload;
    try { payload = JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null'); }
    catch { return send(response, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
    try {
      const reply = await dispatcher.handle(payload);
      if (!reply) return send(response, 202);
      return send(response, 200, reply);
    } catch (error) {
      log('secom mcp request failed', error);
      return send(response, 500, { jsonrpc: '2.0', id: null, error: { code: -32603, message: 'Internal error' } });
    }
  });
  const listen = (port) => new Promise((resolve, reject) => {
    const onError = (error) => { server.removeListener('listening', onListening); reject(error); };
    const onListening = () => { server.removeListener('error', onError); resolve(); };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, host);
  });
  return listen(config.port)
    .catch(async (error) => {
      if (error && error.code === 'EADDRINUSE') { log(`secom mcp port ${config.port} busy; using a free port`); await listen(0); return; }
      throw error;
    })
    .then(() => {
      boundPort = server.address().port;
      writeConfig(userData, { ...config, activePort: boundPort, pid: process.pid, url: `http://127.0.0.1:${boundPort}/mcp`, startedAt: new Date().toISOString() });
      return { server, port: boundPort, url: `http://127.0.0.1:${boundPort}/mcp`, configFile: configPath(userData), close: () => new Promise(resolve => server.close(() => resolve())) };
    });
}

module.exports = { CONFIG_NAME, DEFAULT_PORT, configPath, readOrCreateConfig, writeConfig, startSecomMcpServer };

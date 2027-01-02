#!/usr/bin/env node
'use strict';
// 세콤 장소 후기 MCP (stdio). 세콤 앱이 꺼져 있어도 됩니다.
const readline = require('node:readline');
const { PLACE_TOOLS, createPlaceHandlers } = require('./places.cjs');
const { checkArgs } = require('./secom-mcp-core.cjs');
const handlers = createPlaceHandlers();

async function handle({ id, method, params = {} }) {
  if (id === undefined) return null;
  const ok = (result) => ({ jsonrpc: '2.0', id, result });
  if (method === 'initialize') return ok({ protocolVersion: params.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'secom-places', version: '0.1.0' } });
  if (method === 'ping') return ok({});
  if (method === 'tools/list') return ok({ tools: PLACE_TOOLS });
  if (method === 'tools/call') {
    const tool = PLACE_TOOLS.find((t) => t.name === params.name);
    if (!tool) return { jsonrpc: '2.0', id, error: { code: -32602, message: `Unknown tool: ${params.name}` } };
    try {
      const value = await handlers[tool.name](checkArgs(tool, params.arguments));
      return ok({ content: [{ type: 'text', text: JSON.stringify(value, null, 2) }], structuredContent: value });
    } catch (error) { return ok({ content: [{ type: 'text', text: error.message }], isError: true }); }
  }
  return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } };
}

readline.createInterface({ input: process.stdin, crlfDelay: Infinity }).on('line', async (line) => {
  if (!line.trim()) return;
  let reply;
  try { reply = await handle(JSON.parse(line)); } catch { reply = { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }; }
  if (reply) process.stdout.write(`${JSON.stringify(reply)}\n`);
});

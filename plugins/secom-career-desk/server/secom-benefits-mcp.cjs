#!/usr/bin/env node
'use strict';
// 세콤 지원·혜택 MCP (stdio). 계정, 열쇠, 세콤 앱이 없어도 됩니다.
const readline = require('node:readline');
const { createBenefitRpc } = require('./benefits.cjs');
const rpc = createBenefitRpc();

readline.createInterface({ input: process.stdin, crlfDelay: Infinity }).on('line', async (line) => {
  if (!line.trim()) return;
  let reply;
  try { reply = await rpc(JSON.parse(line)); } catch { reply = { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }; }
  if (reply) process.stdout.write(`${JSON.stringify(reply)}\n`);
});

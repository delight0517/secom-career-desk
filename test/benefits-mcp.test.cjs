const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createBenefitRpc, createBenefitHandlers } = require('../cloud/src/benefits.cjs');
const data = require('../web/benefits-data.json');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

test('shipped copies are the same as the sources', () => {
  assert.equal(read('cloud/src/benefits-core.js'), read('web/benefits-core.js'));
  for (const f of ['benefits.cjs', 'benefits-core.js']) assert.equal(read(`plugins/secom-career-desk/server/${f}`), read(`cloud/src/${f}`), f);
});

test('the open rpc offers only the benefit tool and leaves out what does not fit', async () => {
  const handlers = createBenefitHandlers({ fetchImpl: async () => ({ ok: true, json: async () => data }), now: () => new Date('2027-01-02T00:00:00Z') });
  const rpc = createBenefitRpc(handlers);
  const call = (method, params) => rpc({ jsonrpc: '2.0', id: 1, method, params });
  assert.deepStrictEqual((await call('tools/list')).result.tools.map((t) => t.name), ['find_benefits']);
  assert.ok((await call('tools/call', { name: 'list_applications', arguments: {} })).error);
  const out = (await call('tools/call', { name: 'find_benefits', arguments: { birthYear: 1970 } })).result.structuredContent;
  assert.equal(out.benefits[0].daysLeft, 5);
  assert.ok(!out.benefits.some((b) => b.name === '청년문화패스'));
});

test('plugin server starts without an account', () => {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'plugins/secom-career-desk/server/secom-benefits-mcp.cjs')], { input: '{"jsonrpc":"2.0","id":1,"method":"tools/list"}\n', encoding: 'utf8' });
  assert.match(r.stdout, /find_benefits/);
});

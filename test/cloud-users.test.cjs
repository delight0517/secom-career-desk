'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { register } = require('node:module');
const { pathToFileURL } = require('node:url');
const { findBenefits } = require('../cloud/src/benefits.cjs');

test('benefits: stored nowhere, filtered by what the user says', () => {
  const r = findBenefits({ age: 25, region: '세종', student: true }, new Date('2027-01-02T00:00:00+09:00'));
  assert.ok(r.items.length && r.items.every((x) => x.match !== 'no'));
  assert.equal(r.items[0].daysLeft, 5);
});

test('another person signs up with the invite code and gets their own storage', async () => {
  register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, next) { return s === 'cloudflare:workers' ? { url: 'data:text/javascript,export class DurableObject {}', shortCircuit: true } : next(s, c); }`));
  const worker = (await import(pathToFileURL(path.join(__dirname, '..', 'cloud', 'src', 'worker.mjs')).href)).default;
  const seen = []; const wiped = new Set();
  const env = { SECOM_KEY: 'k'.repeat(40), SECOM_USER_SECRET: 's'.repeat(40), SECOM_SIGNUP: 'invite-code-1234', SECOM_DATA: {
    idFromName: (n) => n,
    get: (name) => ({ mcp: async (p) => { seen.push(name); return wiped.has(name) ? { deleted: true } : { jsonrpc: '2.0', id: p.id, result: {} }; }, wipe: async () => { wiped.add(name); }, useOnce: async () => true }),
  } };
  const call = (p, init) => worker.fetch(new Request(`https://x.example${p}`, init), env);
  const form = (p, o) => call(p, { method: 'POST', body: new URLSearchParams(o).toString() });
  const ping = (key) => call('/mcp', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` }, body: '{"jsonrpc":"2.0","id":1,"method":"ping"}' });
  const signup = async () => (await (await form('/signup', { invite: env.SECOM_SIGNUP })).text()).match(/secom_[0-9a-f]{32}_[0-9a-f]{64}/)[0];

  assert.equal((await form('/signup', { invite: 'wrong' })).status, 401);
  const a = await signup(); const b = await signup();
  assert.equal((await ping(a)).status, 200);
  assert.equal((await ping(b)).status, 200);
  assert.equal((await ping(env.SECOM_KEY)).status, 200);
  assert.equal(new Set(seen).size, 3, 'three separate storages');
  assert.equal(seen[2], 'owner');
  assert.equal((await ping(a.slice(0, -1) + (a.endsWith('0') ? '1' : '0'))).status, 401);
  assert.equal((await form('/account/delete', { secom_key: env.SECOM_KEY })).status, 401);
  assert.equal((await form('/account/delete', { secom_key: a })).status, 200);
  assert.equal((await ping(a)).status, 401);
  assert.equal((await ping(b)).status, 200);
  delete env.SECOM_SIGNUP;
  assert.equal((await form('/signup', {})).status, 403);
  delete env.SECOM_USER_SECRET;
  assert.equal((await ping(b)).status, 401, 'owner-only server accepts no user keys');
});

import test from 'node:test';
import assert from 'node:assert';
import worker from './worker.mjs';

const ran = [];
const env = { DB: { prepare: (sql) => { const s = { bind: (...a) => (s.args = a, s), run: async () => ran.push([sql, s.args]) }; return s; } } };
const post = (o) => worker.fetch(new Request('https://x/', { method: 'POST', body: new URLSearchParams(o) }), env);
const ok = { name: '가게', category: 'gallery', contact: 'a@b.kr', agree: 'yes' };

test('stores only a complete, consented application', async () => {
  assert.equal((await post(ok)).status, 200);
  assert.equal(ran.filter(([s]) => s.startsWith('INSERT')).length, 1);
  for (const bad of [{ ...ok, agree: '' }, { ...ok, contact: 'x' }, { ...ok, website: 'spam' }, { ...ok, category: 'toString' }, { ...ok, official_url: 'javascript:1' }])
    assert.equal((await post(bad)).status, 400);
  assert.equal(ran.filter(([s]) => s.startsWith('INSERT')).length, 1);
});

const test = require('node:test');
const assert = require('node:assert');
const { match, daysLeft, rank } = require('../web/benefits-core.js');
const data = require('../web/benefits-data.json');

test('matches by filled conditions and says unknown when missing', () => {
  const p = { need: { ageMin: 19, ageMax: 34, housing: ['월세'], apart: true } };
  assert.strictEqual(match(p, { age: 22, housing: '월세', apart: true }), 'yes');
  assert.strictEqual(match(p, { age: 22, housing: '월세' }), 'unknown');
  assert.strictEqual(match(p, { age: 40 }), 'no');
  assert.strictEqual(match(p, { housing: '전세' }), 'no');
});

test('birth year checks both possible ages', () => {
  const now = new Date('2027-01-02T00:00:00Z');
  const p = { need: { ageMin: 19, ageMax: 26 } };
  assert.strictEqual(match(p, { birthYear: 2002 }, now), 'yes');
  assert.strictEqual(match(p, { birthYear: 2000 }, now), 'unknown');
  assert.strictEqual(match(p, { birthYear: 1990 }, now), 'no');
});

test('counts days in Korea time and closes after the deadline', () => {
  const p = { until: '2027-01-07T18:00:00+09:00' };
  assert.strictEqual(daysLeft(p, new Date('2027-01-02T19:00:00+09:00')), 5);
  assert.strictEqual(daysLeft(p, new Date('2027-01-07T09:00:00+09:00')), 0);
  assert.strictEqual(daysLeft(p, new Date('2027-01-07T18:01:00+09:00')), -1);
  assert.strictEqual(daysLeft({}, new Date()), null);
});

test('puts the closest deadline first and closed items last', () => {
  const list = [{ id: 'none', need: {} }, { id: 'soon', need: {}, until: '2027-01-07T18:00:00+09:00' }, { id: 'old', need: {}, until: '2026-12-01T00:00:00+09:00' }];
  assert.deepStrictEqual(rank(list, {}, new Date('2027-01-02T00:00:00Z')).map(r => r.program.id), ['soon', 'none', 'old']);
});

test('every listed program has an official link and a checked date', () => {
  for (const p of data.programs) {
    assert.match(p.source, /^https?:\/\/[^/]*\.(kr)\//, p.id);
    assert.match(p.checked, /^\d{4}-\d{2}-\d{2}$/, p.id);
    assert.ok(p.name && p.gives && p.when, p.id);
  }
});

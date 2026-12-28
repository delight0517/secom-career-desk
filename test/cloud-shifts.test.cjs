'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { openStore } = require('../cloud/src/store.cjs');
const { createCloudBackend } = require('../cloud/src/tools.cjs');

test('shifts: record, this week, expected pay, available hours', async () => {
  const store = openStore(':memory:');
  const user = store.createUser('a@example.com');
  const api = createCloudBackend(store, user.id);
  const call = (n, a) => api.callTool(n, a);

  const a = await call('add_shift', { date: '2026-03-02', start: '18:00', end: '22:00', company: '카페', hourlyWage: 11000 });
  assert.equal(a.shift.state, '근무함');
  assert.equal(a.shift.day, '월');
  const b = await call('add_shift', { date: '2026-03-07', start: '22:00', end: '06:00', company: '카페', breakMinutes: 60 });
  assert.equal(b.shift.hourlyWage, 11000);
  assert.equal(b.shift.hours, 7);
  assert.equal((await call('add_shift', { date: '2026-03-02', start: '18:00', end: '22:00', company: '카페' })).duplicate, true);
  await call('add_shift', { date: '2026-03-03', start: '10:00', end: '15:00', company: '편의점' });

  const week = await call('list_shifts', { from: '2026-03-02' });
  assert.equal(week.to, '2026-03-08');
  assert.equal(week.totalHours, 16);
  const pay = await call('estimate_pay', { month: '2026-03' });
  assert.equal(pay.total, 121000);
  assert.equal(pay.missingWage.length, 1);
  assert.deepEqual(pay.weeksOver15h, ['2026-03-02']);

  await call('add_shift', { id: b.shift.id, state: '취소' });
  assert.equal((await call('estimate_pay', { month: '2026-03' })).total, 44000);
  await assert.rejects(async () => call('add_shift', { date: '2026-02-30', start: '10:00', end: '11:00' }));

  const h = await call('set_available_hours', { text: '월수 18:00~22:00, 주말 10:00~18:00' });
  assert.equal(h.slots.length, 2);
  assert.equal((await call('get_available_hours')).text, h.text);
});

'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { nextClass } = require('../renderer/next-class-core.js');
test('chooses the nearest future class, ignores invalid and past entries without mutating the list', () => {
  const list = [{ startAt: 'bad' }, { startAt: '2027-01-02T04:00:00Z', title: 'later' }, { startAt: '2027-01-02T02:00:00Z', title: 'past' }, { startAt: '2027-01-02T03:30:00Z', title: 'next' }];
  const before = JSON.stringify(list);
  assert.equal(nextClass(list, new Date('2027-01-02T03:00:00Z')).title, 'next');
  assert.equal(JSON.stringify(list), before);
  assert.equal(nextClass(list, new Date('2027-01-03T00:00:00Z')), null);
  assert.equal(nextClass(null, new Date()), null);
});

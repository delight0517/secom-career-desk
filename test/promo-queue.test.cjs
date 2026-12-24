const test = require('node:test');
const assert = require('node:assert/strict');
const q = require('../promo-queue-core.cjs');

const drafts = [{ app: 'A', channel: 'threads', text: 'one' }, { app: 'A', channel: 'daangn', text: 'two' }, { app: 'A', channel: 'friend', text: 'x' }];
const at = '2026-12-25T00:00:00Z';

test('only approved, unchanged text comes due, one at a time', () => {
  let items = q.sync([], drafts);
  assert.equal(items.length, 2);
  assert.equal(q.takeDue(items, Date.parse(at)).due, null);
  items = q.approve(items, ['A:threads', 'A:daangn'], at, 60);
  let taken = q.takeDue(items, Date.parse(at) + 2 * 3600000);
  assert.equal(taken.due.id, 'A:threads');
  assert.equal(q.takeDue(taken.items, Date.parse(at) + 2 * 3600000).due, null);
  items = q.report(taken.items, 'A:threads', { reason: 'CAPTCHA' });
  assert.equal(items[0].state, '막힘');
  assert.equal(q.takeDue(items, Date.parse(at) + 2 * 3600000).due.id, 'A:daangn');
});

test('changed text needs a new approval and posted rows stay', () => {
  let items = q.approve(q.sync([], drafts), ['A:threads', 'A:daangn'], at, 0);
  items = q.report(q.takeDue(items, Date.parse(at)).items, 'A:threads', { url: 'https://example.com/p' });
  items = q.report(items, 'A:threads', { reaction: '댓글 1' });
  items = q.sync(items, [{ app: 'A', channel: 'threads', text: 'one' }, { app: 'A', channel: 'daangn', text: 'two v2' }]);
  assert.equal(items.length, 2);
  assert.equal(items[0].state, '올림');
  assert.equal(items[0].reaction, '댓글 1');
  assert.equal(items[1].state, '승인 대기');
});

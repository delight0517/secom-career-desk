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

test('mail, reply and site work use the same queue; a new recipient needs approval again', () => {
  const inbox = [
    { id: 'm1', kind: 'mail', app: 'A', target: 'a@example.com', subject: 's', text: 't' },
    { id: 'bad', kind: 'mail', app: 'A', target: 'a@example.com&bcc=x@example.com', text: 't' },
    { id: 'r1', kind: 'reply', app: 'A', target: 'javascript:alert(1)', text: 't' },
    { id: 'u1', kind: 'unknown', app: 'A', target: 'https://example.com/', text: 't' },
  ];
  let items = q.sync([], inbox);
  assert.deepEqual(items.map((item) => item.id), ['m1']);
  items = q.approve(items, ['m1'], at, 0);
  assert.match(q.takeDue(items, Date.parse(at)).due.url, /^https:\/\/mail\.google\.com\/.*to=a%40example\.com/);
  items = q.sync(items, [{ ...inbox[0], target: 'b@example.com' }]);
  assert.equal(items[0].state, '승인 대기');
});

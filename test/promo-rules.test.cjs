const test = require('node:test');
const assert = require('node:assert/strict');
const q = require('../promo-queue-core.cjs');
const { check } = require('../promo-rules-core.cjs');

const catalog = [
  { name: 'Alpha App', visibility: 'public', repos: ['me/alpha'] },
  { name: 'Beta App', visibility: 'public', repos: [] },
  { name: 'Secret Tool', visibility: 'private', repos: ['me/secret'] },
  { name: 'Ghost Game', visibility: 'hidden', repos: [] },
];
const reasons = (text, extra = {}) => check({ app: 'Alpha App', text, ...extra }, catalog).map((r) => r.reason);

test('plain honest text passes', () => {
  assert.deepEqual(reasons('Alpha App 만들고 있어요. 무료예요.\nhttps://github.com/me/alpha'), []);
  assert.deepEqual(reasons('배포했어요. 2배송 안내, me/secret-public 참고'), []);
});

test('rule breaks are rejected with a reason', () => {
  assert.match(reasons('300배 성공').join(), /배수/);
  assert.match(reasons('무조건 합격 보장').join(), /과장/);
  assert.match(reasons('안 쓰면 손해').join(), /압박/);
  assert.match(reasons('링크: {url}').join(), /작성 중/);
  assert.match(reasons('https://github.com/me/secret').join(), /비공개/);
  assert.match(reasons('Ghost Game 도 있어요').join(), /숨김/);
  assert.match(reasons('Beta App 처럼').join(), /다른 앱/);
});

test('blocked drafts cannot be approved; a hold clears only for the confirmed text', () => {
  const drafts = [{ app: 'Alpha App', channel: 'threads', text: '100% 합격' }, { app: 'Alpha App', channel: 'daangn', text: 'ok', checked: '저장소 설명 기준, 열어 보지 않음' }];
  const ids = ['Alpha App:threads', 'Alpha App:daangn'];
  let items = q.approve(q.sync([], drafts), ids, undefined, 0, catalog);
  assert.deepEqual(items.map((i) => i.state), ['승인 대기', '승인 대기']);
  items = q.approve(q.confirm(q.confirm(items, ids[0]), ids[1]), ids, undefined, 0, catalog);
  assert.deepEqual(items.map((i) => i.state), ['승인 대기', '예약']);
  items = q.sync(items, [drafts[0], { ...drafts[1], text: 'ok v2' }]);
  assert.equal(q.annotate(items, catalog)[1].issues[0].level, 'hold');
});

const test = require('node:test');
const assert = require('node:assert');
const story = require('../story-core.cjs');
const queue = require('../promo-queue-core.cjs');

const answers = { title: '예시 제목', what: '예시 앱', why: '예시 계기입니다.', result: '혼자 쓰는 중', link: 'https://example.com/app' };
const make = (extra = {}) => story.answer([], { name: '예시', answers: { ...answers, ...extra } });

test('no drafts until the person agrees to the current answers', () => {
  let people = make();
  const id = people[0].id;
  assert.deepStrictEqual(story.drafts(people), []);
  assert.throws(() => story.diaryEntry(people[0]));
  people = story.agree(people, id, '본인 입력');
  assert.strictEqual(story.drafts(people).length, 4);
  people = story.answer(people, { id, name: '예시', answers: { ...answers, why: '바뀐 답' } });
  assert.deepStrictEqual(story.drafts(people), []);
});

test('drafts use only the answers and fit the channel limit', () => {
  const people = make({ why: '가'.repeat(800), who: '학생' });
  assert.ok(story.promoText(people[0], 'threads').length <= 500);
  const short = make();
  assert.ok(story.promoText(short[0], 'threads').includes('"예시 계기입니다."'));
  assert.ok(!story.promoText(short[0], 'threads').includes('이런 분께'));
});

test('a withdrawn or changed story leaves the approval queue', () => {
  let people = make();
  people = story.agree(people, people[0].id, '본인 입력');
  let items = queue.sync([], story.drafts(people));
  items = queue.approve(items, items.map((i) => i.id), new Date().toISOString());
  assert.ok(items.every((i) => i.state === '예약'));
  assert.deepStrictEqual(story.prune(items, []), []);
  assert.strictEqual(story.prune(items, story.drafts(people)).length, 4);
});

test('diary entry matches the dev diary log shape', () => {
  let people = make();
  people = story.agree(people, people[0].id, '본인 입력');
  const entry = story.diaryEntry(people[0], '2026-12-27');
  assert.deepStrictEqual(Object.keys(entry), ['date', 'app', 'anchor', 'title', 'blocks', 'source']);
  assert.deepStrictEqual(entry.blocks.map((b) => b.label), ['계기', '결과']);
});

test('bad links and missing answers are refused', () => {
  assert.throws(() => make({ link: 'javascript:alert(1)' }));
  const people = make({ why: '' });
  assert.throws(() => story.agree(people, people[0].id, 'x'), /계기/);
});

test('outbox holds agreed stories only and inbox never brings consent', () => {
  let people = make();
  assert.deepStrictEqual(story.outbox(people).items, []);
  people = story.agree(people, people[0].id, '본인 입력');
  assert.strictEqual(story.outbox(people).items[0].diary.title, '예시 제목');
  const fs = require('node:fs');
  const file = require('node:path').join(require('node:os').tmpdir(), `story-inbox-${process.pid}.json`);
  fs.writeFileSync(file, JSON.stringify({ items: [{ sourceId: 's1', name: '예시', answers, consent: { hash: 'x' } }, { sourceId: 's2', name: '' }] }));
  const once = story.importInbox([], file);
  assert.strictEqual(once.length, 1);
  assert.strictEqual(once[0].consent, undefined);
  assert.strictEqual(story.importInbox(once, file).length, 1);
  fs.unlinkSync(file);
});

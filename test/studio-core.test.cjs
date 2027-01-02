const test = require('node:test');
const assert = require('node:assert');
const S = require('../web/studio-core.js');

test('merges the same place and keeps its stage', () => {
  const first = S.merge([], [{ name: '가 서점', email: 'a@x.test', stage: '답장' }]).list;
  const r = S.merge(first, [{ name: '가서점', region: '조치원' }, { name: '다른 이름', email: 'A@x.test' }, { name: '' }]);
  assert.strictEqual(r.added, 0);
  assert.strictEqual(r.list.length, 1);
  assert.strictEqual(r.list[0].stage, '답장');
  assert.strictEqual(r.list[0].region, '조치원');
});

test('counts only published places toward the goal and one team per stage', () => {
  const s = S.summary([{ stage: '후보' }, { stage: '게시' }, { stage: '본인 수정' }, { stage: '거절' }]);
  assert.strictEqual(s.published, 2);
  assert.strictEqual(s.left, S.GOAL - 2);
  assert.strictEqual(s.byTeam['찾기'], 1);
  for (const stage of S.STAGES) assert.ok(S.teamOf(stage), stage);
  assert.strictEqual(S.place({ name: 'x', url: 'javascript:alert(1)', stage: '??' }).url, '');
  assert.strictEqual(S.place({ name: 'x', stage: '??' }).stage, '후보');
});

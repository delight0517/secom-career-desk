const test = require('node:test');
const assert = require('node:assert');
const { words, match } = require('../web/match-core.js');

test('splits keywords and drops duplicates', () => {
  assert.deepStrictEqual(words('촬영, 편집,,촬영\nFD'), ['촬영', '편집', 'FD']);
});

test('matches posting text, short English words only as whole words', () => {
  const item = { company: '가게', role: '촬영보조', memo: 'FD 모집. detail은 https://x.example/ad' };
  assert.deepStrictEqual(match(item, '촬영, fd, ad, AI'), ['촬영', 'fd']);
  assert.deepStrictEqual(match({}, '촬영'), []);
});

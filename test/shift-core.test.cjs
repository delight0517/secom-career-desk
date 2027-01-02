const test = require('node:test');
const assert = require('node:assert');
const { overlap, parse } = require('../web/shift-core.js');

test('parses days, hours and pay from posting text', () => {
  assert.deepStrictEqual(parse('카페 주말 13:00~18:00 시급 11,000원'), { days: [5, 6], start: '13:00', end: '18:00', pay: '11000' });
  assert.deepStrictEqual(parse('월~금 9시-13시').days, [0, 1, 2, 3, 4]);
  assert.deepStrictEqual(parse('화, 목 18:00-22:00').days, [1, 3]);
  assert.deepStrictEqual(parse('금~월 근무').days, [0, 4, 5, 6]);
  assert.deepStrictEqual(parse('화요일 근무').days, [1]);
  assert.deepStrictEqual(parse('일급 지급, 수습 있음').days, []);
});

test('counts clashing days, including shifts past midnight', () => {
  assert.deepStrictEqual(overlap({ days: [1, 3], start: '18:00', end: '22:00' }, ['1-3']), { total: 2, clash: [1] });
  assert.deepStrictEqual(overlap({ days: [6], start: '22:00', end: '02:00' }, ['0-0']), { total: 1, clash: [6] });
  assert.deepStrictEqual(overlap({ days: [0], start: '12:00', end: '18:00' }, ['0-1', '0-3']), { total: 1, clash: [] });
  assert.strictEqual(overlap({ days: [], start: '12:00', end: '18:00' }, []), null);
});

test('turns timetable lines into busy slots', () => {
  const { busyFrom } = require('../web/shift-core.js');
  assert.deepStrictEqual(busyFrom('월,수 09:00~10:30 자료구조\n금 22:00~02:00\n메모'), { busy: ['0-1', '2-1', '4-3', '5-0'], read: 2, skipped: ['메모'] });
});

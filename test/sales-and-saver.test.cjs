const test = require('node:test');
const assert = require('node:assert/strict');
const sales = require('../sales-core.cjs');
const { triage, localAnswer } = require('../local-answer-core.cjs');
const { historyText, needsGoogle } = require('../renderer/token-saver.js');

const noon = Date.parse('2026-12-24T12:00:00+09:00');
const night = Date.parse('2026-12-24T22:00:00+09:00');
const base = () => sales.addLead(sales.setSender({ sender: {}, leads: [], blocked: [] }, { name: '홍길동', phone: '010-1111-2222' }),
  { name: '동네 카페', phone: '02-123-4567', source: '네이버 지도', app: '예시 앱', link: 'https://example.com/a' }, noon);

test('message needs recorded consent; calls are blocked at night', () => {
  let state = base();
  const id = state.leads[0].id;
  assert.throws(() => sales.contact(state, id, 'sms', noon), /동의/);
  assert.throws(() => sales.contact(state, id, 'call', night), /밤 9시/);
  assert.equal(sales.contact(state, id, 'call', noon).url, 'tel:021234567');
  assert.throws(() => sales.mark(state, id, { stage: '동의받음' }, noon), /어떻게/);
  state = sales.mark(state, id, { stage: '동의받음', consentHow: '통화 중 구두 동의' }, noon);
  const sms = sales.contact(state, id, 'sms', noon);
  assert.match(sms.text, /^\(광고\) 홍길동[\s\S]*수신거부/);
});

test('a refusal blocks the number for good', () => {
  const state = base();
  const refused = sales.mark(state, state.leads[0].id, { stage: '거절' }, noon);
  assert.throws(() => sales.contact(refused, state.leads[0].id, 'call', noon), /수신거부/);
  assert.throws(() => sales.addLead({ ...refused, leads: [] }, { name: 'x', phone: '+82 2 123 4567', source: 's', app: 'a' }), /수신거부/);
  assert.equal(sales.stats(refused).answered, 1);
});

test('local answers only for short exact asks; money questions go to a person', () => {
  const catalog = { apps: [{ name: '예시 앱' }], blocked: [] };
  assert.match(localAnswer('내 앱 목록 보여줘', { catalog }), /예시 앱/);
  assert.equal(localAnswer('내 앱 소개 글 써줘', { catalog }), null);
  assert.match(localAnswer('문의', { inquiries: { items: [{ from: '010-1234-5678', text: '설치 어떻게 해요' }], faqs: [{ keywords: ['설치'], answer: '링크에서 받아요' }] } }), /010-\*{4}-5678[\s\S]*링크에서 받아요/);
  assert.equal(triage('환불해 주세요', [{ keywords: ['환불'], answer: 'x' }]).handoff, true);
});

test('history is capped but the latest turns stay whole', () => {
  const turns = Array.from({ length: 12 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', text: '가'.repeat(2000) }));
  const text = historyText(turns);
  assert.ok(text.length < 6000);
  assert.ok(text.includes('가'.repeat(2000)));
  assert.equal(needsGoogle('오늘 뭐 해야 해', ''), false);
  assert.equal(needsGoogle('메일 초안 써줘', ''), true);
});

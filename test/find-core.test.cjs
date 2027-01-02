const test = require('node:test');
const assert = require('node:assert');
const F = require('../web/find-core.js');
const { overlap } = require('../web/shift-core.js');

test('search words follow area, job, condition and free time', () => {
  assert.strictEqual(F.query({ area: '조치원', job: '카페' }), '조치원 카페');
  assert.strictEqual(F.query({ area: '조치원', job: '카페', condition: '지침' }), '조치원 카페 단기');
  // 평일 낮·저녁이 모두 막혀 있고 주말만 비면 "주말"을 붙입니다.
  const weekdayBusy = [0, 1, 2, 3, 4].flatMap(d => [1, 2, 3].map(s => `${d}-${s}`));
  assert.strictEqual(F.query({ area: '조치원', busy: weekdayBusy }), '조치원 주말');
  assert.strictEqual(F.query({}), '');
});

test('every platform link is https and carries the query', () => {
  const ls = F.links('조치원 카페');
  assert.strictEqual(ls.length, F.PLATFORMS.length);
  for (const l of ls) { assert.ok(l.url.startsWith('https://'), l.name); assert.ok(l.url.includes(encodeURIComponent('조치원 카페')), l.name); }
});

test('ranking puts short, non-clashing postings first on a tired day', () => {
  const items = [
    { id: 'a', status: '관심', days: [0], start: '09:00', end: '21:00' },
    { id: 'b', status: '관심', days: [5], start: '13:00', end: '17:00' },
    { id: 'c', status: '합격', days: [5], start: '13:00', end: '16:00' },
  ];
  const r = F.rank(items, { busy: ['0-2'], condition: '지침', overlap });
  assert.deepStrictEqual(r.map(x => x.item.id), ['b', 'a']);
  assert.ok(r[0].why.includes('내 시간과 안 겹침'));
});

test('mail draft needs a real address and at least one https portfolio link', () => {
  assert.throws(() => F.mailDraft({ to: 'nope', links: [{ url: 'https://a.example' }] }), /받는 주소/);
  assert.throws(() => F.mailDraft({ to: 'jobs@example.com', links: [{ url: 'http://a.example' }] }), /포폴 링크/);
  const d = F.mailDraft({ to: 'jobs@example.com', company: '세콤카페', role: '주말 알바', intro: '주말에 일할 수 있어요.', links: [{ label: '포폴', url: 'https://a.example/p' }] });
  assert.ok(d.url.startsWith('mailto:jobs@example.com?subject='));
  assert.match(d.subject, /세콤카페 주말 알바/);
  assert.match(d.body, /포폴: https:\/\/a\.example\/p/);
});

test('approved packet opens as a mail draft and never without a link', () => {
  const packet = { method: 'email', to: 'jobs@example.com', company: '세콤카페', role: '알바', body: '지원합니다.', attachments: [{ id: 'l', name: '이력서.pdf' }] };
  assert.throws(() => F.packetMail(packet, []), /링크가 없어요/);
  const d = F.packetMail(packet, [{ label: '포폴', url: 'https://a.example/p' }]);
  assert.match(d.body, /포폴: https:\/\/a\.example\/p/);
  assert.match(d.body, /첨부할 파일: 이력서\.pdf/);
  assert.ok(d.url.startsWith('mailto:jobs@example.com?'));
  assert.doesNotMatch(F.packetMail({ ...packet, body: '작품: https://b.example' }, []).body, /포폴:/);
  assert.throws(() => F.packetMail({ method: 'site', url: 'https://x' }), /이메일 접수/);
});

const test = require('node:test');
const assert = require('node:assert/strict');
const { isAlba, stamp, summarize } = require('../renderer/alba-funnel-core.js');

const now = new Date(2026, 11, 24, 12, 0); // 목요일
const at = (d, h = 9) => new Date(2026, 11, d, h).toISOString();
const job = (id, extra) => ({ id, company: `가게${id}`, role: '홀 서빙', genre: '알바', status: '관심', ...extra });

test('알바가 아닌 지원은 세지 않는다', () => {
  assert.equal(isAlba({ genre: '게임 기획' }), false);
  assert.equal(isAlba({ genre: '기타', employment: '아르바이트' }), true);
  assert.equal(summarize([{ genre: '2D 아트', status: '면접' }], { now }).total, 0);
});

test('면접까지 갔던 기록은 불합격 뒤에도 남고, 되돌리면 지워진다', () => {
  const interviewed = stamp(job(1, { status: '면접', appliedAt: at(22) }), now);
  assert.ok(interviewed.interviewedAt);
  const failed = stamp({ ...interviewed, status: '불합격' }, now);
  assert.deepEqual(summarize([failed], { now }).funnel, { applied: 1, interview: 1, offer: 0, started: 0 });
  assert.equal(stamp({ ...interviewed, status: '지원 완료' }, now).interviewedAt, undefined);
});

test('단계별 수와 이번 주 목표', () => {
  const items = [
    stamp(job(1, { status: '지원 완료', appliedAt: at(22) }), now),
    stamp(job(2, { status: '합격', appliedAt: at(15), startedOn: '2026-12-23' }), now),
    job(3, { status: '지원 실패', appliedAt: at(22) }),
    job(4, { status: '관심', appliedAt: at(22) })
  ];
  const data = summarize(items, { now, goal: 3 });
  assert.deepEqual(data.funnel, { applied: 2, interview: 1, offer: 1, started: 1 });
  assert.equal(data.week, 1);
  assert.equal(data.remaining, 2);
});

test('오늘 할 일은 첫 출근, 면접, 결과 기록, 연락, 마감 순서', () => {
  const items = [
    job(5, { status: '검토 중', deadline: '2026-12-26' }),
    job(4, { status: '지원 완료', appliedAt: at(20) }),
    job(3, { status: '면접', appliedAt: at(20), interviewAt: '2026-12-23T10:00' }),
    job(2, { status: '면접', appliedAt: at(22), interviewAt: '2026-12-25T10:00' }),
    job(1, { status: '합격', appliedAt: at(20), startedOn: '2026-12-25' })
  ];
  const data = summarize(items, { now });
  assert.deepEqual(data.actions.map(a => a.id), [1, 2, 3, 4, 5]);
});

test('연락 확인일을 뒤로 잡았으면 그전에는 알리지 않는다', () => {
  const data = summarize([job(1, { status: '지원 완료', appliedAt: at(10), followup: '2026-12-30' })], { now });
  assert.equal(data.actions.length, 0);
});

test('가게 이름과 하는 일이 없어도 할 일 제목이 깨지지 않는다', () => {
  const data = summarize([{ id: 'x', genre: '알바', status: '합격' }], { now });
  assert.equal(data.actions[0].label, '가게 이름 없음');
});

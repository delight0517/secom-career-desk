'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createSharedScheduleServer } = require('../server.cjs');

function event(overrides = {}) {
  return {
    eventKey: '0123456789abcdef0123456789abcdef',
    schoolId: 'hongik',
    schoolName: '홍익대학교',
    campus: '세종',
    term: '2026-2',
    course: '화학과문명',
    courseCode: '002044',
    section: '1',
    title: '화학과문명 기말고사',
    date: '2026-12-12',
    startTime: '13:00',
    location: '세종 A101',
    instructor: '하윤경',
    source: {
      url: 'https://www.hongik.ac.kr/kr/newscenter/notice.do?articleNo=160467',
      title: '2026-2 시험 일정',
      hash: 'a'.repeat(64),
      fetchedAt: '2026-12-01T00:00:00.000Z',
      officialHost: 'www.hongik.ac.kr',
    },
    durationMinutes: 60,
    durationEstimated: true,
    locationKnown: true,
    requiresReview: false,
    ...overrides,
  };
}

async function start(server) {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return 'http://127.0.0.1:' + server.address().port;
}

async function stop(server) {
  if (server.listening) await new Promise((resolve) => server.close(resolve));
}

test('shared catalog stores only school-public schedule fields and marks fetched data unverified', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'secom-shared-catalog-'));
  const storageFile = path.join(root, 'catalog.json');
  const server = createSharedScheduleServer({ storageFile });
  try {
    const base = await start(server);
    const write = await fetch(base + '/v1/events', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ events: [event()] }),
    }).then((response) => response.json());
    assert.deepEqual({ inserted: write.inserted, updated: write.updated, verificationRequired: write.verificationRequired }, {
      inserted: 1, updated: 0, verificationRequired: true,
    });

    const read = await fetch(base + '/v1/events?schoolId=hongik&campus=%EC%84%B8%EC%A2%85&term=2026-2').then((response) => response.json());
    assert.equal(read.events.length, 1);
    assert.equal(read.events[0].course, '화학과문명');
    assert.equal(read.events[0].location, '세종 A101');
    assert.equal(read.events[0].verification, 'unverified-source');
    assert.equal('studentId' in read.events[0], false);
  } finally {
    await stop(server);
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('revisions replace one stable event and persist across server restart', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'secom-shared-revision-'));
  const storageFile = path.join(root, 'catalog.json');
  const first = createSharedScheduleServer({ storageFile });
  let base;
  try {
    base = await start(first);
    await fetch(base + '/v1/events', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ events: [event()] }),
    });
    const revision = event({
      date: '2026-12-13',
      location: '세종 A102',
      source: {
        url: 'https://www.hongik.ac.kr/kr/newscenter/notice.do?articleNo=160467',
        title: '수정 공지',
        hash: 'b'.repeat(64),
        fetchedAt: '2026-12-02T00:00:00.000Z',
        officialHost: 'www.hongik.ac.kr',
      },
    });
    const write = await fetch(base + '/v1/events', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ events: [revision] }),
    }).then((response) => response.json());
    assert.equal(write.inserted, 0);
    assert.equal(write.updated, 1);
  } finally {
    await stop(first);
  }

  const second = createSharedScheduleServer({ storageFile });
  try {
    base = await start(second);
    const read = await fetch(base + '/v1/events?schoolId=hongik&term=2026-2').then((response) => response.json());
    assert.equal(read.events.length, 1);
    assert.equal(read.events[0].date, '2026-12-13');
    assert.equal(read.events[0].location, '세종 A102');
  } finally {
    await stop(second);
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('rejects untrusted domains and unknown fields that could carry personal data', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'secom-shared-reject-'));
  const server = createSharedScheduleServer({ storageFile: path.join(root, 'catalog.json') });
  try {
    const base = await start(server);
    const badSource = event({ source: { ...event().source, url: 'https://example.com/fake', fetchedAt: '2026-12-01T00:00:00.000Z' } });
    const rejectedSource = await fetch(base + '/v1/events', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ events: [badSource] }),
    });
    assert.equal(rejectedSource.status, 400);

    const privateData = event({ studentId: 'private-student' });
    const rejectedPrivate = await fetch(base + '/v1/events', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ events: [privateData] }),
    });
    assert.equal(rejectedPrivate.status, 400);
  } finally {
    await stop(server);
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('exposes a small health endpoint and rejects malformed catalog queries', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'secom-shared-health-'));
  const server = createSharedScheduleServer({ storageFile: path.join(root, 'catalog.json') });
  try {
    const base = await start(server);
    const health = await fetch(base + '/health').then((response) => response.json());
    assert.equal(health.ok, true);
    assert.equal(health.service, 'secom-shared-schedule');
    assert.equal((await fetch(base + '/v1/events?schoolId=hongik')).status, 400);
  } finally {
    await stop(server);
    await fs.rm(root, { recursive: true, force: true });
  }
});

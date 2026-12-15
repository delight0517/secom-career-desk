'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { syncSharedExamCatalog, normalizeServerUrl } = require('../../shared-schedule-core.cjs');
const { createSharedScheduleServer } = require('../server.cjs');

function candidate(overrides = {}) {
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
    status: 'source-confirmed',
    locationKnown: true,
    requiresReview: false,
    durationMinutes: 60,
    durationEstimated: true,
    ...overrides,
  };
}

test('shared client writes then reads the same-school catalog and verifies matching source evidence', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'secom-shared-client-'));
  const server = createSharedScheduleServer({ storageFile: path.join(root, 'catalog.json') });
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const result = await syncSharedExamCatalog({
      baseUrl: 'http://127.0.0.1:' + server.address().port,
      events: [candidate()],
      schoolId: 'hongik',
      campus: '세종',
      term: '2026-2',
    });
    assert.equal(result.ok, true);
    assert.equal(result.events.length, 1);
    assert.equal(result.verifiedMatches.length, 1);
    assert.equal(result.unverifiedCount, 0);
    assert.equal(result.verificationRequired, true);
  } finally {
    if (server.listening) await new Promise((resolve) => server.close(resolve));
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('sharing rejects non-HTTPS remote endpoints and personal fields before sending', async () => {
  assert.throws(() => normalizeServerUrl('http://schedule.example.org'), /HTTPS/);
  assert.equal(normalizeServerUrl('http://127.0.0.1:8788'), 'http://127.0.0.1:8788');
  await assert.rejects(() => syncSharedExamCatalog({
    baseUrl: 'http://127.0.0.1:8788',
    events: [candidate({ studentId: 'private' })],
    schoolId: 'hongik',
    term: '2026-2',
  }), /개인정보/);
  await assert.rejects(() => syncSharedExamCatalog({
    baseUrl: 'https://schedule.example.org',
    events: [candidate({ source: { ...candidate().source, url: 'https://example.org/fake' } })],
    schoolId: 'hongik',
    term: '2026-2',
  }), /공식 HTTPS 출처/);
});

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  isSafeOfficialSource,
  parseDate,
  parseTime,
  parseExamScheduleNotice,
  extractOfficialAttachmentUrls,
  parseExamScheduleOfficeAst,
  deduplicateSharedEvents,
} = require('../exam-schedule-core.cjs');

const officialHosts = ['hongik.ac.kr'];
const html = `<!doctype html><html><head><title>2026-2학기 기말고사 일정 안내</title></head><body>
<h1>2026-2학기 기말고사 일정 안내</h1>
<table><thead><tr><th>일자</th><th>시험 시작시간</th><th>과목명</th><th>학수번호</th><th>분반</th><th>강의실</th></tr></thead>
<tbody>
<tr><td>2026.12.12.(토)</td><td>9:00-11:00</td><td>화학과문명</td><td>002044</td><td>1</td><td>세종캠퍼스 A101</td></tr>
<tr><td>2026.12.13.(일)</td><td>17:00</td><td>생물학탐구</td><td>002533</td><td>2</td><td></td></tr>
</tbody></table></body></html>`;

test('accepts HTTPS only on an explicitly approved official domain', () => {
  assert.equal(isSafeOfficialSource('https://wwwce.hongik.ac.kr/wwwce/notice', officialHosts), true);
  assert.equal(isSafeOfficialSource('http://www.hongik.ac.kr/notice', officialHosts), false);
  assert.equal(isSafeOfficialSource('https://hongik.ac.kr.attacker.invalid/notice', officialHosts), false);
  assert.equal(isSafeOfficialSource('https://user@hongik.ac.kr/notice', officialHosts), false);
  assert.equal(isSafeOfficialSource('https://example.edu/notice', officialHosts), false);
});

test('parses valid local dates and explicit start times without guessing', () => {
  assert.equal(parseDate('2026.12.12.(토)'), '2026-12-12');
  assert.equal(parseDate('12월 12일', 2026), '2026-12-12');
  assert.equal(parseDate('2026.02.30'), '');
  assert.equal(parseDate('12월 12일'), '');
  assert.equal(parseTime('9:00-11:00'), '09:00');
  assert.equal(parseTime('오후 시간 미정'), '');
});

test('extracts only explicit official table rows and preserves provenance', () => {
  const result = parseExamScheduleNotice({
    html,
    sourceUrl: 'https://wwwce.hongik.ac.kr/wwwce/0401.do?articleNo=160840',
    officialHosts,
    schoolId: 'hongik-university',
    schoolName: '홍익대학교',
    campus: '세종',
    term: '2026-2',
    examType: '기말고사',
    sourceTitle: '2026-2학기 기말고사 일정 안내',
    fetchedAt: '2026-12-01T00:00:00.000Z',
  });
  assert.equal(result.ok, true);
  assert.equal(result.candidates.length, 2);
  assert.equal(result.candidates[0].course, '화학과문명');
  assert.equal(result.candidates[0].date, '2026-12-12');
  assert.equal(result.candidates[0].startTime, '09:00');
  assert.equal(result.candidates[0].location, '세종캠퍼스 A101');
  assert.equal(result.candidates[0].status, 'source-confirmed');
  assert.equal(result.candidates[0].source.url, 'https://wwwce.hongik.ac.kr/wwwce/0401.do?articleNo=160840');
  assert.equal(result.candidates[1].courseCode, '002533');
  assert.equal(result.candidates[1].locationKnown, false);
  assert.equal(result.candidates[1].requiresReview, true);
  assert.equal(result.canAutoImport, false);
  assert.equal(result.sourceHash.length, 64);
  assert.deepEqual(result.skippedRows, []);
});

test('rejects notices without an explicit term and blocks unknown rows from auto-import', () => {
  const withoutTerm = '<html><title>시험 일정 안내</title><table><tr><th>일자</th><th>시험 시작시간</th><th>과목명</th></tr><tr><td>12.12</td><td>9:00</td><td>화학</td></tr></table></html>';
  assert.throws(() => parseExamScheduleNotice({
    html: withoutTerm,
    sourceUrl: 'https://www.hongik.ac.kr/notice',
    officialHosts,
    schoolId: 'hongik-university',
    schoolName: '홍익대학교',
  }), /academic term/);

  const incomplete = '<html><title>2026-2학기 중간고사 일정</title><table><tr><th>일자</th><th>시험 시작시간</th><th>과목명</th></tr><tr><td>2026.10.12</td><td>시간 미정</td><td>화학</td></tr></table></html>';
  const result = parseExamScheduleNotice({
    html: incomplete,
    sourceUrl: 'https://www.hongik.ac.kr/notice',
    officialHosts,
    schoolId: 'hongik-university',
    schoolName: '홍익대학교',
  });
  assert.equal(result.candidates.length, 0);
  assert.equal(result.skippedRows.length, 1);
  assert.equal(result.canAutoImport, false);
});

test('finds same-school PDF/XLSX attachment links and ignores foreign or insecure links', () => {
  const links = extractOfficialAttachmentUrls(
    '<a href="/notice.do?articleNo=1&amp;attachNo=2&amp;mode=download">시험 일정표</a><a href="https://evil.invalid/test.pdf">x</a><a href="http://www.hongik.ac.kr/file.pdf">x</a>',
    'https://www.hongik.ac.kr/notice.do?articleNo=1',
    officialHosts,
  );
  assert.deepEqual(links, ['https://www.hongik.ac.kr/notice.do?articleNo=1&attachNo=2&mode=download']);
});

test('extracts explicit course, date and time from a PDF attachment as a reviewable calendar draft', () => {
  const ast = {
    type: 'pdf',
    metadata: {},
    attachments: [],
    content: [
      { type: 'text', text: '2026.12.12.(토)', bounds: { x: 180, y: 100, width: 54, height: 7 } },
      { type: 'text', text: '9:00', bounds: { x: 270, y: 96, width: 18, height: 9 } },
      { type: 'text', text: '화학과문명', bounds: { x: 350, y: 100, width: 50, height: 9 } },
      { type: 'text', text: '002044', bounds: { x: 454, y: 100, width: 23, height: 9 } },
      { type: 'text', text: '1', bounds: { x: 512, y: 100, width: 4, height: 9 } },
      { type: 'text', text: '담당교수', bounds: { x: 556, y: 100, width: 25, height: 9 } },
    ],
  };
  const result = parseExamScheduleOfficeAst({
    ast, buffer: Buffer.from('synthetic pdf'),
    sourceUrl: 'https://www.hongik.ac.kr/notice.do?articleNo=1&attachNo=2',
    officialHosts, schoolId: 'hongik-university', schoolName: '홍익대학교', campus: '세종',
    term: '2026-2', examType: '기말고사', sourceTitle: '2026-2학기 기말고사 일정표.pdf',
  });
  assert.equal(result.candidates.length, 1);
  assert.equal(result.candidates[0].course, '화학과문명');
  assert.equal(result.candidates[0].date, '2026-12-12');
  assert.equal(result.candidates[0].startTime, '09:00');
  assert.equal(result.candidates[0].requiresReview, true);
  assert.equal(result.candidates[0].source.hash.length, 64);
});

test('extracts XLSX rows and carries forward merged date cells without guessing rooms', () => {
  const row = (cells) => ({ type: 'row', children: cells.map((text, col) => ({ type: 'cell', text, metadata: { row: 0, col } })) });
  const ast = {
    type: 'xlsx', metadata: {}, attachments: [],
    content: [{ type: 'sheet', children: [
      row(['일자', '시험 시작시간', '과목명', '학수번호', '분반', '강의실']),
      row(['2026.12.12.(토)', '9:00', '화학과문명', '002044', '1', 'A101']),
      row(['', '11:00', '생물학탐구', '002533', '2', '']),
    ] }],
  };
  const result = parseExamScheduleOfficeAst({
    ast, buffer: Buffer.from('synthetic xlsx'),
    sourceUrl: 'https://www.hongik.ac.kr/notice.do?articleNo=1&attachNo=3',
    officialHosts, schoolId: 'hongik-university', schoolName: '홍익대학교',
    term: '2026-2', examType: '기말고사', sourceTitle: '2026-2학기 기말고사 일정표.xlsx',
  });
  assert.equal(result.candidates.length, 2);
  assert.equal(result.candidates[0].date, '2026-12-12');
  assert.equal(result.candidates[1].date, '2026-12-12');
  assert.equal(result.candidates[1].startTime, '11:00');
  assert.equal(result.candidates[1].location, '');
  assert.equal(result.candidates[1].requiresReview, true);
});

test('shared notice dedup keeps the latest fetched revision per stable event key', () => {
  const earlier = { eventKey: 'same', date: '2026-12-12', startTime: '09:00', course: '화학', source: { fetchedAt: '2026-11-20T00:00:00.000Z' } };
  const later = { ...earlier, location: 'A101', source: { fetchedAt: '2026-12-01T00:00:00.000Z' } };
  const out = deduplicateSharedEvents([earlier, later, earlier, null]);
  assert.equal(out.length, 1);
  assert.equal(out[0].location, 'A101');
});



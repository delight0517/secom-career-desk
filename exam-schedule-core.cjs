'use strict';

const crypto = require('node:crypto');

const HEADER_ALIASES = Object.freeze({
  date: /^(일자|날짜|시험일|시험일자|일시|date)$/i,
  time: /^(시험\s*시작\s*시간|시작\s*시간|시험시간|시간|일시|time)$/i,
  course: /^(과목명|교과목명|과목|강좌명|교과목|course)$/i,
  courseCode: /^(학수번호|교과목번호|과목코드|강좌번호|course\s*code)$/i,
  section: /^(분반|강좌분반|반|section)$/i,
  location: /^(시험장소|강의실|장소|고사장|location|room)$/i,
  instructor: /^(담당교원|담당교수|교수|교원|instructor)$/i,
});

const EXAM_WORDS = /시험|중간고사|기말고사|종합시험|exam/i;

function cleanText(value) {
  return String(value || '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isSafeOfficialSource(sourceUrl, officialHosts) {
  try {
    const url = new URL(sourceUrl);
    if (url.protocol !== 'https:' || url.username || url.password || !Array.isArray(officialHosts) || !officialHosts.length) return false;
    const host = url.hostname.toLowerCase();
    return officialHosts.some((entry) => {
      const allowed = String(entry || '').toLowerCase().replace(/^\.+|\.+$/g, '');
      return allowed && (host === allowed || host.endsWith('.' + allowed));
    });
  } catch {
    return false;
  }
}

function parseDate(value, academicYear) {
  const text = cleanText(value);
  const full = text.match(/(20\d{2})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})/);
  let year;
  let month;
  let day;
  if (full) {
    [, year, month, day] = full;
  } else {
    const partial = text.match(/(?:^|\D)(\d{1,2})\s*[.\-/월]\s*(\d{1,2})(?:일)?(?:\D|$)/);
    if (!partial || !Number.isInteger(Number(academicYear))) return '';
    [, month, day] = partial;
    year = String(academicYear);
  }
  const date = new Date(Number(year), Number(month) - 1, Number(day));
  if (date.getFullYear() !== Number(year) || date.getMonth() !== Number(month) - 1 || date.getDate() !== Number(day)) return '';
  return String(year) + '-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0');
}

function parseTime(value) {
  const match = cleanText(value).match(/(?:^|\D)([01]?\d|2[0-3])\s*:\s*([0-5]\d)(?:\s*[-~–]\s*([01]?\d|2[0-3])\s*:\s*([0-5]\d))?/);
  return match ? String(match[1]).padStart(2, '0') + ':' + match[2] : '';
}

function extractTables(html) {
  const tables = [];
  for (const tableMatch of String(html || '').matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)) {
    const rows = [];
    for (const rowMatch of tableMatch[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
      const cells = [...rowMatch[1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((cell) => cleanText(cell[1]));
      if (cells.length) rows.push(cells);
    }
    if (rows.length) tables.push(rows);
  }
  return tables;
}

function findHeaderMap(row) {
  const result = {};
  row.forEach((cell, index) => {
    for (const [field, matcher] of Object.entries(HEADER_ALIASES)) {
      if (matcher.test(cleanText(cell).replace(/\s+/g, ''))) {
        if (!result[field]) result[field] = index;
        break;
      }
    }
  });
  return result;
}

function termFromText(value, requestedTerm) {
  const explicit = cleanText(value).match(/(20\d{2})\s*[-학년도 ]+\s*([12])\s*학기/);
  if (explicit) return explicit[1] + '-' + explicit[2];
  return /^20\d{2}-[12]$/.test(String(requestedTerm || '')) ? requestedTerm : '';
}

function canonicalSourceId(value) {
  const url = new URL(value);
  url.hash = '';
  const stable = [...url.searchParams.entries()]
    .filter(([key]) => /^(articleno|attachno|id|no|bbsno|boardid)$/i.test(key))
    .sort(([a], [b]) => a.localeCompare(b));
  url.search = '';
  for (const [key, value] of stable) url.searchParams.append(key, value);
  return url.href;
}

function createEvent(row, map, metadata) {
  const at = (field) => map[field] == null ? '' : cleanText(row[map[field]]);
  const date = parseDate(at('date'), metadata.academicYear);
  const time = parseTime(at('time') || (map.date === map.time ? at('date') : ''));
  const course = at('course');
  if (!date || !time || !course) return null;
  const courseCode = at('courseCode');
  const section = at('section');
  const location = at('location');
  const instructor = at('instructor');
  const identity = [metadata.schoolId, metadata.campus, metadata.term, metadata.examType, metadata.sourceId, courseCode || course, section, course]
    .map((part) => cleanText(part).toLocaleLowerCase())
    .join('|');
  const sourceHash = metadata.sourceHash;
  const eventId = crypto.createHash('sha256').update(identity).digest('hex').slice(0, 32);
  return {
    id: eventId,
    eventKey: eventId,
    schoolId: cleanText(metadata.schoolId),
    schoolName: cleanText(metadata.schoolName),
    campus: cleanText(metadata.campus),
    term: metadata.term,
    course,
    courseCode,
    section,
    title: course + ' ' + cleanText(metadata.examType || '시험'),
    date,
    startTime: time,
    location,
    instructor,
    source: {
      url: metadata.sourceUrl,
      title: cleanText(metadata.sourceTitle),
      hash: sourceHash,
      fetchedAt: metadata.fetchedAt,
      officialHost: new URL(metadata.sourceUrl).hostname.toLowerCase(),
    },
    status: 'source-confirmed',
    locationKnown: Boolean(location),
    requiresReview: !location,
    durationMinutes: 60,
    durationEstimated: true,
  };
}

function parseExamScheduleNotice({
  html,
  sourceUrl,
  officialHosts,
  schoolId,
  schoolName,
  campus = '',
  term = '',
  academicYear,
  examType = '',
  sourceTitle = '',
  fetchedAt = new Date().toISOString(),
} = {}) {
  if (!isSafeOfficialSource(sourceUrl, officialHosts)) {
    throw new TypeError('Only HTTPS pages on an explicitly approved official school domain can be parsed.');
  }
  const raw = String(html || '');
  if (!raw || raw.length > 8 * 1024 * 1024) throw new RangeError('Notice HTML is empty or exceeds the 8 MiB parsing limit.');
  const titleText = cleanText((raw.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '');
  const resolvedTerm = termFromText([sourceTitle, titleText, raw.slice(0, 50000)].join(' '), term);
  if (!resolvedTerm) throw new TypeError('The academic term must be supplied or clearly present in the official notice.');
  const detectedExamType = cleanText(examType || ((sourceTitle + ' ' + titleText).match(/기말고사|중간고사|종합시험|시험/) || [])[0] || '');
  if (!detectedExamType && !EXAM_WORDS.test(raw.slice(0, 10000))) {
    throw new TypeError('The official notice does not identify an exam schedule.');
  }

  const sourceHash = crypto.createHash('sha256').update(raw).digest('hex');
  const metadata = {
    schoolId: cleanText(schoolId),
    schoolName: cleanText(schoolName),
    campus: cleanText(campus),
    term: resolvedTerm,
    academicYear: academicYear || Number(resolvedTerm.slice(0, 4)),
    examType: detectedExamType || '시험',
    sourceUrl: new URL(sourceUrl).href,
    sourceId: canonicalSourceId(sourceUrl),
    sourceTitle: sourceTitle || titleText,
    sourceHash,
    fetchedAt: new Date(fetchedAt).toISOString(),
  };
  if (!metadata.schoolId || !metadata.schoolName) throw new TypeError('School identity is required for schedule extraction.');

  const candidates = [];
  const skippedRows = [];
  const seen = new Set();
  for (const table of extractTables(raw)) {
    const headerAt = table.findIndex((row) => Object.keys(findHeaderMap(row)).length >= 3);
    if (headerAt < 0) continue;
    const map = findHeaderMap(table[headerAt]);
    if (map.date == null || map.course == null) continue;
    for (const row of table.slice(headerAt + 1)) {
      const event = createEvent(row, map, metadata);
      if (!event) {
        skippedRows.push({ reason: 'missing_explicit_course_date_or_time', cells: row });
        continue;
      }
      if (seen.has(event.eventKey)) continue;
      seen.add(event.eventKey);
      candidates.push(event);
    }
  }

  return {
    ok: true,
    schoolId: metadata.schoolId,
    campus: metadata.campus,
    term: metadata.term,
    sourceHash,
    sourceUrl: metadata.sourceUrl,
    fetchedAt: metadata.fetchedAt,
    candidates,
    skippedRows,
    unsupportedVisualContent: /<img\b/i.test(raw) && candidates.length === 0,
    canAutoImport: candidates.length > 0 && skippedRows.length === 0 && candidates.every((candidate) => !candidate.requiresReview),
  };
}


function extractOfficialAttachmentUrls(html, pageUrl, officialHosts = []) {
  if (!isSafeOfficialSource(pageUrl, officialHosts)) throw new TypeError('Official page URL is not allowed.');
  const page = new URL(pageUrl);
  const urls = new Map();
  for (const match of String(html || '').matchAll(/href\s*=\s*["']([^"']+)["']/gi)) {
    const href = cleanText(match[1]).replace(/&amp;/gi, '&');
    if (!href) continue;
    let candidate;
    try { candidate = new URL(href, page); } catch { continue; }
    if (candidate.protocol !== 'https:' || candidate.username || candidate.password || candidate.hostname.toLowerCase() !== page.hostname.toLowerCase()) continue;
    if (!/\.(?:pdf|xlsx?)(?:$|[?#])/i.test(candidate.href) &&
        !/(?:^|[?&])mode=download/i.test(candidate.href)) continue;
    candidate.hash = '';
    urls.set(candidate.href, candidate.href);
    if (urls.size >= 12) break;
  }
  return [...urls.values()];
}

function nodeText(node) {
  if (!node || typeof node !== 'object') return '';
  if (typeof node.text === 'string' && node.text.trim()) return node.text.trim();
  return (node.children || []).map(nodeText).filter(Boolean).join(' ').trim();
}

function parseExamScheduleOfficeAst({ ast, buffer, sourceUrl, officialHosts, schoolId, schoolName, campus = '', term = '', academicYear, examType = '', sourceTitle = '', fetchedAt = new Date().toISOString() } = {}) {
  if (!isSafeOfficialSource(sourceUrl, officialHosts)) throw new TypeError('Only HTTPS attachments on an approved official school domain can be parsed.');
  if (!ast || !Array.isArray(ast.content)) throw new TypeError('The schedule attachment has no structured content.');
  const sourceHash = crypto.createHash('sha256').update(Buffer.from(buffer || [])).digest('hex');
  const metadata = {
    schoolId: cleanText(schoolId), schoolName: cleanText(schoolName), campus: cleanText(campus),
    term: termFromText([sourceTitle, ast.metadata?.title || ''].join(' '), term),
    academicYear: academicYear || Number(String(term || '').slice(0, 4)),
    examType: cleanText(examType || ((sourceTitle || '').match(/기말고사|중간고사|종합시험|시험/) || [])[0] || '시험'),
    sourceUrl: new URL(sourceUrl).href, sourceId: canonicalSourceId(sourceUrl),
    sourceTitle: cleanText(sourceTitle), sourceHash, fetchedAt: new Date(fetchedAt).toISOString(),
  };
  if (!metadata.schoolId || !metadata.schoolName || !metadata.term) throw new TypeError('School identity and academic term are required for attachment extraction.');
  const rows = [];
  const dateMarkers = [];
  const textNodes = [];
  const locationHeaders = [];
  const walk = (nodes) => {
    for (const node of nodes || []) {
      if (node.type === 'row' && Array.isArray(node.children)) {
        const cells = node.children.map((cell) => ({ text: cleanText(nodeText(cell)), x: Number(cell.bounds?.x) }))
          .sort((a, b) => Number.isFinite(a.x) && Number.isFinite(b.x) ? a.x - b.x : 0);
        if (cells.length) rows.push({ cells, y: Number(node.bounds?.y) });
      }
      if (node.type === 'text' && node.bounds && node.text) {
        const item = { text: cleanText(node.text), x: Number(node.bounds.x), y: Number(node.bounds.y) };
        textNodes.push(item);
        const date = parseDate(item.text, metadata.academicYear);
        if (date) dateMarkers.push({ date, y: item.y });
        if (/^(시험장소|강의실|장소|고사장|location|room)$/i.test(item.text.replace(/\s+/g, ''))) locationHeaders.push(item.x);
      }
      if (node.type === 'paragraph' && node.bounds) {
        const date = parseDate(nodeText(node), metadata.academicYear);
        if (date) dateMarkers.push({ date, y: Number(node.bounds.y) });
      }
      walk(node.children);
    }
  };
  walk(ast.content);
  const candidates = [];
  const skippedRows = [];
  const seen = new Set();
  const add = (values, y) => {
    const timeAt = values.findIndex((value) => /^([01]?\d|2[0-3]):[0-5]\d/.test(value));
    if (timeAt < 0) return;
    const after = values.slice(timeAt + 1);
    const course = after.find((value) => !/^\d+$/.test(value) && !/^(교양선택|교양필수|전공선택|전공필수)$/.test(value));
    const courseAt = course ? after.indexOf(course) : -1;
    const code = after.slice(Math.max(0, courseAt + 1)).find((value) => /^\d{5,8}$/.test(value)) || '';
    const sectionAt = code ? after.indexOf(code) + 1 : -1;
    const section = sectionAt >= 0 && /^\d{1,3}$/.test(after[sectionAt] || '') ? after[sectionAt] : '';
    const instructor = section ? after[sectionAt + 1] || '' : '';
    const marker = dateMarkers.filter((item) => Number.isFinite(item.y) && Number.isFinite(y))
      .sort((a, b) => Math.abs(a.y - y) - Math.abs(b.y - y))[0];
    if (!course || !marker) {
      skippedRows.push({ reason: !course ? 'missing_explicit_course' : 'missing_explicit_date', cells: values });
      return;
    }
    const location = values.find((value, index) => index > sectionAt + 1 && /^(?:[A-Z]\s*[-]?\s*\d{2,4}|[가-힣A-Za-z0-9· -]{1,40}(?:관|동|호|강의실))$/u.test(value)) || '';
    const event = createEvent(
      [marker.date, values[timeAt], course, code, section, location, instructor],
      { date: 0, time: 1, course: 2, courseCode: 3, section: 4, location: 5, instructor: 6 },
      metadata,
    );
    if (!event) {
      skippedRows.push({ reason: 'missing_explicit_course_date_or_time', cells: values });
      return;
    }
    if (!seen.has(event.eventKey)) { seen.add(event.eventKey); candidates.push(event); }
  };
  if (ast.type === 'xlsx' && rows.length) {
    const valuesOf = (row) => row.cells.map((cell) => cell.text);
    let headerIndex = -1;
    let headerMap = null;
    for (let index = 0; index < rows.length; index += 1) {
      const candidate = findHeaderMap(valuesOf(rows[index]));
      if (candidate.date != null && candidate.course != null && (candidate.time != null || candidate.date === candidate.time)) {
        headerIndex = index;
        headerMap = candidate;
        break;
      }
    }
    if (headerIndex < 0) {
      skippedRows.push({ reason: 'missing_schedule_headers', cells: rows.slice(0, 3).flatMap(valuesOf) });
    } else {
      let carriedDate = '';
      for (const row of rows.slice(headerIndex + 1)) {
        const values = valuesOf(row);
        const at = (field) => headerMap[field] == null ? '' : cleanText(values[headerMap[field]]);
        const explicitDate = parseDate(at('date'), metadata.academicYear);
        if (explicitDate) carriedDate = explicitDate;
        const date = explicitDate || carriedDate;
        const time = parseTime(at('time') || (headerMap.date === headerMap.time ? at('date') : ''));
        const course = at('course');
        if (!date || !time || !course) {
          if (values.some(Boolean)) skippedRows.push({ reason: 'missing_explicit_course_date_or_time', cells: values });
          continue;
        }
        const mapped = {
          date: 0, time: 1, course: 2, courseCode: 3, section: 4, location: 5, instructor: 6,
        };
        const event = createEvent([
          date, time, course, at('courseCode'), at('section'), at('location'), at('instructor'),
        ], mapped, metadata);
        if (!event) { skippedRows.push({ reason: 'invalid_schedule_row', cells: values }); continue; }
        if (!seen.has(event.eventKey)) { seen.add(event.eventKey); candidates.push(event); }
      }
    }
  } else if (ast.type === 'pdf' && textNodes.length) {
    const times = textNodes.filter((item) => item.x >= 250 && item.x < 315 && /^([01]?\d|2[0-3]):[0-5]\d$/.test(item.text));
    const courses = textNodes.filter((item) => item.x >= 300 && item.x < 445 && item.text && !/^\d+$/.test(item.text)
      && !/^(일자|시험|시작시간|과목명|학수번호|분반|담당교원|이수구분|교양선택|교양필수|전공선택|전공필수)$/u.test(item.text));
    for (const course of courses) {
      const time = times.slice().sort((a, b) => Math.abs(a.y - course.y) - Math.abs(b.y - course.y))[0];
      if (!time || Math.abs(time.y - course.y) > 22) {
        skippedRows.push({ reason: 'missing_explicit_time', cells: [course.text] });
        continue;
      }
      const near = (minX, maxX) => textNodes.filter((item) => item.x >= minX && item.x < maxX)
        .sort((a, b) => Math.abs(a.y - course.y) - Math.abs(b.y - course.y))[0];
      const code = near(440, 500);
      const section = near(500, 545);
      const instructor = near(545, 620);
      const locationHeader = locationHeaders[0];
      const location = Number.isFinite(locationHeader) ? textNodes.filter((item) => item.x >= locationHeader - 4 && Math.abs(item.y - course.y) <= 12)
        .sort((a, b) => Math.abs(a.y - course.y) - Math.abs(b.y - course.y))[0]?.text || '' : '';
      const values = [time.text, course.text, code?.text || '', section?.text || '', instructor?.text || '', location];
      const marker = dateMarkers.filter((item) => Number.isFinite(item.y))
        .sort((a, b) => Math.abs(a.y - course.y) - Math.abs(b.y - course.y))[0];
      if (!marker) { skippedRows.push({ reason: 'missing_explicit_date', cells: values }); continue; }
      const event = createEvent(
        [marker.date, time.text, course.text, code?.text || '', section?.text || '', location, instructor?.text || ''],
        { date: 0, time: 1, course: 2, courseCode: 3, section: 4, location: 5, instructor: 6 }, metadata,
      );
      if (!event) { skippedRows.push({ reason: 'missing_explicit_course_date_or_time', cells: values }); continue; }
      if (!seen.has(event.eventKey)) { seen.add(event.eventKey); candidates.push(event); }
    }
  } else {
    for (const row of rows) add(row.cells.map((cell) => cell.text), row.y);
  }
  const uniqueDates = new Map();
  for (const marker of dateMarkers) if (Number.isFinite(marker.y)) uniqueDates.set(marker.date + ':' + marker.y.toFixed(1), marker);
  return {
    ok: true, schoolId: metadata.schoolId, campus: metadata.campus, term: metadata.term,
    sourceHash, sourceUrl: metadata.sourceUrl, fetchedAt: metadata.fetchedAt, candidates, skippedRows,
    unsupportedVisualContent: candidates.length === 0 && (ast.attachments || []).some((item) => item.type === 'image'),
    canAutoImport: candidates.length > 0 && skippedRows.length === 0 && candidates.every((candidate) => !candidate.requiresReview),
  };
}

function deduplicateSharedEvents(events) {
  const byKey = new Map();
  for (const event of Array.isArray(events) ? events : []) {
    if (!event || typeof event.eventKey !== 'string' || !event.eventKey) continue;
    const previous = byKey.get(event.eventKey);
    if (!previous || String(event.source?.fetchedAt || '') > String(previous.source?.fetchedAt || '')) {
      byKey.set(event.eventKey, event);
    }
  }
  return [...byKey.values()].sort((left, right) =>
    left.date.localeCompare(right.date) || left.startTime.localeCompare(right.startTime) || left.course.localeCompare(right.course));
}

module.exports = {
  isSafeOfficialSource,
  parseDate,
  parseTime,
  extractTables,
  parseExamScheduleNotice,
  extractOfficialAttachmentUrls,
  parseExamScheduleOfficeAst,
  deduplicateSharedEvents,
};








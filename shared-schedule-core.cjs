'use strict';

const ALLOWED_SOURCE_KEYS = new Set(['url', 'title', 'hash', 'fetchedAt', 'officialHost']);
const ALLOWED_REMOTE_KEYS = new Set([
  'eventKey', 'schoolId', 'schoolName', 'campus', 'term', 'course', 'courseCode', 'section',
  'title', 'date', 'startTime', 'location', 'instructor', 'source', 'durationMinutes',
  'durationEstimated', 'locationKnown', 'requiresReview', 'status',
]);

function normalizeServerUrl(value) {
  let url;
  try { url = new URL(String(value || '').trim()); } catch { throw new TypeError('공유 서버 주소가 올바르지 않습니다.'); }
  if (url.username || url.password || url.search || url.hash || (url.pathname !== '/' && url.pathname !== '')) {
    throw new TypeError('공유 서버 주소에는 HTTPS 원본 주소만 입력하세요.');
  }
  const host = url.hostname.toLowerCase();
  const loopback = host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1';
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) {
    throw new TypeError('공유 서버는 HTTPS를 사용해야 합니다. 로컬 테스트에서만 loopback HTTP를 허용합니다.');
  }
  return url.origin;
}

function isMatchingVerifiedSharedEvent(remote, local) {
  if (!remote || !local || remote.eventKey !== local.eventKey) return false;
  if (remote.schoolId !== local.schoolId || remote.campus !== local.campus || remote.term !== local.term) return false;
  if (remote.source?.url !== local.source?.url || remote.source?.hash !== local.source?.hash) return false;
  return remote.course === local.course && remote.date === local.date &&
    remote.startTime === local.startTime && remote.location === local.location &&
    remote.courseCode === local.courseCode && remote.section === local.section;
}

function validateShareCandidate(event) {
  if (!event || typeof event !== 'object' || Array.isArray(event)) throw new TypeError('공유할 일정 형식이 올바르지 않습니다.');
  if (Object.keys(event).some((key) => !ALLOWED_REMOTE_KEYS.has(key))) throw new TypeError('개인정보나 지원하지 않는 필드가 포함된 일정은 공유할 수 없습니다.');
  if (!event.source || typeof event.source !== 'object' || Array.isArray(event.source)) throw new TypeError('공식 출처 정보가 있는 일정만 공유할 수 있습니다.');
  if (Object.keys(event.source).some((key) => !ALLOWED_SOURCE_KEYS.has(key))) throw new TypeError('개인정보나 지원하지 않는 출처 정보는 공유할 수 없습니다.');
  const sourceUrl = new URL(String(event.source.url || ''));
  const host = sourceUrl.hostname.toLowerCase();
  if (sourceUrl.protocol !== 'https:' || !(host.endsWith('.ac.kr') || host.endsWith('.edu') || host.endsWith('.edu.kr'))) {
    throw new TypeError('공개된 학교 공식 HTTPS 출처가 없는 일정은 공유할 수 없습니다.');
  }
  if (!/^[a-f0-9]{32}$/i.test(String(event.eventKey || '')) ||
      !/^[a-f0-9]{64}$/i.test(String(event.source.hash || '')) ||
      !/^20\d{2}-[12]$/.test(String(event.term || '')) ||
      !event.schoolId || !event.course || !/^\d{4}-\d{2}-\d{2}$/.test(String(event.date || '')) ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(String(event.startTime || ''))) {
    throw new TypeError('학교·학기·과목·일시·출처 검증 정보가 모두 있어야 공유할 수 있습니다.');
  }
  return event;
}

async function syncSharedExamCatalog({ baseUrl, events = [], schoolId, campus = '', term, fetchImpl = globalThis.fetch } = {}) {
  if (typeof fetchImpl !== 'function') throw new TypeError('Fetch is unavailable.');
  const origin = normalizeServerUrl(baseUrl);
  if (!Array.isArray(events) || events.length > 100) throw new TypeError('한 번에 최대 100개 일정만 공유할 수 있습니다.');
  const candidates = events.map(validateShareCandidate);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    if (candidates.length) {
      const response = await fetchImpl(origin + '/v1/events', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ events: candidates }),
        signal: controller.signal,
      });
      const payload = await response.json();
      if (!response.ok || payload?.ok !== true) throw new Error(payload?.error || '공유 서버에 일정을 저장하지 못했습니다.');
    }
    const query = new URLSearchParams({ schoolId: String(schoolId || ''), campus: String(campus || ''), term: String(term || '') });
    const response = await fetchImpl(origin + '/v1/events?' + query.toString(), { signal: controller.signal });
    const payload = await response.json();
    if (!response.ok || payload?.ok !== true || !Array.isArray(payload.events)) throw new Error(payload?.error || '같은 학교 일정을 읽지 못했습니다.');
    const byKey = new Map(candidates.map((item) => [item.eventKey, item]));
    const verifiedMatches = payload.events.filter((item) => isMatchingVerifiedSharedEvent(item, byKey.get(item.eventKey)));
    return {
      ok: true,
      events: payload.events,
      verifiedMatches,
      unverifiedCount: payload.events.length - verifiedMatches.length,
      verificationRequired: true,
    };
  } finally {
    clearTimeout(timeout);
  }
}

module.exports = {
  isMatchingVerifiedSharedEvent,
  normalizeServerUrl,
  syncSharedExamCatalog,
  validateShareCandidate,
};

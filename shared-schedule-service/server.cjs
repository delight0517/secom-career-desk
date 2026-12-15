'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');

const MAX_BODY_BYTES = 1024 * 1024;
const MAX_EVENTS_PER_WRITE = 100;
const ALLOWED_EVENT_KEYS = new Set([
  'id', 'eventKey', 'schoolId', 'schoolName', 'campus', 'term', 'course', 'courseCode',
  'section', 'title', 'date', 'startTime', 'location', 'instructor', 'source', 'status',
  'locationKnown', 'requiresReview', 'durationMinutes', 'durationEstimated', 'verification',
]);
const ALLOWED_SOURCE_KEYS = new Set(['url', 'title', 'hash', 'fetchedAt', 'officialHost']);

function clean(value, max = 200) {
  return typeof value === 'string'
    ? value.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
    : '';
}

function academicSourceUrl(raw) {
  let url;
  try { url = new URL(String(raw || '')); } catch { throw new TypeError('Official source URL is invalid.'); }
  const host = url.hostname.toLowerCase();
  const allowed = host.endsWith('.ac.kr') || host.endsWith('.edu') || host.endsWith('.edu.kr');
  if (url.protocol !== 'https:' || url.username || url.password || !allowed) {
    throw new TypeError('Shared schedule sources must be public HTTPS .ac.kr or .edu pages.');
  }
  return url;
}

function normalizeSharedEvent(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new TypeError('Schedule event must be an object.');
  if (Object.keys(raw).some((key) => !ALLOWED_EVENT_KEYS.has(key))) throw new TypeError('Schedule event contains an unsupported field.');
  const source = raw.source;
  if (!source || typeof source !== 'object' || Array.isArray(source) ||
      Object.keys(source).some((key) => !ALLOWED_SOURCE_KEYS.has(key))) {
    throw new TypeError('Schedule source metadata is required and must not contain extra fields.');
  }
  const url = academicSourceUrl(source.url);
  const eventKey = clean(raw.eventKey, 128);
  const date = clean(raw.date, 10);
  const time = clean(raw.startTime, 5);
  const term = clean(raw.term, 20);
  const schoolId = clean(raw.schoolId, 100);
  const course = clean(raw.course, 120);
  const hash = clean(source.hash, 64).toLowerCase();
  if (!/^[a-f0-9]{32}$/.test(eventKey)) throw new TypeError('Event key must be a stable SHA-256 prefix.');
  if (!/^\d{4}-[12]$/.test(term)) throw new TypeError('Term must use YYYY-1 or YYYY-2.');
  if (!schoolId || !course || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw new TypeError('School, course, date and start time are required.');
  }
  if (!/^[a-f0-9]{64}$/.test(hash)) throw new TypeError('Source hash must be SHA-256.');
  const fetchedAt = clean(source.fetchedAt, 40);
  if (!fetchedAt || !Number.isFinite(Date.parse(fetchedAt))) throw new TypeError('A source fetch timestamp is required.');
  const event = {
    eventKey,
    schoolId,
    schoolName: clean(raw.schoolName, 120),
    campus: clean(raw.campus, 100),
    term,
    course,
    courseCode: clean(raw.courseCode, 40),
    section: clean(raw.section, 40),
    title: clean(raw.title, 140) || course,
    date,
    startTime: time,
    location: clean(raw.location, 160),
    instructor: clean(raw.instructor, 100),
    source: {
      url: url.href,
      title: clean(source.title, 240),
      hash,
      fetchedAt: new Date(fetchedAt).toISOString(),
      officialHost: url.hostname.toLowerCase(),
    },
    durationMinutes: Number.isInteger(raw.durationMinutes) ? Math.min(600, Math.max(10, raw.durationMinutes)) : 60,
    durationEstimated: raw.durationEstimated === true,
    locationKnown: Boolean(clean(raw.location, 160)),
    requiresReview: !clean(raw.location, 160) || raw.requiresReview === true,
    verification: 'unverified-source',
  };
  return event;
}

function catalogKey(event) {
  return [event.schoolId, event.campus.toLocaleLowerCase(), event.term, event.eventKey].join('|');
}

function createSharedScheduleServer({ storageFile, now = () => Date.now(), writeLimit = 24 } = {}) {
  if (typeof storageFile !== 'string' || !path.isAbsolute(storageFile)) throw new TypeError('An absolute shared schedule storage path is required.');
  if (typeof now !== 'function') throw new TypeError('A clock function is required.');
  const records = new Map();
  const rates = new Map();
  let loadPromise;
  let saveQueue = Promise.resolve();

  async function load() {
    if (loadPromise) return loadPromise;
    loadPromise = (async () => {
      try {
        const raw = await fs.readFile(storageFile, 'utf8');
        const parsed = JSON.parse(raw);
        if (!parsed || parsed.schemaVersion !== 1 || !Array.isArray(parsed.events)) throw new Error('Shared schedule catalog has an unsupported format.');
        for (const event of parsed.events) {
          const normalized = normalizeSharedEvent(event);
          records.set(catalogKey(normalized), normalized);
        }
      } catch (error) {
        if (error?.code !== 'ENOENT') throw error;
      }
    })();
    return loadPromise;
  }

  async function save() {
    saveQueue = saveQueue.catch(() => {}).then(async () => {
      await fs.mkdir(path.dirname(storageFile), { recursive: true });
      const temp = storageFile + '.' + process.pid + '.' + crypto.randomUUID() + '.tmp';
      try {
        await fs.writeFile(temp, JSON.stringify({ schemaVersion: 1, events: [...records.values()] }, null, 2), { encoding: 'utf8', flag: 'wx' });
        await fs.rename(temp, storageFile);
      } catch (error) {
        await fs.unlink(temp).catch(() => {});
        throw error;
      }
    });
    return saveQueue;
  }

  function json(response, status, data, extraHeaders = {}) {
    response.writeHead(status, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET,POST,OPTIONS',
      'access-control-allow-headers': 'content-type',
      'x-content-type-options': 'nosniff',
      ...extraHeaders,
    });
    response.end(JSON.stringify(data));
  }

  function limited(request, response, kind) {
    const ip = request.socket.remoteAddress || 'unknown';
    const key = kind + ':' + ip;
    const current = now();
    const old = rates.get(key);
    const windowMs = kind === 'write' ? 60 * 60 * 1000 : 60 * 1000;
    const maximum = kind === 'write' ? writeLimit : 120;
    if (!old || current - old.startedAt >= windowMs) {
      rates.set(key, { startedAt: current, count: 1 });
      return false;
    }
    old.count += 1;
    return old.count > maximum;
  }

  async function readBody(request) {
    let size = 0;
    const chunks = [];
    for await (const chunk of request) {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) throw Object.assign(new Error('Request body exceeds 1 MiB.'), { status: 413 });
      chunks.push(chunk);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  }

  const server = http.createServer(async (request, response) => {
    if (request.method === 'OPTIONS') { response.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-headers': 'content-type' }); return response.end(); }
    try { await load(); }
    catch (error) { return json(response, 503, { ok: false, error: 'catalog_unavailable' }); }
    const url = new URL(request.url, 'http://localhost');
    if (request.method === 'GET' && url.pathname === '/health') {
      return json(response, 200, { ok: true, service: 'secom-shared-schedule', schemaVersion: 1 });
    }
    if (request.method === 'GET' && url.pathname === '/v1/events') {
      if (limited(request, response, 'read')) return json(response, 429, { ok: false, error: 'rate_limited' });
      const schoolId = clean(url.searchParams.get('schoolId'), 100);
      const campus = clean(url.searchParams.get('campus'), 100).toLocaleLowerCase();
      const term = clean(url.searchParams.get('term'), 20);
      if (!schoolId || !/^\d{4}-[12]$/.test(term)) return json(response, 400, { ok: false, error: 'schoolId_and_term_required' });
      const events = [...records.values()]
        .filter((event) => event.schoolId === schoolId && event.term === term && (!campus || event.campus.toLocaleLowerCase() === campus))
        .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime) || a.course.localeCompare(b.course));
      return json(response, 200, { ok: true, verificationRequired: true, events });
    }
    if (request.method === 'POST' && url.pathname === '/v1/events') {
      if (limited(request, response, 'write')) return json(response, 429, { ok: false, error: 'rate_limited' });
      try {
        const body = await readBody(request);
        if (!Array.isArray(body.events) || body.events.length < 1 || body.events.length > MAX_EVENTS_PER_WRITE) {
          return json(response, 400, { ok: false, error: 'events_array_required_max_100' });
        }
        const normalized = body.events.map(normalizeSharedEvent);
        let inserted = 0;
        let updated = 0;
        for (const event of normalized) {
          const key = catalogKey(event);
          const prior = records.get(key);
          if (!prior) {
            records.set(key, event);
            inserted += 1;
          } else if (Date.parse(event.source.fetchedAt) >= Date.parse(prior.source.fetchedAt)) {
            if (JSON.stringify(prior) !== JSON.stringify(event)) updated += 1;
            records.set(key, event);
          }
        }
        await save();
        return json(response, 200, { ok: true, inserted, updated, verificationRequired: true });
      } catch (error) {
        return json(response, error.status || 400, { ok: false, error: error.message || 'invalid_request' });
      }
    }
    return json(response, 404, { ok: false, error: 'not_found' });
  });
  return server;
}

if (require.main === module) {
  const bind = process.env.SECOM_SHARED_SCHEDULE_BIND || '127.0.0.1';
  const port = Number(process.env.PORT || process.env.SECOM_SHARED_SCHEDULE_PORT || 8788);
  const storageFile = path.resolve(process.env.SECOM_SHARED_SCHEDULE_DATA || path.join(__dirname, 'data', 'catalog.json'));
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    process.stderr.write('Invalid shared schedule server port.\\n');
    process.exitCode = 2;
  } else {
    const server = createSharedScheduleServer({ storageFile });
    server.on('error', (error) => { process.stderr.write('Shared schedule service failed: ' + error.message + '\\n'); process.exitCode = 1; });
    server.listen(port, bind, () => process.stdout.write('Secom shared schedule service listening on ' + bind + ':' + port + '\\n'));
  }
}

module.exports = { createSharedScheduleServer, normalizeSharedEvent };

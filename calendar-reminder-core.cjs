'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');

const SCHEMA_VERSION = 1;
const MAX_SCHEDULES = 500;
const MAX_EXCEPTIONS_PER_SCHEDULE = 800;
const MAX_SENT_REMINDERS = 2000;
const REMINDER_INTERVAL_MS = 60_000;

function cleanText(value, maxLength) {
  return typeof value === 'string'
    ? value.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLength)
    : '';
}

function isDateKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parts = value.split('-').map(Number);
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  return date.getFullYear() === parts[0] && date.getMonth() === parts[1] - 1 && date.getDate() === parts[2];
}

function isTimeKey(value) {
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return false;
  return true;
}

function dateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return year + '-' + month + '-' + day;
}

function addCalendarDays(value, amount) {
  if (!isDateKey(value) || !Number.isInteger(amount)) throw new TypeError('A valid calendar date and whole-day offset are required.');
  const [year, month, day] = value.split('-').map(Number);
  const result = new Date(Date.UTC(year, month - 1, day + amount, 12));
  return result.getUTCFullYear() + '-' + String(result.getUTCMonth() + 1).padStart(2, '0') + '-' + String(result.getUTCDate()).padStart(2, '0');
}

function weekdayOf(value) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day).getDay();
}

function localTimestamp(date, time) {
  if (!isDateKey(date) || !isTimeKey(time)) return null;
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  const value = new Date(year, month - 1, day, hour, minute, 0, 0);
  if (dateKey(value) !== date || value.getHours() !== hour || value.getMinutes() !== minute) return null;
  return value.getTime();
}

function normalizedException(sourceDate, raw) {
  if (!isDateKey(sourceDate) || !raw || typeof raw !== 'object') throw new TypeError('An exception needs a valid occurrence date.');
  const type = raw.type === 'skip' ? 'skip' : raw.type === 'move' ? 'move' : '';
  if (!type) throw new TypeError('Exception type must be skip or move.');
  if (type === 'skip') return { type: 'skip' };
  const date = raw.date == null || raw.date === '' ? sourceDate : String(raw.date);
  const time = raw.time == null || raw.time === '' ? null : String(raw.time);
  if (!isDateKey(date) || (time !== null && !isTimeKey(time))) throw new TypeError('A moved occurrence needs a valid local date and time.');
  const result = { type: 'move', date };
  if (time) result.time = time;
  const title = cleanText(raw.title, 120);
  const location = cleanText(raw.location, 160);
  if (title) result.title = title;
  if (location) result.location = location;
  return result;
}

function normalizeSchedule(raw, options = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new TypeError('A class schedule record is required.');
  const title = cleanText(raw.title, 120);
  const startDate = String(raw.startDate || '');
  const startTime = String(raw.startTime || '');
  if (!title) throw new TypeError('Class title is required.');
  if (!isDateKey(startDate)) throw new TypeError('Start date must be a valid local date.');
  if (!isTimeKey(startTime)) throw new TypeError('Start time must use HH:mm.');
  const recurrence = raw.recurrence === 'weekly' ? 'weekly' : raw.recurrence === 'once' || !raw.recurrence ? 'once' : '';
  if (!recurrence) throw new TypeError('Recurrence must be once or weekly.');
  const endDate = raw.endDate == null || raw.endDate === '' ? '' : String(raw.endDate);
  if (endDate && (!isDateKey(endDate) || endDate < startDate)) throw new TypeError('End date must be on or after the start date.');
  let weekdays = Array.isArray(raw.weekdays) ? [...new Set(raw.weekdays.map(Number).filter((day) => Number.isInteger(day) && day >= 0 && day <= 6))].sort() : [];
  if (recurrence === 'weekly' && weekdays.length === 0) weekdays = [weekdayOf(startDate)];
  if (recurrence === 'once') weekdays = [];
  const durationMinutes = Number(raw.durationMinutes == null ? 60 : raw.durationMinutes);
  if (!Number.isInteger(durationMinutes) || durationMinutes < 10 || durationMinutes > 600) throw new TypeError('Class duration must be between 10 and 600 minutes.');
  const id = cleanText(raw.id, 80) || (options.idFactory || crypto.randomUUID)();
  const exceptionsSource = raw.exceptions && typeof raw.exceptions === 'object' && !Array.isArray(raw.exceptions) ? raw.exceptions : {};
  const exceptionEntries = Object.entries(exceptionsSource);
  if (exceptionEntries.length > MAX_EXCEPTIONS_PER_SCHEDULE) throw new TypeError('Too many schedule exceptions.');
  const exceptions = {};
  for (const [date, exception] of exceptionEntries) exceptions[date] = normalizedException(date, exception);
  let source = null;
  if (raw.source && typeof raw.source === 'object' && !Array.isArray(raw.source)) {
    const sourceUrl = cleanText(raw.source.url, 2048);
    if (sourceUrl) {
      let parsedSource;
      try { parsedSource = new URL(sourceUrl); } catch { throw new TypeError('Schedule source URL must be a valid HTTPS URL.'); }
      if (parsedSource.protocol !== 'https:' || parsedSource.username || parsedSource.password) throw new TypeError('Schedule source URL must use HTTPS without embedded credentials.');
      const sourceHash = cleanText(raw.source.hash, 64);
      if (sourceHash && !/^[a-f0-9]{64}$/i.test(sourceHash)) throw new TypeError('Schedule source hash must be a SHA-256 value.');
      source = {
        kind: cleanText(raw.source.kind, 40),
        eventKey: cleanText(raw.source.eventKey, 128),
        schoolId: cleanText(raw.source.schoolId, 100),
        schoolName: cleanText(raw.source.schoolName, 120),
        campus: cleanText(raw.source.campus, 100),
        term: cleanText(raw.source.term, 20),
        courseCode: cleanText(raw.source.courseCode, 40),
        section: cleanText(raw.source.section, 40),
        url: parsedSource.href,
        hash: sourceHash,
        fetchedAt: cleanText(raw.source.fetchedAt, 40),
        durationEstimated: raw.source.durationEstimated === true,
      };
    }
  }
  return {
    id,
    title,
    instructor: cleanText(raw.instructor, 100),
    location: cleanText(raw.location, 160),
    startDate,
    startTime,
    durationMinutes,
    recurrence,
    weekdays,
    endDate,
    exceptions,
    source,
    createdAt: cleanText(raw.createdAt, 40) || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

function createEmptyStore() {
  return { schemaVersion: SCHEMA_VERSION, schedules: [], sentReminderKeys: [] };
}

function normalizeStore(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw.schemaVersion !== SCHEMA_VERSION || !Array.isArray(raw.schedules)) {
    throw new Error('Class calendar data has an unsupported or invalid format. The original data was preserved.');
  }
  if (raw.schedules.length > MAX_SCHEDULES) throw new Error('Class calendar contains too many schedules. The original data was preserved.');
  const schedules = raw.schedules.map((item) => normalizeSchedule(item));
  const ids = new Set();
  for (const schedule of schedules) {
    if (ids.has(schedule.id)) throw new Error('Class calendar contains duplicate schedule IDs. The original data was preserved.');
    ids.add(schedule.id);
  }
  const sentReminderKeys = Array.isArray(raw.sentReminderKeys)
    ? [...new Set(raw.sentReminderKeys.filter((item) => typeof item === 'string' && item.length <= 160))].slice(-MAX_SENT_REMINDERS)
    : [];
  return { schemaVersion: SCHEMA_VERSION, schedules, sentReminderKeys };
}

function scheduleOccursOn(schedule, baseDate) {
  if (baseDate < schedule.startDate || (schedule.endDate && baseDate > schedule.endDate)) return false;
  if (schedule.recurrence === 'once') return baseDate === schedule.startDate;
  return schedule.weekdays.includes(weekdayOf(baseDate));
}

function buildOccurrence(schedule, baseDate) {
  if (!scheduleOccursOn(schedule, baseDate)) return null;
  const exception = schedule.exceptions[baseDate] || null;
  if (exception?.type === 'skip') return null;
  const effectiveDate = exception?.type === 'move' ? exception.date : baseDate;
  const effectiveTime = exception?.type === 'move' && exception.time ? exception.time : schedule.startTime;
  const startsAtMs = localTimestamp(effectiveDate, effectiveTime);
  const reminderAtMs = localTimestamp(addCalendarDays(effectiveDate, -1), effectiveTime);
  if (startsAtMs === null || reminderAtMs === null) return null;
  return {
    occurrenceKey: schedule.id + '@' + baseDate,
    scheduleId: schedule.id,
    baseDate,
    date: effectiveDate,
    time: effectiveTime,
    title: exception?.type === 'move' && exception.title ? exception.title : schedule.title,
    instructor: schedule.instructor,
    location: exception?.type === 'move' && exception.location ? exception.location : schedule.location,
    durationMinutes: schedule.durationMinutes,
    exceptionType: exception?.type || null,
    source: schedule.source || null,
    startAt: new Date(startsAtMs).toISOString(),
    reminderAt: new Date(reminderAtMs).toISOString(),
  };
}

function getOccurrences(schedules, fromDate, toDate) {
  if (!isDateKey(fromDate) || !isDateKey(toDate) || fromDate > toDate) throw new TypeError('A valid calendar date range is required.');
  const [fromYear, fromMonth, fromDay] = fromDate.split('-').map(Number);
  const [toYear, toMonth, toDay] = toDate.split('-').map(Number);
  const span = Math.round((Date.UTC(toYear, toMonth - 1, toDay, 12) - Date.UTC(fromYear, fromMonth - 1, fromDay, 12)) / 86_400_000);
  if (span > 366) throw new RangeError('Calendar range cannot exceed 367 days.');
  const out = [];
  const seen = new Set();
  for (const schedule of schedules) {
    let cursor = fromDate;
    while (cursor <= toDate) {
      const occurrence = buildOccurrence(schedule, cursor);
      if (occurrence && occurrence.date >= fromDate && occurrence.date <= toDate) {
        out.push(occurrence);
        seen.add(occurrence.occurrenceKey);
      }
      cursor = addCalendarDays(cursor, 1);
    }
    for (const [baseDate, exception] of Object.entries(schedule.exceptions)) {
      if (exception.type !== 'move' || exception.date < fromDate || exception.date > toDate || (baseDate >= fromDate && baseDate <= toDate)) continue;
      const occurrence = buildOccurrence(schedule, baseDate);
      if (occurrence && !seen.has(occurrence.occurrenceKey)) {
        out.push(occurrence);
        seen.add(occurrence.occurrenceKey);
      }
    }
  }
  return out.sort((left, right) => left.startAt.localeCompare(right.startAt) || left.occurrenceKey.localeCompare(right.occurrenceKey));
}

class ClassCalendarService {
  constructor({ filePath, notify = async () => false, now = () => Date.now(), intervalMs = REMINDER_INTERVAL_MS } = {}) {
    if (typeof filePath !== 'string' || !path.isAbsolute(filePath)) throw new TypeError('An absolute class calendar data path is required.');
    if (typeof notify !== 'function' || typeof now !== 'function') throw new TypeError('notify and now must be functions.');
    this.filePath = filePath;
    this.notify = notify;
    this.now = now;
    this.intervalMs = Number.isInteger(intervalMs) && intervalMs >= 1000 ? intervalMs : REMINDER_INTERVAL_MS;
    this.store = null;
    this.loadError = null;
    this.timer = null;
    this.polling = false;
  }

  async load() {
    if (this.store) return this.snapshot();
    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      this.store = normalizeStore(JSON.parse(raw));
    } catch (error) {
      if (error?.code !== 'ENOENT') {
        this.loadError = error;
        throw error;
      }
      this.store = createEmptyStore();
    }
    return this.snapshot();
  }

  assertReady() {
    if (this.loadError) throw new Error('Class calendar could not load its saved data; no changes were written. ' + this.loadError.message);
    if (!this.store) throw new Error('Class calendar service is not loaded.');
  }

  snapshot() {
    this.assertReady();
    return JSON.parse(JSON.stringify(this.store));
  }

  async save() {
    this.assertReady();
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    const tempPath = this.filePath + '.' + process.pid + '.' + crypto.randomUUID() + '.tmp';
    const bytes = JSON.stringify(this.store, null, 2);
    try {
      await fs.writeFile(tempPath, bytes, { encoding: 'utf8', flag: 'wx' });
      await fs.rename(tempPath, this.filePath);
    } catch (error) {
      try { await fs.unlink(tempPath); } catch {}
      throw error;
    }
  }

  async mutate(nextStore) {
    this.assertReady();
    const previous = this.store;
    this.store = nextStore;
    try {
      await this.save();
      return this.snapshot();
    } catch (error) {
      this.store = previous;
      throw error;
    }
  }

  async upsertSchedule(raw) {
    await this.load();
    this.assertReady();
    const schedule = normalizeSchedule(raw);
    const index = this.store.schedules.findIndex((item) => item.id === schedule.id);
    if (index < 0 && this.store.schedules.length >= MAX_SCHEDULES) throw new Error('Class calendar is full.');
    const schedules = [...this.store.schedules];
    if (index < 0) schedules.push(schedule);
    else schedules[index] = { ...schedule, createdAt: schedules[index].createdAt };
    return this.mutate({ ...this.store, schedules });
  }

  async deleteSchedule(id) {
    await this.load();
    this.assertReady();
    const scheduleId = cleanText(id, 80);
    const schedules = this.store.schedules.filter((item) => item.id !== scheduleId);
    if (schedules.length === this.store.schedules.length) return this.snapshot();
    const sentReminderKeys = this.store.sentReminderKeys.filter((key) => !key.startsWith(scheduleId + '@'));
    return this.mutate({ ...this.store, schedules, sentReminderKeys });
  }

  async setException(scheduleId, occurrenceDate, rawException) {
    await this.load();
    this.assertReady();
    const id = cleanText(scheduleId, 80);
    const schedule = this.store.schedules.find((item) => item.id === id);
    if (!schedule) throw new Error('Class schedule was not found.');
    if (!scheduleOccursOn(schedule, occurrenceDate)) throw new Error('An exception can only be set on a scheduled occurrence.');
    const exception = normalizedException(occurrenceDate, rawException);
    const next = { ...schedule, exceptions: { ...schedule.exceptions, [occurrenceDate]: exception }, updatedAt: new Date().toISOString() };
    const schedules = this.store.schedules.map((item) => item.id === id ? next : item);
    return this.mutate({ ...this.store, schedules });
  }

  async clearException(scheduleId, occurrenceDate) {
    await this.load();
    this.assertReady();
    const id = cleanText(scheduleId, 80);
    const schedule = this.store.schedules.find((item) => item.id === id);
    if (!schedule) throw new Error('Class schedule was not found.');
    const exceptions = { ...schedule.exceptions };
    delete exceptions[occurrenceDate];
    const schedules = this.store.schedules.map((item) => item.id === id ? { ...item, exceptions, updatedAt: new Date().toISOString() } : item);
    return this.mutate({ ...this.store, schedules });
  }

  async getOccurrences(fromDate, toDate) {
    await this.load();
    this.assertReady();
    return getOccurrences(this.store.schedules, fromDate, toDate);
  }

  async pollReminders() {
    if (this.polling) return { sent: 0, busy: true };
    this.polling = true;
    try {
      await this.load();
      this.assertReady();
      const nowMs = this.now();
      const today = dateKey(new Date(nowMs));
      const through = addCalendarDays(today, 2);
      const occurrences = getOccurrences(this.store.schedules, today, through);
      let sent = 0;
      for (const occurrence of occurrences) {
        if (Date.parse(occurrence.reminderAt) > nowMs || Date.parse(occurrence.startAt) <= nowMs) continue;
        if (this.store.sentReminderKeys.includes(occurrence.occurrenceKey)) continue;
        const result = await this.notify({
          title: '수업 알림 · 하루 전',
          body: occurrence.title + ' · ' + occurrence.date + ' ' + occurrence.time + (occurrence.location ? ' · ' + occurrence.location : ''),
          occurrenceKey: occurrence.occurrenceKey,
        });
        if (result !== true) continue;
        this.store = {
          ...this.store,
          sentReminderKeys: [...this.store.sentReminderKeys, occurrence.occurrenceKey].slice(-MAX_SENT_REMINDERS),
        };
        await this.save();
        sent += 1;
      }
      return { sent };
    } finally {
      this.polling = false;
    }
  }

  start() {
    if (this.timer) return;
    void this.pollReminders().catch(() => {});
    this.timer = setInterval(() => { void this.pollReminders().catch(() => {}); }, this.intervalMs);
    this.timer.unref?.();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}

function createClassCalendarService(options) {
  return new ClassCalendarService(options);
}

module.exports = {
  SCHEMA_VERSION,
  MAX_SCHEDULES,
  MAX_EXCEPTIONS_PER_SCHEDULE,
  REMINDER_INTERVAL_MS,
  ClassCalendarService,
  addCalendarDays,
  createClassCalendarService,
  createEmptyStore,
  dateKey,
  getOccurrences,
  isDateKey,
  isTimeKey,
  localTimestamp,
  normalizeSchedule,
  normalizeStore,
  weekdayOf,
};
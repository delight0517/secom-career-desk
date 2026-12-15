'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const {
  createClassCalendarService,
  getOccurrences,
  localTimestamp,
  normalizeSchedule,
} = require('../calendar-reminder-core.cjs');

test('one-off schedules expose a local-time reminder one calendar day before', () => {
  const schedule = normalizeSchedule({
    id: 'exam-one',
    title: 'Chemistry exam',
    location: 'A101',
    startDate: '2026-12-12',
    startTime: '13:30',
    recurrence: 'once',
  });
  const [event] = getOccurrences([schedule], '2026-12-11', '2026-12-12');
  assert.equal(event.date, '2026-12-12');
  assert.equal(event.reminderAt, new Date(localTimestamp('2026-12-11', '13:30')).toISOString());
  assert.equal(event.location, 'A101');
});

test('weekly schedule exceptions skip or move only the selected occurrence', () => {
  const schedule = normalizeSchedule({
    id: 'weekly-class',
    title: 'Biology',
    startDate: '2026-12-01',
    startTime: '10:00',
    recurrence: 'weekly',
    weekdays: [2],
    exceptions: {
      '2026-12-08': { type: 'skip' },
      '2026-12-15': { type: 'move', date: '2026-12-16', time: '11:30', location: 'B205' },
    },
  });
  const occurrences = getOccurrences([schedule], '2026-12-08', '2026-12-16');
  assert.equal(occurrences.some((event) => event.baseDate === '2026-12-08'), false);
  const moved = occurrences.find((event) => event.baseDate === '2026-12-15');
  assert.equal(moved.date, '2026-12-16');
  assert.equal(moved.time, '11:30');
  assert.equal(moved.location, 'B205');
});

test('date range validation handles month rollover and the maximum span', () => {
  assert.doesNotThrow(() => getOccurrences([], '2026-01-31', '2026-02-01'));
  assert.doesNotThrow(() => getOccurrences([], '2026-01-01', '2027-01-02'));
  assert.throws(() => getOccurrences([], '2026-01-01', '2027-01-03'), /cannot exceed/);
  assert.throws(() => getOccurrences([], '2026-02-02', '2026-02-01'), /date range/);
});

test('schedule persistence survives reload and supports deletion', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'secom-calendar-test-'));
  const filePath = path.join(root, 'calendar.json');
  try {
    const first = createClassCalendarService({ filePath, notify: async () => false });
    await first.load();
    await first.upsertSchedule({
      id: 'persisted',
      title: 'Exam',
      startDate: '2026-12-12',
      startTime: '09:00',
      recurrence: 'once',
    });
    const reloaded = createClassCalendarService({ filePath, notify: async () => false });
    assert.equal((await reloaded.load()).schedules[0].id, 'persisted');
    await reloaded.deleteSchedule('persisted');
    assert.equal((await reloaded.load()).schedules.length, 0);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('one-day reminders dispatch once and persist duplicate suppression', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'secom-calendar-reminder-test-'));
  const filePath = path.join(root, 'calendar.json');
  const now = localTimestamp('2026-12-03', '10:00');
  const notifications = [];
  try {
    const service = createClassCalendarService({
      filePath,
      now: () => now,
      notify: async (value) => { notifications.push(value); return true; },
    });
    await service.load();
    await service.upsertSchedule({
      id: 'tomorrow-exam',
      title: 'Chemistry exam',
      location: 'A101',
      startDate: '2026-12-04',
      startTime: '10:00',
      recurrence: 'once',
    });
    assert.deepEqual(await service.pollReminders(), { sent: 1 });
    assert.deepEqual(await service.pollReminders(), { sent: 0 });
    assert.equal(notifications.length, 1);
    assert.match(notifications[0].body, /2026-12-04 10:00.*A101/);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

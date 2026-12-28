'use strict';
// 알바 근무 기록·일정·가능 시간·예상 알바비. 대화창(ChatGPT, Claude)에서 말로 씁니다. 삭제는 없고 '취소'로 남깁니다.
const crypto = require('node:crypto');
const { parse, DAYS } = require('../../web/shift-core.js');

const STATES = ['예정', '근무함', '취소'];
const str = (description, extra = {}) => ({ type: 'string', description, ...extra });
const DATE = str('YYYY-MM-DD', { pattern: '^\\d{4}-\\d{2}-\\d{2}$' });
const TIME = str('HH:MM (24시간)', { pattern: '^([01]\\d|2[0-3]):[0-5]\\d$' });
const tool = (name, title, description, properties, required, readOnly) => ({
  name, title, description,
  inputSchema: { type: 'object', properties, ...(required ? { required } : {}), additionalProperties: false },
  annotations: { readOnlyHint: readOnly, destructiveHint: false, openWorldHint: false },
});

const SHIFT_TOOLS = [
  tool('add_shift', '근무 기록 추가·수정', '알바 근무 하루를 남깁니다. id를 주면 그 기록만 고칩니다(잘못 넣었으면 state="취소"). 시급을 빼면 같은 가게의 최근 시급을 씁니다. 사용자가 말하지 않은 값은 지어내지 마세요.', {
    id: str('고칠 기록 id'), date: DATE, start: TIME, end: { ...TIME, description: '끝 시각 HH:MM. 시작보다 이르면 다음 날' },
    company: str('가게 이름'), breakMinutes: { type: 'integer', minimum: 0, maximum: 720, description: '무급 휴게(분)' },
    hourlyWage: { type: 'integer', minimum: 0, maximum: 1000000, description: '시급(원)' },
    state: str('상태', { enum: STATES }), note: str('메모'),
  }, null, false),
  tool('list_shifts', '알바 일정 보기', '기간의 근무 일정과 기록을 봅니다. 기간을 빼면 이번 주(월~일)입니다.', { from: DATE, to: DATE }, null, true),
  tool('estimate_pay', '예상 알바비', '한 달 근무로 예상 알바비를 계산합니다(세전, 주휴·야간·연장 수당 제외).', { month: str('YYYY-MM. 빼면 이번 달', { pattern: '^\\d{4}-(0[1-9]|1[0-2])$' }) }, null, true),
  tool('set_available_hours', '일할 수 있는 시간 정리', '일할 수 있는 시간을 저장합니다(전체를 이 값으로 바꿈). 예: "월수 18:00~22:00, 주말 10:00~18:00"', { text: str('일할 수 있는 시간') }, ['text'], false),
  tool('get_available_hours', '일할 수 있는 시간 보기', '저장한 일할 수 있는 시간을 봅니다.', {}, null, true),
];

const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || '') && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v);
const addDays = (iso, days) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };
const weekday = (iso) => (new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7; // 월=0
const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const paidMinutes = (s) => Math.max(0, ((toMin(s.end) - toMin(s.start) + 1440) % 1440) - (s.breakMinutes || 0));
const hours = (min) => Math.round(min / 6) / 10;

function createShiftHandlers(store, userId, today, actor) {
  const all = () => store.list(userId, 'shift').map((r) => ({ ...r.data, id: r.id }))
    .sort((a, b) => `${a.date}${a.start}`.localeCompare(`${b.date}${b.start}`));
  const show = (s) => ({ ...s, day: DAYS[weekday(s.date)], hours: hours(paidMinutes(s)) });

  return {
    add_shift({ id, ...args }) {
      let prev = null;
      if (id) {
        const rec = store.get(userId, 'shift', id);
        if (!rec) throw new Error(`id가 ${id}인 근무 기록을 찾지 못했습니다.`);
        prev = rec.data;
      }
      const s = { company: '', breakMinutes: 0, hourlyWage: null, note: '', ...prev };
      for (const k of ['date', 'start', 'end', 'company', 'breakMinutes', 'hourlyWage', 'state', 'note']) if (args[k] !== undefined) s[k] = args[k];
      if (!isDate(s.date) || !s.start || !s.end) throw new Error('date(YYYY-MM-DD), start, end(HH:MM)가 필요합니다.');
      if (s.start === s.end) throw new Error('시작과 끝 시각이 같습니다.');
      s.company = String(s.company).trim().slice(0, 120);
      s.note = String(s.note).slice(0, 500);
      if (s.hourlyWage === null) s.hourlyWage = all().filter((x) => x.company === s.company && x.hourlyWage !== null).pop()?.hourlyWage ?? null;
      // 상태를 정하지 않으면 지난 날짜는 '근무함', 오늘부터는 '예정'.
      if (!args.state && (!prev || args.date)) s.state = s.date < today() ? '근무함' : '예정';
      const shiftId = id || `shift_${crypto.randomUUID()}`;
      if (!id) {
        const same = all().find((x) => x.date === s.date && x.start === s.start && x.end === s.end && x.company === s.company && x.state !== '취소');
        if (same) return { created: false, duplicate: true, shift: show(same) };
      }
      store.put(userId, 'shift', shiftId, s, actor);
      return { created: !id, shift: show({ ...s, id: shiftId }) };
    },
    list_shifts({ from, to } = {}) {
      const t = today();
      const start = from || addDays(t, -weekday(t));
      const end = to || addDays(start, 6);
      if (!isDate(start) || !isDate(end) || start > end) throw new Error('기간을 확인해 주세요.');
      const shifts = all().filter((s) => s.state !== '취소' && s.date >= start && s.date <= end).map(show);
      return { today: t, from: start, to: end, shifts, totalHours: hours(shifts.reduce((n, s) => n + paidMinutes(s), 0)) };
    },
    estimate_pay({ month } = {}) {
      const m = month || today().slice(0, 7);
      const live = all().filter((s) => s.state !== '취소');
      const shifts = live.filter((s) => s.date.startsWith(m));
      const sum = (list) => list.reduce((n, s) => n + (s.hourlyWage === null ? 0 : (paidMinutes(s) * s.hourlyWage) / 60), 0);
      // 주 15시간 이상이면 주휴수당이 더 붙을 수 있어 알려만 줍니다.
      const weeks = {};
      for (const s of live) { const mon = addDays(s.date, -weekday(s.date)); weeks[mon] = (weeks[mon] || 0) + paidMinutes(s); }
      const inMonth = new Set(shifts.map((s) => addDays(s.date, -weekday(s.date))));
      return {
        month: m, count: shifts.length, totalHours: hours(shifts.reduce((n, s) => n + paidMinutes(s), 0)),
        worked: Math.round(sum(shifts.filter((s) => s.state === '근무함'))), planned: Math.round(sum(shifts.filter((s) => s.state === '예정'))),
        total: Math.round(sum(shifts)),
        missingWage: shifts.filter((s) => s.hourlyWage === null).map(show),
        weeksOver15h: [...inMonth].sort().filter((w) => weeks[w] >= 900),
        note: '세전 금액입니다. 주휴·야간·연장 수당과 세금은 넣지 않았습니다. weeksOver15h의 주는 조건에 따라 주휴수당이 더 붙을 수 있습니다.',
      };
    },
    set_available_hours({ text }) {
      const value = String(text || '').trim().slice(0, 1000);
      if (!value) throw new Error('일할 수 있는 시간이 비어 있습니다.');
      const slots = []; const unread = [];
      for (const part of value.split(/[,;\n\/]+(?=\s*[월화수목금토일평주])/).map((x) => x.trim()).filter(Boolean)) {
        const p = parse(part);
        if (p.days.length && p.start && p.end) slots.push({ days: p.days.map((d) => DAYS[d]), start: p.start, end: p.end });
        else unread.push(part);
      }
      store.put(userId, 'availability', 'main', { text: value, slots }, actor);
      return { text: value, slots, unread };
    },
    get_available_hours() {
      const rec = store.get(userId, 'availability', 'main');
      return rec ? { text: rec.data.text, slots: rec.data.slots } : { text: '', slots: [] };
    },
  };
}

module.exports = { SHIFT_TOOLS, createShiftHandlers };

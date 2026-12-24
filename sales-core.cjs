// Outreach tracker: one business at a time, the person presses 전화/문자. Nothing is dialed or sent by the app.
// Rules enforced here (정보통신망법 제50조): no ad message without recorded consent, no contact 21:00–08:00 KST,
// and a refused number stays blocked.
const fs = require('node:fs');
const path = require('node:path');

const STAGES = ['후보', '통화함', '동의받음', '링크 보냄', '설치', '거래', '거절'];
const DAILY_LIMIT = 20;

const clean = (value, max = 300) => String(value ?? '').trim().slice(0, max);
const digits = (value) => String(value || '').replace(/\D/g, '').replace(/^82/, '0');
const day = (now) => new Date(now + 9 * 3600000).toISOString().slice(0, 10);
const isNight = (now) => { const h = new Date(now + 9 * 3600000).getUTCHours(); return h >= 21 || h < 8; };
const blankState = () => ({ sender: { name: '', phone: '' }, leads: [], blocked: [] });

function load(file) {
  if (!fs.existsSync(file)) return blankState();
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(data?.leads) || !Array.isArray(data?.blocked)) throw new Error('sales file is broken');
  return { ...blankState(), ...data };
}

function save(file, state) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(`${file}.tmp`, file);
  return state;
}

function setSender(state, { name, phone } = {}) {
  return { ...state, sender: { name: clean(name, 60), phone: clean(phone, 30) } };
}

// Leads are typed in one by one. A public source is required so it can be told to the person on the call.
function addLead(state, input = {}, now = Date.now()) {
  const lead = {
    name: clean(input.name, 80), phone: clean(input.phone, 30), source: clean(input.source, 200),
    app: clean(input.app, 120), why: clean(input.why), link: clean(input.link, 500),
  };
  const number = digits(lead.phone);
  if (!lead.name || !lead.app) throw new Error('상호와 앱 이름을 적어 주세요.');
  if (number.length < 8 || number.length > 12) throw new Error('전화번호를 확인해 주세요.');
  if (!lead.source) throw new Error('번호를 어디서 봤는지 적어 주세요.');
  if (lead.link && !/^https:\/\/\S+$/.test(lead.link)) throw new Error('설치 링크는 https 주소여야 해요.');
  if (state.blocked.includes(number)) throw new Error('수신거부한 번호라 추가할 수 없어요.');
  if (state.leads.some((l) => digits(l.phone) === number)) throw new Error('이미 있는 번호예요.');
  return { ...state, leads: [...state.leads, { id: `lead-${now}-${state.leads.length}`, ...lead, stage: '후보', history: [] }] };
}

function script(state, lead) {
  const who = state.sender.name || '[내 이름]';
  return [
    `안녕하세요, ${who}입니다. ${lead.source}에서 번호를 보고 연락드렸어요. 30초만 괜찮으실까요?`,
    `${lead.app}을 만들었는데${lead.why ? `, ${lead.why} 때문에 도움이 될 것 같아서요.` : ' 도움이 될지 여쭤보고 싶어서요.'}`,
    '지금 이 일은 어떻게 하고 계세요? 가장 번거로운 점이 뭔가요?',
    '괜찮으시면 설치 링크를 문자로 보내드려도 될까요? (동의하시면 “동의” 기록)',
    '원치 않으시면 말씀해 주세요. 다시 연락드리지 않겠습니다.',
  ].join('\n');
}

function message(state, lead) {
  return `(광고) ${state.sender.name} · ${lead.app}\n통화로 말씀드린 안내입니다.${lead.link ? `\n설치: ${lead.link}` : ''}\n수신거부: ${state.sender.phone}로 '거부' 회신(무료)`;
}

// Returns null when the contact is allowed, otherwise the reason to show.
function blockedReason(state, lead, way, now = Date.now()) {
  if (!state.sender.name || !state.sender.phone) return '보내는 사람 이름과 연락처를 먼저 저장해 주세요.';
  if (state.blocked.includes(digits(lead.phone)) || lead.stage === '거절') return '수신거부한 곳이라 연락할 수 없어요.';
  if (isNight(now)) return '밤 9시부터 아침 8시까지는 연락하지 않아요.';
  if (way === 'sms' && !lead.consentAt) return '문자 광고는 동의를 받은 뒤에만 보낼 수 있어요.';
  const today = state.leads.flatMap((l) => l.history).filter((h) => h.opened && day(Date.parse(h.at)) === day(now)).length;
  if (today >= DAILY_LIMIT) return `하루 연락은 ${DAILY_LIMIT}건까지예요.`;
  return null;
}

function contact(state, id, way, now = Date.now()) {
  const lead = state.leads.find((l) => l.id === id);
  if (!lead || !['call', 'sms'].includes(way)) throw new Error('연락할 곳을 찾지 못했어요.');
  const reason = blockedReason(state, lead, way, now);
  if (reason) throw new Error(reason);
  const number = digits(lead.phone);
  const text = way === 'sms' ? message(state, lead) : script(state, lead);
  const url = way === 'sms' ? `sms:${number}?body=${encodeURIComponent(text)}` : `tel:${number}`;
  const leads = state.leads.map((l) => (l.id === id ? { ...l, history: [...l.history, { at: new Date(now).toISOString(), what: way, opened: true }] } : l));
  return { state: { ...state, leads }, url, text };
}

function mark(state, id, { stage, memo, nextAt, consentHow } = {}, now = Date.now()) {
  const lead = state.leads.find((l) => l.id === id);
  if (!lead) throw new Error('연락할 곳을 찾지 못했어요.');
  if (stage && !STAGES.includes(stage)) throw new Error('단계를 확인해 주세요.');
  if (lead.stage === '거절' && stage && stage !== '거절') throw new Error('수신거부한 곳은 단계를 바꿀 수 없어요.');
  if (stage === '동의받음' && !clean(consentHow)) throw new Error('동의를 어떻게 받았는지 적어 주세요.');
  if (stage === '링크 보냄' && !lead.consentAt) throw new Error('동의 기록이 먼저 필요해요.');
  const at = new Date(now).toISOString();
  const next = {
    ...lead,
    stage: stage || lead.stage,
    ...(stage === '동의받음' ? { consentAt: at, consentHow: clean(consentHow) } : {}),
    ...(stage === '거절' ? { consentAt: undefined, nextAt: undefined } : {}),
    ...(nextAt !== undefined && stage !== '거절' ? { nextAt: clean(nextAt, 20) } : {}),
    history: [...lead.history, { at, what: stage || '메모', memo: clean(memo, 500) }],
  };
  return {
    ...state,
    blocked: stage === '거절' ? [...new Set([...state.blocked, digits(lead.phone)])] : state.blocked,
    leads: state.leads.map((l) => (l.id === id ? next : l)),
  };
}

// 연락 → 응답 → 설치 → 거래, counted from what actually happened to each lead.
function stats(state) {
  const reached = (l, names) => l.history.some((h) => names.includes(h.what));
  return {
    leads: state.leads.length,
    contacted: state.leads.filter((l) => l.history.some((h) => h.opened)).length,
    answered: state.leads.filter((l) => reached(l, ['통화함', '동의받음', '설치', '거래', '거절'])).length,
    installed: state.leads.filter((l) => reached(l, ['설치', '거래'])).length,
    paid: state.leads.filter((l) => reached(l, ['거래'])).length,
  };
}

const view = (state) => ({ sender: state.sender, stages: STAGES, stats: stats(state), leads: state.leads.map((l) => ({ ...l, script: script(state, l) })) });

module.exports = { STAGES, load, save, setSender, addLead, script, message, blockedReason, contact, mark, stats, view };

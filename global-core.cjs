// Overseas plan: English drafts for the approval queue, a visit → install → payment log,
// consent records, and public GitHub download counts. No AI calls; nothing is posted or sent.
const fs = require('node:fs');
const path = require('node:path');

const market = require('./assets/global-market.json');

const clean = (value, max = 200) => String(value ?? '').trim().slice(0, max);
const blank = () => ({ results: [], contacts: [], downloads: [], feedback: [] });

function load(file) {
  if (!fs.existsSync(file)) return blank();
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(data?.results) || !Array.isArray(data?.contacts) || !Array.isArray(data?.downloads)) throw new Error('global file is broken');
  return { ...blank(), ...data };
}

function save(file, state) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(`${file}.tmp`, file);
  return state;
}

// One queue draft per app and channel. Only apps whose public README is already in English.
function drafts(data = market) {
  return data.apps.filter((a) => a.readiness === 'ready').flatMap((a) => a.channels.map((channel) => {
    const link = `https://github.com/${a.repo}`;
    return {
      id: `global:${a.id}:${channel}`, kind: 'post', app: a.name, channel,
      text: `${channel === 'showhn' ? 'Show HN: ' : ''}${a.title}\n\n${a.pitch}\n${link}`,
    };
  }));
}

// Measured numbers only. One row per day, app, country and channel.
function record(state, input = {}, now = Date.now(), data = market) {
  const row = { date: new Date(now).toISOString().slice(0, 10), app: clean(input.app, 120), country: clean(input.country, 2).toUpperCase(), channel: clean(input.channel, 40) };
  if (!row.app || !data.countries[row.country] || !data.channels[row.channel]) throw new Error('앱, 나라, 채널을 골라 주세요.');
  for (const key of ['visits', 'installs', 'payments']) {
    const value = input[key] === '' || input[key] == null ? 0 : Number(input[key]);
    if (!Number.isInteger(value) || value < 0) throw new Error('숫자는 0 이상의 정수로 적어 주세요.');
    row[key] = value;
  }
  const same = (r) => ['date', 'app', 'country', 'channel'].every((k) => r[k] === row[k]);
  return { ...state, results: [...state.results.filter((r) => !same(r)), row] };
}

// A contact can only be kept with the proof of how they agreed. Unsubscribed stays unsubscribed.
// The address is an email or an international phone number (+country code).
function addContact(state, input = {}, now = Date.now(), data = market) {
  const raw = clean(input.email || input.address).toLowerCase();
  const phone = raw.startsWith('+') ? `+${raw.replace(/\D/g, '')}` : '';
  const address = phone || raw;
  const contact = { email: address, country: clean(input.country, 2).toUpperCase(), consentHow: clean(input.consentHow), consentAt: new Date(now).toISOString() };
  if (!/^\+\d{8,15}$/.test(address) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) throw new Error('이메일이나 +국가번호로 시작하는 전화번호를 적어 주세요.');
  if (!data.countries[contact.country]) throw new Error('나라를 골라 주세요.');
  if (!contact.consentHow) throw new Error('어떻게 동의받았는지 적어 주세요. 동의가 없으면 저장하지 않아요.');
  if (state.contacts.some((c) => c.email === address)) throw new Error('이미 있는 주소예요(수신거부 포함).');
  return { ...state, contacts: [...state.contacts, contact] };
}

const unsubscribe = (state, email, now = Date.now()) => ({ ...state, contacts: state.contacts.map((c) => (c.email === email ? { ...c, unsubscribedAt: new Date(now).toISOString() } : c)) });

// Script or message text for a consenting contact, in their daytime only. Nothing is dialed or sent.
// 08:00-21:00 is this app's own limit for every country.
function outreachText(state, address, { app = '', sender = '' } = {}, now = Date.now(), data = market) {
  const contact = state.contacts.find((c) => c.email === address);
  if (!contact || !contact.consentAt) throw new Error('동의 기록이 있는 곳만 연락할 수 있어요.');
  if (contact.unsubscribedAt) throw new Error('수신거부한 곳이라 연락할 수 없어요.');
  const who = clean(sender, 80);
  const what = clean(app, 120);
  if (!who || !what) throw new Error('보내는 사람과 앱 이름을 적어 주세요.');
  const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: data.countries[contact.country].timeZone, hour: '2-digit', hourCycle: 'h23' }).format(now));
  if (hour < 8 || hour >= 21) throw new Error('상대 나라가 밤이라 지금은 열지 않아요(현지 08~21시).');
  if (!address.startsWith('+')) return `Subject: ${what} update (advertisement)\n\nHi, this is ${who}. You agreed to hear from me about ${what}.\n[one or two lines about what is new]\n\nTo stop these emails, reply "unsubscribe".\n[your postal address]`;
  return [
    `Call script: Hi, this is ${who}. You agreed to hear from me about ${what}. Is now a good time? If you prefer no more calls, just say so.`,
    `Text: ${who}: news about ${what} you asked for. [one line] Reply STOP to opt out.`,
  ].join('\n\n');
}

// Feedback pasted from Discord or anywhere else, tagged by keywords only (no AI).
const TAGS = [['버그', /bug|crash|error|broken|not work|안 ?돼|안 ?됨|오류|버그|튕/i], ['결제', /pay|price|refund|charge|결제|환불|가격/i], ['요청', /please|wish|would be|feature|add |해 ?주|추가|기능/i]];
const tag = (text) => (TAGS.find(([, pattern]) => pattern.test(text))?.[0]) || '기타';

function addFeedback(state, { app, source, text } = {}, now = Date.now()) {
  const at = new Date(now).toISOString();
  const lines = String(text ?? '').split('\n').map((l) => clean(l, 500)).filter(Boolean).slice(0, 100);
  if (!clean(app, 120) || !lines.length) throw new Error('앱을 고르고 피드백을 붙여넣어 주세요.');
  const seen = new Set(state.feedback.map((f) => `${f.app}|${f.text}`));
  const added = [...new Set(lines)].filter((l) => !seen.has(`${clean(app, 120)}|${l}`)).map((l) => ({ at, app: clean(app, 120), source: clean(source, 60) || '붙여넣기', tag: tag(l), text: l }));
  return { ...state, feedback: [...state.feedback, ...added].slice(-1000) };
}

// Open issues of the public repos, without sign-in. Titles are other people's words: shown, never followed.
async function collectIssues(state, fetchJson, now = Date.now(), data = market) {
  let next = state;
  for (const a of data.apps.filter((x) => x.readiness === 'ready')) {
    try {
      const issues = await fetchJson(`https://api.github.com/repos/${a.repo}/issues?state=open&per_page=50`);
      if (!Array.isArray(issues)) continue;
      const titles = issues.filter((i) => !i.pull_request && i.title).map((i) => `#${i.number} ${i.title}`).join('\n');
      if (titles) next = addFeedback(next, { app: a.name, source: 'GitHub 이슈', text: titles }, now);
    } catch { /* offline or rate limited: try again next run */ }
  }
  return next;
}

// One short local summary a day, instead of asking an AI to look.
function digest(state, now = Date.now()) {
  const since = new Date(now - 24 * 3600000).toISOString();
  const fresh = state.feedback.filter((f) => f.at >= since);
  const date = new Date(now).toISOString().slice(0, 10);
  const installs = state.results.filter((r) => r.date === date).reduce((sum, r) => sum + r.installs, 0);
  return { title: '오늘 정리', body: `새 피드백 ${fresh.length}건(버그 ${fresh.filter((f) => f.tag === '버그').length}) · 오늘 기록한 설치 ${installs}` };
}

// Public release download counts, once a day. No sign-in and no personal data.
async function collectDownloads(state, fetchJson, now = Date.now(), data = market) {
  const date = new Date(now).toISOString().slice(0, 10);
  let downloads = state.downloads;
  for (const a of data.apps.filter((x) => x.readiness === 'ready')) {
    if (downloads.some((d) => d.app === a.name && d.date === date)) continue;
    try {
      const releases = await fetchJson(`https://api.github.com/repos/${a.repo}/releases?per_page=100`);
      if (!Array.isArray(releases)) continue;
      const total = releases.flatMap((r) => r.assets || []).reduce((sum, asset) => sum + (Number(asset.download_count) || 0), 0);
      if (releases.some((r) => r.assets?.length)) downloads = [...downloads, { date, app: a.name, total }];
    } catch { /* offline or rate limited: try again next run */ }
  }
  return { ...state, downloads: downloads.slice(-2000) };
}

function view(state, now = Date.now(), data = market) {
  const localTime = (timeZone) => new Intl.DateTimeFormat('ko-KR', { timeZone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);
  const totals = state.results.reduce((t, r) => ({ visits: t.visits + r.visits, installs: t.installs + r.installs, payments: t.payments + r.payments }), { visits: 0, installs: 0, payments: 0 });
  const latest = {};
  for (const d of state.downloads) latest[d.app] = { ...d, change: latest[d.app] ? d.total - latest[d.app].total : null };
  return {
    countries: Object.entries(data.countries).map(([code, c]) => ({ code, ...c, localTime: localTime(c.timeZone) })),
    channels: data.channels,
    apps: data.apps,
    totals,
    results: state.results.slice(-30).reverse(),
    contacts: state.contacts,
    feedback: state.feedback.slice(-50).reverse(),
    downloads: Object.values(latest),
  };
}

module.exports = { load, save, drafts, record, addContact, unsubscribe, outreachText, addFeedback, collectIssues, digest, collectDownloads, view };

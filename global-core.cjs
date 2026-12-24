// Overseas plan: English drafts for the approval queue, a visit → install → payment log,
// consent records, and public GitHub download counts. No AI calls; nothing is posted or sent.
const fs = require('node:fs');
const path = require('node:path');

const market = require('./assets/global-market.json');

const clean = (value, max = 200) => String(value ?? '').trim().slice(0, max);
const blank = () => ({ results: [], contacts: [], downloads: [] });

function load(file) {
  if (!fs.existsSync(file)) return blank();
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(data?.results) || !Array.isArray(data?.contacts) || !Array.isArray(data?.downloads)) throw new Error('global file is broken');
  return data;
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
function addContact(state, input = {}, now = Date.now(), data = market) {
  const email = clean(input.email).toLowerCase();
  const contact = { email, country: clean(input.country, 2).toUpperCase(), consentHow: clean(input.consentHow), consentAt: new Date(now).toISOString() };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('이메일 주소를 확인해 주세요.');
  if (!data.countries[contact.country]) throw new Error('나라를 골라 주세요.');
  if (!contact.consentHow) throw new Error('어떻게 동의받았는지 적어 주세요. 동의가 없으면 저장하지 않아요.');
  if (state.contacts.some((c) => c.email === email)) throw new Error('이미 있는 주소예요(수신거부 포함).');
  return { ...state, contacts: [...state.contacts, contact] };
}

const unsubscribe = (state, email, now = Date.now()) => ({ ...state, contacts: state.contacts.map((c) => (c.email === email ? { ...c, unsubscribedAt: new Date(now).toISOString() } : c)) });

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
    downloads: Object.values(latest),
  };
}

module.exports = { load, save, drafts, record, addContact, unsubscribe, collectDownloads, view };

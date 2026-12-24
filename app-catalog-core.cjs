// Read-only view of the app catalog that Moasis maintains (~/.moasis/app_catalog.json).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const MAX_BYTES = 2 * 1024 * 1024;

function catalogPath(env = process.env) {
  return env.MOASIS_CATALOG_PATH?.trim() || path.join(env.USERPROFILE || env.HOME || os.homedir(), '.moasis', 'app_catalog.json');
}

const text = (value, max = 300) => (typeof value === 'string' || typeof value === 'number' ? String(value).slice(0, max) : '');
const list = (value) => (Array.isArray(value) ? value.slice(0, 30).map((item) => text(item)).filter(Boolean) : []);

function ageInDays(since, now) {
  const start = Date.parse(since);
  return Number.isNaN(start) ? null : Math.max(0, Math.floor((now - start) / 86400000));
}

function blockedWork(apps) {
  return apps.flatMap((app) => app.blockers.map((blocker) => ({ app: app.name, ...blocker })))
    .sort((a, b) => (b.days ?? 0) - (a.days ?? 0));
}

// Text for the repeating reminder. null means nothing to say (no blockers, or night time).
function blockerReminder(catalog, hour) {
  const blocked = blockedWork(catalog.apps || []);
  if (!blocked.length || hour < 9 || hour >= 22) return null;
  const top = blocked[0];
  return {
    title: `막힌 일 ${blocked.length}개`,
    body: `${top.app}: ${top.what}${top.days ? ` (${top.days}일째)` : ''}${top.nextAction ? ` → ${top.nextAction}` : ''}`,
  };
}

function latestMetric(metrics) {
  const last = Array.isArray(metrics) ? metrics.at(-1) : null;
  if (!last || typeof last !== 'object') return null;
  const number = (value) => (Number.isFinite(value) ? value : null);
  return { date: text(last.date, 20), exposure: number(last.exposure), inquiries: number(last.inquiries), payments: number(last.payments), revenueKrw: number(last.revenueKrw), note: text(last.note) };
}

function toPublicApp(app, now = Date.now()) {
  return {
    id: text(app.id, 80), name: text(app.name, 120), kind: text(app.kind, 40), status: text(app.status, 60),
    visibility: text(app.visibility, 20), summary: text(app.summary), monetization: text(app.monetization),
    nextAction: text(app.nextAction), priority: Number.isInteger(app.priority) ? app.priority : null,
    reusable: list(app.reusable), repos: list(app.repos),
    blockers: (Array.isArray(app.blockers) ? app.blockers.slice(0, 10) : []).filter((b) => b && typeof b === 'object')
      .map((b) => ({ what: text(b.what), since: text(b.since, 20), nextAction: text(b.nextAction), days: ageInDays(b.since, now) })),
    metric: latestMetric(app.metrics),
  };
}

function readAppCatalog(env = process.env) {
  const file = catalogPath(env);
  try {
    if (!fs.existsSync(file)) return { ok: false, path: file, error: '앱 목록 파일이 아직 없습니다.', apps: [] };
    if (fs.statSync(file).size > MAX_BYTES) return { ok: false, path: file, error: '앱 목록 파일이 너무 큽니다.', apps: [] };
    const data = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    if (!Array.isArray(data?.apps)) throw new Error('apps');
    const apps = data.apps.filter((app) => app && typeof app === 'object').map((app) => toPublicApp(app))
      .sort((a, b) => (a.priority ?? 100) - (b.priority ?? 100) || a.name.localeCompare(b.name, 'ko'));
    return { ok: true, path: file, updatedAt: text(data.updatedAt, 40), apps, blocked: blockedWork(apps) };
  } catch {
    return { ok: false, path: file, error: '앱 목록 파일을 읽지 못했습니다. JSON 형식을 확인해 주세요.', apps: [] };
  }
}

// Drafts written by Moasis (scripts/promo.mjs). Secom only shows and copies them; it never posts.
function readDraftFile(env, name, key) {
  const file = path.join(path.dirname(catalogPath(env)), name);
  try {
    if (!fs.existsSync(file) || fs.statSync(file).size > MAX_BYTES) return [];
    const data = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    return (Array.isArray(data?.[key]) ? data[key] : []).slice(0, 200).filter((d) => d && typeof d === 'object')
      .map((d) => ({ id: text(d.id, 160), kind: text(d.kind, 20), app: text(d.app, 120), channel: text(d.channel, 20), target: text(d.target, 500), subject: text(d.subject, 200), status: text(d.status, 20), checked: text(d.checked, 80), text: text(d.text, 2000) }));
  } catch {
    return [];
  }
}

// promo_drafts.json: generated posts. work_inbox.json: replies, mail and site edits drafted by agents.
const readPromoDrafts = (env = process.env) => readDraftFile(env, 'promo_drafts.json', 'drafts');
const readWorkInbox = (env = process.env) => readDraftFile(env, 'work_inbox.json', 'items');

module.exports = { catalogPath, readAppCatalog, readPromoDrafts, readWorkInbox, blockerReminder };

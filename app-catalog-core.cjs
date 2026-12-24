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

function toPublicApp(app) {
  return {
    id: text(app.id, 80), name: text(app.name, 120), kind: text(app.kind, 40), status: text(app.status, 60),
    visibility: text(app.visibility, 20), summary: text(app.summary), monetization: text(app.monetization),
    nextAction: text(app.nextAction), priority: Number.isInteger(app.priority) ? app.priority : null,
    reusable: list(app.reusable), repos: list(app.repos),
  };
}

function readAppCatalog(env = process.env) {
  const file = catalogPath(env);
  try {
    if (!fs.existsSync(file)) return { ok: false, path: file, error: '앱 목록 파일이 아직 없습니다.', apps: [] };
    if (fs.statSync(file).size > MAX_BYTES) return { ok: false, path: file, error: '앱 목록 파일이 너무 큽니다.', apps: [] };
    const data = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    if (!Array.isArray(data?.apps)) throw new Error('apps');
    const apps = data.apps.filter((app) => app && typeof app === 'object').map(toPublicApp)
      .sort((a, b) => (a.priority ?? 100) - (b.priority ?? 100) || a.name.localeCompare(b.name, 'ko'));
    return { ok: true, path: file, updatedAt: text(data.updatedAt, 40), apps };
  } catch {
    return { ok: false, path: file, error: '앱 목록 파일을 읽지 못했습니다. JSON 형식을 확인해 주세요.', apps: [] };
  }
}

module.exports = { catalogPath, readAppCatalog };

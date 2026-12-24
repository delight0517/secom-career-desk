const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { readAppCatalog, blockerReminder } = require('../app-catalog-core.cjs');

test('reads the Moasis catalog, sorts by priority and reports bad files', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'catalog-')), 'app_catalog.json');
  const env = { MOASIS_CATALOG_PATH: file };
  assert.equal(readAppCatalog(env).ok, false);
  fs.writeFileSync(file, JSON.stringify({ apps: [{ id: 'b', name: 'B' }, { id: 'a', name: 'A', priority: 1, secret: 'x' }, null] }));
  const result = readAppCatalog(env);
  assert.deepEqual(result.apps.map((app) => app.id), ['a', 'b']);
  assert.equal('secret' in result.apps[0], false);
  fs.writeFileSync(file, '{oops');
  assert.equal(readAppCatalog(env).ok, false);
});

test('reminds about the oldest blocker in the daytime only', () => {
  const catalog = { apps: [{ name: 'A', blockers: [{ what: 'new', days: 1 }] }, { name: 'B', blockers: [{ what: 'old', days: 9, nextAction: 'call' }] }] };
  assert.equal(blockerReminder(catalog, 10).body, 'B: old (9일째) → call');
  assert.equal(blockerReminder(catalog, 23), null);
  assert.equal(blockerReminder({ apps: [] }, 10), null);
});

'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const promo = require('../web/promo-core.js');
const { check } = require('../promo-rules-core.cjs');
const queue = require('../promo-queue-core.cjs');
const { readWorkInbox } = require('../app-catalog-core.cjs');

const SERVER = path.join(__dirname, '..', 'plugins', 'secom-career-desk', 'server');

test('phone and plugin share one core, and every built-in line passes the pre-post rules', () => {
  assert.equal(fs.readFileSync(path.join(SERVER, 'promo-core.js'), 'utf8'), fs.readFileSync(path.join(__dirname, '..', 'web', 'promo-core.js'), 'utf8'));
  for (const t of promo.TARGETS) for (const line of t.lines) assert.deepEqual(check({ app: t.name, text: `${line}\n${t.url}` }), [], line);
});

test('one draft a day, rotating targets, stops when five are waiting', () => {
  let state = { items: [] };
  for (let day = 1; day <= 8; day++) {
    state = promo.addDaily(state, `2027-01-0${day}`).state;
    assert.equal(promo.addDaily(state, `2027-01-0${day}`).added, null);
  }
  assert.equal(state.items.length, promo.MAX_WAITING);
  assert.deepEqual(state.items.slice(0, 3).map((i) => i.target), ['expo', 'semap', 'alba']);
});

test('plugin server drafts and hands one to the desktop approval queue without posting', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'secom-promo-'));
  const env = { ...process.env, SECOM_PROMO_FILE: path.join(dir, 'promo.json'), MOASIS_CATALOG_PATH: path.join(dir, 'app_catalog.json') };
  const run = (name, args) => {
    const input = `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })}\n`;
    const out = spawnSync(process.execPath, [path.join(SERVER, 'secom-promo-mcp.cjs')], { input, env, encoding: 'utf8' });
    return JSON.parse(out.stdout).result;
  };
  const draft = JSON.parse(run('secom_promo_draft', {}).content[0].text).added;
  assert.equal(run('secom_promo_send_to_app', { ids: [draft.id], channel: 'nowhere' }).isError, true);
  assert.equal(JSON.parse(run('secom_promo_send_to_app', { ids: [draft.id], channel: 'threads' }).content[0].text).posted, false);
  const items = queue.sync([], readWorkInbox(env));
  assert.equal(items.length, 1);
  assert.equal(items[0].state, '승인 대기');
  fs.writeFileSync(path.join(dir, 'work_inbox.json'), 'broken');
  assert.equal(run('secom_promo_send_to_app', { ids: [draft.id], channel: 'daangn' }).isError, true);
  assert.equal(fs.readFileSync(path.join(dir, 'work_inbox.json'), 'utf8'), 'broken');
});

test('devlog uses only real Korean change titles, once', () => {
  const subjects = ['Merge pull request #1', '윈도우 설치 파일을 GitHub에서 빌드 (#22)', 'Fix button'];
  const first = promo.addDevlog({ items: [] }, '2027-01-01', subjects);
  assert.equal(first.added.text.split('\n')[1], '- 윈도우 설치 파일을 GitHub에서 빌드');
  assert.equal(promo.addDevlog(first.state, '2027-01-02', subjects).added, null);
});

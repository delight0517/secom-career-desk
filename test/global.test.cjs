const test = require('node:test');
const assert = require('node:assert/strict');
const global_ = require('../global-core.cjs');
const queue = require('../promo-queue-core.cjs');
const market = require('../assets/global-market.json');

const now = Date.parse('2026-12-24T12:00:00Z');
const blank = () => ({ results: [], contacts: [], downloads: [], feedback: [] });

test('every English draft reaches the approval queue and waits there', () => {
  const drafts = global_.drafts();
  assert.ok(drafts.length);
  const items = queue.sync([], drafts);
  assert.equal(items.length, drafts.length);
  assert.ok(items.every((i) => i.state === '승인 대기'));
  assert.doesNotMatch(JSON.stringify(market), /brainwire|onrender|잠의 바다/i);
});

test('a contact needs consent proof and cannot be re-added after unsubscribing', () => {
  assert.throws(() => global_.addContact(blank(), { email: 'a@b.co', country: 'US' }, now), /동의/);
  let state = global_.addContact(blank(), { email: 'a@b.co', country: 'us', consentHow: 'signup form' }, now);
  state = global_.unsubscribe(state, 'a@b.co', now);
  assert.throws(() => global_.addContact(state, { email: 'A@b.co', country: 'US', consentHow: 'x' }, now), /이미/);
});

test('funnel rows replace the same day and totals add up', () => {
  const row = { app: 'FocusFense', country: 'US', channel: 'producthunt', visits: 10, installs: 2 };
  let state = global_.record(blank(), row, now);
  state = global_.record(state, { ...row, visits: 12 }, now);
  assert.deepEqual(global_.view(state, now).totals, { visits: 12, installs: 2, payments: 0 });
  assert.throws(() => global_.record(state, { ...row, visits: -1 }, now), /정수/);
});

test('download counts are stored once a day and failures are skipped', async () => {
  const fetchJson = async (url) => {
    if (url.includes('moasis')) throw new Error('rate limited');
    return [{ assets: [{ download_count: 3 }, { download_count: 4 }] }];
  };
  const once = await global_.collectDownloads(blank(), fetchJson, now);
  const twice = await global_.collectDownloads(once, fetchJson, now);
  assert.equal(twice.downloads.length, once.downloads.length);
  assert.ok(once.downloads.every((d) => d.total === 7 && d.app !== 'Moasis MCP'));
});

test('call and text drafts need consent, daytime there, and stop after unsubscribe', () => {
  const state = global_.addContact(blank(), { address: '+1 (212) 555-0100', country: 'US', consentHow: 'signed web form' }, now);
  const who = { app: 'FocusFense', sender: 'Kim' };
  const day = Date.parse('2026-12-24T17:00:00Z'); // 12:00 in New York
  const night = Date.parse('2026-12-24T07:00:00Z'); // 02:00 in New York
  assert.match(global_.outreachText(state, '+12125550100', who, day), /Reply STOP/);
  assert.throws(() => global_.outreachText(state, '+12125550100', who, night), /밤/);
  assert.throws(() => global_.outreachText(state, '+19995550100', who, day), /동의/);
  assert.throws(() => global_.outreachText(global_.unsubscribe(state, '+12125550100', now), '+12125550100', who, day), /수신거부/);
});

test('feedback is tagged without AI, not duplicated, and issues skip pull requests', async () => {
  let state = global_.addFeedback(blank(), { app: 'FocusFense', text: 'It crashes on start\nPlease add dark mode\nIt crashes on start' }, now);
  state = global_.addFeedback(state, { app: 'FocusFense', text: 'It crashes on start' }, now);
  assert.deepEqual(state.feedback.map((f) => f.tag), ['버그', '요청']);
  const withIssues = await global_.collectIssues(blank(), async () => [{ number: 1, title: 'refund?' }, { number: 2, title: 'a PR', pull_request: {} }], now);
  assert.ok(withIssues.feedback.every((f) => f.tag === '결제' && f.text === '#1 refund?'));
  assert.match(global_.digest(withIssues, now).body, /새 피드백 \d+건/);
});

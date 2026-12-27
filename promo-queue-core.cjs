// Work queue (posts, replies, mail, site edits): 승인 대기 → 승인 → 예약 → 올릴 차례 → 올림 / 막힘.
// Only the exact approved text can move on. A changed draft goes back to 승인 대기.
// This module never posts anything by itself.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { check } = require('./promo-rules-core.cjs');

const hash = (value) => crypto.createHash('sha256').update(value, 'utf8').digest('hex');
const CHANNELS = {
  youtube: () => 'https://studio.youtube.com/',
  threads: (text) => `https://www.threads.net/intent/post?text=${encodeURIComponent(text)}`,
  everytime: () => 'https://everytime.kr/',
  daangn: () => 'https://www.daangn.com/',
  showhn: () => 'https://news.ycombinator.com/submit',
  producthunt: () => 'https://www.producthunt.com/',
  alternativeto: () => 'https://alternativeto.net/',
  mcpregistry: () => 'https://modelcontextprotocol.io/registry/quickstart',
};
const httpsUrl = (value) => (/^https:\/\/[^\s]+$/.test(value || '') ? value : null);
const email = (value) => (/^[^\s@,;<>?&]+@[^\s@,;<>?&]+\.[^\s@,;<>?&]+$/.test(value || '') ? value : null);
// One entry per kind of work: returns the page to open, or null when the draft is not valid.
// Nothing here sends, posts or publishes; the person presses the final button.
const KINDS = {
  post: (item) => CHANNELS[item.channel]?.(item.text) ?? null,
  reply: (item) => httpsUrl(item.target),
  mail: (item) => (email(item.target)
    ? `https://mail.google.com/mail/?view=cm&to=${encodeURIComponent(item.target)}&su=${encodeURIComponent(item.subject || '')}&body=${encodeURIComponent(item.text)}`
    : null),
  site: (item) => httpsUrl(item.target),
};
// Approval covers what is sent and where it goes.
const stamp = (item) => hash(JSON.stringify([item.kind, item.channel, item.target || '', item.subject || '', item.text]));

function load(file) {
  if (!fs.existsSync(file)) return [];
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(data?.items)) throw new Error('promo queue file is broken');
  return data.items;
}

function save(file, items) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, JSON.stringify({ items }, null, 2), 'utf8');
  fs.renameSync(`${file}.tmp`, file);
  return items;
}

// Adds new drafts and resets approval when text or destination changed. Finished rows stay as history.
function sync(items, drafts) {
  const next = items.map((item) => ({ ...item }));
  for (const raw of drafts) {
    const draft = { kind: raw.kind || 'post', app: raw.app || '', channel: raw.channel || '', target: raw.target || '', subject: raw.subject || '', text: raw.text || '', checked: raw.checked || '' };
    if (!draft.text || !KINDS[draft.kind]?.(draft)) continue;
    const id = String(raw.id || `${draft.app}:${draft.kind === 'post' ? draft.channel : `${draft.kind}:${draft.target}`}`);
    const found = next.find((item) => item.id === id && item.state !== '올림');
    if (!found) {
      if (next.some((item) => item.id === id && stamp(item) === stamp(draft))) continue;
      next.push({ id, ...draft, state: '승인 대기' });
    } else if (stamp(found) !== stamp(draft)) {
      Object.assign(found, draft, { state: '승인 대기', approvedHash: undefined, confirmedHash: undefined, at: undefined, reason: undefined });
    } else {
      found.checked = draft.checked;
    }
  }
  return next;
}

// Rule findings for one item. A person's confirmation clears a hold for that exact text only.
function findings(item, catalog = []) {
  const confirmed = item.confirmedHash === stamp(item);
  return check(item, catalog).filter((r) => r.level === 'block' || !confirmed);
}

const annotate = (items, catalog = []) => items.map((item) => ({ ...item, issues: item.state === '올림' ? [] : findings(item, catalog) }));

function confirm(items, id) {
  return items.map((item) => (item.id === id && item.state !== '올림' ? { ...item, confirmedHash: stamp(item) } : item));
}

// Approves the chosen ids as one batch and spreads them out, one every gapMinutes.
function approve(items, ids, startAt, gapMinutes = 180, catalog = []) {
  const start = Number.isFinite(Date.parse(startAt)) ? Date.parse(startAt) : Date.now();
  let slot = 0;
  return items.map((item) => (ids.includes(item.id) && item.state !== '올림' && !findings(item, catalog).length
    ? { ...item, state: '예약', approvedHash: stamp(item), at: new Date(start + slot++ * gapMinutes * 60000).toISOString(), reason: undefined }
    : item));
}

// Moves one due item to 올릴 차례. Only one is open at a time.
function takeDue(items, now = Date.now(), catalog = []) {
  if (items.some((item) => item.state === '올릴 차례')) return { items, due: null };
  const due = items.filter((item) => item.state === '예약' && item.approvedHash === stamp(item) && Date.parse(item.at) <= now && !findings(item, catalog).length)
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))[0];
  if (!due) return { items, due: null };
  const moved = { ...due, state: '올릴 차례' };
  return { items: items.map((item) => (item === due ? moved : item)), due: { ...moved, url: KINDS[moved.kind || 'post']({ ...moved, kind: moved.kind || 'post' }) } };
}

function report(items, id, { url, reason, reaction } = {}) {
  return items.map((item) => {
    if (item.id !== id) return item;
    if (item.state === '올릴 차례' && (httpsUrl(url) || url === '보냄')) return { ...item, state: '올림', url, postedAt: new Date().toISOString() };
    if (item.state === '올릴 차례' && reason) return { ...item, state: '막힘', reason: String(reason).slice(0, 200) };
    if (item.state === '올림' && reaction) return { ...item, reaction: String(reaction).slice(0, 200) };
    return item;
  });
}

module.exports = { load, save, sync, approve, takeDue, report, confirm, annotate };

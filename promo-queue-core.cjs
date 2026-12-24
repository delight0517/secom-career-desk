// Promo post queue: 승인 대기 → 승인 → 예약 → 올릴 차례 → 올림 / 막힘.
// Only the exact approved text can move on. A changed draft goes back to 승인 대기.
// This module never posts anything by itself.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const hash = (value) => crypto.createHash('sha256').update(value, 'utf8').digest('hex');
const SITES = {
  threads: (text) => `https://www.threads.net/intent/post?text=${encodeURIComponent(text)}`,
  everytime: () => 'https://everytime.kr/',
  daangn: () => 'https://www.daangn.com/',
};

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

// Adds new drafts and resets approval when the text changed. Posted rows stay as history.
function sync(items, drafts) {
  const next = items.map((item) => ({ ...item }));
  for (const draft of drafts) {
    if (!SITES[draft.channel] || !draft.text) continue;
    const id = `${draft.app}:${draft.channel}`;
    const found = next.find((item) => item.id === id && item.state !== '올림');
    if (!found) {
      if (next.some((item) => item.id === id && item.text === draft.text)) continue;
      next.push({ id, app: draft.app, channel: draft.channel, text: draft.text, state: '승인 대기' });
    } else if (found.text !== draft.text) {
      Object.assign(found, { text: draft.text, state: '승인 대기', approvedHash: undefined, at: undefined, reason: undefined });
    }
  }
  return next;
}

// Approves the chosen ids as one batch and spreads them out, one every gapMinutes.
function approve(items, ids, startAt, gapMinutes = 180) {
  const start = Number.isFinite(Date.parse(startAt)) ? Date.parse(startAt) : Date.now();
  let slot = 0;
  return items.map((item) => (ids.includes(item.id) && item.state !== '올림'
    ? { ...item, state: '예약', approvedHash: hash(item.text), at: new Date(start + slot++ * gapMinutes * 60000).toISOString(), reason: undefined }
    : item));
}

// Moves one due item to 올릴 차례. Only one is open at a time.
function takeDue(items, now = Date.now()) {
  if (items.some((item) => item.state === '올릴 차례')) return { items, due: null };
  const due = items.filter((item) => item.state === '예약' && item.approvedHash === hash(item.text) && Date.parse(item.at) <= now)
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))[0];
  if (!due) return { items, due: null };
  const moved = { ...due, state: '올릴 차례' };
  return { items: items.map((item) => (item === due ? moved : item)), due: { ...moved, url: SITES[moved.channel](moved.text) } };
}

function report(items, id, { url, reason, reaction } = {}) {
  return items.map((item) => {
    if (item.id !== id) return item;
    if (item.state === '올릴 차례' && /^https:\/\//.test(url || '')) return { ...item, state: '올림', url, postedAt: new Date().toISOString() };
    if (item.state === '올릴 차례' && reason) return { ...item, state: '막힘', reason: String(reason).slice(0, 200) };
    if (item.state === '올림' && reaction) return { ...item, reaction: String(reaction).slice(0, 200) };
    return item;
  });
}

module.exports = { load, save, sync, approve, takeDue, report };

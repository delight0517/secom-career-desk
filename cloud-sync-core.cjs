'use strict';
// Desktop side of Secom Cloud sync. Pure logic: the caller supplies fetch and
// adapters over its own storage, so this runs the same in Electron and in tests.
//
//   const sync = createCloudSync({ baseUrl, token, device, adapters, state, saveState });
//   await sync.syncOnce();   // pull server changes, then push local ones
//
// An adapter is { kind, list() -> [{id, updatedAt, data}], apply(record) } where
// apply receives {id, updatedAt, data, deleted}. Rules:
// - Last write wins on updatedAt, the same rule the server uses.
// - A record is pushed only when its updatedAt differs from the last one synced,
//   so an unchanged desktop sends nothing.
// - A record that was synced before and is now missing locally is pushed as deleted.
// The token is only ever sent as an Authorization header; it is never logged or stored here.

const PUSH_CHUNK = 500;

function createCloudSync({ baseUrl, token, device = 'desktop', adapters = [], state = {}, saveState = () => {}, fetchImpl = globalThis.fetch }) {
  const base = String(baseUrl || '').replace(/\/+$/, '');
  if (!/^https?:\/\//.test(base)) throw new Error('baseUrl must be http(s)');
  if (!/^sck_[A-Za-z0-9_-]{20,}$/.test(String(token || ''))) throw new Error('token must be a Secom Cloud token');
  const byKind = new Map(adapters.map((a) => [a.kind, a]));
  const st = { rev: Number(state.rev) || 0, seen: { ...(state.seen || {}) } };
  const key = (kind, id) => `${kind}:${id}`;
  const time = (v) => { const t = Date.parse(v || ''); return Number.isFinite(t) ? t : 0; };

  async function call(method, path, body) {
    const res = await fetchImpl(base + path, {
      method,
      headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { json = null; }
    if (!res.ok) throw Object.assign(new Error((json && json.error) || `Secom Cloud ${res.status}`), { status: res.status });
    return json;
  }

  function applyRemote(change) {
    const adapter = byKind.get(change.kind);
    if (!adapter) return false;
    const local = adapter.list().find((x) => x.id === change.id);
    const k = key(change.kind, change.id);
    if (local && time(local.updatedAt) >= time(change.updatedAt)) { st.seen[k] = st.seen[k] || local.updatedAt; return false; }
    if (!local && change.deleted) { delete st.seen[k]; return false; }
    adapter.apply({ id: change.id, updatedAt: change.updatedAt, data: change.data, deleted: !!change.deleted });
    if (change.deleted) delete st.seen[k]; else st.seen[k] = change.updatedAt;
    return true;
  }

  async function pull() {
    let pulled = 0;
    for (let guard = 0; guard < 100; guard += 1) {
      const page = await call('GET', `/v1/sync?since=${st.rev}`);
      for (const change of page.changes || []) if (applyRemote(change)) pulled += 1;
      st.rev = Number(page.rev) || st.rev;
      if (!page.more) break;
    }
    return pulled;
  }

  function localChanges() {
    const changes = [];
    const now = new Date().toISOString();
    for (const adapter of adapters) {
      const present = new Set();
      for (const item of adapter.list()) {
        if (!item || typeof item.id !== 'string' || !item.id) continue;
        present.add(item.id);
        if (st.seen[key(adapter.kind, item.id)] !== item.updatedAt) changes.push({ kind: adapter.kind, id: item.id, data: item.data, updatedAt: item.updatedAt });
      }
      for (const k of Object.keys(st.seen)) {
        const [kind, ...rest] = k.split(':');
        const id = rest.join(':');
        if (kind === adapter.kind && !present.has(id)) changes.push({ kind, id, data: {}, updatedAt: now, deleted: true });
      }
    }
    return changes;
  }

  async function push() {
    const changes = localChanges();
    let pushed = 0; let conflicts = 0;
    for (let i = 0; i < changes.length; i += PUSH_CHUNK) {
      const chunk = changes.slice(i, i + PUSH_CHUNK);
      const result = await call('POST', '/v1/sync', { device, changes: chunk });
      const sent = new Map(chunk.map((c) => [key(c.kind, c.id), c]));
      for (const a of result.applied || []) {
        const c = sent.get(key(a.kind, a.id));
        if (!c) continue;
        if (c.deleted) delete st.seen[key(a.kind, a.id)]; else st.seen[key(a.kind, a.id)] = c.updatedAt;
        pushed += 1;
      }
      for (const remote of result.conflicts || []) { applyRemote(remote); conflicts += 1; }
    }
    return { pushed, conflicts };
  }

  return {
    state: () => ({ rev: st.rev, seen: { ...st.seen } }),
    async syncOnce() {
      const pulled = await pull();
      const { pushed, conflicts } = await push();
      saveState({ rev: st.rev, seen: { ...st.seen } });
      return { pulled, pushed, conflicts, rev: st.rev };
    },
    listCommands: () => call('GET', '/v1/commands').then((r) => (r && r.commands) || []),
    completeCommand: (id, status, result) => {
      if (!['done', 'failed', 'dismissed'].includes(status)) throw new Error('invalid status');
      return call('POST', `/v1/commands/${encodeURIComponent(id)}`, { status, result });
    },
  };
}

// Adapter over the tracker's applications (localStorage 'secom-career-desk-v1').
function applicationsAdapter(storage, storageKey = 'secom-career-desk-v1') {
  const read = () => { try { const v = JSON.parse(storage.getItem(storageKey) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
  return {
    kind: 'application',
    list: () => read().filter((x) => x && x.id).map((x) => ({ id: String(x.id), updatedAt: x.updatedAt || x.createdAt || '1970-01-01T00:00:00.000Z', data: x })),
    apply({ id, updatedAt, data, deleted }) {
      const items = read().filter((x) => String(x && x.id) !== id);
      if (!deleted) items.push({ ...(data || {}), id, updatedAt });
      storage.setItem(storageKey, JSON.stringify(items));
    },
  };
}

// Adapter over the career profile text (localStorage 'secom-career-profile-v1').
// The text has no timestamp of its own, so a small meta entry remembers when it changed.
function profileAdapter(storage, storageKey = 'secom-career-profile-v1', metaKey = 'secom-cloud-profile-meta-v1') {
  const meta = () => { try { return JSON.parse(storage.getItem(metaKey) || '{}') || {}; } catch { return {}; } };
  return {
    kind: 'profile',
    list() {
      const text = storage.getItem(storageKey) || '';
      if (!text) return [];
      let m = meta();
      if (m.text !== text) { m = { text, updatedAt: new Date().toISOString() }; storage.setItem(metaKey, JSON.stringify(m)); }
      return [{ id: 'main', updatedAt: m.updatedAt, data: { text } }];
    },
    apply({ id, updatedAt, data, deleted }) {
      if (id !== 'main') return;
      const text = deleted ? '' : String((data && data.text) || '').slice(0, 6000);
      if (text) storage.setItem(storageKey, text); else storage.removeItem(storageKey);
      storage.setItem(metaKey, JSON.stringify({ text, updatedAt }));
    },
  };
}

module.exports = { createCloudSync, applicationsAdapter, profileAdapter };

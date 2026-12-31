'use strict';
// SQLite store for Secom Cloud. Every row belongs to one user; every query is
// scoped by user_id so one account can never read another's data.
const crypto = require('node:crypto');

const KINDS = ['application', 'workspace', 'task', 'profile', 'library', 'shift', 'availability'];
const SCOPES = ['sync', 'mcp', 'all'];
const MAX_DATA_BYTES = 256 * 1024;

const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');
const nowIso = () => new Date().toISOString();

// file: SQLite 파일 경로, 또는 prepare/exec/transaction을 가진 객체(Cloudflare 저장소).
function openStore(file = ':memory:') {
  let db = file;
  if (typeof file === 'string') {
    const { DatabaseSync } = require('node:sqlite');
    db = new DatabaseSync(file);
    db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, time_zone TEXT NOT NULL DEFAULT 'Asia/Seoul',
      rev INTEGER NOT NULL DEFAULT 0, last_desktop_sync TEXT, created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS tokens (
      hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      label TEXT NOT NULL, scope TEXT NOT NULL, created_at TEXT NOT NULL, last_used_at TEXT, revoked_at TEXT);
    CREATE TABLE IF NOT EXISTS records (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, kind TEXT NOT NULL, id TEXT NOT NULL,
      data TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, rev INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, kind, id));
    CREATE INDEX IF NOT EXISTS records_rev ON records(user_id, rev);
    CREATE TABLE IF NOT EXISTS commands (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, type TEXT NOT NULL,
      payload TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', result TEXT, created_at TEXT NOT NULL, done_at TEXT);
    CREATE INDEX IF NOT EXISTS commands_pending ON commands(user_id, status);
  `);

  const tx = (fn) => (...args) => {
    if (db.transaction) return db.transaction(() => fn(...args));
    db.exec('BEGIN IMMEDIATE');
    try { const out = fn(...args); db.exec('COMMIT'); return out; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  };
  const bumpRev = (userId) => {
    db.prepare('UPDATE users SET rev = rev + 1 WHERE id = ?').run(userId);
    return db.prepare('SELECT rev FROM users WHERE id = ?').get(userId).rev;
  };
  const parse = (row) => row && { kind: row.kind, id: row.id, data: JSON.parse(row.data), updatedAt: row.updated_at, updatedBy: row.updated_by, rev: row.rev, deleted: !!row.deleted };
  const checkKind = (kind) => { if (!KINDS.includes(kind)) throw new Error(`unknown kind: ${kind}`); };

  const store = {
    db,
    createUser(email, timeZone = 'Asia/Seoul') {
      const clean = String(email || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) throw new Error('invalid email');
      const id = `usr_${crypto.randomUUID()}`;
      db.prepare('INSERT INTO users (id, email, time_zone, created_at) VALUES (?, ?, ?, ?)').run(id, clean, timeZone, nowIso());
      return { id, email: clean, timeZone };
    },
    getUser(id) {
      const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
      return row && { id: row.id, email: row.email, timeZone: row.time_zone, rev: row.rev, lastDesktopSync: row.last_desktop_sync };
    },
    // Returns the plaintext token once; only its hash is stored.
    issueToken(userId, label, scope = 'all') {
      if (!SCOPES.includes(scope)) throw new Error('invalid scope');
      if (!store.getUser(userId)) throw new Error('no such user');
      const token = `sck_${crypto.randomBytes(32).toString('base64url')}`;
      db.prepare('INSERT INTO tokens (hash, user_id, label, scope, created_at) VALUES (?, ?, ?, ?, ?)').run(sha256(token), userId, String(label || 'token').slice(0, 80), scope, nowIso());
      return token;
    },
    authenticate(token, { touch = true } = {}) {
      if (typeof token !== 'string' || !token.startsWith('sck_') || token.length > 200) return null;
      const row = db.prepare('SELECT user_id, scope, revoked_at FROM tokens WHERE hash = ?').get(sha256(token));
      if (!row || row.revoked_at) return null;
      if (touch) db.prepare('UPDATE tokens SET last_used_at = ? WHERE hash = ?').run(nowIso(), sha256(token));
      return { userId: row.user_id, scope: row.scope };
    },
    revokeToken(token) {
      return db.prepare('UPDATE tokens SET revoked_at = ? WHERE hash = ? AND revoked_at IS NULL').run(nowIso(), sha256(token)).changes > 0;
    },

    get(userId, kind, id) {
      checkKind(kind);
      const rec = parse(db.prepare('SELECT * FROM records WHERE user_id = ? AND kind = ? AND id = ?').get(userId, kind, id));
      return rec && !rec.deleted ? rec : null;
    },
    list(userId, kind) {
      checkKind(kind);
      return db.prepare('SELECT * FROM records WHERE user_id = ? AND kind = ? AND deleted = 0 ORDER BY updated_at DESC').all(userId, kind).map(parse);
    },
    // Server-side write (from an agent). Always wins; bumps rev so devices pull it.
    put: null,
    // Device push. Last-write-wins on updatedAt; older writes come back as conflicts.
    push: null,
    pull(userId, since = 0, limit = 1000) {
      const rows = db.prepare('SELECT * FROM records WHERE user_id = ? AND rev > ? ORDER BY rev ASC LIMIT ?').all(userId, Number(since) || 0, limit).map(parse);
      const user = store.getUser(userId);
      return { changes: rows, rev: rows.length ? rows[rows.length - 1].rev : Math.max(Number(since) || 0, 0), latestRev: user.rev, more: rows.length === limit };
    },

    enqueueCommand(userId, type, payload) {
      const id = `cmd_${crypto.randomUUID()}`;
      db.prepare('INSERT INTO commands (id, user_id, type, payload, created_at) VALUES (?, ?, ?, ?, ?)').run(id, userId, type, JSON.stringify(payload), nowIso());
      return { id, type, status: 'pending' };
    },
    listCommands(userId, status = 'pending') {
      return db.prepare('SELECT * FROM commands WHERE user_id = ? AND status = ? ORDER BY created_at ASC LIMIT 100').all(userId, status)
        .map((r) => ({ id: r.id, type: r.type, payload: JSON.parse(r.payload), status: r.status, createdAt: r.created_at, result: r.result ? JSON.parse(r.result) : null }));
    },
    completeCommand(userId, id, status, result) {
      if (!['done', 'failed', 'dismissed'].includes(status)) throw new Error('invalid status');
      return db.prepare("UPDATE commands SET status = ?, result = ?, done_at = ? WHERE id = ? AND user_id = ? AND status = 'pending'")
        .run(status, JSON.stringify(result ?? null), nowIso(), id, userId).changes > 0;
    },
  };

  store.put = tx((userId, kind, id, data, updatedBy = 'agent') => {
    checkKind(kind);
    const json = JSON.stringify(data);
    if (Buffer.byteLength(json) > MAX_DATA_BYTES) throw new Error('record too large');
    const rev = bumpRev(userId);
    const at = nowIso();
    db.prepare(`INSERT INTO records (user_id, kind, id, data, updated_at, updated_by, rev, deleted) VALUES (?, ?, ?, ?, ?, ?, ?, 0)
      ON CONFLICT(user_id, kind, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at, updated_by = excluded.updated_by, rev = excluded.rev, deleted = 0`)
      .run(userId, kind, id, json, at, String(updatedBy).slice(0, 80), rev);
    return { kind, id, data, updatedAt: at, rev };
  });

  store.push = tx((userId, changes, device = 'desktop') => {
    if (!Array.isArray(changes) || changes.length > 1000) throw new Error('changes must be an array of at most 1000');
    const applied = []; const conflicts = [];
    for (const change of changes) {
      const { kind, id, data, updatedAt, deleted } = change || {};
      checkKind(kind);
      if (typeof id !== 'string' || !id || id.length > 200) throw new Error('invalid id');
      if (typeof updatedAt !== 'string' || Number.isNaN(Date.parse(updatedAt))) throw new Error('invalid updatedAt');
      const json = JSON.stringify(deleted ? {} : data ?? {});
      if (Buffer.byteLength(json) > MAX_DATA_BYTES) throw new Error('record too large');
      const existing = db.prepare('SELECT * FROM records WHERE user_id = ? AND kind = ? AND id = ?').get(userId, kind, id);
      if (existing && Date.parse(existing.updated_at) >= Date.parse(updatedAt)) { conflicts.push(parse(existing)); continue; }
      const rev = bumpRev(userId);
      const at = new Date(updatedAt).toISOString();
      db.prepare(`INSERT INTO records (user_id, kind, id, data, updated_at, updated_by, rev, deleted) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id, kind, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at, updated_by = excluded.updated_by, rev = excluded.rev, deleted = excluded.deleted`)
        .run(userId, kind, id, json, at, String(device).slice(0, 80), rev, deleted ? 1 : 0);
      applied.push({ kind, id, rev });
    }
    db.prepare('UPDATE users SET last_desktop_sync = ? WHERE id = ?').run(nowIso(), userId);
    return { applied, conflicts, rev: store.getUser(userId).rev };
  });

  return store;
}

module.exports = { openStore, KINDS, SCOPES };

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ACTIVE_STATES = new Set(['active', 'stopped', 'handed-off', 'pending-apply']);
const SOURCE_EXCLUDES = new Set(['node_modules', 'work', '.git']);
const MAX_FILES = 10000;
const MAX_FILE_BYTES = 256 * 1024 * 1024;
const LOCK_TIMEOUT_MS = 3000;

class BoundaryError extends Error {
  constructor(code, message) { super(message); this.name = 'BoundaryError'; this.code = code; }
}

function digest(bytes) { return crypto.createHash('sha256').update(bytes).digest('hex'); }

function normalizeFilePath(root, input) {
  if (typeof input !== 'string' || !input || input.includes('\0')) throw new BoundaryError('INVALID_PATH', 'A relative file path is required.');
  const value = input.replace(/\\/g, '/');
  if (value.startsWith('/') || /^[a-z]:/i.test(value) || value.includes('*') || value.includes('?')) throw new BoundaryError('INVALID_PATH', 'Absolute, glob, and wildcard scopes are not allowed.');
  const parts = value.split('/');
  if (parts.some((part) => !part || part === '.' || part === '..')) throw new BoundaryError('INVALID_PATH', 'Path traversal and empty path components are not allowed.');
  const normalized = parts.join('/');
  const target = path.resolve(root, ...parts);
  const relative = path.relative(root, target);
  if (!relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) throw new BoundaryError('PATH_ESCAPE', 'The path is outside the canonical source root.');
  return normalized;
}

function assertNoSymlink(root, relative, allowMissing = true) {
  const parts = relative.split('/');
  let current = root;
  for (let i = 0; i < parts.length; i += 1) {
    current = path.join(current, parts[i]);
    try {
      const stat = fs.lstatSync(current);
      if (stat.isSymbolicLink()) throw new BoundaryError('SYMLINK_PATH', `Symlink/reparse paths are not allowed: ${relative}`);
      if (i < parts.length - 1 && !stat.isDirectory()) throw new BoundaryError('NOT_DIRECTORY', `A parent path is not a directory: ${relative}`);
      const real = fs.realpathSync(current);
      const rel = path.relative(root, real);
      if (rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) throw new BoundaryError('PATH_ESCAPE', 'Resolved path escaped the canonical source root.');
    } catch (error) {
      if (error.code === 'ENOENT' && allowMissing) break;
      throw error;
    }
  }
}

function safeTaskId(value) {
  const id = String(value || '');
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{2,79}$/.test(id)) throw new BoundaryError('INVALID_TASK_ID', 'Task ID must be 3–80 safe characters.');
  return id;
}

function canonicalClaim(value) { return String(value).toLocaleLowerCase('en-US'); }

function candidateDigest(hashes) {
  const ordered = Object.fromEntries(Object.entries(hashes || {}).sort(([a], [b]) => a.localeCompare(b)));
  if (Object.keys(ordered).length === 1) return Object.values(ordered)[0];
  return digest(Buffer.from(JSON.stringify(ordered), 'utf8'));
}

function hashInventory(root) {
  const entries = {};
  let count = 0;
  function visit(folder, relative = '') {
    for (const item of fs.readdirSync(folder, { withFileTypes: true })) {
      if (!relative && SOURCE_EXCLUDES.has(item.name)) continue;
      const child = relative ? `${relative}/${item.name}` : item.name;
      const absolute = path.join(folder, item.name);
      if (item.isSymbolicLink()) { entries[child] = 'SYMLINK'; continue; }
      if (item.isDirectory()) { visit(absolute, child); continue; }
      if (!item.isFile()) continue;
      const stat = fs.statSync(absolute);
      if (stat.size > MAX_FILE_BYTES) throw new BoundaryError('BASELINE_FILE_TOO_LARGE', `Source inventory exceeded the per-file bound at ${child}.`);
      entries[child] = digest(fs.readFileSync(absolute));
      count += 1;
      if (count > MAX_FILES) throw new BoundaryError('BASELINE_TOO_LARGE', 'Source inventory exceeded the configured file-count bound.');
    }
  }
  visit(root);
  return entries;
}

function changedPaths(before, after) {
  const keys = new Set([...Object.keys(before || {}), ...Object.keys(after || {})]);
  return [...keys].filter((key) => before?.[key] !== after?.[key]).sort();
}

function emptyState() { return { schemaVersion: 1, tasks: {}, updatedAt: new Date().toISOString() }; }

function readState(file) {
  try {
    const state = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (state.schemaVersion !== 1 || !state.tasks || typeof state.tasks !== 'object' || Array.isArray(state.tasks)) throw new Error('schema');
    return state;
  } catch (error) {
    if (error.code === 'ENOENT') return emptyState();
    throw new BoundaryError('JOURNAL_INVALID', `Task ownership journal is unreadable; no writes are allowed (${error.message}).`);
  }
}

function processIsAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return null;
  try { process.kill(pid, 0); return true; }
  catch (error) { return error.code === 'ESRCH' ? false : null; }
}

function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

async function acquireLock(file, timeoutMs = LOCK_TIMEOUT_MS) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const token = crypto.randomUUID();
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const fd = fs.openSync(file, 'wx', 0o600);
      fs.writeFileSync(fd, JSON.stringify({ pid: process.pid, token, createdAt: new Date().toISOString() }));
      fs.fsyncSync(fd);
      return async () => {
        try {
          fs.closeSync(fd);
        } catch {}
        try {
          const current = JSON.parse(fs.readFileSync(file, 'utf8'));
          if (current.token === token && current.pid === process.pid) fs.unlinkSync(file);
        } catch {}
      };
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      try {
        const stat = fs.statSync(file);
        if (Date.now() - stat.mtimeMs > 5000) {
          const current = JSON.parse(fs.readFileSync(file, 'utf8'));
          if (processIsAlive(current.pid) === false) {
            const again = JSON.parse(fs.readFileSync(file, 'utf8'));
            if (again.token === current.token) fs.unlinkSync(file);
          }
        }
      } catch {}
      await sleep(20);
    }
  }
  throw new BoundaryError('JOURNAL_BUSY', 'The short ownership-journal transaction lock is busy; unrelated task work remains independent.');
}

function activeClaims(state, exceptId = '') {
  const result = [];
  for (const task of Object.values(state.tasks)) {
    if (task.id === exceptId || !ACTIVE_STATES.has(task.status)) continue;
    for (const file of task.allowedPaths) result.push({ file, taskId: task.id, owner: task.owner, status: task.status });
  }
  return result;
}

function assertNoConflicts(state, id, paths, featureId = '') {
  const sameFeature = Object.values(state.tasks).find((task) => task.id !== id && ACTIVE_STATES.has(task.status) && featureId && canonicalClaim(task.featureId) === canonicalClaim(featureId));
  if (sameFeature) throw new BoundaryError('FEATURE_OWNED', `A feature has one active writer at a time: ${sameFeature.id} owns ${featureId}.`);
  const claims = activeClaims(state, id);
  const overlaps = [];
  for (const file of paths) {
    const prior = claims.find((claim) => canonicalClaim(claim.file) === canonicalClaim(file));
    if (prior) overlaps.push({ path: file, taskId: prior.taskId, owner: prior.owner, status: prior.status });
  }
  if (overlaps.length) throw new BoundaryError('PATH_OWNED', `Only overlapping paths are serialized: ${JSON.stringify(overlaps)}`);
}

class TaskBoundary {
  constructor({ root, journalPath }) {
    if (!root || !journalPath || !path.isAbsolute(root) || !path.isAbsolute(journalPath)) throw new BoundaryError('INVALID_CONFIG', 'Canonical root and journal path must be absolute.');
    this.root = fs.realpathSync(root);
    this.journalPath = path.resolve(journalPath);
    const relative = path.relative(this.root, this.journalPath);
    if (!relative.startsWith('..') && !path.isAbsolute(relative)) throw new BoundaryError('INVALID_CONFIG', 'Ownership journal must be stored outside replaceable source files.');
    this.globalLockPath = `${this.journalPath}.journal-lock`;
    this.runtimeSessionId = crypto.randomUUID();
  }

  async withJournalLock(callback) {
    const release = await acquireLock(this.globalLockPath);
    try { return await callback(); }
    finally { await release(); }
  }

  async withTaskLock(id, callback) {
    const lockPath = `${this.journalPath}.task-${id}.lock`;
    const release = await acquireLock(lockPath);
    try { return await callback(); }
    finally { await release(); }
  }

  async updateState(mutator) {
    return this.withJournalLock(async () => {
      const state = readState(this.journalPath);
      const result = await mutator(state);
      state.updatedAt = new Date().toISOString();
      const temporary = `${this.journalPath}.${crypto.randomUUID()}.tmp`;
      fs.mkdirSync(path.dirname(this.journalPath), { recursive: true });
      const fd = fs.openSync(temporary, 'wx', 0o600);
      try { fs.writeFileSync(fd, JSON.stringify(state, null, 2)); fs.fsyncSync(fd); }
      finally { fs.closeSync(fd); }
      fs.renameSync(temporary, this.journalPath);
      return result;
    });
  }

  async startTask({ taskId, owner, objective, featureId, allowedPaths, qaTarget }) {
    const id = safeTaskId(taskId);
    if (!String(owner || '').trim() || !String(objective || '').trim() || !String(featureId || '').trim() || !String(qaTarget || '').trim()) throw new BoundaryError('INVALID_TASK_CARD', 'Owner, objective, feature ID, and QA target are required.');
    const paths = [...new Set((allowedPaths || []).map((item) => normalizeFilePath(this.root, item)))];
    if (!paths.length || paths.length > 20) throw new BoundaryError('INVALID_SCOPE', 'A task needs 1–20 exact file paths. Directory-wide scopes are not allowed.');
    const pathKeys = paths.map(canonicalClaim);
    if (new Set(pathKeys).size !== pathKeys.length) throw new BoundaryError('INVALID_SCOPE', 'Duplicate paths differing only by case are not allowed.');
    for (const file of paths) assertNoSymlink(this.root, file, true);
    const baseline = hashInventory(this.root);
    return this.updateState((state) => {
      if (state.tasks[id]) throw new BoundaryError('TASK_EXISTS', `Task ${id} already exists; resume its recorded owner instead.`);
      assertNoConflicts(state, id, paths, featureId);
      state.tasks[id] = {
        id, owner: String(owner || '').slice(0, 160), featureId: String(featureId || '').slice(0, 120),
        objective: String(objective || '').slice(0, 1000), qaTarget: String(qaTarget || '').slice(0, 500),
        allowedPaths: paths, status: 'active', baseline, writes: {},
        runtimeSessionId: this.runtimeSessionId,
        startedAt: new Date().toISOString(), updatedAt: new Date().toISOString(), checkpoint: null,
      };
      return { taskId: id, allowedPaths: paths, activeTaskCount: Object.values(state.tasks).filter((task) => ACTIVE_STATES.has(task.status)).length };
    });
  }

  async authorizeWrite({ taskId, owner, filePath }) {
    const id = safeTaskId(taskId);
    const file = normalizeFilePath(this.root, filePath);
    assertNoSymlink(this.root, file, true);
    const state = readState(this.journalPath);
    const task = state.tasks[id];
    if (!task || task.owner !== owner || task.status !== 'active') throw new BoundaryError('TASK_NOT_WRITABLE', 'Only the recorded active task owner may write.');
    if (task.runtimeSessionId !== this.runtimeSessionId) throw new BoundaryError('TASK_SESSION_STALE', 'Task ownership survived a process restart; the named owner must explicitly resume it before writing.');
    if (!task.allowedPaths.some((entry) => canonicalClaim(entry) === canonicalClaim(file))) throw new BoundaryError('OUT_OF_SCOPE_WRITE', `Write denied outside the exact task allowlist: ${file}`);
    const collision = activeClaims(state, id).find((claim) => canonicalClaim(claim.file) === canonicalClaim(file));
    if (collision) throw new BoundaryError('PATH_OWNED', `Path is owned by task ${collision.taskId}.`);
    return { ok: true, taskId: id, owner, path: file };
  }

  async writeFile({ taskId, owner, filePath, contents }) {
    const id = safeTaskId(taskId);
    return this.withTaskLock(id, async () => {
      const permission = await this.authorizeWrite({ taskId: id, owner, filePath });
      const target = path.join(this.root, ...permission.path.split('/'));
      fs.mkdirSync(path.dirname(target), { recursive: true });
      assertNoSymlink(this.root, permission.path, true);
      const bytes = Buffer.isBuffer(contents) ? contents : Buffer.from(String(contents), 'utf8');
      const temporaryRoot = path.dirname(this.journalPath);
      if (canonicalClaim(path.parse(temporaryRoot).root) !== canonicalClaim(path.parse(target).root)) throw new BoundaryError('ATOMIC_WRITE_VOLUME_MISMATCH', 'Task journal and source must be on the same volume for an atomic feature write.');
      const temporary = path.join(temporaryRoot, `secom-source-${crypto.randomUUID()}.tmp`);
      const fd = fs.openSync(temporary, 'wx', 0o600);
      try { fs.writeFileSync(fd, bytes); fs.fsyncSync(fd); }
      finally { fs.closeSync(fd); }
      fs.renameSync(temporary, target);
      const hash = digest(bytes);
      await this.updateState((state) => {
        const task = state.tasks[id];
        if (!task || task.owner !== owner || task.status !== 'active') throw new BoundaryError('TASK_NOT_WRITABLE', 'Task state changed before the write receipt was recorded.');
        task.writes[permission.path] = hash;
        task.updatedAt = new Date().toISOString();
      });
      return { ...permission, sha256: hash, bytes: bytes.length };
    });
  }

  async checkpoint({ taskId, owner }) {
    const id = safeTaskId(taskId);
    return this.withTaskLock(id, async () => {
      const current = hashInventory(this.root);
      const result = await this.updateState((state) => {
        const task = state.tasks[id];
        if (!task || task.owner !== owner || task.status !== 'active') throw new BoundaryError('TASK_NOT_ACTIVE', 'Only the recorded active owner may checkpoint.');
        const changed = changedPaths(task.baseline, current);
        const own = changed.filter((file) => task.allowedPaths.some((allowed) => canonicalClaim(file) === canonicalClaim(allowed)));
        const claims = activeClaims(state, id);
        const concurrent = changed.filter((file) => claims.some((claim) => canonicalClaim(claim.file) === canonicalClaim(file)));
        const unknown = changed.filter((file) => !own.includes(file) && !concurrent.includes(file));
        task.checkpoint = { at: new Date().toISOString(), changedPaths: own, concurrentPaths: concurrent, unknownPaths: unknown };
        task.updatedAt = new Date().toISOString();
        return { taskId: id, owner, changedPaths: own, concurrentPaths: concurrent, unknownPaths: unknown, status: task.status };
      });
      if (result.unknownPaths.length) throw new BoundaryError('UNKNOWN_SOURCE_DRIFT', `Checkpoint found unowned paths; preserve and resolve their owners: ${result.unknownPaths.join(', ')}`);
      return result;
    });
  }

  async stopTask({ taskId, owner }) {
    const id = safeTaskId(taskId);
    return this.withTaskLock(id, () => this.updateState((state) => {
      const task = state.tasks[id];
      if (!task || task.owner !== owner || task.status !== 'active') throw new BoundaryError('TASK_NOT_ACTIVE', 'Only the recorded active owner may stop this task.');
      task.status = 'stopped'; task.updatedAt = new Date().toISOString();
      return { taskId: id, status: task.status, claimsPreserved: task.allowedPaths };
    }));
  }

  async resumeTask({ taskId, owner }) {
    const id = safeTaskId(taskId);
    return this.updateState((state) => {
      const task = state.tasks[id];
      const stopped = ['stopped', 'handed-off'].includes(task?.status);
      const stale = task?.status === 'active' && task.runtimeSessionId !== this.runtimeSessionId;
      if (!task || task.owner !== owner || (!stopped && !stale)) throw new BoundaryError('TASK_NOT_RESUMABLE', 'Resume requires the recorded owner and a stopped, handed-off, or stale task.');
      assertNoConflicts(state, id, task.allowedPaths, task.featureId);
      task.status = 'active'; task.runtimeSessionId = this.runtimeSessionId; task.updatedAt = new Date().toISOString();
      return { taskId: id, status: task.status, allowedPaths: task.allowedPaths };
    });
  }

  async handoffTask({ taskId, owner, nextOwner }) {
    const id = safeTaskId(taskId);
    return this.withTaskLock(id, () => this.updateState((state) => {
      const task = state.tasks[id];
      if (!task || task.owner !== owner || task.status !== 'active' || !String(nextOwner || '').trim()) throw new BoundaryError('INVALID_HANDOFF', 'Handoff requires the active owner and a named next owner.');
      task.status = 'handed-off'; task.nextOwner = String(nextOwner).slice(0, 160); task.updatedAt = new Date().toISOString();
      return { taskId: id, status: task.status, nextOwner: task.nextOwner, claimsPreserved: task.allowedPaths };
    }));
  }

  async markPendingApply({ taskId, owner, moduleId, sourceHash }) {
    const id = safeTaskId(taskId);
    return this.withTaskLock(id, async () => {
      const current = hashInventory(this.root);
      const result = await this.updateState((state) => {
        const task = state.tasks[id];
        if (!task || task.owner !== owner || task.status !== 'active') throw new BoundaryError('TASK_NOT_ACTIVE', 'Candidate checkpoint requires the active task owner.');
        const changed = changedPaths(task.baseline, current);
        const own = changed.filter((file) => task.allowedPaths.some((allowed) => canonicalClaim(file) === canonicalClaim(allowed)));
        const claims = activeClaims(state, id);
        const unknown = changed.filter((file) => !task.allowedPaths.some((allowed) => canonicalClaim(file) === canonicalClaim(allowed)) && !claims.some((claim) => canonicalClaim(claim.file) === canonicalClaim(file)));
        if (unknown.length) return { rejectedUnknownPaths: unknown };
        if (!own.length) throw new BoundaryError('NO_OWNED_DELTA', 'No task-owned source changes are present.');
        task.status = 'pending-apply';
        const hashes = Object.fromEntries(own.map((file) => [file, current[file] || null]));
        const computedHash = candidateDigest(hashes);
        if (sourceHash && String(sourceHash).toLowerCase() !== computedHash) throw new BoundaryError('CANDIDATE_HASH_MISMATCH', 'Provided candidate hash does not match the owned source files.');
        task.candidate = { moduleId: String(moduleId || task.featureId), sourceHash: computedHash, changedPaths: own, hashes, at: new Date().toISOString() };
        task.updatedAt = new Date().toISOString();
        return { taskId: id, status: task.status, candidate: task.candidate, claimsPreserved: task.allowedPaths };
      });
      if (result.rejectedUnknownPaths) throw new BoundaryError('UNKNOWN_SOURCE_DRIFT', `Candidate cannot be accepted with unowned source drift: ${result.rejectedUnknownPaths.join(', ')}`);
      return result;
    });
  }

  async recordApplied({ taskId, owner, loadedVersion, loadedHash }) {
    const id = safeTaskId(taskId);
    return this.withTaskLock(id, async () => {
      const current = hashInventory(this.root);
      return this.updateState((state) => {
        const task = state.tasks[id];
        if (!task || task.owner !== owner || task.status !== 'pending-apply' || !task.candidate) throw new BoundaryError('CANDIDATE_NOT_PENDING', 'Apply receipt requires an owned pending candidate.');
        if (!String(loadedVersion || '').trim() || !/^[a-f0-9]{64}$/i.test(String(loadedHash || '')) || String(loadedHash).toLowerCase() !== task.candidate.sourceHash.toLowerCase()) throw new BoundaryError('LOADED_HASH_MISMATCH', 'Runtime apply receipt must report the exact candidate source hash and a loaded version.');
        for (const file of task.candidate.changedPaths) if (current[file] !== task.candidate.hashes[file]) throw new BoundaryError('CANDIDATE_STALE', `Source changed after candidate validation: ${file}`);
        task.status = 'applied'; task.applyReceipt = { loadedVersion: String(loadedVersion).slice(0, 120), loadedHash: String(loadedHash).toLowerCase(), at: new Date().toISOString() };
        task.updatedAt = new Date().toISOString();
        for (const other of Object.values(state.tasks)) {
          if (other.id === id || !ACTIVE_STATES.has(other.status)) continue;
          for (const file of task.candidate.changedPaths) other.baseline[file] = task.candidate.hashes[file];
        }
        return { taskId: id, status: task.status, applyReceipt: task.applyReceipt };
      });
    });
  }

  async recordRolledBack({ taskId, owner, restoredVersion, restoredHash }) {
    const id = safeTaskId(taskId);
    return this.withTaskLock(id, async () => {
      const current = hashInventory(this.root);
      return this.updateState((state) => {
        const task = state.tasks[id];
        if (!task || task.owner !== owner || task.status !== 'pending-apply' || !task.candidate) throw new BoundaryError('CANDIDATE_NOT_PENDING', 'Rollback receipt requires an owned pending candidate.');
        if (!String(restoredVersion || '').trim() || !/^[a-f0-9]{64}$/i.test(String(restoredHash || ''))) throw new BoundaryError('INVALID_ROLLBACK_RECEIPT', 'Rollback receipt needs the restored runtime version and SHA-256.');
        for (const file of task.candidate.changedPaths) if (current[file] !== task.baseline[file]) throw new BoundaryError('ROLLBACK_SOURCE_MISMATCH', `Source was not restored to the task baseline: ${file}`);
        task.status = 'rolled-back';
        task.rollbackReceipt = { restoredVersion: String(restoredVersion).slice(0, 120), restoredHash: String(restoredHash).toLowerCase(), at: new Date().toISOString() };
        task.updatedAt = new Date().toISOString();
        for (const other of Object.values(state.tasks)) {
          if (other.id === id || !ACTIVE_STATES.has(other.status)) continue;
          for (const file of task.candidate.changedPaths) other.baseline[file] = task.baseline[file];
        }
        return { taskId: id, status: task.status, rollbackReceipt: task.rollbackReceipt };
      });
    });
  }

  async status() {
    const state = readState(this.journalPath);
    return { schemaVersion: state.schemaVersion, tasks: Object.values(state.tasks).map((task) => ({ id: task.id, owner: task.owner, featureId: task.featureId, status: task.status, needsResume: task.status === 'active' && task.runtimeSessionId !== this.runtimeSessionId, allowedPaths: task.allowedPaths, checkpoint: task.checkpoint, candidate: task.candidate, applyReceipt: task.applyReceipt, rollbackReceipt: task.rollbackReceipt, updatedAt: task.updatedAt })), activeTaskCount: Object.values(state.tasks).filter((task) => ACTIVE_STATES.has(task.status)).length };
  }
}

module.exports = { BoundaryError, TaskBoundary, changedPaths, hashInventory, normalizeFilePath };

'use strict';

const crypto = require('node:crypto');

const DEFAULT_MAX_SNAPSHOT_BYTES = 64 * 1024;

class RendererModuleHostError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'RendererModuleHostError';
    this.code = code;
  }
}

function fail(code, message) {
  throw new RendererModuleHostError(code, message);
}

function sha256(bytes) {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

function boundedJsonClone(value, maxBytes) {
  let encoded;
  try { encoded = JSON.stringify(value); }
  catch { fail('SNAPSHOT_NOT_SERIALIZABLE', 'Module state must be JSON-serializable.'); }
  if (typeof encoded !== 'string' || Buffer.byteLength(encoded, 'utf8') > maxBytes) {
    fail('SNAPSHOT_TOO_LARGE', `Module state exceeds the ${maxBytes}-byte limit.`);
  }
  try { return JSON.parse(encoded); }
  catch { fail('SNAPSHOT_NOT_SERIALIZABLE', 'Module state could not be copied safely.'); }
}

function validateDescriptor(candidate, hostApiVersion, maxSnapshotBytes) {
  if (!candidate || typeof candidate !== 'object') fail('INVALID_CANDIDATE', 'A module candidate is required.');
  const { id, version, apiVersion, stateSchemaVersion, sourceBytes, sourceHash, baseReceipt, create } = candidate;
  if (typeof id !== 'string' || !/^[a-z][a-z0-9.-]{2,79}$/.test(id)) fail('INVALID_MODULE_ID', 'Module ID is invalid.');
  if (typeof version !== 'string' || !/^[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?$/.test(version)) fail('INVALID_MODULE_VERSION', 'Module version must be a semantic version.');
  if (!Number.isInteger(apiVersion) || apiVersion !== hostApiVersion) fail('API_VERSION_MISMATCH', `Module ${id} requires an unsupported host API.`);
  if (!Number.isInteger(stateSchemaVersion) || stateSchemaVersion < 1) fail('INVALID_STATE_SCHEMA', 'Module state schema version is invalid.');
  if (typeof create !== 'function') fail('INVALID_MODULE_FACTORY', 'Module candidate has no factory.');
  let bytes;
  try { bytes = Buffer.isBuffer(sourceBytes) ? sourceBytes : Buffer.from(sourceBytes); }
  catch { fail('INVALID_SOURCE_BYTES', 'Module source bytes are missing or invalid.'); }
  const actualHash = sha256(bytes);
  if (typeof sourceHash !== 'string' || !/^[a-f0-9]{64}$/i.test(sourceHash) || actualHash !== sourceHash.toLowerCase()) {
    fail('SOURCE_HASH_MISMATCH', 'Module source bytes do not match the candidate SHA-256.');
  }
  if (baseReceipt !== null && (!baseReceipt || typeof baseReceipt !== 'object' || typeof baseReceipt.id !== 'string' || typeof baseReceipt.version !== 'string' || !/^[a-f0-9]{64}$/i.test(baseReceipt.sourceHash || ''))) {
    fail('INVALID_BASE_RECEIPT', 'The expected prior module receipt is invalid.');
  }
  return { id, version, apiVersion, stateSchemaVersion, sourceBytes: bytes, sourceHash: actualHash, baseReceipt, create, maxSnapshotBytes };
}

class RendererModuleHost {
  constructor({ apiVersion, acquireApplyLease = async () => ({ acquired: false, reason: 'apply-lease-not-configured' }), maxSnapshotBytes = DEFAULT_MAX_SNAPSHOT_BYTES, now = () => new Date().toISOString() } = {}) {
    if (!Number.isInteger(apiVersion) || apiVersion < 1) throw new TypeError('A positive renderer host API version is required.');
    if (!Number.isInteger(maxSnapshotBytes) || maxSnapshotBytes < 1024) throw new TypeError('Snapshot bound must be at least 1024 bytes.');
    if (typeof acquireApplyLease !== 'function' || typeof now !== 'function') throw new TypeError('acquireApplyLease and now must be functions.');
    this.apiVersion = apiVersion;
    this.acquireApplyLease = acquireApplyLease;
    this.maxSnapshotBytes = maxSnapshotBytes;
    this.now = now;
    this.current = null;
    this.transitioning = false;
    this.queue = Promise.resolve();
  }

  receipt() {
    return this.current ? { ...this.current.receipt } : null;
  }

  applyCandidate(candidate) {
    const run = () => this.applyCandidateSerial(candidate);
    const result = this.queue.then(run, run);
    this.queue = result.then(() => undefined, () => undefined);
    return result;
  }

  disposeCurrent() {
    const run = async () => {
      if (!this.current) return { status: 'already-disposed', loaded: null };
      this.transitioning = true;
      const prior = this.current;
      try {
        const snapshot = boundedJsonClone(await prior.instance.snapshot(), this.maxSnapshotBytes);
        if (!snapshot || snapshot.schemaVersion !== prior.receipt.stateSchemaVersion) {
          fail('STATE_SCHEMA_MISMATCH', 'The active module returned a snapshot with an unexpected schema.');
        }
        await prior.instance.dispose();
        this.current = null;
        return { status: 'disposed', loaded: { ...prior.receipt }, stateSnapshot: snapshot };
      } finally {
        this.transitioning = false;
      }
    };
    const result = this.queue.then(run, run);
    this.queue = result.then(() => undefined, () => undefined);
    return result;
  }

  async applyCandidateSerial(candidate) {
    const descriptor = validateDescriptor(candidate, this.apiVersion, this.maxSnapshotBytes);
    const currentReceipt = this.receipt();
    if (!sameReceipt(descriptor.baseReceipt, currentReceipt)) {
      fail('STALE_BASE', 'The active module receipt changed since this candidate was prepared.');
    }

    if (this.transitioning) return { status: 'deferred', reason: 'module-transition', loaded: currentReceipt };
    const lease = await this.acquireApplyLease();
    if (!lease?.acquired) return { status: 'deferred', reason: String(lease?.reason || 'apply-lease-unavailable').slice(0, 160), loaded: currentReceipt };
    if (typeof lease.release !== 'function') fail('INVALID_APPLY_LEASE', 'An acquired apply lease must provide release().');

    this.transitioning = true;
    try {
      const previous = this.current;
      let snapshot = null;
      if (previous) {
        snapshot = boundedJsonClone(await previous.instance.snapshot(), this.maxSnapshotBytes);
        if (!snapshot || snapshot.schemaVersion !== previous.receipt.stateSchemaVersion) {
          fail('STATE_SCHEMA_MISMATCH', 'The active module returned a snapshot with an unexpected schema.');
        }
      }

      let instance = null;
      try {
        if (previous) await previous.instance.dispose();
        instance = descriptor.create();
        validateInstance(instance);
        if (snapshot) {
          if (descriptor.stateSchemaVersion !== snapshot.schemaVersion) fail('STATE_SCHEMA_MISMATCH', 'Candidate module cannot restore the active module state schema.');
          const restored = await instance.restore(boundedJsonClone(snapshot, this.maxSnapshotBytes));
          if (restored === false) fail('STATE_RESTORE_REJECTED', 'Candidate module rejected the active module state.');
        }
        await instance.initialize();
        const receipt = {
          id: descriptor.id,
          version: descriptor.version,
          apiVersion: descriptor.apiVersion,
          stateSchemaVersion: descriptor.stateSchemaVersion,
          sourceHash: descriptor.sourceHash,
          loadedAt: this.now(),
        };
        this.current = { descriptor, instance, receipt };
        return { status: 'applied', loaded: { ...receipt }, rolledBack: false };
      } catch (candidateError) {
        try { await instance?.dispose?.(); } catch {}
        if (!previous) {
          this.current = null;
          throw candidateError;
        }
        const restored = await this.restorePrevious(previous, snapshot);
        if (!restored.ok) {
          this.current = null;
          fail('ROLLBACK_FAILED', `Candidate failed and the prior module could not be restored (${String(restored.error?.message || restored.error).slice(0, 240)}).`);
        }
        this.current = restored.current;
        return {
          status: 'rolled-back',
          loaded: { ...restored.current.receipt },
          rejected: { id: descriptor.id, version: descriptor.version, sourceHash: descriptor.sourceHash },
          reason: String(candidateError?.message || candidateError).slice(0, 300),
          rolledBack: true,
        };
      }
    } finally {
      this.transitioning = false;
      await lease.release();
    }
  }

  async restorePrevious(previous, snapshot) {
    try {
      const instance = previous.descriptor.create();
      validateInstance(instance);
      if (snapshot) {
        const accepted = await instance.restore(boundedJsonClone(snapshot, this.maxSnapshotBytes));
        if (accepted === false) throw new Error('The previous module rejected its own saved state.');
      }
      await instance.initialize();
      return { ok: true, current: { ...previous, instance } };
    } catch (error) {
      return { ok: false, error };
    }
  }
}

function validateInstance(instance) {
  if (!instance || typeof instance !== 'object') fail('INVALID_MODULE_INSTANCE', 'Module factory did not return an instance.');
  for (const method of ['initialize', 'dispose', 'snapshot', 'restore']) {
    if (typeof instance[method] !== 'function') fail('INVALID_MODULE_INSTANCE', `Module instance is missing ${method}().`);
  }
}

function sameReceipt(expected, actual) {
  if (!expected || !actual) return expected === null && actual === null;
  return expected.id === actual.id && expected.version === actual.version && expected.sourceHash.toLowerCase() === actual.sourceHash.toLowerCase();
}

module.exports = { DEFAULT_MAX_SNAPSHOT_BYTES, RendererModuleHost, RendererModuleHostError, sha256 };

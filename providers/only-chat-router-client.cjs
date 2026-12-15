'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const STATE_SCHEMA = 1;
const MAX_BODY_BYTES = 2 * 1024 * 1024;
const MAX_MESSAGES = 2000;
const MAX_TEXT_CHARS = 100000;
const ROUTES = Object.freeze({
  exchange: '/api/account-router/exchange',
  profiles: '/api/account-router/profiles',
  chat: '/api/account-router/chat/completions',
  disconnect: '/api/account-router/disconnect',
});

function defaultOnlyChatDataDir({ platform = process.platform, env = process.env, home = os.homedir() } = {}) {
  if (platform === 'win32') return path.resolve(env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'OnlyChat');
  if (platform === 'darwin') return path.resolve(home, 'Library', 'Application Support', 'OnlyChat');
  return path.resolve(env.XDG_DATA_HOME || path.join(home, '.local', 'share'), 'only-chat');
}

function isRecord(value) { return Boolean(value && typeof value === 'object' && !Array.isArray(value)); }
function isUuid(value) { return typeof value === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value); }
function isId(value) { return typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/.test(value); }
function safeLabel(value, max) { return typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').trim().slice(0, max) : ''; }

function createHttpRequest({ endpoint, route, method, body, token, signal, timeoutMs = 15000 }) {
  const payload = body === undefined ? null : Buffer.from(JSON.stringify(body), 'utf8');
  if (payload && payload.length > MAX_BODY_BYTES) return Promise.reject(new Error('Only Chat 요청이 허용 크기를 초과했습니다.'));
  const headers = { accept: 'application/json' };
  if (payload) { headers['content-type'] = 'application/json'; headers['content-length'] = String(payload.length); }
  if (token) headers.authorization = `Bearer ${token}`;
  return new Promise((resolve, reject) => {
    let settled = false;
    let responseBytes = 0;
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      if (signal) signal.removeEventListener('abort', onAbort);
      if (error) reject(error); else resolve(value);
    };
    const request = http.request({
      protocol: 'http:', hostname: endpoint.host, port: endpoint.port,
      path: route, method, headers, timeout: timeoutMs,
    }, (response) => {
      const chunks = [];
      response.on('data', (chunk) => {
        responseBytes += chunk.length;
        if (responseBytes > MAX_BODY_BYTES) {
          response.destroy(new Error('Only Chat 응답이 허용 크기를 초과했습니다.'));
          return;
        }
        chunks.push(chunk);
      });
      response.on('end', () => {
        const statusCode = Number(response.statusCode || 0);
        if (statusCode < 200 || statusCode >= 300) {
          const statusError = new Error(statusCode === 401 ? 'Only Chat 연결이 만료되었거나 취소되었습니다. 다시 연결해 주세요.'
            : statusCode === 403 ? 'Only Chat에서 선택한 계정 공유를 확인해 주세요.'
              : statusCode === 409 ? 'Only Chat에서 계정 또는 모델 변경이 진행 중입니다. 잠시 후 다시 시도해 주세요.'
                : statusCode === 404 ? '현재 실행 중인 Only Chat에서 계정 라우터를 사용할 수 없습니다.'
                  : statusCode >= 500 ? 'Only Chat AI 서비스가 현재 응답하지 않습니다.'
                    : 'Only Chat 연결 요청을 완료하지 못했습니다.');
          statusError.code = `ONLY_CHAT_HTTP_${statusCode}`;
          finish(statusError);
          return;
        }
        try { finish(null, JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
        catch { finish(Object.assign(new Error('Only Chat에서 올바른 응답을 받지 못했습니다.'), { code: 'ONLY_CHAT_INVALID_RESPONSE' })); }
      });
      response.on('error', (error) => finish(error));
    });
    const onAbort = () => {
      const error = new Error('Only Chat 요청이 취소되었습니다.');
      error.code = 'ABORT_ERR';
      request.destroy(error);
      finish(error);
    };
    request.on('timeout', () => request.destroy(Object.assign(new Error('Only Chat 요청 시간이 초과되었습니다.'), { code: 'ONLY_CHAT_TIMEOUT' })));
    request.on('error', (error) => finish(error));
    if (signal?.aborted) { onAbort(); return; }
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
    if (payload) request.write(payload);
    request.end();
  });
}

class OnlyChatRouterClient {
  constructor({ dataDir, onlyChatDataDir = defaultOnlyChatDataDir(), safeStorage, request = createHttpRequest, fileSystem = fs, pidIsAlive = defaultPidIsAlive, processPathForPid = defaultProcessPathForPid } = {}) {
    if (typeof dataDir !== 'string' || !path.isAbsolute(dataDir)) throw new TypeError('Secom userData 폴더가 필요합니다.');
    if (typeof onlyChatDataDir !== 'string' || !path.isAbsolute(onlyChatDataDir)) throw new TypeError('Only Chat 데이터 폴더가 필요합니다.');
    this.dataDir = path.resolve(dataDir);
    this.onlyChatDataDir = path.resolve(onlyChatDataDir);
    this.storagePath = path.join(this.dataDir, 'only-chat-router-v1.json');
    this.endpointPath = path.join(this.onlyChatDataDir, 'runtime', 'endpoint.json');
    this.ownerPath = path.join(this.onlyChatDataDir, 'runtime', 'owner.json');
    this.safeStorage = safeStorage;
    this.request = request;
    this.fs = fileSystem;
    this.pidIsAlive = pidIsAlive;
    this.processPathForPid = processPathForPid;
    this._routerProfiles = [];
    this._routerSelectedProfileId = '';
    this._routerTokenCache = new Map();
    this._routerPendingPairing = new Map();
    this._lastCall = null;
    this.directTokenPath = path.join(this.dataDir, 'only-chat-router-direct-v1.json');
    this._loadDirectTokenCache();
  }

  _loadDirectTokenCache() {
    try {
      if (!this._encryptionAvailable() || !this.fs.existsSync(this.directTokenPath)) return;
      const raw = JSON.parse(this.fs.readFileSync(this.directTokenPath, 'utf8') || '{}');
      const entries = raw?.tokens && typeof raw.tokens === 'object' ? raw.tokens : {};
      for (const [accountId, b64] of Object.entries(entries)) {
        if (typeof b64 !== 'string' || !b64) continue;
        try {
          const dec = this.safeStorage.decryptString(Buffer.from(b64, 'base64'));
          if (dec) this._routerTokenCache.set(accountId, dec);
        } catch {}
      }
    } catch {}
  }

  _saveDirectTokenCache() {
    try {
      if (!this._encryptionAvailable()) return;
      this.fs.mkdirSync(this.dataDir, { recursive: true });
      const tokens = {};
      for (const [accountId, tok] of this._routerTokenCache.entries()) {
        if (typeof tok === 'string' && tok) {
          tokens[accountId] = this.safeStorage.encryptString(tok).toString('base64');
        }
      }
      this.fs.writeFileSync(this.directTokenPath, JSON.stringify({ v: 1, tokens }, null, 2), 'utf8');
    } catch {}
  }

  getEngineDiagnostics(savedCredentials = undefined) {
    let endpoint = null;
    try { endpoint = this._readEndpoint(); } catch {}
    const credentials = savedCredentials !== undefined ? savedCredentials : this._readCredentials();
    if (credentials && endpoint) {
      return {
        mode: 'onlychat-desktop',
        endpointUrl: `http://127.0.0.1:${endpoint.port}`,
        port: endpoint.port,
        pid: endpoint.pid,
        version: endpoint.version || null,
        paired: true,
        lastCall: this._lastCall ? { ...this._lastCall } : null,
      };
    }
    if (this._routerProfiles.length > 0) {
      return {
        mode: 'ai-account-router',
        endpointUrl: 'http://127.0.0.1:18880',
        port: 18880,
        pid: endpoint?.pid || null,
        version: endpoint?.version || null,
        desktopPort: endpoint?.port || null,
        paired: false,
        lastCall: this._lastCall ? { ...this._lastCall } : null,
      };
    }
    if (endpoint) {
      return {
        mode: 'onlychat-desktop',
        endpointUrl: `http://127.0.0.1:${endpoint.port}`,
        port: endpoint.port,
        pid: endpoint.pid,
        version: endpoint.version || null,
        paired: Boolean(credentials),
        lastCall: this._lastCall ? { ...this._lastCall } : null,
      };
    }
    return {
      mode: 'disconnected',
      endpointUrl: null,
      port: null,
      pid: null,
      version: null,
      paired: false,
      lastCall: this._lastCall ? { ...this._lastCall } : null,
    };
  }

  getState() {
    const saved = this._readCredentials();
    const engine = this.getEngineDiagnostics(saved);
    if (saved) return { ...this._publicState(saved, engine), engine };
    if (this._routerProfiles.length > 0) {
      return {
        connected: true,
        profiles: this._routerProfiles.map(p => ({ ...p })),
        selectedProfileId: this._routerSelectedProfileId || this._routerProfiles[0].id,
        status: 'router-connected',
        engine,
      };
    }
    return { connected: false, profiles: [], selectedProfileId: '', status: 'disconnected', engine };
  }

  async connect(pairCode) {
    if (!this._encryptionAvailable()) throw Object.assign(new Error('Windows 보안 저장소를 사용할 수 없어 Only Chat 연결을 저장하지 않았습니다.'), { code: 'SAFE_STORAGE_UNAVAILABLE' });
    if (this._readCredentials()) throw Object.assign(new Error('기존 Only Chat 연결을 먼저 해제하거나 새 프로필을 선택하세요.'), { code: 'ONLY_CHAT_ALREADY_CONNECTED' });
    if (typeof pairCode !== 'string' || !/^[A-Za-z0-9_-]{40,100}$/.test(pairCode.trim())) throw Object.assign(new Error('Only Chat에서 새 페어링 코드를 만들어 입력하세요.'), { code: 'PAIR_CODE_INVALID' });
    const endpoint = this._readEndpoint();
    const response = await this.request({ endpoint, route: ROUTES.exchange, method: 'POST', body: { code: pairCode.trim(), clientName: 'Secom Career Desk' } });
    const credentials = validateGrant(response);
    const selectedProfileId = credentials.profileIds[0] || '';
    this._writeCredentials({ ...credentials, selectedProfileId, profiles: [] });
    try {
      const profiles = await this._loadProfiles(endpoint, credentials);
      const selected = profiles.some(profile => profile.id === selectedProfileId) ? selectedProfileId : (profiles[0]?.id || '');
      const saved = { ...credentials, profiles, selectedProfileId: selected };
      this._writeCredentials(saved);
      return this._publicState(saved);
    } catch (error) {
      // The encrypted grant is already persisted; report a connected-but-unverified state and allow a later refresh.
      return { ...this._publicState(this._readCredentials()), warning: String(error?.message || '프로필을 불러오지 못했습니다.') };
    }
  }

  async refreshProfiles() {
    const credentials = this._requireCredentials();
    const endpoint = this._readEndpoint();
    const profiles = await this._loadProfiles(endpoint, credentials);
    const selectedProfileId = profiles.some(profile => profile.id === credentials.selectedProfileId) ? credentials.selectedProfileId : (profiles[0]?.id || '');
    const saved = { ...credentials, profiles, selectedProfileId };
    this._writeCredentials(saved);
    return this._publicState(saved);
  }

  async autoConnectIfNeeded() {
    try {
      const current = this.getState();
      if (current.connected && current.selectedProfileId) return current;
      if (current.connected && !current.selectedProfileId) {
        try { return await this.refreshProfiles(); } catch { return current; }
      }
      if (!this._encryptionAvailable()) return current;
      const endpoint = this._readEndpoint();
      const origin = `http://127.0.0.1:${endpoint.port}`;
      const localJson = (route, method, body) => new Promise((resolve, reject) => {
        const payload = body === undefined ? null : Buffer.from(JSON.stringify(body), 'utf8');
        const req = http.request({
          protocol: 'http:',
          hostname: endpoint.host,
          port: endpoint.port,
          path: route,
          method,
          timeout: 4000,
          headers: {
            accept: 'application/json',
            origin,
            ...(payload ? { 'content-type': 'application/json', 'content-length': String(payload.length) } : {}),
          },
        }, (res) => {
          const chunks = [];
          res.on('data', (c) => chunks.push(c));
          res.on('end', () => {
            const code = Number(res.statusCode || 0);
            try {
              const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
              if (code >= 200 && code < 300) resolve(parsed);
              else reject(Object.assign(new Error(parsed.error || `HTTP ${code}`), { statusCode: code, code: parsed.code }));
            } catch (err) { reject(err); }
          });
        });
        req.on('error', reject);
        req.on('timeout', () => req.destroy(new Error('timeout')));
        if (payload) req.write(payload);
        req.end();
      });

      const forAi = await localJson('/api/forai-feedback', 'GET');
      const available = Array.isArray(forAi?.availableProfiles) ? forAi.availableProfiles : [];
      const ready = available.filter(p => p && p.id && p.enabled !== false && p.availability === 'ready');
      const picked = ready.slice(0, 3).map(p => p.id);
      if (picked.length) {
        for (const profileId of picked) {
          try { await localJson('/api/account-router/share', 'POST', { profileId, enabled: true }); } catch {}
        }
        try {
          const pair = await localJson('/api/account-router/pair-code', 'POST', { profileIds: picked });
          if (pair?.code) return await this.connect(pair.code);
        } catch {}
      }
    } catch {}
    return this._connectDirectAccountRouter();
  }

  _directRouterJson(route, method = 'GET', body = undefined, token = null, signal = null, timeoutMs = 30000) {
    return new Promise((resolve, reject) => {
      const payload = body === undefined ? null : Buffer.from(JSON.stringify(body), 'utf8');
      const headers = {
        accept: 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(payload ? { 'content-type': 'application/json', 'content-length': String(payload.length) } : {}),
      };
      const req = http.request({
        protocol: 'http:',
        hostname: '127.0.0.1',
        port: 18880,
        path: route,
        method,
        timeout: timeoutMs,
        headers,
      }, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const code = Number(res.statusCode || 0);
          try {
            const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
            if (code >= 200 && code < 300) resolve(parsed);
            else reject(Object.assign(new Error(parsed?.error?.message || parsed?.error || `Router HTTP ${code}`), { statusCode: code, code: parsed?.error?.code || parsed?.code }));
          } catch (err) { reject(err); }
        });
      });
      if (signal) {
        const onAbort = () => req.destroy(Object.assign(new Error('Only Chat 요청이 취소되었습니다.'), { code: 'ABORT_ERR' }));
        if (signal.aborted) { onAbort(); return; }
        signal.addEventListener('abort', onAbort, { once: true });
      }
      req.on('error', reject);
      req.on('timeout', () => req.destroy(new Error('AI Account Router 요청 시간이 초과되었습니다.')));
      if (payload) req.write(payload);
      req.end();
    });
  }

  async _connectDirectAccountRouter() {
    try {
      const status = await this._directRouterJson('/api/v1/providers/status', 'GET', undefined, null, null, 3500);
      const accounts = Array.isArray(status?.accounts) ? status.accounts : [];
      const ready = accounts
        .filter(a => a && a.id && a.enabled !== false && a.availability === 'ready' && a.provider !== 'only-chat')
        .sort((a, b) => (Number(a.rank) || 999) - (Number(b.rank) || 999));
      if (!ready.length) return this.getState();
      this._routerProfiles = ready.map(a => ({
        id: a.id,
        name: safeLabel(`${a.name || a.provider} (${a.model || 'auto'})`, 100),
        email: safeLabel(a.email || '', 254) || null
      }));
      if (!this._routerProfiles.some(p => p.id === this._routerSelectedProfileId)) {
        this._routerSelectedProfileId = this._routerProfiles[0].id;
      }
      return this.getState();
    } catch {
      return this.getState();
    }
  }

  selectProfile(profileId) {
    const credentials = this._readCredentials();
    if (!credentials) {
      if (typeof profileId === 'string' && this._routerProfiles.some(profile => profile.id === profileId)) {
        this._routerSelectedProfileId = profileId;
        return this.getState();
      }
      throw Object.assign(new Error('Only Chat 또는 AI Account Router 계정을 선택하세요.'), { code: 'ONLY_CHAT_PROFILE_INVALID' });
    }
    if (typeof profileId !== 'string' || !credentials.profiles.some(profile => profile.id === profileId) || !credentials.profileIds.includes(profileId)) {
      throw Object.assign(new Error('Only Chat에서 공유한 계정을 선택하세요.'), { code: 'ONLY_CHAT_PROFILE_INVALID' });
    }
    const saved = { ...credentials, selectedProfileId: profileId };
    this._writeCredentials(saved);
    return this._publicState(saved);
  }

  async complete({ messages, signal } = {}) {
    validateMessages(messages);
    const credentials = this._readCredentials();
    if (credentials) {
      const profileId = credentials.selectedProfileId;
      if (!profileId || !credentials.profileIds.includes(profileId)) throw Object.assign(new Error('Only Chat 연결 설정에서 사용할 계정을 선택하세요.'), { code: 'ONLY_CHAT_PROFILE_REQUIRED' });
      const endpoint = this._readEndpoint();
      const endpointUrl = `http://127.0.0.1:${endpoint.port}`;
      try {
        const result = await this.request({ endpoint, route: ROUTES.chat, method: 'POST', token: credentials.accessToken, body: { profileId, messages }, signal });
        if (typeof result?.content !== 'string' || !result.content.trim()) throw Object.assign(new Error('Only Chat에서 빈 응답을 받았습니다.'), { code: 'ONLY_CHAT_EMPTY_RESPONSE' });
        const model = safeLabel(result.model, 120) || null;
        this._lastCall = { ok: true, mode: 'onlychat-desktop', endpointUrl, model, timestamp: Date.now(), error: null };
        return { text: result.content, model, usageReported: false };
      } catch (error) {
        this._lastCall = { ok: false, mode: 'onlychat-desktop', endpointUrl, model: null, timestamp: Date.now(), error: safeLabel(error?.message || 'Only Chat 요청 실패', 160) };
        throw error;
      }
    }

    if (!this._routerSelectedProfileId) {
      await this._connectDirectAccountRouter();
    }
    const accountId = this._routerSelectedProfileId;
    if (!accountId) {
      throw Object.assign(new Error('사용 가능한 AI Account Router 계정을 찾지 못했습니다.'), { code: 'ONLY_CHAT_PROFILE_REQUIRED' });
    }
    let token = this._routerTokenCache.get(accountId);
    if (!token) {
      let pairing = this._routerPendingPairing.get(accountId);
      if (!pairing || Date.now() > (pairing.expiresAt || 0)) {
        pairing = await this._directRouterJson('/api/v1/apps/pair', 'POST', {
          appId: 'secom-career-desk',
          appName: 'Secom Career Desk',
          accountId,
          capabilities: ['chat.complete']
        }, null, signal, 8000);
        if (pairing?.pairingId && pairing?.pairingSecret) {
          this._routerPendingPairing.set(accountId, {
            pairingId: pairing.pairingId,
            pairingSecret: pairing.pairingSecret,
            expiresAt: Date.now() + Math.max(30, Number(pairing.expiresInSeconds || 300) - 10) * 1000
          });
        }
      }
      if (pairing?.pairingId && pairing?.pairingSecret) {
        const statusRes = await this._directRouterJson('/api/v1/apps/pair/status', 'POST', {
          pairingId: pairing.pairingId,
          pairingSecret: pairing.pairingSecret
        }, null, signal, 8000);
        if (statusRes?.state === 'approved' && statusRes?.token) {
          token = statusRes.token;
          this._routerTokenCache.set(accountId, token);
          this._routerPendingPairing.delete(accountId);
          this._saveDirectTokenCache();
        } else {
          throw Object.assign(new Error('AI Account Router 창에서 "Secom Career Desk" 1회 연결 승인이 필요합니다. 승인 후에는 다시 묻지 않고 자동 연결됩니다.'), { code: 'ROUTER_APPROVAL_REQUIRED' });
        }
      }
    }
    try {
      const result = await this._directRouterJson('/api/v1/apps/complete', 'POST', {
        accountId,
        request: { messages }
      }, token, signal, 120000);
      const content = result?.choices?.[0]?.message?.content || result?.content || '';
      if (typeof content !== 'string' || !content.trim()) {
        throw Object.assign(new Error('AI Account Router에서 빈 응답을 받았습니다.'), { code: 'ONLY_CHAT_EMPTY_RESPONSE' });
      }
      const model = safeLabel(result?.model || accountId, 120) || null;
      this._lastCall = { ok: true, mode: 'ai-account-router', endpointUrl: 'http://127.0.0.1:18880', model, timestamp: Date.now(), error: null };
      return { text: content, model, usageReported: false };
    } catch (error) {
      this._lastCall = { ok: false, mode: 'ai-account-router', endpointUrl: 'http://127.0.0.1:18880', model: null, timestamp: Date.now(), error: safeLabel(error?.message || 'AI Account Router 요청 실패', 160) };
      throw error;
    }
  }

  async disconnect() {
    const credentials = this._requireCredentials();
    const endpoint = this._readEndpoint();
    try {
      await this.request({ endpoint, route: ROUTES.disconnect, method: 'POST', token: credentials.accessToken, body: { grantId: credentials.grantId } });
    } catch (error) {
      if (error?.code !== 'ONLY_CHAT_HTTP_401') throw error;
    }
    try { this.fs.unlinkSync(this.storagePath); }
    catch (error) { if (error.code !== 'ENOENT') throw Object.assign(new Error('Only Chat 연결은 취소했지만 세콤의 암호화 연결 파일을 지우지 못했습니다.'), { code: 'ONLY_CHAT_STORAGE_DELETE_FAILED' }); }
    return { connected: false, profiles: [], selectedProfileId: '', status: 'disconnected', engine: this.getEngineDiagnostics() };
  }

  _loadProfiles(endpoint, credentials) {
    return this.request({ endpoint, route: ROUTES.profiles, method: 'GET', token: credentials.accessToken }).then((response) => {
      if (!Array.isArray(response?.profiles)) throw Object.assign(new Error('Only Chat에서 프로필 목록을 받지 못했습니다.'), { code: 'ONLY_CHAT_INVALID_PROFILES' });
      return response.profiles.filter(profile => isId(profile?.id) && credentials.profileIds.includes(profile.id))
        .map(profile => ({ id: profile.id, name: safeLabel(profile.name, 100) || '이름 없는 계정', email: safeLabel(profile.email, 254) || null }));
    });
  }

  _readEndpoint() {
    let value, owner;
    try {
      const stat = this.fs.statSync(this.endpointPath);
      if (stat.size > 8192) throw new Error('endpoint too large');
      value = JSON.parse(this.fs.readFileSync(this.endpointPath, 'utf8'));
      owner = JSON.parse(this.fs.readFileSync(this.ownerPath, 'utf8'));
    } catch { throw Object.assign(new Error('Only Chat을 실행한 뒤 연결을 다시 시도하세요.'), { code: 'ONLY_CHAT_NOT_RUNNING' }); }
    const endpointDataDir = typeof value?.dataDir === 'string' ? path.resolve(value.dataDir) : '';
    const expectedDir = this.onlyChatDataDir;
    const sameDir = process.platform === 'win32' ? endpointDataDir.toLowerCase() === expectedDir.toLowerCase() : endpointDataDir === expectedDir;
    const processPath = Number.isSafeInteger(value?.pid) ? this.processPathForPid(value.pid) : '';
    if (value?.schemaVersion !== 1 || owner?.schemaVersion !== 1 || !isUuid(value.ownerId) || owner.ownerId !== value.ownerId ||
        !Number.isSafeInteger(value.pid) || value.pid < 1 || owner.pid !== value.pid || owner.role !== 'desktop' ||
        value.host !== '127.0.0.1' || !Number.isInteger(value.port) || value.port < 1 || value.port > 65535 ||
        value.url !== `http://127.0.0.1:${value.port}` || !sameDir || !this.pidIsAlive(value.pid) || !isOnlyChatExecutablePath(processPath)) {
      throw Object.assign(new Error('Only Chat 런타임 주소를 확인할 수 없습니다. Only Chat을 실행한 뒤 다시 시도하세요.'), { code: 'ONLY_CHAT_ENDPOINT_INVALID' });
    }
    return { host: '127.0.0.1', port: value.port, ownerId: value.ownerId, pid: value.pid, version: safeLabel(value.version, 40) || null };
  }

  _readCredentials() {
    try {
      const envelope = JSON.parse(this.fs.readFileSync(this.storagePath, 'utf8'));
      if (envelope?.schemaVersion !== STATE_SCHEMA || typeof envelope.ciphertext !== 'string' || !this._encryptionAvailable()) return null;
      const text = this.safeStorage.decryptString(Buffer.from(envelope.ciphertext, 'base64'));
      return validateStoredCredentials(JSON.parse(text));
    } catch { return null; }
  }

  _writeCredentials(credentials) {
    if (!this._encryptionAvailable()) throw Object.assign(new Error('Windows 보안 저장소를 사용할 수 없어 Only Chat 연결을 저장하지 않았습니다.'), { code: 'SAFE_STORAGE_UNAVAILABLE' });
    const validated = validateStoredCredentials(credentials);
    const ciphertext = this.safeStorage.encryptString(JSON.stringify(validated)).toString('base64');
    const envelope = JSON.stringify({ schemaVersion: STATE_SCHEMA, ciphertext });
    this.fs.mkdirSync(this.dataDir, { recursive: true });
    const temporary = `${this.storagePath}.${process.pid}.${crypto.randomUUID()}.tmp`;
    try {
      this.fs.writeFileSync(temporary, envelope, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
      this.fs.renameSync(temporary, this.storagePath);
    } catch (error) {
      try { this.fs.unlinkSync(temporary); } catch {}
      throw Object.assign(new Error('Only Chat 연결을 세콤의 보안 저장소에 기록하지 못했습니다.'), { code: 'ONLY_CHAT_STORAGE_WRITE_FAILED', cause: error });
    }
  }

  _encryptionAvailable() { try { return Boolean(this.safeStorage?.isEncryptionAvailable?.()); } catch { return false; } }
  _requireCredentials() {
    const credentials = this._readCredentials();
    if (!credentials) throw Object.assign(new Error('Only Chat 연결이 없습니다. 연결 버튼에서 페어링 코드를 입력하세요.'), { code: 'ONLY_CHAT_NOT_CONNECTED' });
    return credentials;
  }
  _publicState(credentials, engine = null) {
    return {
      connected: true,
      profiles: credentials.profiles.map(profile => ({ ...profile })),
      selectedProfileId: credentials.selectedProfileId || '',
      selectedProfile: credentials.profiles.find(profile => profile.id === credentials.selectedProfileId)?.name || '',
      status: credentials.selectedProfileId ? 'ready' : 'choose-profile',
      engine: engine || this.getEngineDiagnostics(credentials),
    };
  }
}

function validateGrant(response) {
  if (!isRecord(response) || typeof response.accessToken !== 'string' || !/^[A-Za-z0-9_-]{40,100}$/.test(response.accessToken) ||
      !isUuid(response.grantId) || !Array.isArray(response.profiles) || !response.profiles.length || response.profiles.length > 20 ||
      response.profiles.some(id => !isId(id))) {
    throw Object.assign(new Error('Only Chat에서 유효한 페어링 응답을 받지 못했습니다.'), { code: 'ONLY_CHAT_INVALID_GRANT' });
  }
  return { schemaVersion: STATE_SCHEMA, grantId: response.grantId, accessToken: response.accessToken, profileIds: [...new Set(response.profiles)], profiles: [], selectedProfileId: '' };
}

function validateStoredCredentials(value) {
  if (!isRecord(value) || value.schemaVersion !== STATE_SCHEMA || !isUuid(value.grantId) || typeof value.accessToken !== 'string' ||
      !/^[A-Za-z0-9_-]{40,100}$/.test(value.accessToken) || !Array.isArray(value.profileIds) || value.profileIds.length < 1 || value.profileIds.length > 20 ||
      value.profileIds.some(id => !isId(id)) || !Array.isArray(value.profiles) || typeof (value.selectedProfileId || '') !== 'string' ||
      (value.selectedProfileId && !value.profileIds.includes(value.selectedProfileId))) throw new Error('Stored Only Chat grant is invalid.');
  const profiles = value.profiles.filter(profile => isId(profile?.id) && value.profileIds.includes(profile.id)).slice(0, 20)
    .map(profile => ({ id: profile.id, name: safeLabel(profile.name, 100) || '이름 없는 계정', email: safeLabel(profile.email, 254) || null }));
  return { schemaVersion: STATE_SCHEMA, grantId: value.grantId, accessToken: value.accessToken, profileIds: [...new Set(value.profileIds)], profiles, selectedProfileId: value.selectedProfileId || '' };
}

function validateMessages(messages) {
  if (!Array.isArray(messages) || messages.length < 1 || messages.length > MAX_MESSAGES || messages.some(message => !isRecord(message) || !['system', 'developer', 'user', 'assistant'].includes(message.role) || typeof message.content !== 'string')) {
    throw Object.assign(new Error('Only Chat에 전달할 대화 형식이 올바르지 않습니다.'), { code: 'ONLY_CHAT_MESSAGES_INVALID' });
  }
  const size = messages.reduce((total, message) => total + Buffer.byteLength(message.content, 'utf8'), 0);
  if (size > MAX_TEXT_CHARS) throw Object.assign(new Error('Only Chat에 전달할 대화가 허용 크기를 초과했습니다.'), { code: 'ONLY_CHAT_MESSAGES_TOO_LARGE' });
}

function defaultPidIsAlive(pid) {
  try { process.kill(pid, 0); return true; }
  catch (error) { return error.code === 'EPERM'; }
}

function defaultProcessPathForPid(pid) {
  if (process.platform !== 'win32' || !Number.isSafeInteger(pid) || pid < 1) return '';
  try {
    const command = `$p=Get-CimInstance Win32_Process -Filter 'ProcessId = ${pid}'; if($p){$p.ExecutablePath}`;
    return execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], { encoding: 'utf8', timeout: 3000, windowsHide: true }).trim();
  } catch { return ''; }
}

function isOnlyChatExecutablePath(executablePath, { platform = process.platform, env = process.env, home = os.homedir() } = {}) {
  if (platform !== 'win32' || typeof executablePath !== 'string' || !executablePath) return platform !== 'win32';
  const programs = path.resolve(env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'Programs');
  const actual = path.resolve(executablePath);
  const relative = path.relative(programs, actual).split(path.sep);
  return relative.length === 2 && /^OnlyChat-Electron-[A-Za-z0-9.-]+$/i.test(relative[0]) && /^Only Chat\.exe$/i.test(relative[1]);
}

module.exports = { OnlyChatRouterClient, createHttpRequest, defaultOnlyChatDataDir, isOnlyChatExecutablePath, validateMessages, validateGrant, validateStoredCredentials, ROUTES };

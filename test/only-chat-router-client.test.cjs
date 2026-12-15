'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { OnlyChatRouterClient } = require('../providers/only-chat-router-client.cjs');

function createMockSafeStorage() {
  return {
    isEncryptionAvailable: () => true,
    encryptString: (text) => Buffer.from(text, 'utf8'),
    decryptString: (buf) => buf.toString('utf8'),
  };
}

function createTempDirs() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'secom-onlychat-test-'));
  const dataDir = path.join(root, 'secom-data');
  const onlyChatDataDir = path.join(root, 'onlychat-data');
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(path.join(onlyChatDataDir, 'runtime'), { recursive: true });
  return { root, dataDir, onlyChatDataDir };
}

function writeEndpointFiles(onlyChatDataDir, port = 43210, pid = 12345) {
  const ownerId = '11111111-2222-4333-8444-555555555555';
  fs.writeFileSync(
    path.join(onlyChatDataDir, 'runtime', 'endpoint.json'),
    JSON.stringify({
      schemaVersion: 1,
      ownerId,
      pid,
      host: '127.0.0.1',
      port,
      url: `http://127.0.0.1:${port}`,
      dataDir: onlyChatDataDir,
      version: '1.2.3',
    }),
    'utf8'
  );
  fs.writeFileSync(
    path.join(onlyChatDataDir, 'runtime', 'owner.json'),
    JSON.stringify({
      schemaVersion: 1,
      ownerId,
      pid,
      role: 'desktop',
    }),
    'utf8'
  );
}

function fakeOnlyChatExePath() {
  if (process.platform !== 'win32') return '/usr/bin/only-chat';
  const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return path.join(local, 'Programs', 'OnlyChat-Electron-1.2.3', 'Only Chat.exe');
}

test('OnlyChatRouterClient reports onlychat-desktop diagnostics and records lastCall on complete', async () => {
  const { root, dataDir, onlyChatDataDir } = createTempDirs();
  try {
    writeEndpointFiles(onlyChatDataDir, 45678, 9999);
    const client = new OnlyChatRouterClient({
      dataDir,
      onlyChatDataDir,
      safeStorage: createMockSafeStorage(),
      pidIsAlive: (pid) => pid === 9999,
      processPathForPid: () => fakeOnlyChatExePath(),
      request: async ({ route }) => {
        if (route === '/api/account-router/exchange') {
          return {
            grantId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
            accessToken: 'A'.repeat(48),
            profiles: ['prof-1'],
          };
        }
        if (route === '/api/account-router/profiles') {
          return {
            profiles: [{ id: 'prof-1', name: 'Test Profile', email: 'test@example.com' }],
          };
        }
        if (route === '/api/account-router/chat/completions') {
          return { content: '안녕하세요, 테스트 응답입니다.', model: 'gemini-3.7-flash' };
        }
        throw new Error(`Unexpected route: ${route}`);
      },
    });

    const connected = await client.connect('B'.repeat(48));
    assert.equal(connected.connected, true);
    assert.equal(connected.selectedProfileId, 'prof-1');

    const beforeCall = client.getState();
    assert.equal(beforeCall.engine.mode, 'onlychat-desktop');
    assert.equal(beforeCall.engine.port, 45678);
    assert.equal(beforeCall.engine.endpointUrl, 'http://127.0.0.1:45678');
    assert.equal(beforeCall.engine.pid, 9999);
    assert.equal(beforeCall.engine.lastCall, null);

    const completion = await client.complete({
      messages: [{ role: 'user', content: '테스트' }],
    });
    assert.equal(completion.text, '안녕하세요, 테스트 응답입니다.');

    const afterCall = client.getState();
    assert.equal(afterCall.engine.lastCall.ok, true);
    assert.equal(afterCall.engine.lastCall.mode, 'onlychat-desktop');
    assert.equal(afterCall.engine.lastCall.model, 'gemini-3.7-flash');
    assert.equal(afterCall.engine.lastCall.error, null);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('OnlyChatRouterClient reports ai-account-router diagnostics when router fallback profiles are active', () => {
  const { root, dataDir, onlyChatDataDir } = createTempDirs();
  try {
    const client = new OnlyChatRouterClient({
      dataDir,
      onlyChatDataDir,
      safeStorage: createMockSafeStorage(),
      pidIsAlive: () => false,
      processPathForPid: () => '',
    });
    client._routerProfiles = [{ id: 'codex-1', name: 'Codex (gpt-5)', email: null }];
    client._routerSelectedProfileId = 'codex-1';

    const state = client.getState();
    assert.equal(state.connected, true);
    assert.equal(state.status, 'router-connected');
    assert.equal(state.engine.mode, 'ai-account-router');
    assert.equal(state.engine.port, 18880);
    assert.equal(state.engine.endpointUrl, 'http://127.0.0.1:18880');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('OnlyChatRouterClient reports disconnected diagnostics when neither endpoint nor router profiles exist', () => {
  const { root, dataDir, onlyChatDataDir } = createTempDirs();
  try {
    const client = new OnlyChatRouterClient({
      dataDir,
      onlyChatDataDir,
      safeStorage: createMockSafeStorage(),
      pidIsAlive: () => false,
      processPathForPid: () => '',
    });

    const state = client.getState();
    assert.equal(state.connected, false);
    assert.equal(state.status, 'disconnected');
    assert.equal(state.engine.mode, 'disconnected');
    assert.equal(state.engine.port, null);
    assert.equal(state.engine.endpointUrl, null);
    assert.equal(state.engine.lastCall, null);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('OnlyChatRouterClient records failure diagnostics in engine.lastCall when complete fails', async () => {
  const { root, dataDir, onlyChatDataDir } = createTempDirs();
  try {
    writeEndpointFiles(onlyChatDataDir, 45678, 9999);
    const client = new OnlyChatRouterClient({
      dataDir,
      onlyChatDataDir,
      safeStorage: createMockSafeStorage(),
      pidIsAlive: (pid) => pid === 9999,
      processPathForPid: () => fakeOnlyChatExePath(),
      request: async ({ route }) => {
        if (route === '/api/account-router/exchange') {
          return {
            grantId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
            accessToken: 'A'.repeat(48),
            profiles: ['prof-1'],
          };
        }
        if (route === '/api/account-router/profiles') {
          return {
            profiles: [{ id: 'prof-1', name: 'Test Profile', email: 'test@example.com' }],
          };
        }
        if (route === '/api/account-router/chat/completions') {
          throw new Error('Only Chat 엔진 응답 시간 초과');
        }
        throw new Error(`Unexpected route: ${route}`);
      },
    });

    await client.connect('B'.repeat(48));
    await assert.rejects(
      () => client.complete({ messages: [{ role: 'user', content: '실패 테스트' }] }),
      /Only Chat 엔진 응답 시간 초과/
    );

    const afterFailure = client.getState();
    assert.equal(afterFailure.engine.mode, 'onlychat-desktop');
    assert.equal(afterFailure.engine.endpointUrl, 'http://127.0.0.1:45678');
    assert.equal(afterFailure.engine.lastCall.ok, false);
    assert.equal(afterFailure.engine.lastCall.mode, 'onlychat-desktop');
    assert.equal(afterFailure.engine.lastCall.model, null);
    assert.match(afterFailure.engine.lastCall.error, /Only Chat 엔진 응답 시간 초과/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('OnlyChatRouterClient includes engine diagnostics across connect, refreshProfiles, selectProfile, and disconnect', async () => {
  const { root, dataDir, onlyChatDataDir } = createTempDirs();
  try {
    writeEndpointFiles(onlyChatDataDir, 45679, 8888);
    const client = new OnlyChatRouterClient({
      dataDir,
      onlyChatDataDir,
      safeStorage: createMockSafeStorage(),
      pidIsAlive: (pid) => pid === 8888,
      processPathForPid: () => fakeOnlyChatExePath(),
      request: async ({ route }) => {
        if (route === '/api/account-router/exchange') {
          return {
            grantId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
            accessToken: 'A'.repeat(48),
            profiles: ['prof-1', 'prof-2'],
          };
        }
        if (route === '/api/account-router/profiles') {
          return {
            profiles: [
              { id: 'prof-1', name: 'Profile One', email: 'one@example.com' },
              { id: 'prof-2', name: 'Profile Two', email: 'two@example.com' },
            ],
          };
        }
        if (route === '/api/account-router/disconnect') {
          return { ok: true };
        }
        throw new Error(`Unexpected route: ${route}`);
      },
    });

    const connected = await client.connect('B'.repeat(48));
    assert.equal(connected.engine.mode, 'onlychat-desktop');
    assert.equal(connected.engine.port, 45679);

    const refreshed = await client.refreshProfiles();
    assert.equal(refreshed.engine.mode, 'onlychat-desktop');
    assert.equal(refreshed.profiles.length, 2);

    const selected = client.selectProfile('prof-2');
    assert.equal(selected.selectedProfileId, 'prof-2');
    assert.equal(selected.engine.mode, 'onlychat-desktop');

    const disconnected = await client.disconnect();
    assert.equal(disconnected.connected, false);
    assert.equal(disconnected.engine.mode, 'onlychat-desktop');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('OnlyChatRouterClient reports ai-account-router when router fallback is active even if endpoint.json exists', () => {
  const { root, dataDir, onlyChatDataDir } = createTempDirs();
  try {
    writeEndpointFiles(onlyChatDataDir, 50471, 30964);
    const client = new OnlyChatRouterClient({
      dataDir,
      onlyChatDataDir,
      safeStorage: createMockSafeStorage(),
      pidIsAlive: (pid) => pid === 30964,
      processPathForPid: () => fakeOnlyChatExePath(),
    });
    client._routerProfiles = [{ id: 'gemini-1', name: 'Gemini (flash)', email: null }];
    client._routerSelectedProfileId = 'gemini-1';

    const state = client.getState();
    assert.equal(state.connected, true);
    assert.equal(state.status, 'router-connected');
    assert.equal(state.engine.mode, 'ai-account-router');
    assert.equal(state.engine.port, 18880);
    assert.equal(state.engine.endpointUrl, 'http://127.0.0.1:18880');
    assert.equal(state.engine.desktopPort, 50471);
    assert.equal(state.engine.paired, false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

const { app, BrowserWindow, WebContentsView, ipcMain, safeStorage, shell, session, dialog, Notification, nativeImage, clipboard } = require('electron');
const { spawn } = require('node:child_process');
const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const crypto = require('node:crypto');
const { pathToFileURL, fileURLToPath } = require('node:url');
app.commandLine.appendSwitch('disable-gpu-shader-disk-cache');
const hiddenSmokeRequested = process.argv.some((arg) => ['--smoke-ui', '--smoke-google-loopback', '--smoke-agent-bridge', '--smoke-agent-bridge-ipc-miss', '--smoke-career-library-context', '--smoke-aside-mcp', '--smoke-aside-chat', '--smoke-user-flow', '--smoke-browser', '--smoke-chatgpt-recovery', '--smoke-self-intro'].includes(arg));
const hiddenSmokeRendererErrors = [];
function writeHiddenSmokeError(error) {
  if (!hiddenSmokeRequested) return false;
  const outputArg = process.argv.find((arg) => arg.startsWith('--smoke-output='));
  const outputDir = outputArg ? path.resolve(outputArg.slice('--smoke-output='.length)) : os.tmpdir();
  try {
    fs.mkdirSync(outputDir, { recursive: true });
    fs.writeFileSync(path.join(outputDir, 'secom-hidden-smoke-error.json'), JSON.stringify({ name: error?.name || 'Error', message: String(error?.message || error).slice(0, 1000), stack: String(error?.stack || '').slice(0, 3000), rendererErrors: hiddenSmokeRendererErrors.slice(-40), at: new Date().toISOString() }, null, 2));
  } catch {}
  app.exit(1);
  return true;
}
process.on('uncaughtException', (error) => { if (!writeHiddenSmokeError(error)) { console.error('Secom main process error:', error); app.exit(1); } });
process.on('unhandledRejection', (reason) => { if (!writeHiddenSmokeError(reason instanceof Error ? reason : new Error(String(reason)))) console.error('Secom main process rejection:', reason); });
const { isGoogleQuotaResponse, quotaResponseSummary } = require('./gmail-monitor-core.cjs');
const { GOOGLE_GMAIL_SCOPE, GOOGLE_ACCOUNT_SCOPES, googleScopesForFeatures, normalizeGoogleScopes, hasGoogleScope, needsGoogleAuthorization, canStartGoogleAuthorization } = require('./google-auth-core.cjs');
const { createGoogleWorkspaceService } = require('./google-workspace-service.cjs');
const { startSecomMcpServer } = require('./secom-mcp-server.cjs');
const { getLiveUpdateBlocker } = require('./evolution/live-update-guard.cjs');
const { OnlyChatRouterClient } = require('./providers/only-chat-router-client.cjs');
const officeParser = require('officeparser');
const { readAppCatalog, readPromoDrafts, readWorkInbox, blockerReminder } = require('./app-catalog-core.cjs');
const promoQueueCore = require('./promo-queue-core.cjs');
const salesCore = require('./sales-core.cjs');
const globalCore = require('./global-core.cjs');
const { readInquiries, localAnswer } = require('./local-answer-core.cjs');
const { createClassCalendarService } = require('./calendar-reminder-core.cjs');
const { isSafeOfficialSource, parseExamScheduleNotice, extractOfficialAttachmentUrls, parseExamScheduleOfficeAst } = require('./exam-schedule-core.cjs');
const { syncSharedExamCatalog } = require('./shared-schedule-core.cjs');
const { CATEGORIES, CATEGORY_IDS, classifyByTitle, normalizeAssignments, rankEntries, shouldLoadCareerLibraryContext, requestedSecomPersonaSourceNames, readRequestedSecomPersonaSources, rankPermittedCareerEntries } = require('./career-library-core.cjs');
const { PUBLISH_HANDOFFS_FILENAME, createPublishHandoffService } = require('./publish-handoff-core.cjs');
let windowRef;
let browserView;
let browserSession;
let chatgpt;
let createChatGPTClient;
let chatGPTStorageMode = 'primary';
let onlyChatRouter;
let onlyChatMutationInFlight = false;
let onlyChatRequestsInFlight = 0;
const onlyChatActiveControllers = new Set();
let activeRequest;
let googleAccessToken = '';
let googleAccessTokenExpiresAt = 0;
let googleAccessTokenContext = '';
let pendingGoogleConnection = null;
let googleAuthKeepAlive = false;
let googleWorkspaceService;
let gmailAccessToken = '';
let gmailAccessTokenExpiresAt = 0;
let gmailMonitorTimer;
let gmailCheckInFlight = false;
let localWorkspaceFolder = '';
let classCalendarService;
const localCareerResources = new Map();
const careerLibraryItems = new Map();
let agentBridgeServer;
let agentBridgeInfoPath = '';
let activeAsideTaskChild;
let activeAsideRunCancelled = false;
let liveUiWatcher;
let liveUiStyleKey;
let liveUiDir = '';
let liveUpdateInFlight = false;
let liveUpdateRetryTimer;
let lastLiveUpdateDeferredKey = '';
let rendererLoadCount = 0;
let rendererReady = false;
let rendererChatReady = false;
const liveRendererAllowlist = new Set([
  'tracker-ui.js', 'ai-ui.js', 'browser-agent-ui.js', 'drive-ui.js', 'gmail-monitor-ui.js',
  'task-queue-ui.js', 'career-library-ui.js', 'portfolio-board-ui.js', 'creator-coach-ui.js', 'workbench-ui.js',
  'live-feature-bundle.js', 'live-update-state.js', 'only-chat-provider-ui.js',
]);
const pendingAgentChats = new Map();
const AGENT_CHAT_TIMEOUT_MS = 19 * 60 * 1000;
let smokeProfile = '';
const smokeAgentBridgeIpcMiss = process.argv.includes('--smoke-agent-bridge-ipc-miss');
let smokeAgentBridgeIpcMissConsumed = false;
let agentBridgeRendererRetryCount = 0;
const smokeAgentBridge = process.argv.includes('--smoke-agent-bridge') || smokeAgentBridgeIpcMiss;
function settleAgentChat(id, result, { cancel = false } = {}) {
  const pending = pendingAgentChats.get(String(id));
  if (!pending || pending.settled) return false;
  pending.settled = true;
  clearTimeout(pending.timer);
  clearTimeout(pending.acceptTimer);
  pendingAgentChats.delete(String(id));
  if (cancel) {
    try { pending.controller.abort(new Error(String(result.error || 'Secom chat request cancelled.'))); } catch { pending.controller.abort(); }
    if (windowRef && !windowRef.isDestroyed() && !windowRef.webContents.isDestroyed()) {
      windowRef.webContents.send('agent:chat-cancel', { id: String(id), reason: String(result.code || 'cancelled') });
    }
  }
  pending.resolve(result);
  return true;
}
function cancelAgentChat(id, reason = 'cancelled') {
  const messages = {
    timeout: 'Secom 채팅 요청이 시간 제한에 도달해 취소됐어요. 다시 요청할 수 있습니다.',
    cancelled: 'Secom 채팅 요청이 취소됐어요.',
    client_disconnected: '요청을 보낸 연결이 종료되어 Secom 채팅을 취소했어요.',
    app_closing: 'Secom이 종료되어 채팅 요청을 취소했어요.',
  };
  return settleAgentChat(id, { error: messages[reason] || messages.cancelled, code: reason }, { cancel: true });
}
function notificationText(value, limit) {
  return String(value ?? '')
    .replace(/\b(?:Bearer\s+)?(?:ya29\.[A-Za-z0-9_-]{10,}|sk-[A-Za-z0-9_-]{16,}|AIza[A-Za-z0-9_-]{20,})\b/gi, '[숨김]')
    .replace(/\b(access[_ -]?token|refresh[_ -]?token|client[_ -]?secret|password|비밀번호|인증번호|otp|authorization[_ -]?code|oauth[_ -]?code)\b\s*[:=]\s*[^\s,;]+/gi, '$1: [숨김]')
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, limit);
}
const localWorkspaceSettings = () => path.join(app.getPath('userData'), 'local-workspace.json');
const localCareerResourcesFile = () => path.join(app.getPath('userData'), 'career-resource-links.json');
const careerLibraryCatalogFile = () => path.join(app.getPath('userData'), 'career-library-catalog.json');
const careerLibraryRoot = () => path.join(app.getPath('documents'), 'Secom Career Library');
const careerImportExtensions = new Set(['.pdf','.doc','.docx','.ppt','.pptx','.xls','.xlsx','.odt','.odp','.ods','.rtf','.csv','.md','.txt','.html','.htm','.hwp','.hwpx','.png','.jpg','.jpeg','.webp','.gif','.svg']);
async function persistCareerResourceLinks() {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows 보안 저장소를 사용할 수 없어 로컬 바로가기를 저장하지 않았습니다.');
  const encrypted = safeStorage.encryptString(JSON.stringify([...localCareerResources])).toString('base64');
  await fs.promises.mkdir(app.getPath('userData'), { recursive: true });
  await fs.promises.writeFile(localCareerResourcesFile(), encrypted, { encoding: 'utf8', mode: 0o600 });
}
async function restoreCareerResourceLinks() {
  if (!safeStorage.isEncryptionAvailable()) return;
  try {
    const encoded = await fs.promises.readFile(localCareerResourcesFile(), 'utf8');
    const entries = JSON.parse(safeStorage.decryptString(Buffer.from(encoded, 'base64')));
    for (const [token, resource] of Array.isArray(entries) ? entries.slice(0, 500) : []) {
      if (/^[\da-f-]{36}$/i.test(token) && resource && typeof resource.path === 'string' && path.isAbsolute(resource.path) && ['file', 'folder'].includes(resource.kind)) localCareerResources.set(token, resource);
    }
  } catch { /* Missing or unavailable encrypted registry: ask the user to relink files. */ }
}
async function persistCareerLibraryCatalog() {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows 보안 저장소를 사용할 수 없어 로컬 라이브러리 색인을 저장할 수 없습니다.');
  const encrypted = safeStorage.encryptString(JSON.stringify([...careerLibraryItems])).toString('base64');
  await fs.promises.mkdir(app.getPath('userData'), { recursive: true });
  await fs.promises.writeFile(careerLibraryCatalogFile(), encrypted, { encoding: 'utf8', mode: 0o600 });
}
async function restoreCareerLibraryCatalog() {
  if (!safeStorage.isEncryptionAvailable()) return;
  try {
    const encoded = await fs.promises.readFile(careerLibraryCatalogFile(), 'utf8');
    const entries = JSON.parse(safeStorage.decryptString(Buffer.from(encoded, 'base64')));
    for (const [id, item] of Array.isArray(entries) ? entries.slice(0, 5000) : []) {
      if (!/^[\da-f-]{36}$/i.test(id) || !item || typeof item.path !== 'string' || !path.isAbsolute(item.path)) continue;
      if (!CATEGORY_IDS.includes(item.category)) item.category = 'unclassified';
      careerLibraryItems.set(id, item);
      localCareerResources.set(id, { path: item.path, kind: 'file', addedAt: item.importedAt || '' });
    }
  } catch { /* Missing catalog: the user can import a local folder again. */ }
}
const safeLibraryRelative = (root, ...parts) => {
  const target = path.resolve(root, ...parts);
  const relative = path.relative(root, target);
  if (!relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) throw new Error('라이브러리 밖의 경로는 허용되지 않습니다.');
  return target;
};
function safeLibraryName(value) {
  return String(value || '자료').replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').replace(/^\.+|\.+$/g, '').trim().slice(0, 80) || '자료';
}
async function sha256Path(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', chunk => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}
async function scanCareerFolder(sourceRoot) {
  const output = [];
  const visited = new Set();
  async function walk(folder, depth) {
    if (depth > 18 || output.length >= 3000) return;
    const realFolder = await fs.promises.realpath(folder);
    const rel = path.relative(sourceRoot, realFolder);
    if (rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) return;
    for (const entry of await fs.promises.readdir(realFolder, { withFileTypes: true })) {
      if (output.length >= 3000 || entry.name.startsWith('.') || entry.name.startsWith('~$') || ['node_modules','cache','caches','temp','tmp'].includes(entry.name.toLowerCase())) continue;
      const absolute = path.join(realFolder, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) { await walk(absolute, depth + 1); continue; }
      if (!entry.isFile() || !careerImportExtensions.has(path.extname(entry.name).toLowerCase())) continue;
      const stats = await fs.promises.stat(absolute);
      if (stats.size <= 0 || stats.size > 100 * 1024 * 1024) continue;
      const relative = path.relative(sourceRoot, absolute);
      if (path.isAbsolute(relative) || relative.startsWith(`..${path.sep}`)) continue;
      output.push({ path: absolute, relative, name: entry.name, sizeBytes: stats.size });
    }
  }
  await walk(sourceRoot, 0);
  return output;
}
async function extractCareerPreview(filePath, extension) {
  const ext = extension.toLowerCase();
  const byteLimit = 20 * 1024 * 1024;
  const stats = await fs.promises.stat(filePath);
  if (stats.size > byteLimit) return '';
  if (['.txt','.md','.csv','.html','.htm','.svg'].includes(ext)) {
    let value = await fs.promises.readFile(filePath, 'utf8');
    if (['.html','.htm','.svg'].includes(ext)) value = value.replace(/<(script|style|svg)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ');
    return value.replace(/\s+/g, ' ').trim().slice(0, 4200);
  }
  if (!['.pdf','.docx','.pptx','.xlsx','.odt','.odp','.ods','.rtf'].includes(ext)) return '';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const ast = await officeParser.parseOffice(filePath, { ocr: false, extractAttachments: false, allowRemoteAssets: false, abortSignal: controller.signal });
    const text = await ast.to('text');
    return String(text?.value || '').replace(/\s+/g, ' ').trim().slice(0, 4200);
  } catch { return ''; }
  finally { clearTimeout(timer); }
}
function publicCareerLibraryItem(item) {
  const category = CATEGORIES[item.category] ? item.category : 'unclassified';
  return { id: item.id, title: item.title, category, categoryLabel: CATEGORIES[category].label, boardId: CATEGORIES[category].boardId, summary: item.summary || '', tags: item.tags || [], extension: item.extension, sizeBytes: item.sizeBytes, importedAt: item.importedAt, hasText: Boolean(item.previewText) };
}
function redactCareerPrivateText(value) {
  return String(value || '').replace(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g, '[이메일 비공개]')
    .replace(/\b\d{6}[- ]?[1-4]\d{6}\b/g, '[주민등록번호 비공개]')
    .replace(/(?:\+?82[- .]?)?0\d{1,2}[- .]?\d{3,4}[- .]?\d{4}/g, '[전화번호 비공개]');
}
const chatGPTRecoveryNotice = '이전 ChatGPT 저장 연결을 복호화하지 못했지만 원본은 그대로 보존했습니다. 새 로그인을 별도 암호화 저장소에 저장합니다.';
function sha256File(buffer) { return crypto.createHash('sha256').update(buffer).digest('hex'); }
async function liveUpdateStatus(status, extra = {}) {
  if (!liveUiDir) return;
  await fs.promises.writeFile(path.join(liveUiDir, 'status.json'), JSON.stringify({ version: 1, status, at: new Date().toISOString(), ...extra }, null, 2), 'utf8');
}
function scheduleLiveUpdateRetry() {
  if (liveUpdateRetryTimer || !liveUiDir) return;
  liveUpdateRetryTimer = setTimeout(() => {
    liveUpdateRetryTimer = undefined;
    void applyStagedLiveUpdate();
  }, 1000);
}
async function applyStagedLiveUpdate() {
  if (liveUpdateInFlight || !liveUiDir || !windowRef || windowRef.isDestroyed()) return;
  liveUpdateInFlight = true;
  const manifestPath = path.join(liveUiDir, 'update.json');
  try {
    const manifest = JSON.parse(await fs.promises.readFile(manifestPath, 'utf8'));
    if (manifest.schema !== 1 || !/^[\w.-]{1,64}$/.test(manifest.version) || !Array.isArray(manifest.files) || manifest.files.length > 16) throw new Error('Invalid live-update manifest.');
    const appliedPath = path.join(liveUiDir, 'applied.json');
    try { if (JSON.parse(await fs.promises.readFile(appliedPath, 'utf8')).version === manifest.version) return; } catch {}
    const blockedBy = getLiveUpdateBlocker({
      activeAIRequest: Boolean(activeRequest),
      pendingAgentChats: pendingAgentChats.size,
      onlyChatRequestsInFlight,
      onlyChatMutationInFlight,
      pendingGoogleConnection: Boolean(pendingGoogleConnection),
      googleAuthKeepAlive,
      gmailCheckInFlight,
      activeAsideTask: Boolean(activeAsideTaskChild),
    });
    if (blockedBy) {
      const deferredKey = `${manifest.version}:${blockedBy}`;
      if (lastLiveUpdateDeferredKey !== deferredKey) {
        lastLiveUpdateDeferredKey = deferredKey;
        await liveUpdateStatus('deferred', { version: manifest.version, reason: blockedBy });
      }
      scheduleLiveUpdateRetry();
      return;
    }
    lastLiveUpdateDeferredKey = '';
    const stageDir = path.join(liveUiDir, 'staged', manifest.version);
    const resourceRoot = path.join(process.resourcesPath, 'app.asar.unpacked');
    const rendererRoot = path.join(resourceRoot, 'renderer');
    const appRoot = fs.existsSync(rendererRoot) ? resourceRoot : __dirname;
    const operations = [];
    for (const entry of manifest.files) {
      if (!entry || typeof entry.path !== 'string' || typeof entry.sha256 !== 'string') throw new Error('Invalid update file entry.');
      let relative;
      if (entry.path.startsWith('renderer/')) {
        const name = entry.path.slice('renderer/'.length);
        if (!liveRendererAllowlist.has(name) || name.includes('/') || !name.endsWith('.js')) throw new Error(`Renderer file is not hot-swappable: ${entry.path}`);
        relative = path.join('renderer', name);
      } else if (entry.path === 'assets/SecomDesk-icon.png') relative = path.join('assets', 'SecomDesk-icon.png');
      else throw new Error(`File is not hot-swappable: ${entry.path}`);
      const stagedPath = path.join(stageDir, relative);
      const contents = await fs.promises.readFile(stagedPath);
      if (contents.length > 2 * 1024 * 1024 || sha256File(contents) !== entry.sha256) throw new Error(`Hash or size check failed: ${entry.path}`);
      const targetPath = entry.path === 'assets/SecomDesk-icon.png' ? path.join(liveUiDir, 'SecomDesk-icon.png') : path.join(appRoot, relative);
      operations.push({ entry, stagedPath, targetPath, contents });
    }
    const backupDir = path.join(liveUiDir, 'rollback', manifest.version);
    await fs.promises.mkdir(backupDir, { recursive: true });
    const changed = [];
    try {
      for (const op of operations) {
        await fs.promises.mkdir(path.dirname(op.targetPath), { recursive: true });
        const prior = await fs.promises.readFile(op.targetPath).catch((error) => error.code === 'ENOENT' ? null : Promise.reject(error));
        if (prior) await fs.promises.writeFile(path.join(backupDir, op.entry.path.replaceAll('/', '__')), prior);
        const tempPath = `${op.targetPath}.secom-update-${crypto.randomUUID()}.tmp`;
        await fs.promises.writeFile(tempPath, op.contents);
        await fs.promises.rename(tempPath, op.targetPath);
        changed.push({ op, prior });
      }
    } catch (error) {
      for (const { op, prior } of changed.reverse()) {
        if (prior) await fs.promises.writeFile(op.targetPath, prior).catch(() => {});
      }
      throw error;
    }
    await fs.promises.writeFile(appliedPath, JSON.stringify({ version: manifest.version, at: new Date().toISOString() }, null, 2), 'utf8');
    await liveUpdateStatus('applied', { version: manifest.version, files: operations.map((op) => op.entry.path) });
    const iconPath = path.join(liveUiDir, 'SecomDesk-icon.png');
    if (fs.existsSync(iconPath)) {
      const image = nativeImage.createFromPath(iconPath);
      if (!image.isEmpty()) {
        windowRef.setIcon(image);
        const dataUrl = `data:image/png;base64,${(await fs.promises.readFile(iconPath)).toString('base64')}`;
        await windowRef.webContents.executeJavaScript(`(()=>{const u=${JSON.stringify(dataUrl)};document.querySelectorAll('img.logo').forEach(e=>e.src=u);document.querySelectorAll('link[rel~="icon"]').forEach(e=>e.href=u)})()`).catch(() => {});
      }
    }
    if (operations.some((op) => op.entry.path.startsWith('renderer/'))) {
      await windowRef.webContents.executeJavaScript(`sessionStorage.setItem('__secomHotReloadPending','1')`).catch(() => {});
      windowRef.webContents.reload();
    }
  } catch (error) {
    await liveUpdateStatus('rejected', { message: String(error.message || error).slice(0, 500) }).catch(() => {});
  } finally {
    liveUpdateInFlight = false;
  }
}
function chatGPTStorageModeFile() { return path.join(app.getPath('userData'), 'chatgpt-storage-mode.json'); }
async function readChatGPTStorageMode() {
  try {
    const value = JSON.parse(await fs.promises.readFile(chatGPTStorageModeFile(), 'utf8'));
    return value.version === 1 && value.mode === 'recovery' ? 'recovery' : 'primary';
  } catch { return 'primary'; }
}
function isRecoverableChatGPTStorageError(error) {
  return ['storage_decryption_failed', 'storage_provider_mismatch', 'storage_encrypted_invalid'].includes(error?.code);
}
async function activateChatGPTRecoveryStore(cause) {
  if (chatGPTStorageMode === 'recovery' || !isRecoverableChatGPTStorageError(cause)) throw cause;
  if (typeof createChatGPTClient !== 'function') throw cause;
  const userData = app.getPath('userData');
  const target = chatGPTStorageModeFile();
  const temporary = `${target}.${crypto.randomUUID()}.tmp`;
  await fs.promises.mkdir(userData, { recursive: true });
  await fs.promises.writeFile(temporary, JSON.stringify({ version: 1, mode: 'recovery', switchedAt: new Date().toISOString() }), 'utf8');
  await fs.promises.rename(temporary, target);
  chatGPTStorageMode = 'recovery';
  chatgpt = createChatGPTClient(chatGPTStorageMode);
  sendChatGPTConnectProgress('storage-recovery', chatGPTRecoveryNotice);
}
function defaultLightModel(models) {
  const rankedHints = ['luna', 'mini', 'nano', 'flash', 'instant', 'fast'];
  const eligible = (model) => !/gpt[-_. ]?6[-_. ]?1[-_. ]?sol\b/i.test(`${model.slug} ${model.displayName || ''}`);
  for (const hint of rankedHints) {
    const match = models.find((model) => eligible(model) && new RegExp(`\\b${hint}\\b`, 'i').test(`${model.slug} ${model.displayName || ''}`));
    if (match) return match.slug;
  }
  return undefined;
}
const smokeUi = process.argv.includes('--smoke-ui');
const smokeGoogleLoopback = process.argv.includes('--smoke-google-loopback');
const smokeAsideMcp = process.argv.includes('--smoke-aside-mcp');
const smokeCareerChat = process.argv.includes('--smoke-career-chat');
const smokeAsideChat = process.argv.includes('--smoke-aside-chat') || smokeCareerChat;
const smokeUserFlow = process.argv.includes('--smoke-user-flow');
const smokeBrowser = process.argv.includes('--smoke-browser');
const smokeChatGPTRecovery = process.argv.includes('--smoke-chatgpt-recovery');
const smokeSelfIntro = process.argv.includes('--smoke-self-intro');
const smokeCareerLibraryContext = process.argv.includes('--smoke-career-library-context');
const smokeLiveUpdate = process.argv.includes('--smoke-live-update');
const backgroundStart = process.argv.includes('--background-start');
if (smokeGoogleLoopback || smokeUi || smokeAsideMcp || smokeAsideChat || smokeUserFlow || smokeBrowser || smokeChatGPTRecovery || smokeSelfIntro || smokeAgentBridge || smokeCareerLibraryContext) {
  const requestedProfile = process.argv.find((arg) => arg.startsWith('--smoke-user-data='))?.slice('--smoke-user-data='.length);
  const resolvedProfile = requestedProfile ? path.resolve(requestedProfile) : '';
  const tempRelative = resolvedProfile ? path.relative(os.tmpdir(), resolvedProfile) : '..';
  const safeRequestedProfile = resolvedProfile && tempRelative !== '..' && !tempRelative.startsWith(`..${path.sep}`) && !path.isAbsolute(tempRelative);
  smokeProfile = safeRequestedProfile ? resolvedProfile : path.join(os.tmpdir(), `secom-ui-smoke-${process.pid}-${crypto.randomUUID()}`);
  fs.mkdirSync(smokeProfile, { recursive: true });
  // Electron child processes read Chromium's user-data-dir switch before the
  // renderer starts; set it as well as app paths so hidden QA never touches the
  // user's real Secom profile.
  app.commandLine.appendSwitch('user-data-dir', smokeProfile);
  app.setPath('userData', smokeProfile);
  app.setPath('sessionData', smokeProfile);
  app.setPath('documents', path.join(smokeProfile, 'Documents'));
}
function safeTarget(value) {
  try { const url = new URL(value); return url.protocol === 'https:' ? url.href : null; }
  catch { return null; }
}
function asideExecutable() {
  const candidates = [
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Aside', 'CLI', 'current', 'aside.exe'),
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Aside', 'CLI', 'aside.exe'),
  ].filter(Boolean);
  const executable = candidates.find((candidate) => fs.existsSync(candidate));
  if (!executable) throw new Error('Aside CLI를 찾지 못했습니다. Aside 설치와 CLI 경로를 확인하세요.');
  return executable;
}
function cleanAsideOutput(value) {
  return String(value || '').replace(/^session_id:\s*[^\r\n]+\r?\n(?:\r?\n)?/i, '').trim();
}
function sendJson(response, statusCode, value) {
  const body = Buffer.from(JSON.stringify(value));
  response.writeHead(statusCode, { 'content-type': 'application/json; charset=utf-8', 'content-length': body.length, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  response.end(body);
}
async function startAgentBridge() {
  const token = crypto.randomBytes(32).toString('base64url');
  const userData = app.getPath('userData');
  await fs.promises.mkdir(userData, { recursive: true });
  agentBridgeInfoPath = path.join(userData, `secom-agent-bridge-${process.pid}.json`);
  const publishHandoffService = createPublishHandoffService(path.join(userData, PUBLISH_HANDOFFS_FILENAME));
  publishHandoffService.writeContractSync(userData);
  const authenticate = (request) => {
    const supplied = String(request.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const expectedBytes = Buffer.from(token), suppliedBytes = Buffer.from(supplied);
    return suppliedBytes.length === expectedBytes.length && crypto.timingSafeEqual(suppliedBytes, expectedBytes);
  };
  const inspectChatHandler = async () => {
    if (!windowRef || windowRef.isDestroyed() || windowRef.webContents.isDestroyed() || windowRef.webContents.isLoading()) {
      rendererChatReady = false;
      return false;
    }
    try {
      rendererChatReady = await windowRef.webContents.executeJavaScript(
        "typeof window.secomHandleAgentChatRequest === 'function'",
        true,
      ) === true;
    } catch {
      rendererChatReady = false;
    }
    return rendererChatReady;
  };
  agentBridgeServer = http.createServer(async (request, response) => {
    if (request.socket.remoteAddress !== '127.0.0.1' && request.socket.remoteAddress !== '::ffff:127.0.0.1') return sendJson(response, 403, { error: 'Loopback access only.' });
    if (request.headers.origin) return sendJson(response, 403, { error: 'Browser-origin requests are not accepted.' });
    if (!authenticate(request)) return sendJson(response, 401, { error: 'Bearer token required.' });
    if (request.method === 'GET' && request.url === '/v1/status') {
      try {
        const sessionState = await chatgpt.getSession();
        await inspectChatHandler();
        return sendJson(response, 200, { ok: true, connected: sessionState.status === 'connected', sharing: Boolean(sessionState.sharing), rendererReady: Boolean(rendererReady && windowRef && !windowRef.isDestroyed() && !windowRef.webContents.isDestroyed() && !windowRef.webContents.isLoading()), chatReady: rendererChatReady, chatPending: [...pendingAgentChats.values()].some((item) => item.kind === 'chat'), app: 'Secom Career Desk' });
      } catch (error) { return sendJson(response, 503, { error: error.message || 'Chat status unavailable.' }); }
    }
    if (request.method === 'GET' && request.url === '/v1/publish-handoff') {
      try {
        const handoffs = await publishHandoffService.listHandoffs();
        return sendJson(response, 200, { ok: true, handoffs });
      } catch (error) { return sendJson(response, 500, { error: error.message || 'Publish handoff list unavailable.' }); }
    }
    if (request.method === 'POST' && request.url === '/v1/publish-handoff') {
      let handoffRaw = '';
      try {
        for await (const chunk of request) {
          handoffRaw += chunk;
          if (Buffer.byteLength(handoffRaw, 'utf8') > 256 * 1024) { request.destroy(); return; }
        }
        const payload = JSON.parse(handoffRaw || '{}');
        const staged = await publishHandoffService.stageHandoff(payload);
        return sendJson(response, 200, staged);
      } catch (error) { return sendJson(response, 400, { error: error.message || 'Invalid publish handoff payload.' }); }
    }
    if (request.method !== 'POST' || !['/v1/chat', '/v1/chat/cancel'].includes(request.url)) return sendJson(response, 404, { error: 'Unknown endpoint.' });
    let raw = '';
    try {
      for await (const chunk of request) {
        raw += chunk;
        if (Buffer.byteLength(raw, 'utf8') > 16000) { request.destroy(); return; }
      }
      const payload = JSON.parse(raw || '{}');
      if (request.url === '/v1/chat/cancel') {
        const id = String(payload.id || '');
        if (!id || id.length > 100) return sendJson(response, 400, { error: 'A valid chat request id is required.' });
        const cancelled = cancelAgentChat(id, 'cancelled');
        return sendJson(response, cancelled ? 200 : 404, { cancelled });
      }
      if ([...pendingAgentChats.values()].some((item) => item.kind === 'chat')) return sendJson(response, 409, { error: 'A Secom agent chat request is already running.' });
      const prompt = String(payload.prompt || '').trim();
      if (!prompt || prompt.length > 12000) return sendJson(response, 400, { error: 'prompt must contain 1–12,000 characters.' });
      const sessionState = await chatgpt.getSession();
      if (!sessionState.sharing) return sendJson(response, 409, { error: 'Connect ChatGPT and approve plan use in Secom first.' });
      if (activeRequest) return sendJson(response, 409, { error: 'Another Secom AI request is already running.' });
      if (!windowRef || windowRef.isDestroyed() || windowRef.webContents.isDestroyed()) return sendJson(response, 503, { error: 'Secom renderer is not ready.' });
      if (!rendererReady || windowRef.webContents.isLoading()) return sendJson(response, 503, { error: 'Secom renderer is loading. Retry after its ready status returns.' });
      if (!await inspectChatHandler()) return sendJson(response, 503, { error: 'Secom chat handler is not available in the renderer yet.', code: 'chat_handler_unavailable' });
      const id = crypto.randomUUID();
      const result = await new Promise((resolve) => {
        const controller = new AbortController();
        const timer = setTimeout(() => cancelAgentChat(id, 'timeout'), AGENT_CHAT_TIMEOUT_MS);
        const acceptTimer = setTimeout(async () => {
          const pending = pendingAgentChats.get(id);
          if (!pending || pending.settled || pending.accepted) return;
          if (!windowRef || windowRef.isDestroyed() || windowRef.webContents.isDestroyed() || windowRef.webContents.isLoading()) {
            settleAgentChat(id, { error: 'Secom renderer is not available to accept the chat request.', code: 'renderer_unresponsive' });
            return;
          }
          try {
            // IPC can be missed while the renderer is restoring its chat UI. Retry
            // through a narrowly scoped named handler; request IDs make this safe
            // if the original IPC arrives at the same time.
            const request = JSON.stringify({ id, prompt });
            agentBridgeRendererRetryCount += 1;
            const accepted = await windowRef.webContents.executeJavaScript(
              `typeof window.secomHandleAgentChatRequest === 'function' && window.secomHandleAgentChatRequest(${request}) === true`,
              true,
            );
            const latest = pendingAgentChats.get(id);
            if (accepted && latest && !latest.settled) {
              latest.accepted = true;
              clearTimeout(latest.acceptTimer);
              return;
            }
          } catch { /* fall through to a bounded, truthful failure */ }
          settleAgentChat(id, { error: 'Secom renderer did not accept the chat request after IPC retry.', code: 'renderer_unresponsive' });
        }, 1200);
        pendingAgentChats.set(id, { kind: 'chat', prompt, resolve, controller, timer, acceptTimer, accepted: false, settled: false, aiRequestStarted: false });
        response.once('close', () => { if (!response.writableEnded) cancelAgentChat(id, 'client_disconnected'); });
        if (smokeAgentBridgeIpcMiss && !smokeAgentBridgeIpcMissConsumed) smokeAgentBridgeIpcMissConsumed = true;
        else windowRef.webContents.send('agent:chat-request', { id, prompt });
      });
      return sendJson(response, result.error ? (result.code === 'timeout' ? 504 : result.code === 'renderer_unresponsive' ? 503 : 502) : 200, result);
    } catch (error) { return sendJson(response, 400, { error: error.message || 'Invalid request.' }); }
  });
  await new Promise((resolve, reject) => {
    agentBridgeServer.once('error', reject);
    agentBridgeServer.listen(0, '127.0.0.1', resolve);
  });
  const info = { version: 1, host: '127.0.0.1', port: agentBridgeServer.address().port, token, pid: process.pid, endpoints: ['/v1/status', '/v1/chat', '/v1/publish-handoff'] };
  await fs.promises.writeFile(agentBridgeInfoPath, JSON.stringify(info), { encoding: 'utf8', mode: 0o600 });
}
/* SECOM_MCP_BEGIN: Claude/MCP control endpoint (loopback only, token in userData/secom-mcp.json) */
let secomMcpHandle = null;
const SECOM_MCP_MAIN_TOOLS = new Set(['list_library', 'read_library_item', 'save_library_document', 'create_youtube_storyboard']);
const SECOM_MCP_WRITE_TOOLS = new Set(['upsert_application', 'append_profile_note', 'add_task', 'update_task']);
const SECOM_MCP_INBOX_NOTE = 'Claude가 세콤 MCP로 저장한 문서';
async function secomMcpRenderer(name, args) {
  if (!windowRef || windowRef.isDestroyed() || windowRef.webContents.isDestroyed()) throw new Error('세콤 창이 닫혀 있습니다. 세콤을 다시 열어 주세요.');
  if (!rendererReady || windowRef.webContents.isLoading()) throw new Error('세콤 화면을 불러오는 중입니다. 잠시 뒤 다시 시도하세요.');
  const script = `window.secomControl ? window.secomControl.call(${JSON.stringify(name)}, ${JSON.stringify(args || {})}) : ({ ok: false, error: '세콤 화면이 아직 준비되지 않았습니다.' })`;
  const reply = await windowRef.webContents.executeJavaScript(script, false);
  if (!reply || reply.ok !== true) throw new Error((reply && reply.error) || '세콤 화면에서 요청을 처리하지 못했습니다.');
  return reply.value;
}
async function secomMcpSaveLibraryDocument({ name, content, category }) {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('이 PC의 보안 저장소를 쓸 수 없어 자료실 목록을 저장할 수 없습니다. 파일은 만들지 않았습니다.');
  const text = String(content || '');
  if (!text.trim()) throw new Error('저장할 내용이 비어 있습니다.');
  if (text.length > 200000) throw new Error('문서는 200,000자까지 저장할 수 있습니다.');
  const stem = safeLibraryName(String(name || '').replace(/\.(md|markdown|txt)$/i, ''));
  if (category && !CATEGORY_IDS.includes(category)) throw new Error(`분류 id는 다음 중 하나여야 합니다: ${CATEGORY_IDS.join(', ')}`);
  const chosen = category || classifyByTitle(`${stem}.md`);
  const root = await ensureCareerLibraryRoot();
  let target = safeLibraryRelative(root, CATEGORIES[chosen].folder, `${stem}.md`);
  for (let n = 2; fs.existsSync(target) && n < 100; n++) target = safeLibraryRelative(root, CATEGORIES[chosen].folder, `${stem} (${n}).md`);
  await fs.promises.mkdir(path.dirname(target), { recursive: true });
  await fs.promises.writeFile(target, text, { encoding: 'utf8', flag: 'wx' });
  const id = crypto.randomUUID();
  const importedAt = new Date().toISOString();
  const item = { id, title: path.basename(target), category: chosen, summary: '', tags: ['Claude'], extension: '.md', sizeBytes: Buffer.byteLength(text, 'utf8'), importedAt, sourceFolder: SECOM_MCP_INBOX_NOTE, relativePath: path.relative(root, target), path: target, sha256: crypto.createHash('sha256').update(text).digest('hex'), previewText: text.slice(0, 60000) };
  careerLibraryItems.set(id, item);
  localCareerResources.set(id, { path: target, kind: 'file', addedAt: importedAt });
  try { await persistCareerLibraryCatalog(); await persistCareerResourceLinks(); }
  catch (error) { careerLibraryItems.delete(id); localCareerResources.delete(id); await fs.promises.unlink(target).catch(() => {}); throw error; }
  return { saved: true, item: publicCareerLibraryItem(item), folder: CATEGORIES[chosen].folder, fileName: path.basename(target) };
}
async function secomMcpMainTool(name, args) {
  if (name === 'create_youtube_storyboard') {
    const core = require('./renderer/creator-core.js');
    const feedback = String(args.feedback || '').slice(0, 1000);
    return core.plan(args, feedback ? [{ text: feedback, keys: core.classify(feedback) }] : []);
  }
  if (name === 'list_library') {
    const query = String(args.query || '').trim().toLowerCase();
    const all = [...careerLibraryItems.values()].map(publicCareerLibraryItem)
      .filter(item => (!args.category || item.category === args.category) && (!query || [item.title, item.summary, ...(item.tags || [])].some(value => String(value || '').toLowerCase().includes(query))));
    return { total: all.length, categories: Object.fromEntries(CATEGORY_IDS.map(id => [id, CATEGORIES[id].label])), items: all.slice(0, args.limit || 100) };
  }
  if (name === 'read_library_item') {
    const item = careerLibraryItems.get(String(args.id || ''));
    if (!item) throw new Error('그 id의 자료를 찾지 못했습니다. list_library로 확인하세요.');
    const text = redactCareerPrivateText(String(item.previewText || ''));
    const max = args.maxChars || 12000;
    return { item: publicCareerLibraryItem(item), text: text.slice(0, max), truncated: text.length > max, note: item.previewText ? '' : '이 자료는 본문 미리보기가 없습니다(이미지·지원하지 않는 형식일 수 있습니다).' };
  }
  if (name === 'save_library_document') return secomMcpSaveLibraryDocument(args);
  throw new Error(`unknown main tool ${name}`);
}
const secomMcpBackend = {
  async callTool(name, args) {
    if (SECOM_MCP_MAIN_TOOLS.has(name)) return secomMcpMainTool(name, args);
    if (name === 'secom_status') {
      const status = { app: 'Secom Career Desk', version: app.getVersion(), libraryItems: careerLibraryItems.size, windowOpen: Boolean(windowRef && !windowRef.isDestroyed()) };
      try { return { ...status, rendererReady: true, ...(await secomMcpRenderer(name, args)) }; }
      catch (error) { return { ...status, rendererReady: false, rendererError: error.message }; }
    }
    const value = await secomMcpRenderer(name, args);
    if (SECOM_MCP_WRITE_TOOLS.has(name)) { try { windowRef.webContents.session.flushStorageData(); } catch { /* best effort: Chromium also commits on its own shortly after */ } }
    if (name === 'open_mail_draft_for_review' && windowRef && !windowRef.isDestroyed()) {
      if (windowRef.isMinimized()) windowRef.restore();
      windowRef.flashFrame(true);
    }
    return value;
  },
};
async function startSecomMcp() {
  if (secomMcpHandle) return secomMcpHandle;
  secomMcpHandle = await startSecomMcpServer({ userData: app.getPath('userData'), backend: secomMcpBackend, log: (...parts) => console.error(...parts) });
  if (secomMcpHandle) console.log(`Secom MCP ready at ${secomMcpHandle.url}`);
  return secomMcpHandle;
}
/* SECOM_MCP_END */
function runAsideTool(name, args, timeoutMs = 20 * 60 * 1000) {
  return new Promise((resolve, reject) => {
    let child;
    try { child = spawn(asideExecutable(), ['mcp'], { cwd: app.getPath('userData'), windowsHide: true, shell: false, stdio: ['pipe', 'pipe', 'pipe'] }); }
    catch (error) { reject(error); return; }
    let stdoutBuffer = '', stderr = '', settled = false, stage = 'initialize';
    if (name === 'exec') activeAsideTaskChild = child;
    const initializeId = 1, callId = 2;
    const finish = (fn, value) => { if (settled) return; settled = true; clearTimeout(timer); if (activeAsideTaskChild === child) activeAsideTaskChild = null; child.kill(); fn(value); };
    const send = (message) => child.stdin.write(JSON.stringify(message) + '\n');
    const handleMessage = (message) => {
      if (stage === 'initialize' && message.id === initializeId) {
        if (message.error) { finish(reject, new Error(message.error.message || 'Aside MCP 초기화에 실패했습니다.')); return; }
        stage = 'call';
        send({ jsonrpc: '2.0', method: 'notifications/initialized', params: {} });
        send({ jsonrpc: '2.0', id: callId, method: 'tools/call', params: { name, arguments: args } });
      } else if (stage === 'call' && message.id === callId) {
        if (message.error) { finish(reject, new Error(message.error.message || 'Aside MCP 도구 호출에 실패했습니다.')); return; }
        const result = message.result || {};
        const output = cleanAsideOutput((result.content || []).filter((block) => block.type === 'text').map((block) => block.text).join('\n'));
        if (result.isError) finish(reject, new Error(output || 'Aside MCP 도구가 오류를 반환했습니다.'));
        else finish(resolve, output);
      }
    };
    child.stdout.on('data', (chunk) => {
      stdoutBuffer += chunk.toString('utf8');
      let newline;
      while ((newline = stdoutBuffer.indexOf('\n')) >= 0) {
        const line = stdoutBuffer.slice(0, newline).trim(); stdoutBuffer = stdoutBuffer.slice(newline + 1);
        if (!line) continue;
        try {
          const message = JSON.parse(line);
          if (message.method === 'notifications/progress') sendAgentActivity({ stage: 'progress', message: String(message.params?.message || 'Aside 작업 진행 중').slice(0, 300) });
          else handleMessage(message);
        }
        catch (error) { finish(reject, new Error(`Aside MCP 응답을 해석하지 못했습니다: ${error.message}`)); }
      }
    });
    child.stderr.on('data', (chunk) => { stderr = (stderr + chunk.toString('utf8')).slice(-4000); });
    child.on('error', (error) => finish(reject, error));
    child.on('close', (code) => {
      if (!settled) finish(reject, new Error(stderr.trim() || `Aside MCP가 도구 응답 전에 종료 코드 ${code}을 반환했습니다.`));
    });
    const timer = setTimeout(() => finish(reject, new Error('Aside MCP 작업 시간이 초과되었습니다. Aside 앱에서 진행 상태를 확인하세요.')), timeoutMs);
    send({ jsonrpc: '2.0', id: initializeId, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'Secom Career Desk', version: app.getVersion() } } });
  });
}
async function sendState() { if (windowRef && !windowRef.isDestroyed()) windowRef.webContents.send('ai:state', await currentState()); }
function sendAgentActivity(activity) { if (windowRef && !windowRef.isDestroyed()) windowRef.webContents.send('agent:activity', { at: new Date().toISOString(), ...activity }); }
function sendChatGPTConnectProgress(stage, message = '') {
  if (windowRef && !windowRef.isDestroyed()) windowRef.webContents.send('ai:connect-progress', { stage, message });
}
async function openChatGPTAuthBrowser(value) {
  const url = new URL(value);
  if (url.origin !== 'https://auth.openai.com') throw new Error('ChatGPT 인증 주소가 올바르지 않습니다.');
  sendChatGPTConnectProgress('opening-browser');
  try {
    await shell.openExternal(url.href);
  } catch (primaryError) {
    if (process.platform !== 'win32') throw new Error(`기본 브라우저를 열지 못했습니다: ${primaryError.message}`);
    try {
      await new Promise((resolve, reject) => {
        const child = spawn('rundll32.exe', ['url.dll,FileProtocolHandler', url.href], { windowsHide: true, stdio: 'ignore' });
        child.once('spawn', resolve);
        child.once('error', reject);
      });
    } catch (fallbackError) {
      throw new Error(`Firefox를 자동으로 열지 못했습니다. 기본 브라우저 연결을 확인한 뒤 다시 시도하세요. (${fallbackError.message || primaryError.message})`);
    }
  }
  sendChatGPTConnectProgress('browser-opened');
}
async function currentState() {
  if (!chatgpt) return { session: { status: 'disconnected', sharing: false }, models: [] };
  let session;
  try { session = await chatgpt.getSession(); }
  catch (error) {
    if (chatGPTStorageMode === 'recovery' || !isRecoverableChatGPTStorageError(error)) throw error;
    await activateChatGPTRecoveryStore(error);
    session = await chatgpt.getSession();
  }
  // SIWC reports unreadable persisted credentials as a reauth_required session,
  // rather than rejecting getSession(). Recover that structured error as well.
  if (chatGPTStorageMode === 'primary' && session?.status === 'reauth_required' && isRecoverableChatGPTStorageError(session.error)) {
    await activateChatGPTRecoveryStore(session.error);
    session = await chatgpt.getSession();
  }
  const models = session.sharing ? await chatgpt.listModels().catch(() => []) : [];
  return { session, models, defaultModel: defaultLightModel(models) || '', storageRecovery: chatGPTStorageMode === 'recovery' ? { active: true, message: chatGPTRecoveryNotice } : { active: false } };
}
function embeddedBrowserState(loading = browserView?.webContents.isLoading() || false, error = '') {
  const contents = browserView?.webContents;
  if (!contents || contents.isDestroyed()) return { url: '', title: '', loading: false, canGoBack: false, canGoForward: false, error };
  const history = contents.navigationHistory;
  return { url: contents.getURL(), title: contents.getTitle(), loading, canGoBack: history.canGoBack(), canGoForward: history.canGoForward(), error };
}
function sendEmbeddedBrowserState(loading, error) {
  if (windowRef && !windowRef.isDestroyed()) windowRef.webContents.send('browser:state', embeddedBrowserState(loading, error));
}
async function navigateEmbeddedBrowser(value) {
  const target = safeTarget(value);
  if (!target) throw new Error('HTTPS 주소만 세콤 브라우저에서 열 수 있습니다.');
  await browserView.webContents.loadURL(target);
  return embeddedBrowserState(false);
}

const googleDriveConfigPath = () => path.join(app.getPath('userData'), 'google-drive-auth.json');
function getPublishedGoogleClientId() {
  try {
    const publisherConfig = JSON.parse(fs.readFileSync(path.join(app.getAppPath(), 'google-oauth-config.json'), 'utf8'));
    const value = String(publisherConfig.clientId || '').trim();
    return /^[\w-]+\.apps\.googleusercontent\.com$/.test(value) ? value : '';
  } catch { return ''; }
}
function getPublishedGoogleClientSecret() {
  try {
    const publisherConfig = JSON.parse(fs.readFileSync(path.join(app.getAppPath(), 'google-oauth-config.json'), 'utf8'));
    return String(publisherConfig.clientSecret || '').trim();
  } catch { return ''; }
}
function readGoogleDriveConfig() {
  let config = {};
  try { config = JSON.parse(fs.readFileSync(googleDriveConfigPath(), 'utf8')); }
  catch { /* first run */ }
  const clientId = getPublishedGoogleClientId();
  // Packaged builds use the publisher's single public desktop OAuth client ID.
  // Developer builds may override it locally for testing; end users never enter it.
  return { ...config, clientId: app.isPackaged ? clientId : (clientId || config.clientId || '') };
}
function writeGoogleDriveConfig(config) {
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  fs.writeFileSync(googleDriveConfigPath(), JSON.stringify(config, null, 2), { mode: 0o600 });
}
function decryptGoogleDriveValue(value) {
  if (!value || !safeStorage.isEncryptionAvailable()) return '';
  try { return safeStorage.decryptString(Buffer.from(value, 'base64')); } catch { return ''; }
}
async function googleTokenRequest(fields) {
  const clientSecret = getPublishedGoogleClientSecret();
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({...fields,...(clientSecret ? {client_secret:clientSecret} : {})}), signal: AbortSignal.timeout(15000),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error_description || payload.error || `Google token request failed (${response.status}).`);
  return payload;
}
async function getGoogleDriveAccessToken() {
  const config = readGoogleDriveConfig();
  const context=crypto.createHash('sha256').update(String(config.connectedAt||'')+'\n'+String(config.email||'')+'\n'+String(config.encryptedRefreshToken||'')).digest('hex');
  if(context!==googleAccessTokenContext){googleAccessToken='';googleAccessTokenExpiresAt=0;googleAccessTokenContext=context;}
  if (googleAccessToken && googleAccessTokenExpiresAt > Date.now() + 60000) return googleAccessToken;
  const refreshToken = decryptGoogleDriveValue(config.encryptedRefreshToken);
  if (!config.clientId || !refreshToken) throw new Error('먼저 Google Drive 계정을 연결해 주세요.');
  let result;
  try {
    result = await googleTokenRequest({
      client_id: config.clientId, refresh_token: refreshToken, grant_type: 'refresh_token',
    });
  } catch (error) {
    if (/invalid_grant/i.test(error.message)) {
      delete config.encryptedRefreshToken; delete config.email; delete config.connectedAt;
      writeGoogleDriveConfig(config); googleAccessToken = ''; googleAccessTokenExpiresAt = 0;
    }
    throw error;
  }
  googleAccessToken = result.access_token;
  googleAccessTokenExpiresAt = Date.now() + Number(result.expires_in || 3600) * 1000;
  return googleAccessToken;
}
async function googleApi(url, options = {}) {
  const token = await getGoogleDriveAccessToken();
  const response = await fetch(url, {
    ...options, headers: { authorization: `Bearer ${token}`, ...(options.headers || {}) },
    signal: AbortSignal.timeout(15000),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(payload.error?.message || `Google API 요청 실패 (${response.status}).`), {status:response.status});
  return payload;
}
async function googleDownload(url) {
  const token=await getGoogleDriveAccessToken();
  const response=await fetch(url,{headers:{authorization:`Bearer ${token}`},signal:AbortSignal.timeout(30000)});
  if(!response.ok)throw Object.assign(new Error(`Google 파일 다운로드 실패 (${response.status})`),{status:response.status});
  if(Number(response.headers.get('content-length')||0)>20*1024*1024)throw new Error('파일이 20MB 제한을 넘습니다.');
  const bytes=Buffer.from(await response.arrayBuffer());if(bytes.length>20*1024*1024)throw new Error('파일이 20MB 제한을 넘습니다.');return bytes;
}
function workspaceGoogleService() {
  if(!googleWorkspaceService)googleWorkspaceService=createGoogleWorkspaceService({api:googleApi,download:googleDownload,userData:app.getPath('userData'),getAccount:()=>{const c=readGoogleDriveConfig();return {connected:Boolean(c.encryptedRefreshToken),email:c.email||'',scopes:c.scopes||[]};}});
  return googleWorkspaceService;
}
async function syncGoogleCareerLibrary() {
  let library;try{library=await workspaceGoogleService().run('library');}catch{return;}
  for(const file of library.files){
    const relative=path.relative(path.join(library.root,'library'),file.localPath);
    if(!relative||relative.startsWith('..')||path.isAbsolute(relative))continue;
    const hex=crypto.createHash('sha256').update('google:'+file.id).digest('hex').slice(0,32);
    const resourceId=`${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
    const old=careerLibraryItems.get(resourceId);
    if(old?.sha256===file.sha256)continue;
    let stats;try{stats=await fs.promises.stat(file.localPath);}catch{continue;}
    const extension=path.extname(file.localPath),category=old?.category||classifyByTitle(file.name);
    const item={...old,id:resourceId,title:file.name,category,summary:old?.summary||'',tags:old?.tags||[],extension,sizeBytes:stats.size,importedAt:new Date().toISOString(),sourceFolder:'Google Drive',relativePath:relative,path:file.localPath,sha256:file.sha256,previewText:await extractCareerPreview(file.localPath,extension),googleSourceId:file.id,sourceUrl:file.url};
    careerLibraryItems.set(resourceId,item);localCareerResources.set(resourceId,{path:file.localPath,kind:'file',addedAt:item.importedAt});
  }
}
async function runGoogleWorkspaceOperation(operation,payload) {
  try{return {ok:true,result:await workspaceGoogleService().run(operation,payload)};}
  catch(error){return {ok:false,error:{code:error.code||'google_operation_failed',message:String(error.message||'Google 작업 실패').slice(0,500),features:error.features||[]}};}
}
function googleDriveStatus() {
  const config = readGoogleDriveConfig();
  let auth = {};
  try { auth = JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'google-auth-attempt.json'), 'utf8')); } catch {}
  if (auth.pid !== process.pid && ['preparing','waiting','exchanging'].includes(auth.phase)) {
    let alive=false;try{if(Number.isInteger(auth.pid)&&auth.pid>0){process.kill(auth.pid,0);alive=true;}}catch{}
    if(!alive)auth = {phase:'interrupted',error:'이전 Google 로그인 중 Secom이 종료됐습니다. 새 연결을 시작해 주세요.'};
  }
  return { configured: Boolean(config.clientId), connected: Boolean(config.encryptedRefreshToken), email: config.email || '', gmailAuthorized: hasGoogleScope(GOOGLE_GMAIL_SCOPE, config), auth };
}
function recordGoogleAuthPhase(phase, details = {}) {
  const error = String(details.error || '').replace(/GOCSPX-[A-Za-z0-9_-]+/g, '[클라이언트 값 숨김]').replace(/https?:\/\/\S+/g, '[주소]').replace(/(?:code|access_token|refresh_token|id_token)=[^\s&]+/gi, '[인증 값 숨김]').slice(0, 300);
  const status = {phase,pid:process.pid,at:new Date().toISOString(),...(details.port ? {port:Number(details.port)} : {}),...(error ? {error} : {})};
  try { fs.writeFileSync(path.join(app.getPath('userData'), 'google-auth-attempt.json'), JSON.stringify(status), {mode:0o600}); } catch {}
  if (windowRef && !windowRef.isDestroyed()) windowRef.webContents.send('google:status', googleDriveStatus());
}
const gmailMonitorConfigPath = () => path.join(app.getPath('userData'), 'gmail-quota-monitor.json');
function readGmailMonitorConfig() {
  try {
    const saved = JSON.parse(fs.readFileSync(gmailMonitorConfigPath(), 'utf8'));
    return { version: 1, enabled: false, intervalMinutes: 30, handledIds: [], ...saved };
  } catch { return { version: 1, enabled: false, intervalMinutes: 30, handledIds: [] }; }
}
function writeGmailMonitorConfig(config) {
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  fs.writeFileSync(gmailMonitorConfigPath(), JSON.stringify(config, null, 2), { mode: 0o600 });
}
function gmailMonitorStatus() {
  const config = readGmailMonitorConfig();
  const googleConfig = readGoogleDriveConfig();
  return {
    configured: Boolean(googleConfig.clientId), connected: Boolean(googleConfig.encryptedRefreshToken && hasGoogleScope(GOOGLE_GMAIL_SCOPE, googleConfig)),
    email: String(googleConfig.email || config.email || ''), enabled: Boolean(config.enabled && googleConfig.encryptedRefreshToken && hasGoogleScope(GOOGLE_GMAIL_SCOPE, googleConfig)),
    intervalMinutes: [15, 30, 60, 240].includes(Number(config.intervalMinutes)) ? Number(config.intervalMinutes) : 30,
    lastCheckedAt: config.lastCheckedAt || '', lastError: String(config.lastError || '').slice(0, 240),
    lastMatch: config.lastMatch && typeof config.lastMatch === 'object' ? config.lastMatch : null,
  };
}
function sendGmailMonitorStatus() {
  if (windowRef && !windowRef.isDestroyed()) windowRef.webContents.send('gmail:monitor-status', gmailMonitorStatus());
}
async function getGmailAccessToken() {
  if (gmailAccessToken && gmailAccessTokenExpiresAt > Date.now() + 60000) return gmailAccessToken;
  const config = readGmailMonitorConfig();
  const googleConfig = readGoogleDriveConfig();
  const clientId = googleConfig.clientId;
  const refreshToken = decryptGoogleDriveValue(googleConfig.encryptedRefreshToken);
  if (!clientId || !refreshToken) throw new Error('Gmail 읽기 연결이 필요합니다. 세콤에서 Gmail 연결을 눌러 주세요.');
  if (!hasGoogleScope(GOOGLE_GMAIL_SCOPE, googleConfig)) throw new Error('Google 계정 연결을 다시 진행해 Gmail 메타데이터 읽기 권한을 함께 허용해 주세요.');
  try {
    const result = await googleTokenRequest({ client_id: clientId, refresh_token: refreshToken, grant_type: 'refresh_token' });
    gmailAccessToken = result.access_token;
    gmailAccessTokenExpiresAt = Date.now() + Number(result.expires_in || 3600) * 1000;
    return gmailAccessToken;
  } catch (error) {
    if (/invalid_grant/i.test(error.message)) {
      config.enabled = false;
      config.lastError = 'Google 로그인이 만료됐습니다. Gmail 연결을 다시 해 주세요.';
      writeGmailMonitorConfig(config);
      gmailAccessToken = ''; gmailAccessTokenExpiresAt = 0;
      clearGmailMonitorTimer();
      sendGmailMonitorStatus();
    }
    throw error;
  }
}
async function gmailApi(url) {
  const target = new URL(url);
  if (target.origin !== 'https://gmail.googleapis.com' || !target.pathname.startsWith('/gmail/v1/users/me/')) throw new Error('허용되지 않은 Gmail API 주소입니다.');
  const token = await getGmailAccessToken();
  const response = await fetch(target.href, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(25000) });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error?.message || `Gmail API 요청 실패 (${response.status}).`);
  return payload;
}
function notifyQuotaResponse(summary) {
  if (!Notification.isSupported()) return;
  const notice = new Notification({ title: 'Google 프로젝트 요청 메일 도착', body: '할당량 요청에 관한 Google 메일을 찾았습니다. 세콤에서 제목을 확인하세요.' });
  notice.on('click', () => {
    if (!windowRef || windowRef.isDestroyed()) return;
    if (windowRef.isMinimized()) windowRef.restore();
    windowRef.show(); windowRef.focus();
  });
  notice.show();
}
async function checkGmailQuotaInbox() {
  if (gmailCheckInFlight) return gmailMonitorStatus();
  gmailCheckInFlight = true;
  const config = readGmailMonitorConfig();
  try {
    const listUrl = new URL('https://gmail.googleapis.com/gmail/v1/users/me/messages');
    listUrl.searchParams.set('maxResults', '50');
    listUrl.searchParams.append('labelIds', 'INBOX');
    listUrl.searchParams.set('fields', 'messages(id),nextPageToken');
    const listing = await gmailApi(listUrl.href);
    let match = null;
    const previousFrontier = String(config.newestSeenId || '');
    for (const item of listing.messages || []) {
      if (!item?.id) continue;
      // Gmail lists messages newest-first. Once we reach the previous newest ID,
      // everything after it was already inspected during an earlier poll.
      if (previousFrontier && item.id === previousFrontier) break;
      if (Array.isArray(config.handledIds) && config.handledIds.includes(item.id)) continue;
      const url = new URL(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(item.id)}`);
      url.searchParams.set('format', 'metadata');
      for (const header of ['From', 'Subject', 'Date']) url.searchParams.append('metadataHeaders', header);
      url.searchParams.set('fields', 'id,internalDate,payload(headers)');
      const message = await gmailApi(url.href);
      if (isGoogleQuotaResponse(message)) { match = quotaResponseSummary(message); break; }
    }
    if (listing.messages?.[0]?.id) config.newestSeenId = listing.messages[0].id;
    config.lastCheckedAt = new Date().toISOString();
    config.lastError = '';
    if (match) {
      config.lastMatch = match;
      config.handledIds = [...new Set([match.id, ...(config.handledIds || [])])].slice(0, 200);
      writeGmailMonitorConfig({...config, enabled: readGmailMonitorConfig().enabled, intervalMinutes: readGmailMonitorConfig().intervalMinutes});
      notifyQuotaResponse(match);
    } else writeGmailMonitorConfig({...config, enabled: readGmailMonitorConfig().enabled, intervalMinutes: readGmailMonitorConfig().intervalMinutes});
    sendGmailMonitorStatus();
  } catch (error) {
    config.lastCheckedAt = new Date().toISOString();
    config.lastError = String(error.message || 'Gmail 확인에 실패했습니다.').slice(0, 240);
    writeGmailMonitorConfig({...config, enabled: readGmailMonitorConfig().enabled, intervalMinutes: readGmailMonitorConfig().intervalMinutes});
    sendGmailMonitorStatus();
  } finally { gmailCheckInFlight = false; }
  return gmailMonitorStatus();
}
function clearGmailMonitorTimer() {
  if (gmailMonitorTimer) clearTimeout(gmailMonitorTimer);
  gmailMonitorTimer = undefined;
}
function scheduleGmailMonitor(delayMs) {
  clearGmailMonitorTimer();
  const config = readGmailMonitorConfig();
  if (!config.enabled || !gmailMonitorStatus().connected) return;
  const intervalMs = Math.max(15, Math.min(240, Number(config.intervalMinutes) || 30)) * 60000;
  gmailMonitorTimer = setTimeout(async () => {
    if (!readGmailMonitorConfig().enabled) return;
    await checkGmailQuotaInbox();
    scheduleGmailMonitor(intervalMs);
  }, Math.max(0, delayMs));
  gmailMonitorTimer.unref?.();
}
function enableGmailMonitor(enabled, intervalMinutes) {
  const config = readGmailMonitorConfig();
  const interval = Number(intervalMinutes ?? config.intervalMinutes);
  if (![15, 30, 60, 240].includes(interval)) throw new Error('확인 간격을 15분, 30분, 1시간, 4시간 중에서 선택하세요.');
  if (enabled && !gmailMonitorStatus().connected) throw new Error('먼저 Drive/Gmail 통합 Google 계정 연결을 완료하세요.');
  config.intervalMinutes = interval;
  config.enabled = Boolean(enabled);
  config.lastError = '';
  writeGmailMonitorConfig(config);
  if (config.enabled) {
    scheduleGmailMonitor(0);
    return gmailMonitorStatus();
  }
  clearGmailMonitorTimer();
  sendGmailMonitorStatus();
  return gmailMonitorStatus();
}
function extractGoogleDocumentText(content = []) {
  return content.map((element) => {
    if (element.paragraph) return (element.paragraph.elements || []).map((part) => part.textRun?.content || '').join('');
    if (element.table) return (element.table.tableRows || []).map((row) => (row.tableCells || []).map((cell) => extractGoogleDocumentText(cell.content || '')).join('\t')).join('\n');
    if (element.tableOfContents) return extractGoogleDocumentText(element.tableOfContents.content || []);
    return '';
  }).join('');
}
function createGoogleCallbackServer(expectedState, options = {}) {
  return new Promise((resolve, reject) => {
    let settleCode;
    let timer;
    let serverClosed = false;
    let listening = false;
    let receivedCode = false;
    let result = null;
    const codePromise = new Promise((resolveCode, rejectCode) => { settleCode = { resolve: resolveCode, reject: rejectCode }; });
    // The browser can return before openExternal's promise resolves.
    codePromise.catch(() => {});
    const server = http.createServer();
    const closeServer = () => {
      if (timer) clearTimeout(timer);
      if (serverClosed) return;
      serverClosed = true;
      if (server.listening) server.close();
      options.onClose?.();
    };
    const finish = (value) => {
      if (serverClosed) return;
      result = { ok: Boolean(value.ok), email: String(value.email || ''), error: String(value.error || '') };
      if (timer) clearTimeout(timer);
      timer = setTimeout(closeServer, options.resultTtlMs || 60000);
    };
    server.on('request', (request, response) => {
      const callback = new URL(request.url, 'http://127.0.0.1');
      if (callback.pathname !== '/' && callback.pathname !== '/result') { response.writeHead(404).end(); return; }
      if (callback.searchParams.get('state') !== expectedState) { response.writeHead(400).end('Invalid OAuth state.'); return; }
      if (callback.pathname === '/result') {
        const escape = (text) => String(text).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
        const message = !result ? 'Google 승인 코드를 받았습니다. Secom이 계정 연결과 저장을 확인하고 있습니다…' : result.ok ? `Google 계정 연결 완료 · ${result.email || 'Google 계정'}. Secom으로 돌아가세요.` : `계정 연결 실패: ${result.error || 'Secom에서 다시 연결해 주세요.'}`;
        response.writeHead(200, {'content-type':'text/html; charset=utf-8','cache-control':'no-store','referrer-policy':'no-referrer','content-security-policy':"default-src 'none'; style-src 'unsafe-inline'"});
        response.end(`<!doctype html><html lang="ko"><meta charset="utf-8">${result ? '' : '<meta http-equiv="refresh" content="2">'}<title>Secom Google 연결</title><body style="font:18px/1.7 system-ui;padding:48px;color:#243142;background:#f8fafc"><h1>Secom Google 연결</h1><p>${escape(message)}</p></body></html>`);
        return;
      }
      const error = callback.searchParams.get('error');
      const code = callback.searchParams.get('code');
      if (!error && !code) { response.writeHead(400).end('Missing OAuth code.'); return; }
      response.writeHead(303, {location:`/result?state=${encodeURIComponent(expectedState)}`,'cache-control':'no-store'}).end();
      if (receivedCode) return;
      receivedCode = true;
      if (timer) clearTimeout(timer);
      options.onCode?.();
      if (error) settleCode.reject(new Error(`Google 로그인 실패: ${error}`));
      else settleCode.resolve(code);
    });
    server.on('error', (error) => {
      if (timer) clearTimeout(timer);
      if (!listening) { serverClosed = true; reject(error); return; }
      closeServer(); settleCode.reject(new Error(`Google 로그인 반환 서버 오류: ${error.message}`));
    });
    timer = setTimeout(() => { closeServer(); settleCode.reject(new Error('Google 로그인 대기 시간이 10분을 넘었습니다. Secom이 열린 상태에서 다시 연결을 눌러 주세요.')); }, 600000);
    server.listen(0, '127.0.0.1', () => {
      listening = true;
      const redirectUri = `http://127.0.0.1:${server.address().port}`;
      resolve({ redirectUri, codePromise, finish, close: closeServer });
    });
  });
}

app.whenReady().then(async () => {
  const taskArg=process.argv.find(arg=>arg.startsWith('--google-task='));
  if(taskArg){
    let taskPath;
    try{
      const taskRoot=path.join(app.getPath('userData'),'google-tasks');
      taskPath=await fs.promises.realpath(taskArg.slice('--google-task='.length));
      const relative=path.relative(await fs.promises.realpath(taskRoot),taskPath);
      if(relative.startsWith('..')||path.isAbsolute(relative)||!taskPath.endsWith('.json'))throw new Error('Secom google-tasks 폴더의 JSON 작업만 실행할 수 있습니다.');
      const source=await fs.promises.readFile(taskPath,'utf8');if(Buffer.byteLength(source)>256*1024)throw new Error('Google 작업 파일이 너무 큽니다.');
      const task=JSON.parse(source.replace(/^\uFEFF/,''));
      let result;
      if(task.operation==='requestConsent'){
        result={ok:false,error:{code:'user_action_required',message:'Google 로그인은 Secom 안에서 사용자가 Google 계정 연결 버튼을 눌렀을 때만 시작합니다. 백그라운드 작업은 로그인 창을 열지 않습니다.'}};
        await fs.promises.writeFile(taskPath+'.result.json',JSON.stringify(result,null,2),{mode:0o600});
        app.exit(1);
        return;
      }else result=await runGoogleWorkspaceOperation(task.operation,task.payload||{});
      await fs.promises.writeFile(taskPath+'.result.json',JSON.stringify(result,null,2),{mode:0o600});
      app.exit(result.ok?0:1);
    }catch(error){if(taskPath)await fs.promises.writeFile(taskPath+'.result.json',JSON.stringify({ok:false,error:{message:error.message}}),{mode:0o600}).catch(()=>{});app.exit(1);}
    return;
  }
  if (smokeGoogleLoopback) {
    let result = {passed:false};
    let callback;
    try {
      const probeWindow = new BrowserWindow({show:false,webPreferences:{sandbox:true}});
      const hiddenWindow = !probeWindow.isVisible();
      googleAuthKeepAlive = true;
      callback = await createGoogleCallbackServer('isolated-loopback-state');
      probeWindow.close();
      await new Promise(resolve => setTimeout(resolve, 100));
      const response = await fetch(callback.redirectUri + '/?state=isolated-loopback-state&code=synthetic-code', {redirect:'manual'});
      const code = await callback.codePromise;
      const resultUrl = callback.redirectUri + response.headers.get('location');
      const waiting = await (await fetch(resultUrl)).text();
      callback.finish({ok:true,email:'synthetic@example.test'});
      const completed = await (await fetch(resultUrl)).text();
      result = {hiddenWindow,windowClosed:probeWindow.isDestroyed(),callbackReachableAfterClose:response.status===303,receivedCode:code==='synthetic-code',noPrematureSuccess:!waiting.includes('계정 연결 완료'),actualResultVisible:completed.includes('synthetic@example.test'),scopeAliasesAccepted:normalizeGoogleScopes('email')[0]===normalizeGoogleScopes('https://www.googleapis.com/auth/userinfo.email')[0]};
      result.passed = Object.values(result).every(Boolean);
    } catch (error) { result.error = error.message; }
    finally { callback?.close(); googleAuthKeepAlive = false; }
    const outputDir = process.argv.find(arg => arg.startsWith('--smoke-output='))?.slice('--smoke-output='.length) || app.getPath('userData');
    fs.mkdirSync(outputDir, {recursive:true});
    fs.writeFileSync(path.join(outputDir,'secom-google-loopback-smoke.json'), JSON.stringify(result,null,2));
    app.exit(result.passed ? 0 : 1);
    return;
  }
  try {
    const settings = JSON.parse(await fs.promises.readFile(localWorkspaceSettings(), 'utf8'));
    const selected = typeof settings.folder === 'string' ? await fs.promises.realpath(settings.folder) : '';
    if (selected && (await fs.promises.stat(selected)).isDirectory()) localWorkspaceFolder = selected;
  } catch { localWorkspaceFolder = ''; }
  await restoreCareerResourceLinks();
  await restoreCareerLibraryCatalog();
  const { createChatGPT, CHATGPT_USAGE_URL } = await import('./release/public-chatgpt-adapter.cjs');
  const credentialEncryption = {
    id: 'electron-safe-storage-v1',
    isAvailable: () => safeStorage.isEncryptionAvailable(),
    encrypt: (plaintext) => safeStorage.encryptString(plaintext),
    decrypt: (ciphertext) => safeStorage.decryptString(Buffer.from(ciphertext)),
  };
  createChatGPTClient = (mode) => createChatGPT({
    appName: 'Secom Career Desk',
    appId: 'secom-career-desk',
    redirectPort: 0,
    storageDir: path.join(app.getPath('userData'), mode === 'recovery' ? 'chatgpt-recovery' : 'chatgpt'),
    credentialEncryption,
    sendHostId: true,
    openBrowser: openChatGPTAuthBrowser,
  });
  chatGPTStorageMode = await readChatGPTStorageMode();
  let smokeRecoveryFixture = '';
  let smokeRecoveryFixtureHash = '';
  if (smokeChatGPTRecovery) {
    const originalDir = path.join(app.getPath('userData'), 'chatgpt');
    await fs.promises.mkdir(originalDir, { recursive: true });
    smokeRecoveryFixture = path.join(originalDir, 'chatgpt-auth.json');
    const fixtureContent = JSON.stringify({ version: 3, provider: 'electron-safe-storage-v1', ciphertext: Buffer.from('synthetic-invalid-ciphertext').toString('base64') });
    await fs.promises.writeFile(smokeRecoveryFixture, fixtureContent);
    smokeRecoveryFixtureHash = crypto.createHash('sha256').update(fixtureContent).digest('hex');
  }
  chatgpt = createChatGPTClient(chatGPTStorageMode);
  if (process.argv.includes('--self-check')) {
    const selfCheck = {
      appReady: true,
      electronVersion: process.versions.electron,
      credentialEncryptionAvailable: safeStorage.isEncryptionAvailable(),
      chatgptSession: await chatgpt.getSession(),
      checkedAt: new Date().toISOString(),
    };
    fs.writeFileSync(path.join(app.getPath('userData'), 'secom-self-check.json'), JSON.stringify(selfCheck, null, 2), 'utf8');
    app.quit();
    return;
  }
  if (smokeAsideMcp) {
    const result = { checkedAt: new Date().toISOString(), connected: false, transport: 'Aside MCP over stdio' };
    try {
      const output = await runAsideTool('repl', {
        title: 'Check Secom Aside Browser readiness',
        code: 'console.log(JSON.stringify((await listBrowserTabs()).map(tab=>({active:Boolean(tab.active)}))))',
      }, 30000);
      const match = output.match(/\[[\s\S]*\]\s*$/);
      const tabs = match ? JSON.parse(match[0]) : null;
      result.connected = Array.isArray(tabs);
      result.openTabCount = Array.isArray(tabs) ? tabs.length : null;
    }
    catch (error) { result.error = error.message || 'Aside MCP connection failed.'; }
    const outputArg = process.argv.find((arg) => arg.startsWith('--smoke-output='));
    const outputDir = outputArg ? path.resolve(outputArg.slice('--smoke-output='.length)) : app.getPath('userData');
    fs.mkdirSync(outputDir, { recursive: true });
    fs.writeFileSync(path.join(outputDir, 'secom-aside-mcp-smoke.json'), JSON.stringify(result, null, 2), 'utf8');
    app.exit(result.connected ? 0 : 1);
    return;
  }
  const htmlPath = path.join(__dirname, 'index.html');
  liveUiDir = path.join(app.getPath('userData'), 'live-ui');
  await fs.promises.mkdir(liveUiDir, { recursive: true });
  const customIconPath = path.join(liveUiDir, 'SecomDesk-icon.png');
  const startupIcon = fs.existsSync(customIconPath) && !nativeImage.createFromPath(customIconPath).isEmpty()
    ? customIconPath : path.join(__dirname, 'assets', 'SecomDesk.ico');
  const smokeSession = smokeUserFlow || smokeBrowser ? session.fromPartition(`secom-user-flow-${crypto.randomUUID()}`) : undefined;
  windowRef = new BrowserWindow({
    width: 1360, height: 900, minWidth: 950, minHeight: 700,
    title: '세콤 · 커리어 데스크',
    icon: startupIcon,
    backgroundColor: '#f3f6fb',
    show: !backgroundStart && !smokeUi && !smokeAsideChat && !smokeUserFlow && !smokeBrowser && !smokeChatGPTRecovery && !smokeSelfIntro && !smokeAgentBridge && !smokeCareerLibraryContext,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, ...(smokeSession ? {session: smokeSession} : {}) },
  });
  if (backgroundStart) windowRef.once('ready-to-show', () => {
    if (!windowRef || windowRef.isDestroyed()) return;
    windowRef.showInactive();
    windowRef.minimize();
  });
  browserSession = smokeSession || session.fromPartition('persist:secom-browser-v1');
  browserSession.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));
  browserView = new WebContentsView({ webPreferences: { session: browserSession, contextIsolation: true, nodeIntegration: false, sandbox: true } });
  browserView.setBounds({ x: 0, y: 0, width: 1, height: 1 });
  windowRef.contentView.addChildView(browserView);
  browserView.webContents.on('will-navigate', (event, url) => { if (!safeTarget(url)) event.preventDefault(); });
  browserView.webContents.setWindowOpenHandler(({ url }) => {
    const target = safeTarget(url);
    if (target) navigateEmbeddedBrowser(target).catch((error) => sendEmbeddedBrowserState(false, error.message));
    return { action: 'deny' };
  });
  browserView.webContents.on('did-start-loading', () => sendEmbeddedBrowserState(true));
  browserView.webContents.on('did-stop-loading', () => sendEmbeddedBrowserState(false));
  browserView.webContents.on('did-navigate', () => sendEmbeddedBrowserState(false));
  browserView.webContents.on('did-navigate-in-page', () => sendEmbeddedBrowserState(false));
  browserView.webContents.on('page-title-updated', () => sendEmbeddedBrowserState(browserView.webContents.isLoading()));
  browserView.webContents.on('did-fail-load', (_event, code, description, url, isMainFrame) => {
    if (isMainFrame && code !== -3) sendEmbeddedBrowserState(false, `${description} (${code}) · ${safeTarget(url) ? new URL(url).hostname : '잘못된 주소'}`);
  });
  windowRef.webContents.setWindowOpenHandler(({ url }) => {
    const target = safeTarget(url);
    if (target) shell.openExternal(target);
    return { action: 'deny' };
  });
  windowRef.webContents.on('will-navigate', (event, url) => {
    try {
      if (path.resolve(fileURLToPath(url)).toLowerCase() !== path.resolve(htmlPath).toLowerCase()) event.preventDefault();
    } catch {
      if (url !== pathToFileURL(htmlPath).href) event.preventDefault();
    }
  });
  windowRef.on('closed', () => { if (liveUiWatcher) { liveUiWatcher.close(); liveUiWatcher = null; } if (browserView && !browserView.webContents.isDestroyed()) browserView.webContents.close(); browserView = null; windowRef = null; });
  const rendererErrors = [];
  if (smokeUi || smokeAsideChat || smokeUserFlow || smokeBrowser || smokeCareerLibraryContext || smokeAgentBridge || smokeAgentBridgeIpcMiss) windowRef.webContents.on('console-message', (_event, details) => {
    if (details.level >= 2) { rendererErrors.push(details.message); hiddenSmokeRendererErrors.push(details.message); }
  });
  rendererReady = false;
  windowRef.webContents.on('did-start-loading', () => { rendererReady = false; });
  windowRef.webContents.on('did-start-loading', () => { rendererChatReady = false; });
  windowRef.webContents.on('did-finish-load', () => { rendererReady = true; });
  windowRef.webContents.on('render-process-gone', () => { rendererReady = false; });
  if (!backgroundStart && !hiddenSmokeRequested) {
    windowRef.once('ready-to-show', () => {
      if (windowRef && !windowRef.isDestroyed()) {
        windowRef.show();
        windowRef.focus();
        setTimeout(() => { dockSecomAnd3FBrowser('').catch(() => {}); }, 900);
      }
    });
  }
  classCalendarService = createClassCalendarService({
    filePath: path.join(app.getPath('userData'), 'class-calendar-v1.json'),
    notify: async ({ title, body }) => {
      if (!Notification.isSupported()) return false;
      try { new Notification({ title: notificationText(title, 80), body: notificationText(body, 240), silent: false }).show(); return true; }
      catch { return false; }
    },
  });
  await classCalendarService.load().catch((error) => console.error('Career Desk calendar load failed:', error.message));
  if (!hiddenSmokeRequested) classCalendarService.start();
  await windowRef.loadURL(pathToFileURL(htmlPath).href);
  if (hiddenSmokeRequested) {
    const executeJavaScript = windowRef.webContents.executeJavaScript.bind(windowRef.webContents);
    windowRef.webContents.executeJavaScript = (source, ...args) => executeJavaScript(source, ...args).catch((error) => {
      const outputArg = process.argv.find((arg) => arg.startsWith('--smoke-output='));
      const outputDir = outputArg ? path.resolve(outputArg.slice('--smoke-output='.length)) : app.getPath('userData');
      try { fs.writeFileSync(path.join(outputDir, 'secom-smoke-eval-error.json'), JSON.stringify({ message: String(error?.message || error).slice(0, 1000), source: String(source).slice(0, 240), at: new Date().toISOString() }, null, 2)); } catch {}
      throw error;
    });
  }
  rendererLoadCount = 1;
  // Live renderer package: CSS applies in place; verified JS modules update
  // unpacked renderer files then reload the renderer without restarting Electron.
  const liveUiCss = path.join(liveUiDir, 'override.css');
  const applyLiveUiCss = async () => {
    if (!windowRef || windowRef.isDestroyed()) return;
    try {
      const css = await fs.promises.readFile(liveUiCss, 'utf8');
      const nextKey = await windowRef.webContents.insertCSS(css);
      if (liveUiStyleKey) await windowRef.webContents.removeInsertedCSS(liveUiStyleKey).catch(() => {});
      liveUiStyleKey = nextKey;
    } catch (error) {
      if (error.code !== 'ENOENT') console.warn('Secom live UI CSS update failed:', error.message);
    }
  };
  const applyLiveUiIcon = async () => {
    if (!windowRef || windowRef.isDestroyed() || !fs.existsSync(customIconPath)) return;
    try {
      const image = nativeImage.createFromPath(customIconPath);
      if (image.isEmpty()) return;
      windowRef.setIcon(image);
      const dataUrl = `data:image/png;base64,${(await fs.promises.readFile(customIconPath)).toString('base64')}`;
      await windowRef.webContents.executeJavaScript(`(()=>{const u=${JSON.stringify(dataUrl)};document.querySelectorAll('img.logo').forEach(e=>e.src=u);document.querySelectorAll('link[rel~="icon"]').forEach(e=>e.href=u)})()`).catch(() => {});
    } catch (error) { console.warn('Secom live icon update failed:', error.message); }
  };
  liveUiWatcher = fs.watch(liveUiDir, (_event, filename) => {
    const changed = filename?.toString().toLowerCase();
    if (!changed || changed === 'override.css') setTimeout(applyLiveUiCss, 120);
    if (!changed || changed === 'secomdesk-icon.png') setTimeout(applyLiveUiIcon, 150);
    if ((!changed || changed === 'update.json') && !smokeLiveUpdate) setTimeout(applyStagedLiveUpdate, 300);
  });
  windowRef.webContents.on('did-finish-load', () => { applyLiveUiCss(); applyLiveUiIcon(); });
  windowRef.webContents.on('did-finish-load', () => { rendererLoadCount += 1; });
  await applyLiveUiCss();
  await applyLiveUiIcon();
  if (!smokeLiveUpdate) await applyStagedLiveUpdate();
  scheduleGmailMonitor(0);
  if (smokeAgentBridge) {
    const smokeOutputArg = process.argv.find((arg) => arg.startsWith('--smoke-output='));
    const smokeOutputDir = smokeOutputArg ? path.resolve(smokeOutputArg.slice('--smoke-output='.length)) : app.getPath('userData');
    const progressPath = path.join(smokeOutputDir, 'secom-agent-bridge-progress.json');
    await fs.promises.mkdir(smokeOutputDir, { recursive: true });
    const markProgress = (stage) => fs.promises.writeFile(progressPath, JSON.stringify({ stage, at: new Date().toISOString(), userData: app.getPath('userData'), chromiumUserData: app.commandLine.getSwitchValue('user-data-dir') }), 'utf8');
    await markProgress('window-loaded');
    chatgpt = {
      getSession: async () => ({ status: 'connected', sharing: true, profileLabel: 'Isolated QA profile', identity: { email: 'qa@example.invalid' } }),
      listModels: async () => [{ slug: 'gpt-6-luna', displayName: 'Isolated QA model' }],
      streamResponse: async ({ input }) => ({ text: JSON.stringify({ reply: input.includes('BACKGROUND_CHAT_SMOKE') ? 'MOCK_REPLY:BACKGROUND_CHAT_SMOKE' : 'MOCK_REPLY', proposal: null }) }),
    };
    await windowRef.webContents.executeJavaScript(`new Promise(resolve => setTimeout(resolve, 300))`);
    await windowRef.webContents.executeJavaScript(`window.__secomSmokeAgentBridge=true`);
    await sendState();
    await startAgentBridge();
    await markProgress('bridge-started');
    const bridge = JSON.parse(await fs.promises.readFile(agentBridgeInfoPath, 'utf8'));
    const base = `http://${bridge.host}:${bridge.port}`;
    const unauthorized = await fetch(`${base}/v1/status`).then((response) => response.status);
    await markProgress('unauthorized-checked');
    const originBlocked = await fetch(`${base}/v1/status`, { headers: { authorization: `Bearer ${bridge.token}`, origin: 'http://localhost' } }).then((response) => response.status);
    const statusResponse = await fetch(`${base}/v1/status`, { headers: { authorization: `Bearer ${bridge.token}` } });
    const status = await statusResponse.json();
    await markProgress('status-checked');
    const inputPreserved = await windowRef.webContents.executeJavaScript(`(()=>{const input=document.getElementById('workspaceMessage');input.value='KEEP_UNSENT_DRAFT';return input.value})()`);
    const chatResponse = await fetch(`${base}/v1/chat`, { method: 'POST', headers: { authorization: `Bearer ${bridge.token}`, 'content-type': 'application/json' }, body: JSON.stringify({ prompt: 'BACKGROUND_CHAT_SMOKE' }) });
    const chat = await chatResponse.json();
    await markProgress('chat-responded');
    const renderer = chat.smokeState || {};
    await markProgress('result-building');
    const result = { checkedAt: new Date().toISOString(), passed: false, hiddenWindow: !windowRef.isVisible(), notFocused: !windowRef.isFocused(), isolatedUserData: path.resolve(app.getPath('userData')) === path.resolve(smokeProfile) && path.resolve(app.commandLine.getSwitchValue('user-data-dir')) === path.resolve(smokeProfile), unauthorizedStatus: unauthorized, browserOriginStatus: originBlocked, status, chatStatus: chatResponse.status, chat, inputPreserved: renderer.draft === inputPreserved, draft: renderer.draft || '', transcriptStored: renderer.transcriptStored === true, replyRendered: renderer.replyRendered === true };
    await markProgress('result-built');
    result.rendererRetryCount = agentBridgeRendererRetryCount;
    result.passed = result.hiddenWindow && result.notFocused && result.isolatedUserData && unauthorized === 401 && originBlocked === 403 && status.connected && status.sharing && status.rendererReady && status.chatReady && !status.chatPending && chatResponse.status === 200 && chat.text === 'MOCK_REPLY:BACKGROUND_CHAT_SMOKE' && result.inputPreserved && result.transcriptStored && result.replyRendered && (!smokeAgentBridgeIpcMiss || agentBridgeRendererRetryCount === 1);
    await fs.promises.writeFile(path.join(smokeOutputDir, 'secom-agent-bridge-smoke.json'), JSON.stringify(result, null, 2));
    await markProgress('report-written');
    await markProgress('complete');
    app.exit(result.passed ? 0 : 1);
    return;
  }
  if (smokeCareerLibraryContext) {
    const fixtureDocs = [
      ['Secom_Persona.md', '대화 맥락을 읽고 필요한 질문만 한다.'],
      ['Secom_User_Profile.md', '사용자 프로필은 출처와 날짜를 함께 기록한다.'],
      ['Secom_Vision_Notion.md', '진행할 작업을 조정하고 다음 행동을 제시한다.'],
      ['persona-handoff-protocol.md', '완료한 일과 미완료 작업을 분리해 보고한다.'],
    ];
    for (const [title, previewText] of fixtureDocs) {
      const id = crypto.randomUUID();
      careerLibraryItems.set(id, { id, title, category: 'project', summary: '', tags: [], previewText, googleSourceId: `qa-${id}`, sha256: id });
    }
    const privateId = crypto.randomUUID();
    careerLibraryItems.set(privateId, { id: privateId, title: 'Private local notes.md', category: 'project', summary: '', tags: [], previewText: '선택한 PC 파일의 비공개 메모.', sha256: privateId });
    await new Promise((resolve) => setTimeout(resolve, 300));
    const prompt = 'Secom_Persona.md Secom_User_Profile.md Secom_Vision_Notion.md persona-handoff-protocol.md 페르소나 프로필 비전 handoff';
    const context = await windowRef.webContents.executeJavaScript(`(async()=>({
      shouldLoad:await window.secomDesktop.shouldLoadCareerLibraryContext(${JSON.stringify(prompt)}),
      googleOnly:await window.secomDesktop.getCareerLibraryContext({request:${JSON.stringify(prompt)},allowLocal:false}),
      withLocal:await window.secomDesktop.getCareerLibraryContext({request:${JSON.stringify(prompt)},allowLocal:true}),
      localPromptContext:await window.secomLocalCareerPromptContext(${JSON.stringify(prompt)})
    }))()`);
    const expectedNames = fixtureDocs.map(([name]) => name);
    const returnedNames = context.googleOnly.map((item) => item.title);
    const allGoogleDocsFound = expectedNames.every((name) => returnedNames.includes(name));
    const noLocalLeak = !returnedNames.includes('Private local notes.md') && context.googleOnly.every((item) => item.sourceLabel === 'Secom에 가져온 Google Drive 사본');
    const localReadStillGated = context.withLocal.some((item) => item.title === 'Private local notes.md');
    const expectedPrinciples = ['대화 맥락을 읽고 필요한 질문만 한다.', '사용자 프로필은 출처와 날짜를 함께 기록한다.', '진행할 작업을 조정하고 다음 행동을 제시한다.', '완료한 일과 미완료 작업을 분리해 보고한다.'];
    const localContextIncludesAll = expectedNames.every((name) => context.localPromptContext.includes(name)) && expectedPrinciples.every((principle) => context.localPromptContext.includes(principle));
    const outputArg = process.argv.find((arg) => arg.startsWith('--smoke-output='));
    const outputDir = outputArg ? path.resolve(outputArg.slice('--smoke-output='.length)) : app.getPath('userData');
    await fs.promises.mkdir(outputDir, { recursive: true });
    const report = { passed: Boolean(context.shouldLoad && allGoogleDocsFound && noLocalLeak && localReadStillGated && localContextIncludesAll && rendererErrors.length === 0 && !windowRef.isVisible() && !windowRef.isFocused()), hiddenWindow: !windowRef.isVisible(), notFocused: !windowRef.isFocused(), shouldLoad: context.shouldLoad, expectedNames, returnedNames, allGoogleDocsFound, noLocalLeak, localReadStillGated, localContextIncludesAll, localContextLength: context.localPromptContext.length, rendererErrors, checkedAt: new Date().toISOString() };
    await fs.promises.writeFile(path.join(outputDir, 'secom-career-library-context-smoke.json'), JSON.stringify(report, null, 2), 'utf8');
    app.exit(report.passed ? 0 : 1);
    return;
  }
  if (smokeChatGPTRecovery) {
    const state = await currentState();
    const original = await fs.promises.readFile(smokeRecoveryFixture);
    const originalStorePreserved = crypto.createHash('sha256').update(original).digest('hex') === smokeRecoveryFixtureHash;
    const recoveryStoreExists = await fs.promises.stat(path.join(app.getPath('userData'), 'chatgpt-recovery')).then((info) => info.isDirectory()).catch(() => false);
    const marker = JSON.parse(await fs.promises.readFile(chatGPTStorageModeFile(), 'utf8'));
    const recoveryNoticeVisible = await windowRef.webContents.executeJavaScript(`(() => { const n = document.getElementById('chatGPTConnectionNotice'); return Boolean(n && !n.hidden && n.textContent.includes('원본은 그대로 보존')) })()`);
    const passed = state.session.status === 'disconnected' && state.storageRecovery?.active && originalStorePreserved && recoveryStoreExists && marker.mode === 'recovery' && recoveryNoticeVisible && rendererErrors.length === 0;
    const outputArg = process.argv.find((arg) => arg.startsWith('--smoke-output='));
    const outputDir = outputArg ? path.resolve(outputArg.slice('--smoke-output='.length)) : app.getPath('userData');
    fs.mkdirSync(outputDir, { recursive: true });
    fs.writeFileSync(path.join(outputDir, 'secom-chatgpt-recovery-smoke.json'), JSON.stringify({ passed, hiddenWindow: windowRef.isVisible() === false, originalStorePreserved, recoveryStoreExists, markerMode: marker.mode, sessionStatus: state.session.status, recoveryNoticeVisible, rendererErrors, checkedAt: new Date().toISOString() }, null, 2));
    app.exit(passed ? 0 : 1);
    return;
  }
  if (smokeSelfIntro) {
    const outputArg = process.argv.find((arg) => arg.startsWith('--smoke-output='));
    const outputDir = outputArg ? path.resolve(outputArg.slice('--smoke-output='.length)) : app.getPath('userData');
    fs.mkdirSync(outputDir, { recursive: true });
    const result = await windowRef.webContents.executeJavaScript(`(async () => {
      if (!window.secomSelfIntro) return { ok: false, reason: 'secomSelfIntro missing' };
      const st = await window.secomDesktop.getOnlyChatState();
      const sel = document.getElementById('agentProvider');
      if (st?.connected && sel) { sel.value = 'onlychat'; sel.dispatchEvent(new Event('change', { bubbles: true })); }
      window.secomSelfIntro.saveFields({
        status: '홍익대학교 세종캠퍼스 게임그래픽디자인전공 재학 중',
        desiredRole: '3D 게임 아트나 AI/게임 강사 쪽을 생각 중이지만 정확히 뭘 먼저 해야 할지 추천받고 싶어요',
        skills: 'Blender, Unreal Engine 5, Photoshop, 3D 모델링/렌더링 프로젝트 경험',
        constraints: '세종/대전 또는 온라인 원격 근무 선호, 주 2~3일 가능',
        prepAndGoals: '1~2개월 내 시작 가능한 일이나 알바, 준비할 것과 기간이 궁금해요'
      });
      await window.secomSelfIntro.generateFollowUps();
      const afterFollow = window.secomSelfIntro.getState();
      const chatReply = await new Promise((resolve) => {
        let done = false;
        const t = setTimeout(() => { if (!done) { done = true; resolve({ completed: false, reason: 'timeout' }); } }, 90000);
        window.addEventListener('secom-ai-complete', (ev) => {
          if (done) return;
          done = true;
          clearTimeout(t);
          resolve({ completed: true, text: String(ev.detail?.text || '') });
        }, { once: true });
        document.querySelector('.workbenchNav button[data-view="chat"]')?.click();
        const inp = document.getElementById('workspaceMessage');
        const btn = document.getElementById('sendWorkspaceMessage');
        inp.value = '야 나 일할데좀 찾아보던가 아니면 추천하셈';
        btn.click();
      });
      return {
        ok: Boolean(st?.connected) && afterFollow.followUps.length >= 1 && chatReply.completed && chatReply.text.length > 20,
        onlyChatConnected: Boolean(st?.connected),
        followUpCount: afterFollow.followUps.length,
        followUps: afterFollow.followUps.map((q) => q.question),
        badgeText: document.getElementById('selfIntroBadge')?.textContent || '',
        chatReply,
      };
    })()`, true).catch((err) => ({ ok: false, reason: err?.message || String(err) }));
    fs.writeFileSync(path.join(outputDir, 'secom-self-intro-smoke.json'), JSON.stringify(result, null, 2), 'utf8');
    app.exit(result.ok ? 0 : 1);
    return;
  }
  if (smokeAsideChat) {
    const result = await windowRef.webContents.executeJavaScript(`new Promise(resolve => {
      let settled = false;
      const finish = value => { if (settled) return; settled = true; clearTimeout(timeout); window.removeEventListener('secom-ai-complete', onComplete); resolve(value); };
      const onComplete = event => {
        setTimeout(() => {
          const bubbles = [...document.querySelectorAll('#workspaceChatFeed .chatBubble.agent')];
          finish({ completed: true, reply: String(event.detail?.text || ''), renderedReply: String(bubbles.at(-1)?.innerText || ''), status: document.getElementById('workspaceAIStatus')?.textContent || '', careerStatus: String(event.detail?.careerStatus || '') });
        }, 0);
      };
      const timeout = setTimeout(() => finish({ completed: false, reason: 'Aside chat response timed out' }), ${smokeCareerChat ? 420000 : 180000});
      document.querySelector('[data-view="chat"]')?.click();
      const provider = document.getElementById('agentProvider');
      const input = document.getElementById('workspaceMessage');
      const send = document.getElementById('sendWorkspaceMessage');
      const careerContext = document.getElementById('careerContextEnabled');
      if (!provider || !input || !send) return finish({ completed: false, reason: 'Secom chat controls were not found' });
      if (careerContext) careerContext.checked = false;
      provider.value = 'aside';
      input.value = ${JSON.stringify(smokeCareerChat
        ? '새 공고를 실제 채용 사이트에서 검색하고 출처 URL과 마감·고용형태·지역·필수조건을 확인해 주세요. 정규직·계약직·강사, 게임기획·AI/게임 강의·2D/3D 아트 분야를 넓게 검색하고 단기 알바는 제외하세요. 사용자 정보: 홍익대학교 세종캠퍼스 게임 프로젝트와 졸업연구프로젝트 자료가 있고, 과거 3D 게임 아트 및 영상 편집 자료가 있습니다. 현재 경력연수, Photoshop/Clip Studio 숙련도, 거주·통근 가능 지역과 수업 가능 시간은 확인되지 않았으니 추측하지 말고 질문하세요. 이번 격리 테스트에서는 지원서를 작성하거나 제출하지 마세요. Secom의 공고 검색만 검증합니다.'
        : '연결 점검입니다. 외부 작업이나 검색은 하지 말고 답변은 정확히 SECOM_CHAT_SMOKE_OK 한 줄만 출력해 주세요.')};
      window.addEventListener('secom-ai-complete', onComplete, { once: true });
      send.click();
    })`, true).catch(error => ({ completed: false, reason: error.message || String(error) }));
    const report = await windowRef.webContents.executeJavaScript(`({savedJobs:JSON.parse(localStorage.getItem('secom-career-desk-v1')||'[]').map(job=>({company:job.company,role:job.role,url:job.url,status:job.status})),chatBubbles:[...document.querySelectorAll('#workspaceChatFeed .chatBubble.agent')].map(node=>node.innerText)})`).catch(() => ({ savedJobs: [], chatBubbles: [] }));
    const careerChatVerified = smokeCareerChat
      ? result.completed === true && result.renderedReply.trim().length > 0 && !/^session_id:/im.test(result.renderedReply) && /채용|공고|검색|필요|확인/i.test(result.renderedReply) && ['completed', 'partial', 'needs_user_action'].includes(result.careerStatus) && result.status !== '채용 사이트 검색 실패'
      : result.completed === true && result.renderedReply.trim().length > 0 && /SECOM_CHAT_SMOKE_OK/.test(result.renderedReply) && !/^session_id:/im.test(result.renderedReply) && result.status === 'Aside MCP 에이전트 준비 완료';
    const passed = careerChatVerified && rendererErrors.length === 0;
    const outputArg = process.argv.find((arg) => arg.startsWith('--smoke-output='));
    const outputDir = outputArg ? path.resolve(outputArg.slice('--smoke-output='.length)) : app.getPath('userData');
    fs.mkdirSync(outputDir, { recursive: true });
    fs.writeFileSync(path.join(outputDir, smokeCareerChat ? 'secom-career-chat-smoke.json' : 'secom-aside-chat-smoke.json'), JSON.stringify({ passed, hiddenWindow: windowRef.isVisible() === false, result, report, rendererErrors, runtimeAppPath: app.getAppPath(), checkedAt: new Date().toISOString() }, null, 2), 'utf8');
    app.exit(passed ? 0 : 1);
    return;
  }
  if (smokeBrowser) {
    const outputArg = process.argv.find((arg) => arg.startsWith('--smoke-output='));
    const outputDir = outputArg ? path.resolve(outputArg.slice('--smoke-output='.length)) : app.getPath('userData');
    fs.mkdirSync(outputDir, { recursive: true });
    let error = '';
    let page = {};
    const interactions = { back: false, forward: false, reload: false };
    try {
      await windowRef.webContents.executeJavaScript(`(()=>{const r=document.getElementById('jobBrowser').getBoundingClientRect();window.secomDesktop.setBrowserBounds({x:r.x,y:r.y,width:r.width,height:r.height});return {browserMode:document.getElementById('browserMode')?.value,controls:['browserBack','browserForward','browserReload','analyzeSite'].every(id=>Boolean(document.getElementById(id)))}})()`);
      await navigateEmbeddedBrowser('https://example.com/');
      page = await browserView.webContents.executeJavaScript(`({title:document.title,url:location.href,text:document.body.innerText.slice(0,500)})`);
      await navigateEmbeddedBrowser('https://example.org/');
      const waitForUrl = async (expected) => {
        for (let attempt = 0; attempt < 30; attempt += 1) {
          if (browserView.webContents.getURL() === expected && !browserView.webContents.isLoading()) return true;
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
        return false;
      };
      await windowRef.webContents.executeJavaScript(`window.secomDesktop.commandBrowser('back')`);
      interactions.back = await waitForUrl('https://example.com/');
      await windowRef.webContents.executeJavaScript(`window.secomDesktop.commandBrowser('forward')`);
      interactions.forward = await waitForUrl('https://example.org/');
      await windowRef.webContents.executeJavaScript(`window.secomDesktop.commandBrowser('reload')`);
      for (let attempt = 0; attempt < 30 && browserView.webContents.isLoading(); attempt += 1) await new Promise((resolve) => setTimeout(resolve, 100));
      interactions.reload = browserView.webContents.getURL() === 'https://example.org/' && !browserView.webContents.isLoading();
    } catch (failure) { error = failure.message || String(failure); }
    const result = { checkedAt: new Date().toISOString(), hiddenWindow: !windowRef.isVisible(), browserViewCreated: Boolean(browserView && !browserView.webContents.isDestroyed()), ephemeralSession: browserSession.isPersistent() === false, page, interactions, error, rendererErrors };
    result.passed = result.hiddenWindow && result.browserViewCreated && result.ephemeralSession && result.page.url === 'https://example.com/' && /Example Domain/i.test(`${result.page.title || ''} ${result.page.text || ''}`) && Object.values(interactions).every(Boolean) && !error && rendererErrors.length === 0;
    fs.writeFileSync(path.join(outputDir, 'secom-browser-smoke.json'), JSON.stringify(result, null, 2), 'utf8');
    app.exit(result.passed ? 0 : 1);
    return;
  }
  if (smokeUserFlow) {
    localWorkspaceFolder = path.join(app.getPath('userData'), 'SecomDocuments');
    await fs.promises.mkdir(localWorkspaceFolder, { recursive: true });
    await windowRef.webContents.executeJavaScript(`localStorage.removeItem('secom-career-desk-v1');localStorage.removeItem('secom-workspaces-v1');localStorage.removeItem('secom-workspace-chats-v1')`);
    const cleanReload = new Promise((resolve) => windowRef.webContents.once('did-finish-load', resolve));
    windowRef.webContents.reload();
    await cleanReload;
    await new Promise((resolve) => setTimeout(resolve, 500));
    const ui = await windowRef.webContents.executeJavaScript(`(async () => {
      const byId = id => document.getElementById(id);
      const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
      const initial = { count: byId('countAll').textContent, stored: JSON.parse(localStorage.getItem('secom-career-desk-v1') || '[]').length };
      byId('addBtn').click();
      byId('company').value = 'Secom isolated QA';
      byId('role').value = '2D Art Instructor';
      byId('genre').value = '2D 아트';
      byId('status').value = '검토 중';
      byId('location').value = 'QA only';
      byId('employment').value = '샘플';
      byId('url').value = 'https://example.com/secom-qa';
      byId('notes').value = '임시 자동검증 데이터';
      byId('nextAction').value = '다음 단계 검사';
      byId('form').requestSubmit();
      await wait(50);
      const created = { count: byId('countAll').textContent, rows: byId('rows').querySelectorAll('tr').length, text: byId('rows').innerText };
      byId('search').value = 'isolated QA'; byId('search').dispatchEvent(new Event('input', {bubbles:true}));
      const searched = byId('rows').querySelectorAll('tr').length;
      byId('genreFilter').value = '2D 아트'; byId('genreFilter').dispatchEvent(new Event('change', {bubbles:true}));
      const filtered = byId('rows').querySelectorAll('tr').length;
      byId('search').value = ''; byId('search').dispatchEvent(new Event('input', {bubbles:true}));
      const edit = byId('rows').querySelector('[data-edit]'); edit.click();
      byId('status').value = '접수 확인'; byId('form').requestSubmit();
      await wait(50);
      const updated = JSON.parse(localStorage.getItem('secom-career-desk-v1') || '[]')[0];
      byId('filter').value = '접수 확인'; byId('filter').dispatchEvent(new Event('change', {bubbles:true}));
      const statusFiltered = byId('rows').querySelectorAll('tr').length;
      const chatgpt = await window.secomDesktop.getState();
      let chatgptGate = 'unexpected';
      try { await window.secomDesktop.askChatGPT({prompt:'offline QA', model:'test'}); }
      catch (error) { chatgptGate = String(error.message || error); }
      const documentSaved = await window.secomDesktop.saveLocalDocument({name:'secom-isolated-qa-document',content:'Isolated Secom document permission check.'});
      let overwriteDenied = false, pathTraversalDenied = false;
      try { await window.secomDesktop.saveLocalDocument({name:'secom-isolated-qa-document',content:'overwrite'}); } catch { overwriteDenied = true; }
      try { await window.secomDesktop.saveLocalDocument({name:'../escape',content:'path escape'}); } catch { pathTraversalDenied = true; }
      return {initial, created, searched, filtered, statusFiltered, updated: {status:updated?.status, appliedAtPresent:Boolean(updated?.appliedAt)}, chatgpt:{status:chatgpt.session?.status, sharing:chatgpt.session?.sharing, disconnectedGate:chatgptGate}, documentSaved, overwriteDenied, pathTraversalDenied};
    })()`);
    let localDocumentVerified = false;
    if (ui.documentSaved?.path && path.dirname(ui.documentSaved.path) === localWorkspaceFolder) {
      const savedText = await fs.promises.readFile(ui.documentSaved.path, 'utf8');
      localDocumentVerified = savedText === 'Isolated Secom document permission check.';
      await fs.promises.unlink(ui.documentSaved.path);
    }
    ui.localDocumentVerified = localDocumentVerified;
    const reloadPromise = new Promise((resolve) => windowRef.webContents.once('did-finish-load', resolve));
    windowRef.webContents.reload();
    await reloadPromise;
    await new Promise((resolve) => setTimeout(resolve, 400));
    ui.restored = await windowRef.webContents.executeJavaScript(`({count:document.getElementById('countAll').textContent,rows:document.getElementById('rows').querySelectorAll('tr').length,status:JSON.parse(localStorage.getItem('secom-career-desk-v1')||'[]')[0]?.status})`);
    const passed = ui.initial.stored === 1 && ui.initial.count === '1' && ui.created.rows === 2 && ui.searched === 1 && ui.filtered === 1 && ui.statusFiltered === 1 && ui.updated.status === '접수 확인' && ui.updated.appliedAtPresent && ui.chatgpt.status === 'disconnected' && /connected|session|동의/i.test(ui.chatgpt.disconnectedGate) && localDocumentVerified && ui.overwriteDenied && ui.pathTraversalDenied && ui.restored.count === '2' && ui.restored.rows === 2 && ui.restored.status === '접수 확인' && rendererErrors.length === 0;
    const outputArg = process.argv.find((arg) => arg.startsWith('--smoke-output='));
    const outputDir = outputArg ? path.resolve(outputArg.slice('--smoke-output='.length)) : app.getPath('userData');
    fs.mkdirSync(outputDir, { recursive: true });
    const reportPath = path.join(outputDir, 'secom-user-flow-smoke.json');
    fs.writeFileSync(reportPath, JSON.stringify({passed, hiddenWindow:windowRef.isVisible()===false, ui, rendererErrors, checkedAt:new Date().toISOString()}, null, 2), 'utf8');
    app.exit(passed ? 0 : 1);
    return;
  }
  if (smokeUi) {
    await new Promise((resolve) => setTimeout(resolve, 800));
    let liveUpdateSmoke = null;
    if (smokeLiveUpdate) {
      const before = await windowRef.webContents.executeJavaScript(`(()=>{const e=document.getElementById('search');if(!e)return null;e.value='unsent hot swap draft';e.focus();e.setSelectionRange(7,11);return {value:e.value,focus:e.id,selectionStart:e.selectionStart,selectionEnd:e.selectionEnd}})()`);
      const reloaded = new Promise((resolve) => {
        const timeout = setTimeout(() => resolve(false), 10000);
        windowRef.webContents.once('did-finish-load', () => { clearTimeout(timeout); resolve(true); });
      });
      await applyStagedLiveUpdate();
      const reloadObserved = await reloaded;
      await new Promise((resolve) => setTimeout(resolve, 120));
      const after = await windowRef.webContents.executeJavaScript(`(()=>{const e=document.getElementById('search');return {value:e?.value||'',focus:document.activeElement?.id||'',selectionStart:e?.selectionStart??null,selectionEnd:e?.selectionEnd??null}})()`);
      let status = null;
      try { status = JSON.parse(await fs.promises.readFile(path.join(liveUiDir, 'status.json'), 'utf8')); } catch {}
      liveUpdateSmoke = { before, after, status, reloadObserved, reloadCount: rendererLoadCount, draftPreserved: Boolean(before && after.value === before.value), focusPreserved: Boolean(before && after.focus === before.focus), caretPreserved: Boolean(before && after.selectionStart === before.selectionStart && after.selectionEnd === before.selectionEnd), passed: Boolean(reloadObserved && before && after.value === before.value && status?.status === 'applied' && rendererLoadCount >= 2) };
    }
    const interactionCheck = await windowRef.webContents.executeJavaScript(`(async () => {
      const taskQueueHidden = !document.querySelector('.taskQueue') && !document.querySelector('.aiDesk') && !document.getElementById('queuedTaskTitle') && !document.getElementById('aiPrompt');
      if (!taskQueueHidden) return { ok: false, reason: 'task queue or quick AI still visible' };
      const localJobSearch = (window.secomSearchSavedJobs?.('내 게임 강의 공고') || []).some(job => job.company.includes('SBS아카데미') && job.role.includes('2D 게임원화 강사'));
      const ossHelpers = await window.secomOSSJobTrackerReady;
      const ossDuplicateDetection = Boolean(ossHelpers?.findDuplicateApplication(
        { company: 'Secom Smoke', title: 'AI Instructor', url: 'https://jobs.example/role/1?utm_source=smoke', appliedDate: '2026-10-01' },
        [{ id: 'existing', company: 'Secom Smoke', title: 'AI Instructor', url: 'https://jobs.example/role/1', status: 'Active', appliedDate: '2026-10-01' }]
      ));
      const smokeApplications = [
        { id: 'due', company: 'Secom Smoke', title: 'AI Instructor', status: 'Active', appliedDate: '2000-01-01', followUpDate: '2000-01-02' },
        { id: 'closed', company: 'Secom Closed', title: 'AI Instructor', status: 'Rejected', appliedDate: '2000-01-01', followUpDate: '2000-01-02' }
      ];
      const dueApps = ossHelpers?.filterAndSortApplications(smokeApplications, { dueOnly: true }) || [];
      const ossDueFollowupDetection = dueApps.some((application) => application.id === 'due') && !dueApps.some((application) => application.id === 'closed');
      const originalConfirm = window.confirm;
      const trackerForm = document.getElementById('form');
      let duplicateWarning = '';
      window.confirm = (message) => { duplicateWarning = String(message); return false; };
      document.getElementById('addBtn')?.click();
      document.getElementById('company').value = 'SBS아카데미 게임학원 수원점';
      document.getElementById('role').value = '2D 게임원화 강사';
      document.getElementById('url').value = 'https://www.jobkorea.co.kr/Recruit/GI_Read/50136722?utm_source=smoke';
      trackerForm?.requestSubmit();
      await new Promise(resolve => setTimeout(resolve, 80));
      const ossDuplicateConfirmation = duplicateWarning.includes('중복') && document.getElementById('dlg')?.open;
      document.getElementById('cancelBtn')?.click();
      window.confirm = () => true;
      document.getElementById('addBtn')?.click();
      document.getElementById('company').value = 'OSS QA Institute';
      document.getElementById('role').value = 'Follow-up QA';
      document.getElementById('url').value = 'https://jobs.example/secom-oss-followup-smoke';
      document.getElementById('followup').value = '2000-01-02';
      trackerForm?.requestSubmit();
      await new Promise(resolve => setTimeout(resolve, 100));
      const smokeRow = [...document.querySelectorAll('#rows tr')].find((row) => row.textContent.includes('OSS QA Institute'));
      ossHelpers?.decorateFollowUps?.();
      const dueCell = smokeRow?.querySelector('.hideMobile .sub');
      const ossDueFollowupDebug = { rowFound: Boolean(smokeRow), rowText: smokeRow?.textContent || '', dueCellFound: Boolean(dueCell), dueCellText: dueCell?.textContent || '', dueCellClass: dueCell?.className || '', savedFollowup: JSON.parse(localStorage.getItem('secom-career-desk-v1') || '[]').find((item) => item.company === 'OSS QA Institute')?.followup || '' };
      const ossDueFollowupDecorated = Boolean(smokeRow?.textContent.includes('확인 기한 지남') && smokeRow.querySelector('.ossOverdue'));
      smokeRow?.querySelector('[data-edit]')?.click();
      document.getElementById('deleteBtn')?.click();
      await new Promise(resolve => setTimeout(resolve, 80));
      window.confirm = originalConfirm;
      const ossSmokeDataRemoved = ![...document.querySelectorAll('#rows tr')].some((row) => row.textContent.includes('OSS QA Institute'));      const careerDocs = document.querySelectorAll('[data-career-attach]');
      const careerButton = careerDocs[0];
      careerButton?.click();
      const careerAttached = document.getElementById('workspaceMessage')?.value.includes('Drive 자료 첨부');
      document.getElementById('workspaceMessage').value = '';
      document.getElementById('careerAskSetup')?.click();
      const setupPromptPrepared = document.getElementById('workspaceMessage')?.value.includes('Google Drive 계정을');
      document.getElementById('workspaceMessage').value = '';
      const careerContext = window.secomCareerPromptContext?.() || '';
      document.getElementById('openDrive')?.click();
      await new Promise(resolve => setTimeout(resolve, 100));
      const queue = JSON.parse(localStorage.getItem('secom-task-queue-v1') || '[]');
      const profilePrivacyCheck = !/출생연도\s*:|주거\s*:|이메일\s*:/i.test(careerContext);
      const careerProfileInput = document.getElementById('careerProfileText');
      const careerProfileSave = document.getElementById('careerProfileSave');
      const previousCareerProfile = localStorage.getItem('secom-career-profile-v1');
      const profileEditorPresent = Boolean(careerProfileInput && careerProfileSave);
      if (profileEditorPresent) {
        careerProfileInput.value = 'Smoke profile: game planning and AI teaching';
        careerProfileSave.click();
      }
      const careerProfilePersisted = localStorage.getItem('secom-career-profile-v1') === 'Smoke profile: game planning and AI teaching';
      const careerProfileContext = window.secomCareerPromptContext?.() || '';
      const careerProfileIncluded = careerProfileContext.includes('Smoke profile: game planning and AI teaching');
      if (previousCareerProfile === null) localStorage.removeItem('secom-career-profile-v1');
      else localStorage.setItem('secom-career-profile-v1', previousCareerProfile);
      if (careerProfileInput) careerProfileInput.value = previousCareerProfile || '2026-10-25 사용자 확인 목표';
      const careerProfileCheck = profileEditorPresent && careerProfilePersisted && careerProfileIncluded;
      const driveSetupStatusKnown = careerContext.includes('일반 사용자에게 OAuth Client ID') && careerContext.includes('Google 계정 상태');
      document.querySelector('[data-view="portfolio"]')?.click();
      const portfolioDiagnostics = { visible: !document.querySelector('.portfolioBoard')?.hidden, tabCount: document.querySelectorAll('#portfolioBoardTabs button').length, nodeCount: document.querySelectorAll('#portfolioCanvas .drawflow-node').length, canvasChildren: document.getElementById('portfolioCanvas')?.children.length || 0, drawflowGlobal: typeof Drawflow };
      const portfolioBoardReady = portfolioDiagnostics.visible && portfolioDiagnostics.tabCount >= 4 && portfolioDiagnostics.nodeCount >= 1;
      const originalPrompt = window.prompt;
      let answers = ['Smoke 보드 저장 카드', '스모크 테스트 임시 내용'];
      window.prompt = () => answers.shift() ?? '';
      document.getElementById('portfolioAddCard')?.click();
      window.prompt = originalPrompt;
      await new Promise(resolve => setTimeout(resolve, 260));
      let storedBoard = JSON.parse(localStorage.getItem('secom-portfolio-boards-v1') || '{}');
      const boardCardCreated = JSON.stringify(storedBoard).includes('Smoke 보드 저장 카드');
      const boardTabs = document.querySelectorAll('#portfolioBoardTabs button');
      boardTabs[1]?.click(); boardTabs[0]?.click();
      const savedCardRestored = [...document.querySelectorAll('#portfolioCanvas .drawflow-node')].some(node => node.innerText.includes('Smoke 보드 저장 카드'));
      const testCardNode = [...document.querySelectorAll('#portfolioCanvas .drawflow-node')].find(node => node.innerText.includes('Smoke 보드 저장 카드'));
      testCardNode?.querySelector('[data-board-edit]')?.click();
      document.getElementById('portfolioEditorTitle').value = 'Smoke 보드 수정 카드';
      document.getElementById('portfolioEditorBody').value = '수정 내용';
      document.getElementById('portfolioEditorSave')?.click();
      await new Promise(resolve => setTimeout(resolve, 260));
      storedBoard = JSON.parse(localStorage.getItem('secom-portfolio-boards-v1') || '{}');
      const boardCardEditSaved = JSON.stringify(storedBoard).includes('Smoke 보드 수정 카드');
      const boardCanvas = document.getElementById('portfolioCanvas');
      boardCanvas?.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 't' }));
      const titleEditorOpened = document.getElementById('portfolioTextEditor')?.hidden === false;
      const titleInput = document.getElementById('portfolioEditorTitle');
      const bodyInput = document.getElementById('portfolioEditorBody');
      titleInput.value = 'Smoke 큰 제목 카드'; bodyInput.value = '전체를 굵게 만들 제목 내용'; bodyInput.focus();
      bodyInput.setSelectionRange(0, bodyInput.value.length);
      bodyInput.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'b', ctrlKey: true }));
      bodyInput.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: '+', ctrlKey: true }));
      titleInput.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'b', ctrlKey: true }));
      titleInput.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: '+', ctrlKey: true }));
      document.getElementById('portfolioEditorSave')?.click();
      await new Promise(resolve => setTimeout(resolve, 260));
      storedBoard = JSON.parse(localStorage.getItem('secom-portfolio-boards-v1') || '{}');
      const formattedTitleCard = JSON.stringify(storedBoard).includes('Smoke 큰 제목 카드') && JSON.stringify(storedBoard).includes('**전체를 굵게 만들 제목 내용**') && Object.values(storedBoard.boards.find(board => board.id === storedBoard.activeBoardId)?.flow?.drawflow?.Home?.data || {}).some(node => node.data?.headingCard && node.data.titleSize >= 40);
      document.getElementById('portfolioFullscreen')?.click();
      await new Promise(resolve => setTimeout(resolve, 80));
      const fullscreenEntered = document.fullscreenElement === document.querySelector('.portfolioBoard') || document.querySelector('.portfolioBoard')?.classList.contains('isImmersive');
      document.getElementById('portfolioFullscreen')?.click();
      await new Promise(resolve => setTimeout(resolve, 80));
      const fullscreenExited = !document.fullscreenElement && !document.querySelector('.portfolioBoard')?.classList.contains('isImmersive');
      const selectedNode = [...document.querySelectorAll('#portfolioCanvas .drawflow-node')].find(node => node.innerText.includes('Smoke 보드 수정 카드')) || document.querySelector('#portfolioCanvas .drawflow-node');
      selectedNode?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 40, clientY: 40 }));
      selectedNode?.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0, clientX: 40, clientY: 40 }));
      const selectedThen = selectedNode?.classList.contains('selected') || false;
      const drawflowBackground = boardCanvas?.querySelector('.drawflow');
      drawflowBackground?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 780, clientY: 620 }));
      drawflowBackground?.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0, clientX: 780, clientY: 620 }));
      const backgroundClickClearsSelection = selectedThen && !selectedNode?.classList.contains('selected');
      const panBefore = boardCanvas?.querySelector('.drawflow')?.style.transform || '';
      drawflowBackground?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 1, pointerId: 91, clientX: 500, clientY: 420, isPrimary: true }));
      drawflowBackground?.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, button: 1, pointerId: 91, clientX: 540, clientY: 450, isPrimary: true }));
      drawflowBackground?.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 1, pointerId: 91, clientX: 540, clientY: 450, isPrimary: true }));
      const middleButtonPans = Boolean(panBefore !== (boardCanvas?.querySelector('.drawflow')?.style.transform || ''));
      const scaleFromTransform = () => Number(((boardCanvas?.querySelector('.drawflow')?.style.transform || '').split('scale(')[1] || '').split(')')[0] || 1);
      const beforePlainWheelZoom = scaleFromTransform();
      const wheelTestEvent = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -120, clientX: 650, clientY: 430 });
      drawflowBackground?.dispatchEvent(wheelTestEvent);
      const afterPlainWheelZoom = scaleFromTransform();
      const plainWheelZooms = afterPlainWheelZoom > beforePlainWheelZoom;
      for (let i = 0; i < 20; i++) boardCanvas?.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 120, clientX: 650, clientY: 430 }));
      const afterWheelZoomOut = scaleFromTransform();
      const zoomOutRemainsBounded = afterWheelZoomOut >= 0.19 && afterWheelZoomOut <= 0.21;
      const minZoomPanBefore = boardCanvas?.querySelector('.drawflow')?.style.transform || '';
      boardCanvas?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, pointerId: 92, clientX: 600, clientY: 500, isPrimary: true }));
      boardCanvas?.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, button: 0, pointerId: 92, clientX: 680, clientY: 560, isPrimary: true }));
      boardCanvas?.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, button: 0, pointerId: 92, clientX: 680, clientY: 560, isPrimary: true }));
      const blankDragPansAtMinZoom = Boolean(zoomOutRemainsBounded && minZoomPanBefore !== (boardCanvas?.querySelector('.drawflow')?.style.transform || ''));
      const zoomControlBefore = scaleFromTransform(); document.getElementById('portfolioZoomIn')?.click(); const zoomControlAfter = scaleFromTransform();
      const zoomControlWorksAfterPan = zoomControlAfter > zoomControlBefore;
      const selectedCardIsNeutral = Boolean(selectedNode && getComputedStyle(selectedNode).backgroundColor === 'rgb(255, 255, 255)' && getComputedStyle(selectedNode).cursor === 'grab');
      const originalBoardId = JSON.parse(localStorage.getItem('secom-portfolio-boards-v1') || '{}').activeBoardId;
      const relationCard = [...document.querySelectorAll('#portfolioCanvas .drawflow-node')].find(node => node.innerText.includes('Smoke 보드 수정 카드')) || selectedNode;
      relationCard?.querySelector('[data-link-card]')?.click();
      const linkTarget = document.getElementById('portfolioLinkTarget');
      const boardSnapshot = JSON.parse(localStorage.getItem('secom-portfolio-boards-v1') || '{}');
      const targetBoardId = boardSnapshot.boards.find(board => board.id !== originalBoardId)?.id;
      const targetOption = [...(linkTarget?.options || [])].find(option => option.value.startsWith(targetBoardId + '::'));
      if (linkTarget && targetOption) linkTarget.value = targetOption.value;
      document.getElementById('portfolioLinkConfirm')?.click();
      const storedRelations = JSON.parse(localStorage.getItem('secom-portfolio-links-v1') || '[]');
      const crossBoardLinkSaved = storedRelations.some(link => link.fromBoard === originalBoardId && link.toBoard === targetBoardId);
      const relationContextAvailable = window.secomPortfolioPromptContext?.('이력서 보드 연결')?.includes('명시적으로 저장된 보드 관계') || false;
      const relationArrowRendered = Boolean(document.querySelector('#portfolioCanvas .boardCardRelations button[data-open-board-link]'));
      const arrowHandle = document.querySelector('#portfolioCanvas .relationArrowHandle[data-drag-relation]');
      const transfer = new DataTransfer();
      arrowHandle?.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: transfer }));
      boardCanvas?.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: transfer }));
      boardCanvas?.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }));
      const arrowRemovedByDrop = !JSON.parse(localStorage.getItem('secom-portfolio-links-v1') || '[]').some(link => link.fromBoard === originalBoardId && link.toBoard === targetBoardId);
      document.querySelectorAll('#portfolioBoardTabs button').forEach(button => { if (button.getAttribute('aria-pressed') === 'false' && button.textContent === boardSnapshot.boards.find(board => board.id === originalBoardId)?.name) button.click(); });
      const wheelZoomDebug = { before: beforePlainWheelZoom, afterWheel: afterPlainWheelZoom, afterZoomOut: afterWheelZoomOut, afterZoomButton: zoomControlAfter, deltaY: wheelTestEvent.deltaY, prevented: wheelTestEvent.defaultPrevented, target: wheelTestEvent.target?.className || '', transform: boardCanvas?.querySelector('.drawflow')?.style.transform || '' };
      const pointerAndRelationChecks = backgroundClickClearsSelection && middleButtonPans && plainWheelZooms && zoomOutRemainsBounded && blankDragPansAtMinZoom && zoomControlWorksAfterPan && selectedCardIsNeutral && crossBoardLinkSaved && relationContextAvailable && relationArrowRendered && arrowRemovedByDrop;
      document.getElementById('portfolioBrainstorm')?.click();
      const boardPromptPrepared = document.getElementById('workspaceMessage')?.value.includes('커리어 보드를 함께 정리해줘');
      document.getElementById('workspaceMessage').value = '';
      const beforeAIProposal = document.querySelectorAll('#portfolioCanvas .drawflow-node').length;
      const parsedAIProposal = window.extractPortfolioBoardActions?.(JSON.stringify({ reply: '제안', boardActions: [{ kind: '아이디어', title: 'Smoke AI 카드', text: '사용자가 검토할 초안', sourceTitle: '존재하지 않는 경로', assetTitle: '' }, { kind: '아이디어', title: '경로 카드', text: 'C:\\Users\\private\\resume.pdf', sourceTitle: '', assetTitle: '' }] })) || [];
      const aiProposalSanitized = parsedAIProposal.length === 2 && parsedAIProposal[0].sourceTitle === '' && !parsedAIProposal[1].text.includes('\\\\');
      window.dispatchEvent(new CustomEvent('secom-ai-complete', { detail: { boardActions: parsedAIProposal } }));
      const proposalShown = document.getElementById('portfolioBoardProposal')?.innerText.includes('AI가 보드 카드 2개를 제안');
      const proposalDidNotMutate = document.querySelectorAll('#portfolioCanvas .drawflow-node').length === beforeAIProposal;
      document.getElementById('applyBoardProposal')?.click();
      await new Promise(resolve => setTimeout(resolve, 260));
      const proposalAppliedAfterApproval = document.querySelectorAll('#portfolioCanvas .drawflow-node').length === beforeAIProposal + 2 && JSON.stringify(JSON.parse(localStorage.getItem('secom-portfolio-boards-v1') || '{}')).includes('Smoke AI 카드');
      document.querySelector('[data-view="career"]')?.click();
      const careerViewPreserved = document.querySelector('.careerLibrary') && !document.querySelector('.careerLibrary').hidden;
      const localImportControls = Boolean(document.getElementById('careerImportLocal') && document.getElementById('careerOpenLocal') && document.getElementById('localCareerGroups'));
      document.getElementById('careerImportLocal')?.click();
      for (let i = 0; i < 50 && !document.getElementById('localCareerGroups')?.innerText.includes('GDD 게임 기획 smoke.md'); i++) await new Promise(resolve => setTimeout(resolve, 100));
      const localLibraryImported = document.getElementById('localCareerGroups')?.innerText.includes('GDD 게임 기획 smoke.md') || false;
      await new Promise(resolve => setTimeout(resolve, 240));
      const localBoardLinked = JSON.stringify(JSON.parse(localStorage.getItem('secom-portfolio-boards-v1') || '{}')).includes('GDD 게임 기획 smoke.md');
      const basicProfileBoard = JSON.parse(localStorage.getItem('secom-portfolio-boards-v1') || '{}').boards?.find(board => board.id === 'basic-profile');
      const basicProfileNodes = basicProfileBoard?.flow?.drawflow?.Home?.data || {};
      const resumeNode = Object.values(basicProfileNodes).find(node => node.data?.title === 'Resume synthetic resume.md');
      const profileNode = Object.values(basicProfileNodes).find(node => node.data?.kind === 'profile');
      const resumeCardAttachedToProfile = Boolean(resumeNode && profileNode && profileNode.outputs?.output_1?.connections?.some(link => String(link.node) === String(resumeNode.id)));
      const sessionButton = document.getElementById('newChat');
      let chatHistoryCheck = false;
      let chatHistoryDebug = {};
      if (sessionButton) {
        sessionButton.click();
        const firstChatId = activeChatIds[chatScope()];
        chatTurns.push({ role: 'user', text: 'isolated chat history smoke' }); renderWorkspaceChat();
        sessionButton.click();
        const secondChatId = activeChatIds[chatScope()];
        document.querySelector('[data-chat-id="'+CSS.escape(firstChatId)+'"]')?.click();
        const restored = chatTurns.some(turn => turn.text === 'isolated chat history smoke');
        const sessions = chatSessions[chatScope()] || [];
        sessions.push({ id: 'expired-smoke-chat', title: 'expired smoke', createdAt: new Date(Date.now()-31*86400000).toISOString(), updatedAt: new Date(Date.now()-31*86400000).toISOString(), turns: [] });
        normalizeChatSessions();
        const expiredRemoved = !(chatSessions[chatScope()] || []).some(chat => chat.id === 'expired-smoke-chat');
        window.secomAttachSavedChatFile?.({ token: '00000000-0000-4000-8000-000000000000', name: 'missing-smoke.md' });
        const missingButton = document.querySelector('#workspaceChatFeed [data-open-resource][data-resource-name="missing-smoke.md"]');
        const attachmentRendered = Boolean(missingButton && missingButton.textContent.includes('missing-smoke.md'));
        chatHistoryCheck = Boolean(firstChatId && secondChatId && firstChatId !== secondChatId && restored && expiredRemoved && attachmentRendered);
        chatHistoryDebug = { firstChatId, secondChatId, restored, expiredRemoved, attachmentRendered, attachmentText: missingButton?.textContent || '', sessionCount: (chatSessions[chatScope()] || []).length };
      }
      document.querySelector('[data-view="portfolio"]')?.click();
      return { ok: taskQueueHidden && localJobSearch && ossDuplicateDetection && ossDueFollowupDetection && ossDuplicateConfirmation && ossDueFollowupDecorated && ossSmokeDataRemoved && !document.getElementById('driveOAuthSettings') && Boolean(document.getElementById('driveConnect')) && careerDocs.length >= 3 && careerAttached && setupPromptPrepared && careerContext.includes('Brainwire') && profilePrivacyCheck && careerProfileCheck && driveSetupStatusKnown && portfolioBoardReady && boardCardCreated && savedCardRestored && boardCardEditSaved && titleEditorOpened && formattedTitleCard && fullscreenEntered && fullscreenExited && pointerAndRelationChecks && boardPromptPrepared && aiProposalSanitized && proposalShown && proposalDidNotMutate && proposalAppliedAfterApproval && careerViewPreserved && localImportControls && localLibraryImported && localBoardLinked && resumeCardAttachedToProfile && chatHistoryCheck, chatHistoryCheck, chatHistoryDebug, taskQueueHidden, localJobSearch, ossDuplicateDetection, ossDueFollowupDetection, ossDuplicateConfirmation, ossDueFollowupDecorated, ossDueFollowupDebug, ossSmokeDataRemoved, isolatedDataCleared: queue.length === 0, careerDocs: careerDocs.length, careerAttached, setupPromptPrepared, careerContextAvailable: careerContext.includes('Brainwire') && profilePrivacyCheck, careerProfileCheck, careerProfileIncluded, careerProfilePersisted, driveSetupStatusKnown, portfolioBoardReady, portfolioDiagnostics, boardCardCreated, savedCardRestored, boardCardEditSaved, titleEditorOpened, formattedTitleCard, fullscreenEntered, fullscreenExited, backgroundClickClearsSelection, middleButtonPans, plainWheelZooms, wheelZoomDebug, zoomOutRemainsBounded, blankDragPansAtMinZoom, zoomControlWorksAfterPan, selectedCardIsNeutral, crossBoardLinkSaved, relationContextAvailable, relationArrowRendered, arrowRemovedByDrop, boardPromptPrepared, aiProposalSanitized, proposalShown, proposalDidNotMutate, proposalAppliedAfterApproval, careerViewPreserved, localImportControls, localLibraryImported, localBoardLinked, resumeCardAttachedToProfile };
    })()`);
    await windowRef.webContents.executeJavaScript(`document.querySelector('[data-view="chat"]')?.click()`);
    await windowRef.webContents.executeJavaScript(`document.querySelector('[data-view="chat"]')?.click()`);
    await new Promise((resolve) => setTimeout(resolve, 120));
    sendChatGPTConnectProgress('opening-browser');
    await new Promise((resolve) => setTimeout(resolve, 80));
    const chatAiControls = await windowRef.webContents.executeJavaScript(`(()=>{const provider=document.getElementById('agentProvider');const notice=document.getElementById('chatGPTConnectionNotice');return {providerOptions:provider?[...provider.options].map(option=>option.value):[],chatGPTConnectionNotice:Boolean(notice&&!notice.hidden&&/Firefox에서 ChatGPT 로그인/.test(notice.textContent))}})()`);
    await windowRef.webContents.executeJavaScript(`document.querySelector('[data-view="browser"]')?.click()`);
    await new Promise((resolve) => setTimeout(resolve, 80));
    const ui = await windowRef.webContents.executeJavaScript(`(() => {
      const byId = id => document.getElementById(id);
      const colors = getComputedStyle(document.body);
      return {
        title: document.title,
        readyState: document.readyState,
        bodyBackground: colors.backgroundColor,
        themeBackground: getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(),
        textColor: colors.color,
        providerOptions: byId('agentProvider') ? [...byId('agentProvider').options].map(option => option.value) : [],
        asidePanel: Boolean(document.querySelector('.asideSurface')),
        embeddedWebviewCount: document.querySelectorAll('webview').length,
        workspaceChat: Boolean(byId('workspaceMessage') && byId('sendWorkspaceMessage')),
        careerLibrary: Boolean(byId('careerContextEnabled') && byId('careerDriveSetup') && byId('careerAskSetup') && byId('careerImportLocal') && byId('careerOpenLocal') && document.querySelectorAll('[data-career-attach]').length >= 3),
        careerProfile: Boolean(byId('careerProfileText') && byId('careerProfileSave')),
        portfolioBoard: Boolean(byId('portfolioCanvas') && byId('portfolioAddCard') && byId('portfolioImportJobs') && byId('portfolioBrainstorm') && document.querySelectorAll('#portfolioBoardTabs button').length >= 3),
        portfolioBoardVisible: Boolean(document.querySelector('.portfolioBoard') && !document.querySelector('.portfolioBoard').hidden && document.querySelectorAll('#portfolioCanvas .drawflow-node').length >= 1),
        applicationPrepAction: Boolean(document.querySelector('[data-prepare]')),
        jobSearch: Boolean(byId('search') && byId('filter') && byId('genreFilter')),
        embeddedBrowser: Boolean(byId('browserMode') && byId('browserBack') && byId('browserForward') && byId('browserReload') && byId('jobBrowser')),
        cancelSignIn: Boolean(byId('cancelAI') && window.secomDesktop.cancelSignIn),
        chatGPTConnectionNotice: Boolean(byId('chatGPTConnectionNotice') && !byId('chatGPTConnectionNotice').hidden && /Firefox에서 ChatGPT 로그인/.test(byId('chatGPTConnectionNotice').textContent)),
        googleDriveControls: Boolean(byId('openDrive') && byId('driveConnect') && byId('driveSearchButton') && byId('driveSaveDocument')),
        gmailMonitorControls: Boolean(byId('gmailConnect') && byId('gmailToggle') && byId('gmailCheckNow') && byId('gmailInterval')),
        googleSharedAccountFlow: Boolean(window.secomDesktop.connectGoogleAccount && window.secomDesktop.disconnectGoogleAccount && !byId('driveOAuthSettings') && !byId('driveClientId') && /같은 Google 계정/.test(document.querySelector('.gmailWatchHead')?.textContent || '') && /같은 계정/.test(document.querySelector('.driveImportNote')?.textContent || '')),
        taskQueue: Boolean(byId('queuedTaskTitle') && byId('addQueuedTask') && byId('taskQueueList')),
        quickAiRequest: Boolean(byId('aiPrompt') && byId('askAI')),
        featureModules: [...document.scripts].map((script) => script.src).filter((src) => src.includes('/renderer/')).map((src) => src.split('/').pop()),
        drivePanelCount: document.querySelectorAll('.drivePanel').length,
        queuePanelCount: document.querySelectorAll('.taskQueue').length,
        contrastAudit: (() => {
          const parse = (value) => {
            const match = value.match(/rgba?\(([^)]+)\)/i);
            if (!match) return null;
            const parts = match[1].split(/[\s,/]+/).filter(Boolean).map(Number);
            return parts.length >= 3 ? [parts[0], parts[1], parts[2], Number.isFinite(parts[3]) ? parts[3] : 1] : null;
          };
          const blend = (front, back, alpha = front[3]) => front.slice(0, 3).map((channel, i) => channel * alpha + back[i] * (1 - alpha));
          const luminance = (rgb) => rgb.map((channel) => { const v = channel / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }).reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
          const contrast = (a, b) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
          const findings = [];
          const chainFor = (element) => { const chain = []; for (let node = element; node && node.nodeType === 1; node = node.parentElement) chain.unshift(node); return chain; };
          const visible = (element) => { const rect = element.getBoundingClientRect(); return rect.width > 0 && rect.height > 0 && getComputedStyle(element).visibility !== 'hidden' && getComputedStyle(element).display !== 'none'; };
          const inspect = (element, text, colorValue, pseudo = '') => {
            if (!text.trim() || !visible(element)) return;
            const chain = chainFor(element);
            let bg = [255, 255, 255], opacity = 1;
            for (const node of chain) {
              const style = getComputedStyle(node), alpha = parse(style.backgroundColor);
              opacity *= Number(style.opacity || 1);
              if (alpha && alpha[3] > 0) bg = blend(alpha, bg, alpha[3] * Number(style.opacity || 1));
            }
            const color = parse(colorValue);
            if (!color) return;
            const fg = blend(color, bg, color[3] * opacity);
            const style = getComputedStyle(element, pseudo || null), size = parseFloat(style.fontSize) || 14;
            const large = size >= 24 || (size >= 18.66 && (parseInt(style.fontWeight, 10) || 400) >= 700);
            const ratio = contrast(fg, bg), minimum = large ? 3 : 4.5;
            if (ratio + .02 < minimum) findings.push({ text: text.trim().replace(/\s+/g, ' ').slice(0, 64), selector: element.tagName.toLowerCase() + (element.id ? '#' + element.id : '') + pseudo, color: colorValue, background: 'rgb(' + bg.map(Math.round).join(', ') + ')', ratio: Number(ratio.toFixed(2)), minimum, disabled: Boolean(element.disabled) });
          };
          const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          while (walker.nextNode()) {
            const node = walker.currentNode, text = node.nodeValue || '', element = node.parentElement;
            if (!element || !text.trim()) continue;
            inspect(element, text, getComputedStyle(element).color);
          }
          for (const element of document.querySelectorAll('input[placeholder],textarea[placeholder]')) {
            const placeholder = getComputedStyle(element, '::placeholder').color;
            inspect(element, element.getAttribute('placeholder') || '', placeholder, '::placeholder');
          }
          for (const element of document.querySelectorAll('button,a,[role="button"],label,select')) {
            inspect(element, element.innerText || element.getAttribute('aria-label') || '', getComputedStyle(element).color);
          }
          const disabledControls = [...document.querySelectorAll('button:disabled,input:disabled,select:disabled,textarea:disabled')].map((element) => {
            const style = getComputedStyle(element);
            return { selector: element.tagName.toLowerCase() + (element.id ? '#' + element.id : ''), text: (element.innerText || element.getAttribute('placeholder') || '').trim().slice(0, 48), color: style.color, textFill: style.webkitTextFillColor, background: style.backgroundColor, opacity: style.opacity, appearance: style.appearance };
          });
          const buttonStyles = [...document.querySelectorAll('button')].filter(visible).map((element) => {
            const style = getComputedStyle(element);
            return { selector: element.id ? '#' + element.id : 'button', text: (element.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 40), color: style.color, background: style.backgroundColor, opacity: style.opacity, disabled: element.disabled };
          });
          return { count: findings.length, findings: findings.slice(0, 60), disabledControls, buttonStyles };
        })(),
        visibleBodyText: document.body.innerText.slice(0, 1200)
      };
    })()`);
    ui.providerOptions = chatAiControls.providerOptions;
    ui.chatGPTConnectionNotice = chatAiControls.chatGPTConnectionNotice;
    ui.isolatedUserData = path.resolve(app.getPath('userData')) === path.resolve(smokeProfile) && path.resolve(app.commandLine.getSwitchValue('user-data-dir')) === path.resolve(smokeProfile);
    const backgroundRgb = ui.themeBackground.match(/^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i)?.slice(1).map((hex) => parseInt(hex, 16));
    const isLightTheme = Boolean(backgroundRgb && Math.min(...backgroundRgb) > 220 && ui.textColor !== 'rgba(0, 0, 0, 0)');
    const disabledControlsReadable = ui.contrastAudit.disabledControls.every((control) => control.opacity === '1' && control.color === 'rgb(51, 65, 85)' && control.textFill === 'rgb(51, 65, 85)');
    const expectedModules = ['tracker-ui.js', 'ai-ui.js', 'browser-agent-ui.js', 'drive-ui.js', 'gmail-monitor-ui.js', 'task-queue-ui.js', 'career-library-ui.js', 'portfolio-board-ui.js', 'creator-coach-ui.js', 'workbench-ui.js'];
    const modulesLoaded = expectedModules.every((module) => ui.featureModules.includes(module));
    ui.workbenchLayout = await windowRef.webContents.executeJavaScript(`(()=>{const box=id=>document.getElementById(id)?.getBoundingClientRect();const left=document.getElementById('workspaceHome')?.parentElement?.getBoundingClientRect();const center=box('workbenchCenter'),browser=box('jobBrowser'),chat=box('workbenchChat');return {shell:Boolean(document.getElementById('secomWorkbench')),twoColumns:Boolean(left&&center&&left.right<=center.left+1),geometry:{left:left&&{left:left.left,right:left.right,width:left.width},center:center&&{left:center.left,right:center.right,width:center.width},chat:chat&&{left:chat.left,right:chat.right,width:chat.width}},browserInCenter:Boolean(center&&browser&&browser.left>=center.left&&browser.right<=center.right+1),chatHiddenByDefault:chat?.width===0,windowList:Boolean(document.getElementById('openAgentWindows')),activityLog:Boolean(document.getElementById('agentActivityLog')),settingsButton:Boolean(document.getElementById('openSecomSettings')),settingsDialog:Boolean(document.getElementById('secomSettingsDialog')),viewButtons:[...document.querySelectorAll('[data-view]')].map(x=>x.dataset.view)}})()`);
    const originalBounds = windowRef.getBounds();
    try {
      windowRef.setSize(950, 800);
      await new Promise(resolve => setTimeout(resolve, 120));
      ui.supportNarrowLayout = await windowRef.webContents.executeJavaScript(`(()=>{document.querySelector('[data-view="applications"]')?.click();const layout=document.querySelector('.workbenchCenter>.layout'),main=layout?.querySelector(':scope>main'),aside=layout?.querySelector(':scope>aside');const a=main?.getBoundingClientRect(),b=aside?.getBoundingClientRect();return {view:document.getElementById('secomWorkbench')?.dataset.view,width:innerWidth,asideVisible:Boolean(aside&&getComputedStyle(aside).display!=='none'&&b?.width>=150),asideBesideMain:Boolean(a&&b&&b.left>=a.right-1),mainWidth:a?.width||0,asideWidth:b?.width||0,columns:getComputedStyle(layout).gridTemplateColumns}})()`);
      await windowRef.webContents.executeJavaScript(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
      const screenshotArg = process.argv.find(arg => arg.startsWith('--smoke-output='));
      if (screenshotArg) {
        const screenshotRoot = path.resolve(screenshotArg.slice('--smoke-output='.length));
        fs.mkdirSync(screenshotRoot, { recursive: true });
        fs.writeFileSync(path.join(screenshotRoot, 'secom-support-narrow-smoke.png'), (await windowRef.webContents.capturePage()).toPNG());
      }
    } finally {
      windowRef.setBounds(originalBounds);
      await new Promise(resolve => setTimeout(resolve, 100));
      await windowRef.webContents.executeJavaScript(`document.querySelector('[data-view="browser"]')?.click()`);
    }
    ui.workbenchViews = await windowRef.webContents.executeJavaScript(`(()=>{const click=name=>document.querySelector('[data-view="'+name+'"]')?.click();click('applications');const supportStatusLanding=Boolean(document.querySelector('.layout')&&!document.querySelector('.layout').hidden&&document.querySelector('.taskQueue')===null&&document.querySelector('.aiDesk')===null);click('chat');const chatDedicatedView=document.querySelector('#workbenchChat')?.getBoundingClientRect().width>0&&getComputedStyle(document.getElementById('workbenchCenter')).display==='none';const connectionsDedicatedView=Boolean(!document.querySelector('[data-view="connections"]')&&document.getElementById('connectionsView')?.hidden&&getComputedStyle(document.querySelector('.gmailWatch')).display==='none');click('browser');document.dispatchEvent(new KeyboardEvent('keydown',{key:',',code:'Comma',ctrlKey:true,bubbles:true,cancelable:true}));const settingsShortcutOpens=Boolean(document.getElementById('secomSettingsDialog')?.open&&document.querySelector('#settingsMain h2')?.textContent==='일반');document.querySelector('[data-settings-page="notifications"]')?.click();window.dispatchEvent(new CustomEvent('secom-gmail-monitor-status',{detail:{connected:true,configured:true,enabled:false,intervalMinutes:30,email:'connected@example.test'}}));const gmailAccountSync=Boolean(document.querySelector('#settingsGmailStatus')?.textContent.includes('connected@example.test'));document.querySelector('[data-settings-page="google"]')?.click();window.dispatchEvent(new CustomEvent('secom-google-account-status',{detail:{connected:true,configured:true,email:'connected@example.test',gmailAuthorized:true}}));const googleAccountSync=Boolean(document.querySelector('#settingsGoogleStatus')?.textContent.includes('connected@example.test')&&document.querySelector('#settingsGoogleConnect')?.textContent==='계정 변경');document.getElementById('secomSettingsDialog')?.close();const settingsPages=['general','notifications','data','appearance','ai','google','browser'];const settingsCategoriesPresent=settingsPages.every(name=>document.querySelector('[data-settings-page="'+name+'"]'));return {supportStatusLanding,chatDedicatedView,connectionsDedicatedView,settingsShortcutOpens,settingsCategoriesPresent,googleAccountSync,gmailAccountSync}})()`);
    ui.settingsConsolidation = await windowRef.webContents.executeJavaScript(`(async()=>{
      const interval=await window.secomHandleAutomationChat('Google 요청 메일을 7분마다 확인해줘');
      const unsupported=await window.secomHandleAutomationChat('취업 메일을 30분마다 확인해줘');
      const before=await window.secomDesktop.getGmailMonitorStatus();
      window.dispatchEvent(new CustomEvent('secom-gmail-monitor-status',{detail:{enabled:true,intervalMinutes:30}}));
      const activeHeader=!document.getElementById('secomAutomationStrip').hidden&&document.getElementById('secomAutomationSummary').textContent.includes('30분');
      document.getElementById('secomStopAutomation').click();
      await new Promise(r=>setTimeout(r,100));
      const stopped=(await window.secomDesktop.getGmailMonitorStatus()).enabled===false&&document.getElementById('secomAutomationStrip').hidden;
      document.querySelector('[data-view="chat"]')?.click();await new Promise(r=>setTimeout(r,60));
      window.secomOpenSettings('ai');await window.secomRefreshAiSettings();
      const aiStatus=document.getElementById('settingsAiStatus').textContent;
      const defaultProvider=document.getElementById('settingsDefaultProvider');defaultProvider.value='chatgpt';defaultProvider.dispatchEvent(new Event('change',{bubbles:true}));
      const defaultsPersist=localStorage.getItem('secom-default-provider-v1')==='chatgpt'&&document.getElementById('agentProvider').value==='chatgpt';
      const usageHonest=document.getElementById('settingsAiUsage').textContent.includes('제공하지 않습니다');
      const noMonitorControls=!document.getElementById('settingsGmailInterval')&&!document.querySelector('[data-settings-action="gmail-toggle"]');
      document.getElementById('secomSettingsDialog').close();
      return {activeHeader,stopped,defaultsPersist,usageHonest,noMonitorControls,intervalValidation:interval.text.includes('15분'),unsupportedNotStarted:unsupported.text.includes('아직 지원하지 않습니다')&&!before.enabled,actualAiStatus:aiStatus.includes('연결 안 됨')};
    })()`);
    await windowRef.webContents.executeJavaScript(`document.querySelector('[data-view="portfolio"]')?.click()`);
    await new Promise((resolve) => setTimeout(resolve, 80));
    ui.portfolioBoardVisible = await windowRef.webContents.executeJavaScript(`Boolean(document.querySelector('.portfolioBoard') && !document.querySelector('.portfolioBoard').hidden && document.querySelectorAll('#portfolioCanvas .drawflow-node').length >= 1)`);
    const correctWorkbenchLayout = ui.workbenchLayout.shell && ui.workbenchLayout.twoColumns && ui.workbenchLayout.browserInCenter && ui.workbenchLayout.chatHiddenByDefault && ui.workbenchLayout.windowList && ui.workbenchLayout.activityLog && ui.workbenchLayout.settingsButton && ui.workbenchLayout.settingsDialog && ['browser','applications','chat','career','portfolio'].every(view => ui.workbenchLayout.viewButtons.includes(view)) && ui.workbenchViews.supportStatusLanding && ui.workbenchViews.chatDedicatedView && ui.workbenchViews.connectionsDedicatedView && ui.workbenchViews.settingsShortcutOpens && ui.workbenchViews.settingsCategoriesPresent && ui.workbenchViews.googleAccountSync && ui.workbenchViews.gmailAccountSync && ui.supportNarrowLayout.view === 'applications' && ui.supportNarrowLayout.asideVisible && ui.supportNarrowLayout.asideBesideMain;
    const passed = ui.readyState === 'complete' && ui.isolatedUserData && interactionCheck.ok && isLightTheme && ui.providerOptions.includes('aside') && ui.providerOptions.includes('chatgpt') && ui.embeddedBrowser && ui.cancelSignIn && ui.chatGPTConnectionNotice && ui.googleDriveControls && ui.gmailMonitorControls && !ui.taskQueue && !ui.quickAiRequest && ui.careerLibrary && ui.careerProfile && ui.portfolioBoard && ui.portfolioBoardVisible && ui.applicationPrepAction && modulesLoaded && correctWorkbenchLayout && Object.values(ui.settingsConsolidation).every(Boolean) && ui.embeddedWebviewCount === 0 && ui.workspaceChat && ui.jobSearch && ui.contrastAudit.count === 0 && disabledControlsReadable && rendererErrors.length === 0;
    const outputArg = process.argv.find((arg) => arg.startsWith('--smoke-output='));
    const outputDir = outputArg ? path.resolve(outputArg.slice('--smoke-output='.length)) : app.getPath('userData');
    fs.mkdirSync(outputDir, { recursive: true });
    const screenshotPath = path.join(outputDir, 'secom-ui-smoke.png');
    await windowRef.webContents.executeJavaScript(`document.querySelector('[data-view="portfolio"]')?.click()`);
    await new Promise((resolve) => setTimeout(resolve, 180));
    const boardScreenshot = await windowRef.webContents.capturePage();
    fs.writeFileSync(path.join(outputDir, 'secom-portfolio-board-smoke.png'), boardScreenshot.toPNG());
    const screenshot = await windowRef.webContents.capturePage();
    fs.writeFileSync(screenshotPath, screenshot.toPNG());
    await windowRef.webContents.executeJavaScript(`window.secomOpenSettings('ai');window.secomRefreshAiSettings()`);
    fs.writeFileSync(path.join(outputDir, 'secom-ai-settings-smoke.png'), (await windowRef.webContents.capturePage()).toPNG());
    const report = { passed, liveUpdateSmoke, hiddenWindow: windowRef.isVisible() === false || windowRef.isMinimized(), backgroundMinimized: windowRef.isMinimized(), notFocused: !windowRef.isFocused(), isolatedUserData: ui.isolatedUserData, screenshotPath, isLightTheme, interactionCheck, ui, runtimeAppPath: app.getAppPath(), rendererErrors, electronVersion: process.versions.electron, checkedAt: new Date().toISOString() };
    const reportPath = path.join(outputDir, 'secom-ui-smoke.json');
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), 'utf8');
    app.exit(passed ? 0 : 1);
    return;
  }
  if (!smokeUi && !smokeAsideChat && !smokeUserFlow && !smokeBrowser && !smokeChatGPTRecovery) {
    try { await startAgentBridge(); }
    catch (error) { console.error('Secom background chat bridge unavailable:', error.message || error); }
  }
  if (!smokeUi && !smokeAsideChat && !smokeUserFlow && !smokeBrowser && !smokeChatGPTRecovery && !smokeAgentBridge && !smokeCareerLibraryContext) {
    try { await startSecomMcp(); }
    catch (error) { console.error('Secom MCP unavailable:', error.message || error); }
  }
  sendState();
});

ipcMain.on('agent:chat-result', (event, result = {}) => {
  if (!windowRef || event.sender.id !== windowRef.webContents.id) return;
  const id = String(result.id || '');
  const pending = pendingAgentChats.get(id);
  if (!pending || pending.kind !== 'chat' || pending.settled) return;
  settleAgentChat(id, { text: String(result.text || ''), ...(result.error ? { error: String(result.error).slice(0, 1000) } : {}), ...(smokeAgentBridge && pending.prompt === 'BACKGROUND_CHAT_SMOKE' && result.smokeState ? { smokeState: result.smokeState } : {}) });
});
ipcMain.on('agent:chat-accepted', (event, idValue) => {
  if (!windowRef || event.sender.id !== windowRef.webContents.id || event.senderFrame !== event.sender.mainFrame) return;
  const pending = pendingAgentChats.get(String(idValue || ''));
  if (!pending || pending.kind !== 'chat' || pending.settled || pending.accepted) return;
  pending.accepted = true;
  clearTimeout(pending.acceptTimer);
});
ipcMain.on('agent:renderer-ready', (event) => {
  if (!windowRef || event.sender.id !== windowRef.webContents.id || event.senderFrame !== event.sender.mainFrame) return;
  rendererChatReady = true;
});
ipcMain.handle('agent:chat-cancel', (event, id) => {
  if (!windowRef || event.sender.id !== windowRef.webContents.id) return false;
  return cancelAgentChat(String(id || ''), 'cancelled');
});
ipcMain.handle('notification:show', (event, payload = {}) => {
  if (!windowRef || event.sender.id !== windowRef.webContents.id || event.senderFrame !== event.sender.mainFrame) return { supported: false, shown: false, reason: 'untrusted-sender' };
  if (!Notification.isSupported()) return { supported: false, shown: false, reason: 'unsupported' };
  const title = notificationText(payload.title, 80);
  const body = notificationText(payload.body, 240);
  if (!title || !body) return { supported: true, shown: false, reason: 'empty' };
  try {
    new Notification({ title, body, silent: false }).show();
    return { supported: true, shown: true };
  } catch { return { supported: true, shown: false, reason: 'show-failed' }; }
});

ipcMain.handle('browser:set-bounds', (_event, bounds = {}) => {
  if (!browserView || !windowRef || windowRef.isDestroyed()) return false;
  const x = Number(bounds.x), y = Number(bounds.y), width = Number(bounds.width), height = Number(bounds.height);
  if (![x, y, width, height].every(Number.isFinite)) throw new Error('브라우저 위치 정보가 올바르지 않습니다.');
  const [windowWidth, windowHeight] = windowRef.getContentSize();
  const left = Math.max(0, x), top = Math.max(0, y);
  const right = Math.min(windowWidth, x + Math.max(0, width)), bottom = Math.min(windowHeight, y + Math.max(0, height));
  browserView.setBounds({ x: left, y: top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) });
  return true;
});
async function dockSecomAnd3FBrowser(targetUrl = '') {
  const { screen } = require('electron');
  const net = require('node:net');
  const { execFile } = require('node:child_process');
  const wa = screen.getPrimaryDisplay().workArea;
  const half = Math.floor(wa.width / 2);
  if (windowRef && !windowRef.isDestroyed()) {
    if (windowRef.isMinimized()) windowRef.restore();
    windowRef.setBounds({ x: wa.x, y: wa.y, width: half, height: wa.height });
  }
  const safeUrl = safeTarget(targetUrl);
  const localAppData = process.env.LOCALAPPDATA || '';
  const exePath = path.join(localAppData, 'Programs', '3F Browser', '3F.Browser.exe');
  const tokenPath = path.join(localAppData, '3F', 'Integrations', 'OnlyChat.token');
  const pipePath = '\\\\.\\pipe\\3F.Browser.OnlyChat.v1';

  const sendPipeNavigate = (url) => new Promise((resolve) => {
    let token = '';
    try { token = fs.readFileSync(tokenPath, 'utf8').trim(); } catch {}
    if (!token) return resolve(false);
    const sock = net.createConnection(pipePath);
    const t = setTimeout(() => { sock.destroy(); resolve(false); }, 3500);
    sock.once('connect', () => {
      sock.write(`${JSON.stringify({ version: 1, token, operation: url ? 'navigate' : 'status', ...(url ? { url } : {}) })}\n`);
    });
    sock.on('data', () => { clearTimeout(t); sock.end(); resolve(true); });
    sock.once('error', () => { clearTimeout(t); resolve(false); });
  });

  const piped = await sendPipeNavigate(safeUrl || '');
  if (!piped && fs.existsSync(exePath)) {
    try {
      const { spawn } = require('node:child_process');
      spawn(exePath, safeUrl ? [safeUrl] : [], { detached: true, stdio: 'ignore' }).unref();
    } catch {}
  }

  const rx = wa.x + half;
  const rw = wa.width - half;
  const psScript = `Add-Type -TypeDefinition 'using System;using System.Text;using System.Runtime.InteropServices;public class W3F{public delegate bool E(IntPtr h,IntPtr l);[DllImport("user32.dll")]public static extern bool EnumWindows(E f,IntPtr l);[DllImport("user32.dll")]public static extern bool IsWindowVisible(IntPtr h);[DllImport("user32.dll",CharSet=CharSet.Unicode)]public static extern int GetWindowText(IntPtr h,StringBuilder s,int c);[DllImport("user32.dll")]public static extern bool ShowWindow(IntPtr h,int n);[DllImport("user32.dll")]public static extern bool SetWindowPos(IntPtr h,IntPtr a,int x,int y,int w,int ht,uint u);}'; $found=[IntPtr]::Zero; [W3F]::EnumWindows({param($h,$l) if(![W3F]::IsWindowVisible($h)){return $true}; $sb=New-Object System.Text.StringBuilder 256; [W3F]::GetWindowText($h,$sb,256)|Out-Null; if($sb.ToString() -like '*3F Browser*'){$script:found=$h; return $false}; return $true},[IntPtr]::Zero)|Out-Null; if($found -ne [IntPtr]::Zero){[W3F]::ShowWindow($found,9)|Out-Null; [W3F]::SetWindowPos($found,[IntPtr]::Zero,${rx},${wa.y},${rw},${wa.height},0x0040)|Out-Null}`;
  execFile('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', psScript], { windowsHide: true }, () => {});
  return { ok: true, docked: true, url: safeUrl || '' };
}

async function readUrlVia3FBrowser(targetUrl) {
  const safeUrl = safeTarget(targetUrl);
  if (!safeUrl || !/^https:\/\//i.test(safeUrl)) return { ok: false, error: 'HTTPS 주소만 3F 브라우저로 읽을 수 있습니다.' };
  const localAppData = process.env.LOCALAPPDATA || '';
  const tokenPath = path.join(localAppData, '3F', 'Integrations', 'OnlyChat.token');
  const pipePath = '\\\\.\\pipe\\3F.Browser.OnlyChat.v1';
  let token = '';
  try { token = fs.readFileSync(tokenPath, 'utf8').trim(); } catch {}
  if (!token) return { ok: false, error: '3F Browser 연동 토큰이 없습니다.' };

  const pipeCall = (payload, timeoutMs = 8000) => new Promise((resolve, reject) => {
    const sock = net.createConnection(pipePath);
    let buf = '';
    const t = setTimeout(() => { sock.destroy(); reject(new Error('3F Browser 응답 시간 초과')); }, timeoutMs);
    sock.once('connect', () => { sock.write(`${JSON.stringify({ version: 1, token, ...payload })}\n`); });
    sock.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      const nl = buf.indexOf('\n');
      if (nl >= 0) {
        clearTimeout(t);
        sock.end();
        try { resolve(JSON.parse(buf.slice(0, nl))); } catch (e) { reject(e); }
      }
    });
    sock.once('error', (err) => { clearTimeout(t); reject(err); });
  });

  let tabId = '';
  try {
    const opened = await pipeCall({ operation: 'new_tab', url: safeUrl, activate: false, agentOwned: true });
    if (!opened?.ok || !opened?.data?.tabId) throw new Error(opened?.error || '3F 새 탭 열기 실패');
    tabId = opened.data.tabId;
    await new Promise((r) => setTimeout(r, 1500));
    const readRes = await pipeCall({ operation: 'read', tabId });
    if (!readRes?.ok) throw new Error(readRes?.error || '3F 페이지 읽기 실패');
    const text = typeof readRes.data === 'string' ? readRes.data : (readRes.data?.text || '');
    return { ok: true, via: '3f-browser', url: opened.data.url || safeUrl, title: opened.data.title || '', text: String(text).slice(0, 12000) };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  } finally {
    if (tabId) { try { await pipeCall({ operation: 'close', tabId }, 3000); } catch {} }
  }
}

ipcMain.handle('browser:open-side-3f', async (_event, url) => dockSecomAnd3FBrowser(url || ''));
ipcMain.handle('browser:read-3f-url', async (_event, url) => readUrlVia3FBrowser(url));
ipcMain.handle('browser:navigate', async (_event, value) => navigateEmbeddedBrowser(value));
ipcMain.handle('browser:command', (_event, command) => {
  const history = browserView.webContents.navigationHistory;
  if (command === 'back' && history.canGoBack()) history.goBack();
  else if (command === 'forward' && history.canGoForward()) history.goForward();
  else if (command === 'reload') browserView.webContents.reload();
  else throw new Error('이 브라우저 작업은 현재 실행할 수 없습니다.');
  return embeddedBrowserState();
});
ipcMain.handle('browser:state', () => embeddedBrowserState());
ipcMain.handle('browser:read-page', async () => {
  const contents = browserView?.webContents;
  if (!contents || !/^https:\/\//i.test(contents.getURL())) throw new Error('세콤 브라우저에서 HTTPS 페이지를 먼저 여세요.');
  return contents.executeJavaScript(`({url:location.href,title:document.title,text:(document.body?.innerText||'').slice(0,12000)})`);
});

ipcMain.handle('app-catalog:get', () => readAppCatalog());
ipcMain.handle('app-catalog:drafts', () => readPromoDrafts());
// Promo queue. Secom opens the site with the approved text copied; the person presses 등록.
const promoQueueFile = () => path.join(app.getPath('userData'), 'secom-promo-queue.json');
const promoQueue = () => promoQueueCore.sync(promoQueueCore.load(promoQueueFile()), [...readPromoDrafts(), ...readWorkInbox(), ...globalCore.drafts()]);
const promoCatalog = () => readAppCatalog().apps;
const savePromoQueue = (items) => promoQueueCore.annotate(promoQueueCore.save(promoQueueFile(), items), promoCatalog());
ipcMain.handle('promo-queue:get', () => savePromoQueue(promoQueue()));
ipcMain.handle('promo-queue:approve', (_event, ids, startAt) => savePromoQueue(promoQueueCore.approve(promoQueue(), Array.isArray(ids) ? ids : [], startAt, undefined, promoCatalog())));
ipcMain.handle('promo-queue:confirm', (_event, id) => savePromoQueue(promoQueueCore.confirm(promoQueue(), String(id))));
ipcMain.handle('promo-queue:report', (_event, id, result) => savePromoQueue(promoQueueCore.report(promoQueue(), String(id), result || {})));
// Outreach. Secom only opens the phone or message app; the person presses call or send.
const salesFile = () => path.join(app.getPath('userData'), 'secom-sales.json');
const salesChange = (change) => salesCore.view(salesCore.save(salesFile(), change(salesCore.load(salesFile()))));
const globalFile = () => path.join(app.getPath('userData'), 'secom-global.json');
const globalChange = (change) => globalCore.view(globalCore.save(globalFile(), change(globalCore.load(globalFile()))));
ipcMain.handle('global:get', () => globalCore.view(globalCore.load(globalFile())));
ipcMain.handle('global:record', (_event, row) => globalChange((state) => globalCore.record(state, row || {})));
ipcMain.handle('global:contact', (_event, contact) => globalChange((state) => globalCore.addContact(state, contact || {})));
ipcMain.handle('global:unsubscribe', (_event, email) => globalChange((state) => globalCore.unsubscribe(state, String(email))));
// PC agents read feedback from this file; no AI call and no token.
const writeFeedbackInbox = (state) => {
  try {
    globalCore.save(path.join(path.dirname(require('./app-catalog-core.cjs').catalogPath()), 'feedback_inbox.json'), { items: state.feedback });
  } catch (error) {
    console.error('feedback inbox', error.message);
  }
};
ipcMain.handle('global:outreach', (_event, address, input) => globalCore.outreachText(globalCore.load(globalFile()), String(address), input || {}));
ipcMain.handle('global:feedback', (_event, input) => globalChange((state) => {
  const next = globalCore.addFeedback(state, input || {});
  writeFeedbackInbox(next);
  return next;
}));
let lastDigestDay = '';
const showDailyDigest = () => {
  const now = new Date();
  if (now.getHours() !== 18 || lastDigestDay === now.toDateString() || !Notification.isSupported()) return;
  lastDigestDay = now.toDateString();
  try { new Notification(globalCore.digest(globalCore.load(globalFile()))).show(); } catch (error) { console.error('digest', error.message); }
};
app.whenReady().then(() => {
  if (!hiddenSmokeRequested) setInterval(showDailyDigest, 10 * 60 * 1000).unref();
});
const collectGlobalDownloads = async () => {
  try {
    const fetchJson = async (url) => (await fetch(url, { headers: { 'User-Agent': 'secom-career-desk' }, signal: AbortSignal.timeout(20000) })).json();
    const { downloads } = await globalCore.collectDownloads(globalCore.load(globalFile()), fetchJson);
    // Re-read so entries typed while the requests ran are kept.
    globalCore.save(globalFile(), { ...globalCore.load(globalFile()), downloads });
    const issues = (await globalCore.collectIssues(globalCore.load(globalFile()), fetchJson)).feedback;
    const latest = globalCore.load(globalFile());
    const known = new Set(latest.feedback.map((f) => `${f.app}|${f.text}`));
    const merged = { ...latest, feedback: [...latest.feedback, ...issues.filter((f) => !known.has(`${f.app}|${f.text}`))].slice(-1000) };
    globalCore.save(globalFile(), merged);
    writeFeedbackInbox(merged);
  } catch (error) {
    console.error('global downloads', error.message);
  }
};
app.whenReady().then(() => {
  if (hiddenSmokeRequested) return;
  setTimeout(collectGlobalDownloads, 2 * 60 * 1000).unref();
  setInterval(collectGlobalDownloads, 6 * 60 * 60 * 1000).unref();
});
ipcMain.handle('sales:get', () => salesCore.view(salesCore.load(salesFile())));
ipcMain.handle('sales:sender', (_event, sender) => salesChange((state) => salesCore.setSender(state, sender || {})));
ipcMain.handle('sales:add', (_event, lead) => salesChange((state) => salesCore.addLead(state, lead || {})));
ipcMain.handle('sales:mark', (_event, id, change) => salesChange((state) => salesCore.mark(state, String(id), change || {})));
ipcMain.handle('sales:contact', async (_event, id, way) => {
  const result = salesCore.contact(salesCore.load(salesFile()), String(id), String(way));
  clipboard.writeText(result.text);
  await shell.openExternal(result.url);
  return salesCore.view(salesCore.save(salesFile(), result.state));
});
ipcMain.handle('local-answer:get', (_event, request) => localAnswer(String(request || '').slice(0, 200), { catalog: readAppCatalog(), queue: promoQueue(), inquiries: readInquiries() }));
const openDuePromo = () => {
  try {
    const { items, due } = promoQueueCore.takeDue(promoQueue(), Date.now(), promoCatalog());
    if (!due) return;
    promoQueueCore.save(promoQueueFile(), items);
    clipboard.writeText(due.text);
    dockSecomAnd3FBrowser(due.url).catch(() => {});
    if (Notification.isSupported()) new Notification({ title: `할 차례: ${due.app} (${due.kind === 'post' ? due.channel : due.kind})`, body: '문안을 복사해 뒀어요. 확인하고 직접 보낸 뒤 결과를 적어 주세요.' }).show();
  } catch (error) {
    console.error('promo queue', error.message);
  }
};
app.whenReady().then(() => {
  if (!hiddenSmokeRequested) setInterval(openDuePromo, 60 * 1000).unref();
});
// Repeat the oldest blocker while Secom is running: first after 1 minute, then every 4 hours.
const remindBlockedWork = () => {
  const reminder = blockerReminder(readAppCatalog(), new Date().getHours());
  if (reminder && Notification.isSupported()) new Notification(reminder).show();
};
app.whenReady().then(() => {
  if (hiddenSmokeRequested) return;
  setTimeout(remindBlockedWork, 60 * 1000).unref();
  setInterval(remindBlockedWork, 4 * 60 * 60 * 1000).unref();
});
ipcMain.handle('workspace:get-local-folder', () => localWorkspaceFolder);
ipcMain.handle('workspace:choose-local-folder', async () => {
  const result = await dialog.showOpenDialog(windowRef, { title: '세콤 작업 폴더 선택', properties: ['openDirectory', 'createDirectory'] });
  if (result.canceled || !result.filePaths[0]) return { canceled: true, folder: localWorkspaceFolder };
  const folder = await fs.promises.realpath(result.filePaths[0]);
  if (!(await fs.promises.stat(folder)).isDirectory()) throw new Error('선택한 경로가 폴더가 아닙니다.');
  localWorkspaceFolder = folder;
  await fs.promises.writeFile(localWorkspaceSettings(), JSON.stringify({ folder, updatedAt: new Date().toISOString() }, null, 2), 'utf8');
  return { canceled: false, folder };
});
ipcMain.handle('workspace:save-local-document', async (_event, payload = {}) => {
  if (!localWorkspaceFolder) throw new Error('먼저 세콤 작업 폴더를 선택하세요.');
  const folder = await fs.promises.realpath(localWorkspaceFolder);
  if (folder !== localWorkspaceFolder || !(await fs.promises.stat(folder)).isDirectory()) throw new Error('작업 폴더를 찾을 수 없습니다. 다시 선택하세요.');
  const rawName = String(payload.name || '').trim();
  if (!rawName || rawName !== path.basename(rawName) || /[\\/:]/.test(rawName)) throw new Error('파일 이름에는 경로를 넣지 마세요.');
  const stem = rawName.replace(/\.(md|txt)$/i, '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').replace(/^\.+|\.+$/g, '').slice(0, 80);
  const content = String(payload.content || '');
  if (!stem) throw new Error('파일 이름을 입력하세요.');
  if (!content.trim() || content.length > 200000) throw new Error('저장할 문서는 비어 있거나 너무 큽니다.');
  const target = path.join(folder, `${stem}.md`);
  if (path.dirname(target) !== folder) throw new Error('작업 폴더 밖에는 저장할 수 없습니다.');
  await fs.promises.writeFile(target, content, { encoding: 'utf8', flag: 'wx' });
  const token = crypto.randomUUID();
  localCareerResources.set(token, { path: target, kind: 'file', addedAt: new Date().toISOString() });
  try { await persistCareerResourceLinks(); }
  catch (error) { localCareerResources.delete(token); throw error; }
  return { name: path.basename(target), path: target, token, bytes: Buffer.byteLength(content, 'utf8') };
});
async function chooseCareerResource(kind) {
  const isFolder = kind === 'folder';
  const result = await dialog.showOpenDialog(windowRef, {
    title: isFolder ? '커리어 자료 폴더 바로가기 선택' : '이력서 또는 포트폴리오 파일 선택',
    properties: isFolder ? ['openDirectory'] : ['openFile'],
    ...(isFolder ? {} : { filters: [{ name: '커리어 자료', extensions: ['pdf', 'doc', 'docx', 'hwp', 'hwpx', 'txt', 'md', 'rtf', 'png', 'jpg', 'jpeg', 'webp', 'ppt', 'pptx', 'zip'] }, { name: '모든 파일', extensions: ['*'] }] }),
  });
  if (result.canceled || !result.filePaths[0]) return { canceled: true };
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows 보안 저장소가 준비되지 않아 파일 바로가기를 기억할 수 없습니다.');
  const selected = await fs.promises.realpath(result.filePaths[0]);
  const stat = await fs.promises.stat(selected);
  if (isFolder ? !stat.isDirectory() : !stat.isFile()) throw new Error(isFolder ? '폴더를 선택하세요.' : '파일을 선택하세요.');
  const token = crypto.randomUUID();
  const resource = { path: selected, kind: kind, addedAt: new Date().toISOString() };
  localCareerResources.set(token, resource);
  try { await persistCareerResourceLinks(); }
  catch (error) { localCareerResources.delete(token); throw error; }
  return { canceled: false, token, kind, name: path.basename(selected) || selected };
}
async function ensureCareerLibraryRoot() {
  const root = careerLibraryRoot();
  await fs.promises.mkdir(root, { recursive: true });
  return await fs.promises.realpath(root);
}
ipcMain.handle('career-library:import-folder', async () => {
  const smokeFolder = smokeUi ? process.argv.find(arg => arg.startsWith('--smoke-career-folder='))?.slice('--smoke-career-folder='.length) : '';
  let selectedPath = smokeFolder;
  if (!selectedPath) {
    const result = await dialog.showOpenDialog(windowRef, { title: '커리어 자료가 있는 폴더 선택', properties: ['openDirectory'] });
    if (result.canceled || !result.filePaths[0]) return { canceled: true };
    selectedPath = result.filePaths[0];
  }
  const sourceRoot = await fs.promises.realpath(selectedPath);
  if (!(await fs.promises.stat(sourceRoot)).isDirectory()) throw new Error('폴더를 선택하세요.');
  const candidates = await scanCareerFolder(sourceRoot);
  const root = await ensureCareerLibraryRoot();
  let copied = 0, duplicate = 0, failed = 0, totalBytes = 0;
  const knownHashes = new Set([...careerLibraryItems.values()].map(item => item.sha256).filter(Boolean));
  for (const source of candidates) {
    try {
      if (totalBytes + source.sizeBytes > 2 * 1024 * 1024 * 1024) { failed++; continue; }
      const hash = await sha256Path(source.path);
      if (knownHashes.has(hash)) { duplicate++; continue; }
      const id = crypto.randomUUID();
      const category = classifyByTitle(source.name);
      const safeSegments = source.relative.split(path.sep).map(safeLibraryName);
      const target = safeLibraryRelative(root, CATEGORIES[category].folder, ...safeSegments);
      await fs.promises.mkdir(path.dirname(target), { recursive: true });
      await fs.promises.copyFile(source.path, target, fs.constants.COPYFILE_EXCL);
      const previewText = await extractCareerPreview(target, path.extname(target));
      const item = { id, title: source.name, category, summary: '', tags: [], extension: path.extname(source.name).toLowerCase(), sizeBytes: source.sizeBytes, importedAt: new Date().toISOString(), sourceFolder: safeLibraryName(path.basename(sourceRoot)), relativePath: path.relative(root, target), path: target, sha256: hash, previewText };
      careerLibraryItems.set(id, item);
      localCareerResources.set(id, { path: target, kind: 'file', addedAt: item.importedAt });
      knownHashes.add(hash); copied++; totalBytes += source.sizeBytes;
    } catch { failed++; }
  }
  await persistCareerLibraryCatalog();
  await persistCareerResourceLinks();
  return { canceled: false, scanned: candidates.length, copied, duplicate, failed, items: [...careerLibraryItems.values()].map(publicCareerLibraryItem), rootName: path.basename(root) };
});
ipcMain.handle('career-library:list', async () => {await syncGoogleCareerLibrary();return [...careerLibraryItems.values()].map(publicCareerLibraryItem);});
ipcMain.handle('career-library:open-root', async () => {
  const root = await ensureCareerLibraryRoot();
  const launchError = await shell.openPath(root);
  if (launchError) throw new Error(launchError);
  return { opened: true, name: path.basename(root) };
});
ipcMain.handle('career-library:classify', async (_event, assignments) => {
  const normalized = normalizeAssignments({ items: assignments }, [...careerLibraryItems.keys()]);
  const root = await ensureCareerLibraryRoot();
  for (const assignment of normalized) {
    const item = careerLibraryItems.get(assignment.id);
    if (!item) continue;
    const originalName = path.basename(item.relativePath || item.path);
    let target = safeLibraryRelative(root, CATEGORIES[assignment.category].folder, originalName);
    if (path.resolve(item.path) !== path.resolve(target) && fs.existsSync(target)) {
      const extension = path.extname(originalName), stem = path.basename(originalName, extension);
      target = safeLibraryRelative(root, CATEGORIES[assignment.category].folder, `${stem}-${item.id.slice(0, 8)}${extension}`);
    }
    if (!item.googleSourceId && path.resolve(item.path) !== path.resolve(target)) {
      await fs.promises.mkdir(path.dirname(target), { recursive: true });
      await fs.promises.rename(item.path, target);
      item.path = target;
      item.relativePath = path.relative(root, target);
      localCareerResources.set(item.id, { path: target, kind: 'file', addedAt: item.importedAt });
    }
    item.category = assignment.category;
    item.summary = assignment.summary;
    item.tags = assignment.tags;
  }
  await persistCareerLibraryCatalog(); await persistCareerResourceLinks();
  return [...careerLibraryItems.values()].map(publicCareerLibraryItem);
});
ipcMain.handle('career-library:read-previews', async (_event, ids) => {
  const selected = Array.isArray(ids) ? ids.slice(0, 12) : [];
  return selected.map(id => careerLibraryItems.get(String(id))).filter(Boolean).map(item => ({ id: item.id, title: item.title, category: item.category, categoryLabel: CATEGORIES[item.category]?.label || '분류 대기', summary: redactCareerPrivateText(item.summary), tags: item.tags, text: redactCareerPrivateText(item.previewText).slice(0, 4200) }));
});
ipcMain.handle('career-library:get-context', async (_event, payload) => {
  const request = typeof payload === 'string' ? payload : String(payload?.request || '');
  if (!shouldLoadCareerLibraryContext(request)) return [];
  const allowLocal = typeof payload === 'object' && payload?.allowLocal === true;
  const entries = [...careerLibraryItems.values()].map(item => ({ ...publicCareerLibraryItem(item), googleSourceId: item.googleSourceId || '', previewText: item.previewText }));
  const personaEntries = requestedSecomPersonaSourceNames(request).length
    ? await workspaceGoogleService().run('library')
      .then(library => readRequestedSecomPersonaSources(request, library, {
        readFile: (filePath, encoding) => fs.promises.readFile(filePath, encoding),
        statFile: filePath => fs.promises.stat(filePath),
        maxChars: 50000,
        redact: redactCareerPrivateText,
      }))
      .catch(() => [])
    : [];
  const ranked = rankPermittedCareerEntries(entries, request, { allowLocal, limit: 5 })
    .map(item => ({ title: item.title, categoryLabel: item.categoryLabel, sourceLabel: item.googleSourceId ? 'Secom에 가져온 Google Drive 사본' : '사용자가 선택한 PC 자료', summary: redactCareerPrivateText(item.summary), tags: item.tags, text: redactCareerPrivateText(item.previewText).slice(0, 1600) }));
  const personaNames = new Set(personaEntries.map(item => item.title.toLowerCase()));
  return [...personaEntries, ...ranked.filter(item => !personaNames.has(item.title.toLowerCase()))].slice(0, 8);
});
ipcMain.handle('career-library:should-load-context', (_event, request) => shouldLoadCareerLibraryContext(request));
ipcMain.handle('career-resource:choose-file', () => chooseCareerResource('file'));
ipcMain.handle('career-resource:choose-folder', () => chooseCareerResource('folder'));
ipcMain.handle('career-resource:open', async (_event, tokenValue) => {
  const token = String(tokenValue || '');
  if (!/^[\da-f-]{36}$/i.test(token)) throw new Error('자료 바로가기를 찾을 수 없습니다.');
  const resource = localCareerResources.get(token);
  if (!resource) throw new Error('이 파일 바로가기는 다른 PC에서 만든 것이거나 만료됐습니다. 파일을 다시 선택해 연결하세요.');
  const resolved = await fs.promises.realpath(resource.path);
  if (resolved !== resource.path) throw new Error('선택한 자료 경로가 바뀌었습니다. 다시 연결하세요.');
  const stat = await fs.promises.stat(resolved);
  if (resource.kind === 'folder' ? !stat.isDirectory() : !stat.isFile()) throw new Error('연결된 자료를 찾을 수 없습니다. 다시 연결하세요.');
  const launchError = await shell.openPath(resolved);
  if (launchError) throw new Error(launchError);
  return { opened: true, kind: resource.kind, name: path.basename(resolved) || resolved };
});

ipcMain.handle('aside:open-page', async (_event, value) => {
  const target = safeTarget(value);
  if (!target) throw new Error('HTTPS 주소만 Aside Browser에서 열 수 있습니다.');
  const code = `const secomOpenedTab=await openTab(${JSON.stringify(target)});console.log(JSON.stringify({title:await secomOpenedTab.title(),url:secomOpenedTab.url()}))`;
  const output = await runAsideTool('repl', { title: 'Open a job listing in Aside', code }, 150000);
  return { url: target, output };
});
ipcMain.handle('aside:list-tabs', async () => {
  const code = `console.log(JSON.stringify(await listBrowserTabs()))`;
  const output = await runAsideTool('repl', { title: 'List open Aside browser tabs', code }, 30000);
  const match = output.match(/\[[\s\S]*\]\s*$/);
  if (!match) throw new Error(output || 'Aside 열린 탭 목록을 읽지 못했습니다.');
  let tabs;
  try { tabs = JSON.parse(match[0]); } catch { throw new Error('Aside 탭 목록 형식이 올바르지 않습니다.'); }
  if (!Array.isArray(tabs)) throw new Error('Aside 탭 목록을 확인할 수 없습니다.');
  return tabs.map((tab) => ({ id: String(tab.targetId || tab.id || tab.tabId || ''), title: String(tab.title || '제목 없는 창').slice(0, 180), url: safeTarget(tab.url || tab.href || '') || '', active: Boolean(tab.active) })).filter((tab) => tab.id && tab.url);
});
ipcMain.handle('aside:check-connection', async () => {
  if (smokeUi) return { connected: false, skipped: true };
  // Listing profiles can succeed while the selected browser profile is
  // disconnected from Aside's daemon. Probe the same read-only tab-list API
  // used by the workflow so Secom never shows a false connected state.
  const output = await runAsideTool('repl', {
    title: 'Check Secom Aside Browser readiness',
    code: 'console.log(JSON.stringify(await listBrowserTabs()))',
  }, 30000);
  const match = output.match(/\[[\s\S]*\]\s*$/);
  if (!match) throw new Error(output || 'Aside Browser 세션을 확인할 수 없습니다. Aside 프로필 연결 상태를 확인하세요.');
  let tabs;
  try { tabs = JSON.parse(match[0]); } catch { throw new Error('Aside Browser 탭 상태 응답을 해석할 수 없습니다.'); }
  if (!Array.isArray(tabs)) throw new Error('Aside Browser 세션 상태가 올바르지 않습니다.');
  return { connected: true, transport: 'Aside MCP over stdio', tabCount: tabs.length };
});
ipcMain.handle('aside:run', async (_event, payload = {}) => {
  const prompt = String(payload.prompt || '').trim().slice(0, 10000);
  if (!prompt) throw new Error('Aside에 전달할 요청을 입력하세요.');
  if (activeAsideTaskChild) throw new Error('Aside 작업이 이미 진행 중입니다. 현재 작업을 마치거나 중단해 주세요.');
  activeAsideRunCancelled = false;
  sendAgentActivity({ stage: 'started', message: 'Aside 에이전트가 브라우저 작업을 시작했습니다.' });
  try {
    const text = await runAsideTool('exec', { prompt });
    sendAgentActivity({ stage: 'completed', message: 'Aside 에이전트가 응답을 마쳤습니다.' });
    return { text };
  } catch (error) {
    sendAgentActivity(activeAsideRunCancelled
      ? { stage: 'cancelled', message: 'Aside MCP 작업 연결을 중단했습니다. 페이지 상태를 확인해 주세요.' }
      : { stage: 'failed', message: error.message || 'Aside 작업을 마치지 못했습니다.' });
    throw error;
  }
});
ipcMain.handle('aside:cancel-run', () => {
  if (!activeAsideTaskChild) return { cancelled: false };
  activeAsideRunCancelled = true;
  activeAsideTaskChild.kill();
  return { cancelled: true };
});
ipcMain.handle('aside:read-active-page', async () => {
  const code = `const secomTabs=await listBrowserTabs();const secomActive=secomTabs.find(t=>t.active)||secomTabs[secomTabs.length-1];if(!secomActive)throw new Error('Aside Browser 탭이 열려 있지 않습니다.');const secomPage=await attachBrowserTab(secomActive.targetId);console.log(JSON.stringify({title:await secomPage.title(),url:secomPage.url(),text:(await secomPage.locator('body').innerText()).slice(0,12000)}))`;
  const output = await runAsideTool('repl', { title: 'Read the active Aside page', code }, 150000);
  const matches = [...output.matchAll(/\{[^\r\n]*"title"[^\r\n]*\}/g)];
  if (!matches.length) throw new Error(output || 'Aside Browser 페이지 내용을 읽지 못했습니다.');
  try { return JSON.parse(matches[matches.length - 1][0]); }
  catch { throw new Error('Aside Browser에서 페이지 정보를 해석하지 못했습니다.'); }
});
ipcMain.handle('drive:status', () => googleDriveStatus());
function connectGoogleAccount(features = {}, options = {}) {
  if (pendingGoogleConnection) return pendingGoogleConnection;
  const forceAccountChooser = Boolean(features.changeAccount);
  if (!needsGoogleAuthorization(readGoogleDriveConfig(), features, forceAccountChooser)) {
    return Promise.resolve({ ...googleDriveStatus(), gmail: gmailMonitorStatus(), alreadyConnected: true });
  }
  if (!canStartGoogleAuthorization(readGoogleDriveConfig(), features, options.userInitiated === true, forceAccountChooser)) {
    const error = new Error('Google 로그인 창은 Secom에서 사용자가 연결 버튼을 직접 눌렀을 때만 열립니다. 저장된 연결은 그대로 유지했습니다.');
    error.code = 'user_action_required';
    return Promise.reject(error);
  }
  pendingGoogleConnection = performGoogleAccountConnection(features,options).catch(error => {
    recordGoogleAuthPhase('failed', {error:error.message});
    throw error;
  }).finally(() => {
    pendingGoogleConnection = null;
    if (!windowRef && !googleAuthKeepAlive) app.quit();
  });
  return pendingGoogleConnection;
}
async function performGoogleAccountConnection(features = {}, options = {}) {
  const config = readGoogleDriveConfig();
  if (!config.clientId) throw new Error('이 Secom 앱은 아직 Google 로그인을 사용할 수 없습니다. Secom 앱 업데이트를 기다려 주세요.');
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows 자격 증명 암호화를 사용할 수 없어 Google 연결을 저장하지 않았습니다.');
  const state = crypto.randomBytes(32).toString('base64url');
  const verifier = crypto.randomBytes(48).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const requestedScopes=googleScopesForFeatures(features,config.scopes||[]);
  recordGoogleAuthPhase('preparing');
  const callback = await createGoogleCallbackServer(state, {
    onCode: () => recordGoogleAuthPhase('exchanging'),
    onClose: () => { googleAuthKeepAlive = false; if (!windowRef && !pendingGoogleConnection) app.quit(); },
  });
  googleAuthKeepAlive = true;
  recordGoogleAuthPhase('waiting', {port:new URL(callback.redirectUri).port});
  try {
    const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authUrl.search = new URLSearchParams({
      client_id: config.clientId, redirect_uri: callback.redirectUri, response_type: 'code', scope: requestedScopes.join(' '),
      access_type: 'offline', prompt: features.changeAccount ? 'select_account consent' : 'consent', state, code_challenge: challenge, code_challenge_method: 'S256',
    }).toString();
    await (options.openAuthorization || (url=>shell.openExternal(url)))(authUrl.href);
    const code = await callback.codePromise;
    const tokens = await googleTokenRequest({
      client_id: config.clientId, code, code_verifier: verifier,
      redirect_uri: callback.redirectUri, grant_type: 'authorization_code',
    });
    googleAccessToken = tokens.access_token;
    googleAccessTokenExpiresAt = Date.now() + Number(tokens.expires_in || 3600) * 1000;
    const identityResponse = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { authorization: `Bearer ${googleAccessToken}` }, signal: AbortSignal.timeout(15000),
    });
    const identity = identityResponse.ok ? await identityResponse.json().catch(() => ({})) : {};
    const refreshToken = tokens.refresh_token || decryptGoogleDriveValue(config.encryptedRefreshToken);
    if (!refreshToken) throw new Error('Google이 오프라인 연결 토큰을 반환하지 않았습니다. 연결을 다시 시도하세요.');
    const grantedScopes = normalizeGoogleScopes(tokens.scope || requestedScopes);
    const missingScopes = requestedScopes.filter(scope => !grantedScopes.includes(scope));
    if (missingScopes.length) throw new Error('요청한 Google 작업 권한이 모두 승인되지 않았습니다. 연결을 다시 눌러 요청 권한을 검토하세요.');
    const email = String(identity.email || '');
    if (!email) throw new Error('Google 계정 이메일을 확인하지 못했습니다. 연결을 다시 시도해 주세요.');
    const priorEmail = String(config.email || '');
    const next = { ...config, email, scopes: grantedScopes, connectedAt: new Date().toISOString() };
    next.encryptedRefreshToken = safeStorage.encryptString(refreshToken).toString('base64');
    if (priorEmail && email && priorEmail.toLowerCase() !== email.toLowerCase()) {
      const gmail = readGmailMonitorConfig();
      gmail.enabled = false; gmail.handledIds = []; delete gmail.lastMatch;
      writeGmailMonitorConfig(gmail); clearGmailMonitorTimer();
    }
    writeGoogleDriveConfig(next);
    gmailAccessToken = ''; gmailAccessTokenExpiresAt = 0;
    const gmail = readGmailMonitorConfig();
    gmail.email = email; delete gmail.encryptedRefreshToken; gmail.lastError = '';
    writeGmailMonitorConfig(gmail);
    recordGoogleAuthPhase('connected');
    callback.finish({ok:true,email});
    const driveStatus = googleDriveStatus();
    sendGmailMonitorStatus();
    return { ...driveStatus, gmail: gmailMonitorStatus() };
  } catch (error) {
    callback.finish({ok:false,error:error.message});
    throw error;
  }
}
function connectFromAppMainFrame(event, features, userInitiated) {
  if (!windowRef || event.sender.id !== windowRef.webContents.id || event.senderFrame !== event.sender.mainFrame) {
    const error = new Error('Secom 기본 창에서 시작한 Google 연결만 허용됩니다.');
    error.code = 'invalid_sender';
    throw error;
  }
  return connectGoogleAccount(features || {}, { userInitiated: userInitiated === true });
}
ipcMain.handle('google:connect', (event,features,userInitiated) => connectFromAppMainFrame(event,features,userInitiated));
ipcMain.handle('drive:connect', (event,userInitiated) => connectFromAppMainFrame(event,{},userInitiated));
ipcMain.handle('gmail:connect', (event,userInitiated) => connectFromAppMainFrame(event,{},userInitiated));
ipcMain.handle('google:operation', (_event,operation,payload) => runGoogleWorkspaceOperation(operation,payload||{}));
ipcMain.handle('career:list-sent-applications', async (event) => {
  if (!windowRef || event.sender.id !== windowRef.webContents.id || event.senderFrame !== event.sender.mainFrame) return { applications: [] };
  const result = await workspaceGoogleService().run('listMailDrafts');
  const latestByApplication = new Map();
  for (const draft of result.drafts || []) {
    if (draft.status !== 'sent' || !/^[\da-f-]{36}$/i.test(String(draft.applicationId || ''))) continue;
    const applicationId = String(draft.applicationId);
    const candidate = {
      applicationId,
      gmailId: String(draft.gmailId || ''),
      company: '미분류',
      role: String(draft.subject || '메일 지원').replace(/[\r\n\u0000-\u001f]/g, ' ').slice(0, 160),
      sourceUrl: '',
      platform: 'Gmail',
      status: 'sent',
      sentAt: String(draft.sentAt || ''),
    };
    const previous = latestByApplication.get(applicationId);
    if (!previous || Date.parse(candidate.sentAt) > Date.parse(previous.sentAt)) latestByApplication.set(applicationId, candidate);
  }
  return { applications: [...latestByApplication.values()].sort((a, b) => Date.parse(b.sentAt) - Date.parse(a.sentAt)) };
});
function disconnectGoogleAccount() {
  const config = readGoogleDriveConfig();
  delete config.encryptedRefreshToken; delete config.email; delete config.connectedAt; delete config.scopes;
  writeGoogleDriveConfig(config);
  googleAccessToken = ''; googleAccessTokenExpiresAt = 0;
  gmailAccessToken = ''; gmailAccessTokenExpiresAt = 0;
  const gmail = readGmailMonitorConfig();
  gmail.enabled = false; delete gmail.encryptedRefreshToken; delete gmail.email; delete gmail.connectedAt;
  writeGmailMonitorConfig(gmail); clearGmailMonitorTimer(); sendGmailMonitorStatus();
  return googleDriveStatus();
}
ipcMain.handle('google:disconnect', disconnectGoogleAccount);
ipcMain.handle('drive:disconnect', disconnectGoogleAccount);
ipcMain.handle('gmail:disconnect', disconnectGoogleAccount);
ipcMain.handle('gmail:monitor-status', () => gmailMonitorStatus());
ipcMain.handle('gmail:monitor-set', (_event, payload = {}) => enableGmailMonitor(payload.enabled, payload.intervalMinutes));
ipcMain.handle('gmail:check-now', () => checkGmailQuotaInbox());
ipcMain.handle('drive:list-docs', async (_event, payload = {}) => {
  const search = String(payload.search || '').trim().slice(0, 100).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const terms = ["mimeType = 'application/vnd.google-apps.document'", 'trashed = false'];
  if (search) terms.push(`name contains '${search}'`);
  const params = new URLSearchParams({ q: terms.join(' and '), pageSize: '50', orderBy: 'modifiedTime desc', fields: 'files(id,name,modifiedTime,webViewLink,mimeType)' });
  const result = await googleApi(`https://www.googleapis.com/drive/v3/files?${params}`);
  return result.files || [];
});
ipcMain.handle('drive:read-doc', async (_event, documentId) => {
  const id = String(documentId || '');
  if (!/^[\w-]{10,}$/.test(id)) throw new Error('Google 문서 ID가 올바르지 않습니다.');
  const document = await googleApi(`https://docs.googleapis.com/v1/documents/${encodeURIComponent(id)}`);
  return { id: document.documentId, title: document.title || 'Google 문서', revisionId: document.revisionId || '', text: extractGoogleDocumentText(document.body?.content || []).slice(0, 200000) };
});
ipcMain.handle('drive:save-doc', async (_event, payload = {}) => {
  const id = String(payload.id || '');
  const text = String(payload.text || '');
  const revisionId = String(payload.revisionId || '');
  if (!/^[\w-]{10,}$/.test(id) || !revisionId) throw new Error('Google 문서를 다시 열어 최신 버전을 확인하세요.');
  if (text.length > 200000) throw new Error('문서는 최대 200,000자까지 저장할 수 있습니다.');
  const document = await googleApi(`https://docs.googleapis.com/v1/documents/${encodeURIComponent(id)}`);
  const lastElement = (document.body?.content || []).at(-1);
  const endIndex = Number(lastElement?.endIndex || 1) - 1;
  const requests = [];
  if (endIndex > 1) requests.push({ deleteContentRange: { range: { startIndex: 1, endIndex } } });
  if (text) requests.push({ insertText: { location: { index: 1 }, text } });
  const result = await googleApi(`https://docs.googleapis.com/v1/documents/${encodeURIComponent(id)}:batchUpdate`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ requests, writeControl: { requiredRevisionId: revisionId } }),
  });
  return { ok: true, revisionId: result.writeControl?.requiredRevisionId || document.revisionId || '', message: 'Google 문서 저장이 완료되었습니다.' };
});
ipcMain.handle('ai:get-state', async () => currentState());
ipcMain.handle('ai:connect', async () => {
  if (!chatgpt) throw new Error('ChatGPT connection is not ready.');
  sendChatGPTConnectProgress('starting');
  try {
    try { await chatgpt.signIn({ label: '내 ChatGPT 계정' }); }
    catch (error) {
      if (chatGPTStorageMode === 'recovery' || !isRecoverableChatGPTStorageError(error)) throw error;
      await activateChatGPTRecoveryStore(error);
      await chatgpt.signIn({ label: '내 ChatGPT 계정' });
    }
    sendState();
    return currentState();
  } catch (error) {
    sendChatGPTConnectProgress('failed', error.message || '연결을 시작하지 못했습니다.');
    throw error;
  }
});
ipcMain.handle('ai:cancel-sign-in', () => {
  chatgpt?.cancelSignIn();
  sendChatGPTConnectProgress('cancelled');
  return { cancelled: true };
});
ipcMain.handle('ai:disconnect', async () => {
  await chatgpt.disconnect(); sendState(); return currentState();
});
ipcMain.handle('ai:list-models', async () => {
  const session = await chatgpt.getSession();
  if (!session.sharing) return [];
  return chatgpt.listModels();
});
function getOnlyChatRouter() {
  if (!onlyChatRouter) onlyChatRouter = new OnlyChatRouterClient({ dataDir: app.getPath('userData'), safeStorage });
  return onlyChatRouter;
}
async function runOnlyChatMutation(operation) {
  if (onlyChatMutationInFlight || onlyChatRequestsInFlight || activeRequest || pendingAgentChats.size) throw new Error('진행 중인 채팅 요청이 끝난 뒤 Only Chat 연결을 변경하세요.');
  onlyChatMutationInFlight = true;
  try { return await operation(); }
  finally { onlyChatMutationInFlight = false; }
}
let onlyChatAutoConnectPromise = null;
ipcMain.handle('onlychat:state', async () => {
  const router = getOnlyChatRouter();
  const state = router.getState();
  if (!state?.connected || !state?.selectedProfileId) {
    if (onlyChatAutoConnectPromise) return onlyChatAutoConnectPromise;
    if (onlyChatMutationInFlight || onlyChatRequestsInFlight || activeRequest || pendingAgentChats.size) {
      return state;
    }
    onlyChatAutoConnectPromise = runOnlyChatMutation(() => router.autoConnectIfNeeded())
      .catch(() => router.getState())
      .finally(() => { onlyChatAutoConnectPromise = null; });
    return onlyChatAutoConnectPromise;
  }
  return state;
});
ipcMain.handle('onlychat:connect', (_event, pairCode) => runOnlyChatMutation(() => getOnlyChatRouter().connect(String(pairCode || ''))));
ipcMain.handle('onlychat:refresh-profiles', () => runOnlyChatMutation(() => getOnlyChatRouter().refreshProfiles()));
ipcMain.handle('onlychat:select-profile', (_event, profileId) => runOnlyChatMutation(() => getOnlyChatRouter().selectProfile(String(profileId || ''))));
ipcMain.handle('onlychat:disconnect', () => runOnlyChatMutation(() => getOnlyChatRouter().disconnect()));
ipcMain.handle('onlychat:cancel-active', (event) => {
  if (!windowRef || event.sender.id !== windowRef.webContents.id) return { cancelled: 0 };
  let cancelled = 0;
  for (const controller of onlyChatActiveControllers) {
    if (!controller.signal.aborted) { controller.abort(Object.assign(new Error('Only Chat 요청이 취소됐습니다.'), { code: 'ABORT_ERR' })); cancelled += 1; }
  }
  return { cancelled };
});
ipcMain.handle('ai:ask', async (_event, payload = {}) => {
  const provider = payload.provider === 'onlychat' ? 'onlychat' : 'chatgpt';
  if (provider === 'onlychat' && onlyChatMutationInFlight) throw new Error('Only Chat 연결 변경이 끝난 뒤 다시 요청하세요.');
  if (provider === 'chatgpt') {
    const session = await chatgpt.getSession();
    if (!session.sharing) throw new Error('ChatGPT 플랜 사용 동의가 활성화된 계정을 먼저 연결하세요.');
  }
  const prompt = String(payload.prompt || '').trim().slice(0, 100000);
  if (!prompt) throw new Error('요청 내용을 입력하세요.');
  const model = String(payload.model || '').trim();
  if (provider === 'chatgpt' && !model) throw new Error('사용 가능한 모델을 불러오지 못했습니다.');
  const agentChatRequestId = typeof payload.agentChatRequestId === 'string' ? payload.agentChatRequestId : '';
  let controller;
  if (agentChatRequestId) {
    const pending = pendingAgentChats.get(agentChatRequestId);
    if (!pending || pending.settled || pending.controller.signal.aborted) throw new Error('Secom 채팅 요청이 이미 취소되었거나 만료됐습니다.');
    if (pending.aiRequestStarted) throw new Error('이 Secom 채팅 요청은 이미 처리 중입니다.');
    pending.aiRequestStarted = true;
    controller = pending.controller;
  } else {
    if (activeRequest) throw new Error('다른 AI 요청이 처리 중입니다. 잠시 후 다시 요청하세요.');
    controller = new AbortController();
    activeRequest = controller;
  }
  let abortListener;
  if (provider === 'onlychat') { onlyChatRequestsInFlight += 1; onlyChatActiveControllers.add(controller); }
  try {
    const creatorCoachRequest = prompt.includes('[SECOM_CREATOR_COACH_TEAM:v1]');
    const instructions = creatorCoachRequest
      ? [
        'You are Secom Creator Coaching Team v1, one AI coordinating three coaching perspectives: Channel Strategy (creator purpose, topic, intended viewer), Story & Format (clear promise, opening hook, structure and useful ending), and Growth Experiment (one small, measurable next action and a reflective check-in).',
        'Work collaboratively in Korean. Be warm, curious and practical. Ask no more than two high-value questions at a time; do not repeat facts already provided. Give specific feedback grounded in the user-provided idea, script, plan or observations.',
        'Never invent channel analytics, views, subscribers, watch time, revenue, audience research or personal achievements. Separate user-provided evidence, your hypotheses and unknowns. Do not promise growth or virality. Prefer sustainable experiments over vanity metrics; if performance data is absent, say so and suggest what the user could observe next.',
        'Keep advice ethical, original and respectful of copyright. Do not publish, upload, contact people, change channel settings, buy promotion or access an account. Such actions require a separate explicit user request and confirmation.',
        'For a check-in, compare the previous experiment and reported outcome if present, identify one learning, and agree on one manageable next action. If no outcome is supplied, ask how it went instead of assuming.',
        'Return Korean unless asked otherwise. Organize substantive coaching into three concise parts: 전략 코치, 스토리 코치, 실험 코치. For a simple question, respond naturally without forcing all sections.',
      ].join(' ')
      : 'You are the personal career assistant inside Secom Career Desk. Help with job search and application preparation. Never claim you submitted an application or verified a fact unless the user provided evidence. Return Korean unless asked otherwise.';
    const operation = provider === 'onlychat'
      ? getOnlyChatRouter().complete({ messages: [{ role: 'system', content: instructions }, { role: 'user', content: prompt }], signal: controller.signal })
      : chatgpt.streamResponse({ model, input: prompt, instructions, signal: controller.signal,
        onDelta: (delta) => { if (!agentChatRequestId) windowRef?.webContents.send('ai:delta', delta); } });
    const aborted = new Promise((_, reject) => {
      abortListener = () => reject(new Error('Secom 채팅 요청이 취소됐습니다.'));
      if (controller.signal.aborted) abortListener();
      else controller.signal.addEventListener('abort', abortListener, { once: true });
    });
    const result = await Promise.race([operation, aborted]);
    if (provider === 'onlychat') {
      const diag = getOnlyChatRouter().getEngineDiagnostics();
      console.info(`[Secom AI] provider=onlychat mode=${diag.mode} endpoint=${diag.endpointUrl || 'none'} model=${result?.model || 'default'}`);
    }
    return { text: result.text };
  } finally {
    if (abortListener) controller.signal.removeEventListener('abort', abortListener);
    if (provider === 'onlychat') { onlyChatActiveControllers.delete(controller); onlyChatRequestsInFlight = Math.max(0, onlyChatRequestsInFlight - 1); }
    if (!agentChatRequestId && activeRequest === controller) activeRequest = undefined;
  }
});
ipcMain.handle('ai:open-usage', async () => { await shell.openExternal('https://chatgpt.com/'); return true; });

function resolveSecomCoreBinary() {
  const exeName = process.platform === 'win32' ? 'secom_core.exe' : 'secom_core';
  const candidates = [
    path.join(process.resourcesPath || '', exeName),
    path.join(__dirname.replace(/app\.asar([\\/])/i, 'app.asar.unpacked$1'), 'rust-secom-core', 'target', 'release', exeName),
    path.join(__dirname, 'rust-secom-core', 'target', 'release', exeName),
  ];
  return candidates.find((p) => p && !/app\.asar([\\/]|$)/i.test(p) && fs.existsSync(p)) || candidates[candidates.length - 2];
}

function runSecomCoreRust(args, stdinJson = null) {
  return new Promise((resolve, reject) => {
    const bin = resolveSecomCoreBinary();
    const dataDir = path.join(app.getPath('userData'), 'secom-core');
    const child = spawn(bin, [...args, '--data-dir', dataDir], { windowsHide: true });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += String(d); });
    child.stderr.on('data', (d) => { stderr += String(d); });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) {
        return reject(new Error(stderr.trim() || `secom_core exited with code ${code}`));
      }
      try {
        resolve(JSON.parse(stdout.trim() || '{}'));
      } catch (err) {
        reject(new Error(`Invalid JSON from secom_core: ${err.message}`));
      }
    });
    if (stdinJson !== null) {
      child.stdin.write(JSON.stringify(stdinJson));
    }
    child.stdin.end();
  });
}

function trustedCareerDeskIpc(event) {
  return Boolean(windowRef && event.sender.id === windowRef.webContents.id && event.senderFrame === event.sender.mainFrame);
}
ipcMain.handle('class-calendar:get', async (event, range = {}) => {
  if (!trustedCareerDeskIpc(event)) return { ok: false, error: 'untrusted-sender' };
  try {
    if (!classCalendarService) throw new Error('Calendar service is not ready.');
    const snapshot = await classCalendarService.load();
    const occurrences = await classCalendarService.getOccurrences(String(range.fromDate || ''), String(range.toDate || ''));
    return { ok: true, schedules: snapshot.schedules, occurrences, notificationSupported: Notification.isSupported() };
  } catch (error) { return { ok: false, error: error.message || 'Calendar read failed.' }; }
});
ipcMain.handle('class-calendar:save', async (event, schedule) => {
  if (!trustedCareerDeskIpc(event)) return { ok: false, error: 'untrusted-sender' };
  try { await classCalendarService.upsertSchedule(schedule); return { ok: true }; }
  catch (error) { return { ok: false, error: error.message || 'Calendar save failed.' }; }
});
ipcMain.handle('class-calendar:delete', async (event, id) => {
  if (!trustedCareerDeskIpc(event)) return { ok: false, error: 'untrusted-sender' };
  try { await classCalendarService.deleteSchedule(id); return { ok: true }; }
  catch (error) { return { ok: false, error: error.message || 'Calendar delete failed.' }; }
});
ipcMain.handle('class-calendar:exception:set', async (event, payload = {}) => {
  if (!trustedCareerDeskIpc(event)) return { ok: false, error: 'untrusted-sender' };
  try { await classCalendarService.setException(payload.scheduleId, payload.occurrenceDate, payload.exception); return { ok: true }; }
  catch (error) { return { ok: false, error: error.message || 'Calendar exception failed.' }; }
});
ipcMain.handle('class-calendar:exception:clear', async (event, payload = {}) => {
  if (!trustedCareerDeskIpc(event)) return { ok: false, error: 'untrusted-sender' };
  try { await classCalendarService.clearException(payload.scheduleId, payload.occurrenceDate); return { ok: true }; }
  catch (error) { return { ok: false, error: error.message || 'Calendar exception clear failed.' }; }
});

ipcMain.handle('exam-schedule:scan', async (event, payload = {}) => {
  if (!trustedCareerDeskIpc(event)) return { ok: false, error: 'untrusted-sender' };
  try {
    const sourceUrl = new URL(String(payload.sourceUrl || ''));
    const host = sourceUrl.hostname.toLowerCase();
    const academicHost = host.endsWith('.ac.kr') || host.endsWith('.edu') || host.endsWith('.edu.kr');
    if (sourceUrl.protocol !== 'https:' || sourceUrl.username || sourceUrl.password || !academicHost || host === 'localhost') throw new Error('HTTPS로 공개된 학교 공식 .ac.kr 또는 .edu 공지 주소만 읽을 수 있습니다.');
    if (!isSafeOfficialSource(sourceUrl.href, [host])) throw new Error('학교 공식 출처 주소를 확인할 수 없습니다.');
    const response = await fetch(sourceUrl.href, {
      redirect: 'error',
      headers: { 'user-agent': 'Secom Career Desk public academic schedule reader/1.0', accept: 'text/html,application/xhtml+xml,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw new Error('학교 공지 서버가 ' + response.status + ' 상태를 반환했습니다.');
    const contentType = String(response.headers.get('content-type') || '').toLowerCase();
    const declaredLength = Number(response.headers.get('content-length') || 0);
    if (declaredLength > 20 * 1024 * 1024) throw new Error('학교 일정 문서가 20 MiB 제한을 넘습니다.');
    const bytes = Buffer.from(await response.arrayBuffer());
    if (!bytes.length || bytes.length > 20 * 1024 * 1024) throw new Error('학교 일정 문서가 비었거나 20 MiB 제한을 넘습니다.');
    const metadata = {
      sourceUrl: response.url || sourceUrl.href, officialHosts: [host],
      schoolId: payload.schoolId, schoolName: payload.schoolName, campus: payload.campus || '',
      term: payload.term || '', academicYear: payload.academicYear, examType: payload.examType || '',
      sourceTitle: payload.sourceTitle || '', fetchedAt: new Date().toISOString(),
    };
    const parseAttachment = async (buffer, type, url, title) => {
      const ast = await officeParser.OfficeParser.parseOffice(buffer, { fileType: type, ignorePageGeometry: false });
      return parseExamScheduleOfficeAst({ ...metadata, ast, buffer, sourceUrl: url, sourceTitle: title || metadata.sourceTitle, fetchedAt: new Date().toISOString() });
    };
    if (contentType.includes('application/pdf')) return await parseAttachment(bytes, 'pdf', metadata.sourceUrl, metadata.sourceTitle);
    if (contentType.includes('spreadsheetml')) return await parseAttachment(bytes, 'xlsx', metadata.sourceUrl, metadata.sourceTitle);
    if (!contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')) throw new Error('학교 공식 HTML 공지, PDF 또는 XLSX 일정표만 읽을 수 있습니다.');
    if (bytes.length > 8 * 1024 * 1024) throw new Error('학교 공지 페이지가 8 MiB 제한을 넘습니다.');
    const html = bytes.toString('utf8');
    const pageResult = parseExamScheduleNotice({ ...metadata, html });
    const attachmentUrls = extractOfficialAttachmentUrls(html, metadata.sourceUrl, [host]);
    const attachmentResults = [];
    const attachmentErrors = [];
    for (const attachmentUrl of attachmentUrls.slice(0, 8)) {
      try {
        const target = new URL(attachmentUrl);
        if (target.hostname.toLowerCase() !== host || target.protocol !== 'https:') throw new Error('같은 공식 HTTPS 도메인의 첨부만 허용됩니다.');
        const attachmentResponse = await fetch(target.href, {
          redirect: 'error',
          headers: { 'user-agent': 'Secom Career Desk public academic schedule reader/1.0', accept: 'application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
          signal: AbortSignal.timeout(20000),
        });
        if (!attachmentResponse.ok) throw new Error('첨부파일 서버가 ' + attachmentResponse.status + ' 상태를 반환했습니다.');
        const typeHeader = String(attachmentResponse.headers.get('content-type') || '').toLowerCase();
        const attachmentType = typeHeader.includes('application/pdf') ? 'pdf' : typeHeader.includes('spreadsheetml') ? 'xlsx' : '';
        const length = Number(attachmentResponse.headers.get('content-length') || 0);
        if (!attachmentType) throw new Error('지원하는 첨부 형식은 PDF와 XLSX입니다.');
        if (length > 20 * 1024 * 1024) throw new Error('첨부파일이 20 MiB 제한을 넘습니다.');
        const attachmentBytes = Buffer.from(await attachmentResponse.arrayBuffer());
        if (!attachmentBytes.length || attachmentBytes.length > 20 * 1024 * 1024) throw new Error('첨부파일이 비었거나 20 MiB 제한을 넘습니다.');
        const title = attachmentType === 'pdf' ? 'official-schedule.pdf' : 'official-schedule.xlsx';
        attachmentResults.push(await parseAttachment(attachmentBytes, attachmentType, attachmentResponse.url || target.href, title));
      } catch (error) {
        attachmentErrors.push({ sourceUrl: attachmentUrl, reason: error.message || 'attachment_parse_failed' });
      }
    }
    const candidates = [...new Map([...pageResult.candidates, ...attachmentResults.flatMap((result) => result.candidates)]
      .map((item) => [item.eventKey, item])).values()]
      .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime) || a.course.localeCompare(b.course));
    return {
      ...pageResult, candidates,
      skippedRows: [...pageResult.skippedRows, ...attachmentResults.flatMap((result) => result.skippedRows)],
      attachmentUrls: attachmentUrls.length, attachmentsProcessed: attachmentResults.length, attachmentErrors,
      unsupportedVisualContent: pageResult.unsupportedVisualContent || attachmentResults.some((result) => result.unsupportedVisualContent),
      canAutoImport: candidates.length > 0 && candidates.every((item) => !item.requiresReview),
    };
  } catch (error) { return { ok: false, error: error.message || '시험 일정을 읽지 못했습니다.' }; }
});
ipcMain.handle('exam-schedule:shared-sync', async (event, payload = {}) => {
  if (!trustedCareerDeskIpc(event)) return { ok: false, error: 'untrusted-sender' };
  try {
    const events = Array.isArray(payload.events) ? payload.events.slice(0, 100).map((item) => ({
      eventKey: item.eventKey, schoolId: item.schoolId, schoolName: item.schoolName, campus: item.campus || '',
      term: item.term, course: item.course, courseCode: item.courseCode || '', section: item.section || '',
      title: item.title || item.course, date: item.date, startTime: item.startTime, location: item.location || '',
      instructor: item.instructor || '', source: {
        url: item.source?.url, title: item.source?.title || '', hash: item.source?.hash,
        fetchedAt: item.source?.fetchedAt, officialHost: item.source?.officialHost || '',
      }, durationMinutes: item.durationMinutes || 60, durationEstimated: item.durationEstimated === true,
          locationNeedsReview: item.requiresReview === true || !item.location,
      locationKnown: item.locationKnown === true, requiresReview: item.requiresReview === true,
      status: item.status || 'official-source',
    })) : [];
    const result = await syncSharedExamCatalog({
      baseUrl: payload.baseUrl, events, schoolId: payload.schoolId,
      campus: payload.campus || '', term: payload.term,
    });
    return { ok: true, ...result };
  } catch (error) { return { ok: false, error: error.message || '학교 일정 공유를 완료하지 못했습니다.' }; }
});
ipcMain.handle('exam-schedule:import', async (event, events = []) => {
  if (!trustedCareerDeskIpc(event)) return { ok: false, error: 'untrusted-sender' };
  if (!Array.isArray(events) || events.length > 200) return { ok: false, error: '시험 일정은 한 번에 200개까지만 가져올 수 있습니다.' };
  try {
    let imported = 0;
    for (const item of events) {
      if (!item || !item.date || !item.startTime || !item.course || !item.source?.url || !item.source?.hash) continue;
      const sourceUrl = new URL(item.source.url);
      const host = sourceUrl.hostname.toLowerCase();
      if (sourceUrl.protocol !== 'https:' || !(host.endsWith('.ac.kr') || host.endsWith('.edu') || host.endsWith('.edu.kr'))) continue;
      await classCalendarService.upsertSchedule({
        id: 'exam-' + String(item.eventKey || item.id || '').slice(0, 64),
        title: String(item.title || item.course).slice(0, 120),
        instructor: String(item.instructor || '').slice(0, 100),
        location: String(item.location || (item.requiresReview ? '고사장 확인 필요' : '')).slice(0, 160),
        startDate: String(item.date),
        startTime: String(item.startTime),
        durationMinutes: Number(item.durationMinutes) || 60,
        recurrence: 'once',
        exceptions: {},
        source: {
          kind: 'official-exam',
          eventKey: item.eventKey,
          schoolId: item.schoolId,
          schoolName: item.schoolName,
          campus: item.campus,
          term: item.term,
          courseCode: item.courseCode,
          section: item.section,
          url: sourceUrl.href,
          hash: item.source.hash,
          fetchedAt: item.source.fetchedAt,
          durationEstimated: item.durationEstimated === true,
        },
      });
      imported += 1;
    }
    return { ok: true, imported };
  } catch (error) { return { ok: false, error: error.message || '시험 일정 가져오기에 실패했습니다.' }; }
});

ipcMain.handle('secom-core:profile-get', () => runSecomCoreRust(['profile-get']));
ipcMain.handle('secom-core:profile-save', (_event, profile) => runSecomCoreRust(['profile-save'], profile || {}));
ipcMain.handle('secom-core:engine-status', () => runSecomCoreRust(['engine-status']));
async function runSecomScanWithOnlyChat(mode) {
  const normalizedMode = mode === 'school_schedule' ? 'school_schedule' : 'scholarship';
  const baseResult = await runSecomCoreRust(['scan-run', '--mode', normalizedMode]);
  if (!baseResult?.ok || !baseResult?.report) return baseResult;
  try {
    const router = getOnlyChatRouter();
    const state = router?.getState?.();
    if (!state?.connected || !state?.selectedProfileId || onlyChatMutationInFlight) return baseResult;
    const profRes = await runSecomCoreRust(['profile-get']).catch(() => null);
    const prof = profRes?.profile || {};
    const keywords = Array.isArray(baseResult.report.searchKeywords) ? baseResult.report.searchKeywords.join(', ') : '';
    const prompt = normalizedMode === 'school_schedule'
      ? `학생 프로필(대학: ${prof.university || "미등록"}, 학과: ${prof.department || "미등록"}, 학년: ${prof.grade || "미등록"})을 기준으로 학사 일정·수업/공강 점검 브리핑과 이번 주 주의사항을 한국어로 3줄 이내로 요약해줘. 키워드: ${keywords}`
      : `학생 프로필(대학: ${prof.university || "미등록"}, 학과: ${prof.department || "미등록"}, 학년: ${prof.grade || "미등록"}, 이수학기: ${prof.completedSemesters || 0}, 진로: ${prof.careerGoals || prof.visionSummary || "미입력"})을 기준으로 맞춤 장학금 점검 포인트와 우선순위를 한국어로 3줄 이내로 요약해줘. 키워드: ${keywords}`;
    const aiRes = await router.complete({
      messages: [
        { role: 'system', content: 'You are Secom Career Desk assistant. Provide concise, practical Korean analysis based only on the given profile and keywords without inventing unverified facts.' },
        { role: 'user', content: prompt },
      ],
    });
    if (aiRes?.text) {
      const diag = router.getEngineDiagnostics();
      baseResult.report.aiAnalysis = String(aiRes.text).trim();
      baseResult.report.onlyChatAnalyzed = true;
      baseResult.report.onlyChatEngine = diag;
      console.info(`[Secom Scan] mode=${normalizedMode} provider=onlychat engine=${diag.mode} endpoint=${diag.endpointUrl || 'none'}`);
    }
  } catch (_) {}
  return baseResult;
}

ipcMain.handle('secom-core:scan-run', (_event, mode) => runSecomScanWithOnlyChat(mode));
ipcMain.handle('secom-core:reports-list', () => runSecomCoreRust(['reports-list']));

const secomCoreSchedulerTimer = setInterval(async () => {
  try {
    const [profRes, repRes] = await Promise.all([
      runSecomCoreRust(['profile-get']),
      runSecomCoreRust(['reports-list'])
    ]);
    const prof = profRes?.profile || {};
    const reports = Array.isArray(repRes?.reports) ? repRes.reports : [];
    const nowSec = Math.floor(Date.now() / 1000);
    const intervalSec = Math.max(1, Number(prof.scheduleIntervalDays) || 14) * 86400;
    const lastScholarship = reports.find((r) => r.mode !== 'school_schedule');
    if (!lastScholarship || (nowSec - Number(lastScholarship.createdAt || 0)) >= intervalSec) {
      await runSecomScanWithOnlyChat('scholarship');
    }
    const dayName = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date().getDay()];
    const checkDays = Array.isArray(prof.weeklySchoolCheckDays) && prof.weeklySchoolCheckDays.length ? prof.weeklySchoolCheckDays : ['Sun', 'Wed'];
    if (checkDays.includes(dayName)) {
      const lastSchedule = reports.find((r) => r.mode === 'school_schedule');
      if (!lastSchedule || (nowSec - Number(lastSchedule.createdAt || 0)) >= 20 * 3600) {
        await runSecomScanWithOnlyChat('school_schedule');
      }
    }
  } catch (_) {}
}, 6 * 60 * 60 * 1000);
if (typeof secomCoreSchedulerTimer.unref === 'function') secomCoreSchedulerTimer.unref();

ipcMain.handle('secom-kit:search-jobs', async (_event, query = '') => {
  const q = String(query || '').trim().slice(0, 80) || '게임';
  const https = require('node:https');
  const url = `https://www.wanted.co.kr/api/v4/jobs?country=kr&query=${encodeURIComponent(q)}&limit=12&job_sort=job.latest_order`;
  return new Promise((resolve) => {
    const req = https.get(url, {
      timeout: 8000,
      headers: {
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
        accept: 'application/json',
      },
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        try {
          const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
          const list = Array.isArray(parsed.data) ? parsed.data : [];
          const jobs = list.map((item) => ({
            id: String(item.id || ''),
            company: String(item.company?.name || '회사명 미상'),
            role: String(item.position || '직무 미상'),
            location: [item.address?.location, item.address?.district].filter(Boolean).join(' ') || '지역 미상',
            experience: item.annual_from != null ? `${item.annual_from}~${item.annual_to || 10}년` : '경력 무관/신입',
            url: item.id ? `https://www.wanted.co.kr/wd/${item.id}` : 'https://www.wanted.co.kr/',
            source: 'Wanted',
          }));
          resolve({ ok: true, query: q, jobs });
        } catch (err) {
          resolve({ ok: false, query: q, jobs: [], error: err?.message || '파싱 오류' });
        }
      });
    });
    req.on('error', (err) => resolve({ ok: false, query: q, jobs: [], error: err?.message || '네트워크 오류' }));
    req.on('timeout', () => { req.destroy(); resolve({ ok: false, query: q, jobs: [], error: '요청 시간 초과' }); });
  });
});

app.on('before-quit', () => {
  classCalendarService?.stop();
  clearInterval(secomCoreSchedulerTimer);
  clearTimeout(liveUpdateRetryTimer);
  liveUpdateRetryTimer = undefined;
  if (pendingGoogleConnection) recordGoogleAuthPhase('interrupted', {error:'Google 로그인 완료 전에 앱이 종료됐습니다.'});
  clearGmailMonitorTimer();
  activeRequest?.abort();
  for (const id of [...pendingAgentChats.keys()]) cancelAgentChat(id, 'app_closing');
  chatgpt?.cancelSignIn();
  agentBridgeServer?.close();
  if (agentBridgeInfoPath) { try { fs.unlinkSync(agentBridgeInfoPath); } catch {} }
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin' && !pendingGoogleConnection && !googleAuthKeepAlive) app.quit(); });




require('./release/update-service.cjs').start({ app, dialog, Menu: require('electron').Menu, blocker: () => getLiveUpdateBlocker({ activeAIRequest: Boolean(activeRequest), pendingAgentChats: pendingAgentChats.size, onlyChatRequestsInFlight, onlyChatMutationInFlight, pendingGoogleConnection: Boolean(pendingGoogleConnection), googleAuthKeepAlive, gmailCheckInFlight, activeAsideTask: Boolean(activeAsideTaskChild) }) });

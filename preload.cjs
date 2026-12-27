const { contextBridge, ipcRenderer } = require('electron');

function safeNotificationText(value, maxLength) {
  return String(value ?? '')
    .replace(/\b(?:Bearer\s+)?(?:ya29\.[A-Za-z0-9_-]{10,}|sk-[A-Za-z0-9_-]{16,}|AIza[A-Za-z0-9_-]{20,})\b/gi, '[숨김]')
    .replace(/\b(access[_ -]?token|refresh[_ -]?token|client[_ -]?secret|password|비밀번호|인증번호|otp|authorization[_ -]?code|oauth[_ -]?code)\b\s*[:=]\s*[^\s,;]+/gi, '$1: [숨김]')
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

contextBridge.exposeInMainWorld('secomDesktop', {
  getState: () => ipcRenderer.invoke('ai:get-state'),
  getGlobal: () => ipcRenderer.invoke('global:get'),
  recordGlobal: (row) => ipcRenderer.invoke('global:record', row),
  addGlobalContact: (contact) => ipcRenderer.invoke('global:contact', contact),
  outreachText: (address, input) => ipcRenderer.invoke('global:outreach', address, input),
  addFeedback: (input) => ipcRenderer.invoke('global:feedback', input),
  unsubscribeGlobal: (email) => ipcRenderer.invoke('global:unsubscribe', email),
  getStories: () => ipcRenderer.invoke('story:get'),
  answerStory: (input) => ipcRenderer.invoke('story:answer', input),
  agreeStory: (id, how) => ipcRenderer.invoke('story:agree', id, how),
  removeStory: (id) => ipcRenderer.invoke('story:remove', id),
  copyStoryDiary: (id) => ipcRenderer.invoke('story:diary', id),
  getSales: () => ipcRenderer.invoke('sales:get'),
  setSalesSender: (sender) => ipcRenderer.invoke('sales:sender', sender),
  addLead: (lead) => ipcRenderer.invoke('sales:add', lead),
  markLead: (id, change) => ipcRenderer.invoke('sales:mark', id, change),
  contactLead: (id, way) => ipcRenderer.invoke('sales:contact', id, way),
  getLocalAnswer: (request) => ipcRenderer.invoke('local-answer:get', request),
  getAppCatalog: () => ipcRenderer.invoke('app-catalog:get'),
  getPromoDrafts: () => ipcRenderer.invoke('app-catalog:drafts'),
  getPromoQueue: () => ipcRenderer.invoke('promo-queue:get'),
  approvePromos: (ids, startAt) => ipcRenderer.invoke('promo-queue:approve', ids, startAt),
  confirmPromo: (id) => ipcRenderer.invoke('promo-queue:confirm', id),
  reportPromo: (id, result) => ipcRenderer.invoke('promo-queue:report', id, result),
  connectChatGPT: () => ipcRenderer.invoke('ai:connect'),
  cancelSignIn: () => ipcRenderer.invoke('ai:cancel-sign-in'),
  disconnectChatGPT: () => ipcRenderer.invoke('ai:disconnect'),
  listModels: () => ipcRenderer.invoke('ai:list-models'),
  askChatGPT: (payload = {}) => ipcRenderer.invoke('ai:ask', {
    ...payload,
    ...(typeof payload.agentChatRequestId === 'string' ? { agentChatRequestId: payload.agentChatRequestId } : {}),
  }),
  getOnlyChatState: () => ipcRenderer.invoke('onlychat:state'),
  connectOnlyChat: (pairCode) => ipcRenderer.invoke('onlychat:connect', String(pairCode || '')),
  refreshOnlyChatProfiles: () => ipcRenderer.invoke('onlychat:refresh-profiles'),
  selectOnlyChatProfile: (profileId) => ipcRenderer.invoke('onlychat:select-profile', String(profileId || '')),
  disconnectOnlyChat: () => ipcRenderer.invoke('onlychat:disconnect'),
  cancelOnlyChatRequests: () => ipcRenderer.invoke('onlychat:cancel-active'),
  notifyUser: ({ title, body } = {}) => ipcRenderer.invoke('notification:show', {
    title: safeNotificationText(title, 80),
    body: safeNotificationText(body, 240),
  }),
  openUsage: () => ipcRenderer.invoke('ai:open-usage'),
  getLocalWorkspaceFolder: () => ipcRenderer.invoke('workspace:get-local-folder'),
  chooseLocalWorkspaceFolder: () => ipcRenderer.invoke('workspace:choose-local-folder'),
  saveLocalDocument: (payload) => ipcRenderer.invoke('workspace:save-local-document', payload),
  chooseCareerFile: () => ipcRenderer.invoke('career-resource:choose-file'),
  chooseCareerFolder: () => ipcRenderer.invoke('career-resource:choose-folder'),
  openCareerResource: (token) => ipcRenderer.invoke('career-resource:open', token),
  importCareerFolder: () => ipcRenderer.invoke('career-library:import-folder'),
  listCareerLibrary: () => ipcRenderer.invoke('career-library:list'),
  openCareerLibraryRoot: () => ipcRenderer.invoke('career-library:open-root'),
  classifyCareerLibrary: (items) => ipcRenderer.invoke('career-library:classify', items),
  readCareerPreviews: (ids) => ipcRenderer.invoke('career-library:read-previews', ids),
  getCareerLibraryContext: (payload) => ipcRenderer.invoke('career-library:get-context', payload),
  shouldLoadCareerLibraryContext: (request) => ipcRenderer.invoke('career-library:should-load-context', request),
  getDriveStatus: () => ipcRenderer.invoke('drive:status'),
  onGoogleStatus: (listener) => {
    const handler = (_event, status) => listener(status);
    ipcRenderer.on('google:status', handler);
    return () => ipcRenderer.removeListener('google:status', handler);
  },
  connectGoogleAccount: (features = {}, userInitiated = false) => ipcRenderer.invoke('google:connect',features,userInitiated === true),
  googleOperation: (operation,payload = {}) => ipcRenderer.invoke('google:operation',operation,payload),
  listSentApplications: () => ipcRenderer.invoke('career:list-sent-applications'),
  disconnectGoogleAccount: () => ipcRenderer.invoke('google:disconnect'),
  connectDrive: (userInitiated = false) => ipcRenderer.invoke('drive:connect',userInitiated === true),
  disconnectDrive: () => ipcRenderer.invoke('drive:disconnect'),
  listDriveDocs: (payload) => ipcRenderer.invoke('drive:list-docs', payload),
  readDriveDoc: (id) => ipcRenderer.invoke('drive:read-doc', id),
  saveDriveDoc: (payload) => ipcRenderer.invoke('drive:save-doc', payload),
  getGmailMonitorStatus: () => ipcRenderer.invoke('gmail:monitor-status'),
  connectGmail: (userInitiated = false) => ipcRenderer.invoke('gmail:connect',userInitiated === true),
  disconnectGmail: () => ipcRenderer.invoke('gmail:disconnect'),
  setGmailMonitor: (payload) => ipcRenderer.invoke('gmail:monitor-set', payload),
  checkGmailMonitor: () => ipcRenderer.invoke('gmail:check-now'),
  onGmailMonitorStatus: (listener) => {
    const handler = (_event, status) => listener(status);
    ipcRenderer.on('gmail:monitor-status', handler);
    return () => ipcRenderer.removeListener('gmail:monitor-status', handler);
  },
  navigateBrowser: (url) => ipcRenderer.invoke('browser:navigate', url),
  openSide3FBrowser: (url) => ipcRenderer.invoke('browser:open-side-3f', url),
  read3FUrl: (url) => ipcRenderer.invoke('browser:read-3f-url', String(url || '')),
  commandBrowser: (command) => ipcRenderer.invoke('browser:command', command),
  getBrowserState: () => ipcRenderer.invoke('browser:state'),
  setBrowserBounds: (bounds) => ipcRenderer.invoke('browser:set-bounds', bounds),
  readBrowserPage: () => ipcRenderer.invoke('browser:read-page'),
  onBrowserState: (listener) => {
    const handler = (_event, state) => listener(state);
    ipcRenderer.on('browser:state', handler);
    return () => ipcRenderer.removeListener('browser:state', handler);
  },
  openAsidePage: (url) => ipcRenderer.invoke('aside:open-page', url),
  checkAsideConnection: () => ipcRenderer.invoke('aside:check-connection'),
  runAsideAgent: (payload) => ipcRenderer.invoke('aside:run', payload),
  cancelAsideAgent: () => ipcRenderer.invoke('aside:cancel-run'),
  listAsideBrowserTabs: () => ipcRenderer.invoke('aside:list-tabs'),
  readAsideActivePage: () => ipcRenderer.invoke('aside:read-active-page'),
  onAgentActivity: (listener) => {
    const handler = (_event, activity) => listener(activity);
    ipcRenderer.on('agent:activity', handler);
    return () => ipcRenderer.removeListener('agent:activity', handler);
  },
  onDelta: (listener) => {
    const handler = (_event, delta) => listener(delta);
    ipcRenderer.on('ai:delta', handler);
    return () => ipcRenderer.removeListener('ai:delta', handler);
  },
  onState: (listener) => {
    const handler = (_event, state) => listener(state);
    ipcRenderer.on('ai:state', handler);
    return () => ipcRenderer.removeListener('ai:state', handler);
  },
  onConnectProgress: (listener) => {
    const handler = (_event, progress) => listener(progress);
    ipcRenderer.on('ai:connect-progress', handler);
    return () => ipcRenderer.removeListener('ai:connect-progress', handler);
  },
  onAgentChatRequest: (listener) => {
    const handler = (_event, request) => listener(request);
    ipcRenderer.on('agent:chat-request', handler);
    return () => ipcRenderer.removeListener('agent:chat-request', handler);
  },
  notifyAgentChatReady: () => ipcRenderer.send('agent:renderer-ready'),
  onAgentChatCancel: (listener) => {
    const handler = (_event, request) => listener(request);
    ipcRenderer.on('agent:chat-cancel', handler);
    return () => ipcRenderer.removeListener('agent:chat-cancel', handler);
  },
  acknowledgeAgentChatRequest: (requestId) => ipcRenderer.send('agent:chat-accepted', String(requestId || '')),
  cancelAgentChatRequest: (requestId) => ipcRenderer.invoke('agent:chat-cancel', String(requestId || '')),
  completeAgentChatRequest: (result) => ipcRenderer.send('agent:chat-result', result),
  getScholarshipProfile: () => ipcRenderer.invoke('secom-core:profile-get'),
  saveScholarshipProfile: (profile) => ipcRenderer.invoke('secom-core:profile-save', profile),
  getSecomEngineStatus: () => ipcRenderer.invoke('secom-core:engine-status'),
  scanOfficialExamNotice: (payload = {}) => ipcRenderer.invoke('exam-schedule:scan', payload),
  syncSharedExamCatalog: (payload = {}) => ipcRenderer.invoke('exam-schedule:shared-sync', payload),
  importOfficialExamSchedules: (events = []) => ipcRenderer.invoke('exam-schedule:import', events),
  getClassCalendar: (range = {}) => ipcRenderer.invoke('class-calendar:get', {
    fromDate: String(range.fromDate || ''),
    toDate: String(range.toDate || ''),
  }),
  saveClassSchedule: (schedule) => ipcRenderer.invoke('class-calendar:save', schedule),
  deleteClassSchedule: (id) => ipcRenderer.invoke('class-calendar:delete', String(id || '')),
  setClassScheduleException: (payload = {}) => ipcRenderer.invoke('class-calendar:exception:set', payload),
  clearClassScheduleException: (payload = {}) => ipcRenderer.invoke('class-calendar:exception:clear', payload),
  runSecomScholarshipScan: (mode) => ipcRenderer.invoke('secom-core:scan-run', mode),
  listSecomScholarshipReports: () => ipcRenderer.invoke('secom-core:reports-list'),
  searchLiveJobs: (query) => ipcRenderer.invoke('secom-kit:search-jobs', String(query || '')),
});

'use strict';
// Cloud backend for the same 15 Secom MCP tools. Reads and writes the user's
// synced data in the store. Actions that only the desktop app can do (show a
// mail draft for review, write a file into the local library folder) become
// commands the desktop picks up the next time it syncs. Nothing here sends mail
// or deletes data.
const crypto = require('node:crypto');
const { STATUSES, TASK_STATUSES } = require('./secom-mcp-core.cjs');
const { prepareAlba } = require('./alba.cjs');
const { createShiftHandlers } = require('./shifts.cjs');
const { createSubmissionHandlers } = require('./submissions.cjs');
const { createPlaceHandlers } = require('./places.cjs');
const { findBenefits } = require('./benefits.cjs');

const APPLIED = ['지원 완료', '접수 확인', '면접', '합격', '불합격'];
const CLOSED = ['합격', '불합격', '포기', '지원 안 함', '지원 실패'];
const FIELDS = { company: 120, role: 160, genre: 60, location: 120, employment: 60, deadline: 10, followup: 10, url: 2000, drive: 2000, notes: 6000, nextAction: 300, workspaceId: 100 };
const PREVIEW_PATTERNS = [
  [/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[이메일]'],
  [/(\+?82[-\s]?)?0?1[016789][-\s]?\d{3,4}[-\s]?\d{4}/g, '[전화번호]'],
  [/\d{6}[-\s]?[1-4]\d{6}/g, '[주민번호]'],
];

const localDate = (timeZone, date = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
const addDays = (iso, days) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
const safeUrl = (value) => {
  if (!value) return '';
  let parsed; try { parsed = new URL(value); } catch { throw new Error('url은 https:// 로 시작하는 주소여야 합니다.'); }
  if (!['https:', 'http:'].includes(parsed.protocol)) throw new Error('url은 http(s) 주소만 저장할 수 있습니다.');
  return parsed.href;
};
const mask = (text) => PREVIEW_PATTERNS.reduce((t, [re, rep]) => t.replace(re, rep), String(text || ''));
const summary = (x) => ({ id: x.id, company: x.company || '', role: x.role || '', genre: x.genre || '', status: x.status || '', deadline: x.deadline || '', followup: x.followup || '', nextAction: x.nextAction || '', workspaceId: x.workspaceId || '', url: x.url || '' });

function createCloudBackend(store, userId, { actor = 'Claude (세콤 클라우드 MCP)' } = {}) {
  const user = () => store.getUser(userId);
  const today = () => localDate(user().timeZone);
  const apps = () => store.list(userId, 'application').map((r) => ({ ...r.data, id: r.id }));
  const workspaces = () => store.list(userId, 'workspace').map((r) => ({ ...r.data, id: r.id }));
  const findApp = (id) => {
    const rec = store.get(userId, 'application', id);
    if (!rec) throw new Error(`id가 ${id}인 지원 기록을 찾지 못했습니다.`);
    return { ...rec.data, id: rec.id };
  };
  const findTask = (id) => {
    const rec = store.get(userId, 'task', id);
    if (!rec) throw new Error(`id가 ${id}인 작업을 찾지 못했습니다.`);
    return { ...rec.data, id: rec.id };
  };

  const handlers = {
    secom_status() {
      const items = apps();
      const byStatus = {};
      for (const x of items) byStatus[x.status || '미정'] = (byStatus[x.status || '미정'] || 0) + 1;
      const u = user();
      return {
        source: 'cloud', applications: items.length, byStatus, tasks: store.list(userId, 'task').length,
        workspaces: workspaces().length, library: store.list(userId, 'library').length, today: today(),
        lastDesktopSync: u.lastDesktopSync || null, pendingDesktopCommands: store.listCommands(userId).length,
      };
    },
    list_applications({ status, query, workspaceId, limit = 50 } = {}) {
      const q = String(query || '').trim().toLowerCase();
      const all = apps().filter((x) => (!status || x.status === status) && (!workspaceId || x.workspaceId === workspaceId)
        && (!q || [x.company, x.role, x.genre, x.notes, x.nextAction, x.location].some((v) => String(v || '').toLowerCase().includes(q))));
      return { total: all.length, items: all.slice(0, limit).map(summary) };
    },
    get_application({ id }) { return { item: findApp(id) }; },
    upsert_application(args = {}) {
      const now = new Date().toISOString();
      const clean = {};
      for (const [key, max] of Object.entries(FIELDS)) {
        if (args[key] === undefined) continue;
        const value = String(args[key]).trim();
        if (value.length > max) throw new Error(`${key}는 ${max}자 이하로 적어 주세요.`);
        clean[key] = value;
      }
      for (const key of ['deadline', 'followup']) if (clean[key] && !isDate(clean[key])) throw new Error(`${key}는 YYYY-MM-DD 형식이어야 합니다.`);
      if (clean.url !== undefined) clean.url = safeUrl(clean.url);
      if (clean.drive !== undefined) clean.drive = safeUrl(clean.drive);
      if (args.status !== undefined && args.status !== '' && !STATUSES.includes(args.status)) throw new Error('알 수 없는 상태입니다.');
      if (args.status) clean.status = args.status;
      if (clean.workspaceId && !workspaces().some((w) => w.id === clean.workspaceId)) throw new Error('없는 워크스페이스 id입니다. list_workspaces로 확인하세요.');
      const note = args.appendNote ? String(args.appendNote).trim().slice(0, 500) : '';
      let item;
      if (args.id) {
        item = findApp(args.id);
        const prev = item.status;
        Object.assign(item, clean);
        if (clean.status && clean.status !== prev && APPLIED.includes(clean.status)) item.appliedAt = now;
      } else {
        if (!clean.company || !clean.role) throw new Error('새 기록에는 company와 role이 필요합니다.');
        item = { id: crypto.randomUUID(), workspaceId: '', company: '', role: '', genre: '', status: '관심', location: '', employment: '', deadline: '', followup: '', url: '', drive: '', notes: '', nextAction: '', ...clean, createdAt: now, appliedAt: '' };
        if (APPLIED.includes(item.status)) item.appliedAt = now;
      }
      if (note) item.notes = `${item.notes ? `${item.notes}\n` : ''}${today()} · ${note}`;
      item.updatedAt = now;
      item.updatedBy = actor;
      const { id, ...data } = item;
      store.put(userId, 'application', id, data, actor);
      return { created: !args.id, item };
    },
    find_benefits(args) { return findBenefits(args); },
    prepare_alba_application(args) {
      const result = prepareAlba(args);
      if (!args.save) return { ...result, saved: false };
      const when = `${result.days.join('·')} ${result.start && result.end ? `${result.start}~${result.end}` : ''}`.trim();
      const { item } = handlers.upsert_application({
        company: args.company, role: args.role || '아르바이트', genre: '알바', url: args.url || '', status: '지원 준비',
        nextAction: '지원 문장 직접 보내기',
        notes: [when, result.pay ? `시급 ${result.pay}원` : '', String(args.listing)].filter(Boolean).join('\n').slice(0, 6000),
      });
      return { ...result, saved: true, applicationId: item.id };
    },
    list_schedule({ days = 30, includeOverdue = true, includeClosed = false } = {}) {
      const t = today(); const end = addDays(t, days); const events = [];
      for (const x of apps()) {
        if (!includeClosed && CLOSED.includes(x.status)) continue;
        for (const [kind, label] of [['deadline', '마감'], ['followup', '다음 확인']]) {
          const date = String(x[kind] || '');
          if (!isDate(date)) continue;
          const overdue = date < t;
          if ((overdue && !includeOverdue) || date > end) continue;
          events.push({ date, kind, label, overdue, applicationId: x.id, company: x.company || '', role: x.role || '', status: x.status || '', nextAction: x.nextAction || '' });
        }
      }
      events.sort((a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind));
      return { today: t, until: end, events };
    },
    list_workspaces() {
      const items = apps();
      return { workspaces: workspaces().map((w) => ({ id: w.id, name: w.name || '', field: w.field || '', roles: w.roles || [], keywords: w.keywords || [], applications: items.filter((x) => x.workspaceId === w.id).length })) };
    },
    get_profile() {
      const text = (store.get(userId, 'profile', 'main') || { data: { text: '' } }).data.text || '';
      return { text, chars: text.length };
    },
    append_profile_note({ text }) {
      const addition = String(text || '').trim();
      if (!addition) throw new Error('덧붙일 내용이 비어 있습니다.');
      if (addition.length > 1000) throw new Error('한 번에 1000자까지 덧붙일 수 있습니다.');
      const current = handlers.get_profile().text.trim();
      const next = `${current}${current ? '\n\n' : ''}${today()} Claude가 사용자 요청으로 추가: ${addition}`;
      if (next.length > 6000) throw new Error('프로필이 6000자를 넘게 됩니다. 세콤에서 직접 정리해 주세요.');
      store.put(userId, 'profile', 'main', { text: next }, actor);
      return { chars: next.length, appended: addition };
    },
    list_tasks({ status } = {}) {
      return { tasks: store.list(userId, 'task').map((r) => ({ ...r.data, id: r.id })).filter((t) => !status || t.status === status) };
    },
    add_task({ title, type = '문서 작업', note }) {
      const name = String(title).trim();
      if (!name || name.length > 180) throw new Error('작업 이름은 1~180자여야 합니다.');
      const now = new Date().toISOString();
      const id = `task_${crypto.randomUUID()}`;
      const task = { title: name, type: String(type).slice(0, 60), status: '대기', log: note ? [{ at: now, note: String(note).slice(0, 500), by: actor }] : [], createdAt: now, updatedAt: now };
      store.put(userId, 'task', id, task, actor);
      return { task: { ...task, id } };
    },
    update_task({ id, status, note }) {
      const task = findTask(id);
      if (status && !TASK_STATUSES.includes(status)) throw new Error('알 수 없는 작업 상태입니다.');
      const now = new Date().toISOString();
      if (status) task.status = status;
      if (note) task.log = [...(task.log || []), { at: now, note: String(note).slice(0, 500), by: actor }].slice(-100);
      task.updatedAt = now;
      const { id: _id, ...data } = task;
      store.put(userId, 'task', id, data, actor);
      return { task };
    },
    list_library({ category, query, limit = 100 } = {}) {
      const q = String(query || '').trim().toLowerCase();
      const items = store.list(userId, 'library').map((r) => ({ id: r.id, name: r.data.name || '', category: r.data.category || '', summary: r.data.summary || '', tags: r.data.tags || [], source: r.data.source || 'desktop', updatedAt: r.updatedAt }))
        .filter((x) => (!category || x.category === category) && (!q || [x.name, x.summary, ...(x.tags || [])].some((v) => String(v).toLowerCase().includes(q))));
      return { total: items.length, items: items.slice(0, limit) };
    },
    read_library_item({ id, maxChars = 12000 }) {
      const rec = store.get(userId, 'library', id);
      if (!rec) throw new Error(`id가 ${id}인 자료를 찾지 못했습니다.`);
      const preview = mask(rec.data.preview || '');
      return { id, name: rec.data.name || '', category: rec.data.category || '', preview: preview.slice(0, maxChars), truncated: preview.length > maxChars };
    },
    save_library_document({ name, content, category = '' }) {
      const base = String(name).trim().replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').slice(0, 80);
      if (!base) throw new Error('파일 이름이 비어 있습니다.');
      if (String(content).length > 200000) throw new Error('문서는 200,000자까지 저장할 수 있습니다.');
      const taken = new Set(store.list(userId, 'library').map((r) => r.data.name));
      let fileName = `${base}.md`; let n = 2;
      while (taken.has(fileName)) fileName = `${base} (${n++}).md`;
      const id = `lib_${crypto.randomUUID()}`;
      const now = new Date().toISOString();
      store.put(userId, 'library', id, { name: fileName, category: String(category).slice(0, 60), summary: String(content).slice(0, 200), tags: [], preview: String(content), source: 'claude', createdAt: now }, actor);
      const command = store.enqueueCommand(userId, 'save_library_file', { libraryId: id, fileName, category, content: String(content) });
      return { id, fileName, savedInCloud: true, desktopFile: 'pending', commandId: command.id };
    },
    open_mail_draft_for_review({ to, subject, text, applicationId }) {
      const address = String(to || '').trim();
      if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(address)) throw new Error('받는 사람은 이메일 주소 한 개여야 합니다.');
      if (String(subject).length > 300 || String(text).length > 50000) throw new Error('제목이나 본문이 너무 깁니다.');
      if (applicationId) findApp(applicationId);
      const command = store.enqueueCommand(userId, 'open_mail_draft', { to: address, subject: String(subject), text: String(text), applicationId: applicationId || '' });
      return { queued: true, sent: false, commandId: command.id, note: '세콤 데스크톱이 다음에 동기화할 때 검토 화면에 초안이 뜹니다. 사용자가 직접 "보내기"를 눌러야 발송됩니다.' };
    },
  };

  Object.assign(handlers, createShiftHandlers(store, userId, today, actor), createPlaceHandlers());
  Object.assign(handlers, createSubmissionHandlers(store, userId, actor));

  return {
    tools: Object.keys(handlers),
    async callTool(name, args) {
      const handler = handlers[name];
      if (!handler) throw new Error(`클라우드에서 지원하지 않는 도구: ${name}`);
      return handler(args || {});
    },
  };
}

module.exports = { createCloudBackend, localDate };

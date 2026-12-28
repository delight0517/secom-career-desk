// Secom MCP renderer bridge. The main process calls window.secomControl.call()
// through webContents.executeJavaScript, so every change goes through the same
// in-memory state, save and render paths as the app's own buttons.
(() => {
  const STATUSES = ['관심', '검토 중', '지원 준비', '지원 완료', '접수 확인', '면접', '합격', '불합격', '포기', '지원 안 함', '지원 실패'];
  const APPLIED = ['지원 완료', '접수 확인', '면접', '합격', '불합격'];
  const CLOSED = ['합격', '불합격', '포기', '지원 안 함', '지원 실패'];
  const PROFILE_KEY = 'secom-career-profile-v1';
  const FIELDS = { company: 120, role: 160, genre: 60, location: 120, employment: 60, deadline: 10, followup: 10, url: 2000, drive: 2000, notes: 6000, nextAction: 300, workspaceId: 100 };

  const tracker = () => {
    const control = window.secomTrackerControl;
    if (!control) throw new Error('세콤 지원 보드가 아직 준비되지 않았습니다. 잠시 뒤 다시 시도하세요.');
    return control;
  };
  const tasksControl = () => {
    const control = window.secomTaskQueueControl;
    if (!control) throw new Error('세콤 작업 큐가 아직 준비되지 않았습니다.');
    return control;
  };
  const localDate = (date = new Date()) => {
    const pad = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  };
  const addDays = (iso, days) => { const d = new Date(`${iso}T00:00:00`); d.setDate(d.getDate() + days); return localDate(d); };
  const isDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(new Date(`${value}T00:00:00`).getTime());
  const safeUrl = (value) => {
    if (!value) return '';
    let parsed; try { parsed = new URL(value); } catch { throw new Error('url은 https:// 로 시작하는 주소여야 합니다.'); }
    if (!['https:', 'http:'].includes(parsed.protocol)) throw new Error('url은 http(s) 주소만 저장할 수 있습니다.');
    return parsed.href;
  };
  const summary = (item) => ({ id: item.id, company: item.company || '', role: item.role || '', genre: item.genre || '', status: item.status || '', deadline: item.deadline || '', followup: item.followup || '', nextAction: item.nextAction || '', workspaceId: item.workspaceId || '', url: item.url || '' });
  const find = (id) => {
    const item = tracker().getItems().find((x) => x.id === id);
    if (!item) throw new Error(`id가 ${id}인 지원 기록을 찾지 못했습니다.`);
    return item;
  };

  const handlers = {
    secom_status() {
      const items = tracker().getItems();
      const byStatus = {};
      for (const item of items) byStatus[item.status || '미정'] = (byStatus[item.status || '미정'] || 0) + 1;
      let taskCount = null; try { taskCount = tasksControl().list().length; } catch {}
      return { applications: items.length, byStatus, tasks: taskCount, workspaces: (tracker().getWorkspaces() || []).length, today: localDate() };
    },
    list_applications({ status, query, workspaceId, limit = 50 } = {}) {
      const q = String(query || '').trim().toLowerCase();
      const all = tracker().getItems().filter((x) => (!status || x.status === status) && (!workspaceId || x.workspaceId === workspaceId) && (!q || [x.company, x.role, x.genre, x.notes, x.nextAction, x.location].some((v) => String(v || '').toLowerCase().includes(q))));
      return { total: all.length, items: all.slice(0, limit).map(summary) };
    },
    get_application({ id }) { return { item: { ...find(id) } }; },
    upsert_application(args = {}) {
      const control = tracker();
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
      if (clean.workspaceId && !(control.getWorkspaces() || []).some((w) => w.id === clean.workspaceId)) throw new Error('없는 워크스페이스 id입니다. list_workspaces로 확인하세요.');
      const note = args.appendNote ? String(args.appendNote).trim().slice(0, 500) : '';
      const items = control.getItems();
      let item;
      if (args.id) {
        item = find(args.id);
        const prevStatus = item.status;
        Object.assign(item, clean);
        if (clean.status && clean.status !== prevStatus && APPLIED.includes(clean.status)) item.appliedAt = now;
      } else {
        if (!clean.company || !clean.role) throw new Error('새 기록에는 company와 role이 필요합니다.');
        item = { id: crypto.randomUUID(), workspaceId: '', company: '', role: '', genre: '', status: '관심', location: '', employment: '', deadline: '', followup: '', url: '', drive: '', notes: '', nextAction: '', ...clean, createdAt: now, appliedAt: '' };
        if (APPLIED.includes(item.status)) item.appliedAt = now;
        items.unshift(item);
      }
      if (note) item.notes = `${item.notes ? `${item.notes}\n` : ''}${localDate()} · ${note}`;
      item.updatedAt = now;
      item.updatedBy = 'Claude (세콤 MCP)';
      control.saveAndRender();
      return { created: !args.id, item: { ...item } };
    },
    list_schedule({ days = 30, includeOverdue = true, includeClosed = false } = {}) {
      const today = localDate();
      const end = addDays(today, days);
      const events = [];
      for (const item of tracker().getItems()) {
        if (!includeClosed && CLOSED.includes(item.status)) continue;
        for (const [kind, label] of [['deadline', '마감'], ['followup', '다음 확인']]) {
          const date = item[kind];
          if (!isDate(String(date || ''))) continue;
          const overdue = date < today;
          if ((overdue && !includeOverdue) || date > end) continue;
          events.push({ date, kind, label, overdue, applicationId: item.id, company: item.company || '', role: item.role || '', status: item.status || '', nextAction: item.nextAction || '' });
        }
      }
      events.sort((a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind));
      return { today, until: end, events };
    },
    list_workspaces() {
      const items = tracker().getItems();
      return { workspaces: (tracker().getWorkspaces() || []).map((w) => ({ id: w.id, name: w.name || '', field: w.field || '', roles: w.roles || [], keywords: w.keywords || [], applications: items.filter((x) => x.workspaceId === w.id).length })) };
    },
    get_profile() {
      const editor = document.getElementById('careerProfileText');
      const text = (editor && editor.value) || localStorage.getItem(PROFILE_KEY) || '';
      return { text, chars: text.length };
    },
    append_profile_note({ text }) {
      const addition = String(text || '').trim();
      if (!addition) throw new Error('덧붙일 내용이 비어 있습니다.');
      if (addition.length > 1000) throw new Error('한 번에 1000자까지 덧붙일 수 있습니다.');
      const editor = document.getElementById('careerProfileText');
      const current = ((editor && editor.value) || localStorage.getItem(PROFILE_KEY) || '').trim();
      const next = `${current}${current ? '\n\n' : ''}${localDate()} Claude가 사용자 요청으로 추가: ${addition}`;
      if (next.length > 6000) throw new Error('프로필이 6000자를 넘게 됩니다. 세콤에서 직접 정리해 주세요.');
      localStorage.setItem(PROFILE_KEY, next);
      if (editor) editor.value = next;
      const status = document.getElementById('careerProfileStatus');
      if (status) status.textContent = `Claude가 내용을 덧붙임 · ${new Date().toLocaleString()}`;
      return { chars: next.length, appended: addition };
    },
    list_tasks({ status } = {}) {
      const tasks = tasksControl().list().filter((t) => !status || t.status === status);
      return { tasks };
    },
    add_task({ title, type, note }) { return { task: tasksControl().add({ title, type, note }) }; },
    update_task({ id, status, note }) { return { task: tasksControl().update({ id, status, note }) }; },
    open_mail_draft_for_review({ to, subject, text, applicationId }) {
      const address = String(to || '').trim();
      if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(address)) throw new Error('받는 사람은 이메일 주소 한 개여야 합니다.');
      if (String(subject).length > 300 || String(text).length > 50000) throw new Error('제목이나 본문이 너무 깁니다.');
      if (applicationId) find(applicationId);
      if (typeof window.secomReviewGoogleAction !== 'function') throw new Error('세콤의 메일 화면이 준비되지 않았습니다. Google 계정 연결을 확인하세요.');
      const host = document.getElementById('workspaceProposal');
      if (!host) throw new Error('세콤의 검토 영역을 찾지 못했습니다.');
      window.secomReviewGoogleAction({ type: 'mail_draft', to: address, subject: String(subject), text: String(text), applicationId: applicationId || '' }, '메일 초안 검토');
      const chatTab = document.querySelector('[data-view="chat"]');
      if (chatTab) chatTab.click();
      host.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return { shown: true, sent: false, note: '세콤 화면에 메일 작성 칸을 채웠습니다. 사용자가 확인한 뒤 "초안 저장·첨부 미리보기"와 "보내기"를 직접 눌러야 발송됩니다.' };
    },
  };

  window.secomControl = {
    version: 1,
    tools: Object.keys(handlers),
    async call(name, args) {
      const handler = handlers[name];
      if (!handler) return { ok: false, error: `renderer does not handle ${name}` };
      try { return { ok: true, value: await handler(args || {}) }; }
      catch (error) { return { ok: false, error: (error && error.message) || String(error) }; }
    },
  };
})();

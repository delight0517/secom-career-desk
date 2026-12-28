(() => {
  const KEY = 'secom-task-queue-v1';
  const root = document.querySelector('.workspacePanel');
  if (!root) return;
  root.insertAdjacentHTML('afterend', `<section class="panel taskQueue" aria-label="작업 큐">
    <div class="taskQueueHead"><div><h2>내 작업 큐</h2><div class="workspaceMeta">문서 작성·로컬 작업을 기록하고 직접 상태를 관리합니다. 실행 버튼은 작업을 진행 중으로 표시하며, 외부 전송이나 파일 변경은 별도로 확인해야 합니다.</div></div><button id="addQueuedTask" class="primary">작업 추가</button></div>
    <div class="taskQueueComposer"><input id="queuedTaskTitle" maxlength="180" placeholder="예: 포트폴리오 소개 문서 초안 만들기"><select id="queuedTaskType"><option>문서 작업</option><option>로컬 파일 작업</option><option>Google Docs 검토</option><option>조사·정리</option></select></div>
    <div id="taskQueueList" class="taskQueueList" aria-live="polite"></div>
  </section>`);
  const style = document.createElement('style');
  style.textContent = '.taskQueue{margin:14px 0}.taskQueueHead{display:flex;justify-content:space-between;gap:12px;align-items:flex-start}.taskQueueHead h2{font-size:16px;margin:0}.taskQueueComposer{display:grid;grid-template-columns:1fr 190px;gap:8px;margin-top:12px}.taskQueueList{display:grid;gap:8px;margin-top:12px}.queueTask{padding:10px;border:1px solid #dce5f0;border-radius:10px;background:#fbfdff}.queueTaskTop{display:flex;justify-content:space-between;gap:10px}.queueTaskTitle{font-weight:650}.queueTaskMeta,.queueTaskLog{font-size:11px;color:#62748c;margin-top:4px}.queueTaskLog{white-space:pre-wrap}.queueTaskActions{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}.queueTaskActions button{padding:5px 8px;font-size:11px}@media(max-width:600px){.taskQueueHead{align-items:stretch;flex-direction:column}.taskQueueComposer{grid-template-columns:1fr}}';
  document.head.append(style);
  const list = document.getElementById('taskQueueList');
  let tasks = [];
  try { const parsed = JSON.parse(localStorage.getItem(KEY) || '[]'); tasks = Array.isArray(parsed) ? parsed.filter(t => t && typeof t.id === 'string' && typeof t.title === 'string') : []; } catch {}
  const persist = () => localStorage.setItem(KEY, JSON.stringify(tasks.slice(0, 100)));
  const esc = (value) => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const render = () => {
    if (!tasks.length) { list.innerHTML = '<div class="empty">아직 등록된 작업이 없습니다.</div>'; return; }
    list.innerHTML = tasks.map(t => `<article class="queueTask"><div class="queueTaskTop"><div><div class="queueTaskTitle">${esc(t.title)}</div><div class="queueTaskMeta">${esc(t.type)} · ${esc(t.status)} · 생성 ${new Date(t.createdAt).toLocaleString()}</div></div><button data-action="delete" data-id="${esc(t.id)}" aria-label="작업 삭제">삭제</button></div>${t.log ? `<div class="queueTaskLog">최근 기록: ${esc(t.log)}</div>` : ''}<div class="queueTaskActions">${t.status === '대기' || t.status === '일시 중지' ? `<button data-action="start" data-id="${esc(t.id)}">${t.status === '대기' ? '진행 시작' : '다시 시작'}</button>` : ''}${t.status === '진행 중' ? `<button data-action="pause" data-id="${esc(t.id)}">일시 중지</button><button data-action="done" data-id="${esc(t.id)}">완료</button>` : ''}${t.status !== '취소' && t.status !== '완료' ? `<button data-action="cancel" data-id="${esc(t.id)}">취소</button>` : ''}<button data-action="note" data-id="${esc(t.id)}">기록 추가</button></div></article>`).join('');
  };
  document.getElementById('addQueuedTask').onclick = () => {
    const title = document.getElementById('queuedTaskTitle').value.trim();
    if (!title) { document.getElementById('queuedTaskTitle').focus(); return; }
    tasks.unshift({ id: crypto.randomUUID(), title, type: document.getElementById('queuedTaskType').value, status: '대기', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), log: '작업을 큐에 등록했습니다.' });
    document.getElementById('queuedTaskTitle').value = ''; persist(); render();
  };
  document.getElementById('queuedTaskTitle').addEventListener('keydown', e => { if (!e.isComposing && e.keyCode !== 229 && e.key === 'Enter') document.getElementById('addQueuedTask').click(); });
  list.onclick = (event) => {
    const button = event.target.closest('button[data-action]'); if (!button) return;
    const index = tasks.findIndex(t => t.id === button.dataset.id); if (index < 0) return;
    const task = tasks[index], action = button.dataset.action;
    if (action === 'delete') tasks.splice(index, 1);
    else {
      const status = {start:'진행 중', pause:'일시 중지', done:'완료', cancel:'취소'}[action];
      const log = action === 'note' ? prompt('작업 기록을 입력하세요.') : `${new Date().toLocaleString()} · 상태를 ${status}로 변경`;
      if (action === 'note' && !String(log || '').trim()) return;
      if (status) task.status = status;
      task.updatedAt = new Date().toISOString();
      task.log = action === 'note' ? `${new Date().toLocaleString()} · ${String(log).trim().slice(0, 400)}` : log;
    }
    persist(); render();
  };
  /* SECOM_MCP_CONTROL_BEGIN */
  const typeOptions = () => [...document.querySelectorAll("#queuedTaskType option")].map(o => o.value || o.textContent);
  const statusList = ["대기", "진행 중", "일시 중지", "완료", "취소"];
  window.secomTaskQueueControl = {
    list: () => tasks.map(t => ({ ...t })),
    add: ({ title, type, note } = {}) => {
      const clean = String(title || "").trim().slice(0, 180);
      if (!clean) throw new Error("작업 이름이 비어 있습니다.");
      const types = typeOptions();
      const kind = type && types.includes(type) ? type : (types[0] || "문서 작업");
      const now = new Date().toISOString();
      const task = { id: crypto.randomUUID(), title: clean, type: kind, status: "대기", createdAt: now, updatedAt: now, log: note ? `${new Date().toLocaleString()} · ${String(note).trim().slice(0, 400)}` : "Claude가 작업을 큐에 등록했습니다." };
      tasks.unshift(task); persist(); render();
      return { ...task };
    },
    update: ({ id, status, note } = {}) => {
      const task = tasks.find(t => t.id === id);
      if (!task) throw new Error("작업을 찾지 못했습니다.");
      if (status && !statusList.includes(status)) throw new Error("알 수 없는 작업 상태입니다.");
      if (!status && !String(note || "").trim()) throw new Error("status나 note 중 하나는 필요합니다.");
      if (status) task.status = status;
      task.updatedAt = new Date().toISOString();
      task.log = note ? `${new Date().toLocaleString()} · ${String(note).trim().slice(0, 400)}` : `${new Date().toLocaleString()} · Claude가 상태를 ${status}로 변경`;
      persist(); render();
      return { ...task };
    },
  };
  /* SECOM_MCP_CONTROL_END */
  render();
})();

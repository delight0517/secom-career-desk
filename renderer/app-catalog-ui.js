(() => {
  const actions = document.querySelector('.head .actions');
  if (!actions || !window.secomDesktop?.getAppCatalog) return;
  const el = (tag, className, content) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (content) node.textContent = content;
    return node;
  };
  const style = el('style', '', '.appCatalog{width:min(760px,92vw);max-height:86vh;border:1px solid #dce5f0;border-radius:14px;padding:18px;color:#26364a}.appCatalog input{width:100%;margin:10px 0}.appCatalogList{display:grid;gap:8px;max-height:56vh;overflow:auto}.appCatalogItem{border:1px solid #dce5f0;border-radius:10px;padding:10px;background:#fbfdff}.appCatalogBlocked:not(:empty){border:1px solid #e8b4a8;background:#fff5f2;border-radius:10px;padding:10px;margin-top:10px;max-height:20vh;overflow:auto}.appCatalogMeta{font-size:11px;color:#62748c;margin-top:4px}');
  document.head.append(style);
  const dialog = el('dialog', 'appCatalog');
  const title = el('h2', '', '내 앱 목록');
  const status = el('div', 'appCatalogMeta');
  const search = el('input', 'field');
  search.type = 'search';
  search.placeholder = '이름·기술·저장소 검색';
  const blockedBox = el('div', 'appCatalogBlocked');
  const list = el('div', 'appCatalogList');
  const close = el('button', '', '닫기');
  close.onclick = () => dialog.close();
  let queue = [];
  const passed = (d) => d.state === '승인 대기' && !d.issues?.length;
  const pickPassed = el('button', '', '검수 통과한 글 모두 선택');
  const draftsBox = el('details', 'appCatalogItem');
  const draftsTitle = el('summary', '', '작업 대기열');
  const startAt = el('input', 'field');
  startAt.type = 'datetime-local';
  const approve = el('button', '', '선택한 글 승인·예약 (3시간 간격)');
  const draftsList = el('div', 'appCatalogList');
  draftsBox.append(draftsTitle, el('div', 'appCatalogMeta', '승인한 문안 그대로만 차례가 와요. 시간이 되면 복사하고 사이트를 열어요. 등록은 직접 눌러요.'), startAt, pickPassed, approve, draftsList);
  const chosen = new Set();
  const action = (label, run) => { const b = el('button', '', label); b.onclick = run; return b; };
  const renderQueue = (items = []) => {
    queue = items;
    const open = items.filter((i) => i.state !== '올림');
    const count = (level) => open.filter((i) => i.issues?.some((r) => r.level === level)).length;
    draftsTitle.textContent = `작업 대기열 ${open.length}개 · 반려 ${count('block')} · 확인 필요 ${count('hold')}`;
    draftsList.replaceChildren(...items.map((d) => {
      const item = el('article', 'appCatalogItem');
      const head = el('label');
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = chosen.has(d.id);
      if (d.issues?.length) chosen.delete(d.id);
      box.checked = chosen.has(d.id);
      box.disabled = d.state === '올림' || d.state === '올릴 차례' || Boolean(d.issues?.length);
      box.onchange = () => (box.checked ? chosen.add(d.id) : chosen.delete(d.id));
      head.append(box, el('strong', '', ` ${({ post: '글', reply: '답글', mail: '메일', site: '사이트' })[d.kind] || '글'} · ${d.app} · ${d.kind === 'post' ? d.channel : d.target} · ${d.state}`));
      const body = el('div', '', d.text);
      body.style.whiteSpace = 'pre-wrap';
      item.append(head, body);
      if (d.subject) item.insertBefore(el('div', 'appCatalogMeta', `제목: ${d.subject}`), body);
      if (d.at && d.state === '예약') item.append(el('div', 'appCatalogMeta', new Date(d.at).toLocaleString('ko-KR')));
      if (d.reason) item.append(el('div', 'appCatalogMeta', `막힌 이유: ${d.reason}`));
      (d.issues || []).forEach((r) => item.append(el('div', 'appCatalogMeta', `${r.level === 'block' ? '반려' : '확인 필요'}: ${r.reason}`)));
      if (d.issues?.length && d.issues.every((r) => r.level === 'hold')) {
        item.append(action('화면·링크를 확인했어요', async () => renderQueue(await window.secomDesktop.confirmPromo(d.id))));
      }
      if (d.url) item.append(el('div', 'appCatalogMeta', `올린 주소: ${d.url}`));
      if (d.reaction) item.append(el('div', 'appCatalogMeta', `반응: ${d.reaction}`));
      if (d.state === '올릴 차례' || d.state === '올림') {
        const input = el('input', 'field');
        input.placeholder = d.state === '올림' ? '반응 (예: 댓글 2, 문의 1)' : '올린 주소(메일은 보냄) 또는 막힌 이유';
        item.append(input, action('기록', async () => {
          const value = input.value.trim();
          if (!value) return;
          const result = d.state === '올림' ? { reaction: value } : (value.startsWith('https://') || value === '보냄' ? { url: value } : { reason: value });
          renderQueue(await window.secomDesktop.reportPromo(d.id, result));
        }));
      }
      return item;
    }));
  };
  pickPassed.onclick = () => {
    queue.filter(passed).forEach((d) => chosen.add(d.id));
    renderQueue(queue);
  };
  approve.onclick = async () => {
    if (!chosen.size) return;
    const items = await window.secomDesktop.approvePromos([...chosen], startAt.value ? new Date(startAt.value).toISOString() : '');
    chosen.clear();
    renderQueue(items);
  };
  dialog.append(title, status, blockedBox, draftsBox, search, list, close);
  document.body.append(dialog);

  let apps = [];
  const render = () => {
    const query = search.value.trim().toLowerCase();
    list.replaceChildren(...apps.filter((app) => !query || JSON.stringify(app).toLowerCase().includes(query)).map((app) => {
      const item = el('article', 'appCatalogItem');
      item.append(el('strong', '', `${app.priority ? `${app.priority}. ` : ''}${app.name}`));
      item.append(el('div', 'appCatalogMeta', [app.kind, app.status, app.visibility].filter(Boolean).join(' · ')));
      if (app.summary) item.append(el('div', '', app.summary));
      if (app.monetization) item.append(el('div', 'appCatalogMeta', `수익: ${app.monetization}`));
      if (app.nextAction) item.append(el('div', 'appCatalogMeta', `다음: ${app.nextAction}`));
      if (app.reusable.length) item.append(el('div', 'appCatalogMeta', `재사용 기술: ${app.reusable.join(', ')}`));
      const m = app.metric;
      if (m) {
        const numbers = [['노출', m.exposure], ['문의', m.inquiries], ['결제', m.payments], ['매출(원)', m.revenueKrw]]
          .filter(([, value]) => value !== null).map(([label, value]) => `${label} ${value.toLocaleString('ko-KR')}`).join(' · ');
        item.append(el('div', 'appCatalogMeta', `결과 ${m.date}: ${numbers}${m.note ? ` · ${m.note}` : ''}`));
      }
      return item;
    }));
  };
  const renderBlocked = (blocked = []) => {
    blockedBox.replaceChildren(...(blocked.length ? [el('strong', '', `막힌 일 ${blocked.length}개`), ...blocked.map((b) => el('div', '',
      `${b.app}: ${b.what}${b.days ? ` (${b.days}일째)` : ''}${b.nextAction ? ` → ${b.nextAction}` : ''}`))] : []));
  };
  search.addEventListener('input', render);

  const open = el('button', '', '🗂 내 앱');
  open.onclick = async () => {
    status.textContent = '읽는 중…';
    dialog.showModal();
    const result = await window.secomDesktop.getAppCatalog();
    apps = result.apps;
    status.textContent = result.ok ? `${apps.length}개 · Moasis 목록 · ${result.path}` : `${result.error} (${result.path})`;
    renderBlocked(result.blocked);
    renderQueue(await window.secomDesktop.getPromoQueue?.() || []);
    render();
  };
  actions.prepend(open);
})();

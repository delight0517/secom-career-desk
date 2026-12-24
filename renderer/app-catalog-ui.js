(() => {
  const actions = document.querySelector('.head .actions');
  if (!actions || !window.secomDesktop?.getAppCatalog) return;
  const el = (tag, className, content) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (content) node.textContent = content;
    return node;
  };
  const style = el('style', '', '.appCatalog{width:min(760px,92vw);max-height:86vh;border:1px solid #dce5f0;border-radius:14px;padding:18px;color:#26364a}.appCatalog input{width:100%;margin:10px 0}.appCatalogList{display:grid;gap:8px;max-height:56vh;overflow:auto}.appCatalogItem{border:1px solid #dce5f0;border-radius:10px;padding:10px;background:#fbfdff}.appCatalogMeta{font-size:11px;color:#62748c;margin-top:4px}');
  document.head.append(style);
  const dialog = el('dialog', 'appCatalog');
  const title = el('h2', '', '내 앱 목록');
  const status = el('div', 'appCatalogMeta');
  const search = el('input', 'field');
  search.type = 'search';
  search.placeholder = '이름·기술·저장소 검색';
  const list = el('div', 'appCatalogList');
  const close = el('button', '', '닫기');
  close.onclick = () => dialog.close();
  dialog.append(title, status, search, list, close);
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
      return item;
    }));
  };
  search.addEventListener('input', render);

  const open = el('button', '', '🗂 내 앱');
  open.onclick = async () => {
    status.textContent = '읽는 중…';
    dialog.showModal();
    const result = await window.secomDesktop.getAppCatalog();
    apps = result.apps;
    status.textContent = result.ok ? `${apps.length}개 · Moasis 목록 · ${result.path}` : `${result.error} (${result.path})`;
    render();
  };
  actions.prepend(open);
})();

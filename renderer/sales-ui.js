(() => {
  const actions = document.querySelector('.head .actions');
  if (!actions || !window.secomDesktop?.getSales) return;
  const el = (tag, className, content) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (content) node.textContent = content;
    return node;
  };
  const button = (label, run) => { const b = el('button', '', label); b.onclick = run; return b; };
  const input = (placeholder, value = '') => { const i = el('input', 'field'); i.placeholder = placeholder; i.value = value; return i; };
  const style = el('style', '', '.salesBox{width:min(760px,92vw);max-height:86vh;border:1px solid #dce5f0;border-radius:14px;padding:18px;color:#26364a}.salesBox input,.salesBox select{margin:4px 0;width:100%}.salesBox article{border-top:1px solid #dce5f0;padding:10px 0}.salesBox pre{white-space:pre-wrap;font:inherit}');
  document.head.append(style);
  const dialog = el('dialog', 'salesBox');
  const status = el('div', 'appCatalogMeta');
  const counts = el('div');
  const senderName = input('보내는 사람(이름·상호)');
  const senderPhone = input('수신거부를 받을 내 번호');
  const form = el('details');
  const fields = { name: input('상호'), phone: input('대표 번호'), source: input('번호를 본 곳 (통화 때 알려드려요)'), app: input('소개할 앱'), why: input('이 곳에 맞는 이유'), link: input('설치 링크 (https)') };
  const list = el('div');
  const run = async (task) => {
    try { render(await task()); status.textContent = ''; } catch (error) { status.textContent = String(error.message || error).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''); }
  };
  form.append(el('summary', '', '연락할 곳 추가'), ...Object.values(fields), button('추가', () => run(async () => {
    const view = await window.secomDesktop.addLead(Object.fromEntries(Object.entries(fields).map(([k, i]) => [k, i.value])));
    Object.values(fields).forEach((i) => { i.value = ''; });
    return view;
  })));
  const render = (view) => {
    senderName.value = view.sender.name;
    senderPhone.value = view.sender.phone;
    const s = view.stats;
    counts.textContent = `후보 ${s.leads} · 연락 ${s.contacted} · 응답 ${s.answered} · 설치 ${s.installed} · 거래 ${s.paid}`;
    list.replaceChildren(...view.leads.map((lead) => {
      const item = el('article');
      item.append(el('strong', '', `${lead.name} · ${lead.stage}`), el('div', 'appCatalogMeta', [lead.phone, lead.app, lead.nextAt && `다음 연락 ${lead.nextAt}`, lead.consentAt && `동의: ${lead.consentHow}`].filter(Boolean).join(' · ')));
      const script = el('details');
      script.append(el('summary', '', '통화 대본'), el('pre', '', lead.script));
      item.append(script);
      if (lead.stage === '거절') return item;
      const stage = el('select');
      stage.append(...view.stages.map((name) => new Option(name, name, false, name === lead.stage)));
      const memo = input('상담 메모');
      const consent = input('동의받은 방법 (동의받음일 때)');
      const nextAt = input('다음 연락일', lead.nextAt || '');
      nextAt.type = 'date';
      item.append(
        button('전화 걸기', () => run(() => window.secomDesktop.contactLead(lead.id, 'call'))),
        button('문자 쓰기', () => run(() => window.secomDesktop.contactLead(lead.id, 'sms'))),
        stage, memo, consent, nextAt,
        button('기록', () => run(() => window.secomDesktop.markLead(lead.id, { stage: stage.value === lead.stage ? '' : stage.value, memo: memo.value, consentHow: consent.value, nextAt: nextAt.value }))),
      );
      return item;
    }));
  };
  dialog.append(
    el('h2', '', '영업 관리'),
    el('div', 'appCatalogMeta', '전화와 문자는 직접 눌러 보내요. 문자 광고는 동의를 기록한 뒤에만, 밤 9시~아침 8시에는 열리지 않아요. 유료 상품을 전화로 권유하려면 전화권유판매업 신고와 두낫콜 확인이 필요한지 먼저 확인해 주세요.'),
    status, counts, senderName, senderPhone,
    button('저장', () => run(() => window.secomDesktop.setSalesSender({ name: senderName.value, phone: senderPhone.value }))),
    form, list, button('닫기', () => dialog.close()),
  );
  document.body.append(dialog);
  actions.prepend(button('📞 영업', () => { dialog.showModal(); run(() => window.secomDesktop.getSales()); }));
})();

(() => {
  const actions = document.querySelector('.head .actions');
  if (!actions || !window.secomDesktop?.getGlobal) return;
  const el = (tag, className, content) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (content) node.textContent = content;
    return node;
  };
  const button = (label, run) => { const b = el('button', '', label); b.onclick = run; return b; };
  const input = (placeholder, type = 'text') => { const i = el('input', 'field'); i.placeholder = placeholder; i.type = type; return i; };
  const select = (entries) => { const s = el('select'); s.append(...entries.map(([value, label]) => new Option(label, value))); return s; };
  const style = el('style', '', '.globalBox{width:min(760px,92vw);max-height:86vh;border:1px solid #dce5f0;border-radius:14px;padding:18px;color:#26364a}.globalBox input,.globalBox select{margin:4px 0;width:100%}.globalBox article{border-top:1px solid #dce5f0;padding:8px 0}');
  document.head.append(style);
  const dialog = el('dialog', 'globalBox');
  const status = el('div', 'appCatalogMeta');
  const body = el('div');
  const section = (title, open) => { const d = el('details'); d.open = Boolean(open); d.append(el('summary', '', title)); return d; };
  const run = async (task) => {
    try { render(await task()); status.textContent = ''; } catch (error) { status.textContent = String(error.message || error).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''); }
  };
  const render = (view) => {
    const countries = view.countries.map((c) => [c.code, c.name]);
    const now = section('지금 현지 시간과 메일 규칙', true);
    now.append(...view.countries.map((c) => el('div', 'appCatalogMeta', `${c.name} ${c.localTime} · ${c.email} ${c.source} / 전화·문자: ${c.phone} ${c.phoneSource}`)));
    const plan = section('앱별 대상과 채널');
    const readiness = { ready: '영어로 올릴 수 있음', translate: '번역 먼저', later: '나중에' };
    plan.append(...view.apps.map((a) => {
      const item = el('article');
      item.append(el('strong', '', `${a.name} · ${readiness[a.readiness]}`), el('div', 'appCatalogMeta', a.audience || a.why || ''));
      [...(a.channels || []), ...(a.communities || [])].forEach((id) => { const ch = view.channels[id]; item.append(el('div', 'appCatalogMeta', `${ch.name}: ${ch.rule} ${ch.source}`)); });
      if (a.discord) item.append(el('div', 'appCatalogMeta', a.discord));
      return item;
    }));
    const results = section(`유입 ${view.totals.visits} → 설치 ${view.totals.installs} → 결제 ${view.totals.payments}`, true);
    const app = select(view.apps.filter((a) => a.readiness === 'ready').map((a) => [a.name, a.name]));
    const country = select(countries);
    const channel = select(Object.entries(view.channels).map(([id, c]) => [id, c.name]));
    const visits = input('유입(방문)', 'number'); const installs = input('설치', 'number'); const payments = input('결제', 'number');
    results.append(app, country, channel, visits, installs, payments,
      button('오늘 숫자 저장', () => run(() => window.secomDesktop.recordGlobal({ app: app.value, country: country.value, channel: channel.value, visits: visits.value, installs: installs.value, payments: payments.value }))),
      ...view.results.map((r) => el('div', 'appCatalogMeta', `${r.date} ${r.app} ${r.country} ${r.channel}: ${r.visits} → ${r.installs} → ${r.payments}`)),
      el('strong', '', 'GitHub 설치 파일 다운로드 (하루 한 번 자동)'),
      ...(view.downloads.length ? view.downloads.map((d) => el('div', 'appCatalogMeta', `${d.app}: ${d.total}${d.change === null ? '' : ` (직전보다 ${d.change >= 0 ? '+' : ''}${d.change})`} · ${d.date}`)) : [el('div', 'appCatalogMeta', '아직 기록이 없어요.')]));
    const consent = section(`동의받은 연락처 ${view.contacts.filter((c) => !c.unsubscribedAt).length}곳`);
    const email = input('이메일 또는 +국가번호 전화');
    const sender = input('보내는 사람'); const about = input('앱 이름'); const draft = el('pre'); draft.style.whiteSpace = 'pre-wrap'; const where = select(countries); const how = input('동의받은 방법과 화면');
    consent.append(el('div', 'appCatalogMeta', '동의 없는 광고 메일·문자·전화는 하지 않아요. 여기서는 보내지 않고 기록만 해요.'), email, where, how,
      button('추가', () => run(() => window.secomDesktop.addGlobalContact({ email: email.value, country: where.value, consentHow: how.value }))),
      sender, about, draft,
      ...view.contacts.map((c) => {
        const item = el('article', '', `${c.email} · ${c.country} · ${c.consentHow}${c.unsubscribedAt ? ' · 수신거부' : ''}`);
        if (!c.unsubscribedAt) item.append(button('대본·문안', async () => {
          try { draft.textContent = await window.secomDesktop.outreachText(c.email, { app: about.value, sender: sender.value }); status.textContent = ''; } catch (error) { status.textContent = String(error.message || error).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''); }
        }), button('수신거부', () => run(() => window.secomDesktop.unsubscribeGlobal(c.email))));
        return item;
      }));
    const feedback = section(`피드백 ${view.feedback.length}건`, true);
    const feedbackApp = select(view.apps.filter((a) => a.readiness === 'ready').map((a) => [a.name, a.name]));
    const pasted = el('textarea', 'field'); pasted.placeholder = '디스코드 등에서 복사한 피드백 (한 줄에 하나)';
    feedback.append(feedbackApp, pasted,
      button('넣기', () => run(() => window.secomDesktop.addFeedback({ app: feedbackApp.value, source: '디스코드', text: pasted.value }))),
      ...view.feedback.map((f) => el('div', 'appCatalogMeta', `[${f.tag}] ${f.app} · ${f.source}: ${f.text}`)));
    body.replaceChildren(results, feedback, now, plan, consent);
  };
  dialog.append(el('h2', '', '해외'), el('div', 'appCatalogMeta', '영어 글은 🗂 내 앱 → 작업 대기열에서 승인해요. 등록은 직접 눌러요.'), status, body, button('닫기', () => dialog.close()));
  document.body.append(dialog);
  actions.prepend(button('🌏 해외', () => { dialog.showModal(); run(() => window.secomDesktop.getGlobal()); }));
})();

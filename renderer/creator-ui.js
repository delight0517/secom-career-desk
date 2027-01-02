(() => {
  if (typeof document === 'undefined' || !window.SecomCreatorCore) return;
  const actions = document.querySelector('.head .actions');
  if (!actions) return;
  const core = window.SecomCreatorCore;
  const key = 'secom.creator-studio.v1';
  const el = (tag, text) => { const n = document.createElement(tag); if (text) n.textContent = text; return n; };
  const button = (text, fn) => { const b = el('button', text); b.type = 'button'; b.onclick = fn; return b; };
  const status = el('p');
  status.setAttribute('role','status');
  function load() {
    try { const s = JSON.parse(localStorage.getItem(key) || JSON.stringify({feedback:[{text:'와이드 구도로 사람과 생활 공간을 함께 보여주기',keys:['wide','life']},{text:'썸네일에 명확한 주제와 후킹 넣기',keys:['hook']},{text:'대본과 영어 자막을 함께 작성하기',keys:['script']},{text:'앱 홍보는 실제 사용 장면에 녹이기',keys:['app']}]})); return { feedback: Array.isArray(s.feedback) ? s.feedback : [], draft: s.draft || null }; }
    catch { status.textContent = '저장 데이터를 읽지 못했습니다. 기존 데이터를 덮어쓰지 않도록 저장을 중지했습니다.'; return null; }
  }
  function save(state) {
    try { localStorage.setItem(key, JSON.stringify(state)); return true; }
    catch { status.textContent = '기기 저장에 실패했습니다. 내용을 복사해 보관하세요.'; return false; }
  }
  const dialog = el('dialog');
  dialog.style.cssText = 'width:min(820px,94vw);max-height:88vh;overflow:auto;background:white;color:#1d2939;padding:20px;border:1px solid #cbd5e1;border-radius:14px';
  const heading = el('h2','유튜브 창작자 도구');
  const fields = {};
  function field(id, label, placeholder) {
    const wrap = el('label',label);
    wrap.style.cssText = 'display:grid;gap:5px;margin:10px 0';
    const input = el('input'); input.placeholder = placeholder; input.maxLength = 100;
    fields[id] = input; wrap.append(input); return wrap;
  }
  const output = el('section');
  const feedback = el('textarea'); feedback.placeholder = '예: 얼굴 클로즈업이 많아 공간이 답답해요'; feedback.style.width = '100%';
  const history = el('section');
  let current = null;
  function renderPlan(p) {
    output.replaceChildren(el('h3',p.title),el('p','썸네일 · ' + p.thumbnail));
    if (window.SecomCreatorVisuals) output.append(window.SecomCreatorVisuals.render(p));
    if (p.imageBrief) output.append(el('p','이미지 제작 지시 · ' + p.imageBrief));
    p.scenes.forEach(s => {
      const box = el('article'); box.style.cssText = 'padding:10px 0;border-bottom:1px solid #d8e0eb';
      box.append(el('strong',s.time + ' · ' + s.shot),el('p','한국어 대본 · ' + s.ko),el('p','English · ' + s.en)); output.append(box);
    });
    const issues = core.audit(p);
    output.append(el('h3','자동 검수 결과'),el('p', issues.length ? issues.join(' / ') : '구도·대본·결과 공개 항목이 포함되어 있습니다. 현장 사실과 연출은 직접 확인하세요.'));
    output.append(el('h3','자동 검수 기준'));
    p.rules.forEach(r => output.append(el('p','• ' + r)));
    output.append(el('h3','촬영 전 확인'));
    p.checks.forEach(c => { const l = el('label'); l.style.display='block'; const i=el('input'); i.type='checkbox'; l.append(i,document.createTextNode(' ' + c)); output.append(l); });
  }
  function renderHistory(state) {
    history.replaceChildren(el('h3','저장된 피드백'));
    state.feedback.forEach(f => {
      const row=el('p',f.text + ' · ' + (f.keys || []).map(k => core.rules[k]).filter(Boolean).join(' / '));
      history.append(row);
    });
  }
  const generate = button('콘티 만들기', () => {
    const state = load(); if (!state) return;
    const input = Object.fromEntries(Object.entries(fields).map(([k,v]) => [k,v.value]));
    current = core.plan(input,state.feedback); state.draft=current;
    renderPlan(current); save(state);
  });
  const add = button('피드백 저장·기준 반영', () => {
    const state=load(); if (!state || !feedback.value.trim()) return;
    const value=feedback.value.trim().slice(0,1000);
    const keys=core.classify(value);
    state.feedback.push({text:value,keys,at:new Date().toISOString()});
    if (save(state)) {
      feedback.value=''; renderHistory(state);
      status.textContent=keys.length ? '피드백을 저장했습니다. 다음 콘티에도 검수 기준을 적용합니다.' : '피드백을 저장했습니다. 자동 분류된 기준은 없습니다.';
    }
  });
  const exportButton=button('콘티·피드백 복사',async () => {
    const state=load(); if (!state) return;
    const value=JSON.stringify(state,null,2);
    try { await navigator.clipboard.writeText(value); status.textContent='복사했습니다.'; }
    catch { const t=el('textarea'); t.value=value; t.style.width='100%'; dialog.append(t); t.select(); status.textContent='선택된 내용을 복사하세요.'; }
  });
  const mode = el('select');
  [['game','게임 창작'],['food','음식과 예산'],['life','일상과 지역']].forEach(([v,t])=>{const o=el('option',t);o.value=v;mode.append(o);});
  fields.mode=mode;
  const modeLabel=el('label','콘티 유형 · '); modeLabel.append(mode);
  dialog.append(heading,modeLabel,el('p','주제와 실제 결과를 정하면 촬영표와 한영 대본을 생성합니다. 현장 정보는 직접 확인하세요.'),
    field('topic','오늘의 주제','부산 골목을 게임 마을로 그리기'),
    field('place','지역','부산'),field('payoff','마지막에 보여줄 결과','실제 완성한 마을 스케치'),
    generate,output,el('h3','촬영 피드백'),feedback,add,history,exportButton,button('닫기',()=>dialog.close()),status);
  document.body.append(dialog);
  actions.append(button('유튜브 창작자', () => {
    const state=load(); if (state) { renderHistory(state); if (state.draft) renderPlan(state.draft); }
    dialog.showModal();
  }));
})();

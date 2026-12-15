(() => {
  const workspace = document.querySelector('.workspacePanel');
  const top = workspace?.querySelector('.workspaceTop');
  const grid = workspace?.querySelector('.workspaceGrid');
  const browser = grid?.querySelector('.browserPane');
  const chat = grid?.querySelector('.workspaceChatBox');
  if (!workspace || !top || !grid || !browser || !chat) return;

  const shell = document.createElement('section');
  shell.id = 'secomWorkbench';
  shell.className = 'panel workspacePanel secomWorkbench';
  shell.innerHTML = `<aside class="workbenchSidebar" aria-label="열린 창과 작업 목록">
    <div class="sidebarHeading"><span>Secom Agent</span><span class="agentDot" id="agentLiveDot" aria-label="대기 중"></span></div>
    <div id="workspaceHome"></div>
    <section class="onboardingCard" id="secomOnboarding" aria-label="취업 목표 시작">
      <strong>이번에 이루고 싶은 목표는?</strong>
      <p>한 가지를 고르면 세콤이 필요한 자료와 다음 단계를 함께 정리해요.</p>
      <div class="onboardingChoices">
        <button data-goal="게임 기획·시스템 기획 일자리를 찾고 싶어">게임 기획</button>
        <button data-goal="2D·3D 게임 아트 일자리를 찾고 싶어">게임 아트</button>
        <button data-goal="AI 강사·게임 강사·강의 일자리를 찾고 싶어">AI·게임 강사</button>
        <button data-goal="내 경력 자료를 먼저 모아 정리하고 싶어">자료 정리</button>
      </div>
      <button class="onboardingCustom" data-goal="다른 취업·강의 목표가 있어. 먼저 내 방향을 질문해줘.">다른 목표 말하기</button>
    </section>
    <nav class="workbenchNav" aria-label="작업 보기">
      <button class="active" data-view="applications">▤ <span>지원 현황</span></button>
      <button data-view="chat">◌ <span>세콤과 대화</span></button>
      <button data-view="browser">▣ <span>브라우저 작업</span></button>
      <button data-view="career">▧ <span>내 경력 자료</span></button>
      <button data-view="portfolio">▦ <span>포트폴리오 보드</span></button>
      <button data-view="creator">▶ <span>크리에이터 성장</span></button>
      <button id="openSecomSettings" class="settingsNavButton" title="설정 · Ctrl+,">⚙ <span>설정</span><kbd>Ctrl+,</kbd></button>
    </nav>
    <div class="sidebarSectionHead"><strong>열려 있는 창</strong><button id="refreshAgentWindows" title="창 목록 새로고침" aria-label="창 목록 새로고침">⟳</button></div>
    <div id="openAgentWindows" class="openAgentWindows" aria-live="polite"></div>
    <div class="sidebarSectionHead activityHeading"><strong>AI 작업 기록</strong><span id="agentActivityStatus">대기 중</span></div>
    <ol id="agentActivityLog" class="agentActivityLog" aria-live="polite"><li class="activityEmpty">아직 작업이 없습니다.</li></ol>
    <div class="sidebarFooter">Aside 에이전트는 지원을 진행합니다. 로그인·CAPTCHA·본인확인이 필요한 단계만 채팅에서 요청합니다.</div>
  </aside><main class="workbenchCenter" id="workbenchCenter"></main><div class="workbenchChat" id="workbenchChat"></div>`;
  workspace.replaceWith(shell);
  const style = document.createElement('style');
  style.textContent = `
    html,body{width:100%;height:100%;overflow:hidden}.wrap{width:100%;max-width:none;height:100vh;padding:8px 10px;display:flex;flex-direction:column;overflow:hidden}.head{min-height:48px;margin:0 0 8px;gap:8px}.brand{gap:8px}.logo{width:34px;height:34px;border-radius:10px;font-size:16px}.brand h1{font-size:16px}.brand p{display:none}.actions{flex-wrap:nowrap;gap:5px}.actions button{padding:6px 8px;font-size:12px}
    #secomWorkbench{display:grid;grid-template-columns:224px minmax(0,1fr);gap:0;flex:1;min-height:0;height:calc(100vh - 64px);margin:0;padding:0;overflow:hidden;border-radius:12px;background:#fff}
    .workbenchSidebar{display:flex;flex-direction:column;min-width:0;min-height:0;padding:11px 9px;background:#f1f3f4;border-right:1px solid #d9dee5;overflow:hidden}.sidebarHeading{display:flex;align-items:center;gap:8px;padding:2px 8px 11px;font-size:15px;font-weight:700}.agentDot{width:9px;height:9px;border-radius:50%;background:#9aa5b1}.agentDot.working{background:#17a673;box-shadow:0 0 0 4px #17a67326;animation:agentPulse 1.3s infinite}@keyframes agentPulse{50%{box-shadow:0 0 0 7px #17a67312}}
    #workspaceHome{padding:0 2px 8px;border-bottom:1px solid #d9dee5}.workspaceTop{display:block;margin:0}.workspaceTitle{align-items:flex-start;flex-direction:column;gap:6px}.workspaceTitle h2{font-size:12px;color:#596674}.workspaceTitle button{width:100%;text-align:left;padding:6px 8px;font-size:12px}.workspaceList{display:grid;max-width:none;gap:4px;margin:6px 0 0;overflow:auto;max-height:112px}.workspaceItem{min-width:0;width:100%;padding:6px 8px;border-radius:7px;font-size:12px}.workspaceItem small{font-size:10px}.workspaceTop>.workspaceMeta{display:none}
    .workbenchNav{display:grid;gap:3px;padding:9px 0;border-bottom:1px solid #d9dee5}.workbenchNav button{display:flex;gap:10px;align-items:center;padding:8px 10px;border:0;text-align:left;background:transparent;color:#46515d;border-radius:7px}.workbenchNav button:hover,.workbenchNav button.active{background:#e1e7ee;border-color:transparent}.workbenchNav button.active{font-weight:650;color:#18212b}
    .sidebarSectionHead{display:flex;align-items:center;justify-content:space-between;gap:5px;margin:11px 4px 5px;font-size:11px;color:#465361}.sidebarSectionHead button{padding:2px 6px;border:0;background:transparent}.sidebarSectionHead span{font-size:10px;font-weight:500;color:#126a4c}.openAgentWindows{display:grid;gap:3px;overflow:auto;max-height:37%;min-height:36px}.openWindow{display:flex;align-items:center;gap:8px;min-width:0;padding:7px 6px;border:1px solid transparent;border-radius:8px;background:transparent;text-align:left}.openWindow:hover,.openWindow.active{background:#fff;border-color:#d9dee5}.windowIcon{display:grid;place-items:center;flex:0 0 22px;width:22px;height:22px;border-radius:6px;background:#e4ebf3;color:#285da5;font-size:11px;font-weight:700}.windowText{display:grid;min-width:0}.windowText strong,.windowText small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.windowText strong{font-size:11px;font-weight:600}.windowText small{font-size:9px;color:#566473}.activityHeading{margin-top:auto}.agentActivityLog{display:grid;gap:5px;margin:0;padding:0 4px 5px;overflow:auto;list-style:none;max-height:150px}.activityEntry{display:grid;gap:1px;font-size:10px;color:#36414c}.activityEntry time{font-size:9px;color:#536170}.activityEntry.started,.activityEntry.progress{color:#087c57}.activityEntry.warning,.activityEntry.failed{color:#a44a27}.activityEmpty{font-size:10px;color:#536170}.sidebarFooter{padding:8px 5px 2px;border-top:1px solid #d9dee5;color:#536170;font-size:9px;line-height:1.4}
    .workbenchCenter{display:flex;flex-direction:column;min-width:0;min-height:0;overflow:auto;background:#fff}.browserPane{display:flex;flex:1;min-width:0;min-height:0;height:100%;padding:10px;border:0;border-radius:0;background:#fff}.browserHead{min-height:28px}.browserToolbar{margin:6px 0}.browserView{min-height:0;border-radius:6px}.browserBottom{padding:4px 0}.browserPane>.workspaceMeta{display:none}
    .workbenchChat{display:none;grid-column:2;min-width:0;min-height:0;border-left:1px solid #d9dee5;background:#fff}.workspaceChatBox{width:100%;height:100%;min-width:0;min-height:0;padding:18px;border:0;border-radius:0;background:#fff}.workspaceChatHead{align-items:flex-start;gap:6px}.workspaceChatHead h2{font-size:15px}.workspaceAIControls{justify-content:flex-end;gap:4px;flex-wrap:wrap}.workspaceAIControls button,.workspaceAIControls select{padding:5px 7px;font-size:11px}.workspaceAIControls #agentProvider{max-width:118px}.chatFeed{max-height:none;min-height:0;flex:1;padding:12px 3px;overflow:auto}.chatBubble{font-size:13px}.chatComposer{grid-template-columns:1fr;gap:6px;margin-top:8px}.chatComposer textarea{min-height:90px;max-height:220px}.chatComposer button{justify-self:end}.workbenchChat>.workspaceChatBox>.workspaceMeta{font-size:10px;margin-top:5px}.driveRow{grid-template-columns:1fr auto auto;gap:4px;margin-top:7px}.driveRow input{min-width:0}.driveRow button{padding:6px;font-size:10px}.drivePanel{max-height:32vh;overflow:auto}
    #cancelAgentTask:not([hidden]){background:#fff1f0;border-color:#e4b7b2;color:#a33e35}.workbenchCenter>.cards{grid-template-columns:repeat(4,minmax(90px,1fr));margin:10px;gap:8px}.workbenchCenter>.cards .card{padding:10px}.workbenchCenter>.cards .number{font-size:21px}.workbenchCenter>.layout{grid-template-columns:minmax(0,1fr) 230px;flex:1;min-height:260px;margin:0 10px 10px;overflow:auto}.workbenchCenter>.careerLibrary,.workbenchCenter>.taskQueue,.workbenchCenter>.aiDesk{margin:10px;overflow:auto}.secomWorkbench [hidden]{display:none!important}
    .onboardingCard{margin:0 3px 9px;padding:9px;border:1px solid #cad8e8;border-radius:9px;background:#fff;color:#26374a}.onboardingCard strong{font-size:11px}.onboardingCard p{margin:4px 0 7px;color:#52647b;font-size:10px;line-height:1.4}.onboardingChoices{display:grid;grid-template-columns:1fr 1fr;gap:4px}.onboardingCard button{padding:5px 6px;border:1px solid #d5dfea;border-radius:6px;background:#f7f9fc;color:#28435f;font-size:10px;text-align:left}.onboardingCard button:hover{background:#e9f1fb}.onboardingCard .onboardingCustom{margin-top:5px;width:100%;text-align:center}
    #secomWorkbench[data-view="chat"],#secomWorkbench[data-view="connections"]{grid-template-columns:224px minmax(0,1fr)}#secomWorkbench[data-view="chat"] .workbenchCenter{display:none}#secomWorkbench[data-view="chat"] .workbenchChat{display:flex}#secomWorkbench[data-view="connections"] .workbenchChat{display:none}#connectionsView{display:none;min-width:0;overflow:auto;padding:18px;background:#fff}#secomWorkbench[data-view="connections"] #connectionsView{display:block}#connectionsView h2{margin:0 0 6px;font-size:21px}#connectionsView .connectionIntro{margin:0 0 16px;color:#5b6b80}#connectionsView .driveRow{grid-template-columns:minmax(0,1fr) auto auto;margin:0 0 10px}#connectionsView .drivePanel,#connectionsView .gmailWatch{max-height:none;margin:0 0 12px}@media(max-width:1100px){#secomWorkbench{grid-template-columns:190px minmax(0,1fr)}.workbenchSidebar{padding:8px 6px}.workbenchCenter>.layout{grid-template-columns:minmax(0,1fr) minmax(160px,190px);gap:8px}.workbenchCenter>.layout>aside{display:block;min-width:0}}@media(max-width:820px){.workbenchCenter>.layout{grid-template-columns:minmax(0,1fr)}.workbenchCenter>.layout>aside{display:block}}
  `;
  document.head.append(style);
  const settingsStyle = document.createElement('style');
  settingsStyle.textContent = `
    #secomSettingsDialog{width:min(1180px,calc(100vw - 36px));height:min(850px,calc(100vh - 36px));max-width:none;max-height:none;margin:auto;padding:0;border:1px solid #dce1e7;border-radius:18px;background:#fff;color:#20252b;box-shadow:0 24px 90px #17212b40;overflow:hidden}#secomSettingsDialog::backdrop{background:#27313b55;backdrop-filter:blur(2px)}.settingsLayout{display:grid;grid-template-columns:280px minmax(0,1fr);height:100%;min-height:0}.settingsRail{display:flex;flex-direction:column;min-height:0;padding:18px 14px 12px;border-right:1px solid #e1e4e8;background:#fbfbfc}.settingsRailHead{display:flex;align-items:center;justify-content:space-between;margin:0 8px 18px;font-size:22px;font-weight:700}.settingsClose{width:34px;height:34px;padding:0;border:0;background:transparent;color:#59636e;font-size:23px}.settingsSearchWrap{position:relative;margin-bottom:17px}.settingsSearchWrap input{width:100%;height:44px;padding:0 14px 0 38px;border:0;border-radius:24px;background:#eef0f2;color:#242a30;font-size:14px}.settingsSearchWrap span{position:absolute;left:14px;top:10px;color:#68727d;font-size:18px}.settingsGroupLabel{margin:12px 10px 6px;color:#828991;font-size:12px;font-weight:650}.settingsNav{display:grid;gap:3px;overflow:auto}.settingsNav button{display:flex;align-items:center;gap:11px;min-height:39px;padding:7px 10px;border:0;border-radius:8px;background:transparent;color:#333a41;text-align:left;font-size:14px}.settingsNav button:hover,.settingsNav button.active{background:#eceef0}.settingsNav button.active{font-weight:650;color:#181d22}.settingsNav button[hidden]{display:none}.settingsRailFoot{margin-top:auto;padding:10px;color:#737c85;font-size:11px}.settingsMain{min-width:0;min-height:0;overflow:auto;padding:52px clamp(24px,4vw,52px) 38px}.settingsMain h2{margin:0 0 30px;font-size:34px;letter-spacing:-.5px}.settingsSection{margin:0 0 35px}.settingsSection h3{margin:0 0 12px;font-size:16px}.settingsCard{margin:0 0 12px;padding:16px 18px;border:1px solid #e4e6e9;border-radius:16px;background:#fff}.settingsRow{display:flex;align-items:center;justify-content:space-between;gap:20px;padding:12px 0}.settingsRow+.settingsRow{border-top:1px solid #e7e8ea}.settingsRowMain{min-width:0}.settingsRowMain strong{display:block;margin-bottom:4px;font-size:14px}.settingsRowMain p{margin:0;color:#69727b;font-size:13px;line-height:1.5}.settingsRowControls{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex:0 0 auto}.settingsRowControls button,.settingsRowControls select{max-width:260px;padding:8px 11px;border:1px solid #dfe3e7;border-radius:9px;background:#fff;color:#26313a}.settingsRowControls button.primary{background:#326bd6;border-color:#326bd6;color:#fff}.settingsRowControls button:disabled{opacity:.6}.settingsStatus{font-size:12px;color:#68727c;overflow-wrap:anywhere}.settingsEmpty{padding:18px;border:1px dashed #d3d8dd;border-radius:12px;color:#6c747d}.settingsShortcut{display:inline-flex;padding:2px 7px;border:1px solid #d6dbe0;border-radius:5px;background:#f5f6f7;font:12px Consolas,monospace}.settingsPermissionState{font-weight:600;color:#34465b}.settingsCard .drivePanel,.settingsCard .gmailWatch{margin:0;max-height:none}.settingsCard .driveRow{grid-template-columns:minmax(0,1fr) auto auto}.settingsCard .driveRow input{min-width:0}@media(max-width:700px){#secomSettingsDialog{width:calc(100vw - 16px);height:calc(100vh - 16px);border-radius:12px}.settingsLayout{grid-template-columns:180px minmax(0,1fr)}.settingsRail{padding:12px 8px}.settingsNav button{font-size:12px;gap:7px;padding:7px}.settingsRailHead{font-size:18px;margin-bottom:12px}.settingsMain{padding:30px 17px}.settingsMain h2{font-size:27px;margin-bottom:20px}.settingsRow{align-items:flex-start;flex-direction:column;gap:9px}.settingsRowControls{justify-content:flex-start;flex-wrap:wrap}}@media(max-width:480px){.settingsLayout{grid-template-columns:132px minmax(0,1fr)}.settingsRailHead{font-size:15px}.settingsNav button{font-size:11px}.settingsMain{padding:24px 12px}.settingsCard{padding:11px}}
  `;
  document.head.append(settingsStyle);
  const home = shell.querySelector('#workspaceHome');
  home.append(top);
  shell.querySelector('#workbenchCenter').append(browser);
  shell.querySelector('#workbenchChat').append(chat);
  const connectionView = document.createElement('section');
  connectionView.id = 'connectionsView';
  connectionView.hidden = true;
  connectionView.setAttribute('aria-hidden', 'true');
  connectionView.innerHTML = '<h2>계정 및 자료 연결</h2><p class="connectionIntro">Drive와 Gmail 설정, 문서 검색과 동기화 상태를 여기에서 관리합니다.</p>';
  shell.querySelector('#workbenchCenter').append(connectionView);
  for (const selector of ['.driveRow', '#driveStatus', '.drivePanel', '.gmailWatch']) {
    const item = document.querySelector(selector);
    if (item) connectionView.append(item);
  }
  const settingsDialog = document.createElement('dialog');
  settingsDialog.id = 'secomSettingsDialog';
  settingsDialog.setAttribute('aria-label', '세콤 설정');
  settingsDialog.innerHTML = `<div class="settingsLayout"><aside class="settingsRail"><div class="settingsRailHead"><span>설정</span><button class="settingsClose" data-settings-close aria-label="설정 닫기">×</button></div><label class="settingsSearchWrap"><span aria-hidden="true">⌕</span><input id="settingsSearch" type="search" placeholder="설정 검색" aria-label="설정 검색"></label><div class="settingsGroupLabel">개인</div><nav class="settingsNav" aria-label="설정 항목"><button class="active" data-settings-page="general">⚙ <span>일반</span></button><button data-settings-page="notifications">♧ <span>알림 및 Gmail</span></button><button data-settings-page="data">▣ <span>데이터 및 저장소</span></button><button data-settings-page="appearance">☼ <span>화면 및 접근성</span></button><div class="settingsGroupLabel">연결</div><button data-settings-page="ai">◉ <span>AI 서비스</span></button><button data-settings-page="google">↔ <span>Google Drive</span></button><button data-settings-page="browser">▤ <span>브라우저</span></button></nav><div class="settingsRailFoot">Secom Career Desk</div></aside><main class="settingsMain" id="settingsMain" tabindex="-1"></main></div>`;
  document.body.append(settingsDialog);
  grid.remove();

  const center = shell.querySelector('#workbenchCenter');
  const cards = document.querySelector('.cards');
  const applications = document.querySelector('.layout');
  const career = document.querySelector('.careerLibrary');
  const portfolioBoard = document.querySelector('.portfolioBoard');
  let creatorCoachModule = null;
  try {
    creatorCoachModule = window.SecomCreatorCoachModule?.create({
      apiVersion: 1,
      onDraft: ({ text, title }) => {
        const input = document.getElementById('workspaceMessage');
        input.value = text;
        document.getElementById('workspaceChatTitle').textContent = title || '크리에이터 성장 상담';
        setView('chat');
        input.focus();
      },
    }) || null;
  } catch (error) { console.error('Secom creator coach module rejected:', error); }
  const creatorContract = creatorCoachModule?.contract;
  if (creatorCoachModule && (creatorContract?.id !== 'secom.creator-coach' || creatorContract?.apiVersion !== 1 || creatorContract?.stateSchemaVersion !== 1 || !['initialize', 'dispose', 'snapshot', 'restore'].every((method) => typeof creatorCoachModule[method] === 'function') || creatorCoachModule.element?.nodeType !== 1)) {
    try { creatorCoachModule.dispose?.(); } catch {}
    creatorCoachModule = null;
    console.error('Secom creator coach module rejected: incompatible contract.');
  }
  const creatorCoach = creatorCoachModule?.element || null;
  if (!creatorCoachModule) shell.querySelector('[data-view="creator"]')?.remove();
  if (creatorCoach) center.append(creatorCoach);
  const taskQueue = document.querySelector('.taskQueue');
  const aiDesk = document.querySelector('.aiDesk');
  for (const element of [cards, applications, career, portfolioBoard]) if (element) center.append(element);
  taskQueue?.remove();
  aiDesk?.remove();

  const tabs = shell.querySelector('#openAgentWindows');
  const onboarding = shell.querySelector('#secomOnboarding');
  try { onboarding.hidden = localStorage.getItem('secom-onboarding-complete-v1') === '1'; } catch {}
  shell.querySelector('#secomOnboarding').addEventListener('click', (event) => {
    const button = event.target.closest('[data-goal]');
    if (!button) return;
    const input = document.getElementById('workspaceMessage');
    const context = '내 취업 목표를 같이 정리해줘. 먼저 기존 Secom 경력 자료와 연결 상태를 확인하고, 이미 자료에 있는 내용은 되묻지 마. 모르는 중요한 사실은 한 번에 최대 두 가지만 질문해. 로그인·본인확인처럼 내가 직접 해야 하는 단계만 물어보고, 나머지는 검증된 자료로 진행해. 비밀번호나 인증 코드는 묻지 마. 내가 선택한 목표: ';
    input.value = `${context}${button.dataset.goal}`;
    setView('chat');
    input.focus();
    onboarding.hidden = true;
    try { localStorage.setItem('secom-onboarding-complete-v1', '1'); } catch {}
    document.getElementById('workspaceChatTitle').textContent = '취업 목표 정하기';
  });
  const activityLog = shell.querySelector('#agentActivityLog');
  const liveDot = shell.querySelector('#agentLiveDot');
  const status = shell.querySelector('#agentActivityStatus');
  const entries = [];
  const viewKey = 'secom-workbench-view-v2';
  const validViews = new Set(['browser', 'applications', 'career', 'portfolio', 'chat', 'creator']);
  if (!creatorCoachModule) validViews.delete('creator');
  let view = (() => {
    try {
      const saved = localStorage.getItem(viewKey);
      if (validViews.has(saved)) return saved;
    } catch {}
    return 'applications';
  })();
  let busy = false;
  const esc = (value) => String(value || '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const addActivity = (message, stage = 'info') => {
    entries.unshift({ time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }), message: String(message || '').slice(0, 180), stage });
    entries.splice(8);
    activityLog.innerHTML = entries.map((entry) => `<li class="activityEntry ${esc(entry.stage)}"><time>${esc(entry.time)}</time><span>${esc(entry.message)}</span></li>`).join('') || '<li class="activityEmpty">아직 작업이 없습니다.</li>';
  };
  const setView = (next) => {
    if (!validViews.has(next)) next = 'applications';
    view = next;
    shell.dataset.view = view;
    try { localStorage.setItem(viewKey, view); } catch {}
    for (const button of shell.querySelectorAll('[data-view]')) button.classList.toggle('active', button.dataset.view === view);
    browser.hidden = view !== 'browser';
    if (cards) cards.hidden = view !== 'applications';
    if (applications) applications.hidden = view !== 'applications';
    if (career) career.hidden = view !== 'career';
    if (portfolioBoard) portfolioBoard.hidden = view !== 'portfolio';
    if (creatorCoach) creatorCoach.hidden = view !== 'creator';
    connectionView.hidden = true;
    requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  };
  shell.querySelectorAll('[data-view]').forEach((button) => button.addEventListener('click', () => setView(button.dataset.view)));
  if (creatorCoachModule) {
    try { creatorCoachModule.initialize(); }
    catch (error) {
      try { creatorCoachModule.dispose(); } catch {}
      creatorCoach.remove();
      creatorCoachModule = null;
      shell.querySelector('[data-view="creator"]')?.remove();
      validViews.delete('creator');
      if (view === 'creator') setView('applications');
      console.error('Secom creator coach module failed to initialize:', error);
    }
  }
  window.addEventListener('pagehide', () => creatorCoachModule?.dispose(), { once: true });

  const settingsMain = settingsDialog.querySelector('#settingsMain');
  const settingsButtons = [...settingsDialog.querySelectorAll('[data-settings-page]')];
  const settingPages = {
    general: ['일반', `<section class="settingsSection"><h3>앱 설정</h3><div class="settingsCard"><div class="settingsRow"><div class="settingsRowMain"><strong>Secom Career Desk</strong><p>개인 취업·강의 지원을 관리하는 로컬 워크스페이스입니다. 설정과 지원 기록은 이 PC의 Secom 프로필에 저장됩니다.</p></div></div><div class="settingsRow"><div class="settingsRowMain"><strong>설정 바로가기</strong><p>앱 어디서든 설정을 열고 계정과 데이터를 관리할 수 있습니다.</p></div><div class="settingsRowControls"><span class="settingsShortcut">Ctrl + ,</span></div></div></div></section><section class="settingsSection"><h3>빠른 이동</h3><div class="settingsCard"><div class="settingsRow"><div class="settingsRowMain"><strong>지원 현황</strong><p>관심 공고, 지원, 면접 및 결과를 확인합니다.</p></div><div class="settingsRowControls"><button data-settings-go="applications">열기</button></div></div><div class="settingsRow"><div class="settingsRowMain"><strong>세콤과 대화</strong><p>취업 분야와 업무 목표를 채팅으로 정리합니다.</p></div><div class="settingsRowControls"><button data-settings-go="chat">열기</button></div></div></div></section>`],
    notifications: ['알림 및 Gmail', `<section class="settingsSection"><h3>메일 자동화</h3><div class="settingsCard"><p id="settingsGmailStatus" class="settingsStatus">상태 확인 중…</p><p>세콤과 대화에서 “Google 요청 메일을 30분마다 확인해줘”처럼 요청하세요. 실행 중인 자동화는 앱 상단에서 확인하고 중단할 수 있습니다. 이 자동화는 Google 프로젝트 할당량 요청 메일의 제목·발신자만 확인하며, Secom이 실행 중일 때 작동합니다.</p><button data-settings-go="chat">대화로 설정하기</button></div></section>`],
    data: ['데이터 및 저장소', `<section class="settingsSection"><h3>이 PC의 데이터</h3><div class="settingsCard"><div class="settingsRow"><div class="settingsRowMain"><strong>로컬 데이터 요약</strong><p id="settingsDataSummary" class="settingsStatus">계산 중…</p></div><div class="settingsRowControls"><button data-settings-action="refresh-data">새로고침</button></div></div><div class="settingsRow"><div class="settingsRowMain"><strong>Secom 작업 폴더</strong><p id="settingsFolderPath" class="settingsStatus">폴더 상태 확인 중…</p></div><div class="settingsRowControls"><button data-settings-action="choose-folder">폴더 선택</button></div></div></div></section><section class="settingsSection"><h3>백업</h3><div class="settingsCard"><div class="settingsRow"><div class="settingsRowMain"><strong>지원 기록과 포트폴리오 백업</strong><p>JSON 파일로 내보내거나 기존 백업을 가져옵니다. 가져오기는 현재 기록을 교체하기 전에 확인을 요청합니다.</p></div><div class="settingsRowControls"><button data-settings-action="export">백업 내보내기</button><button data-settings-action="import">백업 가져오기</button></div></div></div></section><section class="settingsSection"><h3>에이전트의 PC 파일 권한</h3><div class="settingsCard"><div class="settingsRow"><div class="settingsRowMain"><strong>읽기·쓰기 권한</strong><p>선택한 폴더에서 자료를 읽거나 새 문서를 저장할 권한을 관리합니다. 파일 내용을 이 요약에 표시하지 않습니다.</p><p id="settingsPermissionState" class="settingsPermissionState">상태 확인 중…</p></div><div class="settingsRowControls"><button data-settings-action="read-permission">읽기 권한 관리</button><button data-settings-action="write-permission">쓰기 권한 관리</button></div></div></div></section>`],
    appearance: ['화면 및 접근성', `<section class="settingsSection"><h3>화면</h3><div class="settingsCard"><div class="settingsRow"><div class="settingsRowMain"><strong>밝은 테마</strong><p>설정 화면은 흰 배경과 진한 글자, 구분선으로 표시됩니다.</p></div><div class="settingsRowControls"><span class="settingsStatus">기본 테마</span></div></div><div class="settingsRow"><div class="settingsRowMain"><strong>키보드</strong><p>Ctrl+, 설정 열기 · Esc 설정 닫기 · Tab 항목 이동</p></div></div></div></section>`],
    ai: ['AI 서비스', `<section class="settingsSection"><h3>에이전트 연결</h3><div class="settingsCard"><div class="settingsRow"><div class="settingsRowMain"><strong>연결 상태</strong><p id="settingsAiStatus" class="settingsStatus">상태 확인 중…</p></div><div class="settingsRowControls"><select id="settingsAiProvider" aria-label="조회할 서비스"><option value="onlychat">Only Chat AI</option><option value="chatgpt">ChatGPT</option><option value="aside">Aside 에이전트</option></select><button class="primary" data-settings-action="ai-connect">연결</button><button data-settings-action="ai-disconnect">연결 해제</button></div></div><div class="settingsRow"><div class="settingsRowMain"><strong>AI 사용 및 로그인</strong><p>계정 상태와 기본 서비스·모델을 아래에서 관리합니다.</p></div><div class="settingsRowControls"><button data-settings-go="chat">채팅 열기</button><button data-settings-action="usage">사용량</button></div></div></div></section>`],
    google: ['Google Drive 및 Gmail', `<section class="settingsSection"><h3>Google 계정</h3><div class="settingsCard"><div class="settingsRow"><div class="settingsRowMain"><strong>Drive 연결</strong><p id="settingsGoogleStatus" class="settingsStatus" role="status" aria-live="polite">연결 상태 확인 중…</p><p>Drive, Docs, Gmail은 같은 Google 계정 승인을 사용합니다. 연결 승인은 Google 로그인 창에서 직접 진행합니다.</p></div><div class="settingsRowControls"><button id="settingsGoogleConnect" class="primary" data-settings-action="google-connect">Google 계정 연결</button><button data-settings-action="google-disconnect">연결 해제</button></div></div><div class="settingsRow"><div class="settingsRowMain"><strong>연결 기능</strong><p>계정 연결과 추가 권한은 이 설정에서 관리합니다. 자료 검색과 메일 확인은 세콤과 대화에서도 요청할 수 있습니다.</p></div><div class="settingsRowControls"></div></div></div></section>`],
    browser: ['브라우저', `<section class="settingsSection"><h3>작업 브라우저</h3><div class="settingsCard"><div class="settingsRow"><div class="settingsRowMain"><strong>기본 브라우저</strong><p>Secom 내 Chromium 또는 연결된 Aside Browser를 선택합니다. 웹사이트 로그인은 선택한 브라우저 프로필을 사용합니다.</p></div><div class="settingsRowControls"><select id="settingsBrowserMode"><option value="secom">Secom 브라우저 · Chromium</option><option value="aside">Aside Browser</option></select><button data-settings-action="browser-open">브라우저 열기</button></div></div><div class="settingsRow"><div class="settingsRowMain"><strong>브라우저 권한</strong><p>지원서 작성·전송 전에는 실제 사이트와 내용을 확인하세요. 이 설정은 저장된 비밀번호를 표시하지 않습니다.</p></div></div></div></section>`]
  };
  const refreshSettingsData = async () => {
    const dataNode = settingsDialog.querySelector('#settingsDataSummary');
    if (dataNode) {
      let bytes = 0, keys = 0;
      try { keys = localStorage.length; for (let i = 0; i < keys; i++) { const key = localStorage.key(i); bytes += new Blob([key || '', localStorage.getItem(key) || '']).size; } } catch {}
      dataNode.textContent = `이 PC에 저장된 앱 데이터 ${keys}개 항목 · 약 ${(bytes / 1024).toFixed(1)} KB. 데이터 내용과 암호는 표시하지 않습니다.`;
    }
    const folderNode = settingsDialog.querySelector('#settingsFolderPath');
    if (folderNode) { try { folderNode.textContent = await window.secomDesktop.getLocalWorkspaceFolder() || '지정된 작업 폴더 없음'; } catch (error) { folderNode.textContent = error.message || '폴더 상태를 읽지 못했습니다.'; } }
    const permission = settingsDialog.querySelector('#settingsPermissionState');
    if (permission) permission.textContent = `읽기 ${window.secomLocalReadAllowed?.() ? '허용' : '꺼짐'} · 쓰기 ${window.secomLocalWriteAllowed?.() ? '허용' : '꺼짐'}`;
    const gmail = settingsDialog.querySelector('#settingsGmailStatus');
    if (gmail) { try { const state = await window.secomDesktop.getGmailMonitorStatus(); gmail.textContent = state.lastError ? `오류 · ${state.lastError}` : state.enabled ? `감시 중 · ${state.intervalMinutes}분 간격 · ${state.email || 'Google 계정'}` : state.connected ? `Google 연결됨 · 감시 꺼짐 · ${state.email || ''}` : state.configured ? 'Google 계정 연결 필요' : '앱의 Google 로그인이 아직 준비되지 않았습니다.';  } catch (error) { gmail.textContent = error.message || '상태 확인 실패'; } }
    const ai = settingsDialog.querySelector('#settingsAiStatus');
    if (ai) await window.secomRefreshAiSettings?.();
    const google = settingsDialog.querySelector('#settingsGoogleStatus');
    if (google) { try { const state = await window.secomDesktop.getDriveStatus(); renderGoogleSettingsStatus(state); } catch (error) { google.textContent = error.message || '상태 확인 실패'; } }
  };
  const renderGoogleSettingsStatus = (state = {}) => {
    const target = settingsDialog.querySelector('#settingsGoogleStatus'); if (!target) return;
    const button = settingsDialog.querySelector('#settingsGoogleConnect');
    const phase = state.auth?.phase;
    const pending = ['preparing', 'waiting', 'exchanging'].includes(phase);
    if (button) button.disabled = pending;
    if (pending) {
      target.textContent = phase === 'exchanging' ? 'Google 승인 완료 · 계정 저장 결과를 확인하는 중…' : '브라우저에서 Google 승인을 기다리는 중…';
      if (button) button.textContent = '연결 진행 중…';
    } else if (state.connected) {
      target.textContent = `계정 연결됨 · ${state.email || 'Google 계정'} · Drive${state.gmailAuthorized ? ' · Gmail 권한 승인됨' : ' · Gmail 권한 확인 필요'}`;
      if (button) button.textContent = '계정 변경';
    } else {
      target.textContent = state.auth?.error || (state.configured ? '계정 연결이 필요합니다. Google 로그인 승인을 완료하면 계정이 여기에 표시됩니다.' : 'Google 로그인 설정을 확인할 수 없습니다.');
      if (button) button.textContent = 'Google 계정 연결';
    }
  };
  window.addEventListener('secom-google-account-status', (event) => renderGoogleSettingsStatus(event.detail));
  window.addEventListener('secom-google-connection-error', (event) => {
    const target = settingsDialog.querySelector('#settingsGoogleStatus');
    if (target) target.textContent = `연결 실패 · ${String(event.detail || '로그인 완료를 확인하지 못했습니다.')}`;
  });
  window.addEventListener('secom-gmail-monitor-status', (event) => {
    const node = settingsDialog.querySelector('#settingsGmailStatus'); if (!node) return;
    const state = event.detail || {};
    node.textContent = state.lastError ? `확인 실패 · ${state.lastError}` : state.enabled ? `감시 중 · ${state.intervalMinutes}분 간격 · ${state.email || 'Google 계정'}` : state.connected ? `연결됨 · 감시 꺼짐 · ${state.email || 'Google 계정'}` : state.configured ? 'Google 계정 연결 필요' : 'Google 로그인이 아직 준비되지 않았습니다.';
  });
  const showSettingsPage = (name) => {
    const [title, body] = settingPages[name] || settingPages.general;
    settingsMain.innerHTML = `<h2>${title}</h2>${body}`;
    settingsMain.dataset.settingsPage=name;
    settingsButtons.forEach((button) => button.classList.toggle('active', button.dataset.settingsPage === name));
    if (name === 'data' || name === 'notifications' || name === 'google' || name === 'ai') refreshSettingsData();
    if (name === 'browser') settingsMain.querySelector('#settingsBrowserMode').value = document.getElementById('browserMode')?.value || 'secom';
    window.dispatchEvent(new CustomEvent('secom-settings-page',{detail:name}));
  };
  const openSettings = (page = 'general') => { showSettingsPage(page); if (!settingsDialog.open) settingsDialog.showModal(); settingsDialog.querySelector('#settingsSearch').value = ''; settingsButtons.forEach((button) => button.hidden = false); };
  window.secomOpenSettings = openSettings;
  shell.querySelector('#openSecomSettings').addEventListener('click', () => openSettings());
  settingsDialog.querySelector('[data-settings-close]').addEventListener('click', () => settingsDialog.close());
  settingsDialog.addEventListener('click', (event) => { if (event.target === settingsDialog) settingsDialog.close(); });
  settingsButtons.forEach((button) => button.addEventListener('click', () => showSettingsPage(button.dataset.settingsPage)));
  settingsDialog.querySelector('#settingsSearch').addEventListener('input', (event) => {
    const query = event.target.value.trim().toLocaleLowerCase(); let first = null;
    settingsButtons.forEach((button) => { const match = !query || button.textContent.toLocaleLowerCase().includes(query); button.hidden = !match; if (match && !first) first = button; });
    if (first) showSettingsPage(first.dataset.settingsPage);
  });
  settingsDialog.addEventListener('click', async (event) => {
    const go = event.target.closest('[data-settings-go]');
    if (go) { const target = go.dataset.settingsGo; settingsDialog.close(); setView(target); return; }
    const action = event.target.closest('[data-settings-action]'); if (!action) return;
    const name = action.dataset.settingsAction; action.disabled = true;
    try {
      if (name === 'refresh-data') await refreshSettingsData();
      else if (name === 'export') document.getElementById('exportBtn')?.click();
      else if (name === 'import') document.getElementById('importBtn')?.click();
      else if (name === 'choose-folder') { settingsDialog.close(); document.getElementById('chooseLocalWorkspace')?.click(); }
      else if (name === 'read-permission' || name === 'write-permission') {
        const kind = name === 'read-permission' ? 'read' : 'write';
        if (kind === 'read' && window.secomLocalReadAllowed?.()) { document.querySelector('[data-local-revoke="read"]')?.click(); }
        else if (kind === 'write' && window.secomLocalWriteAllowed?.()) { document.querySelector('[data-local-revoke="write"]')?.click(); }
        else { settingsDialog.close(); window.secomRequestLocalPermission?.(kind, kind === 'read' ? '취업 자료를 Secom 자료실로 가져오려면 읽기 폴더를 선택해 주세요.' : 'Secom이 새 문서를 저장할 폴더를 선택해 주세요.'); }
        await refreshSettingsData();
      }
      else if (name === 'ai-connect') { const select = document.getElementById('agentProvider'); if (select) { select.value = settingsDialog.querySelector('#settingsAiProvider').value; select.dispatchEvent(new Event('change', { bubbles: true })); } document.getElementById('connectAI')?.click(); }
      else if (name === 'ai-disconnect') document.getElementById('disconnectAI')?.click();
      else if (name === 'usage') document.getElementById('manageUsage')?.click();
      else if (name === 'google-connect') {
        settingsDialog.querySelector('#settingsGoogleStatus').textContent = 'Google 로그인 승인 완료를 기다리는 중입니다…';
        try {
          const state = await window.secomDesktop.connectGoogleAccount({}, event.isTrusted);
          renderGoogleSettingsStatus(state);
        } catch (error) {
          settingsDialog.querySelector('#settingsGoogleStatus').textContent = error.message || 'Google 연결을 시작하지 못했습니다.';
        }
      }
      else if (name === 'google-disconnect') { if (confirm('Google 연결을 해제할까요? 저장된 Secom Google 토큰을 제거합니다.')) document.getElementById('driveDisconnect')?.click(); }
      else if (name === 'gmail-toggle') document.getElementById('gmailToggle')?.click();
      else if (name === 'gmail-check') document.getElementById('gmailCheckNow')?.click();
      else if (name === 'browser-open') { const modeSelect = document.getElementById('browserMode'); modeSelect.value = settingsDialog.querySelector('#settingsBrowserMode').value; modeSelect.dispatchEvent(new Event('change', { bubbles: true })); settingsDialog.close(); setView('browser'); }
    } finally { action.disabled = false; if (name !== 'google-connect') setTimeout(refreshSettingsData, 300); }
  });
  settingsDialog.addEventListener('change', (event) => {
    if (event.target.id === 'settingsGmailInterval') { const source = document.getElementById('gmailInterval'); if (source) { source.value = event.target.value; source.dispatchEvent(new Event('change', { bubbles: true })); } }
  });
  window.addEventListener('keydown', (event) => {
    if (event.ctrlKey && !event.altKey && !event.shiftKey && (event.code === 'Comma' || event.key === ',')) { event.preventDefault(); openSettings(); }
  });
  showSettingsPage('general');

  const renderWindows = (asideTabs = []) => {
    const currentUrl = document.getElementById('siteUrl')?.value || '';
    const currentTitle = currentUrl ? (() => { try { return new URL(currentUrl).hostname; } catch { return '세콤 브라우저'; } })() : '새 브라우저 탭';
    const items = [{ id: 'secom-current', title: currentTitle, url: currentUrl, kind: 'secom', active: document.getElementById('browserMode')?.value === 'secom' }, ...asideTabs.map((tab) => ({ ...tab, kind: 'aside' }))];
    tabs.innerHTML = items.map((item) => `<button class="openWindow ${item.active ? 'active' : ''}" data-window-kind="${item.kind}" data-window-url="${esc(item.url)}" title="${esc(item.url || item.title)}"><span class="windowIcon">${item.kind === 'aside' ? 'A' : '◉'}</span><span class="windowText"><strong>${esc(item.title || '제목 없는 창')}</strong><small>${esc(item.kind === 'aside' ? 'Aside Browser' : item.url || '세콤 Browser')}</small></span></button>`).join('');
  };
  const refreshWindows = async () => {
    const button = shell.querySelector('#refreshAgentWindows');
    button.disabled = true;
    try {
      const asideTabs = await window.secomDesktop?.listAsideBrowserTabs?.() || [];
      renderWindows(asideTabs);
      addActivity(`열린 브라우저 창 ${asideTabs.length + 1}개를 확인했습니다.`, 'info');
    } catch (error) {
      renderWindows();
      addActivity(`Aside 창 목록을 불러오지 못했습니다 · ${error.message || '연결 확인 필요'}`, 'warning');
    } finally { button.disabled = false; }
  };
  shell.querySelector('#refreshAgentWindows').addEventListener('click', refreshWindows);
  tabs.addEventListener('click', async (event) => {
    const item = event.target.closest('[data-window-kind]');
    if (!item) return;
    const url = item.dataset.windowUrl;
    if (!url) { document.getElementById('browserMode').value = 'secom'; document.getElementById('siteUrl').focus(); return; }
    const mode = document.getElementById('browserMode');
    mode.value = item.dataset.windowKind === 'aside' ? 'aside' : 'secom';
    mode.dispatchEvent(new Event('change'));
    document.getElementById('siteUrl').value = url;
    try { await document.getElementById('openSite').click(); setView('browser'); }
    catch (error) { addActivity(error.message || '선택한 창을 열지 못했습니다.', 'warning'); }
  });

  const mode = document.getElementById('browserMode');
  mode?.addEventListener('change', () => { renderWindows(); if (mode.value === 'aside') refreshWindows(); });
  document.getElementById('openSite')?.addEventListener('click', () => setTimeout(() => renderWindows(), 250));
  document.getElementById('browserBack')?.addEventListener('click', () => addActivity('브라우저에서 뒤로 이동했습니다.', 'browser'));
  document.getElementById('browserForward')?.addEventListener('click', () => addActivity('브라우저에서 앞으로 이동했습니다.', 'browser'));
  document.getElementById('browserReload')?.addEventListener('click', () => addActivity('브라우저 페이지를 새로고침했습니다.', 'browser'));

  const send = document.getElementById('sendWorkspaceMessage');
  const provider = document.getElementById('agentProvider');
  const controls = document.querySelector('.workspaceAIControls');
  if (controls && !document.getElementById('cancelAgentTask')) {
    controls.insertAdjacentHTML('beforeend', '<button id="cancelAgentTask" class="cancelAgentTask" hidden title="Aside 작업 중단 요청">■ 중단</button>');
  }
  const cancel = document.getElementById('cancelAgentTask');
  const updateCancel = () => { if (cancel) cancel.hidden = !busy || provider?.value !== 'aside'; };
  provider?.addEventListener('change', updateCancel);
  send?.addEventListener('click', () => {
    if (provider?.value !== 'aside') return;
    busy = true; updateCancel(); liveDot.classList.add('working');
    status.textContent = 'Aside 작업 중';
  }, true);
  cancel?.addEventListener('click', async () => {
    cancel.disabled = true;
    try { await window.secomDesktop.cancelAsideAgent(); addActivity('사용자가 Aside 작업 중단을 요청했습니다.', 'warning'); }
    catch (error) { addActivity(`중단 요청 실패 · ${error.message || '다시 시도하세요'}`, 'warning'); }
    finally { cancel.disabled = false; }
  });
  window.secomDesktop?.onAgentActivity?.((event) => {
    const stage = event.stage || 'info';
    addActivity(event.message, stage);
    if (['started', 'progress'].includes(stage)) { busy = true; liveDot.classList.add('working'); status.textContent = stage === 'started' ? 'AI 작업 중' : 'AI 진행 중'; }
    else { busy = false; liveDot.classList.remove('working'); status.textContent = stage === 'completed' ? '완료' : stage === 'cancelled' ? '중단됨' : stage === 'failed' ? '확인 필요' : '대기 중'; }
    updateCancel();
  });
  window.addEventListener('secom-browser-activity', (event) => addActivity(event.detail?.message || '브라우저 상태가 바뀌었습니다.', 'browser'));
  renderWindows();
  setView(view);
})();

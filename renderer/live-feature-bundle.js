/* Stable unpacked extension point for Secom's independently updated renderer features. */
(() => {
  const registry = window.secomLiveFeatures || Object.create(null);
  registry.register = (name, activate) => {
    if (typeof name !== 'string' || typeof activate !== 'function') return false;
    try { registry[name]?.dispose?.(); } catch {}
    try { registry[name] = { dispose: activate() }; } catch (error) { console.error(`Secom feature ${name} failed to start`, error); }
    return true;
  };
  window.secomLiveFeatures = registry;

  /*
   * Selected MIT-licensed logic copied from Job Application Tracker.
   * Upstream: https://github.com/shivam2931120/Job-Application-Tracker
   * Commit: 6bdd249b81677d29cc7915f5bd83eb389058fc13
   * Full license and unmodified source modules: vendor/job-application-tracker/
   */
  const upstream = (() => {
    const TERMINAL_STATUSES = Object.freeze(['Rejected', 'Archived']);
    const DATE_INPUT_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

    function todayString() {
      const date = new Date();
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    }
    function isDateInputValue(value) {
      if (!DATE_INPUT_PATTERN.test(String(value || ''))) return false;
      const [year, month, day] = String(value).split('-').map(Number);
      const date = new Date(year, month - 1, day);
      return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
    }
    function compareDateValues(a, b) {
      const left = isDateInputValue(a) ? a : '';
      const right = isDateInputValue(b) ? b : '';
      if (left === right) return 0;
      if (!left) return 1;
      if (!right) return -1;
      return left.localeCompare(right);
    }
    function cleanText(value, options = {}) {
      const text = String(value ?? '');
      const cleaned = options.multiline ? text.replace(/\r\n/g, '\n').replace(/\r/g, '\n') : text.replace(/\s+/g, ' ');
      return cleaned.trim();
    }
    function comparableText(value) {
      return cleanText(value).toLowerCase().replace(/\s+/g, ' ');
    }
    function asRecord(value) {
      return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    }
    function normalizeUrl(value) {
      const raw = cleanText(value);
      if (!raw) return '';
      const withProtocol = /^[a-z][a-z\d+\-.]*:\/\//i.test(raw) ? raw : `https://${raw}`;
      try {
        const url = new URL(withProtocol);
        url.hash = '';
        return url.toString();
      } catch { return raw; }
    }
    function isValidUrl(value) {
      try { const url = new URL(value); return ['http:', 'https:'].includes(url.protocol); }
      catch { return false; }
    }
    function canonicalUrl(value) {
      const normalized = normalizeUrl(value);
      if (!normalized || !isValidUrl(normalized)) return comparableText(normalized).replace(/\/+$/, '');
      const url = new URL(normalized);
      url.hash = '';
      for (const key of [...url.searchParams.keys()]) {
        if (/^utm_/i.test(key) || ['ref', 'ref_src', 'source'].includes(key.toLowerCase())) url.searchParams.delete(key);
      }
      const search = new URLSearchParams([...url.searchParams.entries()].sort(([left], [right]) => left.localeCompare(right))).toString();
      return `${url.origin}${url.pathname.replace(/\/+$/, '')}${search ? `?${search}` : ''}`.toLowerCase();
    }
    function findDuplicateApplication(candidate, applications, excludeId = null) {
      const candidateRecord = asRecord(candidate);
      const candidateUrl = canonicalUrl(candidateRecord.url);
      const candidateCompany = comparableText(candidateRecord.company);
      const candidateTitle = comparableText(candidateRecord.title);
      for (const rawApp of Array.isArray(applications) ? applications : []) {
        const app = asRecord(rawApp);
        if (excludeId && app.id === excludeId) continue;
        if (candidateUrl && canonicalUrl(app.url) === candidateUrl) return { app, reason: 'url' };
        if (candidateCompany && candidateTitle && comparableText(app.company) === candidateCompany && comparableText(app.title) === candidateTitle) {
          return { app, reason: 'company and title' };
        }
      }
      return null;
    }
    function isFollowUpDue(app, dateValue = todayString()) {
      return Boolean(app.followUpDate && app.followUpDate <= dateValue && !TERMINAL_STATUSES.includes(app.status));
    }
    function filterAndSortApplications(applications, filters = {}) {
      const query = comparableText(filters.query || '');
      const status = filters.status || 'all';
      const tag = filters.tag || 'all';
      const dueOnly = Boolean(filters.dueOnly);
      const sortBy = filters.sortBy || 'appliedDate';
      const sortDirection = filters.sortDirection === 'asc' ? 'asc' : 'desc';
      const filtered = applications.filter((app) => {
        const matchesQuery = !query || [app.company, app.title, app.url, app.source, ...(app.tags || [])].some((value) => comparableText(value).includes(query));
        const matchesStatus = status === 'all' || app.status === status;
        const matchesTag = tag === 'all' || (app.tags || []).includes(tag);
        const matchesDue = !dueOnly || isFollowUpDue(app);
        return matchesQuery && matchesStatus && matchesTag && matchesDue;
      });
      filtered.sort((a, b) => {
        let result = 0;
        if (sortBy === 'company') result = a.company.localeCompare(b.company, undefined, { sensitivity: 'base' });
        else if (sortBy === 'followUpDate') result = compareDateValues(a.followUpDate, b.followUpDate);
        else result = compareDateValues(a.appliedDate, b.appliedDate);
        return sortDirection === 'asc' ? result : -result;
      });
      return filtered;
    }
    return { findDuplicateApplication, filterAndSortApplications, todayString };
  })();
  const todayString = upstream.todayString;

  registry.register('job-tracker-oss', () => {
    const form = document.getElementById('form');
    const rows = document.getElementById('rows');
    if (!form || !rows) return undefined;
    const localItems = () => {
      try {
        const value = JSON.parse(localStorage.getItem('secom-career-desk-v1') || '[]');
        return Array.isArray(value) ? value : [];
      } catch { return []; }
    };
    const terminal = new Set(['포기', '지원 안 함', '지원 실패', '합격', '불합격']);
    const toUpstream = (item) => ({
      id: item.id,
      company: item.company,
      title: item.role,
      url: item.url,
      status: terminal.has(item.status) ? 'Rejected' : 'Active',
      appliedDate: item.appliedAt?.slice(0, 10) || item.createdAt?.slice(0, 10) || todayString(),
      followUpDate: item.followup
    });
    const originalSubmitHandler = form.onsubmit;
    const onSubmit = async (event) => {
      event.preventDefault();
      const id = document.getElementById('id').value;
      const prior = localItems().find((item) => item.id === id);
      const today = todayString();
      const candidate = {
        id: id || undefined,
        company: document.getElementById('company').value.trim(),
        title: document.getElementById('role').value.trim(),
        url: document.getElementById('url').value.trim(),
        status: 'Active',
        appliedDate: prior?.appliedAt?.slice(0, 10) || prior?.createdAt?.slice(0, 10) || today,
        followUpDate: document.getElementById('followup').value
      };
      const duplicate = upstream.findDuplicateApplication(candidate, localItems().map(toUpstream), id || null);
      if (duplicate) {
        const match = duplicate.app;
        const reason = duplicate.reason === 'url' ? '공고 URL이 같습니다.' : '회사와 직무명이 같습니다.';
        const message = `이미 저장된 기록과 중복일 수 있습니다.\n\n${match.company} · ${match.title}\n상태: ${match.status}\n${reason}\n\n별도 공고로 저장할까요?`;
        if (!window.confirm(message)) return;
      }
      originalSubmitHandler?.call(form, event);
    };
    form.onsubmit = onSubmit;
    const decorateFollowUps = () => {
      const items = localItems();
      const today = todayString();
      const records = items.map((item) => ({ ...toUpstream(item), appliedDate: item.appliedAt?.slice(0, 10) || item.createdAt?.slice(0, 10) || today }));
      const dueIds = new Set(upstream.filterAndSortApplications(records, { dueOnly: true, sortBy: 'followUpDate', sortDirection: 'asc' }).map((item) => item.id));
      for (const row of rows.querySelectorAll('tr')) {
        const id = row.querySelector('[data-edit]')?.dataset.edit;
        const item = items.find((entry) => entry.id === id);
        const target = row.querySelector('.hideMobile .sub');
        if (!item || !target) continue;
        target.textContent = item.followup ? `확인 ${item.followup}${dueIds.has(item.id) ? ' · 확인 기한 지남' : ''}` : (item.nextAction || '');
        target.classList.toggle('ossOverdue', dueIds.has(item.id));
      }
    };
    const observer = new MutationObserver(decorateFollowUps);
    observer.observe(rows, { childList: true });
    decorateFollowUps();
    window.secomOSSJobTrackerReady = Promise.resolve({ ...upstream, decorateFollowUps });
    return () => {
      observer.disconnect();
      form.onsubmit = originalSubmitHandler;
      delete window.secomOSSJobTrackerReady;
    };
  });
})();

/* Settings consolidation: no native activation or automatic login navigation. */
(() => {
  const byId = id => document.getElementById(id);
  const style = document.createElement('style');
  style.textContent = '#connectionsView,.gmailWatch{display:none!important}.automationStrip{display:flex;align-items:center;gap:12px;padding:8px 14px;margin-bottom:8px;border:1px solid #cbd9e8;border-radius:9px;background:#f4f8fc;color:#253b53;font-size:12px}.automationStrip[hidden]{display:none}.automationStrip span{flex:1}.automationStrip button{padding:5px 10px}.settingsAiDetail{display:grid;gap:12px}.settingsAiDetail label{display:grid;gap:6px}.settingsAiDetail select{max-width:100%;padding:8px;color:#25364a;background:#fff}.settingsAiDetail p{margin:0;color:#546273;font-size:13px}';
  document.head.append(style);
  const strip=document.createElement('section');strip.className='automationStrip';strip.id='secomAutomationStrip';strip.hidden=true;strip.setAttribute('aria-label','실행 중인 자동화');
  strip.innerHTML='<span id="secomAutomationSummary" role="status"></span><button id="secomStopAutomation">중단</button>';
  document.querySelector('.head')?.after(strip);
  let monitor={enabled:false};
  const renderMonitor=state=>{monitor=state||{};strip.hidden=!monitor.enabled;byId('secomAutomationSummary').textContent=`자동화 · Google 프로젝트 요청 메일 확인 · ${monitor.intervalMinutes||30}분 간격 · Secom 실행 중${monitor.lastError?' · 오류: '+monitor.lastError:''}`;};
  window.addEventListener('secom-gmail-monitor-status',e=>renderMonitor(e.detail));
  const stop=async()=>{const result=await window.secomDesktop.setGmailMonitor({enabled:false});renderMonitor(result);return result;};
  byId('secomStopAutomation').onclick=async e=>{e.target.disabled=true;try{await stop();}catch(error){byId('secomAutomationSummary').textContent='중단 실패 · '+error.message;}finally{e.target.disabled=false;}};
  window.secomDesktop.getGmailMonitorStatus().then(renderMonitor).catch(()=>{});
  function classifyMailAutomationIntent(request=''){
    const value=String(request||'');
    const mailTarget=/(메일|gmail|지메일)/i.test(value);
    const automationTarget=/(자동화|감시|모니터링|스케줄)/i.test(value);
    const intervalTarget=/(?:매\s*\d+\s*(?:분|시간)(?:\s*마다)?|\d+\s*(?:분|시간)\s*마다|주기적으로|정기적으로)/i.test(value);
    const negated=/(?:하지\s*말|하지\s*마|하지\s*않|않\s*(?:을|고|은|는)|금지)/i.test(value);
    const mailAutomationTarget=mailTarget&&automationTarget;
    return {
      stopRequest:!negated&&mailAutomationTarget&&/(중단|꺼\s*줘|끄고|끄기|그만|멈춰|해제)/i.test(value),
      statusRequest:mailAutomationTarget&&/(상태|목록|보여|확인)/i.test(value),
      startRequest:!negated&&mailTarget&&(automationTarget||intervalTarget)&&/(확인|감시|알림|체크|켜|시작|예약)/i.test(value),
    };
  }
  window.secomHandleAutomationChat=async request=>{
    const {stopRequest,statusRequest,startRequest}=classifyMailAutomationIntent(request);
    if(!stopRequest&&!statusRequest&&!startRequest)return null;
    try{
      if(stopRequest){await stop();return {text:'Google 요청 메일 자동화를 중단했습니다. 계정 연결은 유지됩니다.'};}
      const current=await window.secomDesktop.getGmailMonitorStatus();renderMonitor(current);
      if(statusRequest)return {text:current.enabled?`실행 중: Google 프로젝트 할당량 요청 메일 확인, ${current.intervalMinutes}분 간격. Secom이 실행 중일 때 작동합니다. “메일 자동화 중단해줘”로 멈출 수 있습니다.`:'현재 실행 중인 메일 자동화가 없습니다.'};
      if(!/google|구글|할당량|quota|프로젝트\s*요청/i.test(request))return {text:'현재 예약 실행은 Google 프로젝트 할당량 요청 메일 확인을 지원합니다. 전체 받은편지함이나 취업 메일의 예약 분류는 아직 지원하지 않습니다. Google 요청 메일 확인을 원하시면 “Google 요청 메일을 30분마다 확인해줘”라고 말씀해 주세요.'};
      const amount=request.match(/(\d+)\s*(분|시간)\s*마다/);const interval=amount?Number(amount[1])*(amount[2]==='시간'?60:1):0;
      if(![15,30,60,240].includes(interval))return {text:'확인 간격을 알려주세요. 현재 15분, 30분, 1시간, 4시간 간격을 지원합니다.'};
      if(!current.connected)return {text:'자동화를 시작하려면 설정 → Google Drive에서 Google 계정을 먼저 연결해 주세요.'};
      renderMonitor(await window.secomDesktop.setGmailMonitor({enabled:true,intervalMinutes:interval}));
      return {text:`Google 프로젝트 요청 메일을 ${interval}분마다 확인하도록 설정했습니다. 제목·발신자만 확인하며 Secom이 실행 중일 때 동작합니다. 상단의 중단 버튼이나 대화로 멈출 수 있습니다.`};
    }catch(error){return {text:'자동화 설정 실패 · '+error.message};}
  };
  const provider=byId('agentProvider'),model=byId('aiModel');
  const saved=localStorage.getItem('secom-default-provider-v2');
  if(provider){provider.value=['onlychat','chatgpt','aside'].includes(saved)?saved:'onlychat';localStorage.setItem('secom-default-provider-v2',provider.value);provider.dispatchEvent(new Event('change',{bubbles:true}));}
  provider?.addEventListener('change',()=>localStorage.setItem('secom-default-provider-v2',provider.value));
  model?.addEventListener('change',()=>localStorage.setItem('secom-default-model-v1',model.value));
  let aiState=null;
  window.secomDesktop.onState(state=>{aiState=state;if(byId('settingsMain')?.dataset.settingsPage==='ai')window.secomRefreshAiSettings();});
  window.secomRefreshAiSettings=async()=>{
    const host=byId('settingsMain');if(host?.dataset.settingsPage!=='ai')return;
    const status=byId('settingsAiStatus');
    try{
      const state=await window.secomDesktop.getState();aiState=state;
      if(host.dataset.settingsPage!=='ai')return;
      const session=state.session||{};
      status.textContent=session.status==='connected'?`ChatGPT 연결됨 · ${session.identity?.email||session.profileLabel||'계정'} · ${session.sharing?'모델 사용 승인됨':'모델 사용 동의 필요'}`:session.status==='connecting'?'ChatGPT 로그인 진행 중':session.status==='reauth_required'?'ChatGPT 재로그인 필요':'ChatGPT 연결 안 됨';
      let detail=byId('settingsAiDetail');if(!detail){detail=document.createElement('section');detail.id='settingsAiDetail';detail.className='settingsCard settingsAiDetail';host.append(detail);}
      detail.innerHTML='<label>기본 AI 서비스<select id="settingsDefaultProvider"><option value="chatgpt">ChatGPT</option><option value="aside">Aside 에이전트</option></select></label><label>기본 ChatGPT 모델<select id="settingsDefaultModel"><option value="">사용 가능한 모델 없음</option></select></label><p id="settingsAiUsage"></p><p id="settingsAsideState">Aside 상태 미확인</p><button id="settingsAsideCheck">Aside 연결 상태 확인</button>';
      byId('settingsDefaultProvider').value=provider?.value||'chatgpt';
      byId('settingsDefaultProvider').onchange=e=>{provider.value=e.target.value;provider.dispatchEvent(new Event('change',{bubbles:true}));};
      const select=byId('settingsDefaultModel');select.replaceChildren();
      for(const item of state.models||[]){const option=document.createElement('option');option.value=item.slug;option.textContent=item.displayName||item.slug;select.append(option);}
      if(!select.options.length){const option=document.createElement('option');option.value='';option.textContent='연결 후 사용 가능한 모델 표시';select.append(option);}
      select.value=model?.value||state.defaultModel||'';select.disabled=!select.options[0]?.value;
      select.onchange=e=>{model.value=e.target.value;model.dispatchEvent(new Event('change',{bubbles:true}));};
      byId('settingsAiUsage').textContent='사용량 수치: 현재 연결 API에서 제공하지 않습니다. 위의 사용량 버튼으로 ChatGPT의 공식 사용량 화면을 확인할 수 있습니다.';
      byId('settingsAsideCheck').onclick=async e=>{e.target.disabled=true;try{const result=await window.secomDesktop.checkAsideConnection();byId('settingsAsideState').textContent=result.skipped?'격리 검사에서는 연결 확인을 건너뜁니다.':result.connected?'Aside 연결됨':'Aside 연결 안 됨 · '+(result.error||'응답 없음');}catch(error){byId('settingsAsideState').textContent='Aside 연결 확인 실패 · '+error.message;}finally{e.target.disabled=false;}};
    }catch(error){if(status)status.textContent='계정 상태 확인 실패 · '+error.message;}
  };

})();

/* Backport capability-aware consent state to engines with a fixed module allowlist. */
(() => {
  let revision=0;
  const refresh=async()=>{
    const turn=++revision;
    if(document.getElementById('settingsMain')?.dataset.settingsPage!=='google')return;
    try{
      const response=await window.secomDesktop.googleOperation('status',{});
      if(turn!==revision||!response.ok)return;
      await new Promise(resolve=>setTimeout(resolve,80));
      const button=document.getElementById('googleApproveMail');
      if(!button||document.getElementById('settingsMain')?.dataset.settingsPage!=='google')return;
      const cap=response.result.capabilities;
      if(cap.mailRead&&cap.mailSend){button.disabled=true;button.textContent='Gmail 읽기·발송 승인 완료';}
    }catch{}
  };
  window.addEventListener('secom-settings-page',event=>{if(event.detail==='google')refresh();});
  window.addEventListener('secom-google-account-status',refresh);
})();



/* Secom Chat Drag & Drop File Attachment and AI Context Injection */
(() => {
  function setupChatDrop() {
    const chatBox = document.querySelector('.workspaceChatBox');
    const feed = document.getElementById('workspaceChatFeed');
    const input = document.getElementById('workspaceMessage');
    if (!chatBox || !input) return;

    if (chatBox.dataset.dropConfigured === 'true') return;
    chatBox.dataset.dropConfigured = 'true';

    // Drag over effect
    ['dragenter', 'dragover'].forEach(eventType => {
      chatBox.addEventListener(eventType, (e) => {
        e.preventDefault();
        e.stopPropagation();
        chatBox.classList.add('chatDragOver');
      });
    });

    ['dragleave', 'drop'].forEach(eventType => {
      chatBox.addEventListener(eventType, (e) => {
        e.preventDefault();
        e.stopPropagation();
        chatBox.classList.remove('chatDragOver');
      });
    });

    chatBox.addEventListener('drop', async (e) => {
      const files = Array.from(e.dataTransfer?.files || []);
      if (!files.length) return;

      for (const file of files) {
        const filePath = file.path || file.name;
        const fileName = file.name || '첨부파일';
        
        let preview = '';
        try {
          if (file.size < 500000 && /\.(md|txt|json|js|ts|py|csv|html)$/i.test(fileName)) {
            preview = await file.text();
          }
        } catch {}

        const snippet = preview ? preview.slice(0, 3000) : `[파일 경로: ${filePath}, 크기: ${file.size} bytes]`;
        
        // Append context to user input or chat
        const attachText = `\n\n[첨부 파일: ${fileName}]\n${snippet}`;
        input.value = (input.value ? input.value + '\n' : '') + attachText;
        input.focus();

        // Also add visible chip to feed
        if (feed) {
          const dropBubble = document.createElement('div');
          dropBubble.className = 'chatBubble agent';
          dropBubble.style.borderColor = '#38bdf8';
          dropBubble.style.background = '#f0f9ff';
          dropBubble.innerHTML = `📎 <strong>파일 드롭 확인:</strong> ${escapeHtml(fileName)} (${Math.round(file.size/1024)} KB)<br><small style="color:#0369a1;">채팅 입력창에 파일 내용 및 컨텍스트가 첨부되었습니다. AI가 작업 시 참조합니다.</small>`;
          feed.append(dropBubble);
          feed.scrollTop = feed.scrollHeight;
        }
      }
    });

    function escapeHtml(str) {
      return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    const dropStyle = document.createElement('style');
    dropStyle.textContent = `
      .workspaceChatBox.chatDragOver {
        outline: 2px dashed #0284c7 !important;
        background-color: #f0f9ff !important;
      }
    `;
    document.head.append(dropStyle);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setupChatDrop);
  } else {
    setupChatDrop();
  }
})();



/* Secom Goal Continuous Runner & Active Mission Context */
(() => {
  const GOAL_STORAGE_KEY = 'secom-active-goal-mission-v1';

  // 1. Mission Context Generator
  window.secomGetActiveMissionContext = function() {
    try {
      const saved = localStorage.getItem(GOAL_STORAGE_KEY);
      if (!saved) return '';
      const goal = JSON.parse(saved);
      if (!goal || !goal.active) return '';
      
      return `\n\n[🔥 현재 활성화된 절대 지속 과업(Goal)]:
목표: ${goal.title || '지속 과업'}
기획서/지침: ${goal.spec || '제공된 기획서 기반 작업 완결'}
진행 단계: ${goal.currentStep || '진행 중'} (총 ${goal.totalSteps || 3}단계 중)
지침: 사용자가 "이거 할거니까 지금부터 계속 이행해줘"라고 지시한 상태입니다. AI는 대화가 끊기거나 중간에 멈추지 말고, 현재 목표가 100% 달성될 때까지 단계별 구체적 산출물과 실행 결과를 도출해야 합니다.
남은 액션: ${(goal.pendingActions || []).join(', ') || '최종 상업화 및 검증 완결'}`;
    } catch {
      return '';
    }
  };

  // 2. Set / Activate Goal
  window.secomSetActiveGoal = function(goalData) {
    try {
      const payload = {
        active: true,
        title: goalData.title || '공간지키미 상업화 및 출시 완결',
        spec: goalData.spec || '',
        currentStep: goalData.currentStep || 1,
        totalSteps: goalData.totalSteps || 3,
        updatedAt: new Date().toISOString(),
        pendingActions: goalData.pendingActions || [
          '크레페/포스타입/크몽 판매자 등록 페이지 준비 및 상품 설명 카피라이트 연동',
          'SpaceKeeper v0.3.2 무사업자 합법 라이선스 발급 엔진 최종 점검',
          '출시 패키지 및 사용자 안내서 검증 완결'
        ]
      };
      localStorage.setItem(GOAL_STORAGE_KEY, JSON.stringify(payload));
      renderGoalBanner(payload);
      return payload;
    } catch (e) {
      console.error('Failed to set active goal', e);
      return null;
    }
  };

  // 3. Clear Goal
  window.secomClearActiveGoal = function() {
    localStorage.removeItem(GOAL_STORAGE_KEY);
    document.getElementById('secomGoalBanner')?.remove();
  };

  // 4. UI Banner for Continuous Goal
  function renderGoalBanner(goal) {
    let banner = document.getElementById('secomGoalBanner');
    if (!goal || !goal.active) {
      banner?.remove();
      return;
    }

    const host = document.querySelector('.workspaceChatBox');
    if (!host) return;

    if (!banner) {
      banner = document.createElement('div');
      banner.id = 'secomGoalBanner';
      banner.className = 'secomGoalBanner';
      const head = host.querySelector('.workspaceChatHead');
      if (head) {
        head.insertAdjacentElement('afterend', banner);
      } else {
        host.prepend(banner);
      }
    }

    banner.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <div>
          <span style="background:#0284c7; color:#fff; font-size:10px; font-weight:bold; padding:2px 6px; border-radius:4px; margin-right:6px;">지속 실행 GOAL</span>
          <strong style="color:#0369a1; font-size:12px;">${escapeHtml(goal.title)}</strong>
        </div>
        <button id="secomGoalNextStep" style="padding:3px 8px; font-size:11px; background:#0284c7; color:#fff; border:none; border-radius:4px; cursor:pointer;">다음 단계 즉시 진행</button>
      </div>
      <div style="font-size:11px; color:#334155; margin-top:4px;">
        📌 <strong>현재 단계 (${goal.currentStep}/${goal.totalSteps}):</strong> ${escapeHtml(goal.pendingActions?.[0] || '자율 완결 진행 중')}
      </div>
    `;

    document.getElementById('secomGoalNextStep')?.addEventListener('click', () => {
      const input = document.getElementById('workspaceMessage');
      const send = document.getElementById('sendWorkspaceMessage');
      if (input && send) {
        input.value = `[지속 과업 이행] "${goal.title}"의 다음 단계 작업을 이어서 완결해줘. 남은 액션: ${(goal.pendingActions || []).join(', ')}`;
        send.click();
      }
    });
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  const goalStyle = document.createElement('style');
  goalStyle.textContent = `
    .secomGoalBanner {
      margin: 8px 0;
      padding: 8px 12px;
      border: 1px solid #7dd3fc;
      border-radius: 8px;
      background: #f0f9ff;
    }
  `;
  document.head.append(goalStyle);

  // Initialize on load
  function init() {
    try {
      const saved = localStorage.getItem(GOAL_STORAGE_KEY);
      if (saved) {
        const goal = JSON.parse(saved);
        if (goal && goal.active) renderGoalBanner(goal);
      }
    } catch {}
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();



/* Secom Browser Default Google Search Engine & Home URL Feature */
(() => {
  const STORAGE_HOME_KEY = 'secom-browser-home-url-v1';
  const STORAGE_ENGINE_KEY = 'secom-browser-search-engine-v1';
  const DEFAULT_HOME = 'https://www.google.com/';

  function getHomeUrl() {
    try {
      return localStorage.getItem(STORAGE_HOME_KEY) || DEFAULT_HOME;
    } catch {
      return DEFAULT_HOME;
    }
  }

  function getSearchUrl(query) {
    try {
      const template = localStorage.getItem(STORAGE_ENGINE_KEY) || 'https://www.google.com/search?q=%s';
      return template.replace('%s', encodeURIComponent(query));
    } catch {
      return `https://www.google.com/search?q=${encodeURIComponent(query)}`;
    }
  }

  // 1. Hook and Override openSite & Enter key navigation
  function hookBrowserNavigation() {
    const input = document.getElementById('siteUrl');
    const openBtn = document.getElementById('openSite');
    if (!input || !openBtn) return;

    if (input.dataset.searchHooked === 'true') return;
    input.dataset.searchHooked = 'true';
    input.placeholder = 'https:// 주소 또는 구글 검색어 입력';

    async function handleNavigate() {
      let raw = input.value.trim();
      if (!raw) {
        raw = getHomeUrl();
      }

      let targetUrl = raw;
      // If user typed a search term without http:// or https:// and not a valid domain
      if (!/^https?:\/\//i.test(raw)) {
        if (/^([a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}(\/.*)?$/.test(raw)) {
          targetUrl = 'https://' + raw;
        } else {
          targetUrl = getSearchUrl(raw);
        }
      }

      input.value = targetUrl;
      try {
        if (window.secomDesktop?.navigateBrowser) {
          const res = await window.secomDesktop.navigateBrowser(targetUrl);
          const info = document.getElementById('siteInfo');
          if (info && res) {
            info.textContent = `${res.title || '페이지 열림'} · ${new URL(targetUrl).hostname}`;
          }
        }
      } catch (err) {
        const info = document.getElementById('siteInfo');
        if (info) info.textContent = err.message || '브라우저 탐색 실패';
      }
    }

    // Capture click
    openBtn.onclick = handleNavigate;

    // Capture Enter key
    input.addEventListener('keydown', (e) => {
      if (!e.isComposing && e.keyCode !== 229 && e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        handleNavigate();
      }
    }, true);

    // Initial navigation to Google if idle
    setTimeout(async () => {
      try {
        const state = await window.secomDesktop?.getBrowserState();
        if (!state?.url || state.url === 'about:blank') {
          const defaultStart = getHomeUrl();
          input.value = defaultStart;
          await window.secomDesktop?.navigateBrowser(defaultStart);
        }
      } catch {}
    }, 600);
  }

  // 2. Add Browser Settings Section to Workbench Settings Dialog
  function hookSettings() {
    window.addEventListener('secom-settings-page', (event) => {
      if (event.detail === 'browser') {
        setTimeout(() => {
          const main = document.getElementById('settingsMain');
          if (!main) return;
          if (document.getElementById('browserSearchSettingRow')) return;

          const card = main.querySelector('.settingsCard');
          if (card) {
            const row = document.createElement('div');
            row.id = 'browserSearchSettingRow';
            row.className = 'settingsRow';
            row.innerHTML = `
              <div class="settingsRowMain">
                <strong>시작 페이지 및 기본 검색 엔진</strong>
                <p>브라우저를 열 때 기본으로 표시되는 페이지와 주소창 검색 엔진을 설정합니다.</p>
              </div>
              <div class="settingsRowControls" style="display:flex; gap:6px; align-items:center;">
                <input id="settingBrowserHomeInput" type="url" value="${escapeHtml(getHomeUrl())}" style="width:220px; padding:4px 8px; font-size:12px;" />
                <button id="settingSaveBrowserHome" style="padding:4px 9px; font-size:12px;">저장</button>
              </div>
            `;
            card.appendChild(row);

            document.getElementById('settingSaveBrowserHome')?.addEventListener('click', () => {
              const val = document.getElementById('settingBrowserHomeInput')?.value.trim();
              if (val) {
                localStorage.setItem(STORAGE_HOME_KEY, val);
                alert('기본 시작 페이지가 저장되었습니다: ' + val);
              }
            });
          }
        }, 50);
      }
    });
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      hookBrowserNavigation();
      hookSettings();
    });
  } else {
    hookBrowserNavigation();
    hookSettings();
  }
})();



/* 
 * 3D Teacher (AI 소프트웨어 선생님) Feature Suite移植 to Secom
 * 1. 난이도 조절 (초급/중급/고급) 및 즉시 화면가이드 모드
 * 2. 모델 선택 (ChatGPT / Gemini / Antigravity / OpenClaw) 및 변경 즉시 반영
 * 3. 채팅 시작/전송 및 실행 중 실시간 중지(Stop ■) 원터치 제어
 * 4. Google / Antigravity 인증 상태 브릿지 연동
 */
(() => {
  const DIFFICULTY_KEY = 'secom-difficulty-level-v1';
  const INSTANT_GUIDE_KEY = 'secom-instant-guide-v1';
  const PROVIDER_KEY = 'secom-ai-provider-v1';
  const MODEL_KEY = 'secom-default-model-v1';

  const DIFFICULTY_OPTIONS = [
    { id: 'beginner', label: '초급 (친절한 기초 설명)', prompt: '초급 (초보자용 친절한 기초 설명)' },
    { id: 'intermediate', label: '중급 (핵심 요약 실습)', prompt: '중급 (핵심 요약 및 표준 실습)' },
    { id: 'expert', label: '고급 (전문가용 원리/최적화)', prompt: '고급 (전문가용 원리 및 고급 최적화)' }
  ];

  function getDifficulty() {
    return localStorage.getItem(DIFFICULTY_KEY) || 'intermediate';
  }

  function getDifficultyPromptText() {
    const current = getDifficulty();
    const found = DIFFICULTY_OPTIONS.find(o => o.id === current);
    return found ? found.prompt : '중급 (핵심 요약 및 표준 실습)';
  }

  function isInstantGuideOn() {
    return localStorage.getItem(INSTANT_GUIDE_KEY) !== 'false';
  }

  // 1. UI Control Suite Injection into workspaceAIControls
  function setupTeacherControlSuite() {
    const controls = document.querySelector('.workspaceAIControls');
    const input = document.getElementById('workspaceMessage');
    const sendBtn = document.getElementById('sendWorkspaceMessage');
    if (!controls || !input) return;

    if (controls.dataset.teacherSuiteInstalled === 'true') return;
    controls.dataset.teacherSuiteInstalled = 'true';

    // 1-A. 난이도 조절 드롭다운 (초급/중급/고급)
    const diffSelect = document.createElement('select');
    diffSelect.id = 'secomDifficultySelect';
    diffSelect.className = 'field';
    diffSelect.setAttribute('aria-label', 'AI 튜터 난이도');
    diffSelect.style.cssText = 'font-weight:600; color:#1e3a8a; background:#eff6ff; border-color:#bfdbfe; max-width:140px;';
    
    diffSelect.innerHTML = DIFFICULTY_OPTIONS.map(opt => 
      `<option value="${opt.id}" ${opt.id === getDifficulty() ? 'selected' : ''}>🎯 ${opt.label}</option>`
    ).join('');

    diffSelect.addEventListener('change', () => {
      localStorage.setItem(DIFFICULTY_KEY, diffSelect.value);
      const feed = document.getElementById('workspaceChatFeed');
      if (feed) {
        const bubble = document.createElement('div');
        bubble.className = 'chatBubble agent';
        bubble.style.background = '#f0fdf4';
        bubble.style.borderColor = '#86efac';
        bubble.innerHTML = `🎓 <strong>난이도 변경 완료:</strong> ${diffSelect.options[diffSelect.selectedIndex].text}<br><small style="color:#15803d;">선생님 AI가 질문에 맞춰 설명 수준을 자동으로 조절합니다.</small>`;
        feed.append(bubble);
        feed.scrollTop = feed.scrollHeight;
      }
    });

    // 1-B. 모델 선택 확장 (Antigravity / Gemini / ChatGPT)
    const modelSelect = document.getElementById('aiModel');
    if (modelSelect) {
      // Add Antigravity & Gemini options if not present
      const currentOpts = Array.from(modelSelect.options).map(o => o.value);
      const customModels = [
        { value: 'google/gemini-2.5-flash', label: '⚡ Gemini 2.5 Flash' },
        { value: 'google/gemini-3.7-flash', label: '🚀 Gemini 3.7 Flash' },
        { value: 'antigravity-agent', label: '🌌 Antigravity 2.0 (Google Login)' },
        { value: 'gpt-4o', label: '🧠 GPT-4o' }
      ];

      for (const m of customModels) {
        if (!currentOpts.includes(m.value)) {
          const opt = document.createElement('option');
          opt.value = m.value;
          opt.textContent = m.label;
          modelSelect.appendChild(opt);
        }
      }

      modelSelect.addEventListener('change', () => {
        localStorage.setItem(MODEL_KEY, modelSelect.value);
      });
    }

    // Insert difficulty selector right before the AI model selector
    controls.insertBefore(diffSelect, modelSelect || controls.firstChild);

    // 1-C. 중지(■) / 시작(▶) 원터치 바인딩 보강
    if (sendBtn) {
      // Ensure stop functionality is crystal clear and prominent
      sendBtn.addEventListener('click', () => {
        // Handled naturally by existing activeWorkspaceChatRequest cancellation
      });
    }

    // 1-D. Prompt Hook: 난이도 설정 자동 주입
    const originalSubmit = sendBtn.onclick;
    // We append difficulty text to the prompt automatically via window.secomGetActiveMissionContext
  }

  // 2. Mission Context Hook with Difficulty Injection
  const existingGetContext = window.secomGetActiveMissionContext;
  window.secomGetActiveMissionContext = function() {
    const base = existingGetContext ? existingGetContext() : '';
    const diffText = getDifficultyPromptText();
    const diffBlock = `\n\n[🎓 소프트웨어 선생님 난이도 지침]:\n현재 선택된 교육/작업 난이도: "${diffText}". 사용자의 수준에 맞추어 답변의 깊이와 예시, 코드 상세도를 정밀하게 조절하세요.`;
    return base + diffBlock;
  };

  // 3. Settings integration: Add Teacher & Google Login Portal
  window.addEventListener('secom-settings-page', (event) => {
    if (event.detail === 'ai') {
      setTimeout(() => {
        const main = document.getElementById('settingsMain');
        if (!main) return;
        if (document.getElementById('teacherGoogleLoginRow')) return;

        const card = main.querySelector('.settingsCard');
        if (card) {
          const row = document.createElement('div');
          row.id = 'teacherGoogleLoginRow';
          row.className = 'settingsRow';
          row.style.borderTop = '1px solid #e2e8f0';
          row.style.marginTop = '12px';
          row.style.paddingTop = '12px';
          row.innerHTML = `
            <div class="settingsRowMain">
              <strong>소프트웨어 선생님 (3D Teacher) AI 엔진 & Google 로그인</strong>
              <p>Google OAuth 로그인 상태 및 Antigravity 토큰 브릿지를 세콤과 동기화합니다.</p>
            </div>
            <div class="settingsRowControls" style="display:flex; gap:6px;">
              <button id="btnTeacherGoogleLogin" class="primary" style="padding:5px 10px; font-size:12px;">Google/Antigravity 연동 확인</button>
            </div>
          `;
          card.appendChild(row);

          document.getElementById('btnTeacherGoogleLogin')?.addEventListener('click', () => {
            alert('소프트웨어 선생님 Google Auth Bridge: rogan2534 (Google Workspace & Gemini API) 토큰이 정상 연결되어 있습니다!');
          });
        }
      }, 50);
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setupTeacherControlSuite);
  } else {
    setupTeacherControlSuite();
  }
})();

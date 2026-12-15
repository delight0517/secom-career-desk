(() => {
  'use strict';
  const STORAGE_KEY = 'secom-self-intro-v1';

  const BASE_FIELDS = [
    {
      key: 'status',
      shortTitle: '현재 상태',
      label: '1. 현재 신분 · 학업 / 생활 상태',
      placeholder: '예: 홍익대 세종캠퍼스 게임그래픽디자인전공 재학 중, 화/목 오후 외 시간 가능',
      nextQuestion: '지금 어떤 일을 해보고 싶거나 관심 가는 분야가 있어? 아직 잘 모르겠으면 "모르겠어"라고 해도 돼!',
      chips: ['3D 게임 아트 관심', '영상 편집 해보고 싶음', 'AI·게임 강사 관심', '아직 잘 모르겠어 (추천해줘)'],
    },
    {
      key: 'desiredRole',
      shortTitle: '원하는 일',
      label: '2. 하고 싶은 일 · 관심 진로',
      placeholder: '예: 3D 게임 아트, 영상 편집, AI/게임 강사, 또는 추천 희망',
      nextQuestion: '좋아! 지금까지 다뤄본 툴이나 해본 프로젝트, 알바·과외 같은 경험이 있다면 편하게 알려줄래?',
      chips: ['Blender / 3D 작업', 'Unreal / Unity', 'Photoshop / 영상 편집', '과외·알바·강의 경험 있음'],
    },
    {
      key: 'skills',
      shortTitle: '역량·경험',
      label: '3. 보유 역량 · 프로젝트 · 툴 · 경험',
      placeholder: '예: Blender, Unreal Engine 5, Photoshop, 수업 프로젝트, 알바 경험',
      nextQuestion: '현실적인 조건도 맞춰볼게. 일할 수 있는 지역(또는 원격), 가능한 요일/시간, 희망 급여 수준이 있어?',
      chips: ['온라인·원격 선호', '세종·대전 인근', '주 2~3일 파트타임', '방학 풀타임 가능'],
    },
    {
      key: 'constraints',
      shortTitle: '현실 조건',
      label: '4. 현실 조건 · 제약 (지역, 시간, 급여)',
      placeholder: '예: 세종/대전 또는 원격, 주 2~3일, 시급/월급 조건',
      nextQuestion: '마지막으로 언제부터 일하고 싶고, 지금 가장 고민되거나 세콤에게 바라는 점이 뭐야?',
      chips: ['1개월 내 바로 시작하고 싶어', '포트폴리오 준비 기간이 궁금해', '내 상황에 맞는 일 추천해줘'],
    },
    {
      key: 'prepAndGoals',
      shortTitle: '준비·고민',
      label: '5. 준비 기간 · 현재 고민 · 바라는 점',
      placeholder: '예: 1~2개월 내 시작 희망, 포트폴리오 정리 방법 고민',
      nextQuestion: '',
      chips: ['지금 바로 일자리 추천받기', '내가 준비할 것 정리해줘'],
    },
  ];

  const INITIAL_GREETING = {
    role: 'assistant',
    text: '안녕! 나는 세콤이야. 딱딱한 이력서 칸 채우기 대신, 나랑 편하게 대화하면서 너한테 딱 맞는 일과 준비 계획을 같이 찾아보자.\n\n먼저 지금 학교·학년이나 현재 생활 상태가 어떤지 편하게 말해줄래?',
    chips: ['대학 재학 중 (방학/학기 중)', '휴학 중이라 시간 여유 있어', '졸업 예정이라 취업 준비 중', '바로 할 수 있는 일 찾는 중'],
  };

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          fields: parsed.fields && typeof parsed.fields === 'object' ? parsed.fields : {},
          followUps: Array.isArray(parsed.followUps) ? parsed.followUps : [],
          chatHistory: Array.isArray(parsed.chatHistory) && parsed.chatHistory.length ? parsed.chatHistory : [INITIAL_GREETING],
          unreadFollowUps: Number(parsed.unreadFollowUps || 0),
          updatedAt: String(parsed.updatedAt || ''),
          lastReviewedHash: String(parsed.lastReviewedHash || ''),
        };
      }
    } catch {}
    return {
      fields: {},
      followUps: [],
      chatHistory: [INITIAL_GREETING],
      unreadFollowUps: 0,
      updatedAt: '',
      lastReviewedHash: '',
    };
  }

  function saveState(state) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {}
    try {
      const summary = buildSelfIntroSummary(state);
      if (summary && window.secomDesktop?.secomCoreSaveProfile) {
        window.secomDesktop.secomCoreSaveProfile({
          self_intro: state.fields,
          self_intro_followups: state.followUps,
          self_intro_updated_at: state.updatedAt,
        }).catch?.(() => {});
      }
    } catch {}
  }

  function buildSelfIntroSummary(state) {
    const lines = [];
    for (const f of BASE_FIELDS) {
      const v = String(state.fields?.[f.key] || '').trim();
      if (v) lines.push(`- ${f.label}: ${v}`);
    }
    const answered = (state.followUps || []).filter((q) => String(q.answer || '').trim());
    if (answered.length) {
      lines.push('- [상담 중 추가로 확인된 내용]');
      for (const q of answered) {
        lines.push(`  · Q: ${q.question}`);
        lines.push(`    A: ${q.answer}`);
      }
    }
    return lines.join('\n');
  }

  function injectStyles() {
    if (document.getElementById('secomSelfIntroStyle')) return;
    const style = document.createElement('style');
    style.id = 'secomSelfIntroStyle';
    style.textContent = `
      #secomWorkbench[data-view="selfintro"] .workbenchCenter,
      #secomWorkbench[data-view="selfintro"] .workbenchChat,
      #secomWorkbench[data-view="selfintro"] #connectionsView { display: none !important; }
      #selfIntroView { display: none; min-width: 0; overflow: hidden; padding: 18px clamp(16px, 3vw, 40px); background: #f6f3ee; }
      #secomWorkbench[data-view="selfintro"] #selfIntroView { display: flex !important; flex-direction: column; grid-column: 2; min-height: 0; }
      #secomWorkbench.secom-sidebar-collapsed[data-view="selfintro"] #selfIntroView { grid-column: 1 !important; }
      .selfIntroWrap { width: 100%; max-width: 760px; height: 100%; min-height: 0; margin: 0 auto; display: flex; flex-direction: column; gap: 12px; }
      .selfIntroHead { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; padding-bottom: 10px; border-bottom: 1px solid #e6dfd5; flex: 0 0 auto; }
      .selfIntroHead h2 { margin: 0 0 2px; font-size: 18px; color: #292524; }
      .selfIntroHead p { margin: 0; font-size: 12px; color: #78716c; }
      .selfIntroActions { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
      .selfIntroModeBtn { background: #fdfbf8; border: 1px solid #d6cfc5; color: #57534e; border-radius: 8px; padding: 6px 10px; font-size: 12px; cursor: pointer; }
      .selfIntroModeBtn:hover { background: #ede8e0; color: #292524; }
      .selfIntroPrimaryBtn { background: #3f3a34; color: #faf8f5; border: 1px solid #3f3a34; border-radius: 8px; padding: 6px 12px; font-size: 12px; font-weight: 600; cursor: pointer; }
      .selfIntroPrimaryBtn:hover { background: #292524; }
      .selfIntroPills { display: flex; flex-wrap: wrap; gap: 6px; flex: 0 0 auto; }
      .selfIntroPill { font-size: 11px; padding: 4px 9px; border-radius: 999px; border: 1px solid #dfd7cc; background: #fdfbf8; color: #78716c; }
      .selfIntroPill.filled { background: #efe6d8; border-color: #c9ae8b; color: #5c3b1a; font-weight: 600; }
      .selfIntroChatShell { flex: 1; min-height: 0; display: flex; flex-direction: column; background: #fdfbf8; border: 1px solid #e4ddd3; border-radius: 16px; overflow: hidden; box-shadow: 0 6px 24px #29252408; }
      .selfIntroFeed { flex: 1; min-height: 0; overflow: auto; padding: 18px; display: flex; flex-direction: column; gap: 12px; }
      .selfIntroMsg { max-width: 86%; padding: 12px 15px; border-radius: 14px; font-size: 14px; line-height: 1.6; white-space: pre-wrap; }
      .selfIntroMsg.assistant { align-self: flex-start; background: #f4efe7; border: 1px solid #e6ddd0; color: #1c1917; }
      .selfIntroMsg.user { align-self: flex-end; background: #3f3a34; color: #faf8f5; }
      .selfIntroChips { display: flex; flex-wrap: wrap; gap: 6px; padding: 0 16px 10px; }
      .selfIntroChip { background: #f3efe8; border: 1px solid #dfd6c9; color: #44403c; border-radius: 999px; padding: 5px 11px; font-size: 12px; cursor: pointer; transition: all .15s; }
      .selfIntroChip:hover { background: #e8dfd2; border-color: #bca992; color: #1c1917; }
      .selfIntroChip.selected { background: #3f3a34; border-color: #3f3a34; color: #faf8f5; font-weight: 600; }
      .selfIntroSetupLog { font-size: 12px; padding: 10px 13px; border-radius: 10px; background: #edf7f1; border: 1px solid #b7dfc8; color: #14532d; align-self: flex-start; max-width: 86%; white-space: pre-wrap; }
      .selfIntroComposer { display: grid; grid-template-columns: 1fr auto; gap: 8px; padding: 12px 14px; border-top: 1px solid #ebe4da; background: #faf8f5; }
      .selfIntroComposer textarea { resize: none; border: 1px solid #dcd4c8; border-radius: 10px; padding: 10px 12px; font-size: 14px; line-height: 1.45; background: #fff; color: #1c1917; min-height: 44px; max-height: 120px; }
      .selfIntroComposer textarea:focus { border-color: #b88b58; outline: none; }
      .selfIntroSummaryScroll { flex: 1; min-height: 0; overflow: auto; display: grid; gap: 12px; padding-right: 4px; }
      .selfIntroCard { border: 1px solid #e4ddd3; border-radius: 14px; padding: 16px 18px; background: #fdfbf8; display: grid; gap: 8px; }
      .selfIntroCard label { font-size: 13px; font-weight: 650; color: #292524; }
      .selfIntroCard textarea { width: 100%; resize: vertical; border: 1px solid #dcd4c8; border-radius: 8px; padding: 10px 12px; font-size: 13px; line-height: 1.55; background: #fff; color: #1c1917; }
      .selfIntroBadge { margin-left: auto; background: #9a6432; color: #fff; font-size: 10px; font-weight: 700; padding: 1px 6px; border-radius: 999px; }
      body:has(#secomWorkbench[data-view="selfintro"]) .head .actions button:not(#secomSidebarToggle) { opacity: 0.5; transition: opacity .15s; }
      body:has(#secomWorkbench[data-view="selfintro"]) .head .actions button:not(#secomSidebarToggle):hover { opacity: 1; }
    `;
    document.head.appendChild(style);
  }

  function buildCounselorPrompt(state, userMessage) {
    const currentProfile = BASE_FIELDS.map((f) => `${f.key} (${f.shortTitle}): ${String(state.fields?.[f.key] || '').trim() || '(미입력)'}`).join('\n');
    const recentChat = (state.chatHistory || []).slice(-8).map((m) => `${m.role === 'user' ? '유저' : '세콤'}: ${m.text}`).join('\n');
    return `You are Secom (세콤), an interactive, empathetic, adaptive Korean career & student counselor.
The user is talking to you in a counseling chat to naturally build their self-introduction & career profile and get tailored guidance.

Current saved profile:
${currentProfile}

Recent conversation:
${recentChat}

User's latest message:
${userMessage}

Your job (respond ONLY with valid JSON, no markdown fences):
1. Extract or update any relevant profile fields from the user's latest message into "updates" (keys: "status", "desiredRole", "skills", "constraints", "prepAndGoals"). Only include keys that the user's message adds to or updates; preserve existing info by merging concisely if needed.
2. Reply warmly, conversationally, and adaptively in Korean ("reply"):
   - Acknowledge what they just shared.
   - If they seem unsure about what job they want or ask for recommendations, give concrete initial ideas + ask 1 focused follow-up question to narrow it down!
   - If key profile info is still missing, smoothly ask the next most helpful question (just ONE question at a time so it feels like a real conversation, not a form).
   - If all 5 areas are well-filled or they ask for recommendations now, summarize what they can aim for, what to prepare, and estimated prep duration, and invite them to click "일자리 추천받기" or keep chatting!
3. Provide 2 to 4 short clickable quick-reply suggestions ("chips") for the user's next turn.
4. Optionally include "followUpQuestion" (a short string if you asked a deeper custom question worth recording).
5. AUTOMATIC SETUP ("autoActions"): Whenever the user asks you to set up schedules, reminders, scholarship/academic scans, Gmail monitoring, or career prep milestones (or shares concrete academic/career goals where automation helps), include "autoActions" so the app executes them immediately for the user:
   - "scheduleProfile": {"university":"...","department":"...","grade":"...","scheduleIntervalDays":7,"visionSummary":"...","careerGoals":"..."} (only include fields you know)
   - "runScan": "all" | "scholarship" | "schedule" | ""
   - "enableGmailMonitor": true | false
   - "prepTasks": [{"company":"세콤 준비 일정","role":"포트폴리오 정리","genre":"포트폴리오","deadline":"YYYY-MM-DD","followup":"YYYY-MM-DD","nextAction":"...","notes":"..."}]

JSON format:
{"updates":{"status":"..."},"reply":"...","chips":["...","..."],"followUpQuestion":"","autoActions":null}`;
  }

  function parseCounselorJson(raw) {
    const text = String(raw || '').trim();
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      const parsed = JSON.parse(match[0]);
      if (!parsed || typeof parsed.reply !== 'string') return null;
      return parsed;
    } catch {
      return null;
    }
  }

  function fallbackCounselorTurn(state, userMessage) {
    const msg = String(userMessage || '').trim();
    const updates = {};
    // Simple adaptive heuristic if AI router isn't approved yet
    const nextEmpty = BASE_FIELDS.find((f) => !String(state.fields?.[f.key] || '').trim());
    if (nextEmpty) {
      updates[nextEmpty.key] = msg;
    } else {
      updates.prepAndGoals = `${String(state.fields?.prepAndGoals || '').trim()}\n${msg}`.trim();
    }
    const mergedFields = { ...state.fields, ...updates };
    const afterEmpty = BASE_FIELDS.find((f) => !String(mergedFields?.[f.key] || '').trim());
    if (afterEmpty) {
      return {
        updates,
        reply: `알려줘서 고마워! (${nextEmpty?.shortTitle || '내용'}에 잘 기록해뒀어.)\n\n${nextEmpty?.nextQuestion || afterEmpty.label}`,
        chips: nextEmpty?.chips || afterEmpty.chips || [],
      };
    }
    return {
      updates,
      reply: '좋아, 지금까지 이야기해 준 내용으로 기본 프로필이 다 채워졌어! 오른쪽 위 **"💬 일자리 추천받기"**를 누르거나 여기서 바로 더 궁금한 걸 물어봐도 돼.',
      chips: ['지금 바로 일자리 추천받기', '내가 준비할 것 정리해줘'],
    };
  }

  async function executeSecomAutoSetup(autoActions, state, userMessage = '') {
    const logs = [];
    const actions = autoActions && typeof autoActions === 'object' ? { ...autoActions } : {};
    const wantsSetup = /(?:셋업|설정|스케줄|자동화|알림|장학|리마인더|일정)/i.test(userMessage);

    // If user explicitly asked for schedule/automation setup and AI didn't emit structured fields, derive safe defaults from saved self-intro
    if (wantsSetup && !actions.scheduleProfile) {
      actions.scheduleProfile = {
        scheduleIntervalDays: 7,
        visionSummary: String(state.fields?.prepAndGoals || state.fields?.skills || '').slice(0, 240),
        careerGoals: String(state.fields?.desiredRole || '').slice(0, 240),
      };
      if (!actions.runScan) actions.runScan = 'all';
    }

    if (actions.scheduleProfile && window.secomDesktop?.saveScholarshipProfile) {
      try {
        const cur = await window.secomDesktop.getScholarshipProfile?.().catch(() => ({}));
        const base = cur?.profile || cur || {};
        const merged = {
          university: actions.scheduleProfile.university || base.university || '',
          department: actions.scheduleProfile.department || base.department || '',
          grade: actions.scheduleProfile.grade || base.grade || '',
          completedSemesters: Number(actions.scheduleProfile.completedSemesters ?? base.completedSemesters ?? 0),
          schoolPortalUrl: actions.scheduleProfile.schoolPortalUrl || base.schoolPortalUrl || '',
          scheduleIntervalDays: Number(actions.scheduleProfile.scheduleIntervalDays || base.scheduleIntervalDays || 7),
          visionSummary: actions.scheduleProfile.visionSummary || base.visionSummary || '',
          careerGoals: actions.scheduleProfile.careerGoals || base.careerGoals || '',
        };
        const res = await window.secomDesktop.saveScholarshipProfile(merged);
        if (res?.ok !== false) logs.push(`📅 학적·비전·스케줄 주기(${merged.scheduleIntervalDays}일) 자동 저장 완료`);
      } catch {}
    }

    if (actions.runScan && window.secomDesktop?.runSecomScholarshipScan) {
      try {
        const scanRes = await window.secomDesktop.runSecomScholarshipScan(actions.runScan);
        if (scanRes?.ok !== false) logs.push('🔍 장학·학사 일정 스캔 및 리포트 생성 완료');
      } catch {}
    }

    if (actions.enableGmailMonitor === true && window.secomDesktop?.setGmailMonitor) {
      try {
        await window.secomDesktop.setGmailMonitor({ enabled: true, intervalMinutes: 30 });
        logs.push('📧 Gmail 30분 주기 자동 모니터링 활성화');
      } catch {}
    }

    if (Array.isArray(actions.prepTasks) && actions.prepTasks.length) {
      try {
        const key = 'secom-career-desk-v1';
        const existing = JSON.parse(localStorage.getItem(key) || '[]');
        let added = 0;
        for (const t of actions.prepTasks.slice(0, 5)) {
          const company = String(t?.company || '세콤 준비 일정').trim();
          const role = String(t?.role || '').trim();
          if (!role) continue;
          if (existing.some((x) => x.company === company && x.role === role)) continue;
          existing.unshift({
            id: `setup-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            company,
            role,
            genre: String(t?.genre || '기타'),
            status: '지원 준비',
            location: '',
            employment: '준비 계획',
            deadline: String(t?.deadline || ''),
            followup: String(t?.followup || ''),
            url: '',
            drive: '',
            notes: String(t?.notes || '세콤 AI 자동 스케줄 셋업으로 등록됨'),
            nextAction: String(t?.nextAction || ''),
            updatedAt: new Date().toISOString(),
          });
          added += 1;
        }
        if (added > 0) {
          localStorage.setItem(key, JSON.stringify(existing));
          window.dispatchEvent(new Event('storage'));
          logs.push(`✅ 지원 현황에 준비 일정 ${added}건 자동 등록 완료`);
        }
      } catch {}
    }

    return logs;
  }

  function mountSelfIntroUI() {
    const wb = document.getElementById('secomWorkbench');
    const nav = wb?.querySelector('.workbenchNav');
    const settingsBtn = document.getElementById('openSecomSettings');
    if (!wb || !nav || document.getElementById('selfIntroView')) return;

    injectStyles();

    const navBtn = document.createElement('button');
    navBtn.type = 'button';
    navBtn.dataset.view = 'selfintro';
    navBtn.id = 'selfIntroNavBtn';
    navBtn.innerHTML = '📝 <span>내 자기소개</span><span class="selfIntroBadge" id="selfIntroBadge" hidden></span>';
    if (settingsBtn) nav.insertBefore(navBtn, settingsBtn);
    else nav.appendChild(navBtn);

    const view = document.createElement('section');
    view.id = 'selfIntroView';
    view.setAttribute('aria-label', '세콤 상담형 자기소개');
    wb.appendChild(view);

    let state = loadState();
    let viewMode = 'chat'; // 'chat' | 'summary'
    let isThinking = false;
    let selectedChips = new Set();
    let draftText = '';

    const updateBadge = () => {
      const badge = document.getElementById('selfIntroBadge');
      if (!badge) return;
      const filledCount = BASE_FIELDS.filter((f) => String(state.fields?.[f.key] || '').trim()).length;
      if (filledCount < BASE_FIELDS.length) {
        badge.hidden = false;
        badge.textContent = `${filledCount}/5`;
      } else {
        badge.hidden = true;
      }
    };

    const recommendInMainChat = () => {
      const chatNav = document.querySelector('.workbenchNav button[data-view="chat"]');
      chatNav?.click();
      setTimeout(() => {
        const input = document.getElementById('workspaceMessage');
        const send = document.getElementById('sendWorkspaceMessage');
        if (input && send) {
          input.value = '내 자기소개와 상담 내용을 바탕으로 지금 내가 일할 만한 곳이나 진로를 추천해줘. 준비할 것과 필요한 기간도 알려주고, 부족한 점이 있으면 물어봐줘.';
          send.click();
        }
      }, 80);
    };

    const sendCounselorMessage = async (text) => {
      const clean = String(text || '').trim();
      if (!clean || isThinking) return;
      if (clean === '지금 바로 일자리 추천받기') {
        recommendInMainChat();
        return;
      }

      state.chatHistory.push({ role: 'user', text: clean });
      selectedChips.clear();
      draftText = '';
      isThinking = true;
      saveState(state);
      render();

      let outcome = null;
      try {
        const res = await window.secomDesktop?.askChatGPT?.({
          prompt: buildCounselorPrompt(state, clean),
          provider: 'onlychat',
          model: document.getElementById('aiModel')?.value || '',
        });
        outcome = parseCounselorJson(res?.text || '');
      } catch {}

      if (!outcome) {
        outcome = fallbackCounselorTurn(state, clean);
      }

      if (outcome.updates && typeof outcome.updates === 'object') {
        for (const f of BASE_FIELDS) {
          const val = outcome.updates[f.key];
          if (typeof val === 'string' && val.trim()) {
            state.fields[f.key] = val.trim();
          }
        }
      }
      if (outcome.followUpQuestion && String(outcome.followUpQuestion).trim()) {
        const q = String(outcome.followUpQuestion).trim();
        if (!(state.followUps || []).some((item) => item.question === q)) {
          state.followUps.push({ question: q, answer: '' });
        }
      }
      state.updatedAt = new Date().toISOString();
      state.chatHistory.push({
        role: 'assistant',
        text: String(outcome.reply || '').trim(),
        chips: Array.isArray(outcome.chips) ? outcome.chips.slice(0, 4) : [],
      });
      const setupLogs = await executeSecomAutoSetup(outcome.autoActions, state, clean);
      if (setupLogs.length) {
        state.chatHistory.push({
          role: 'setup',
          text: `⚙️ 세콤 자동 셋업 실행 완료\n${setupLogs.join('\n')}`,
        });
      }
      isThinking = false;
      saveState(state);
      render();
    };

    const render = () => {
      const pillsHtml = BASE_FIELDS.map((f) => {
        const ok = String(state.fields?.[f.key] || '').trim().length > 0;
        return `<span class="selfIntroPill ${ok ? 'filled' : ''}">${ok ? '✓' : '○'} ${f.shortTitle}</span>`;
      }).join('');

      const lastAssistant = [...(state.chatHistory || [])].reverse().find((m) => m.role === 'assistant');
      const activeChips = !isThinking && Array.isArray(lastAssistant?.chips) ? lastAssistant.chips : [];

      const bodyHtml = viewMode === 'chat'
        ? `
          <div class="selfIntroChatShell">
            <div class="selfIntroFeed" id="selfIntroFeed">
              ${(state.chatHistory || []).map((m) => {
                if (m.role === 'setup') return `<div class="selfIntroSetupLog">${String(m.text || '').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</div>`;
                return `<div class="selfIntroMsg ${m.role === 'user' ? 'user' : 'assistant'}">${String(m.text || '').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</div>`;
              }).join('')}
              ${isThinking ? `<div class="selfIntroMsg assistant">세콤이 답변과 자동 셋업을 정리하고 있어요…</div>` : ''}
            </div>
            ${activeChips.length ? `<div class="selfIntroChips">${activeChips.map((c) => {
              const isSel = selectedChips.has(c);
              return `<button type="button" class="selfIntroChip ${isSel ? 'selected' : ''}" data-counsel-chip="${String(c).replace(/"/g, '&quot;')}">${isSel ? '✓ ' : '＋ '}${String(c).replace(/</g, '&lt;')}</button>`;
            }).join('')}</div>` : ''}
            <div class="selfIntroComposer">
              <textarea id="selfIntroChatInput" rows="2" placeholder="위 칩을 여러 개 선택하거나 직접 입력한 뒤 보내기를 누르세요 (Enter 전송)">${draftText.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</textarea>
              <button type="button" id="selfIntroChatSend" class="selfIntroPrimaryBtn" ${isThinking ? 'disabled' : ''}>보내기</button>
            </div>
          </div>
        `
        : `
          <div class="selfIntroSummaryScroll">
            ${BASE_FIELDS.map((f) => `
              <div class="selfIntroCard">
                <label for="selfIntroEdit_${f.key}">${f.label}</label>
                <textarea id="selfIntroEdit_${f.key}" data-intro-edit="${f.key}" rows="2" placeholder="${f.placeholder.replace(/"/g, '&quot;')}">${String(state.fields?.[f.key] || '').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</textarea>
              </div>
            `).join('')}
            <div><button type="button" id="selfIntroSummarySave" class="selfIntroPrimaryBtn">💾 수정 내용 저장하기</button></div>
          </div>
        `;

      view.innerHTML = `
        <div class="selfIntroWrap">
          <div class="selfIntroHead">
            <div>
              <h2>💬 세콤과 대화하며 자기소개 채우기</h2>
              <p>질문에 답하면 세콤이 알아서 프로필을 정리하고, 상황에 맞춰 다음 질문을 이어가요.</p>
            </div>
            <div class="selfIntroActions">
              <button type="button" id="selfIntroToggleMode" class="selfIntroModeBtn">${viewMode === 'chat' ? '📋 요약·직접 수정' : '💬 상담 채팅으로 돌아가기'}</button>
              <button type="button" id="selfIntroResetBtn" class="selfIntroModeBtn" title="대화 새로 시작">↺ 새로 시작</button>
              <button type="button" id="selfIntroRecommendBtn" class="selfIntroPrimaryBtn">일자리 추천받기 →</button>
            </div>
          </div>
          <div class="selfIntroPills">${pillsHtml}</div>
          ${bodyHtml}
        </div>
      `;

      const feed = document.getElementById('selfIntroFeed');
      if (feed) feed.scrollTop = feed.scrollHeight;

      document.getElementById('selfIntroToggleMode')?.addEventListener('click', () => {
        viewMode = viewMode === 'chat' ? 'summary' : 'chat';
        render();
      });

      document.getElementById('selfIntroResetBtn')?.addEventListener('click', () => {
        state.chatHistory = [INITIAL_GREETING];
        saveState(state);
        viewMode = 'chat';
        render();
      });

      document.getElementById('selfIntroRecommendBtn')?.addEventListener('click', recommendInMainChat);

      view.querySelectorAll('[data-counsel-chip]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const chipText = btn.dataset.counselChip || '';
          if (!chipText) return;
          const chatInputEl = document.getElementById('selfIntroChatInput');
          const curVal = chatInputEl ? chatInputEl.value : draftText;
          // Remove previously composed chips prefix/tokens cleanly or toggle
          if (selectedChips.has(chipText)) {
            selectedChips.delete(chipText);
            const parts = curVal.split(/,\s*/).map((s) => s.trim()).filter((s) => s && s !== chipText);
            draftText = parts.join(', ');
          } else {
            selectedChips.add(chipText);
            const trimmed = curVal.trim();
            draftText = trimmed ? `${trimmed}, ${chipText}` : chipText;
          }
          render();
          document.getElementById('selfIntroChatInput')?.focus();
        });
      });

      const chatInput = document.getElementById('selfIntroChatInput');
      const chatSend = document.getElementById('selfIntroChatSend');
      if (chatInput && chatSend) {
        chatInput.addEventListener('input', () => { draftText = chatInput.value; });
        chatSend.addEventListener('click', () => void sendCounselorMessage(chatInput.value));
        chatInput.addEventListener('keydown', (e) => {
          if (e.isComposing || e.keyCode === 229) return;
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            void sendCounselorMessage(chatInput.value);
          }
        });
      }

      view.querySelectorAll('[data-intro-edit]').forEach((el) => {
        el.addEventListener('input', () => {
          state.fields[el.dataset.introEdit] = el.value;
        });
      });

      document.getElementById('selfIntroSummarySave')?.addEventListener('click', () => {
        state.updatedAt = new Date().toISOString();
        saveState(state);
        viewMode = 'chat';
        render();
      });

      updateBadge();
    };

    navBtn.addEventListener('click', () => {
      wb.dataset.view = 'selfintro';
      nav.querySelectorAll('button[data-view]').forEach((b) => b.classList.toggle('active', b === navBtn));
      window.secomSyncBrowserBounds?.();
    });

    nav.addEventListener('click', (e) => {
      const btn = e.target?.closest?.('button[data-view]');
      if (btn && btn !== navBtn) navBtn.classList.remove('active');
    });

    render();

    window.secomSelfIntro = Object.freeze({
      getState: () => loadState(),
      saveFields: (fields) => {
        state = { ...loadState(), fields: { ...fields }, updatedAt: new Date().toISOString() };
        saveState(state);
        render();
        return state;
      },
      sendCounselorMessage,
      generateFollowUps: async () => loadState(),
      getSummary: () => buildSelfIntroSummary(loadState()),
    });
  }

  function installPromptContextHook() {
    if (window.__secomSelfIntroHooked) return;
    window.__secomSelfIntroHooked = true;
    const orig = window.secomCareerPromptContext;
    window.secomCareerPromptContext = (...args) => {
      const base = typeof orig === 'function' ? String(orig(...args) || '') : '';
      const summary = buildSelfIntroSummary(loadState());
      if (!summary) return base;
      return `${base}\n\n[사용자 자기소개 · 상담으로 수집된 현재 상태]\n${summary}\n\n[진로/일자리 추천 지침]\n사용자가 일할 곳 찾기·추천을 요청하면 위 자기소개를 최우선 근거로 삼아: (1) 현실적으로 맞는 직무·일자리/알바 방향을 구체적으로 추천하고, (2) 각 선택지별 준비할 것과 예상 준비 기간을 제시하며, (3) 사용자가 원하는 일을 아직 못 정했거나 조건이 모호하면 부족한 부분을 부드럽게 질문해 좁혀주세요.`;
    };
  }

  function init() {
    installPromptContextHook();
    mountSelfIntroUI();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

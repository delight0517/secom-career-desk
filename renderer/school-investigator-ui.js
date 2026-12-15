(() => {
  'use strict';
  const SCHEDULE_KEY = 'secom-custom-schedule-v1';
  const FLOW_KEY = 'secom-school-flow-v1';
  const STUDENT_SURVEY_KEY = 'secom-student-survey-v1';

  const SCHOOL_URL_PRESETS = [
    { match: /홍익|hongik/i, portal: 'https://cn.hongik.ac.kr/', notice: 'https://www.hongik.ac.kr/kr/newscenter/notice.do', name: '홍익대학교' },
    { match: /서울대/i, portal: 'https://my.snu.ac.kr/', notice: 'https://www.snu.ac.kr/snunow/notice/generals', name: '서울대학교' },
    { match: /연세/i, portal: 'https://portal.yonsei.ac.kr/', notice: 'https://www.yonsei.ac.kr/sc/support/notice.jsp', name: '연세대학교' },
    { match: /고려/i, portal: 'https://portal.korea.ac.kr/', notice: 'https://www.korea.ac.kr/', name: '고려대학교' },
  ];

  function loadSchedules() {
    try {
      const raw = localStorage.getItem(SCHEDULE_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }

  function saveSchedules(items) {
    try {
      localStorage.setItem(SCHEDULE_KEY, JSON.stringify(items));
      window.dispatchEvent(new CustomEvent('secom-schedule-updated', { detail: { count: items.length } }));
    } catch {}
  }

  function loadFlow() {
    try {
      const raw = localStorage.getItem(FLOW_KEY);
      return raw ? JSON.parse(raw) : { active: false, step: 'idle', university: '', department: '', grade: '', portalUrl: '', topics: '', intervalDays: 7 };
    } catch {
      return { active: false, step: 'idle', university: '', department: '', grade: '', portalUrl: '', topics: '', intervalDays: 7 };
    }
  }

  function saveFlow(flow) {
    try { localStorage.setItem(FLOW_KEY, JSON.stringify(flow)); } catch {}
  }

  function loadSurvey() {
    try {
      const raw = localStorage.getItem(STUDENT_SURVEY_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return {
        status: parsed.status || 'unanswered',
        university: parsed.university || '',
        portalUrl: parsed.portalUrl || '',
        completedAt: parsed.completedAt || '',
        lastResultSummary: parsed.lastResultSummary || '',
      };
    } catch {
      return { status: 'unanswered', university: '', portalUrl: '', completedAt: '', lastResultSummary: '' };
    }
  }

  function saveSurvey(survey) {
    try { localStorage.setItem(STUDENT_SURVEY_KEY, JSON.stringify(survey)); } catch {}
  }

  function appendAgentActivity(text, kind = 'progress') {
    const log = document.getElementById('agentActivityLog');
    if (!log) return;
    const empty = log.querySelector('.activityEmpty');
    if (empty) empty.remove();
    const li = document.createElement('li');
    li.className = `activityEntry ${kind}`;
    const time = document.createElement('time');
    time.textContent = new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
    const span = document.createElement('span');
    span.textContent = text;
    li.append(time, span);
    log.prepend(li);
  }

  async function syncItemToClassCalendar(item) {
    if (!item?.dueDate || !/^\d{4}-\d{2}-\d{2}$/.test(String(item.dueDate))) return false;
    if (!window.secomDesktop?.saveClassSchedule) return false;
    try {
      const res = await window.secomDesktop.saveClassSchedule({
        title: String(item.title || '').slice(0, 120),
        instructor: '',
        location: String(item.category || '학교·과제').slice(0, 160),
        startDate: item.dueDate,
        startTime: '09:00',
        durationMinutes: 60,
        recurrence: 'once',
        endDate: '',
        weekdays: [],
        exceptions: {},
        source: null,
      });
      return Boolean(res?.ok);
    } catch {
      return false;
    }
  }

  function inferSchoolFromContext() {
    let text = '';
    try {
      const si = JSON.parse(localStorage.getItem('secom-self-intro-v1') || '{}');
      text += ' ' + Object.values(si?.fields || {}).join(' ');
    } catch {}
    const preset = SCHOOL_URL_PRESETS.find((p) => p.match.test(text));
    const gradeMatch = text.match(/([1-6])\s*학년/);
    const deptMatch = text.match(/([가-힣A-Za-z0-9]+(?:전공|학과|학부))/);
    return {
      university: preset?.name || '',
      department: deptMatch ? deptMatch[1] : '',
      grade: gradeMatch ? `${gradeMatch[1]}학년` : '',
      portalUrl: preset?.portal || preset?.notice || '',
      noticeUrl: preset?.notice || '',
    };
  }

  function extractFromMessage(msg, cur) {
    const next = { ...cur };
    const urlMatch = msg.match(/https?:\/\/[^\s]+/i);
    if (urlMatch) next.portalUrl = urlMatch[0];

    const preset = SCHOOL_URL_PRESETS.find((p) => p.match.test(msg));
    if (preset) {
      next.university = preset.name;
      if (!next.portalUrl) next.portalUrl = /공지/i.test(msg) ? preset.notice : preset.portal;
    } else if (/([가-힣A-Za-z0-9]+대학교?)/.test(msg)) {
      const m = msg.match(/([가-힣A-Za-z0-9]+대학교?)/);
      if (m && m[1].length >= 3) next.university = m[1];
    }

    const gradeMatch = msg.match(/([1-6])\s*학년/);
    if (gradeMatch) next.grade = `${gradeMatch[1]}학년`;
    else if (/졸업\s*예정|막학기|4학년/i.test(msg) && !next.grade) next.grade = '4학년(졸업예정)';

    const deptMatch = msg.match(/([가-힣A-Za-z0-9]+(?:전공|학과|학부))/);
    if (deptMatch) {
      next.department = deptMatch[1];
    } else if (preset && gradeMatch) {
      const between = msg.match(/(?:대학교?|대)\s+([가-힣A-Za-z0-9·\s]{2,24}?)\s*[1-6]\s*학년/);
      if (between && between[1]) next.department = between[1].trim();
    }

    const topics = [];
    if (/공지/i.test(msg)) topics.push('학교 공지');
    if (/과제|숙제|레포트|프로젝트/i.test(msg)) topics.push('과제·마감');
    if (/장학|연구비|BK21|지원금/i.test(msg)) topics.push('장학금');
    if (/시험|중간|기말|학사/i.test(msg)) topics.push('학사·시험 일정');
    if (/학회|논문|CFP|저널|투고/i.test(msg)) topics.push('학회·논문');
    if (/세미나|연구실|랩|콜로키움/i.test(msg)) topics.push('연구·세미나');
    if (/채용|인턴|공고|취업|원티드|이직/i.test(msg)) topics.push('채용·인턴');
    if (/공모전|전시|졸업전시|해커톤/i.test(msg)) topics.push('공모전·전시');

    if (/대학원|석사|박사|연구실|랩실|논문/i.test(msg)) next.userRole = '대학원생';
    else if (/취준|구직|채용|인턴|공채|원티드/i.test(msg)) next.userRole = '취준생';
    else if (/직장인|이직|경력직/i.test(msg)) next.userRole = '직장인';
    else if (/창작|프리랜서|유튜브|전시|공모전/i.test(msg)) next.userRole = '창작자';
    else if (/대학생|학부|수강|클래스넷|중간고사|기말고사/i.test(msg)) next.userRole = '대학생';

    if (topics.length) {
      next.scopeTags = Array.from(new Set(topics));
      next.topics = next.scopeTags.join(', ');
    }
    if (msg.length >= 6 && !/^(예|네|ok|확인)$/i.test(msg)) {
      next.customGoal = msg.slice(0, 180);
    }

    const dayMatch = msg.match(/(\d+)\s*일/);
    if (dayMatch) next.intervalDays = Math.max(1, Math.min(90, Number(dayMatch[1])));
    else if (/매일/i.test(msg)) next.intervalDays = 1;
    else if (/매주|주간/i.test(msg)) next.intervalDays = 7;

    const weekdayMap = [
      { re: /(?:일요일|일(?=\s*[,·/\s]|마다))/g, code: 'Sun', label: '일' },
      { re: /(?:월요일|월(?=\s*[,·/\s]|마다))/g, code: 'Mon', label: '월' },
      { re: /(?:화요일|화(?=\s*[,·/\s]|마다))/g, code: 'Tue', label: '화' },
      { re: /(?:수요일|수(?=\s*[,·/\s]|마다))/g, code: 'Wed', label: '수' },
      { re: /(?:목요일|목(?=\s*[,·/\s]|마다))/g, code: 'Thu', label: '목' },
      { re: /(?:금요일|금(?=\s*[,·/\s]|마다))/g, code: 'Fri', label: '금' },
      { re: /(?:토요일|토(?=\s*[,·/\s]|마다))/g, code: 'Sat', label: '토' },
    ];
    const pickedDays = weekdayMap.filter((w) => w.re.test(msg)).map((w) => w.code);
    if (pickedDays.length) {
      next.weeklySchoolCheckDays = pickedDays;
      next.intervalDays = Math.max(1, Math.floor(7 / pickedDays.length));
    }

    return next;
  }

  function looksLikeLoginPage(page) {
    const txt = `${page?.title || ''} ${page?.text || ''} ${page?.url || ''}`.toLowerCase();
    const hasLoginWord = /로그인|sign in|log in|sso|통합로그인|학번|아이디/i.test(txt);
    const hasNoticeContent = /공지사항|과제|강의실|수강|학사일정|등록|게시판/i.test(txt) && String(page?.text || '').length > 450;
    return hasLoginWord && !hasNoticeContent;
  }

  async function parseScheduleItemsWithAI(page, flow) {
    const fallbackItems = [
      {
        id: `sch-${Date.now()}-1`,
        title: `${flow.university || '학교'} 공지·과제 정기 확인`,
        category: '학교 공지',
        dueDate: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
        repeatDays: Number(flow.intervalDays || 7),
        done: false,
        notes: `${flow.portalUrl || '학교 포털'} 자동 확인 (${flow.grade || '학년 확인'})`,
      },
    ];

    try {
      const prompt = `You are Secom, an academic & schedule assistant.
User profile:
- University: ${flow.university || '미지정'}
- Department: ${flow.department || '미지정'}
- Grade: ${flow.grade || '미지정'}
- Wanted topics: ${flow.topics || '공지, 과제, 학사일정'}

Page read from school portal (${page?.url || ''}):
Title: ${page?.title || ''}
Content excerpt:
${String(page?.text || '').slice(0, 3500)}

Extract concrete announcements, assignments, or deadlines from the page (or create 2-3 practical starter schedule items tailored to the user's university/grade if the page is a general portal home).
Reply ONLY with valid JSON:
{"summary":"한국어 2~3줄 요약","items":[{"title":"...","category":"과제|학교 공지|시험·학사|장학금|개인 일정","dueDate":"YYYY-MM-DD or empty","notes":"..."}]}`;
      const res = await window.secomDesktop?.askChatGPT?.({
        prompt,
        provider: 'onlychat',
        model: document.getElementById('aiModel')?.value || '',
      });
      const match = String(res?.text || '').match(/\{[\s\S]*\}/);
      if (match) {
        const parsed = JSON.parse(match[0]);
        const items = Array.isArray(parsed?.items) ? parsed.items.filter((x) => x?.title).slice(0, 8) : [];
        if (items.length) {
          return {
            summary: String(parsed.summary || ''),
            items: items.map((x, i) => ({
              id: `sch-${Date.now()}-${i}`,
              title: String(x.title).trim(),
              category: String(x.category || '학교 공지'),
              dueDate: String(x.dueDate || ''),
              repeatDays: Number(flow.intervalDays || 7),
              done: false,
              notes: String(x.notes || ''),
            })),
          };
        }
      }
    } catch {}
    return { summary: `${flow.university || '학교'} 포털 기준으로 기본 확인 스케줄을 만들었어요.`, items: fallbackItems };
  }

  async function syncProfileToRust(flow) {
    if (!window.secomDesktop?.saveScholarshipProfile) return;
    try {
      const cur = await window.secomDesktop.getScholarshipProfile?.().catch(() => ({}));
      const base = cur?.profile || cur || {};
      await window.secomDesktop.saveScholarshipProfile({
        university: flow.university || base.university || '',
        department: flow.department || base.department || '',
        grade: flow.grade || base.grade || '',
        completedSemesters: Number(base.completedSemesters ?? 0),
        schoolPortalUrl: flow.portalUrl || base.schoolPortalUrl || '',
        scheduleIntervalDays: Number(flow.intervalDays || base.scheduleIntervalDays || 7),
        weeklySchoolCheckDays: Array.isArray(flow.weeklySchoolCheckDays) && flow.weeklySchoolCheckDays.length
          ? flow.weeklySchoolCheckDays
          : (Array.isArray(base.weeklySchoolCheckDays) && base.weeklySchoolCheckDays.length ? base.weeklySchoolCheckDays : ['Sun', 'Wed']),
        visionSummary: base.visionSummary || `관심 조사: ${flow.topics || '공지·과제·장학'}`,
        careerGoals: base.careerGoals || '',
      });
    } catch {}
  }

  async function openAndCheckSchoolPortal(flow) {
    const url = flow.portalUrl || 'https://www.hongik.ac.kr/kr/newscenter/notice.do';
    try {
      let page = null;
      let via = 'secom-browser';
      if (window.secomDesktop?.read3FUrl) {
        const threeF = await window.secomDesktop.read3FUrl(url).catch(() => null);
        if (threeF?.ok && threeF.text) {
          page = { url: threeF.url || url, title: threeF.title || '', text: threeF.text };
          via = '3f-browser';
        }
      }
      if (!page) {
        await window.secomDesktop?.navigateBrowser?.(url);
        await new Promise((r) => setTimeout(r, 1400));
        page = await window.secomDesktop?.readBrowserPage?.();
      }
      if (looksLikeLoginPage(page)) {
        return { needsLogin: true, via, url, page };
      }
      const parsed = await parseScheduleItemsWithAI(page, flow);
      const existing = loadSchedules();
      const added = [];
      for (const item of parsed.items) {
        if (!existing.some((e) => e.title === item.title)) {
          existing.unshift(item);
          added.push(item);
          if (item.dueDate) await syncItemToClassCalendar(item);
        }
      }
      saveSchedules(existing);
      try { localStorage.setItem('secom-school-last-sync-v1', new Date().toISOString().slice(0, 10)); } catch {}
      return { needsLogin: false, via, url, page, summary: parsed.summary, added };
    } catch (err) {
      return { needsLogin: false, url, error: err?.message || String(err), added: [] };
    }
  }

  async function maybeRunWeeklySchoolAutoSync() {
    const flow = loadFlow();
    if (!flow?.active || !flow?.university) return;
    const todayKey = new Date().toISOString().slice(0, 10);
    let lastSync = '';
    try { lastSync = localStorage.getItem('secom-school-last-sync-v1') || ''; } catch {}
    if (lastSync === todayKey) return;
    const dayCode = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date().getDay()];
    const checkDays = Array.isArray(flow.weeklySchoolCheckDays) && flow.weeklySchoolCheckDays.length
      ? flow.weeklySchoolCheckDays
      : ['Sun', 'Wed'];
    const daysSince = lastSync ? Math.floor((Date.now() - Date.parse(lastSync)) / 86400000) : 999;
    const intervalDue = daysSince >= Math.max(1, Number(flow.intervalDays || 7));
    if (!checkDays.includes(dayCode) && !intervalDue) return;
    await openAndCheckSchoolPortal(flow);
  }

  async function handleSchoolChat(request) {
    const msg = String(request || '').trim();
    let flow = loadFlow();

    const isGuideTrigger = /(?:어떻게\s*(?:써|쓰|사용|시작|해)|사용법|기능.*(?:알려|뭐|설명|소개)|도움말|가이드|뭘\s*할\s*수|처음.*(?:왔|시작|써)|안녕|세콤.*소개|셋업\s*(?:도와|방법|어떻게))/i.test(msg);
    if (isGuideTrigger) {
      const currentSummary = flow.active
        ? `현재 설정: **${flow.userRole || '맞춤'}** · ${flow.university || '소속 미지정'} · 범위(${flow.topics || '기본'}) · ${flow.intervalDays || 7}일 주기`
        : '아직 맞춤 조사·스케줄 셋업이 되어 있지 않습니다.';
      return {
        text: [
          '안녕하세요! **세콤(Secom)** 사용법과 주요 기능을 바로 안내해 드릴게요.',
          '',
          '**1) 세콤에서 할 수 있는 일**',
          '- **📅 내 스케줄 & 수업 알리미 달력**: 학교 공지·과제·시험·학회·채용 일정을 스캔해 캘린더와 하루 전 알림에 자동 연결합니다.',
          '- **▤ 지원 현황 & 경력 자료**: 공고를 저장하고 내 이력서·포트폴리오·자소서 자료와 비교해 지원 준비를 돕습니다.',
          '- **▣ 브라우저 작업**: 3F 브라우저/내장 브라우저로 포털·공고 페이지를 읽어옵니다.',
          '',
          '**2) 지금 채팅에서 바로 셋업하기 (예시처럼 말해보세요!)**',
          '- 대학생: `"홍익대 게임학부 3학년이고 과제·시험·공지 매주 일·수 확인해줘"`',
          '- 대학원생: `"석사 대학원생이고 학회 CFP, 연구실 세미나, 장학금 화·금 체크해줘"`',
          '- 취준생: `"취준생이고 채용·인턴 공고 매일 확인해줘"`',
          '',
          currentSummary,
          '원하시는 신분과 조사 범위를 말씀해 주시면 **즉시 셋업과 백그라운드 동기화**를 시작할게요!',
        ].join('\n'),
        handledBy: 'secom-guide',
      };
    }

    const isRoleOrScopeSetup = /(?:대학생|대학원생|석사|박사|취준생|직장인|창작자|조사\s*범위|구조\s*바꿔|셋업|학회|논문|CFP|세미나|채용|인턴|공모전|졸업전시)/i.test(msg);
    if (isRoleOrScopeSetup && !/(?:회사|지원서|자소서|면접\s*질문)/i.test(msg)) {
      const inferred = inferSchoolFromContext();
      const nextFlow = extractFromMessage(msg, {
        ...flow,
        active: true,
        step: 'active',
        university: flow.university || inferred.university || '',
        portalUrl: flow.portalUrl || inferred.portalUrl || '',
        intervalDays: Number(flow.intervalDays || 7),
      });
      saveFlow(nextFlow);
      saveSurvey({
        ...loadSurvey(),
        status: 'completed',
        userRole: nextFlow.userRole || '맞춤',
        university: nextFlow.university || '',
        portalUrl: nextFlow.portalUrl || '',
        completedAt: new Date().toISOString(),
      });
      await syncProfileToRust(nextFlow);
      window.dispatchEvent(new CustomEvent('secom-schedule-updated', { detail: { reconfigured: true } }));
      if (nextFlow.portalUrl || nextFlow.university) {
        void openAndCheckSchoolPortal(nextFlow).then(async (res) => {
          const added = Array.isArray(res?.added) ? res.added.length : 0;
          try {
            await window.secomDesktop?.notifyUser?.({
              title: '세콤 맞춤 셋업 완료',
              body: `${nextFlow.userRole || '맞춤'} 조사(${nextFlow.topics || '기본'}) 백그라운드 동기화 완료${added ? ` (${added}건 추가)` : ''}`,
            });
          } catch {}
        });
      }
      return {
        text: [
          `✅ 요청하신 대로 **${nextFlow.userRole || '맞춤'}** 기준으로 세콤 조사 범위와 스케줄 구조를 셋업했습니다!`,
          `- **신분/목표**: ${nextFlow.userRole || '맞춤'}`,
          nextFlow.university ? `- **소속/학교**: ${nextFlow.university}${nextFlow.department ? ` ${nextFlow.department}` : ''}${nextFlow.grade ? ` ${nextFlow.grade}` : ''}` : null,
          `- **조사 범위**: ${nextFlow.topics || '학교 공지, 과제·마감, 학사·시험 일정'}`,
          `- **점검 주기**: ${Array.isArray(nextFlow.weeklySchoolCheckDays) && nextFlow.weeklySchoolCheckDays.length ? nextFlow.weeklySchoolCheckDays.join(', ') : `${nextFlow.intervalDays || 7}일마다`}`,
          '',
          '백그라운드에서 첫 스캔과 동기화를 시작했으며, 왼쪽 **📅 내 스케줄** 탭에서도 방금 맞춘 카테고리 구조로 바로 확인할 수 있습니다.',
        ].filter(Boolean).join('\n'),
        handledBy: 'secom-custom-setup',
      };
    }

    const isSchoolTrigger = /(?:학교\s*(?:조사|포털|홈페이지|공지|알아봐|확인|스케줄)|클래스넷|과제\s*스케줄|학사\s*일정|나만의\s*스케줄|내\s*스케줄\s*(?:짜|만들|업데이트)|스케줄.*(?:일[,·\s]*수|업데이트|갱신)|(?:대학교?|홍익대|서울대|연세대|고려대).*[1-6]\s*학년|[1-6]\s*학년.*(?:공지|과제|장학|업데이트|스케줄))/i.test(msg);
    const isFollowUpTrigger = flow.active && /(?:학년|전공|학과|공지|과제|장학|포털|클래스넷|로그인|읽어|확인해|매일|매주|http)/i.test(msg);

    if (!isSchoolTrigger && !isFollowUpTrigger) return null;

    // Seed from existing profile & self-intro if empty
    const inferred = inferSchoolFromContext();
    let rustProf = {};
    try {
      const r = await window.secomDesktop?.getScholarshipProfile?.();
      rustProf = r?.profile || r || {};
    } catch {}

    flow = {
      ...flow,
      active: true,
      university: flow.university || rustProf.university || inferred.university || '',
      department: flow.department || rustProf.department || inferred.department || '',
      grade: flow.grade || rustProf.grade || inferred.grade || '',
      portalUrl: flow.portalUrl || rustProf.schoolPortalUrl || inferred.portalUrl || '',
      intervalDays: Number(flow.intervalDays || rustProf.scheduleIntervalDays || 7),
    };
    flow = extractFromMessage(msg, flow);

    if (flow.university || flow.department || flow.grade || flow.topics) {
      await syncProfileToRust(flow);
    }

    // If user explicitly says they just logged in or asks to read now
    const asksImmediateRead = /(?:방금\s*로그인|로그인\s*(?:했|완료)|지금\s*(?:읽어|확인)|공지\s*읽어)/i.test(msg);

    if (!flow.university || !flow.grade || (!flow.topics && !asksImmediateRead)) {
      flow.step = 'clarifying';
      saveFlow(flow);
      const knownParts = [
        flow.university ? `학교: **${flow.university}**` : null,
        flow.department ? `전공: **${flow.department}**` : null,
        flow.grade ? `학년: **${flow.grade}**` : null,
        flow.topics ? `조사 대상: **${flow.topics}**` : null,
      ].filter(Boolean);

      const missingQuestions = [];
      if (!flow.university) missingQuestions.push('1) 다니는 **대학교 이름** (또는 학교 포털/공지 주소)');
      if (!flow.grade) missingQuestions.push(`${missingQuestions.length + 1}) 현재 **학년** (예: 2학년, 3학년, 졸업예정)`);
      if (!flow.topics) missingQuestions.push(`${missingQuestions.length + 1}) 주로 챙기고 싶은 항목 (**학교 공지 / 과제·마감 / 장학금 / 시험 일정** 중 원하는 것)`);

      return {
        text: `${knownParts.length ? `지금까지 확인된 정보(${knownParts.join(' · ')})를 바탕으로 학교 조사와 맞춤 스케줄을 준비할게!\n\n` : '좋아! 앞으로 내가 학교 공지·과제를 알아서 챙기고 나만의 스케줄까지 만들어 줄게.\n\n'}먼저 아래만 편하게 알려줄래?\n${missingQuestions.join('\n')}\n\n*(한 줄로 편하게 답해도 돼. 답해주면 바로 학교 홈페이지를 열어 확인하고 스케줄을 생성할게!)*`,
      };
    }

    // We have university, grade, and topics! Persist to Rust core and open/check school portal
    await syncProfileToRust(flow);
    const check = await openAndCheckSchoolPortal(flow);
    flow.step = check.needsLogin ? 'awaiting_login' : 'ready';
    saveFlow(flow);

    if (check.needsLogin) {
      return {
        text: `**${flow.university} (${flow.grade}${flow.department ? ` · ${flow.department}` : ''})** 기준으로 프로파일을 저장하고, 옆 **세콤 브라우저**에 학교 포털(${check.url})을 열어두었어.\n\n보안상 비밀번호는 내가 대신 입력하지 않지만, **세콤 브라우저는 로그인 세션이 영구 유지**돼.\n👉 지금 한 번만 직접 로그인한 뒤 **"방금 로그인했어, 공지 읽어줘"**라고 말해주면, 바로 공지와 과제를 읽어 **\`📅 내 스케줄\`**을 자동으로 생성해 줄게!`,
      };
    }

    if (check.error) {
      return {
        text: `**${flow.university} (${flow.grade})** 설정과 주기(${flow.intervalDays}일)는 저장했는데, 포털(${check.url})을 읽는 중 오류가 났어: ${check.error}\n\n왼쪽 **브라우저 작업** 탭에서 학교 페이지가 제대로 열렸는지 확인한 뒤 다시 말해줘!`,
      };
    }

    const addedList = (check.added || []).map((x, idx) => `${idx + 1}. [${x.category}] **${x.title}**${x.dueDate ? ` (마감: ${x.dueDate})` : ''}`).join('\n');
    const dayLabels = { Sun: '일', Mon: '월', Tue: '화', Wed: '수', Thu: '목', Fri: '금', Sat: '토' };
    const scheduleDesc = Array.isArray(flow.weeklySchoolCheckDays) && flow.weeklySchoolCheckDays.length
      ? `매주 **${flow.weeklySchoolCheckDays.map((d) => dayLabels[d] || d).join('·')}요일**`
      : `**${flow.intervalDays}일 주기**`;
    return {
      text: `**${flow.university} (${flow.grade}${flow.department ? ` · ${flow.department}` : ''})** 기준으로 학교 페이지를 확인하고 **\`📅 내 스케줄\`**에 등록했어!\n\n${check.summary ? `📌 **요약**: ${check.summary}\n\n` : ''}${addedList ? `🗓️ **새로 추가된 스케줄**:\n${addedList}\n\n` : ''}왼쪽 메뉴의 **\`📅 내 스케줄\`** 탭에서 언제든 확인·체크·수정할 수 있고, ${scheduleDesc}로 자동 업데이트되도록 저장해 두었어!`,
    };
  }

  function injectStyles() {
    if (document.getElementById('secomCustomScheduleStyle')) return;
    const style = document.createElement('style');
    style.id = 'secomCustomScheduleStyle';
    style.textContent = `
      #secomWorkbench[data-view="schedule"] .workbenchCenter,
      #secomWorkbench[data-view="schedule"] .workbenchChat,
      #secomWorkbench[data-view="schedule"] #connectionsView,
      #secomWorkbench[data-view="schedule"] #selfIntroView,
      #secomWorkbench[data-view="schedule"] #careerKitView { display: none !important; }
      #customScheduleView { display: none; min-width: 0; overflow: auto; padding: 22px clamp(18px, 3vw, 40px); background: #f6f3ee; }
      #secomWorkbench[data-view="schedule"] #customScheduleView { display: block !important; grid-column: 2; }
      #secomWorkbench.secom-sidebar-collapsed[data-view="schedule"] #customScheduleView { grid-column: 1 !important; }
      .schWrap { max-width: 820px; margin: 0 auto; display: grid; gap: 14px; }
      .schHead { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; border-bottom: 1px solid #e6dfd5; padding-bottom: 12px; }
      .schHead h2 { margin: 0 0 3px; font-size: 19px; color: #292524; }
      .schHead p { margin: 0; font-size: 12px; color: #78716c; }
      .schActions { display: flex; flex-wrap: wrap; gap: 6px; }
      .schBtn { background: #fdfbf8; border: 1px solid #d6cfc5; color: #44403c; border-radius: 8px; padding: 6px 11px; font-size: 12px; cursor: pointer; }
      .schBtn:hover { background: #ede8e0; }
      .schPrimary { background: #3f3a34; border-color: #3f3a34; color: #faf8f5; font-weight: 600; }
      .schList { display: grid; gap: 10px; }
      .schItem { display: flex; align-items: flex-start; gap: 12px; padding: 14px 16px; border-radius: 12px; background: #fdfbf8; border: 1px solid #e4ddd3; }
      .schItem.done { opacity: 0.58; }
      .schItemMain { flex: 1; min-width: 0; display: grid; gap: 4px; }
      .schItemTitle { font-size: 14px; font-weight: 650; color: #1c1917; }
      .schItem.done .schItemTitle { text-decoration: line-through; }
      .schItemMeta { font-size: 12px; color: #78716c; display: flex; flex-wrap: wrap; gap: 8px; }
      .schTag { background: #efe6d8; color: #5c3b1a; padding: 1px 8px; border-radius: 999px; font-size: 11px; font-weight: 600; }
      .schAddBox { display: grid; grid-template-columns: 1fr 120px 140px auto; gap: 8px; padding: 12px; background: #fdfbf8; border: 1px solid #e4ddd3; border-radius: 12px; }
      .schAddBox input, .schAddBox select { border: 1px solid #dcd4c8; border-radius: 8px; padding: 7px 9px; font-size: 13px; background: #fff; }
      @media (max-width: 720px) { .schAddBox { grid-template-columns: 1fr; } }
      #secomStudentSurveyCard {
        position: fixed;
        right: 18px;
        bottom: 18px;
        z-index: 40;
        width: min(350px, calc(100vw - 32px));
        padding: 14px 16px;
        border-radius: 14px;
        background: #fdfbf8;
        border: 1px solid #dfd4c3;
        box-shadow: 0 12px 32px rgba(28, 25, 23, 0.14);
        color: #292524;
        display: grid;
        gap: 10px;
        font-size: 13px;
      }
      #secomStudentSurveyCard.compact {
        width: auto;
        max-width: min(360px, calc(100vw - 32px));
        padding: 10px 14px;
        background: #f5ece0;
        border-color: #d8c3a5;
      }
      #secomStudentSurveyCard[hidden] { display: none !important; }
      .svHead { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
      .svHead strong { font-size: 14px; color: #1c1917; }
      .svClose { border: 0; background: transparent; color: #78716c; font-size: 16px; line-height: 1; cursor: pointer; padding: 2px 4px; }
      .svBody { margin: 0; font-size: 12px; line-height: 1.5; color: #57534e; }
      .svInput { width: 100%; box-sizing: border-box; border: 1px solid #d6cfc5; border-radius: 8px; padding: 7px 10px; font-size: 12px; background: #fff; color: #1c1917; }
      .svActions { display: flex; flex-wrap: wrap; gap: 6px; justify-content: flex-end; }
      .svDot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: #b45309; margin-right: 6px; animation: svPulse 1.2s infinite; }
      @keyframes svPulse { 50% { opacity: 0.35; } }
    `;
    document.head.appendChild(style);
  }

  function mountScheduleView() {
    const wb = document.getElementById('secomWorkbench');
    const nav = wb?.querySelector('.workbenchNav');
    const settingsBtn = document.getElementById('openSecomSettings');
    if (!wb || !nav || document.getElementById('customScheduleView')) return;

    injectStyles();

    const navBtn = document.createElement('button');
    navBtn.type = 'button';
    navBtn.dataset.view = 'schedule';
    navBtn.id = 'customScheduleNavBtn';
    navBtn.innerHTML = '📅 <span>내 스케줄</span>';
    if (settingsBtn) nav.insertBefore(navBtn, settingsBtn);
    else nav.appendChild(navBtn);

    const view = document.createElement('section');
    view.id = 'customScheduleView';
    view.setAttribute('aria-label', '나만의 학교·과제 스케줄');
    wb.appendChild(view);

    let statusNotice = '';
    let activeCategoryFilter = '전체';

    const render = () => {
      const items = loadSchedules();
      const flow = loadFlow();
      const scopeTags = Array.isArray(flow.scopeTags) && flow.scopeTags.length
        ? flow.scopeTags
        : (flow.topics ? String(flow.topics).split(',').map((s) => s.trim()).filter(Boolean) : []);
      const itemCats = Array.from(new Set(items.map((x) => x.category).filter(Boolean)));
      const filterChips = ['전체', ...Array.from(new Set([...scopeTags, ...itemCats]))];
      const visibleItems = activeCategoryFilter === '전체'
        ? items
        : items.filter((x) => String(x.category || '').includes(activeCategoryFilter) || String(x.title || '').includes(activeCategoryFilter));
      const roleLabel = flow.userRole ? `${flow.userRole} 맞춤` : '나만의';
      view.innerHTML = `
        <div class="schWrap">
          <div class="schHead">
            <div>
              <h2>📅 ${roleLabel} 조사 · 스케줄</h2>
              <p>${flow.university || flow.customGoal ? `${flow.university ? `${flow.university} · ` : ''}${flow.grade ? `${flow.grade} · ` : ''}${scopeTags.length ? scopeTags.join(', ') : '맞춤 범위'} · ${flow.intervalDays || 7}일 주기` : '대화로 신분과 원하는 조사 범위를 말하면 앱 구조와 자동 스캔 범위가 맞춤 변경됩니다.'}</p>
            </div>
            <div class="schActions">
              <button type="button" id="schOpenSurvey" class="schBtn">🎯 맞춤 대화 셋업</button>
              <button type="button" id="schOpenCalendar" class="schBtn">📆 수업 알리미 달력 열기</button>
              <button type="button" id="schSyncNow" class="schBtn schPrimary">🔄 지금 스캔·동기화</button>
              <button type="button" id="schOpenPortal" class="schBtn">🌐 소스 열기</button>
            </div>
          </div>
          <div class="schAddBox" style="grid-template-columns:1fr auto">
            <input id="schReconfigInput" placeholder="대화로 조사 범위·구조 바꾸기 (예: 대학원생이고 학회 CFP, 연구실 세미나만 화·금 체크해줘)">
            <button type="button" id="schReconfigBtn" class="schBtn schPrimary">💬 범위 적용</button>
          </div>
          ${filterChips.length > 1 ? `
            <div class="schActions" role="tablist" aria-label="조사 범위 카테고리">
              ${filterChips.map((chip) => `
                <button type="button" class="schBtn ${activeCategoryFilter === chip ? 'schPrimary' : ''}" data-sch-cat="${String(chip).replace(/"/g, '&quot;')}">${String(chip).replace(/</g, '&lt;')}</button>
              `).join('')}
            </div>
          ` : ''}
          ${statusNotice ? `<div class="schItem" style="background:#f5ece0;border-color:#e3cfb6;color:#5c3b1a;font-size:13px">${statusNotice}</div>` : ''}
          <div class="schAddBox">
            <input id="schNewTitle" placeholder="새 과제 / 일정 제목 (예: 게임기획 중간 과제)">
            <select id="schNewCat"><option>과제</option><option>학교 공지</option><option>시험·학사</option><option>장학금</option><option>학회·논문</option><option>채용·인턴</option><option>개인 일정</option></select>
            <input id="schNewDue" type="date" aria-label="마감일">
            <button type="button" id="schAddBtn" class="schBtn schPrimary">＋ 추가</button>
          </div>
          <div class="schList">
            ${visibleItems.length ? visibleItems.map((item) => `
              <div class="schItem ${item.done ? 'done' : ''}" data-sch-id="${item.id}">
                <input type="checkbox" data-sch-toggle="${item.id}" ${item.done ? 'checked' : ''} style="margin-top:4px;width:16px;height:16px;cursor:pointer">
                <div class="schItemMain">
                  <div class="schItemTitle">${String(item.title || '').replace(/</g, '&lt;')}</div>
                  <div class="schItemMeta">
                    <span class="schTag">${String(item.category || '일정').replace(/</g, '&lt;')}</span>
                    ${item.dueDate ? `<span>마감: ${item.dueDate}</span>` : ''}
                    ${item.notes ? `<span>${String(item.notes).replace(/</g, '&lt;')}</span>` : ''}
                  </div>
                </div>
                <button type="button" class="schBtn" data-sch-del="${item.id}">삭제</button>
              </div>
            `).join('') : '<div class="schItem" style="justify-content:center;color:#78716c">아직 등록된 스케줄이 없어요. 위에서 직접 추가하거나 채팅에서 "야 나 앞으로 학교 조사해줘"라고 말해보세요!</div>'}
          </div>
        </div>
      `;

      document.getElementById('schOpenSurvey')?.addEventListener('click', () => {
        window.secomSchoolInvestigator?.openStudentSurvey?.();
      });

      document.getElementById('schReconfigBtn')?.addEventListener('click', async () => {
        const text = document.getElementById('schReconfigInput')?.value?.trim();
        if (!text) return;
        const nextFlow = extractFromMessage(text, { ...loadFlow(), active: true });
        saveFlow(nextFlow);
        await syncProfileToRust(nextFlow);
        activeCategoryFilter = '전체';
        statusNotice = `대화 요청 반영 완료: [${nextFlow.userRole || '맞춤'}] 범위(${nextFlow.topics || '기본'}) · ${nextFlow.intervalDays || 7}일 주기로 구조를 재구성했습니다.`;
        render();
      });

      view.querySelectorAll('[data-sch-cat]').forEach((btn) => {
        btn.addEventListener('click', () => {
          activeCategoryFilter = btn.dataset.schCat || '전체';
          render();
        });
      });

      document.getElementById('schAddBtn')?.addEventListener('click', async () => {
        const title = document.getElementById('schNewTitle')?.value.trim();
        if (!title) return;
        const category = document.getElementById('schNewCat')?.value || '개인 일정';
        const dueDate = document.getElementById('schNewDue')?.value || '';
        const newItem = {
          id: `sch-${Date.now()}`,
          title,
          category,
          dueDate,
          done: false,
          notes: '',
        };
        const next = loadSchedules();
        next.unshift(newItem);
        saveSchedules(next);
        if (dueDate) {
          const synced = await syncItemToClassCalendar(newItem);
          statusNotice = synced
            ? `"${title}" 일정을 추가하고 수업 알리미 달력(${dueDate} · 하루 전 알림)에도 연결했어요.`
            : `"${title}" 일정을 추가했어요.`;
        } else {
          statusNotice = '';
        }
        render();
      });

      document.getElementById('schOpenCalendar')?.addEventListener('click', () => {
        document.getElementById('classCalendarOpen')?.click();
      });

      document.getElementById('schOpenPortal')?.addEventListener('click', async () => {
        const curFlow = loadFlow();
        const url = curFlow.portalUrl || inferSchoolFromContext().portalUrl || 'https://cn.hongik.ac.kr/';
        document.querySelector('.workbenchNav button[data-view="browser"]')?.click();
        await window.secomDesktop?.navigateBrowser?.(url);
      });

      document.getElementById('schSyncNow')?.addEventListener('click', async () => {
        statusNotice = '학교 포털을 확인하고 새 공지·과제를 분석하는 중이에요…';
        render();
        const curFlow = { ...inferSchoolFromContext(), ...loadFlow() };
        const res = await openAndCheckSchoolPortal(curFlow);
        if (res.needsLogin) {
          statusNotice = '로그인이 필요해요! 왼쪽 "브라우저 작업" 탭에서 한 번 로그인한 뒤 다시 눌러주세요.';
        } else if (res.error) {
          statusNotice = `확인 중 오류가 발생했어요: ${res.error}`;
        } else {
          statusNotice = `확인 완료! 새 일정 ${(res.added || []).length}건을 반영했어요.`;
        }
        render();
      });

      view.querySelectorAll('[data-sch-toggle]').forEach((cb) => {
        cb.addEventListener('change', () => {
          const id = cb.dataset.schToggle;
          const next = loadSchedules().map((x) => x.id === id ? { ...x, done: cb.checked } : x);
          saveSchedules(next);
          render();
        });
      });

      view.querySelectorAll('[data-sch-del]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.schDel;
          const next = loadSchedules().filter((x) => x.id !== id);
          saveSchedules(next);
          render();
        });
      });
    };

    navBtn.addEventListener('click', () => {
      wb.dataset.view = 'schedule';
      nav.querySelectorAll('button[data-view]').forEach((b) => b.classList.toggle('active', b === navBtn));
      window.secomSyncBrowserBounds?.();
      render();
    });

    nav.addEventListener('click', (e) => {
      const btn = e.target?.closest?.('button[data-view]');
      if (btn && btn !== navBtn) navBtn.classList.remove('active');
    });

    window.addEventListener('secom-schedule-updated', () => {
      if (wb.dataset.view === 'schedule') render();
    });
  }

  function mountStudentSurveyCard() {
    injectStyles();
    let card = document.getElementById('secomStudentSurveyCard');
    if (!card) {
      card = document.createElement('aside');
      card.id = 'secomStudentSurveyCard';
      card.setAttribute('aria-label', '대학생 자동 스케줄 설문');
      card.hidden = true;
      document.body.appendChild(card);
    }

    let backgroundSyncPromise = null;

    const runBackgroundStudentSetup = async ({ university = '', portalUrl = '' } = {}) => {
      if (backgroundSyncPromise) return backgroundSyncPromise;
      const inferred = inferSchoolFromContext();
      let flow = loadFlow();
      const matchedPreset = SCHOOL_URL_PRESETS.find((p) => p.match.test(university || flow.university || inferred.university || ''));
      const resolvedUniversity = (university || flow.university || inferred.university || matchedPreset?.name || '홍익대학교').trim();
      const resolvedPortal = (portalUrl || flow.portalUrl || matchedPreset?.notice || matchedPreset?.portal || inferred.portalUrl || 'https://www.hongik.ac.kr/kr/newscenter/notice.do').trim();

      flow = {
        ...flow,
        active: true,
        step: 'active',
        university: resolvedUniversity,
        department: flow.department || inferred.department || '',
        grade: flow.grade || inferred.grade || '',
        portalUrl: resolvedPortal,
        topics: flow.topics || '과제, 학사 일정, 시험',
        intervalDays: 7,
        weeklySchoolCheckDays: Array.isArray(flow.weeklySchoolCheckDays) && flow.weeklySchoolCheckDays.length
          ? flow.weeklySchoolCheckDays
          : ['Sun', 'Wed'],
      };
      saveFlow(flow);
      saveSurvey({
        ...loadSurvey(),
        status: 'setting_up',
        university: resolvedUniversity,
        portalUrl: resolvedPortal,
      });

      renderSurveyCard('setting_up');
      appendAgentActivity(`${resolvedUniversity} 과제·일정·시험 백그라운드 스캔을 시작했습니다.`, 'started');

      backgroundSyncPromise = (async () => {
        try {
          await syncProfileToRust(flow);
          const [portalRes, rustRes] = await Promise.allSettled([
            openAndCheckSchoolPortal(flow),
            window.secomDesktop?.runSecomScholarshipScan?.('school_schedule'),
          ]);

          const portalVal = portalRes.status === 'fulfilled' ? portalRes.value : null;
          const addedCount = Array.isArray(portalVal?.added) ? portalVal.added.length : 0;
          const rustReportSummary = rustRes.status === 'fulfilled' && rustRes.value?.report?.summary
            ? String(rustRes.value.report.summary)
            : '';

          let summaryText = '';
          if (portalVal?.needsLogin) {
            summaryText = `${resolvedUniversity} 주간 자동 동기화(매주 일·수) 셋업 완료! 포털 로그인이 필요한 항목은 3F 브라우저 로그인 후 자동 반영됩니다.`;
          } else if (addedCount > 0) {
            summaryText = `${resolvedUniversity} 과제·일정 ${addedCount}건 스캔 및 주간 자동 동기화(매주 일·수) 셋업이 완료되었습니다.`;
          } else if (rustReportSummary) {
            summaryText = `${resolvedUniversity} 주간 자동 동기화 셋업 완료 (${rustReportSummary.slice(0, 80)})`;
          } else {
            summaryText = `${resolvedUniversity} 매주 과제·일정·시험 자동 스캔 및 동기화 셋업이 완료되었습니다.`;
          }

          saveSurvey({
            status: 'completed',
            university: resolvedUniversity,
            portalUrl: resolvedPortal,
            completedAt: new Date().toISOString(),
            lastResultSummary: summaryText,
          });
          appendAgentActivity(summaryText, 'progress');
          try {
            await window.secomDesktop?.notifyUser?.({
              title: '세콤 학교 일정 셋업 완료',
              body: summaryText,
            });
          } catch {}
          renderSurveyCard('completed', summaryText);
          return { ok: true, addedCount, summaryText };
        } catch (err) {
          const errText = `${resolvedUniversity} 주간 자동 동기화는 활성화됐지만 초기 스캔 중 오류가 있었습니다: ${err?.message || String(err)}`;
          saveSurvey({
            status: 'completed',
            university: resolvedUniversity,
            portalUrl: resolvedPortal,
            completedAt: new Date().toISOString(),
            lastResultSummary: errText,
          });
          appendAgentActivity(errText, 'warning');
          renderSurveyCard('completed', errText);
          return { ok: false, error: err?.message || String(err) };
        } finally {
          backgroundSyncPromise = null;
        }
      })();

      return backgroundSyncPromise;
    };

    const renderSurveyCard = (forceStage = null, customMessage = '') => {
      const survey = loadSurvey();
      const stage = forceStage || survey.status;
      if (stage === 'non_student' || stage === 'dismissed') {
        card.hidden = true;
        return;
      }

      if (stage === 'setting_up') {
        card.className = 'compact';
        card.hidden = false;
        card.innerHTML = `
          <div class="svHead">
            <strong><span class="svDot"></span>백그라운드 셋업 중</strong>
            <button type="button" class="svClose" data-sv-hide aria-label="숨기기">×</button>
          </div>
          <p class="svBody">매주 과제·일정·시험 스캔과 동기화를 백그라운드에서 진행 중입니다. 앱은 그대로 사용하셔도 됩니다.</p>
        `;
        card.querySelector('[data-sv-hide]')?.addEventListener('click', () => { card.hidden = true; });
        return;
      }

      if (stage === 'completed') {
        card.className = '';
        card.hidden = false;
        card.innerHTML = `
          <div class="svHead">
            <strong>✅ 학교 일정·과제 셋업 완료</strong>
            <button type="button" class="svClose" data-sv-close aria-label="닫기">×</button>
          </div>
          <p class="svBody">${String(customMessage || survey.lastResultSummary || '매주 과제·일정·시험 자동 스캔 및 캘린더 동기화 셋업이 완료되었습니다.').replace(/</g, '&lt;')}</p>
          <div class="svActions">
            <button type="button" class="schBtn" data-sv-close>닫기</button>
            <button type="button" class="schBtn schPrimary" data-sv-view-schedule>📅 내 스케줄 보기</button>
          </div>
        `;
        card.querySelectorAll('[data-sv-close]').forEach((b) => b.addEventListener('click', () => { card.hidden = true; }));
        card.querySelector('[data-sv-view-schedule]')?.addEventListener('click', () => {
          card.hidden = true;
          document.getElementById('customScheduleNavBtn')?.click();
        });
        return;
      }

      if (stage === 'student_proposed') {
        const inferred = inferSchoolFromContext();
        const curFlow = loadFlow();
        const defaultSchool = survey.university || curFlow.university || inferred.university || '홍익대학교';
        const activeRole = curFlow.userRole || survey.userRole || '대학생';
        const activeTopics = curFlow.topics || (activeRole === '대학원생' ? '학회·논문, 연구·세미나, 장학금' : activeRole === '취준생' ? '채용·인턴, 공모전·전시' : '과제·마감, 학사·시험 일정, 학교 공지');
        card.className = '';
        card.hidden = false;
        card.innerHTML = `
          <div class="svHead">
            <strong>✨ ${String(activeRole).replace(/</g, '&lt;')} 맞춤 자동 동기화 셋업</strong>
            <button type="button" class="svClose" data-sv-later aria-label="나중에">×</button>
          </div>
          <p class="svBody">조사 범위: <b>${String(activeTopics).replace(/</g, '&lt;')}</b> (${curFlow.intervalDays || 7}일 주기).<br>OK를 누르면 백그라운드에서 스캔·동기화를 시작하고 완료 시 알려드려요.</p>
          <input id="secomSurveySchool" class="svInput" value="${String(defaultSchool).replace(/"/g, '&quot;')}" placeholder="소속/학교명 (예: 홍익대학교)" aria-label="학교명">
          <input id="secomSurveyRefine" class="svInput" value="" placeholder="대화로 범위 바꾸기 (예: 학회 CFP, 장학금만 화·금 체크해줘)" aria-label="대화형 범위 설정">
          <div class="svActions">
            <button type="button" class="schBtn" data-sv-later>나중에</button>
            <button type="button" id="secomSurveyOk" class="schBtn schPrimary">OK · 바로 셋업 시작</button>
          </div>
        `;
        card.querySelectorAll('[data-sv-later]').forEach((b) => b.addEventListener('click', () => { card.hidden = true; }));
        card.querySelector('#secomSurveyOk')?.addEventListener('click', () => {
          const uni = card.querySelector('#secomSurveySchool')?.value?.trim() || defaultSchool;
          const refineText = card.querySelector('#secomSurveyRefine')?.value?.trim() || '';
          if (refineText) {
            const nextFlow = extractFromMessage(refineText, { ...loadFlow(), university: uni, userRole: activeRole });
            saveFlow(nextFlow);
          }
          void runBackgroundStudentSetup({ university: uni });
        });
        return;
      }

      // Default: 'unanswered' -> Flexible persona & conversational setup
      card.className = '';
      card.hidden = false;
      card.innerHTML = `
        <div class="svHead">
          <strong>🎯 나에게 맞게 세콤 셋업하기</strong>
          <button type="button" class="svClose" data-sv-no aria-label="닫기">×</button>
        </div>
        <p class="svBody">대학생·대학원생·취준생 등 현재 상황에 맞춰 조사 범위와 스케줄 구조를 자동으로 맞춰드려요.</p>
        <div class="svActions" style="justify-content:flex-start">
          <button type="button" id="secomSurveyYes" class="schBtn schPrimary" data-sv-role="대학생">🎓 대학생</button>
          <button type="button" class="schBtn" data-sv-role="대학원생">🔬 대학원생</button>
          <button type="button" class="schBtn" data-sv-role="취준생">💼 취준생</button>
          <button type="button" class="schBtn" data-sv-role="창작자">🎨 연구·창작</button>
        </div>
        <input id="secomSurveyChatInput" class="svInput" placeholder="직접 말로 설정 (예: 석사 대학원생이고 학회·연구비 화·금 확인)" aria-label="맞춤 대화 입력">
        <div class="svActions">
          <button type="button" class="schBtn" data-sv-no>건너뛰기</button>
          <button type="button" id="secomSurveyChatGo" class="schBtn schPrimary">💬 대화로 셋업 →</button>
        </div>
      `;
      card.querySelectorAll('[data-sv-role]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const role = btn.dataset.svRole || '대학생';
          const seedMsg = role === '대학원생'
            ? '대학원생 학회 논문 연구 세미나 장학금 매주'
            : role === '취준생'
              ? '취준생 채용 인턴 공모전 매주'
              : role === '창작자'
                ? '창작자 공모전 전시 프로젝트 매주'
                : '대학생 학교 공지 과제 시험 학사 매주';
          const nextFlow = extractFromMessage(seedMsg, { ...loadFlow(), userRole: role });
          saveFlow(nextFlow);
          saveSurvey({ ...loadSurvey(), status: 'student_proposed', userRole: role });
          renderSurveyCard('student_proposed');
        });
      });
      card.querySelector('#secomSurveyChatGo')?.addEventListener('click', () => {
        const text = card.querySelector('#secomSurveyChatInput')?.value?.trim() || '대학생 학교 공지 과제 시험 매주';
        const nextFlow = extractFromMessage(text, loadFlow());
        saveFlow(nextFlow);
        saveSurvey({ ...loadSurvey(), status: 'student_proposed', userRole: nextFlow.userRole || '맞춤' });
        renderSurveyCard('student_proposed');
      });
      card.querySelectorAll('[data-sv-no]').forEach((b) => b.addEventListener('click', () => {
        saveSurvey({ ...loadSurvey(), status: 'non_student' });
        card.hidden = true;
      }));
    };

    const initialSurvey = loadSurvey();
    const existingFlow = loadFlow();
    if (initialSurvey.status === 'unanswered' && !(existingFlow.active && existingFlow.university)) {
      setTimeout(() => renderSurveyCard('unanswered'), 1200);
    } else if (initialSurvey.status === 'student_proposed') {
      setTimeout(() => renderSurveyCard('student_proposed'), 1200);
    }

    return {
      openStudentSurvey: (stage = 'unanswered') => {
        saveSurvey({ ...loadSurvey(), status: stage });
        renderSurveyCard(stage);
      },
      runBackgroundStudentSetup,
    };
  }

  function installAutomationHook(surveyApi = null) {
    if (window.__secomSchoolHooked) return;
    window.__secomSchoolHooked = true;
    const prev = window.secomHandleAutomationChat;
    window.secomHandleAutomationChat = async (request) => {
      const schoolReply = await handleSchoolChat(request);
      if (schoolReply) return schoolReply;
      if (typeof prev === 'function') return prev(request);
      return null;
    };
    window.secomSchoolInvestigator = Object.freeze({
      handleSchoolChat,
      loadSchedules,
      loadFlow,
      loadSurvey,
      openStudentSurvey: (stage) => surveyApi?.openStudentSurvey?.(stage),
      runBackgroundStudentSetup: (opts) => surveyApi?.runBackgroundStudentSetup?.(opts),
    });
  }

  function init() {
    mountScheduleView();
    const surveyApi = mountStudentSurveyCard();
    installAutomationHook(surveyApi);
    setTimeout(() => { void maybeRunWeeklySchoolAutoSync(); }, 4000);
    setInterval(() => { void maybeRunWeeklySchoolAutoSync(); }, 6 * 60 * 60 * 1000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

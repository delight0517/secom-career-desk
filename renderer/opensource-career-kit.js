(() => {
  'use strict';

  function getSelfIntroText() {
    try {
      const si = JSON.parse(localStorage.getItem('secom-self-intro-v1') || '{}');
      const fields = si?.fields || {};
      return Object.entries(fields)
        .filter(([, v]) => String(v || '').trim())
        .map(([k, v]) => `${k}: ${v}`)
        .join('\n');
    } catch {
      return '';
    }
  }

  function saveJobToTracker(job) {
    try {
      const key = 'secom-career-desk-v1';
      const arr = JSON.parse(localStorage.getItem(key) || '[]');
      if (arr.some((x) => x.url === job.url && x.company === job.company)) return false;
      arr.unshift({
        id: `kit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        company: job.company,
        role: job.role,
        genre: '기타',
        status: '관심',
        location: job.location || '',
        employment: job.experience || '',
        deadline: '',
        followup: '',
        url: job.url || '',
        drive: '',
        notes: `[${job.source || 'Wanted'}] AI 커리어 툴킷에서 추가`,
        nextAction: '공고 상세 확인 및 맞춤 지원서 검토',
        updatedAt: new Date().toISOString(),
      });
      localStorage.setItem(key, JSON.stringify(arr));
      window.dispatchEvent(new Event('storage'));
      return true;
    } catch {
      return false;
    }
  }

  async function analyzeOrDraftWithAI(mode, targetTitle, targetBody) {
    const profileText = getSelfIntroText() || '(자기소개 미작성 — 일반적인 신입/학생 기준으로 분석)';
    const prompt = mode === 'fit'
      ? `You are Secom Career Matcher (inspired by Resume-Matcher & AIHawk).
Compare the user's profile against the job posting below.
[User Profile]
${profileText}

[Job Posting: ${targetTitle}]
${String(targetBody || '').slice(0, 3500)}

Reply cleanly in Korean with:
1. 적합도 점수 (0~100%) 및 한 줄 이유
2. 이미 잘 맞는 강점 (2~3개)
3. 보완·준비할 것 & 예상 준비 기간
4. 추천 다음 행동 1가지`
      : `You are Secom Application Writer (inspired by AIHawk).
Write a concise, genuine Korean cover letter / motivation draft (지원동기 및 직무 역량 초안) tailored to this job posting, using ONLY verified facts from the user's profile. Never invent skills or companies. Mark any missing info as [확인 필요].

[User Profile]
${profileText}

[Job Posting: ${targetTitle}]
${String(targetBody || '').slice(0, 3500)}`;

    const res = await window.secomDesktop?.askChatGPT?.({
      prompt,
      provider: 'onlychat',
      model: document.getElementById('aiModel')?.value || '',
    });
    return String(res?.text || 'AI 응답을 받지 못했습니다. AI Account Router 연결을 확인해 주세요.');
  }

  function injectStyles() {
    if (document.getElementById('secomCareerKitStyle')) return;
    const style = document.createElement('style');
    style.id = 'secomCareerKitStyle';
    style.textContent = `
      #secomWorkbench[data-view="careerkit"] .workbenchCenter,
      #secomWorkbench[data-view="careerkit"] .workbenchChat,
      #secomWorkbench[data-view="careerkit"] #connectionsView,
      #secomWorkbench[data-view="careerkit"] #selfIntroView,
      #secomWorkbench[data-view="careerkit"] #customScheduleView { display: none !important; }
      #careerKitView { display: none; min-width: 0; overflow: auto; padding: 22px clamp(18px, 3vw, 40px); background: #f6f3ee; }
      #secomWorkbench[data-view="careerkit"] #careerKitView { display: block !important; grid-column: 2; }
      #secomWorkbench.secom-sidebar-collapsed[data-view="careerkit"] #careerKitView { grid-column: 1 !important; }
      .kitWrap { max-width: 900px; margin: 0 auto; display: grid; gap: 16px; }
      .kitHead { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; border-bottom: 1px solid #e6dfd5; padding-bottom: 12px; }
      .kitHead h2 { margin: 0 0 3px; font-size: 19px; color: #292524; }
      .kitHead p { margin: 0; font-size: 12px; color: #78716c; }
      .kitSearchRow { display: flex; gap: 8px; flex-wrap: wrap; }
      .kitSearchRow input { flex: 1; min-width: 220px; border: 1px solid #dcd4c8; border-radius: 9px; padding: 9px 12px; background: #fff; font-size: 14px; }
      .kitBtn { background: #fdfbf8; border: 1px solid #d6cfc5; color: #44403c; border-radius: 8px; padding: 7px 12px; font-size: 12px; cursor: pointer; }
      .kitBtn:hover { background: #ede8e0; }
      .kitPrimary { background: #3f3a34; border-color: #3f3a34; color: #faf8f5; font-weight: 600; }
      .kitGrid { display: grid; grid-template-columns: repeat(auto-fill, minmax(270px, 1fr)); gap: 10px; }
      .kitCard { background: #fdfbf8; border: 1px solid #e4ddd3; border-radius: 12px; padding: 14px; display: grid; gap: 8px; }
      .kitCardTitle { font-size: 14px; font-weight: 700; color: #1c1917; }
      .kitCardSub { font-size: 12px; color: #78716c; }
      .kitCardActions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; }
      .kitOutput { background: #fdfbf8; border: 1px solid #d9cbb8; border-radius: 12px; padding: 16px; white-space: pre-wrap; font-size: 13px; line-height: 1.6; color: #1c1917; }
    `;
    document.head.appendChild(style);
  }

  function mountCareerKitView() {
    const wb = document.getElementById('secomWorkbench');
    const nav = wb?.querySelector('.workbenchNav');
    const settingsBtn = document.getElementById('openSecomSettings');
    if (!wb || !nav || document.getElementById('careerKitView')) return;

    injectStyles();

    const navBtn = document.createElement('button');
    navBtn.type = 'button';
    navBtn.dataset.view = 'careerkit';
    navBtn.id = 'careerKitNavBtn';
    navBtn.innerHTML = '⚡ <span>AI 커리어 툴킷</span>';
    if (settingsBtn) nav.insertBefore(navBtn, settingsBtn);
    else nav.appendChild(navBtn);

    const view = document.createElement('section');
    view.id = 'careerKitView';
    view.setAttribute('aria-label', '오픈소스 기반 AI 커리어 툴킷');
    wb.appendChild(view);

    let jobs = [];
    let statusText = '';
    let aiOutput = '';

    const render = () => {
      view.innerHTML = `
        <div class="kitWrap">
          <div class="kitHead">
            <div>
              <h2>⚡ AI 커리어 툴킷 (JobSpy · Resume-Matcher · AIHawk 방식 이식)</h2>
              <p>실시간 공고 검색, 내 자기소개 대비 적합도 점수, 맞춤 지원서 초안을 한 곳에서 바로 실행합니다.</p>
            </div>
            <button type="button" id="kitAnalyzeBrowserBtn" class="kitBtn kitPrimary">📄 현재 브라우저 공고 분석·초안</button>
          </div>
          <div class="kitSearchRow">
            <input id="kitQueryInput" placeholder="직무/키워드 검색 (예: 게임 아트, 3D, Blender, AI 강사, 영상 편집)" value="게임">
            <button type="button" id="kitSearchBtn" class="kitBtn kitPrimary">🔍 실시간 공고 검색</button>
            <button type="button" id="kitOpenGameJob" class="kitBtn">게임잡 열기</button>
            <button type="button" id="kitOpenJobKorea" class="kitBtn">잡코리아 열기</button>
          </div>
          ${statusText ? `<div class="kitCardSub">${statusText}</div>` : ''}
          ${aiOutput ? `<div class="kitOutput"><strong>🤖 분석 / 맞춤 초안 결과</strong><div style="margin-top:8px">${aiOutput.replace(/</g, '&lt;')}</div><div style="margin-top:10px"><button type="button" id="kitCopyOutput" class="kitBtn">📋 복사하기</button></div></div>` : ''}
          <div class="kitGrid">
            ${jobs.map((j, idx) => `
              <div class="kitCard">
                <div class="kitCardTitle">${String(j.role).replace(/</g, '&lt;')}</div>
                <div class="kitCardSub">${String(j.company).replace(/</g, '&lt;')} · ${String(j.location).replace(/</g, '&lt;')} · ${String(j.experience).replace(/</g, '&lt;')}</div>
                <div class="kitCardActions">
                  <button type="button" class="kitBtn" data-kit-open="${idx}">🌐 열기</button>
                  <button type="button" class="kitBtn" data-kit-fit="${idx}">🎯 적합도</button>
                  <button type="button" class="kitBtn" data-kit-draft="${idx}">✍️ 초안</button>
                  <button type="button" class="kitBtn" data-kit-save="${idx}">＋ 저장</button>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      `;

      document.getElementById('kitSearchBtn')?.addEventListener('click', async () => {
        const q = document.getElementById('kitQueryInput')?.value.trim() || '게임';
        statusText = `"${q}" 실시간 공고를 불러오는 중...`;
        render();
        const res = await window.secomDesktop?.searchLiveJobs?.(q);
        if (res?.ok) {
          jobs = res.jobs || [];
          statusText = `실시간 공고 ${jobs.length}건을 찾았습니다. (출처: Wanted)`;
        } else {
          statusText = `공고 검색 실패: ${res?.error || '네트워크 확인 필요'}`;
        }
        render();
      });

      document.getElementById('kitOpenGameJob')?.addEventListener('click', async () => {
        document.querySelector('.workbenchNav button[data-view="browser"]')?.click();
        await window.secomDesktop?.navigateBrowser?.('https://www.gamejob.co.kr/');
      });

      document.getElementById('kitOpenJobKorea')?.addEventListener('click', async () => {
        document.querySelector('.workbenchNav button[data-view="browser"]')?.click();
        await window.secomDesktop?.navigateBrowser?.('https://www.jobkorea.co.kr/');
      });

      document.getElementById('kitAnalyzeBrowserBtn')?.addEventListener('click', async () => {
        statusText = '현재 세콤 브라우저 페이지 본문을 읽고 적합도·초안을 생성 중...';
        render();
        try {
          const page = await window.secomDesktop?.readBrowserPage?.();
          if (!page?.text) {
            statusText = '브라우저에 열린 공고가 없거나 읽을 수 없습니다. 먼저 공고 페이지를 열어주세요.';
          } else {
            aiOutput = await analyzeOrDraftWithAI('fit', page.title || page.url, page.text);
            statusText = `분석 완료: ${page.title || page.url}`;
          }
        } catch (err) {
          statusText = `분석 실패: ${err?.message || String(err)}`;
        }
        render();
      });

      document.getElementById('kitCopyOutput')?.addEventListener('click', () => {
        navigator.clipboard?.writeText(aiOutput).catch(() => {});
        statusText = '클립보드에 복사했습니다!';
        render();
      });

      view.querySelectorAll('[data-kit-open]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const job = jobs[Number(btn.dataset.kitOpen)];
          if (!job) return;
          document.querySelector('.workbenchNav button[data-view="browser"]')?.click();
          await window.secomDesktop?.navigateBrowser?.(job.url);
        });
      });

      view.querySelectorAll('[data-kit-fit]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const job = jobs[Number(btn.dataset.kitFit)];
          if (!job) return;
          statusText = `${job.company} · ${job.role} 적합도 분석 중...`;
          render();
          aiOutput = await analyzeOrDraftWithAI('fit', `${job.company} - ${job.role}`, `회사: ${job.company}\n직무: ${job.role}\n지역: ${job.location}\n경력: ${job.experience}\nURL: ${job.url}`);
          statusText = '적합도 분석 완료!';
          render();
        });
      });

      view.querySelectorAll('[data-kit-draft]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const job = jobs[Number(btn.dataset.kitDraft)];
          if (!job) return;
          statusText = `${job.company} · ${job.role} 맞춤 지원서 초안 생성 중...`;
          render();
          aiOutput = await analyzeOrDraftWithAI('draft', `${job.company} - ${job.role}`, `회사: ${job.company}\n직무: ${job.role}\n지역: ${job.location}\n경력: ${job.experience}\nURL: ${job.url}`);
          statusText = '맞춤 지원서 초안 생성 완료!';
          render();
        });
      });

      view.querySelectorAll('[data-kit-save]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const job = jobs[Number(btn.dataset.kitSave)];
          if (!job) return;
          const ok = saveJobToTracker(job);
          statusText = ok ? `✅ "${job.company} - ${job.role}"을 지원 현황에 저장했습니다.` : '이미 지원 현황에 저장된 공고입니다.';
          render();
        });
      });
    };

    navBtn.addEventListener('click', () => {
      wb.dataset.view = 'careerkit';
      nav.querySelectorAll('button[data-view]').forEach((b) => b.classList.toggle('active', b === navBtn));
      window.secomSyncBrowserBounds?.();
      render();
    });

    nav.addEventListener('click', (e) => {
      const btn = e.target?.closest?.('button[data-view]');
      if (btn && btn !== navBtn) navBtn.classList.remove('active');
    });
  }

  function installChatSearchHook() {
    if (window.__secomCareerKitHooked) return;
    window.__secomCareerKitHooked = true;
    const prev = window.secomHandleAutomationChat;
    window.secomHandleAutomationChat = async (request) => {
      if (typeof prev === 'function') {
        const res = await prev(request);
        if (res) return res;
      }
      const msg = String(request || '').trim();
      if (/(?:실시간\s*공고|원티드|공고\s*검색|채용\s*공고\s*찾)/i.test(msg) && window.secomDesktop?.searchLiveJobs) {
        const q = msg.replace(/실시간|공고|채용|원티드|에서|검색|찾아줘|해줘|좀/gi, ' ').trim() || '게임';
        const res = await window.secomDesktop.searchLiveJobs(q);
        if (res?.ok && res.jobs?.length) {
          const lines = res.jobs.slice(0, 6).map((j, i) => `${i + 1}. **${j.company}** · ${j.role} (${j.location} / ${j.experience})\n   👉 ${j.url}`).join('\n');
          return {
            text: `"${res.query}" 관련 실시간 채용 공고 ${res.jobs.length}건을 찾았어!\n\n${lines}\n\n왼쪽 **\`⚡ AI 커리어 툴킷\`** 탭에서 각 공고의 **🎯 적합도 분석**, **✍️ 맞춤 초안 생성**, **＋ 지원 현황 저장**을 바로 누를 수 있어.`,
          };
        }
      }
      return null;
    };
  }

  function init() {
    installChatSearchHook();
    mountCareerKitView();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

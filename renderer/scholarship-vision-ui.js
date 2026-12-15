(() => {
  const api = window.secomDesktop;
  if (!api || typeof api.getScholarshipProfile !== 'function') return;

  function ensureHeaderButton() {
    if (document.getElementById('secomScholarshipBtn')) return;
    const actions = document.querySelector('.head .actions') || document.querySelector('.actions');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'secomScholarshipBtn';
    btn.textContent = '🎓 학적·장학';
    btn.style.cssText = 'background:#ffffff;border:1px solid #d8e0eb;color:#1d2939;font-weight:600;border-radius:9px;padding:9px 13px;';
    btn.addEventListener('click', openModal);
    if (actions) {
      actions.appendChild(btn);
    } else {
      btn.style.position = 'fixed';
      btn.style.right = '20px';
      btn.style.bottom = '20px';
      btn.style.zIndex = '9999';
      btn.style.boxShadow = '0 4px 14px rgba(15,23,42,0.10)';
      document.body.appendChild(btn);
    }
    autoConnectOnlyChatAndRouter();
  }

  async function autoConnectOnlyChatAndRouter() {
    const btn = document.getElementById('secomScholarshipBtn');
    try {
      const eng = await api.getSecomEngineStatus();
      if (btn) {
        if (eng?.connected && eng?.routerConnected) {
          btn.textContent = '🎓 학적·장학';
          btn.title = 'OnlyChat & AI Account Router 자동연결됨';
          btn.style.borderColor = '#13866c';
        } else if (eng?.connected || eng?.routerConnected) {
          btn.textContent = '🎓 학적·장학';
          btn.title = '부분 연결됨';
          btn.style.borderColor = '#356fd6';
        } else {
          btn.textContent = '🎓 학적·장학';
          btn.title = 'OnlyChat / AI Router 상태 확인';
        }
      }
      return eng;
    } catch (_) {
      if (btn) btn.textContent = '🎓 학적·장학';
      return null;
    }
  }

  function ensureDialog() {
    let dlg = document.getElementById('secomScholarshipDialog');
    if (dlg) return dlg;
    dlg = document.createElement('dialog');
    dlg.id = 'secomScholarshipDialog';
    dlg.style.cssText = 'width:min(860px,95vw);background:#ffffff;color:#1d2939;border:1px solid #d8e0eb;border-radius:16px;padding:0;box-shadow:0 20px 60px rgba(15,23,42,0.16);';
    dlg.innerHTML = `
      <div class="modalhead" style="padding:16px 20px;border-bottom:1px solid #d8e0eb;display:flex;justify-content:space-between;align-items:center;background:#f8fafc;">
        <div>
          <strong style="font-size:16px;color:#1d2939;">학적·비전 맞춤 장학금 &amp; OnlyChat Rust 엔진</strong>
          <div id="scEngineSummary" style="font-size:12px;color:#64748b;margin-top:3px;">OnlyChat / AI Router 자동 연결 중...</div>
        </div>
        <button type="button" id="scCloseBtn" style="background:#ffffff;border:1px solid #d8e0eb;border-radius:8px;padding:6px 12px;">닫기</button>
      </div>
      <div class="modalbody" style="padding:18px 20px;display:grid;gap:16px;max-height:76vh;overflow-y:auto;">
        <div style="background:#f8fafc;border:1px solid #d8e0eb;border-radius:10px;padding:12px 14px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;">
          <div style="font-size:12px;color:#1d2939;">
            <strong>AI 계정 자동 연결 (별도 AI 설정 불필요)</strong>
            <div id="scAccountPoolInfo" style="color:#64748b;margin-top:2px;">ChatGPT · Antigravity · Claude 계정을 연결해 토큰을 바로 사용할 수 있습니다.</div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" id="scLoginChatGptBtn" style="background:#ffffff;border:1px solid #d8e0eb;border-radius:8px;padding:7px 11px;font-size:12px;font-weight:600;">ChatGPT 로그인</button>
            <button type="button" id="scSyncRouterBtn" style="background:#ffffff;border:1px solid #d8e0eb;border-radius:8px;padding:7px 11px;font-size:12px;font-weight:600;">Antigravity·Claude·Router 동기화</button>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;">
          <label style="display:grid;gap:4px;font-size:12px;color:#64748b;">대학교<input id="scUniversity" placeholder="예: 홍익대학교"></label>
          <label style="display:grid;gap:4px;font-size:12px;color:#64748b;">학과<input id="scDepartment" placeholder="예: 게임그래픽디자인전공"></label>
          <label style="display:grid;gap:4px;font-size:12px;color:#64748b;">학년<input id="scGrade" placeholder="예: 3학년"></label>
          <label style="display:grid;gap:4px;font-size:12px;color:#64748b;">이수 학기 수<input id="scSemesters" type="number" min="0" max="20" value="0"></label>
        </div>
        <div style="display:grid;grid-template-columns:2fr 1fr;gap:10px;">
          <label style="display:grid;gap:4px;font-size:12px;color:#64748b;">학교 포털/공지 URL (주 2회 일·수 점검)<input id="scPortalUrl" placeholder="https://..."></label>
          <label style="display:grid;gap:4px;font-size:12px;color:#64748b;">장학금 조사 주기 (일)<input id="scIntervalDays" type="number" min="1" max="30" value="14"></label>
        </div>
        <label style="display:grid;gap:4px;font-size:12px;color:#64748b;">나의 비전 / 진로 상담 내용<textarea id="scVision" style="min-height:68px;" placeholder="관심 진로, 목표, 지원 받고 싶은 장학 방향을 적어주세요."></textarea></label>
        <label style="display:grid;gap:4px;font-size:12px;color:#64748b;">희망 진로 목표<input id="scGoals" placeholder="예: AI/게임 테크니컬 아티스트"></label>
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
          <button type="button" id="scSaveBtn" style="background:#356fd6;color:#ffffff;border:1px solid #356fd6;border-radius:9px;padding:9px 14px;font-weight:600;">프로필 저장</button>
          <button type="button" id="scScanBtn" style="background:#f5f7fb;color:#1d2939;border:1px solid #d8e0eb;border-radius:9px;padding:9px 14px;font-weight:600;">지금 장학금 조사 실행</button>
          <button type="button" id="scScheduleBtn" style="background:#f5f7fb;color:#1d2939;border:1px solid #d8e0eb;border-radius:9px;padding:9px 14px;font-weight:600;">학교 스케줄(일·수) 점검</button>
          <span id="scStatusMsg" style="font-size:12px;color:#13866c;"></span>
        </div>
        <div style="border-top:1px solid #e5eaf1;padding-top:12px;">
          <strong style="font-size:13px;color:#1d2939;">맞춤 장학금 / 스케줄 브리핑 리포트</strong>
          <div id="scReportsList" style="display:grid;gap:8px;margin-top:8px;"></div>
        </div>
        <div style="border-top:1px solid #e5eaf1;padding-top:12px;">
          <strong style="font-size:13px;color:#1d2939;">Rust 엔진 &amp; OnlyChat 실행 로그</strong>
          <div id="scLogsList" style="display:grid;gap:6px;margin-top:8px;font-size:12px;color:#64748b;"></div>
        </div>
      </div>
    `;
    document.body.appendChild(dlg);
    dlg.querySelector('#scCloseBtn').addEventListener('click', () => { dlg.close(); window.secomSyncBrowserBounds?.(); });
    dlg.addEventListener('close', () => window.secomSyncBrowserBounds?.());
    dlg.querySelector('#scSaveBtn').addEventListener('click', saveProfile);
    dlg.querySelector('#scScanBtn').addEventListener('click', () => runScan('scholarship'));
    dlg.querySelector('#scScheduleBtn').addEventListener('click', () => runScan('school_schedule'));
    dlg.querySelector('#scLoginChatGptBtn').addEventListener('click', connectChatGptAccount);
    dlg.querySelector('#scSyncRouterBtn').addEventListener('click', syncRouterAccounts);
    return dlg;
  }

  async function connectChatGptAccount() {
    const dlg = ensureDialog();
    const msg = dlg.querySelector('#scStatusMsg');
    msg.textContent = 'ChatGPT 로그인 창을 여는 중...';
    try {
      await api.connectChatGPT?.();
      msg.textContent = 'ChatGPT 계정 연결 확인됨';
      await refreshDialogData();
    } catch (err) {
      msg.textContent = `ChatGPT 연결 안내: ${err?.message || '취소 또는 오류'}`;
    }
  }

  async function syncRouterAccounts() {
    const dlg = ensureDialog();
    const msg = dlg.querySelector('#scStatusMsg');
    msg.textContent = 'OnlyChat · AI Account Router 계정 동기화 중...';
    try {
      await api.refreshOnlyChatProfiles?.();
    } catch (_) {}
    await refreshDialogData();
    msg.textContent = 'Antigravity · Claude · Router 계정 상태 동기화 완료';
  }

  async function refreshDialogData() {
    const dlg = ensureDialog();
    const [profRes, engRes, repRes, aiState, ocState] = await Promise.all([
      api.getScholarshipProfile(),
      autoConnectOnlyChatAndRouter(),
      api.listSecomScholarshipReports(),
      api.getState?.().catch(() => null),
      api.getOnlyChatState?.().catch(() => null)
    ]);
    if (profRes?.profile) {
      const p = profRes.profile;
      dlg.querySelector('#scUniversity').value = p.university || '';
      dlg.querySelector('#scDepartment').value = p.department || '';
      dlg.querySelector('#scGrade').value = p.grade || '';
      dlg.querySelector('#scSemesters').value = p.completedSemesters ?? 0;
      dlg.querySelector('#scPortalUrl').value = p.schoolPortalUrl || '';
      dlg.querySelector('#scIntervalDays').value = p.scheduleIntervalDays ?? 14;
      dlg.querySelector('#scVision').value = p.visionSummary || '';
      dlg.querySelector('#scGoals').value = p.careerGoals || '';
    }
    if (engRes) {
      const oc = engRes.connected ? `OnlyChat 자동연결 (${engRes.endpointUrl})` : 'OnlyChat 오프라인';
      const rt = engRes.routerConnected ? 'AI Account Router 자동연결' : 'Router 오프라인';
      const mp = engRes.secomMappedPath ? ` · 매핑: ${engRes.secomMappedPath}` : '';
      dlg.querySelector('#scEngineSummary').textContent = `${oc} · ${rt}${mp}`;
    }
    const gptStatus = aiState?.signedIn || aiState?.connected ? 'ChatGPT 연결됨' : 'ChatGPT 미로그인';
    const ocProfiles = Array.isArray(ocState?.profiles) ? ocState.profiles.length : 0;
    dlg.querySelector('#scAccountPoolInfo').textContent =
      `${gptStatus} · Router 프로필 ${ocProfiles}개 (Antigravity/Claude/ChatGPT 토큰 공유)`;

    const reports = repRes?.reports || [];
    dlg.querySelector('#scReportsList').innerHTML = reports.map((r) => `
      <div style="background:#f8fafc;border:1px solid #d8e0eb;border-radius:10px;padding:10px 12px;font-size:12px;">
        <div style="font-weight:600;color:#1d2939;">[${r.mode === 'school_schedule' ? '학교 스케줄' : '장학금 조사'}] ${r.summary || ''}</div>
        <div style="color:#64748b;margin-top:4px;">키워드: ${(r.searchKeywords || []).join(', ')}</div>
        <div style="margin-top:6px;display:grid;gap:3px;">
          ${(r.recommendations || []).map((rec) => `<div>• <b>${rec.title}</b> (${rec.eligibilityStatus}) — ${rec.fitReason}</div>`).join('')}
        </div>
      </div>
    `).join('') || '<div style="font-size:12px;color:#64748b;">아직 생성된 리포트가 없습니다.</div>';

    const logs = repRes?.logs || engRes?.recentLogs || [];
    dlg.querySelector('#scLogsList').innerHTML = logs.slice(0, 10).map((l) => `
      <div style="background:#f8fafc;border:1px solid #e5eaf1;border-radius:8px;padding:6px 10px;">
        <b>${l.type}</b> (${l.status}) — ${l.message}
      </div>
    `).join('') || '<div>실행 로그 없음</div>';
  }

  async function saveProfile() {
    const dlg = ensureDialog();
    const msg = dlg.querySelector('#scStatusMsg');
    msg.textContent = '저장 중...';
    const payload = {
      university: dlg.querySelector('#scUniversity').value.trim(),
      department: dlg.querySelector('#scDepartment').value.trim(),
      grade: dlg.querySelector('#scGrade').value.trim(),
      completedSemesters: Number(dlg.querySelector('#scSemesters').value || 0),
      schoolPortalUrl: dlg.querySelector('#scPortalUrl').value.trim(),
      scheduleIntervalDays: Number(dlg.querySelector('#scIntervalDays').value || 14),
      visionSummary: dlg.querySelector('#scVision').value.trim(),
      careerGoals: dlg.querySelector('#scGoals').value.trim()
    };
    const res = await api.saveScholarshipProfile(payload);
    msg.textContent = res?.ok ? '프로필이 Rust 코어에 저장되었습니다.' : '저장 실패';
    await refreshDialogData();
  }

  async function runScan(mode) {
    const dlg = ensureDialog();
    const msg = dlg.querySelector('#scStatusMsg');
    msg.textContent = 'Rust 엔진 실행 중...';
    const res = await api.runSecomScholarshipScan(mode);
    msg.textContent = res?.ok ? '리포트 생성 완료!' : '실행 실패';
    await refreshDialogData();
  }

  async function openModal() {
    const dlg = ensureDialog();
    dlg.showModal();
    window.secomSyncBrowserBounds?.();
    await refreshDialogData();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', ensureHeaderButton);
  } else {
    ensureHeaderButton();
  }
})();

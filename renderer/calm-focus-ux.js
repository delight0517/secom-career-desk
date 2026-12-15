(() => {
  const byId = (id) => document.getElementById(id);

  function injectStyles() {
    if (byId('secomCalmFocusStyle')) return;
    const style = document.createElement('style');
    style.id = 'secomCalmFocusStyle';
    style.textContent = `
      .secomCalmBar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 10px 12px;
        margin: 8px 0 10px;
        background: #f8fafc;
        border: 1px solid #dbe4ee;
        border-radius: 12px;
      }
      .secomCalmQuick {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        align-items: center;
      }
      .secomCalmBtn {
        background: #ffffff;
        border: 1px solid #d8e0eb;
        color: #1d2939;
        border-radius: 8px;
        padding: 6px 10px;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
      }
      .secomCalmBtn:hover {
        border-color: #356fd6;
        color: #1e40af;
      }
      .secomCalmPrimary {
        background: #eff6ff;
        border-color: #bfdbfe;
        color: #1d4ed8;
      }
      .secomCalmToggle {
        background: transparent;
        border: 1px dashed #cbd5e1;
        color: #64748b;
        border-radius: 8px;
        padding: 5px 10px;
        font-size: 11px;
        cursor: pointer;
      }
      .secomEngineBadge {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        border: 1px solid #cbd5e1;
        background: #f8fafc;
        color: #334155;
        border-radius: 999px;
        padding: 4px 10px;
        font-size: 11px;
        font-weight: 600;
        cursor: pointer;
        white-space: nowrap;
      }
      .secomEngineBadge::before {
        content: "";
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: #94a3b8;
        flex: none;
      }
      .secomEngineBadge[data-engine-state="connected"] {
        background: #ecfdf5;
        border-color: #a7f3d0;
        color: #065f46;
      }
      .secomEngineBadge[data-engine-state="connected"]::before {
        background: #10b981;
      }
      .secomEngineBadge[data-engine-state="detected"] {
        background: #fffbeb;
        border-color: #fde68a;
        color: #92400e;
      }
      .secomEngineBadge[data-engine-state="detected"]::before {
        background: #f59e0b;
      }
      .secomEngineBadge[data-engine-state="disconnected"] {
        background: #fef2f2;
        border-color: #fecaca;
        color: #991b1b;
      }
      .secomEngineBadge[data-engine-state="disconnected"]::before {
        background: #ef4444;
      }
      .secomCalmDrawer[data-collapsed="true"] {
        display: none !important;
      }
      #onlyChatProviderStatus {
        display: none !important;
      }
      #secomWorkbench.secom-sidebar-collapsed {
        grid-template-columns: minmax(0, 1fr) !important;
      }
      #secomWorkbench.secom-sidebar-collapsed .workbenchSidebar {
        display: none !important;
      }
      #secomWorkbench.secom-sidebar-collapsed .workbenchCenter,
      #secomWorkbench.secom-sidebar-collapsed .workbenchChat,
      #secomWorkbench.secom-sidebar-collapsed #connectionsView {
        grid-column: 1 !important;
        width: 100% !important;
        min-width: 0 !important;
      }
      .secomCareerSetupHide {
        display: none !important;
      }
      .secomCareerCompactBar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 8px 12px;
        margin: 0 0 10px;
        border: 1px solid #dce5f0;
        border-radius: 10px;
        background: #f8fafc;
        font-size: 12px;
        color: #475569;
      }
      .secomSidebarToggleBtn {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        border: 1px solid #d5dfea;
        background: #f8fafc;
        color: #1e293b;
        border-radius: 8px;
        padding: 5px 9px;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
      }
      .secomSidebarToggleBtn.is-collapsed {
        background: #eff6ff;
        border-color: #93c5fd;
        color: #1d4ed8;
      }
      .secomSidebarMiniFold {
        margin-left: auto;
        border: 0;
        background: transparent;
        color: #64748b;
        font-size: 11px;
        padding: 2px 6px;
        border-radius: 6px;
        cursor: pointer;
      }
      .secomSidebarMiniFold:hover {
        background: #e2e8f0;
        color: #0f172a;
      }
      .secomFoldableHead {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        width: 100%;
        cursor: pointer;
        user-select: none;
      }
      .secomFoldCollapsed {
        display: none !important;
      }
    `;
    document.head.appendChild(style);
  }

  function setSidebarCollapsed(collapsed) {
    const wb = byId('secomWorkbench');
    if (!wb) return;
    wb.classList.toggle('secom-sidebar-collapsed', Boolean(collapsed));
    try { localStorage.setItem('secom-sidebar-collapsed-v1', collapsed ? '1' : '0'); } catch {}
    const btn = byId('secomSidebarToggle');
    if (btn) {
      btn.classList.toggle('is-collapsed', Boolean(collapsed));
      btn.textContent = collapsed ? '☰ 사이드바 펼치기' : '◀ 사이드바 접기';
      btn.title = '사이드바 접기/펼치기 (Ctrl+B)';
    }
    setTimeout(() => { window.secomSyncBrowserBounds?.(); }, 40);
    setTimeout(() => { window.secomSyncBrowserBounds?.(); }, 180);
  }

  function wireSidebarCollapse() {
    const wb = byId('secomWorkbench');
    if (!wb) return;

    const actions = document.querySelector('.head .actions');
    if (actions && !byId('secomSidebarToggle')) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'secomSidebarToggle';
      btn.className = 'secomSidebarToggleBtn';
      btn.addEventListener('click', () => {
        setSidebarCollapsed(!wb.classList.contains('secom-sidebar-collapsed'));
      });
      actions.prepend(btn);
    }

    const heading = wb.querySelector('.sidebarHeading');
    if (heading && !byId('secomSidebarMiniCollapse')) {
      const mini = document.createElement('button');
      mini.type = 'button';
      mini.id = 'secomSidebarMiniCollapse';
      mini.className = 'secomSidebarMiniFold';
      mini.textContent = '◀';
      mini.title = '사이드바 접기 (Ctrl+B)';
      mini.addEventListener('click', () => setSidebarCollapsed(true));
      heading.appendChild(mini);
    }

    // Restore persisted collapsed state once
    if (!wb.dataset.secomSidebarInit) {
      wb.dataset.secomSidebarInit = '1';
      let saved = false;
      try { saved = localStorage.getItem('secom-sidebar-collapsed-v1') === '1'; } catch {}
      setSidebarCollapsed(saved);
    }

    // Individual foldable sections inside the sidebar
    const foldSection = (key, triggerEl, targets) => {
      if (!triggerEl || triggerEl.dataset.secomFoldBound) return;
      triggerEl.dataset.secomFoldBound = '1';
      const applyFold = (folded) => {
        targets.forEach((el) => el && el.classList.toggle('secomFoldCollapsed', folded));
        const arrow = triggerEl.querySelector('.secomFoldArrow');
        if (arrow) arrow.textContent = folded ? '▸' : '▾';
        try { localStorage.setItem(`secom-fold-${key}`, folded ? '1' : '0'); } catch {}
      };
      const arrow = document.createElement('span');
      arrow.className = 'secomFoldArrow';
      arrow.style.cssText = 'font-size:11px;color:#64748b;margin-left:auto;';
      triggerEl.appendChild(arrow);
      triggerEl.style.cursor = 'pointer';
      let initFolded = false;
      try { initFolded = localStorage.getItem(`secom-fold-${key}`) === '1'; } catch {}
      applyFold(initFolded);
      triggerEl.addEventListener('click', (e) => {
        if (e.target.closest('button') && !e.target.closest('.secomFoldArrow')) return;
        const nowFolded = targets.some((el) => el && !el.classList.contains('secomFoldCollapsed'));
        applyFold(nowFolded);
      });
    };

    const wsTitle = wb.querySelector('#workspaceHome .workspaceTitle h2');
    const wsList = byId('workspaceList');
    const wsNew = byId('newWorkspace');
    if (wsTitle && wsList) {
      wsTitle.style.display = 'flex';
      wsTitle.style.width = '100%';
      wsTitle.style.alignItems = 'center';
      foldSection('workspaces', wsTitle, [wsList, wsNew]);
    }

    const onb = byId('secomOnboarding');
    if (onb) {
      const onbStrong = onb.querySelector(':scope > strong');
      const onbTargets = Array.from(onb.children).filter((el) => el !== onbStrong);
      if (onbStrong) {
        onbStrong.style.display = 'flex';
        onbStrong.style.width = '100%';
        onbStrong.style.alignItems = 'center';
        foldSection('onboarding', onbStrong, onbTargets);
      }
    }

    const openWinList = byId('openAgentWindows');
    if (openWinList && openWinList.previousElementSibling?.classList.contains('sidebarSectionHead')) {
      foldSection('open-windows', openWinList.previousElementSibling, [openWinList]);
    }

    const actLog = byId('agentActivityLog');
    if (actLog && actLog.previousElementSibling?.classList.contains('sidebarSectionHead')) {
      foldSection('activity-log', actLog.previousElementSibling, [actLog]);
    }
  }

  function findChatHistoryBox(feed, bar, drawer) {
    const byExplicit = byId('workspaceChatHistorySection');
    if (byExplicit) return byExplicit;
    const parent = feed.parentElement;
    if (!parent) return null;
    for (const child of parent.children) {
      if (child === feed || child === bar || child === drawer) continue;
      const txt = child.textContent || '';
      if (txt.includes('채팅 기록') && txt.includes('새 채팅')) {
        return child;
      }
    }
    return null;
  }

  function simplifyCareerLibrary() {
    const careerPanel = document.querySelector('.careerLibrary');
    if (!careerPanel) return;

    const askBtn = byId('careerAskSetup');
    const driveBtn = byId('careerDriveSetup');
    if (askBtn) askBtn.classList.add('secomCareerSetupHide');
    if (driveBtn) driveBtn.classList.add('secomCareerSetupHide');

    const headBtnWrap = askBtn?.parentElement || driveBtn?.parentElement;
    if (headBtnWrap && !byId('secomCareerOpenSettings')) {
      const settingsBtn = document.createElement('button');
      settingsBtn.type = 'button';
      settingsBtn.id = 'secomCareerOpenSettings';
      settingsBtn.className = 'secomCalmBtn';
      settingsBtn.textContent = '⚙️ 설정에서 연결 관리';
      settingsBtn.addEventListener('click', () => {
        byId('openSecomSettings')?.click();
      });
      headBtnWrap.appendChild(settingsBtn);
    }

    const localLib = careerPanel.querySelector('.localCareerLibrary');
    if (localLib && !byId('secomLocalLibToggleBar')) {
      const bar = document.createElement('div');
      bar.id = 'secomLocalLibToggleBar';
      bar.className = 'secomCareerCompactBar';
      bar.innerHTML = `
        <span>📁 <strong>이 PC 자료 라이브러리</strong> (자동 분류·폴더 관리)</span>
        <button type="button" class="secomCalmToggle" id="secomLocalLibToggleBtn">펼치기 ▾</button>
      `;
      localLib.before(bar);
      localLib.classList.add('secomFoldCollapsed');
      const toggleBtn = byId('secomLocalLibToggleBtn');
      toggleBtn?.addEventListener('click', () => {
        const nowHidden = !localLib.classList.contains('secomFoldCollapsed');
        localLib.classList.toggle('secomFoldCollapsed', nowHidden);
        toggleBtn.textContent = nowHidden ? '펼치기 ▾' : '접기 ▴';
      });
    }
  }

  let autoRouterEnsured = false;
  async function ensureAutoRouterConnected() {
    if (autoRouterEnsured) return;
    autoRouterEnsured = true;
    try {
      const st = await window.secomDesktop?.getOnlyChatState?.();
      const sel = byId('agentProvider');
      if (st?.connected && sel && sel.value !== 'onlychat') {
        const hasOnlyChat = Array.from(sel.options).some((o) => o.value === 'onlychat');
        if (hasOnlyChat) {
          sel.value = 'onlychat';
          sel.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }
    } catch {}
  }

  function enhanceWorkspaceChat() {
    injectStyles();
    wireSidebarCollapse();
    simplifyCareerLibrary();
    void ensureAutoRouterConnected();
    const feed = byId('workspaceChatFeed');
    const promptInput = byId('workspaceMessage');
    const sendBtn = byId('sendWorkspaceMessage');
    if (!feed || !promptInput) return;

    let bar = byId('secomCalmBar');
    let drawer = byId('secomCalmAdvancedDrawer');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'secomCalmBar';
      bar.className = 'secomCalmBar';
      bar.innerHTML = `
        <div class="secomCalmQuick">
          <button type="button" class="secomCalmBtn secomCalmPrimary" data-calm-action="apply">📄 원서접수 시작</button>
          <button type="button" class="secomCalmBtn" data-calm-action="school">🎓 학교·장학 설정</button>
          <button type="button" class="secomCalmBtn" data-calm-action="browser">🌐 채용사이트 열기</button>
        </div>
        <div class="secomCalmQuick">
          <button type="button" class="secomEngineBadge" id="secomOnlyChatEngineBadge" title="OnlyChat 엔진 작동 상태 확인">OnlyChat 확인 중…</button>
          <button type="button" class="secomCalmToggle" id="secomCalmDrawerToggle">⚙️ 연결·권한·기록 ▾</button>
        </div>
      `;
      feed.before(bar);

      bar.addEventListener('click', (event) => {
        if (event.target?.closest?.('#secomOnlyChatEngineBadge')) {
          if (window.SecomOnlyChatProviderModule?.open) {
            void window.SecomOnlyChatProviderModule.open();
          } else {
            byId('connectAI')?.click();
          }
          return;
        }
        const act = event.target?.closest?.('[data-calm-action]')?.dataset?.calmAction;
        if (!act) return;
        if (act === 'apply') {
          promptInput.value = '잡코리아와 게임잡에서 내 프로필에 맞는 공고를 찾아 원서접수를 진행해줘.';
          promptInput.focus();
          sendBtn?.click();
        } else if (act === 'school') {
          const schBtn = byId('secomScholarshipBtn');
          if (schBtn) {
            schBtn.click();
          } else {
            promptInput.value = '학교 일정과 맞춤형 장학금 알림 세팅을 시작하자.';
            promptInput.focus();
            sendBtn?.click();
          }
        } else if (act === 'browser') {
          const navBtn = Array.from(document.querySelectorAll('button, [role="tab"]')).find((b) =>
            b.textContent?.includes('브라우저 작업')
          );
          navBtn?.click();
        }
      });
    }

    if (!drawer) {
      drawer = document.createElement('div');
      drawer.id = 'secomCalmAdvancedDrawer';
      drawer.className = 'secomCalmDrawer';
      drawer.dataset.collapsed = 'true';
      bar.after(drawer);

      const toggleBtn = byId('secomCalmDrawerToggle');
      toggleBtn?.addEventListener('click', () => {
        const collapsed = drawer.dataset.collapsed === 'true';
        drawer.dataset.collapsed = collapsed ? 'false' : 'true';
        toggleBtn.textContent = collapsed ? '⚙️ 연결·권한·기록 ▴' : '⚙️ 연결·권한·기록 ▾';
      });
    }

    const controls = document.querySelector('.workspaceAIControls');
    const permPanel = document.querySelector('.localPermissionPanel');
    const historyBox = findChatHistoryBox(feed, bar, drawer);

    if (controls && !drawer.contains(controls)) drawer.appendChild(controls);
    if (historyBox && historyBox !== drawer && !historyBox.contains(bar) && !drawer.contains(historyBox)) {
      drawer.appendChild(historyBox);
    }
    if (permPanel && !drawer.contains(permPanel)) drawer.appendChild(permPanel);
    window.SecomOnlyChatProviderModule?.renderState?.();
  }

  let debounceTimer = null;
  function scheduleEnhance() {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(enhanceWorkspaceChat, 50);
  }

  function startObserver() {
    enhanceWorkspaceChat();
    const obs = new MutationObserver(scheduleEnhance);
    obs.observe(document.body, { childList: true, subtree: true });
    document.addEventListener('click', () => setTimeout(enhanceWorkspaceChat, 60));
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && String(e.key || '').toLowerCase() === 'b') {
        const wb = byId('secomWorkbench');
        if (!wb) return;
        e.preventDefault();
        setSidebarCollapsed(!wb.classList.contains('secom-sidebar-collapsed'));
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startObserver);
  } else {
    startObserver();
  }
})();

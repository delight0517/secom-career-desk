(() => {
  'use strict';

  const STYLE_ID = 'secom-agent-activity-style';
  const BAR_ID = 'secomAgentActivityBar';
  const DOCK_BTN_ID = 'secomDock3FBtn';

  const DEFAULT_STEPS = [
    '1/3 · 요청 의도와 워크스페이스·프로필 맥락을 읽고 있어요',
    '2/3 · 관련 공고·학교·자료 및 브라우저 상태를 확인하고 있어요',
    '3/3 · 근거를 정리해 신뢰할 수 있는 답변과 다음 행동을 작성하고 있어요',
  ];

  let activeRun = null;

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      @keyframes secomAgentWander {
        0%   { left: 6%;  transform: translateY(0px) scale(1); }
        25%  { left: 36%; transform: translateY(-3px) scale(1.06); }
        50%  { left: 72%; transform: translateY(1px) scale(0.98); }
        75%  { left: 88%; transform: translateY(-2px) scale(1.05); }
        100% { left: 6%;  transform: translateY(0px) scale(1); }
      }
      @keyframes secomAgentPulse {
        0%, 100% { box-shadow: 0 0 0 0 rgba(53, 111, 214, 0.35), 0 4px 12px rgba(53, 111, 214, 0.25); }
        50%      { box-shadow: 0 0 0 7px rgba(19, 134, 108, 0.0), 0 4px 16px rgba(19, 134, 108, 0.32); }
      }
      #${BAR_ID} {
        margin: 8px 0 6px;
        padding: 10px 12px;
        border-radius: 12px;
        border: 1px solid #d5e3f7;
        background: linear-gradient(135deg, #f4f8ff 0%, #eefaf6 100%);
        display: none;
        flex-direction: column;
        gap: 8px;
        transition: opacity 0.28s ease, transform 0.28s ease;
      }
      #${BAR_ID}.visible { display: flex; }
      .secom-agent-track {
        position: relative;
        height: 28px;
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.85);
        border: 1px solid #dce7f5;
        overflow: hidden;
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 0 14px;
        font-size: 11px;
        color: #64748b;
      }
      .secom-agent-orb {
        position: absolute;
        top: 3px;
        width: 20px;
        height: 20px;
        border-radius: 999px;
        background: linear-gradient(135deg, #356fd6, #13866c);
        color: #fff;
        font-size: 11px;
        display: flex;
        align-items: center;
        justify-content: center;
        animation: secomAgentWander 4.2s ease-in-out infinite, secomAgentPulse 1.8s ease-in-out infinite;
        pointer-events: none;
      }
      .secom-agent-steps {
        display: flex;
        flex-direction: column;
        gap: 3px;
        font-size: 11.5px;
        color: #1d2939;
      }
      .secom-agent-step {
        display: flex;
        align-items: center;
        gap: 6px;
        opacity: 0.72;
      }
      .secom-agent-step.active {
        font-weight: 600;
        color: #1e40af;
        opacity: 1;
      }
      .secom-agent-step.done {
        color: #13866c;
        opacity: 0.92;
      }
    `;
    document.head.appendChild(style);
  }

  function ensureBar() {
    ensureStyles();
    let bar = document.getElementById(BAR_ID);
    if (bar) return bar;
    const feed = document.getElementById('workspaceChatFeed');
    if (!feed || !feed.parentNode) return null;
    bar = document.createElement('div');
    bar.id = BAR_ID;
    bar.setAttribute('aria-live', 'polite');
    bar.innerHTML = `
      <div class="secom-agent-track">
        <span>탐색</span>
        <span>자료 확인</span>
        <span>분석</span>
        <span>답변 정리</span>
        <div class="secom-agent-orb" title="세콤 에이전트 작업 중">✦</div>
      </div>
      <div class="secom-agent-steps" id="secomAgentStepsList"></div>
    `;
    feed.parentNode.insertBefore(bar, feed);
    return bar;
  }

  function renderSteps() {
    const list = document.getElementById('secomAgentStepsList');
    if (!list || !activeRun) return;
    list.innerHTML = activeRun.steps
      .map((label, idx) => {
        const isLast = idx === activeRun.steps.length - 1;
        const cls = activeRun.finished
          ? 'done'
          : isLast
          ? 'active'
          : 'done';
        const icon = cls === 'done' ? '✓' : '◌';
        return `<div class="secom-agent-step ${cls}"><span>${icon}</span><span>${label}</span></div>`;
      })
      .join('');
  }

  function startActivity(initialLabel) {
    const bar = ensureBar();
    if (!bar) return;
    if (activeRun) {
      activeRun.timers.forEach((t) => clearTimeout(t));
    }
    const run = {
      steps: [initialLabel || DEFAULT_STEPS[0]],
      finished: false,
      timers: [],
    };
    activeRun = run;
    bar.classList.add('visible');
    renderSteps();

    run.timers.push(
      setTimeout(() => {
        if (activeRun !== run || run.finished) return;
        if (run.steps.length < 2) {
          run.steps.push(DEFAULT_STEPS[1]);
          renderSteps();
        }
      }, 1400),
    );
    run.timers.push(
      setTimeout(() => {
        if (activeRun !== run || run.finished) return;
        if (run.steps.length < 3) {
          run.steps.push(DEFAULT_STEPS[2]);
          renderSteps();
        }
      }, 3100),
    );
  }

  function pushStep(label) {
    if (!label) return;
    if (!activeRun) startActivity(label);
    if (activeRun.steps[activeRun.steps.length - 1] !== label) {
      activeRun.steps.push(label);
      if (activeRun.steps.length > 5) {
        activeRun.steps = activeRun.steps.slice(-5);
      }
      renderSteps();
    }
  }

  function finishActivity(summaryLabel) {
    if (!activeRun) return;
    const run = activeRun;
    run.timers.forEach((t) => clearTimeout(t));
    // Guarantee at least 3 visible action updates so the user always sees what the agent did
    while (run.steps.length < 3) {
      run.steps.push(DEFAULT_STEPS[run.steps.length] || '최종 답변 확인 및 정리 완료');
    }
    if (summaryLabel && run.steps[run.steps.length - 1] !== summaryLabel) {
      run.steps.push(summaryLabel);
    }
    run.finished = true;
    renderSteps();
    setTimeout(() => {
      if (activeRun === run) {
        const bar = document.getElementById(BAR_ID);
        if (bar) bar.classList.remove('visible');
        activeRun = null;
      }
    }, 2400);
  }

  function ensureDock3FButton() {
    if (document.getElementById(DOCK_BTN_ID)) return;
    const head = document.querySelector('.browserHead');
    if (!head) return;
    const btn = document.createElement('button');
    btn.id = DOCK_BTN_ID;
    btn.type = 'button';
    btn.className = 'rowbtn';
    btn.textContent = '🌐 3F 옆에 띄우기';
    btn.title = '세콤 왼쪽 · 전용 3F 브라우저 오른쪽 나란히 배치';
    btn.style.cssText = 'background:#eef6ff;border:1px solid #9bb8e8;color:#1e40af;font-weight:600;';
    btn.addEventListener('click', async () => {
      const urlInput = document.getElementById('siteUrl');
      const target = urlInput?.value?.trim() || 'https://www.gamejob.co.kr/';
      btn.disabled = true;
      btn.textContent = '3F 연결 중...';
      try {
        await window.secomDesktop?.openSide3FBrowser?.(target);
      } finally {
        btn.disabled = false;
        btn.textContent = '🌐 3F 옆에 띄우기';
      }
    });
    head.appendChild(btn);
  }

  window.addEventListener('secom-agent-step', (ev) => {
    const label = ev?.detail?.label;
    if (label) pushStep(String(label));
  });

  document.addEventListener('secom-onlychat-request-state', (ev) => {
    if (ev?.detail?.active) {
      startActivity('1/3 · 요청을 이해하고 세콤 프로필·컨텍스트를 불러오는 중...');
    } else {
      finishActivity('✓ 작업 완료 · 답변을 확인해 주세요');
    }
  });

  window.secomAgentActivity = {
    start: startActivity,
    step: pushStep,
    finish: finishActivity,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      ensureBar();
      ensureDock3FButton();
    });
  } else {
    ensureBar();
    ensureDock3FButton();
  }
})();

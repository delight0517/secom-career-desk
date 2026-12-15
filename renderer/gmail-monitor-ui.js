(() => {
  const byId = (id) => document.getElementById(id);
  const drivePanel = document.querySelector('.drivePanel');
  if (!drivePanel) return;
  drivePanel.insertAdjacentHTML('afterend', `
    <section class="gmailWatch" aria-label="Google 프로젝트 요청 메일 감시">
      <header class="gmailWatchHead"><div><strong>Gmail 연결 · Google 요청 메일 감시</strong><p>Drive에서 연결한 것과 같은 Google 계정을 사용합니다.</p></div><span id="gmailWatchStatus" role="status" aria-live="polite">상태 확인 중…</span></header>
      <div class="gmailWatchControls">
        <button id="gmailConnect">Google 계정 연결</button>
        <label>확인 간격<select id="gmailInterval"><option value="15">15분</option><option value="30" selected>30분</option><option value="60">1시간</option><option value="240">4시간</option></select></label>
        <button id="gmailToggle" class="primary" disabled>감시 시작</button>
        <button id="gmailCheckNow" disabled>지금 확인</button>
        <button id="gmailDisconnect" hidden>연결 해제</button>
      </div>
      <p class="gmailWatchNote">한 번 Google 계정을 연결하면 Drive와 Gmail이 같은 계정을 기억합니다. Gmail 권한은 메일 본문을 읽지 않는 메타데이터 전용입니다. 현재 자동 감시는 받은편지함 최근 50개 중 Google 발신자와 제목에 ‘quota’가 있는 메일만 찾아 발신자·제목·날짜를 이 PC에 기록합니다. Secom이 종료되면 감시도 멈추고, 다시 켜면 이어집니다.</p>
      <div id="gmailLastMatch" class="gmailLastMatch" hidden></div>
    </section>`);
  const style = document.createElement('style');
  style.textContent = '.gmailWatch{margin-top:10px;padding:13px;border:1px solid #dce5f0;border-radius:11px;background:#fff;display:grid;gap:9px;color:#26364a}.gmailWatchHead,.gmailWatchControls{display:flex;align-items:center;justify-content:space-between;gap:9px;flex-wrap:wrap}.gmailWatchHead strong{font-size:14px}.gmailWatchHead p,.gmailWatchNote{margin:3px 0 0;color:#5c6c82;font-size:11px}.gmailWatchHead span{color:#465970;font-size:12px}.gmailWatchControls label{display:flex;align-items:center;gap:7px;color:#43546a;font-size:12px}.gmailWatchControls select{padding:7px 8px}.gmailLastMatch{padding:9px 11px;border:1px solid #b9d9ca;border-radius:8px;background:#f1faf5;color:#284d3e;font-size:12px}.gmailLastMatch[hidden],.gmailWatch button[hidden]{display:none}.gmailWatch button:disabled{color:#334155;background:#eef2f7;opacity:1;cursor:not-allowed}@media(max-width:650px){.gmailWatchHead,.gmailWatchControls{align-items:stretch;flex-direction:column}.gmailWatchControls>*{width:100%}}';
  document.head.append(style);

  let current = { configured: false, connected: false, enabled: false, intervalMinutes: 30 };
  const setStatus = (value) => { byId('gmailWatchStatus').textContent = value; };
  const localTime = (value) => {
    if (!value) return '아직 확인하지 않음';
    const date = new Date(value);
    return Number.isNaN(date.valueOf()) ? String(value) : date.toLocaleString();
  };
  const renderStatus = (value) => {
    current = value;
    window.dispatchEvent(new CustomEvent('secom-gmail-monitor-status', { detail: { connected: Boolean(value.connected), configured: Boolean(value.configured), enabled: Boolean(value.enabled), intervalMinutes: Number(value.intervalMinutes || 30), email: String(value.email || ''), lastError: String(value.lastError || '') } }));
    byId('gmailConnect').textContent = value.connected ? `같은 계정 연결됨 · ${value.email || 'Google 계정'}` : 'Google 계정 연결';
    byId('gmailDisconnect').hidden = !value.connected;
    byId('gmailToggle').disabled = !value.connected;
    byId('gmailToggle').textContent = value.enabled ? '감시 중단' : '감시 시작';
    byId('gmailCheckNow').disabled = !value.connected;
    byId('gmailInterval').value = String(value.intervalMinutes || 30);
    if (value.lastError) setStatus(`마지막 확인 실패 · ${value.lastError}`);
    else if (value.enabled) setStatus(`감시 중 · ${value.intervalMinutes}분 간격 · 마지막 확인 ${localTime(value.lastCheckedAt)}`);
    else if (value.connected) setStatus(`연결됨 · 감시 꺼짐 · 마지막 확인 ${localTime(value.lastCheckedAt)}`);
    else setStatus(value.configured ? 'Google 계정을 연결하면 Drive와 Gmail에 함께 사용합니다.' : '이 Secom 앱의 Google 로그인이 아직 준비되지 않았습니다. 앱 업데이트를 기다려 주세요.');
    const match = byId('gmailLastMatch');
    if (value.lastMatch?.id) {
      match.hidden = false;
      match.textContent = `최근 발견 · ${value.lastMatch.subject || '제목 없음'} · ${value.lastMatch.from || 'Google'} · ${localTime(value.lastMatch.date || value.lastMatch.internalDate)}`;
    } else { match.hidden = true; match.textContent = ''; }
  };
  const run = async (button, work, busy) => {
    const oldText = button.textContent;
    button.disabled = true;
    if (busy) button.textContent = busy;
    try { renderStatus(await work()); }
    catch (error) { setStatus(error.message || 'Gmail 작업을 완료하지 못했습니다.'); }
    finally { button.disabled = false; button.textContent = button === byId('gmailToggle') ? (current.enabled ? '감시 중단' : '감시 시작') : oldText; renderStatus(current); }
  };
  byId('gmailConnect').onclick = event => run(byId('gmailConnect'), () => window.secomDesktop.connectGoogleAccount({}, event.isTrusted), 'Google 계정 연결 중…');
  byId('gmailToggle').onclick = () => run(byId('gmailToggle'), () => window.secomDesktop.setGmailMonitor({ enabled: !current.enabled, intervalMinutes: Number(byId('gmailInterval').value) }), '설정 저장 중…');
  byId('gmailCheckNow').onclick = () => run(byId('gmailCheckNow'), () => window.secomDesktop.checkGmailMonitor(), '메일 제목 확인 중…');
  byId('gmailDisconnect').onclick = () => run(byId('gmailDisconnect'), () => window.secomDesktop.disconnectGoogleAccount(), 'Google 연결 해제 중…');
  window.secomDesktop.onGmailMonitorStatus(renderStatus);
  window.secomDesktop.getGmailMonitorStatus().then(renderStatus).catch((error) => setStatus(error.message || 'Gmail 감시 상태를 읽지 못했습니다.'));
})();

(() => {
  'use strict';
  const contract = Object.freeze({ id: 'secom.only-chat-provider', version: '1.0.0', apiVersion: 1, stateSchemaVersion: 1 });
  let state = { connected: false, profiles: [], selectedProfileId: '', status: 'disconnected' };
  let dialog, statusNode, listeners;
  const provider = () => document.getElementById('agentProvider');
  const setStatus = (message) => {
    if (statusNode) statusNode.textContent = message;
    const target = document.getElementById('workspaceAIStatus');
    if (target && provider()?.value === 'onlychat') target.textContent = message;
  };
  const setRequestStatus = (message) => setStatus(String(message || '').slice(0, 160));
  const formatEngineTag = (engine) => {
    if (!engine || engine.mode === 'disconnected') return '';
    if (engine.mode === 'onlychat-desktop' && engine.port) return `OnlyChat Desktop :${engine.port}`;
    if (engine.mode === 'ai-account-router') return 'AI Account Router :18880';
    return '';
  };
  const formatEngineBadge = (activeProvider, engine, connected) => {
    if (activeProvider && activeProvider !== 'onlychat') {
      const label = activeProvider === 'aside' ? 'Aside' : 'ChatGPT';
      return { text: `엔진: ${label}`, state: 'external', title: `현재 선택된 AI 엔진: ${label} (OnlyChat 미사용)` };
    }
    const last = engine?.lastCall;
    const lastSuffix = last ? (last.ok ? ' · 최근 ✓' : ' · 오류 !') : '';
    const lastDetail = !last ? '아직 호출 기록 없음'
      : last.ok ? `최근 성공 (${last.model || '기본 모델'} · ${new Date(last.timestamp).toLocaleTimeString()})`
        : `최근 오류 (${last.error || '요청 실패'} · ${new Date(last.timestamp).toLocaleTimeString()})`;
    if (connected && engine?.mode === 'onlychat-desktop' && engine.port) {
      return {
        text: `OnlyChat :${engine.port}${lastSuffix}`,
        state: 'connected',
        title: `OnlyChat Desktop 엔진 작동 중 (${engine.endpointUrl}${engine.pid ? `, PID ${engine.pid}` : ''}) · ${lastDetail}`,
      };
    }
    if (connected && engine?.mode === 'ai-account-router') {
      return {
        text: `OnlyChat Router :18880${lastSuffix}`,
        state: 'connected',
        title: `OnlyChat AI Account Router 작동 중 (http://127.0.0.1:18880) · ${lastDetail}`,
      };
    }
    if (!connected && engine?.mode === 'onlychat-desktop' && engine.port) {
      return {
        text: `OnlyChat 감지 :${engine.port} (연결 필요)`,
        state: 'detected',
        title: `OnlyChat Desktop(${engine.endpointUrl})이 실행 중이지만 Secom과 페어링되지 않았습니다. 클릭해 연결하세요.`,
      };
    }
    return {
      text: 'OnlyChat 미연결',
      state: 'disconnected',
      title: 'OnlyChat 엔진이 실행 중이지 않거나 연결되지 않았습니다. 클릭해 상태를 확인하세요.',
    };
  };
  const renderEngineDiag = () => {
    const box = dialog?.querySelector('#onlyChatEngineDiag');
    if (!box) return;
    const engine = state.engine;
    const modeLabel = engine?.mode === 'onlychat-desktop'
      ? (state.connected ? 'OnlyChat Desktop (로컬 데몬)' : 'OnlyChat Desktop 감지됨 (페어링 필요)')
      : engine?.mode === 'ai-account-router' ? 'AI Account Router (로컬 라우터 :18880)'
        : '미연결 (OnlyChat 미실행)';
    const endpointText = engine?.endpointUrl || '없음';
    const last = engine?.lastCall;
    const lastText = !last ? '아직 호출 기록 없음'
      : last.ok ? `성공 (${last.model || '기본 모델'} · ${new Date(last.timestamp).toLocaleTimeString()})`
        : `오류 (${last.error || '요청 실패'} · ${new Date(last.timestamp).toLocaleTimeString()})`;
    box.replaceChildren();
    const lines = [
      `활성 엔진: ${modeLabel}`,
      `엔드포인트: ${endpointText}${engine?.pid ? ` (PID ${engine.pid})` : ''}`,
      `연결 상태: ${state.connected ? '연결됨' : '미연결'}${engine?.version ? ` · OnlyChat v${engine.version}` : ''}`,
      `최근 호출: ${lastText}`,
    ];
    for (const text of lines) {
      const div = document.createElement('div');
      div.textContent = text;
      box.append(div);
    }
  };
  const renderState = () => {
    const profile = state.profiles.find(item => item.id === state.selectedProfileId);
    const engineTag = formatEngineTag(state.engine);
    const engineSuffix = engineTag ? ` · ${engineTag}` : '';
    const message = !state.connected ? 'Only Chat 미연결 · AI Router 공유를 켜고 페어링하세요.'
      : profile ? `Only Chat 연결됨 · ${profile.name}${engineSuffix} · 사용량 보고 안 됨` : `Only Chat 연결됨${engineSuffix} · 공유 계정을 선택하세요.`;
    setStatus(message);
    if (statusNode) statusNode.title = state.engine?.endpointUrl ? `활성 엔드포인트: ${state.engine.endpointUrl}` : 'Only Chat 엔진 미연결';
    const settingsStatus = document.getElementById('settingsAiStatus');
    if (settingsStatus && document.getElementById('settingsAiProvider')?.value === 'onlychat') settingsStatus.textContent = message;
    const badge = document.getElementById('secomOnlyChatEngineBadge');
    if (badge) {
      const info = formatEngineBadge(provider()?.value || 'onlychat', state.engine, state.connected);
      badge.textContent = info.text;
      badge.dataset.engineState = info.state;
      badge.title = info.title;
    }
    renderEngineDiag();
  };
  const snapshot = () => ({ schemaVersion: 1, state: { ...state, profiles: state.profiles.map(item => ({ ...item })) } });
  const restore = (value) => {
    if (value?.schemaVersion !== 1 || typeof value.state?.connected !== 'boolean' || !Array.isArray(value.state.profiles)) return false;
    state = { ...value.state, profiles: value.state.profiles.filter(item => typeof item?.id === 'string').map(item => ({ id: item.id, name: String(item.name || '').slice(0, 100), email: item.email || null })) };
    renderState(); return true;
  };
  const ensureDialog = () => {
    if (dialog) return dialog;
    dialog = document.createElement('dialog'); dialog.id = 'onlyChatPairDialog';
    dialog.innerHTML = `<form method="dialog" id="onlyChatPairForm"><h2>Only Chat 연결</h2><p>Only Chat에서 <b>AI Router 공유</b>를 켠 뒤 새 페어링 코드를 만들고 여기에 붙여 넣으세요. 코드는 한 번만 사용됩니다.</p><div id="onlyChatEngineDiag" style="padding:8px 10px;border:1px solid #e2e8f0;border-radius:8px;background:#f8fafc;font-size:12px;line-height:1.5;color:#334155"></div><label for="onlyChatPairCode">페어링 코드</label><input id="onlyChatPairCode" type="password" autocomplete="off" spellcheck="false" maxlength="100"><div id="onlyChatProfileArea" hidden><label for="onlyChatProfileSelect">사용할 공유 계정</label><select id="onlyChatProfileSelect"></select><button type="button" id="onlyChatRefreshProfiles">계정 새로고침</button></div><p id="onlyChatPairStatus" role="status" aria-live="polite"></p><div><button type="button" id="onlyChatPairClose">닫기</button><button type="button" id="onlyChatDisconnect" hidden>연결 해제</button><button type="button" id="onlyChatPairSubmit" class="primary">연결</button><button type="button" id="onlyChatProfileSave" hidden>계정 선택</button></div></form>`;
    const style = document.createElement('style'); style.textContent = '#onlyChatPairDialog{width:min(520px,calc(100vw - 30px));border:1px solid #cbd5e1;border-radius:12px;padding:20px;color:#172033}#onlyChatPairDialog::backdrop{background:#17203388}#onlyChatPairForm{display:grid;gap:10px}#onlyChatPairForm h2,#onlyChatPairForm p{margin:0}#onlyChatPairForm p{line-height:1.5;color:#475569}#onlyChatPairForm input,#onlyChatPairForm select{padding:9px;border:1px solid #cbd5e1;border-radius:7px}#onlyChatPairForm>div:last-child{display:flex;justify-content:flex-end;gap:8px;margin-top:8px}';
    dialog.prepend(style); document.body.append(dialog);
    const byId = id => dialog.querySelector(`#${id}`);
    byId('onlyChatPairClose').onclick = () => dialog.close();
    byId('onlyChatPairSubmit').onclick = async () => {
      const input = byId('onlyChatPairCode'), submit = byId('onlyChatPairSubmit'), message = byId('onlyChatPairStatus');
      submit.disabled = true; message.textContent = '연결 정보를 암호화해 저장하고 계정을 확인합니다…';
      try { state = await window.secomDesktop.connectOnlyChat(input.value); input.value = ''; renderState(); await refreshProfileSelect(); message.textContent = state.warning || '연결 정보를 Windows 보안 저장소에 저장했습니다.'; }
      catch (error) { input.value = ''; message.textContent = error.message || '연결하지 못했습니다.'; }
      finally { submit.disabled = false; }
    };
    byId('onlyChatRefreshProfiles').onclick = async () => { try { state = await window.secomDesktop.refreshOnlyChatProfiles(); renderState(); await refreshProfileSelect(); byId('onlyChatPairStatus').textContent = '계정 목록을 새로 불러왔습니다.'; } catch (error) { byId('onlyChatPairStatus').textContent = error.message || '계정 목록을 불러오지 못했습니다.'; } };
    byId('onlyChatProfileSave').onclick = async () => { try { state = await window.secomDesktop.selectOnlyChatProfile(byId('onlyChatProfileSelect').value); renderState(); byId('onlyChatPairStatus').textContent = '사용할 계정을 저장했습니다.'; } catch (error) { byId('onlyChatPairStatus').textContent = error.message || '계정을 선택하지 못했습니다.'; } };
    byId('onlyChatDisconnect').onclick = async () => {
      const button = byId('onlyChatDisconnect'); button.disabled = true;
      try { state = await window.secomDesktop.disconnectOnlyChat(); renderState(); byId('onlyChatPairStatus').textContent = 'Only Chat 권한과 이 PC의 암호화 연결 정보를 해제했습니다.'; await refreshProfileSelect(); }
      catch (error) { byId('onlyChatPairStatus').textContent = error.message || '연결을 해제하지 못했습니다.'; }
      finally { button.disabled = false; }
    };
    return dialog;
  };
  async function refreshProfileSelect() {
    const root = ensureDialog(), area = root.querySelector('#onlyChatProfileArea'), select = root.querySelector('#onlyChatProfileSelect');
    area.hidden = !state.connected; root.querySelector('#onlyChatDisconnect').hidden = !state.connected;
    root.querySelector('#onlyChatPairSubmit').hidden = state.connected; root.querySelector('#onlyChatProfileSave').hidden = !state.connected;
    select.replaceChildren(...state.profiles.map(item => { const option = document.createElement('option'); option.value = item.id; option.textContent = item.email ? `${item.name} · ${item.email}` : item.name; return option; }));
    select.value = state.selectedProfileId;
  }
  const open = async () => {
    const root = ensureDialog();
    try { state = await window.secomDesktop.getOnlyChatState(); } catch {}
    renderState();
    root.querySelector('#onlyChatPairStatus').textContent = state.connected ? '연결은 이 PC의 보안 저장소에 암호화되어 있습니다.' : 'Only Chat에서 공유 코드를 만든 뒤 입력하세요.';
    root.querySelector('#onlyChatPairCode').value = '';
    if (state.connected) await refreshProfileSelect();
    root.showModal();
  };
  const init = async () => {
    if (listeners) return;
    listeners = new AbortController();
    const controls = document.querySelector('.workspaceAIControls');
    if (controls && !document.getElementById('onlyChatProviderStatus')) { statusNode = document.createElement('span'); statusNode.id = 'onlyChatProviderStatus'; statusNode.className = 'workspaceMeta'; statusNode.setAttribute('role', 'status'); statusNode.setAttribute('aria-live', 'polite'); controls.append(statusNode); }
    else statusNode = document.getElementById('onlyChatProviderStatus');
    const connect = document.getElementById('connectAI');
    connect?.addEventListener('click', event => { if (provider()?.value !== 'onlychat') return; event.preventDefault(); event.stopImmediatePropagation(); void open(); }, { capture: true, signal: listeners.signal });
    document.getElementById('disconnectAI')?.addEventListener('click', event => { if (provider()?.value !== 'onlychat') return; event.preventDefault(); event.stopImmediatePropagation(); void open(); }, { capture: true, signal: listeners.signal });
    document.addEventListener('click', event => {
      const action = event.target?.closest?.('[data-settings-action="ai-connect"], [data-settings-action="ai-disconnect"]');
      if (!action) return;
      const settingsProvider = document.getElementById('settingsAiProvider');
      if (settingsProvider?.value !== 'onlychat') return;
      event.preventDefault(); event.stopImmediatePropagation();
      if (action.dataset.settingsAction === 'ai-connect' && provider()) { provider().value = 'onlychat'; provider().dispatchEvent(new Event('change', { bubbles: true })); }
      void open();
    }, { capture: true, signal: listeners.signal });
    provider()?.addEventListener('change', renderState, { signal: listeners.signal });
    document.getElementById('settingsAiProvider')?.addEventListener('change', renderState, { signal: listeners.signal });
    if (controls && !document.getElementById('cancelOnlyChatAI')) {
      const stop = document.createElement('button'); stop.id = 'cancelOnlyChatAI'; stop.type = 'button'; stop.textContent = 'Only Chat 응답 중단'; stop.hidden = true; stop.title = '현재 Only Chat 응답 요청을 취소합니다.'; controls.append(stop);
      stop.addEventListener('click', async () => { stop.disabled = true; window.secomOnlyChatCancellationPending = true; try { const result = await window.secomDesktop.cancelOnlyChatRequests(); if (!result?.cancelled) { window.secomOnlyChatCancellationPending = false; setStatus('취소할 진행 중 요청이 없습니다.'); } } catch (error) { window.secomOnlyChatCancellationPending = false; setStatus(error.message || 'Only Chat 요청을 취소하지 못했습니다.'); } finally { stop.disabled = false; } }, { signal: listeners.signal });
    }
    document.addEventListener('secom-onlychat-request-state', event => {
      const stop = document.getElementById('cancelOnlyChatAI');
      if (stop) stop.hidden = !(event.detail?.active === true && provider()?.value === 'onlychat');
      if (event.detail?.active === false) {
        window.secomDesktop.getOnlyChatState()
          .then(next => { if (next) { state = next; renderState(); } })
          .catch(() => {});
      }
    }, { signal: listeners.signal });
    try { state = await window.secomDesktop.getOnlyChatState(); renderState(); } catch { setStatus('Only Chat 연결 상태를 읽지 못했습니다.'); }
  };
  const dispose = () => { listeners?.abort(); listeners = null; if (dialog?.open) dialog.close(); dialog?.remove(); dialog = null; statusNode?.remove(); statusNode = null; };
  window.SecomOnlyChatProviderModule = Object.freeze({ contract, init, dispose, snapshot, restore, setRequestStatus, open, renderState });
  void init();
})();

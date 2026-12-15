(() => {
  const pendingKey = '__secomHotReloadPending';
  const stateKey = '__secomHotReloadState';
  const composerDraftKey = 'secom-chat-composer-draft-v1';
  const restore = () => {
    if (sessionStorage.getItem(pendingKey) === '1') {
      try {
        const state = JSON.parse(sessionStorage.getItem(stateKey) || '{}');
        for (const item of state.fields || []) {
          const element = document.getElementById(item.id);
          if (!element || element.type === 'password' || element.type === 'file') continue;
          if (item.kind === 'check') element.checked = !!item.value;
          else if (item.kind === 'select') element.value = item.value;
          else element.value = item.value;
        }
        if (Number.isFinite(state.scrollY)) window.scrollTo(0, state.scrollY);
        if (state.focusId) setTimeout(() => {
          const active = document.getElementById(state.focusId);
          if (active && active.type !== 'password' && active.type !== 'file') {
            active.focus({ preventScroll: true });
            if (Number.isInteger(state.selectionStart) && typeof active.setSelectionRange === 'function') {
              try { active.setSelectionRange(state.selectionStart, state.selectionEnd); } catch {}
            }
          }
        }, 0);
      } catch {}
    }
    const composer = document.getElementById('workspaceMessage');
    if (composer) {
      try {
        if (!composer.value) composer.value = localStorage.getItem(composerDraftKey) || '';
        localStorage.removeItem(composerDraftKey);
      } catch {}
    }
    sessionStorage.removeItem(pendingKey);
    sessionStorage.removeItem(stateKey);
  };
  window.addEventListener('pagehide', () => {
    try {
      const composer = document.getElementById('workspaceMessage');
      if (composer?.value) localStorage.setItem(composerDraftKey, composer.value);
      else localStorage.removeItem(composerDraftKey);
    } catch {}
    if (sessionStorage.getItem(pendingKey) !== '1') return;
    const fields = [...document.querySelectorAll('input[id],textarea[id],select[id]')]
      .filter((element) => element.type !== 'password' && element.type !== 'file' && !element.disabled)
      .map((element) => ({ id: element.id, kind: element.type === 'checkbox' || element.type === 'radio' ? 'check' : element.tagName === 'SELECT' ? 'select' : 'value', value: element.type === 'checkbox' || element.type === 'radio' ? element.checked : element.value }));
    const active = document.activeElement;
    let selectionStart = null;
    let selectionEnd = null;
    try { selectionStart = active.selectionStart; selectionEnd = active.selectionEnd; } catch {}
    sessionStorage.setItem(stateKey, JSON.stringify({ fields, focusId: active?.id || '', selectionStart, selectionEnd, scrollY: window.scrollY }));
  });
  restore();
})();

(() => {
  const byId = (id) => document.getElementById(id);
  let driveRow = document.querySelector('.driveRow');
  if (!driveRow) {
    const chat = document.querySelector('.workspaceChatBox');
    if (!chat) return;
    driveRow = document.createElement('div'); driveRow.className = 'driveRow';
    driveRow.innerHTML = '<input id="driveLink" type="url" placeholder="Drive 폴더·문서 링크"><button id="openDrive">Drive 열기</button><button id="saveDriveLink">링크 연결</button>';
    chat.append(driveRow);
  }
  driveRow.insertAdjacentHTML('afterend', `
    <section class="drivePanel" aria-label="Google Drive 문서">
      <div class="driveHead"><strong>Google 계정 · Drive</strong><span id="driveAccountStatus" role="status" aria-live="polite">연결 상태 확인 중…</span></div>
      <div class="driveActions"><button id="driveConnect" class="primary">Google 계정 연결</button><button id="driveChangeAccount" hidden>Google 계정 변경</button><button id="driveDisconnect" hidden>Google 연결 해제</button></div>
      <p class="driveImportNote">Google 계정 연결을 누르면 본인 계정으로 로그인합니다. Drive와 Gmail은 같은 계정을 사용하며, Gmail 기능은 메일 제목·보낸 사람·날짜만 확인하고 본문은 읽지 않습니다. 연결 토큰은 이 Windows 사용자 계정의 보안 저장소에 암호화해 보관합니다.</p>
      <div class="driveLibrary"><input id="driveSearch" type="search" placeholder="내 Google Docs 문서 검색"><button id="driveSearchButton">문서 찾기</button><button id="driveImportCareerDocs" class="primary">취업 자료를 PC로 가져오기</button></div>
      <p class="driveImportNote">이력서·포트폴리오·게임 기획·아트·강의 관련 Google Docs 사본을 선택한 Secom 로컬 작업 폴더에 저장합니다. Drive 원본은 바꾸지 않습니다. PDF·이미지·기타 파일은 별도 로컬 폴더 가져오기를 사용하세요.</p>
      <div id="driveDocuments" class="driveDocuments" role="listbox" aria-label="Google 문서 검색 결과">연결 후 문서를 검색하세요.</div>
      <div id="driveEditor" hidden><div class="driveDocTitle"><strong id="driveDocumentTitle"></strong><span id="driveDocumentStatus">문서를 열면 내용이 표시됩니다.</span></div><textarea id="driveDocumentText" spellcheck="true" aria-label="Google 문서 편집 내용"></textarea><div class="driveActions"><button id="driveAttachToChat">문서를 AI 채팅에 첨부</button><button id="driveApplyAI" hidden>AI 수정안을 편집창에 적용</button><button id="driveSaveDocument" class="primary">Google Drive에 저장</button></div><p>AI가 문서 전체 수정안을 반환하면 검토 후 편집창에 적용할 수 있습니다. 저장은 문서 본문 전체를 일반 텍스트로 교체해 서식(제목·굵게·표)이 단순화될 수 있습니다. Google Drive 저장 전 확인하며, 다른 곳에서 바뀐 문서는 저장을 거부합니다.</p></div>
    </section>`);
  const style = document.createElement('style');
  style.textContent = '.drivePanel{margin-top:10px;padding:11px;border:1px solid #dce5f0;border-radius:10px;background:#fff;display:grid;gap:8px;color:#334155}.driveHead,.driveDocTitle,.driveLibrary,.driveActions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.driveHead{justify-content:space-between}.driveHead span,.driveDocTitle span,.drivePanel p{font-size:11px;color:#62748c}.driveLibrary input{flex:1;min-width:150px}.driveImportNote{margin:0!important}.driveActions details{font-size:12px}.driveActions details[open]{flex:1 0 100%;padding:9px;background:#f5f8fc;border-radius:8px}.driveActions details p,.drivePanel p{margin:2px 0}.driveActions label{display:grid;gap:4px;margin:7px 0;color:#53647a;font-size:11px}.driveActions label input{width:100%;box-sizing:border-box}.driveDocuments{max-height:120px;overflow:auto;display:grid;gap:4px}.driveDocuments button{text-align:left;font-size:12px}.driveDocuments small{color:#62748c;margin-left:6px}.drivePanel textarea{width:100%;box-sizing:border-box;min-height:240px;font:12px/1.55 Consolas,monospace}.drivePanel button:disabled{opacity:1;color:#334155!important;background:#eef2f7!important}.driveDocTitle{justify-content:space-between}.drivePanel[hidden],#driveEditor[hidden]{display:none}@media(max-width:600px){.driveHead,.driveActions,.driveLibrary{align-items:stretch;flex-direction:column}.driveActions>*{width:100%}}';
  document.head.append(style);

  let currentStatus = { configured: false, connected: false, email: '' };
  let openDocument = null;
  let suggestedDocumentText = '';
  window.secomDriveSetupContext = () => `\n\nSecom Google 계정 상태(앱이 확인한 상태): 로그인 ${currentStatus.configured ? '사용 가능' : '이 앱에서 아직 준비되지 않음'}; 계정 ${currentStatus.connected ? '연결됨' : '연결되지 않음'}. 일반 사용자에게 OAuth Client ID나 Client Secret을 만들거나 입력하라고 요청하지 마세요. 앱에서 준비되지 않았다고 표시되면 이는 Secom 개발자 설정/Google 검증이 끝나지 않은 상태입니다. 사용자는 Google 계정 연결 버튼만 누르고 Google 로그인 화면에서 본인 계정을 승인합니다.`;
  const setStatus = (message) => { byId('driveAccountStatus').textContent = message; };
  const setConnectedState = (value) => {
    currentStatus = value;
    const phase = value.auth?.phase;
    const pending = ['preparing', 'waiting', 'exchanging'].includes(phase);
    byId('driveDisconnect').hidden = !value.connected;
    byId('driveChangeAccount').hidden = !value.connected;
    byId('driveConnect').disabled = pending;
    byId('driveChangeAccount').disabled = pending;
    byId('driveConnect').textContent = pending ? 'Google 연결 진행 중…' : value.connected ? '연결 상태 확인' : 'Google 계정 연결';
    if (pending) setStatus(phase === 'exchanging' ? 'Google 승인을 받았습니다. 계정 연결과 저장을 확인하는 중…' : '브라우저의 Google 승인을 기다리는 중…');
    else if (value.connected) setStatus(`연결됨 · ${value.email || 'Google 계정'} · Drive${value.gmailAuthorized ? ' · Gmail' : ''}`);
    else if (value.auth?.error) setStatus(value.auth.error);
    else if (value.configured) setStatus('계정 연결 필요 · Google 로그인을 눌러 주세요.');
    else setStatus('이 Secom 앱에서 Google 연결을 아직 사용할 수 없습니다. 앱 업데이트를 기다려 주세요.');
    window.dispatchEvent(new CustomEvent('secom-google-account-status', { detail: { connected: Boolean(value.connected), configured: Boolean(value.configured), email: String(value.email || ''), gmailAuthorized: Boolean(value.gmailAuthorized), auth: value.auth || {} } }));
  };
  const run = async (button, operation) => {
    button.disabled = true;
    try { return await operation(); }
    catch (error) { const message = error.message || 'Google Drive 요청이 실패했습니다.'; setStatus(message); window.dispatchEvent(new CustomEvent('secom-google-connection-error', { detail: message })); return null; }
    finally { button.disabled = false; }
  };
  const refreshStatus = async () => {
    try { setConnectedState(await window.secomDesktop.getDriveStatus()); }
    catch { setStatus('Google Drive 연결 상태를 읽지 못했습니다.'); }
  };

  byId('driveConnect').onclick = async event => {
    if (!currentStatus.configured) {
      setStatus('Secom의 Google 로그인 설정이 완료될 때까지 기다려 주세요.');
      return;
    }
    if (currentStatus.connected) {
      const value = await run(byId('driveConnect'), () => window.secomDesktop.connectGoogleAccount({}, event.isTrusted));
      if (value) setConnectedState(value);
      return;
    }
    setStatus('시스템 브라우저에서 로그인과 권한 승인을 마치세요. 완료 후 Secom이 계정을 확인합니다. 최대 10분 동안 기다립니다. 로그인 완료 전에 Secom을 닫지 마세요.');
    const value = await run(byId('driveConnect'), () => window.secomDesktop.connectGoogleAccount({}, event.isTrusted));
    if (value) setConnectedState(value);
  };
  byId('driveChangeAccount').onclick = async event => {
    setStatus('Google 계정 변경을 선택했습니다. 새 계정을 직접 골라 승인을 마치세요.');
    const value = await run(byId('driveChangeAccount'), () => window.secomDesktop.connectGoogleAccount({ changeAccount: true }, event.isTrusted));
    if (value) setConnectedState(value);
  };
  byId('driveDisconnect').onclick = async () => {
    const value = await run(byId('driveDisconnect'), () => window.secomDesktop.disconnectGoogleAccount());
    if (value) { openDocument = null; byId('driveEditor').hidden = true; byId('driveDocuments').textContent = '연결 후 문서를 검색하세요.'; setConnectedState(value); }
  };
  const searchDocs = async () => {
    const button = byId('driveSearchButton');
    byId('driveDocuments').textContent = '내 Google Docs를 검색하는 중…';
    const docs = await run(button, () => window.secomDesktop.listDriveDocs({ search: byId('driveSearch').value }));
    if (!docs) { byId('driveDocuments').textContent = currentStatus.connected ? '문서를 가져오지 못했습니다.' : '먼저 Google 계정을 연결하세요.'; return; }
    const list = byId('driveDocuments');
    list.replaceChildren();
    if (!docs.length) { list.textContent = 'Google Docs 문서를 찾지 못했습니다.'; return; }
    for (const doc of docs) {
      const button = document.createElement('button');
      button.type = 'button'; button.setAttribute('role', 'option');
      const modified = doc.modifiedTime ? new Date(doc.modifiedTime).toLocaleDateString() : '';
      button.append(document.createTextNode(doc.name || '제목 없는 문서'));
      const small = document.createElement('small'); small.textContent = modified; button.append(small);
      button.onclick = async () => {
        byId('driveDocumentStatus').textContent = 'Google 문서를 여는 중…';
        const content = await run(button, () => window.secomDesktop.readDriveDoc(doc.id));
        if (!content) { byId('driveDocumentStatus').textContent = '문서 내용을 열지 못했습니다.'; return; }
        openDocument = { ...content, webViewLink: doc.webViewLink || `https://docs.google.com/document/d/${encodeURIComponent(doc.id)}/edit` };
        suggestedDocumentText = '';
        byId('driveApplyAI').hidden = true;
        byId('driveDocumentTitle').textContent = content.title;
        byId('driveDocumentText').value = content.text;
        byId('driveDocumentStatus').textContent = '현재 본문을 불러왔습니다. 편집 후 저장을 누르면 Google Drive 문서가 바뀝니다.';
        byId('driveEditor').hidden = false;
        byId('driveLink').value = openDocument.webViewLink;
        byId('saveDriveLink').click();
      };
      list.append(button);
    }
  };
  byId('driveSearchButton').onclick = searchDocs;
  byId('driveSearch').addEventListener('keydown', (event) => { if (!event.isComposing && event.keyCode !== 229 && event.key === 'Enter') searchDocs(); });
  byId('driveImportCareerDocs').onclick = async () => {
    if (!currentStatus.connected) { setStatus('먼저 Google 계정을 연결하세요. Google 로그인은 새 창에서 직접 진행합니다.'); byId('driveConnect').click(); return; }
    if (!window.secomLocalWriteAllowed?.()) {
      setStatus('로컬 쓰기 권한이 필요합니다. Secom 채팅의 권한 승인 요청을 확인하세요.');
      window.secomRequestLocalPermission?.('write', 'Google Drive에서 찾은 취업 문서의 사본을 사용자가 지정한 Secom 로컬 작업 폴더에 저장합니다. Drive 원본은 변경하지 않습니다.');
      return;
    }
    const button = byId('driveImportCareerDocs');
    button.disabled = true;
    try {
      let folder = await window.secomDesktop.getLocalWorkspaceFolder();
      if (!folder) {
        const choice = await window.secomDesktop.chooseLocalWorkspaceFolder();
        if (choice.canceled) { setStatus('로컬 폴더 선택을 취소했습니다. Drive 문서는 변경하지 않았습니다.'); return; }
        folder = choice.folder;
      }
      const terms = ['이력서', '포트폴리오', '게임', '강사', '강의', 'AI'];
      const found = new Map();
      for (const term of terms) {
        setStatus(`Drive에서 취업 자료 검색 중 · ${term}`);
        const docs = await window.secomDesktop.listDriveDocs({ search: term });
        for (const doc of docs || []) if (doc?.id) found.set(doc.id, doc);
      }
      const docs = [...found.values()].slice(0, 60);
      if (!docs.length) { setStatus('관련 Google Docs를 찾지 못했습니다. 파일 제목 검색으로 필요한 문서를 확인해 주세요.'); return; }
      let copied = 0, skipped = 0, failed = 0;
      for (const [index, doc] of docs.entries()) {
        setStatus(`Drive 문서 사본 저장 중 · ${index + 1}/${docs.length} · ${doc.name || '제목 없는 문서'}`);
        try {
          const content = await window.secomDesktop.readDriveDoc(doc.id);
          const sourceUrl = doc.webViewLink || `https://docs.google.com/document/d/${encodeURIComponent(doc.id)}/edit`;
          await window.secomDesktop.saveLocalDocument({
            name: `${content.title || doc.name || 'Google-Doc'}-${String(doc.id).slice(-6)}`,
            content: `# ${content.title || doc.name || 'Google 문서'}\n\nDrive 원본: ${sourceUrl}\n가져온 날짜: ${new Date().toISOString()}\n\n---\n\n${content.text || ''}`,
          });
          copied++;
        } catch (error) {
          if (/already exists|already been created|EEXIST|이미 존재/i.test(String(error?.message || ''))) skipped++;
          else failed++;
        }
      }
      setStatus(`완료 · 로컬 사본 ${copied}개 · 이미 저장됨 ${skipped}개 · 실패 ${failed}개. 이 검색은 취업 관련 제목이 포함된 Google Docs 최대 60개를 대상으로 합니다. 로컬 경력 자료에서 폴더 가져오기로 분류를 이어가세요.`);
    } catch (error) { setStatus(error.message || 'Drive 문서를 로컬에 복사하지 못했습니다.'); }
    finally { button.disabled = false; }
  };
  byId('driveSaveDocument').onclick = async () => {
    if (!openDocument) return setStatus('먼저 Google 문서를 열어 주세요.');
    if (!confirm('현재 문서의 Google Drive 본문을 편집 내용으로 교체할까요?')) return;
    byId('driveDocumentStatus').textContent = '변경 내용을 Google Docs에 저장하는 중…';
    const result = await run(byId('driveSaveDocument'), () => window.secomDesktop.saveDriveDoc({ id: openDocument.id, revisionId: openDocument.revisionId, text: byId('driveDocumentText').value }));
    if (result?.ok) { openDocument.revisionId = result.revisionId || openDocument.revisionId; byId('driveDocumentStatus').textContent = 'Google Drive에 저장했습니다.'; }
  };
  byId('driveApplyAI').onclick = () => {
    if (!openDocument || !suggestedDocumentText) return setStatus('적용할 AI 수정안이 없습니다.');
    if (!confirm('현재 편집창의 내용을 AI 수정안으로 바꿀까요? Google Drive에는 아직 저장되지 않습니다.')) return;
    byId('driveDocumentText').value = suggestedDocumentText;
    byId('driveDocumentStatus').textContent = 'AI 수정안을 적용했습니다. 내용을 검토한 뒤 Google Drive에 저장하세요.';
    byId('driveApplyAI').hidden = true;
  };
  window.addEventListener('secom-ai-complete', (event) => {
    if (!openDocument || !String(event.detail?.text || '').trim()) return;
    suggestedDocumentText = String(event.detail.text).slice(0, 200000);
    byId('driveApplyAI').hidden = false;
    byId('driveDocumentStatus').textContent = 'AI 응답이 왔습니다. 수정안 적용을 눌러 편집창에서 검토하세요.';
  });
  byId('driveAttachToChat').onclick = () => {
    if (!openDocument) return setStatus('먼저 Google 문서를 열어 주세요.');
    const excerpt = byId('driveDocumentText').value.slice(0, 12000);
    byId('workspaceMessage').value += `${byId('workspaceMessage').value ? '\n\n' : ''}[Google Drive 문서: ${openDocument.title}]\n${excerpt}${byId('driveDocumentText').value.length > 12000 ? '\n…(12,000자까지만 첨부)' : ''}`;
    byId('workspaceMessage').focus();
    setStatus('문서 일부를 채팅 입력창에 넣었습니다. 내용을 확인한 뒤 보내세요.');
  };
  // Keep the existing Drive action meaningful: sign in or search the user's own Docs.
  byId('openDrive').textContent = 'Drive 연결 / 문서 열기';
  byId('openDrive').onclick = () => {
    const panel = document.querySelector('.drivePanel');
    panel?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    if (currentStatus.connected) searchDocs();
    else byId('driveConnect').click();
  };
  window.secomDesktop.onGoogleStatus?.(setConnectedState);
  window.addEventListener('focus', refreshStatus);
  refreshStatus();
})();

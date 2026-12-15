(() => {
  const workspace = document.querySelector('.workspacePanel');
  if (!workspace || typeof Drawflow !== 'function') return;

  const STORAGE_KEY = 'secom-portfolio-boards-v1';
  const LINKS_KEY = 'secom-portfolio-links-v1';
  const library = window.secomCareerLibrary || { documents: [], profile: '', projects: '' };
  const fields = [
    { id: 'ai-instructor', name: 'AI 강사', field: 'AI 강의', terms: /AI|인공지능|Brainwire|LLM|학습/i },
    { id: 'game-instructor', name: '게임 강사', field: '게임 강의', terms: /게임|기획|캐릭터|게임기획|스타세이비어/i },
    { id: 'game-3d-instructor', name: '게임 3D 강사', field: '게임 3D 강의', terms: /3D|게임|오브젝트|캐릭터|환경/i },
  ];
  const basicProfileBoard = () => {
    const seedNodes = [{ cardKey: 'profile:basic', kind: 'profile', title: '내 기본 프로필', text: clip(library.profile, 520), url: '', label: '내 커리어 자료의 공통 기준', x: 60, y: 70 }];
    let y = 300;
    for (const doc of library.documents || []) {
      if (!/resume|résumé|이력서|자기소개서|cover-letter/i.test(`${doc.type || ''} ${doc.title || ''}`)) continue;
      seedNodes.push({ cardKey: `resume:${text(doc.id)}`, parentKey: 'profile:basic', kind: '이력서', title: doc.title || '이력서 자료', text: clip(doc.body, 360), url: safeUrl(doc.sourceUrl), sourceId: doc.id, label: '기본 프로필 자료 · 사실 확인 필요', x: 60, y });
      y += 205;
    }
    return { id: 'basic-profile', name: '기본 프로필', field: '기본 프로필 · 공통 이력서', flow: null, seedNodes };
  };
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const safeUrl = value => { try { const url = new URL(String(value || '')); return ['http:', 'https:'].includes(url.protocol) ? url.href : ''; } catch { return ''; } };
  const text = value => String(value ?? '').trim();
  const clip = (value, max = 440) => { const clean = text(value); return clean.length > max ? `${clean.slice(0, max).trim()}…` : clean; };
  const defaultBoards = () => [basicProfileBoard(), ...fields.map(field => {
    const profileKey = `profile:${field.id}`;
    const nodes = [{ cardKey: profileKey, kind: 'profile', title: '내 기본 프로필', text: clip(library.profile, 520), url: '', label: 'Drive에서 가져온 자료 · 확인 전 미검증', x: 60, y: 70 }];
    let resumeY = 300;
    for (const doc of library.documents || []) {
      if (!/resume|résumé|이력서|자기소개서|cover-letter/i.test(`${doc.type || ''} ${doc.title || ''}`)) continue;
      nodes.push({ cardKey: `resume:${text(doc.id)}`, parentKey: profileKey, kind: '이력서', title: doc.title || '이력서 자료', text: clip(doc.body, 340), url: safeUrl(doc.sourceUrl), sourceId: doc.id, label: '기본 프로필 자료 · 확인 전 미검증', x: 60, y: resumeY });
      resumeY += 205;
    }
    let x = 430, y = 70;
    for (const doc of library.documents || []) {
      const haystack = `${doc.title || ''} ${doc.body || ''}`;
      if ((doc.type === 'profile' || field.terms.test(haystack)) && !nodes.some(node => node.sourceId === doc.id)) {
        nodes.push({ kind: doc.type === 'cover-letter' ? 'draft' : 'portfolio', title: doc.title || 'Drive 자료', text: clip(doc.body, 440), url: safeUrl(doc.sourceUrl), sourceId: doc.id, label: `Drive 발췌 · ${doc.modified || '날짜 미상'} · 사실 확인 필요`, x, y });
        x += 370;
      }
    }
    nodes.push({ cardKey: `brainstorm:${field.id}`, kind: 'idea', title: `${field.name} 브레인스토밍`, text: '이 분야에 맞는 대표 이력서와 포트폴리오 조합, 강의 주제, 확인이 필요한 경험을 적어 보세요. 확인되지 않은 경력·도구 숙련도는 사실로 표시하지 마세요.', url: '', label: '아이디어 · 사용자 작성', x: 430, y: 500 });
    return { id: field.id, name: field.name, field: field.field, flow: null, seedNodes: nodes };
  })];

  let boards;
  let savedActiveBoardId = '';
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    savedActiveBoardId = text(saved?.activeBoardId).slice(0, 80);
    boards = Array.isArray(saved?.boards) && saved.boards.length ? saved.boards : defaultBoards();
  } catch { boards = defaultBoards(); }
  let activeBoardId = boards.some(board => board?.id === savedActiveBoardId) ? savedActiveBoardId : boards[0]?.id || '';
  let editor;
  let importing = false;
  let loadedBoard = false;
  let saveTimer;
  let boardLinks = [];
  try {
    const savedLinks = JSON.parse(localStorage.getItem(LINKS_KEY) || '[]');
    boardLinks = Array.isArray(savedLinks) ? savedLinks.slice(0, 500).filter(link => link && typeof link.fromBoard === 'string' && typeof link.fromCard === 'string' && typeof link.toBoard === 'string' && typeof link.toCard === 'string') : [];
  } catch { boardLinks = []; }

  const panel = document.createElement('section');
  panel.className = 'panel portfolioBoard';
  panel.hidden = true;
  panel.innerHTML = `<header class="portfolioBoardHead"><div><h2>커리어 포트폴리오 보드</h2><p>기존 이력서·지원 기록은 유지하면서 분야별 자료를 펼쳐 놓고 연결합니다. 자료는 이 PC에 저장됩니다.</p></div><div class="portfolioBoardActions"><button id="portfolioAddBoard">＋ 분야 보드</button><button id="portfolioAddCard" class="primary">＋ 메모 카드</button><button id="portfolioAddTitle">T 제목</button><button id="portfolioAddFile">＋ 이력서·파일</button><button id="portfolioAddFolder">＋ 폴더 바로가기</button><button id="portfolioImportJobs">공고 카드 가져오기</button><button id="portfolioBrainstorm">AI와 브레인스토밍</button><button id="portfolioZoomOut" aria-label="축소">−</button><button id="portfolioZoomIn" aria-label="확대">＋</button><button id="portfolioFit">초기 화면</button><button id="portfolioFullscreen" aria-pressed="false">전체 화면</button></div></header>
    <nav id="portfolioBoardTabs" class="portfolioBoardTabs" aria-label="분야별 보드"></nav>
    <div class="portfolioBoardHint">카드를 드래그해 배치하고 카드 양쪽 점을 연결하세요. 카드의 ↗ 관계 버튼으로 다른 분야 보드의 자료에도 화살표 관계를 만들 수 있습니다. 휠로 확대·축소하고 빈 공간을 잡아 끌어 보드를 이동하세요.</div>
    <div id="portfolioLinkPicker" class="portfolioLinkPicker" hidden></div>
    <section id="portfolioTextEditor" class="portfolioTextEditor" hidden role="dialog" aria-modal="false" aria-label="보드 텍스트 편집"><div class="portfolioTextEditorHead"><strong id="portfolioEditorHeading">텍스트 편집</strong><button type="button" id="portfolioEditorClose" aria-label="닫기">×</button></div><label>타이틀<input id="portfolioEditorTitle" maxlength="100" autocomplete="off"></label><div class="portfolioEditorTools"><button type="button" id="portfolioEditorHeadingToggle">T 큰 제목</button><button type="button" id="portfolioEditorBold">굵게 Ctrl+B</button><button type="button" id="portfolioEditorSizeDown" aria-label="글자 작게">A−</button><output id="portfolioEditorSize">24 px</output><button type="button" id="portfolioEditorSizeUp" aria-label="글자 크게">A＋</button></div><label>내용<textarea id="portfolioEditorBody" maxlength="1800" rows="8"></textarea></label><small>Ctrl+A 전체 선택 · Ctrl+B 선택 글자 굵게 · Ctrl+＋ 글자 크게</small><div class="portfolioEditorFooter"><button type="button" id="portfolioEditorCancel">취소</button><button type="button" id="portfolioEditorSave" class="primary">저장</button></div></section>
    <div id="portfolioCanvas" class="portfolioCanvas" aria-label="분야별 포트폴리오 보드"></div>
    <div id="portfolioBoardStatus" class="portfolioBoardStatus" role="status" aria-live="polite">보드가 이 PC에 자동 저장됩니다.</div>`;
  workspace.after(panel);

  const style = document.createElement('style');
  style.textContent = `
    .portfolioBoard{position:relative;height:100%;min-height:520px;display:flex;flex-direction:column;gap:9px;padding:12px;overflow:hidden;background:#fff;color:#202b38}.portfolioBoard[hidden]{display:none!important}.portfolioBoard:fullscreen,.portfolioBoard.isImmersive{position:fixed;inset:0;z-index:2147483000;width:100vw;height:100vh;min-height:0;box-sizing:border-box;background:#fff}.portfolioBoard:fullscreen .portfolioCanvas,.portfolioBoard.isImmersive .portfolioCanvas{min-height:0}
    .portfolioBoardHead{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap}.portfolioBoardHead h2{margin:0;font-size:17px}.portfolioBoardHead p{margin:4px 0 0;color:#536478;font-size:11px}.portfolioBoardActions{display:flex;gap:5px;align-items:center;flex-wrap:wrap}.portfolioBoardActions button{padding:6px 8px;font-size:11px}.portfolioBoardTabs{display:flex;gap:6px;overflow:auto;padding:2px 0}.portfolioBoardTab{white-space:nowrap;border:1px solid #d5dfe9;border-radius:18px;padding:6px 11px;background:#fff;color:#334155;font-size:11px}.portfolioBoardTab.active{background:#e8f0fb;border-color:#91afd8;color:#174579;font-weight:700}.portfolioBoardHint,.portfolioBoardStatus{font-size:10px;color:#46576a;line-height:1.45}.portfolioCanvas{position:relative;flex:1;min-height:350px;overflow:hidden;border:1px solid #d8e1eb;border-radius:10px;background-color:#f6f8fb;background-image:radial-gradient(#bdc9d6 0.7px,transparent 0.7px);background-size:18px 18px;cursor:grab;touch-action:none;user-select:none}.portfolioCanvas:active,.portfolioCanvas.isPanning{cursor:grabbing}.portfolioCanvas.isDropTarget{background-color:#eaf3ff;outline:2px dashed #4b82c2;outline-offset:-7px}.portfolioCanvas .drawflow{width:100%;height:100%;background:transparent;transform-origin:50% 50%}.portfolioCanvas .drawflow .drawflow-node{width:300px;min-width:260px;border:1px solid #d6dfea;border-radius:10px;background:#fff;box-shadow:0 3px 12px #263a5012;cursor:grab}.portfolioCanvas .drawflow .drawflow-node:hover{cursor:grab}.portfolioCanvas .drawflow .drawflow-node:active{cursor:grabbing}.portfolioCanvas .drawflow .drawflow-node.heading-card{width:460px;min-width:340px;border-color:#9eb4d3}.portfolioCanvas .drawflow .drawflow-node.selected{background:#fff!important;border-color:#6a91c7;box-shadow:0 0 0 2px #6a91c733,0 5px 16px #263a5018}.portfolioCanvas .drawflow-node .inputs,.portfolioCanvas .drawflow-node .outputs{display:flex;align-items:center}.portfolioCanvas .drawflow-node .input,.portfolioCanvas .drawflow-node .output{width:13px;height:13px;background:#648fc5;border:2px solid #fff;box-shadow:0 0 0 1px #648fc5;cursor:crosshair}.portfolioCanvas .drawflow-node .boardCard{padding:11px 12px 12px}.boardCardHead{display:flex;align-items:center;justify-content:space-between;gap:8px}.boardCardHead strong,.boardCardHead h3{margin:0;color:#162b44;line-height:1.2;overflow-wrap:anywhere}.boardCardTag{font-size:9px;color:#345c88;background:#eef4fb;border-radius:10px;padding:3px 7px;white-space:nowrap}.boardCard p{font-size:var(--card-text-size,10px);line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere;color:#33465b;margin:9px 0;max-height:220px;overflow:auto;user-select:text}.boardCard p strong{font-weight:800;color:#1e2a38}.boardCardFoot{display:flex;align-items:center;justify-content:space-between;gap:6px;border-top:1px solid #edf1f5;padding-top:7px}.boardCardFoot small{font-size:9px;color:#5d6b7c;line-height:1.3}.boardCardFoot a,.boardCardFoot button{font-size:10px;color:#245c9d}.boardCardFoot button{padding:3px 6px}.boardCardTools{display:flex;gap:4px;align-items:center}.boardCardRelations{display:flex;flex-direction:column;gap:3px;margin-top:5px}.boardCardRelationsRow{display:flex;align-items:center;gap:5px}.boardCardRelationsRow button{padding:3px 5px;text-align:left;border:0;background:#edf4fc;color:#245c9d;border-radius:5px;font-size:9px;cursor:pointer}.relationArrowHandle{display:inline-flex;align-items:center;justify-content:center;width:21px;height:21px;border-radius:50%;background:#d8e9fb;color:#194b7d;font-weight:800;cursor:grab;user-select:none}.relationArrowHandle:active{cursor:grabbing}.portfolioLinkPicker{display:flex;align-items:center;gap:7px;flex-wrap:wrap;padding:8px;border:1px solid #b9cbea;border-radius:8px;background:#f1f6fd;color:#203c66;font-size:11px}.portfolioLinkPicker[hidden]{display:none!important}.portfolioLinkPicker select{max-width:260px;padding:5px;background:#fff;color:#202b38}.portfolioTextEditor{position:absolute;z-index:20;right:20px;top:110px;width:min(440px,calc(100% - 40px));display:flex;flex-direction:column;gap:10px;padding:14px;border:1px solid #bdcde0;border-radius:12px;background:#fff;color:#1e293b;box-shadow:0 14px 45px #172b4433}.portfolioTextEditor[hidden]{display:none!important}.portfolioTextEditorHead,.portfolioEditorTools,.portfolioEditorFooter{display:flex;align-items:center;gap:7px}.portfolioTextEditorHead,.portfolioEditorFooter{justify-content:space-between}.portfolioTextEditor label{display:flex;flex-direction:column;gap:5px;color:#46576a;font-size:11px}.portfolioTextEditor input,.portfolioTextEditor textarea{box-sizing:border-box;width:100%;padding:9px;border:1px solid #c8d4e0;border-radius:7px;background:#fff;color:#1f2937;font:inherit}.portfolioTextEditor textarea{resize:vertical;line-height:1.5}.portfolioEditorTools output{font-size:10px;color:#52657a}.portfolioTextEditor small{color:#52657a;font-size:10px}.portfolioBoardStatus{min-height:13px}.portfolioCanvas .connection .main-path{stroke:#6489b6;stroke-width:2}.portfolioCanvas .drawflow-delete{background:#a64040}
    @media(max-width:800px){.portfolioBoardHead{align-items:stretch;flex-direction:column}.portfolioBoardActions button{flex:1}.portfolioCanvas .drawflow-node{width:270px;min-width:250px}}
  `;
  document.head.append(style);

  const canvas = panel.querySelector('#portfolioCanvas');
  editor = new Drawflow(canvas);
  editor.reroute = true;
  editor.useuuid = true;
  editor.zoom_min = 0.2;
  editor.zoom_max = 2.5;
  editor.start();
  const zoomTo = (requested, localX, localY) => {
    const rect = canvas.getBoundingClientRect();
    const oldZoom = editor.zoom || 1;
    const nextZoom = Math.max(editor.zoom_min, Math.min(editor.zoom_max, Math.round(requested * 100) / 100));
    if (nextZoom === oldZoom) return;
    const anchorX = (Number.isFinite(localX) ? localX : rect.width / 2) - rect.width / 2;
    const anchorY = (Number.isFinite(localY) ? localY : rect.height / 2) - rect.height / 2;
    editor.canvas_x = anchorX - ((anchorX - editor.canvas_x) / oldZoom) * nextZoom;
    editor.canvas_y = anchorY - ((anchorY - editor.canvas_y) / oldZoom) * nextZoom;
    editor.zoom = nextZoom;
    editor.zoom_last_value = nextZoom;
    editor.dispatch('zoom', nextZoom);
    editor.precanvas.style.transform = `translate(${editor.canvas_x}px, ${editor.canvas_y}px) scale(${editor.zoom})`;
  };
  canvas.addEventListener('wheel', event => {
    if (event.target.closest('.portfolioTextEditor, .boardCard p, input, textarea, select')) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const rect = canvas.getBoundingClientRect();
    const step = event.deltaY < 0 ? 0.1 : -0.1;
    zoomTo(editor.zoom + step, event.clientX - rect.left, event.clientY - rect.top);
  }, { capture: true, passive: false });

  const activeBoard = () => boards.find(board => board.id === activeBoardId) || boards[0];
  const status = message => { panel.querySelector('#portfolioBoardStatus').textContent = message; };
  const persistLinks = () => { try { localStorage.setItem(LINKS_KEY, JSON.stringify(boardLinks.slice(0, 500))); } catch {} };
  const linksFor = (boardId, cardKey) => boardLinks.filter(link => (link.fromBoard === boardId && link.fromCard === cardKey) || (link.toBoard === boardId && link.toCard === cardKey));
  const findCard = (boardId, cardKey) => {
    const board = boards.find(value => value.id === boardId);
    const existing = Object.values(board?.flow?.drawflow?.Home?.data || {}).find(node => node.data?.cardKey === cardKey)?.data;
    return existing || (board?.seedNodes || []).find(node => node.cardKey === cardKey) || null;
  };
  const refreshRelations = () => {
    for (const node of Object.values(editor.export()?.drawflow?.Home?.data || {})) {
      const element = canvas.querySelector(`#node-${CSS.escape(String(node.id))} .boardCard`);
      if (element) element.outerHTML = cardMarkup(node.data || {}, node.id);
    }
  };
  function openLinkPicker(cardKey) {
    const picker = panel.querySelector('#portfolioLinkPicker');
    const sourceNode = Object.values(editor.export()?.drawflow?.Home?.data || {}).find(node => node.data?.cardKey === cardKey);
    if (!sourceNode) return;
    const targets = boards.flatMap(board => {
      const nodes = board.id === activeBoardId ? editor.export()?.drawflow?.Home?.data || {} : board.flow?.drawflow?.Home?.data || (board.seedNodes || []).map((data, index) => ({ id: String(index + 1), data }));
      return Object.values(nodes).filter(node => !(board.id === activeBoardId && node.data?.cardKey === cardKey)).map(node => ({ boardId: board.id, boardName: board.name, cardKey: node.data?.cardKey, title: node.data?.title || '카드' }));
    }).filter(item => item.cardKey);
    if (!targets.length) { status('관계를 연결할 다른 카드가 없습니다. 다른 분야에 카드를 만든 뒤 다시 시도하세요.'); return; }
    const options = targets.map(item => `<option value="${esc(item.boardId)}::${esc(item.cardKey)}">${esc(item.boardName)} · ${esc(item.title)}</option>`).join('');
    picker.innerHTML = `<strong>“${esc(sourceNode.data.title)}” 연결 대상</strong><select id="portfolioLinkTarget" aria-label="연결할 보드와 카드">${options}</select><button type="button" id="portfolioLinkConfirm" class="primary">화살표 연결</button><button type="button" id="portfolioLinkCancel">취소</button>`;
    picker.hidden = false;
    picker.querySelector('#portfolioLinkConfirm').onclick = () => {
      const [toBoard, ...rest] = picker.querySelector('#portfolioLinkTarget').value.split('::');
      const toCard = rest.join('::');
      if (!findCard(toBoard, toCard)) { status('대상 카드를 찾을 수 없습니다. 보드가 저장된 뒤 다시 선택하세요.'); return; }
      if (boardLinks.some(link => link.fromBoard === activeBoardId && link.fromCard === cardKey && link.toBoard === toBoard && link.toCard === toCard)) { status('이미 연결된 관계입니다.'); picker.hidden = true; return; }
      boardLinks.push({ id: crypto.randomUUID(), fromBoard: activeBoardId, fromCard: cardKey, toBoard, toCard, direction: 'forward' });
      persistLinks(); picker.hidden = true; refreshRelations(); persist();
      status(`화살표 관계를 저장했습니다: ${sourceNode.data.title} → ${findCard(toBoard, toCard)?.title || '자료'}`);
    };
    picker.querySelector('#portfolioLinkCancel').onclick = () => { picker.hidden = true; picker.replaceChildren(); };
    picker.querySelector('#portfolioLinkTarget').focus();
  }
  panel.addEventListener('click', event => {
    const unlink = event.target.closest('[data-remove-board-link]');
    if (unlink) {
      event.preventDefault(); event.stopPropagation();
      const id = unlink.dataset.removeBoardLink;
      boardLinks = boardLinks.filter(link => link.id !== id);
      persistLinks(); refreshRelations(); persist(); status('화살표 연결을 삭제했습니다.'); return;
    }
    const link = event.target.closest('[data-link-card]');
    if (link) { event.preventDefault(); event.stopPropagation(); openLinkPicker(link.dataset.linkCard); return; }
    const navigate = event.target.closest('[data-open-board-link]');
    if (!navigate) return;
    event.preventDefault(); event.stopPropagation();
    const boardId = navigate.dataset.openBoardLink, cardKey = navigate.dataset.openCardLink;
    if (boardId !== activeBoardId) switchBoard(boardId);
    requestAnimationFrame(() => {
      const node = Object.values(editor.export()?.drawflow?.Home?.data || {}).find(item => item.data?.cardKey === cardKey);
      if (!node) return;
      const rect = canvas.getBoundingClientRect();
      editor.canvas_x = rect.width / 2 - (Number(node.pos_x) + 150) * editor.zoom;
      editor.canvas_y = rect.height / 2 - (Number(node.pos_y) + 80) * editor.zoom;
      editor.precanvas.style.transform = `translate(${editor.canvas_x}px, ${editor.canvas_y}px) scale(${editor.zoom})`;
      canvas.querySelector(`#node-${CSS.escape(String(node.id))}`)?.classList.add('selected');
      status(`연결된 카드로 이동했습니다: ${node.data.title}`);
    });
  }, true);
  const persist = () => {
    if (importing) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const board = activeBoard();
      if (!board) return;
      board.flow = editor.export();
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, boards, activeBoardId })); status('저장됨 · 이 PC의 Secom 로컬 데이터'); }
      catch { status('저장 공간이 부족해 보드 저장에 실패했습니다. 세콤 백업을 내보내세요.'); }
    }, 180);
  };
  for (const event of ['nodeCreated', 'nodeMoved', 'connectionCreated', 'connectionRemoved', 'nodeDataChanged']) editor.on(event, persist);
  editor.on('nodeRemoved', id => {
    const removed = activeBoard()?.flow?.drawflow?.Home?.data?.[id]?.data?.cardKey;
    if (removed) { boardLinks = boardLinks.filter(link => !(link.fromBoard === activeBoardId && link.fromCard === removed) && !(link.toBoard === activeBoardId && link.toCard === removed)); persistLinks(); }
    persist();
  });

  let canvasPan = null;
  let suppressPanClick = false;
  let draggingRelationId = '';
  canvas.addEventListener('pointerdown', event => {
    if (![0, 1].includes(event.button) || event.target.closest('.drawflow-node, .input, .output, .main-path, button, a, select, textarea, input, .portfolioTextEditor')) return;
    event.preventDefault(); event.stopImmediatePropagation();
    if (event.button === 0) {
      if (editor.node_selected) { editor.node_selected.classList.remove('selected'); editor.node_selected = null; }
      if (editor.connection_selected) { editor.connection_selected.classList.remove('selected'); editor.removeReouteConnectionSelected(); editor.connection_selected = null; }
    }
    editor.drag = false; editor.connection = false; editor.editor_selected = false;
    canvasPan = { pointerId: event.pointerId, button: event.button, x: event.clientX, y: event.clientY, canvasX: editor.canvas_x, canvasY: editor.canvas_y, moved: false };
    canvas.classList.add('isPanning');
    if (event.isTrusted && canvas.setPointerCapture) canvas.setPointerCapture(event.pointerId);
  }, true);
  canvas.addEventListener('pointermove', event => {
    if (!canvasPan || canvasPan.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const dx = event.clientX - canvasPan.x, dy = event.clientY - canvasPan.y;
    if (Math.abs(dx) + Math.abs(dy) > 2) canvasPan.moved = true;
    if (!canvasPan.moved) return;
    editor.canvas_x = canvasPan.canvasX + dx;
    editor.canvas_y = canvasPan.canvasY + dy;
    editor.precanvas.style.transform = `translate(${editor.canvas_x}px, ${editor.canvas_y}px) scale(${editor.zoom})`;
  }, true);
  canvas.addEventListener('mousedown', event => {
    if (!canvasPan || canvasPan.button !== event.button) return;
    event.preventDefault(); event.stopImmediatePropagation();
  }, true);
  const endCanvasPan = event => {
    if (!canvasPan || canvasPan.pointerId !== event.pointerId) return;
    suppressPanClick = canvasPan.moved;
    canvasPan = null; canvas.classList.remove('isPanning');
    if (event.isTrusted && canvas.hasPointerCapture?.(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  };
  canvas.addEventListener('pointerup', endCanvasPan, true);
  canvas.addEventListener('pointercancel', endCanvasPan, true);
  canvas.addEventListener('click', event => {
    if (!suppressPanClick) return;
    suppressPanClick = false;
    event.preventDefault(); event.stopImmediatePropagation();
  }, true);
  canvas.addEventListener('auxclick', event => { if (event.button === 1) event.preventDefault(); });
  panel.addEventListener('mousedown', event => { if (event.target.closest('.relationArrowHandle')) event.stopPropagation(); }, true);
  panel.addEventListener('dragstart', event => {
    const handle = event.target.closest('.relationArrowHandle[data-drag-relation]');
    if (!handle) return;
    draggingRelationId = handle.dataset.dragRelation;
    event.dataTransfer?.setData('application/x-secom-board-link', draggingRelationId);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
    event.stopPropagation();
  }, true);
  canvas.addEventListener('dragover', event => {
    if (!draggingRelationId || event.target.closest('.drawflow-node')) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    canvas.classList.add('isDropTarget');
  });
  canvas.addEventListener('dragleave', event => { if (!canvas.contains(event.relatedTarget)) canvas.classList.remove('isDropTarget'); });
  canvas.addEventListener('drop', event => {
    canvas.classList.remove('isDropTarget');
    if (event.target.closest('.drawflow-node')) return;
    const id = event.dataTransfer?.getData('application/x-secom-board-link') || draggingRelationId;
    if (!id || !boardLinks.some(link => link.id === id)) return;
    event.preventDefault();
    boardLinks = boardLinks.filter(link => link.id !== id);
    persistLinks(); refreshRelations(); persist();
    draggingRelationId = '';
    status('화살표를 빈 보드에 놓아 연결을 해제했습니다.');
  });

  function cardMarkup(data, nodeId = '') {
    const link = safeUrl(data.url);
    const resourceButton = data.resourceToken ? `<button type="button" data-open-resource="${esc(data.resourceToken)}">${data.resourceKind === 'folder' ? '폴더 열기' : '파일 열기'}</button>` : '';
    const relations = linksFor(activeBoardId, data.cardKey).map(item => {
      const outgoing = item.fromBoard === activeBoardId && item.fromCard === data.cardKey;
      const targetBoard = outgoing ? item.toBoard : item.fromBoard;
      const targetCard = outgoing ? item.toCard : item.fromCard;
      const board = boards.find(value => value.id === targetBoard);
      const card = findCard(targetBoard, targetCard);
      return `<div class="boardCardRelationsRow"><button type="button" data-open-board-link="${esc(targetBoard)}" data-open-card-link="${esc(targetCard)}" title="연결된 보드와 카드 열기">${outgoing ? '→' : '←'} ${esc(board?.name || '다른 분야')} · ${esc(card?.title || '자료')}</button><span class="relationArrowHandle" draggable="true" data-drag-relation="${esc(item.id)}" title="화살표를 잡아 빈 곳에 놓아 연결 해제">↗</span><button type="button" data-remove-board-link="${esc(item.id)}" aria-label="화살표 연결 삭제" title="연결 삭제">×</button></div>`;
    }).join('');
    const relationTools = data.cardKey ? `<div class="boardCardRelations">${relations}<button type="button" data-link-card="${esc(data.cardKey)}" aria-label="이 카드 연결">＋ 화살표 연결</button></div>` : '';
    const titleSize = Math.max(18, Math.min(72, Number(data.titleSize) || (data.headingCard ? 36 : 12)));
    const titleWeight = data.titleBold === false ? 600 : 800;
    const titleTag = data.headingCard ? 'h3' : 'strong';
    const bodySize = Math.max(10, Math.min(30, Number(data.textSize) || 10));
    const bodyHtml = esc(data.text || '').replace(/\*\*([\s\S]+?)\*\*/g, '<strong>$1</strong>');
    return `<div class="boardCard" data-board-node="${esc(nodeId)}"><div class="boardCardHead"><${titleTag} style="font-size:${titleSize}px;font-weight:${titleWeight}">${esc(data.title || '새 카드')}</${titleTag}><span class="boardCardTag">${esc(data.kind || '메모')}</span></div><p style="font-size:${bodySize}px;${data.bodyBold ? 'font-weight:800' : ''}">${bodyHtml}</p><div class="boardCardFoot"><small>${esc(data.label || '사용자 작성')}</small><div class="boardCardTools">${link ? `<a href="${esc(link)}" rel="noopener noreferrer" target="_blank">원본 ↗</a>` : ''}${resourceButton}<button type="button" data-board-edit="${esc(nodeId)}">편집</button></div></div>${relationTools}</div>`;
  }
  let editingNodeId = '';
  let editingCard = null;
  let lastEditorField = 'title';
  const editorTitle = panel.querySelector('#portfolioEditorTitle');
  const editorBody = panel.querySelector('#portfolioEditorBody');
  const textEditor = panel.querySelector('#portfolioTextEditor');
  const editorSize = panel.querySelector('#portfolioEditorSize');
  function paintEditorDraft() {
    if (!editingCard) return;
    editorTitle.style.fontSize = `${Math.max(18, Math.min(72, Number(editingCard.titleSize) || 24))}px`;
    editorTitle.style.fontWeight = editingCard.titleBold ? '800' : '500';
    editorBody.style.fontSize = `${Math.max(10, Math.min(30, Number(editingCard.textSize) || 12))}px`;
    editorSize.textContent = `${editingCard.titleSize || 24} px`;
    panel.querySelector('#portfolioEditorHeadingToggle').setAttribute('aria-pressed', editingCard.headingCard ? 'true' : 'false');
    panel.querySelector('#portfolioEditorBold').setAttribute('aria-pressed', editingCard.titleBold ? 'true' : 'false');
  }
  function openTextEditor(nodeId) {
    const node = editor.getNodeFromId(nodeId);
    if (!node) return;
    editingNodeId = String(nodeId);
    editingCard = { ...node.data, titleSize: Number(node.data?.titleSize) || (node.data?.headingCard ? 36 : 24), textSize: Number(node.data?.textSize) || 12 };
    editorTitle.value = editingCard.title || '';
    editorBody.value = editingCard.text || '';
    panel.querySelector('#portfolioEditorHeading').textContent = editingCard.headingCard ? '큰 제목 카드 편집' : '카드 텍스트 편집';
    textEditor.hidden = false;
    paintEditorDraft();
    editorTitle.focus(); editorTitle.select();
  }
  function closeTextEditor() { editingNodeId = ''; editingCard = null; textEditor.hidden = true; }
  function saveTextEditor() {
    if (!editingNodeId || !editingCard) return;
    const node = editor.getNodeFromId(editingNodeId);
    if (!node) { closeTextEditor(); return; }
    const next = { ...editingCard, title: text(editorTitle.value).slice(0, 100) || '제목 없음', text: editorBody.value.slice(0, 1800), titleSize: Math.max(18, Math.min(72, Number(editingCard.titleSize) || 24)), textSize: Math.max(10, Math.min(30, Number(editingCard.textSize) || 12)) };
    editor.updateNodeDataFromId(editingNodeId, next);
    const moduleName = editor.getModuleFromNodeId(editingNodeId);
    const rawNode = moduleName && editor.drawflow?.drawflow?.[moduleName]?.data?.[editingNodeId];
    if (rawNode) { rawNode.html = cardMarkup(next, editingNodeId); rawNode.class = `career-card${next.headingCard ? ' heading-card' : ''}`; }
    const element = canvas.querySelector(`#node-${CSS.escape(editingNodeId)}`);
    if (element) { element.classList.toggle('heading-card', Boolean(next.headingCard)); element.querySelector('.drawflow_content_node').innerHTML = cardMarkup(next, editingNodeId); }
    closeTextEditor(); persist(); status('타이틀과 텍스트 서식을 저장했습니다.');
  }
  function adjustSelectedTitleSize(delta) {
    const selected = editor.node_selected;
    if (!selected) { status('먼저 크기를 바꿀 카드를 선택하세요.'); return; }
    const id = selected.id.replace(/^node-/, '');
    const node = editor.getNodeFromId(id);
    if (!node) return;
    const next = { ...node.data, titleSize: Math.max(18, Math.min(72, (Number(node.data?.titleSize) || 24) + delta)) };
    editor.updateNodeDataFromId(id, next);
    const rawNode = editor.drawflow.drawflow?.[editor.getModuleFromNodeId(id)]?.data?.[id];
    if (rawNode) rawNode.html = cardMarkup(next, id);
    const content = canvas.querySelector(`#node-${CSS.escape(id)} .drawflow_content_node`);
    if (content) content.innerHTML = cardMarkup(next, id);
    persist();
  }
  panel.querySelector('#portfolioEditorHeadingToggle').onclick = () => {
    editingCard.headingCard = !editingCard.headingCard;
    if (editingCard.headingCard) editingCard.titleSize = Math.max(36, Number(editingCard.titleSize) || 36);
    panel.querySelector('#portfolioEditorHeading').textContent = editingCard.headingCard ? '큰 제목 카드 편집' : '카드 텍스트 편집';
    paintEditorDraft();
  };
  panel.querySelector('#portfolioEditorBold').onclick = () => {
    if ((document.activeElement === editorBody || lastEditorField === 'body') && editorBody.selectionStart !== editorBody.selectionEnd) {
      const start = editorBody.selectionStart, end = editorBody.selectionEnd, selected = editorBody.value.slice(start, end);
      const wrapped = selected.startsWith('**') && selected.endsWith('**') ? selected.slice(2, -2) : `**${selected}**`;
      editorBody.setRangeText(wrapped, start, end, 'select');
    } else { editingCard.titleBold = !editingCard.titleBold; paintEditorDraft(); }
  };
  panel.querySelector('#portfolioEditorSizeUp').onclick = () => { editingCard.titleSize = Math.min(72, (Number(editingCard.titleSize) || 24) + 2); paintEditorDraft(); };
  panel.querySelector('#portfolioEditorSizeDown').onclick = () => { editingCard.titleSize = Math.max(18, (Number(editingCard.titleSize) || 24) - 2); paintEditorDraft(); };
  panel.querySelector('#portfolioEditorSave').onclick = saveTextEditor;
  panel.querySelector('#portfolioEditorCancel').onclick = closeTextEditor;
  panel.querySelector('#portfolioEditorClose').onclick = closeTextEditor;
  editorBody.addEventListener('keydown', event => {
    if (event.ctrlKey && event.key.toLowerCase() === 'b') {
      event.preventDefault();
      if (editorBody.selectionStart !== editorBody.selectionEnd) panel.querySelector('#portfolioEditorBold').click();
      else { editingCard.bodyBold = !editingCard.bodyBold; editorBody.style.fontWeight = editingCard.bodyBold ? '800' : '400'; }
    } else if (event.ctrlKey && ['+', '=', 'Add'].includes(event.key)) {
      event.preventDefault(); editingCard.textSize = Math.min(30, (Number(editingCard.textSize) || 12) + 2); paintEditorDraft(); editorBody.focus();
    } else if (event.ctrlKey && event.key === '-') {
      event.preventDefault(); editingCard.textSize = Math.max(10, (Number(editingCard.textSize) || 12) - 2); paintEditorDraft(); editorBody.focus();
    }
  });
  editorTitle.addEventListener('keydown', event => {
    if (event.ctrlKey && event.key.toLowerCase() === 'b') { event.preventDefault(); editingCard.titleBold = !editingCard.titleBold; paintEditorDraft(); }
    else if (event.ctrlKey && ['+', '=', 'Add'].includes(event.key)) { event.preventDefault(); editingCard.titleSize = Math.min(72, (Number(editingCard.titleSize) || 24) + 2); paintEditorDraft(); }
    else if (event.ctrlKey && event.key === '-') { event.preventDefault(); editingCard.titleSize = Math.max(18, (Number(editingCard.titleSize) || 24) - 2); paintEditorDraft(); }
    else if (event.key === 'Enter' && !event.isComposing && event.keyCode !== 229) { event.preventDefault(); editorBody.focus(); }
  });
  editorTitle.addEventListener('focus', () => { lastEditorField = 'title'; });
  editorBody.addEventListener('focus', () => { lastEditorField = 'body'; });
  panel.querySelector('#portfolioAddTitle').onclick = () => {
    const id = addCard({ kind: '제목', title: '제목을 입력하세요', text: '내용을 입력하세요', headingCard: true, titleBold: true, titleSize: 38, textSize: 15 });
    openTextEditor(id);
  };
  panel.addEventListener('keydown', event => {
    if (textEditor.hidden) return;
    if (event.target === editorBody || event.target === editorTitle) return;
  }, true);
  panel.addEventListener('keydown', event => {
    if (panel.hidden || !textEditor.hidden || event.target.closest('input, textarea, select, [contenteditable="true"], button, a')) return;
    if (event.key.toLowerCase() === 't' && !event.ctrlKey && !event.altKey && !event.metaKey) { event.preventDefault(); panel.querySelector('#portfolioAddTitle').click(); }
    else if (event.ctrlKey && event.key.toLowerCase() === 'b') { event.preventDefault(); const node = editor.node_selected && editor.getNodeFromId(editor.node_selected.id.replace(/^node-/, '')); if (node) { node.data.titleBold = !node.data.titleBold; const content = canvas.querySelector(`#${CSS.escape(editor.node_selected.id)} .drawflow_content_node`); if (content) content.innerHTML = cardMarkup(node.data, node.id); persist(); } }
    else if (event.ctrlKey && ['+', '=', 'Add'].includes(event.key)) { event.preventDefault(); adjustSelectedTitleSize(2); }
    else if (event.ctrlKey && event.key === '-') { event.preventDefault(); adjustSelectedTitleSize(-2); }
  }, true);
  panel.querySelector('#portfolioFullscreen').onclick = () => {
    if (document.fullscreenElement === panel || panel.classList.contains('isImmersive')) {
      panel.classList.remove('isImmersive');
    } else {
      panel.classList.add('isImmersive');
    }
    const active = document.fullscreenElement === panel || panel.classList.contains('isImmersive');
    panel.querySelector('#portfolioFullscreen').textContent = active ? '전체 화면 닫기' : '전체 화면';
    panel.querySelector('#portfolioFullscreen').setAttribute('aria-pressed', String(active));
    requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  };
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !panel.classList.contains('isImmersive')) return;
    panel.classList.remove('isImmersive');
    panel.querySelector('#portfolioFullscreen').textContent = '전체 화면';
    panel.querySelector('#portfolioFullscreen').setAttribute('aria-pressed', 'false');
    window.dispatchEvent(new Event('resize'));
  });
  function sanitizeSavedBoards() {
    boards = boards.slice(0, 20).map((board, index) => {
      const safeBoard = { id: text(board?.id).slice(0, 80) || `portfolio-${index}`, name: text(board?.name).slice(0, 50) || `분야 보드 ${index + 1}`, field: text(board?.field).slice(0, 50) || text(board?.name).slice(0, 50) || '커리어', flow: null };
      const rawData = board?.flow?.drawflow?.Home?.data;
      if (!rawData || typeof rawData !== 'object') return { ...safeBoard, seedNodes: Array.isArray(board?.seedNodes) ? board.seedNodes.slice(0, 60).map(card => ({ kind: text(card?.kind).slice(0, 30) || '메모', title: text(card?.title).slice(0, 100) || '새 카드', text: text(card?.text).slice(0, 1800), url: safeUrl(card?.url), label: text(card?.label).slice(0, 160), sourceId: text(card?.sourceId).slice(0, 100), resourceToken: /^[\da-f-]{36}$/i.test(card?.resourceToken || '') ? card.resourceToken : '', resourceKind: ['file', 'folder'].includes(card?.resourceKind) ? card.resourceKind : '', x: Number.isFinite(Number(card?.x)) ? Math.max(0, Math.min(10000, Number(card.x))) : 60, y: Number.isFinite(Number(card?.y)) ? Math.max(0, Math.min(10000, Number(card.y))) : 60 })) : [] };
      const rawNodes = Object.entries(rawData).slice(0, 100);
      const validIds = new Set(rawNodes.map(([id]) => String(id)).filter(id => /^[\w-]{1,80}$/.test(id) && !['__proto__', 'constructor', 'prototype'].includes(id)));
      const data = {};
      for (const [id, node] of rawNodes) {
        if (!validIds.has(id) || !node || typeof node !== 'object') continue;
        const card = node.data && typeof node.data === 'object' ? node.data : {};
        const safeCard = { cardKey: /^[\w:-]{1,140}$/.test(card.cardKey || '') ? card.cardKey : crypto.randomUUID(), kind: text(card.kind).slice(0, 30) || '메모', title: text(card.title).slice(0, 100) || '새 카드', text: text(card.text).slice(0, 1800), url: safeUrl(card.url), label: text(card.label).slice(0, 160), jobId: text(card.jobId).slice(0, 80), sourceId: text(card.sourceId).slice(0, 100), resourceToken: /^[\da-f-]{36}$/i.test(card.resourceToken || '') ? card.resourceToken : '', resourceKind: ['file', 'folder'].includes(card.resourceKind) ? card.resourceKind : '', headingCard: Boolean(card.headingCard), titleBold: card.titleBold !== false, bodyBold: Boolean(card.bodyBold), titleSize: Math.max(18, Math.min(72, Number(card.titleSize) || (card.headingCard ? 36 : 12))), textSize: Math.max(10, Math.min(30, Number(card.textSize) || 10)) };
        const connections = (raw, key) => ({ [key]: { connections: (Array.isArray(raw?.[key]?.connections) ? raw[key].connections : []).filter(link => validIds.has(String(link?.node))).slice(0, 100).map(link => ({ node: String(link.node), [key === 'input_1' ? 'input' : 'output']: key === 'input_1' ? 'output_1' : 'input_1' })) } });
        data[id] = { id, name: 'career-card', data: safeCard, class: `career-card${safeCard.headingCard ? ' heading-card' : ''}`, html: cardMarkup(safeCard, id), typenode: false, inputs: connections(node.inputs, 'input_1'), outputs: connections(node.outputs, 'output_1'), pos_x: Number.isFinite(Number(node.pos_x)) ? Math.max(0, Math.min(10000, Number(node.pos_x))) : 60, pos_y: Number.isFinite(Number(node.pos_y)) ? Math.max(0, Math.min(10000, Number(node.pos_y))) : 60 };
      }
      safeBoard.flow = { drawflow: { Home: { data } } };
      return safeBoard;
    });
    if (!boards.length) boards = defaultBoards();
  }
  sanitizeSavedBoards();
  const starterFlow = (board) => {
    const data = {};
    let id = 1;
    for (const seed of board.seedNodes || []) {
      const card = { ...seed, cardKey: seed.cardKey || crypto.randomUUID() };
      data[id] = { id, name: 'career-card', data: card, class: `career-card${card.headingCard ? ' heading-card' : ''}`, html: cardMarkup(card, id), typenode: false, inputs: { input_1: { connections: [] } }, outputs: { output_1: { connections: [] } }, pos_x: seed.x || 60, pos_y: seed.y || 60 };
      id++;
    }
    for (const [targetId, seed] of (board.seedNodes || []).entries()) {
      if (!seed.parentKey) continue;
      const sourceId = Object.keys(data).find(key => data[key].data.cardKey === seed.parentKey);
      const destinationId = String(targetId + 1);
      if (!sourceId || !data[destinationId]) continue;
      data[sourceId].outputs.output_1.connections.push({ node: destinationId, output: 'input_1' });
      data[destinationId].inputs.input_1.connections.push({ node: sourceId, input: 'output_1' });
    }
    return { drawflow: { Home: { data } } };
  };
  if (!boards.some(board => board.id === 'basic-profile')) {
    const basic = basicProfileBoard();
    if (boards.length < 20) boards.unshift(basic);
  }
  function renderTabs() {
    const nav = panel.querySelector('#portfolioBoardTabs');
    nav.replaceChildren();
    for (const board of boards) {
      const button = document.createElement('button');
      button.type = 'button'; button.className = `portfolioBoardTab${board.id === activeBoardId ? ' active' : ''}`;
      button.textContent = board.name; button.setAttribute('aria-pressed', board.id === activeBoardId ? 'true' : 'false');
      button.onclick = () => switchBoard(board.id);
      nav.append(button);
    }
  }
  function switchBoard(id) {
    if (loadedBoard && activeBoard()) activeBoard().flow = editor.export();
    activeBoardId = id;
    const board = activeBoard();
    if (!board) return;
    importing = true;
    editor.clearModuleSelected();
    const nextFlow = board.flow || starterFlow(board);
    editor.import(nextFlow);
    board.flow = nextFlow;
    delete board.seedNodes;
    importing = false;
    loadedBoard = true;
    renderTabs(); status(`${board.field} 보드 · 자동 저장 켜짐`);
    requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    persist();
  }
  function addCard(data, x, y) {
    const card = { kind: '메모', title: '새 카드', text: '', url: '', label: '사용자 작성', cardKey: crypto.randomUUID(), headingCard: false, titleSize: 12, textSize: 10, ...data };
    if (x == null || y == null) {
      const nodes = Object.values(editor.export()?.drawflow?.Home?.data || {});
      const occupied = nodes.map(node => ({ x: Number(node.pos_x) || 0, y: Number(node.pos_y) || 0 }));
      let candidateX = 60, candidateY = 70, attempts = 0;
      while (occupied.some(point => Math.abs(point.x - candidateX) < 340 && Math.abs(point.y - candidateY) < 420) && attempts++ < 160) {
        candidateX += 370;
        if (candidateX > 1140) { candidateX = 60; candidateY += 450; }
      }
      x = candidateX; y = candidateY;
    }
    const id = editor.addNode('career-card', 1, 1, x, y, `career-card${card.headingCard ? ' heading-card' : ''}`, card, cardMarkup(card), false);
    persist();
    return id;
  }
  const allJobs = () => { try { return JSON.parse(localStorage.getItem('secom-career-desk-v1') || '[]'); } catch { return []; } };
  const relatedJobs = (board) => allJobs().filter(job => {
    const data = `${job.genre || ''} ${job.role || ''} ${job.company || ''}`;
    const preset = fields.find(field => field.id === board.id);
    return Boolean(preset?.terms.test(data)) || String(job.genre || '').includes(board.field) || String(job.genre || '').includes('게임 강의') && /게임/.test(board.field);
  });

  window.addEventListener('secom-career-library-updated', event => {
    const items = Array.isArray(event.detail?.items) ? event.detail.items : [];
    const boardSpecs = {
      game_design: ['game-design', '게임 기획', '게임 기획'], art_2d: ['game-2d-art', '게임 2D 아트', '게임 2D 아트'],
      art_3d: ['game-3d-instructor', '게임 3D 강사', '게임 3D 강의'], ai_teaching: ['ai-instructor', 'AI 강사', 'AI 강의'],
      game_teaching: ['game-instructor', '게임 강사', '게임 강의'], teaching_materials: ['game-instructor', '게임 강사', '게임 강의'],
      resume: ['basic-profile', '기본 프로필', '공통 이력서·자기소개서'], project: ['game-design', '게임 기획', '게임 기획'],
    };
    const originalBoardId = activeBoardId;
    for (const item of items) {
      const spec = boardSpecs[item.category]; if (!spec) continue;
      let board = boards.find(value => value.id === spec[0]);
      if (!board) { board = { id: spec[0], name: spec[1], field: spec[2], flow: starterFlow({ seedNodes: [] }) }; boards.push(board); }
      const hasCard = Object.values(board.flow?.drawflow?.Home?.data || {}).some(node => node.data?.resourceToken === item.id) || (board.seedNodes || []).some(node => node.resourceToken === item.id);
      if (hasCard) continue;
      switchBoard(board.id);
      const cardId = addCard({ cardKey: `local:${item.id}`, kind: '로컬 커리어 자료', title: item.title, text: [item.summary, (item.tags || []).join(' · ')].filter(Boolean).join('\n'), label: `${item.categoryLabel} · 로컬 자료`, resourceToken: item.id, resourceKind: 'file' });
      if (item.category === 'resume') {
        const profile = Object.values(editor.export()?.drawflow?.Home?.data || {}).find(node => node.data?.kind === 'profile');
        if (profile && cardId) editor.addConnection(String(profile.id), String(cardId), 'output_1', 'input_1');
        status('이력서 자료를 기본 프로필 아래에 연결했습니다. 다른 분야 보드에는 ↗ 관계 연결로 이어 주세요.');
      }
    }
    if (boards.some(board => board.id === originalBoardId)) switchBoard(originalBoardId);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, boards, activeBoardId: originalBoardId })); } catch {}
  });

  panel.querySelector('#portfolioAddBoard').onclick = () => {
    const name = prompt('새 분야 보드 이름을 입력하세요. 예: 게임 기획 강사');
    if (!text(name)) return;
    const board = { id: crypto.randomUUID(), name: text(name).slice(0, 50), field: text(name).slice(0, 50), terms: null, flow: starterFlow({ seedNodes: [{ kind: '아이디어', title: `${text(name)} 방향 정리`, text: '필요한 이력서, 포트폴리오, 강의 경험, 확인할 질문을 이 보드에 추가하세요.', label: '시작 메모 · 사용자 확인 필요', x: 80, y: 80 }] }) };
    boards.push(board); localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, boards, activeBoardId: board.id })); switchBoard(board.id);
  };
  panel.querySelector('#portfolioAddCard').onclick = () => {
    const title = prompt('카드 제목을 입력하세요. 예: 강의 주제 아이디어');
    if (!text(title)) return;
    const content = prompt('카드에 적을 내용이나 확인할 질문을 입력하세요.') || '';
    addCard({ kind: '아이디어', title: text(title).slice(0, 80), text: text(content).slice(0, 1500), label: '사용자 작성' });
  };
  async function addLocalResource(kind) {
    try {
      const resource = kind === 'folder' ? await window.secomDesktop.chooseCareerFolder() : await window.secomDesktop.chooseCareerFile();
      if (!resource || resource.canceled) return;
      addCard({ kind: kind === 'folder' ? '폴더 바로가기' : '이력서·파일', title: text(resource.name).slice(0, 100), text: '사용자가 직접 선택한 로컬 바로가기입니다. AI에는 파일 경로와 내용이 전달되지 않습니다.', label: '이 PC 바로가기 · 선택한 항목만 열기', resourceToken: resource.token, resourceKind: kind });
      status(`${kind === 'folder' ? '폴더' : '파일'} 바로가기를 보드에 추가했습니다.`);
    } catch (error) { status(error.message || '바로가기를 추가하지 못했습니다.'); }
  }
  panel.querySelector('#portfolioAddFile').onclick = () => addLocalResource('file');
  panel.querySelector('#portfolioAddFolder').onclick = () => addLocalResource('folder');
  panel.querySelector('#portfolioImportJobs').onclick = () => {
    const board = activeBoard();
    const existing = new Set(Object.values(editor.export()?.drawflow?.Home?.data || {}).map(node => node.data?.jobId).filter(Boolean));
    const jobs = relatedJobs(board).filter(job => !existing.has(job.id));
    if (!jobs.length) { status('이 분야에서 새로 가져올 공고가 없습니다. 기존 지원 기록은 그대로 유지됩니다.'); return; }
    jobs.forEach((job, index) => addCard({ kind: '공고', title: `${job.company} · ${job.role}`, text: `${job.status || '상태 미지정'}${job.notes ? `\n${clip(job.notes, 330)}` : ''}${job.nextAction ? `\n다음 행동: ${job.nextAction}` : ''}`, url: safeUrl(job.url), jobId: job.id, label: `지원 기록 연결 · ${job.genre || '분야 미지정'}` }, 830 + (index % 2) * 340, 80 + Math.floor(index / 2) * 250));
    status(`${jobs.length}개 공고 카드를 추가했습니다. 원래 지원 현황 기록과 동기화된 읽기 전용 참조입니다.`);
  };
  panel.querySelector('#portfolioBrainstorm').onclick = () => {
    const board = activeBoard();
    const nodes = Object.values(editor.export()?.drawflow?.Home?.data || {}).map(node => node.data || {}).slice(0, 30);
    const sources = nodes.map(node => `• [${text(node.kind) || '자료'}] ${text(node.title)}: ${clip(node.text, 280)}`).join('\n');
    const draft = `현재 Secom의 “${board.name}” 커리어 보드를 함께 정리해줘. 이력서와 포트폴리오 자료를 이 분야에 맞게 어떻게 묶고 보완할지 브레인스토밍해줘. 아래는 사용자가 직접 검토할 초안이야. 확인되지 않은 학력·경력·도구 숙련도·성과는 사실로 만들지 말고, 모순되거나 확인할 점을 질문으로 분리해줘. 어떤 파일도 수정하거나 지원서를 제출하지 말고, 제안만 해줘.\n\n${sources}`;
    const composer = document.getElementById('workspaceMessage');
    if (!composer) { status('옆 대화 입력창을 찾지 못했습니다.'); return; }
    composer.value = draft.slice(0, 7000);
    composer.dispatchEvent(new Event('input', { bubbles: true }));
    status('옆 대화창에 초안을 준비했습니다. 실제 전송은 보내기 버튼을 눌러야 합니다.');
  };
  panel.querySelector('#portfolioZoomIn').onclick = () => zoomTo(editor.zoom + 0.1);
  panel.querySelector('#portfolioZoomOut').onclick = () => zoomTo(editor.zoom - 0.1);
  panel.querySelector('#portfolioFit').onclick = () => { editor.zoom = 1; editor.zoom_last_value = 1; editor.canvas_x = 0; editor.canvas_y = 0; editor.precanvas.style.transform = 'translate(0px, 0px) scale(1)'; };
  canvas.addEventListener('click', async event => {
    const open = event.target.closest('[data-open-resource]');
    if (!open) return;
    event.preventDefault(); event.stopPropagation();
    open.disabled = true;
    try { const result = await window.secomDesktop.openCareerResource(open.dataset.openResource); status(`${result.kind === 'folder' ? '폴더' : '파일'}를 열었습니다: ${result.name}`); }
    catch (error) { status(error.message || '파일을 열지 못했습니다. 원본이 이동되었으면 카드를 편집하거나 다시 연결하세요.'); }
    finally { open.disabled = false; }
  }, true);
  canvas.addEventListener('click', event => {
    const edit = event.target.closest('[data-board-edit]');
    if (!edit) return;
    event.preventDefault(); event.stopPropagation();
    const id = event.target.closest('.drawflow-node')?.id.replace(/^node-/, '');
    if (!id) return;
    openTextEditor(id);
  }, true);

  let pendingBoardProposal = null;
  window.secomPortfolioAllowedAssetTitles = () => Object.values(editor.export()?.drawflow?.Home?.data || {}).map(node => text(node.data?.title)).filter(Boolean).slice(0, 100);
  window.secomPortfolioPromptContext = request => {
    if (!/(보드|이력서|이력|포트폴리오|강사|강의|커리어|자기소개서)/i.test(String(request || ''))) return '';
    const board = activeBoard();
    const cards = Object.values(editor.export()?.drawflow?.Home?.data || {}).map(node => node.data || {}).slice(0, 35);
    const relationContext = cards.map(card => ({ card, links: linksFor(activeBoardId, card.cardKey) })).filter(item => item.links.length).map(item => `- 관계: ${text(item.card.title)} ${item.links.map(link => { const forward = link.fromBoard === activeBoardId && link.fromCard === item.card.cardKey; const otherBoard = boards.find(value => value.id === (forward ? link.toBoard : link.fromBoard)); const other = findCard(forward ? link.toBoard : link.fromBoard, forward ? link.toCard : link.fromCard); return `${forward ? '→' : '←'} ${otherBoard?.name || ''} / ${other?.title || ''}`; }).join(', ')}`).join('\n');
    return `\n\n현재 Secom 커리어 보드(로컬 경로와 바로가기 토큰은 제외): ${board?.name || ''}\n` + cards.map(card => `- [${text(card.kind)}] ${text(card.title)}: ${clip(card.text, 220)}`).join('\n') + (relationContext ? `\n명시적으로 저장된 보드 관계:\n${relationContext}` : '');
  };
  const proposalHost = document.createElement('div');
  proposalHost.id = 'portfolioBoardProposal';
  panel.querySelector('.portfolioBoardHead').after(proposalHost);
  const chatNotice = document.createElement('div');
  chatNotice.id = 'portfolioBoardChatNotice';
  chatNotice.hidden = true;
  document.getElementById('workspaceProposal')?.before(chatNotice);
  function showBoardProposal(actions) {
    if (!actions?.length) return;
    pendingBoardProposal = { boardId: activeBoardId, actions: actions.slice(0, 10) };
    chatNotice.hidden = false;
    chatNotice.innerHTML = `<div class="proposal"><strong>커리어 보드에 검토할 AI 카드 ${actions.length}개가 있어요.</strong> <button type="button" id="reviewBoardProposal">보드에서 검토</button></div>`;
    chatNotice.querySelector('#reviewBoardProposal').onclick = () => document.querySelector('[data-view="portfolio"]')?.click();
    proposalHost.innerHTML = `<div class="proposal" role="region" aria-label="AI 보드 제안"><strong>AI가 보드 카드 ${actions.length}개를 제안했어요</strong><p class="workspaceMeta">검토 후 반영을 눌러야 보드가 바뀝니다. 기존 카드와 로컬 파일은 수정하지 않습니다.</p><ul>${actions.map(action => `<li><b>${esc(action.title)}</b> · ${esc(action.text.slice(0, 180))}</li>`).join('')}</ul><div class="right"><button type="button" id="discardBoardProposal">취소</button><button type="button" class="primary" id="applyBoardProposal">보드에 반영</button></div></div>`;
    proposalHost.querySelector('#discardBoardProposal').onclick = () => { pendingBoardProposal = null; proposalHost.replaceChildren(); chatNotice.hidden = true; chatNotice.replaceChildren(); };
    proposalHost.querySelector('#applyBoardProposal').onclick = () => {
      const proposal = pendingBoardProposal;
      if (!proposal) return;
      if (proposal.boardId !== activeBoardId) switchBoard(proposal.boardId);
      pendingBoardProposal = null; proposalHost.replaceChildren(); chatNotice.hidden = true; chatNotice.replaceChildren();
      for (const action of proposal.actions) {
        const source = action.sourceTitle ? library.documents.find(doc => doc.title === action.sourceTitle) : null;
        const assetExists = action.assetTitle && window.secomPortfolioAllowedAssetTitles().includes(action.assetTitle);
        const sourceLine = source ? `\n참고 자료: ${source.title} (Secom에 가져온 자료; 원본 확인 필요)` : '';
        const assetLine = assetExists ? `\n연결할 기존 카드: ${action.assetTitle}` : '';
        addCard({ kind: action.kind, title: action.title, text: `${action.text}${sourceLine}${assetLine}`, sourceId: source?.id || '', label: 'AI 제안 · 사용자 검토 후 추가' });
      }
      status(`AI 제안 ${proposal.actions.length}개를 현재 보드에 추가했습니다.`);
    };
  }
  window.addEventListener('secom-ai-complete', event => showBoardProposal(event.detail?.boardActions));

  renderTabs();
  switchBoard(activeBoardId);
})();

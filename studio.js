// 후보와 연락처는 이 기기의 localStorage에만 둡니다. 어디로도 보내지 않아요.
(() => {
  const KEY = 'secom-studio-v1';
  const S = window.SecomStudio;
  const view = document.querySelector('#view');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  let list = [], team = '', message = '';
  try { list = JSON.parse(localStorage.getItem(KEY)) || []; } catch { list = []; }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { message = '저장 공간이 부족해요. 내보내기로 백업해 주세요.'; } };

  const options = now => [...S.STAGES, ...S.STOPS].map(s => `<option${s === now ? ' selected' : ''}>${s}</option>`).join('');
  const card = (p, i) => `<div class="card"><b>${esc(p.name)}</b> <span class="sub">${esc([p.kind, p.region].filter(Boolean).join(' · '))}</span>
    <p class="sub">${p.url ? `<a href="${esc(p.url)}" target="_blank" rel="noopener">공식 주소</a> · ` : ''}${esc(p.email || '메일 없음')}${p.checked ? ' · ' + esc(p.checked) + ' 확인' : ''}</p>
    ${p.note ? `<p class="sub">${esc(p.note)}</p>` : ''}<select data-i="${i}" aria-label="${esc(p.name)} 단계">${options(p.stage)}</select></div>`;

  function render() {
    const s = S.summary(list);
    const rows = list.map((p, i) => [p, i]).filter(([p]) => !team || S.teamOf(p.stage) === team);
    view.innerHTML = `<p><a href="./">← 세콤</a></p><h1>세콤 제작팀</h1>
      <p><b>${s.published.toLocaleString()}</b> / ${S.GOAL.toLocaleString()}곳 게시 <span class="sub">· 후보 포함 ${s.total.toLocaleString()}곳</span></p>
      <div class="tags">${['', ...Object.keys(S.TEAMS)].map(t => `<button class="chip" data-team="${t}" aria-pressed="${t === team}">${t ? `${t} ${s.byTeam[t]}` : '전체'}</button>`).join('')}</div>
      <p class="sub">제작 도구: <a href="https://brainwire-games-edge.rogan2534.workers.dev/games/expo/" target="_blank" rel="noopener">3D 전시관 열기</a>. 허락과 자료를 받은 곳만 만들어요.</p>
      ${rows.slice(0, 100).map(([p, i]) => card(p, i)).join('') || '<p class="sub">아직 없어요. 아래에서 후보를 넣어 주세요.</p>'}
      ${rows.length > 100 ? `<p class="sub">앞의 100곳만 보여요 (${rows.length}곳).</p>` : ''}
      <h2>후보 넣기</h2><input id="file" type="file" accept=".json,application/json">
      <form id="add"><input name="name" placeholder="이름" required><input name="kind" placeholder="종류 (헬스, 상담, 서점…)"><input name="region" placeholder="지역">
      <input name="url" type="url" placeholder="공식 주소"><input name="email" type="email" placeholder="공개 문의 메일"><button class="pri">추가</button></form>
      <button id="export">내보내기</button><p class="sub" role="status">${esc(message)}</p>`;
  }

  view.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.team !== undefined) { team = b.dataset.team; render(); }
    if (b.id === 'export') {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(list, null, 2)], { type: 'application/json' }));
      a.download = 'secom-studio.json'; a.click(); URL.revokeObjectURL(a.href);
    }
  });
  view.addEventListener('change', async e => {
    const t = e.target;
    if (t.dataset.i !== undefined) { list[t.dataset.i].stage = t.value; save(); render(); }
    if (t.id === 'file' && t.files[0]) {
      try {
        const data = JSON.parse(await t.files[0].text());
        const r = S.merge(list, Array.isArray(data) ? data : data.places);
        list = r.list; message = `${r.added}곳을 새로 넣었어요. 겹치는 곳은 하나로 합쳤어요.`; save();
      } catch { message = '파일을 읽지 못했어요. JSON 목록인지 확인해 주세요.'; }
      render();
    }
  });
  view.addEventListener('submit', e => {
    e.preventDefault();
    const r = S.merge(list, [Object.fromEntries(new FormData(e.target))]);
    list = r.list; message = r.added ? '추가했어요.' : '이미 있는 곳이에요.'; save(); render();
  });
  render();
})();

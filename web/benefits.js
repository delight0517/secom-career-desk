// 프로필은 이 기기의 localStorage에만 둡니다. 어디로도 보내지 않아요.
(() => {
  const KEY = 'secom-benefits-v1';
  const B = window.SecomBenefits;
  const view = document.querySelector('#view');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  let profile = {};
  try { profile = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { profile = {}; }

  const select = (id, label, options, value) => `<label for="${id}">${label}</label><select id="${id}">
    <option value="">아직 안 적음</option>${options.map(([v, t]) => `<option value="${v}"${String(value) === v ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
  const YES = [['true', '예'], ['false', '아니요']];

  function card(r) {
    const p = r.program;
    const due = r.group === 'closed' ? '<span class="tag">마감됨</span>'
      : r.days === null ? '' : `<span class="tag ${r.days <= 14 ? 'bad' : 'warn'}">${r.days === 0 ? '오늘 마감' : 'D-' + r.days}</span>`;
    const fit = r.group === 'no' ? '<span class="tag">조건 안 맞음</span>'
      : r.match === 'yes' ? '<span class="tag ok">기본 조건 맞음</span>' : '<span class="tag warn">내 조건 더 적기</span>';
    const links = [p.source, ...(p.more || [])].filter(u => /^https?:\/\//.test(u));
    return `<div class="card${r.group === 'open' ? '' : ' dim'}"><div class="tags">${due}${fit}</div>
      <b>${esc(p.name)}</b><p>${esc(p.gives)}</p><p class="sub">${esc(p.when)}</p>
      <details><summary>확인할 조건</summary><ul>${(p.check || []).map(c => `<li>${esc(c)}</li>`).join('')}</ul></details>
      <p class="sub">${links.map((u, i) => `<a href="${esc(u)}" target="_blank" rel="noopener">${i ? '추가 근거 ' + i : '공식 안내'}</a>`).join(' · ')} · ${esc(p.checked)} 확인</p></div>`;
  }

  function render(data) {
    const rows = B.rank(data.programs, profile);
    const filled = Object.keys(profile).length > 0;
    view.innerHTML = `<p><a href="./">← 세콤</a></p><h1>내 혜택</h1>
      <p class="sub">${esc(data.updated)}에 확인한 목록이에요. 신청은 각 공식 사이트에서 직접 해요.</p>
      <details class="card"${filled ? '' : ' open'}><summary><b>내 조건</b> <span class="sub">이 기기에만 저장돼요</span></summary>
        <label for="birthYear">태어난 해</label><input id="birthYear" inputmode="numeric" maxlength="4" placeholder="예: 2003" value="${esc(profile.birthYear ?? '')}">
        ${select('region', '사는 지역', [['세종', '세종'], ['기타', '그 밖의 지역']], profile.region)}
        ${select('housing', '집 형태', [['월세', '월세'], ['반전세', '반전세'], ['전세', '전세'], ['기숙사', '기숙사'], ['부모 집', '부모와 함께']], profile.housing)}
        ${select('student', '대학생인가요', YES, profile.student)}
        ${select('apart', '부모와 따로 사나요', YES, profile.apart)}
        ${select('noHome', '내 이름의 집이 없나요', YES, profile.noHome)}
        <button id="save" class="pri">저장하고 다시 보기</button><button id="clear">지우기</button></details>
      ${rows.map(card).join('')}`;
    view.querySelector('#save').onclick = () => {
      const next = {};
      const birthYear = parseInt(view.querySelector('#birthYear').value, 10);
      if (birthYear > 1900 && birthYear <= new Date().getFullYear()) next.birthYear = birthYear;
      for (const id of ['region', 'housing']) { const v = view.querySelector('#' + id).value; if (v) next[id] = v; }
      for (const id of ['student', 'apart', 'noHome']) { const v = view.querySelector('#' + id).value; if (v) next[id] = v === 'true'; }
      profile = next;
      try { localStorage.setItem(KEY, JSON.stringify(profile)); } catch { alert('저장하지 못했어요. 비공개 모드인지 확인해 주세요.'); }
      render(data);
      window.scrollTo(0, 0);
    };
    view.querySelector('#clear').onclick = () => { try { localStorage.removeItem(KEY); } catch { /* 저장소 없음 */ } profile = {}; render(data); };
  }

  fetch('benefits-data.json', { cache: 'no-store' }).then(r => { if (!r.ok) throw new Error(); return r.json(); })
    .then(render)
    .catch(() => { view.innerHTML = '<p><a href="./">← 세콤</a></p><p>목록을 불러오지 못했어요. 연결을 확인하고 다시 열어 주세요.</p>'; });
})();

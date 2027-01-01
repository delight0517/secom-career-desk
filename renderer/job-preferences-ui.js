(() => {
  const core = window.SecomJobPreferences;
  const main = document.querySelector('.layout main');
  if (!core || !main || document.getElementById('jobPreferences')) return;
  const key = 'secom-job-preferences-v1';
  let state = core.defaults();
  let storageError = '';
  try {
    const old = JSON.parse(localStorage.getItem(key) || 'null');
    if (old?.version === 1) state = {...state, ...old, preferences:{...state.preferences, ...old.preferences}};
  } catch { storageError = '저장된 설정을 읽지 못했습니다. 기존 데이터를 확인하세요.'; }
  const save = () => {
    try { localStorage.setItem(key, JSON.stringify(state)); storageError = ''; }
    catch { storageError = '설정을 저장하지 못했습니다.'; }
  };
  const id = () => crypto.randomUUID();
  const today = () => {
    const d = new Date();
    return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
  };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const section = document.createElement('section');
  section.id = 'jobPreferences';
  section.setAttribute('aria-label','알바 맞춤 상담');
  section.innerHTML = `<style>
    #jobPreferences{border:1px solid #d8e0eb;border-radius:14px;padding:16px;margin:12px 0;background:#fff;color:#1d2939}
    #jobPreferences h2,#jobPreferences h3{margin:6px 0}#jobPreferences p{color:#52647a;margin:6px 0}
    #jobPreferences .jpGrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:9px}
    #jobPreferences label{display:grid;gap:4px;font-size:13px}#jobPreferences input,#jobPreferences select,#jobPreferences textarea{width:100%;min-width:0;border:1px solid #cbd5e1;border-radius:7px;background:white;color:#1d2939;padding:7px}
    #jobPreferences button,#jobPreferences a{margin:3px;padding:6px 10px;border:1px solid #b8c9df;border-radius:8px;background:#f4f8ff;color:#24569c;cursor:pointer;text-decoration:none}
    #jobPreferences .jpRow{border-top:1px solid #d8e0eb;padding:10px 0}#jobPreferences details{margin:10px 0}#jobPreferences summary{cursor:pointer;font-weight:600}
    #jobPreferences .jpStatus{min-height:20px;color:#24569c}#jobPreferences .jpCard{padding:9px;background:#f6f9fd;border:1px solid #dce5f0;border-radius:9px;margin:6px 0}
  </style>
  <h2>알바 맞춤 상담</h2><p>선호와 거주 기간을 직접 바꾸면 검색 지역과 공고 순위가 다시 계산됩니다.</p>
  <details open><summary>1. 상담 및 선호 설정</summary>
    <form id="jpPrefs" class="jpGrid">
      <label>관심 직무·기술 (쉼표 구분)<input name="skills" placeholder="코딩, 앱 개발, 방송"></label>
      <label>근무 방식<select name="mode"><option>모두</option><option>대면</option><option>재택</option></select></label>
      <label>편도 최대 이동 분<input name="maxMinutes" type="number" min="0" max="600" required></label>
      <label>최소 시급 (원)<input name="minPay" type="number" min="0" max="1000000" required></label>
      <label>가능 요일·시간<input name="days" placeholder="월·수 오후"></label>
      <label>추가 조건<input name="notes" placeholder="수업 전후 이동 등"></label>
      <button type="submit">선호 저장</button>
    </form>
  </details>
  <details open><summary>2. 집·이사·세컨드홈</summary>
    <form id="jpResidence" class="jpGrid">
      <input type="hidden" name="id">
      <label>이름<input name="label" required placeholder="본가 / 세컨드홈"></label>
      <label>검색 지역<input name="area" required placeholder="조치원역 주변"></label>
      <label>시작일<input name="start" type="date" required></label>
      <label>종료일<input name="end" type="date" required></label>
      <label>종류<select name="priority"><option value="primary">주 거주지</option><option value="second">세컨드홈</option></select></label>
      <button type="submit">거주 기간 저장</button><button type="button" id="jpReset">새로 작성</button>
      <label><span>수업 알리미에 시작일 알림도 등록</span><input type="checkbox" name="remind" style="width:auto"></label>
      <label>알림 시간<input name="remindTime" type="time" value="09:00"></label>
    </form><div id="jpResidences"></div>
  </details>
  <details open><summary>3. 기간별 검색</summary>
    <label>검색 기준일<input id="jpDate" type="date"></label>
    <label>검색 지역 직접 지정 (선택)<input id="jpArea" placeholder="비우면 해당 날짜 거주지 사용"></label>
    <div id="jpSearch"></div><p id="jpCalendar"></p><div id="jpResults"></div>
  </details>
  <details><summary>4. 공고 저장 및 피드백</summary>
    <form id="jpCandidate" class="jpGrid"><input type="hidden" name="id">
      <label>공고 제목<input name="title" required></label>
      <label>공고 주소<input name="url" type="url" required placeholder="https://"></label>
      <label>기술·태그<input name="tags"></label>
      <label>편도 이동 분 (확인한 값)<input name="minutes" type="number" min="0" max="1000"></label>
      <label>시급 (원)<input name="pay" type="number" min="0" max="1000000"></label>
      <label>근무 방식<select name="mode"><option>미확인</option><option>대면</option><option>재택</option><option>혼합</option></select></label>
      <label>근무 시작<input name="start" type="datetime-local"></label>
      <label>근무 종료<input name="end" type="datetime-local"></label>
      <button type="submit">공고 저장</button>
    </form>
    <div id="jpCandidates"></div>
  </details>
  <div class="jpStatus" role="status" aria-live="polite"></div>`;
  main.prepend(section);
  const $ = s => section.querySelector(s);
  const status = s => { $('.jpStatus').textContent = s || storageError; };
  const prefsForm = $('#jpPrefs'), resForm = $('#jpResidence');
  const fillPrefs = () => Object.entries(state.preferences).forEach(([k,v]) => {
    if (prefsForm.elements[k]) prefsForm.elements[k].value = v;
  });
  let calendar = [];
  let calendarRequest = 0;
  const validUrl = s => { try { const u = new URL(s); return ['https:','http:'].includes(u.protocol) ? u.href : ''; } catch { return ''; } };
  function renderResidences() {
    $('#jpResidences').innerHTML = state.residences.map(r => `<div class="jpCard">${esc(r.label)} · ${esc(r.area)} · ${esc(r.start)} ~ ${esc(r.end)}
      <button type="button" data-edit="${esc(r.id)}">수정</button><button type="button" data-remove="${esc(r.id)}">삭제</button></div>`).join('') || '<p>거주 기간을 등록해 주세요.</p>';
  }
  let searchGeneration = 0;
  function renderSearch() {
    searchGeneration++;
    $('#jpResults').replaceChildren();
    const date = $('#jpDate').value;
    const active = core.activeResidences(state.residences, date);
    const area = $('#jpArea').value.trim() || active[0]?.area || '';
    const target = $('#jpSearch');
    target.replaceChildren();
    if (!area) { target.textContent = '해당 날짜의 거주지를 등록하거나 검색 지역을 입력하세요.'; return; }
    const label = document.createElement('p');
    label.textContent = '검색 지역 · '+area+(active.length > 1 ? ' (기간 중복, 세컨드홈 우선. 지역 직접 지정으로 변경 가능)' : '');
    target.append(label);
    const link = document.createElement('a');
    link.href = core.searchUrl(area, state.preferences.skills);
    link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = '네이버에서 알바 검색';
    target.append(link);
    const button = document.createElement('button');
    button.type = 'button'; button.textContent = '세콤으로 실제 공고 찾기';
    button.onclick = async () => {
      if (!window.secomRunCareerJobSearch) {status('세콤 검색 연결을 사용할 수 없습니다.'); return;}
      const generation = ++searchGeneration;
      button.disabled = true; status('공고 검색 중…');
      const p = state.preferences;
      try {
        const result = await window.secomRunCareerJobSearch({searchMode:'part-time',
          request: JSON.stringify({area, date, skills:p.skills, mode:p.mode, minHourlyPay:p.minPay,
            maxOneWayMinutes:p.maxMinutes, availability:p.days, notes:p.notes})});
        if (generation !== searchGeneration) return;
        status(result.text || '검색 결과를 확인하세요.');
        const out = $('#jpResults'); out.replaceChildren();
        for (const job of result.jobs || []) {
          const url = validUrl(job.url); if (!url || !job.role) continue;
          const card = document.createElement('div'); card.className='jpCard';
          const description = document.createElement('p');
          description.textContent = [job.company,job.role,job.location,job.schedule,job.fit].filter(Boolean).join(' · ');
          const a = document.createElement('a'); a.href=url; a.target='_blank'; a.rel='noopener noreferrer'; a.textContent='공고 확인';
          const add = document.createElement('button'); add.type='button'; add.textContent='내 공고에 저장';
          add.onclick = () => {
            if (state.candidates.some(c=>c.url===url && c.id!==f.get('id'))) {status('이미 저장한 공고입니다.'); return;}
            state.candidates.push({id:id(), title:[job.company,job.role].filter(Boolean).join(' · '),
              url, tags:'', minutes:'', pay:'', mode:'미확인', start:'',end:'', area});
            save(); renderCandidates(); status(storageError || '공고를 저장했습니다. 이동시간과 시급은 확인 후 입력하세요.');
            add.disabled=true;
          };
          card.append(description,a,add); out.append(card);
        }
      } catch { if (generation === searchGeneration) status('검색 연결에 실패했습니다. 네이버 검색을 이용할 수 있습니다.'); }
      finally {button.disabled=false;}
    };
    target.append(button);
  }
  async function refreshCalendar() {
    const n = ++calendarRequest, date = $('#jpDate').value;
    if (!core.dateOK(date) || !window.secomDesktop?.getClassCalendar) {
      calendar = []; $('#jpCalendar').textContent = '수업 캘린더 연결을 확인하세요.'; return;
    }
    try {
      const dates = [date, ...state.candidates.flatMap(c=>[String(c.start || '').slice(0,10),String(c.end || '').slice(0,10)])].filter(core.dateOK).sort();
      const span = (Date.parse(dates.at(-1))-Date.parse(dates[0]))/86400000;
      const r = await window.secomDesktop.getClassCalendar({fromDate:span <= 366 ? dates[0] : date,toDate:span <= 366 ? dates.at(-1) : date});
      if (n !== calendarRequest) return;
      if (!r?.ok) throw Error('캘린더 읽기 실패');
      calendar = r.occurrences || [];
      $('#jpCalendar').textContent = calendar.some(o=>o.date===date) ? '이날 수업 · '+calendar.filter(o=>o.date===date).map(o => o.title+' '+o.time).join(' / ') : '이날 등록된 수업이 없습니다.';
    } catch {
      if (n !== calendarRequest) return;
      calendar = []; $('#jpCalendar').textContent = '수업 일정을 확인하지 못했습니다.';
    }
    renderCandidates();
  }
  function renderCandidates() {
    const ranked = state.candidates.map(c => ({c, r:core.rank(c,state.preferences,state.feedback)}))
      .sort((a,b) => Number(!!a.r.reasons.length)-Number(!!b.r.reasons.length) || b.r.score-a.r.score);
    $('#jpCandidates').innerHTML = ranked.map(({c,r}) => {
      const url = validUrl(c.url), vote = state.feedback[c.id]?.rating || '';
      const conflict = core.overlaps(c.start,c.end,calendar);
      return `<div class="jpCard"><strong>${esc(c.title)}</strong>
      <p>${esc(c.minutes === '' ? '이동시간 미확인' : c.minutes+'분')} · ${esc(c.pay === '' ? '시급 미확인' : c.pay+'원')} · ${esc(c.mode)}</p>
      <p>${esc(r.reasons.join(' / ') || (r.needsCheck ? '조건 추가 확인 필요' : '조건 통과'))}${conflict.length ? ' · 수업과 시간 겹침' : ''}</p>
      ${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">공고 열기</a>` : ''}
      ${['좋아요','별로','제외','초기화'].map(v=>`<button type="button" data-vote="${esc(c.id)}" data-rating="${v}" aria-pressed="${vote===v}">${v}</button>`).join('')}
      <input aria-label="피드백 메모" data-note="${esc(c.id)}" placeholder="예: 이동이 멀어서 싫어요" value="${esc(state.feedback[c.id]?.note || '')}">
      <button type="button" data-edit-candidate="${esc(c.id)}">공고 수정</button><button type="button" data-delete="${esc(c.id)}">공고 삭제</button></div>`;
    }).join('') || '<p>찾은 공고를 저장하면 선호와 피드백으로 정렬합니다.</p>';
  }
  prefsForm.onsubmit = e => {
    e.preventDefault(); const f = new FormData(prefsForm);
    state.preferences = {skills:core.clean(f.get('skills'),300),mode:f.get('mode'),maxMinutes:Number(f.get('maxMinutes')),minPay:Number(f.get('minPay')),days:core.clean(f.get('days')),notes:core.clean(f.get('notes'))};
    save(); renderSearch(); renderCandidates(); status(storageError || '선호 설정을 저장했습니다.');
  };
  const reset = () => {resForm.reset(); resForm.elements.id.value = '';};
  $('#jpReset').onclick = reset;
  resForm.onsubmit = async e => {
    e.preventDefault(); const f = new FormData(resForm); let r;
    try { r = core.residence({id:f.get('id') || id(),label:f.get('label'),area:f.get('area'),start:f.get('start'),end:f.get('end'),priority:f.get('priority')}); }
    catch (err) {status(err.message); return;}
    state.residences = [...state.residences.filter(x=>x.id!==r.id),r]; save(); renderResidences(); renderSearch(); reset();
    status(storageError || '거주 기간을 저장했습니다.');
    if (f.get('remind')) {
      if (!window.secomDesktop?.saveClassSchedule || !f.get('remindTime')) {status('거주지는 저장했지만 알림을 등록하지 못했습니다.'); return;}
      try {
        const result = await window.secomDesktop.saveClassSchedule({id:'job-'+r.id,title:r.label+' 거주 시작',location:r.area,startDate:r.start,startTime:f.get('remindTime'),durationMinutes:15,recurrence:'once',endDate:'',weekdays:[]});
        status(result?.ok ? '거주 기간과 시작일 알림을 저장했습니다.' : '거주지는 저장했습니다. 알림 등록 실패.');
      } catch {status('거주지는 저장했습니다. 알림 등록 실패.');}
    }
  };
  $('#jpCandidate').onsubmit = e => {
    e.preventDefault(); const f = new FormData(e.target);
    const url = validUrl(f.get('url')); if (!url) {status('http 또는 https 공고 주소를 입력하세요.'); return;}
    if (state.candidates.some(c=>c.url===url && c.id!==f.get('id'))) {status('이미 저장한 공고입니다.'); return;}
    const c = Object.fromEntries(f.entries()); c.id=c.id || id(); c.url=url; c.title=core.clean(c.title);
    const prior=state.candidates.find(x=>x.id===c.id); if (prior) Object.assign(prior,c); else state.candidates.push(c); save(); e.target.reset(); renderCandidates(); void refreshCalendar(); status(storageError || '공고를 저장했습니다.');
  };
  section.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset;
    if (d.edit) {
      const r = state.residences.find(x=>x.id===d.edit);
      resForm.elements.remind.checked = false;
      if (r) Object.entries(r).forEach(([k,v])=>{if(resForm.elements[k]) resForm.elements[k].value=v;});
    }
    if (d.remove && confirm('이 거주 기간을 삭제할까요?')) {state.residences=state.residences.filter(x=>x.id!==d.remove);save();renderResidences();renderSearch();}
    if (d.editCandidate) {
      const c=state.candidates.find(x=>x.id===d.editCandidate), form=$('#jpCandidate');
      if (c) {form.reset(); Object.entries(c).forEach(([k,v])=>{if(form.elements[k]) form.elements[k].value=v;}); form.scrollIntoView({block:'nearest'});}
    }
    if (d.vote) {state.feedback[d.vote]={...state.feedback[d.vote],rating:d.rating==='초기화'?'':d.rating};save();renderCandidates();status(storageError || '피드백을 반영했습니다.');}
    if (d.delete && confirm('저장한 공고를 삭제할까요?')) {state.candidates=state.candidates.filter(c=>c.id!==d.delete);delete state.feedback[d.delete];save();renderCandidates();}
  });
  section.addEventListener('change',e=>{
    if (e.target.dataset.note) {const k=e.target.dataset.note;state.feedback[k]={...state.feedback[k],note:core.clean(e.target.value,500)};save();status(storageError || '메모를 저장했습니다.');}
  });
  $('#jpDate').value=today();
  $('#jpDate').onchange=()=>{renderSearch();void refreshCalendar();};
  $('#jpArea').oninput=renderSearch;
  window.addEventListener('class-calendar-saved',()=>void refreshCalendar(),true);
  fillPrefs(); renderResidences(); renderSearch(); renderCandidates(); status(storageError); void refreshCalendar();
})();

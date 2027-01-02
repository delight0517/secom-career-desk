// 세콤 알바 웹. 모든 기록은 이 기기의 localStorage에만 둡니다.
(() => {
  const { DAYS, SLOTS, overlap, parse, busyFrom } = window.SecomShift;
  const { match } = window.SecomMatch;
  const F = window.SecomFind;
  const KEY = 'secom-alba-web-v1';
  const STATUSES = ['관심', '지원 준비', '지원 완료', '면접', '합격', '불합격', '포기'];
  const $ = (s, el = document) => el.querySelector(s);
  const view = $('#view');
  const empty = () => ({ items: [], busy: [], area: '', me: '', keywords: '', job: '', condition: '보통', portfolio: [] });

  // 가져온 파일도 화면에 그대로 쓰이므로 모양을 맞춰서만 받습니다.
  const text = (v, n = 4000) => typeof v === 'string' ? v.slice(0, n) : '';
  function clean(raw) {
    const d = empty();
    if (!raw || !Array.isArray(raw.items)) throw new Error('bad');
    d.area = text(raw.area, 60); d.me = text(raw.me, 300); d.keywords = text(raw.keywords, 300); d.job = text(raw.job, 60);
    d.condition = F.CONDITIONS[raw.condition] ? raw.condition : '보통';
    d.portfolio = (Array.isArray(raw.portfolio) ? raw.portfolio : []).filter(l => l && F.isHttps(l.url)).slice(0, 10).map(l => ({ label: text(l.label, 40), url: text(l.url, 500) }));
    d.busy = (Array.isArray(raw.busy) ? raw.busy : []).filter(k => /^[0-6]-[0-3]$/.test(k));
    d.items = raw.items.filter(x => x && typeof x === 'object').map(x => {
      const item = { id: text(x.id, 40).replace(/[^\w-]/g, '') || newId(), genre: '알바', status: STATUSES.includes(x.status) ? x.status : '관심' };
      for (const k of ['company', 'role', 'link', 'memo', 'start', 'end', 'pay', 'appliedAt', 'interviewAt', 'interviewedAt', 'offeredAt', 'startedOn', 'followup', 'deadline']) if (x[k]) item[k] = text(x[k]);
      item.days = (Array.isArray(x.days) ? x.days : []).filter(n => Number.isInteger(n) && n >= 0 && n < 7);
      return item;
    });
    return d;
  }
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  let data = empty(), broken = false;
  try { const saved = localStorage.getItem(KEY); if (saved) data = clean(JSON.parse(saved)); } catch { broken = true; }
  const save = () => {
    if (broken) return false;
    try { localStorage.setItem(KEY, JSON.stringify(data)); return true; } catch { alert('저장하지 못했어요. 브라우저의 저장 공간이나 비공개 모드를 확인해 주세요.'); return false; }
  };

  // 승인함 주소·폰 열쇠는 공고 기록과 따로, 이 기기에만 둡니다(내보내기에 안 들어감).
  const INBOX = 'secom-phone-inbox-v1';
  let inbox = { base: '', key: '' };
  try { const v = JSON.parse(localStorage.getItem(INBOX) || '{}'); inbox = { base: text(v.base, 200), key: text(v.key, 200) }; } catch {}
  const saveInbox = () => { try { localStorage.setItem(INBOX, JSON.stringify(inbox)); } catch {} };

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const safeLink = s => /^https?:\/\//i.test(s || '') ? s : '';

  function badge(item) {
    const o = overlap(item, data.busy);
    if (!o) return '<span class="tag warn">근무 시간 미입력</span>';
    return o.clash.length ? `<span class="tag warn">${o.total}일 중 ${o.clash.length}일 겹침 (${o.clash.map(d => DAYS[d]).join('·')})</span>` : '<span class="tag ok">내 일정과 안 겹침</span>';
  }

  function matchTag(item) {
    const m = match(item, data.keywords);
    return m.length ? ` <span class="tag ok">관심: ${esc(m.join('·'))}</span>` : '';
  }

  const screens = {
    find() {
      const q = F.query({ area: data.area, job: data.job, condition: data.condition, busy: data.busy });
      const top = F.rank(data.items, { busy: data.busy, condition: data.condition, overlap, matchCount: i => match(i, data.keywords).length }).slice(0, 3);
      view.innerHTML = `<h1>알바 찾기</h1>
        <div class="card"><label>오늘 컨디션</label><div class="btns">${Object.keys(F.CONDITIONS).map(c => `<button data-cond="${c}" aria-pressed="${data.condition === c}">${c}</button>`).join('')}</div>
          <p class="sub">${esc(F.CONDITIONS[data.condition].note)} 비어 있는 시간은 [내 시간]에서 읽어요.</p>
          <label for="fArea" style="margin-top:10px">동네</label><input id="fArea" maxlength="60" value="${esc(data.area)}" placeholder="예: 조치원">
          <label for="fJob">하고 싶은 일</label><input id="fJob" maxlength="60" value="${esc(data.job)}" placeholder="예: 카페, 촬영 보조, 편의점">
          <p class="sub">검색어: <b id="fq">${esc(q) || '(동네나 일을 넣어 주세요)'}</b></p>
          <div class="btns" id="fLinks">${F.links(q).map(l => `<a class="btn" target="_blank" rel="noopener" href="${esc(l.url)}">${esc(l.name)}</a>`).join('')}</div>
          <p class="sub">각 사이트 검색이 열려요. 로그인·지원 버튼은 그 사이트에서 직접 눌러요. 마음에 드는 공고는 [공고 추가]에 붙여넣어 두면 여기서 순서를 매겨 줘요.</p></div>
        <h2>오늘 지원하기 좋은 공고</h2>
        ${top.length ? top.map(r => `<div class="card"><div class="row"><b>${esc(r.item.company || '가게 이름 없음')} ${esc(r.item.role || '')}</b><button data-open="${esc(r.item.id)}">열기</button></div><p class="sub">${esc(r.why.join(' · ') || '정보가 더 있으면 순서가 정확해져요')}</p>${safeLink(r.item.link) ? `<a class="btn" target="_blank" rel="noopener" href="${esc(safeLink(r.item.link))}">공고 열기</a>` : ''}</div>`).join('') : '<div class="card sub">아직 저장한 공고가 없어요. 위 사이트에서 찾은 공고 글을 [공고 추가]에 붙여넣어요.</div>'}`;
      view.querySelectorAll('[data-cond]').forEach(b => b.onclick = () => { data.condition = b.dataset.cond; save(); go('find'); });
      const refresh = () => { const nq = F.query({ area: data.area, job: data.job, condition: data.condition, busy: data.busy }); $('#fq', view).textContent = nq || '(동네나 일을 넣어 주세요)'; $('#fLinks', view).querySelectorAll('a').forEach((a, i) => { a.href = F.links(nq)[i].url; }); };
      $('#fArea', view).oninput = e => { data.area = e.target.value; save(); refresh(); };
      $('#fJob', view).oninput = e => { data.job = e.target.value; save(); refresh(); };
    },
    mail() {
      const opts = data.items.filter(i => !['불합격', '포기'].includes(i.status));
      view.innerHTML = `<h1>포폴·메일</h1>
        <div class="card"><b>내 포폴 링크</b><p class="sub">지원 메일에 붙어요. https 링크만 넣을 수 있어요.</p>
          ${data.portfolio.map((l, i) => `<div class="row"><span>${esc(l.label || '링크')} <span class="sub">${esc(l.url)}</span></span><button data-del="${i}">빼기</button></div>`).join('') || '<p class="sub">아직 없어요.</p>'}
          <label for="pLabel" style="margin-top:10px">이름</label><input id="pLabel" maxlength="40" placeholder="예: 포트폴리오 사이트, ArtStation">
          <label for="pUrl">주소</label><input id="pUrl" maxlength="500" inputmode="url" placeholder="https://">
          <button id="pAdd">링크 더하기</button><p class="sub" id="pMsg"></p></div>
        <div class="card"><b>지원 메일 초안</b>
          <label for="mItem" style="margin-top:8px">어느 공고?</label><select id="mItem"><option value="">직접 쓰기</option>${opts.map(i => `<option value="${esc(i.id)}">${esc(i.company || '가게 이름 없음')} ${esc(i.role || '')}</option>`).join('')}</select>
          <label for="mTo">받는 주소 (공고에 적힌 메일)</label><input id="mTo" inputmode="email" maxlength="254" placeholder="jobs@example.com">
          <label for="mIntro">한두 줄 소개</label><textarea id="mIntro" rows="3" maxlength="600" placeholder="예: 주말 오후에 일할 수 있고, 카페 경험이 6개월 있어요.">${esc(data.me)}</textarea>
          <button class="pri" id="mMake">메일 앱에서 열기</button><p class="sub" id="mMsg">메일 앱에 초안이 열리고, 보내기는 근후 님이 직접 눌러요.</p></div>
        <div class="card"><b>승인함: GPT·Claude가 만든 지원</b><p class="sub">세콤 플러그인으로 연결한 GPT·Claude가 만든 지원은 여기서 근후 님이 승인한 것만 나가요. 보내기는 메일 앱에서 직접 눌러요.</p>
          <label for="iBase">온라인 세콤 주소</label><input id="iBase" inputmode="url" maxlength="200" value="${esc(inbox.base)}" placeholder="https://….workers.dev">
          <label for="iKey">폰 열쇠 (AI에게 준 열쇠와 달라요)</label><input id="iKey" type="password" maxlength="200" value="${esc(inbox.key)}" autocomplete="off">
          <button id="iLoad">승인함 불러오기</button><p class="sub" id="iMsg">주소와 폰 열쇠는 이 폰에만 저장되고 내보내기 파일에 들어가지 않아요.</p><div id="iList"></div></div>`;
      view.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { data.portfolio.splice(Number(b.dataset.del), 1); save(); go('mail'); });
      $('#pAdd', view).onclick = () => {
        const url = $('#pUrl', view).value.trim();
        if (!F.isHttps(url)) { $('#pMsg', view).textContent = 'https://로 시작하는 주소를 넣어 주세요.'; return; }
        data.portfolio.push({ label: $('#pLabel', view).value.trim().slice(0, 40), url: url.slice(0, 500) }); data.portfolio = data.portfolio.slice(0, 10); save(); go('mail');
      };
      $('#mMake', view).onclick = () => {
        const item = data.items.find(i => i.id === $('#mItem', view).value) || {};
        try {
          const d = F.mailDraft({ to: $('#mTo', view).value, company: item.company, role: item.role, me: data.me, intro: $('#mIntro', view).value, links: data.portfolio });
          location.href = d.url;
          if (item.id && item.status === '관심') { item.status = '지원 준비'; save(); }
        } catch (e) { $('#mMsg', view).textContent = e.message; }
      };
      const iMsg = $('#iMsg', view), iList = $('#iList', view);
      const call = async (path, opts = {}) => {
        const r = await fetch(inbox.base.replace(/\/+$/, '') + path, { ...opts, headers: { authorization: `Bearer ${inbox.key}`, ...(opts.body ? { 'content-type': 'application/json' } : {}) } });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(r.status === 401 ? '폰 열쇠가 맞지 않아요.' : (j.error || `오류 ${r.status}`));
        return j;
      };
      const load = async () => {
        inbox.base = $('#iBase', view).value.trim(); inbox.key = $('#iKey', view).value.trim();
        if (!F.isHttps(inbox.base) || inbox.key.length < 32) { iMsg.textContent = 'https 주소와 폰 열쇠(32자 이상)를 넣어 주세요.'; return; }
        saveInbox(); iMsg.textContent = '불러오는 중…';
        try {
          const items = (await call('/v1/submissions')).items.filter(x => ['승인 대기', '승인됨'].includes(x.state));
          iMsg.textContent = items.length ? `${items.length}건이 있어요.` : '기다리는 지원이 없어요.';
          iList.innerHTML = items.map(x => `<div class="card"><div class="row"><b>${esc(x.company || '가게 이름 없음')} ${esc(x.role || '')}</b><span class="tag ${x.state === '승인됨' ? 'ok' : 'warn'}">${esc(x.state)}</span></div>
            <p class="sub">${x.method === 'email' ? `메일 → ${esc(x.to)}` : `사이트 → ${esc(x.url)}`} · 만든 곳: ${esc(x.createdBy || '')}</p>
            ${x.subject ? `<p><b>${esc(x.subject)}</b></p>` : ''}<p style="white-space:pre-wrap">${esc(x.body)}</p>
            ${(x.attachments || []).length ? `<p class="sub">첨부: ${esc(x.attachments.map(a => a.name).join(', '))}</p>` : ''}${x.note ? `<p class="sub">메모: ${esc(x.note)}</p>` : ''}
            <div class="btns">${x.state === '승인 대기' ? `<button data-dec="approve" data-id="${esc(x.id)}">승인</button><button data-dec="reject" data-id="${esc(x.id)}">거절</button>`
              : `${x.method === 'email' ? `<button data-send="${esc(x.id)}">메일 앱에서 보내기</button>` : `<a class="btn" target="_blank" rel="noopener" href="${esc(safeLink(x.url))}">사이트 열기</a><button data-copy="${esc(x.id)}">답변 복사</button>`}<button data-res="접수함" data-id="${esc(x.id)}">보냈어요</button><button data-res="접수 실패" data-id="${esc(x.id)}">못 보냈어요</button>`}</div></div>`).join('');
          iList.querySelectorAll('[data-dec]').forEach(b => b.onclick = async () => {
            if (b.dataset.dec === 'approve' && !confirm('이 지원을 승인할까요? 승인한 뒤 메일 앱이나 사이트에서 직접 보내요.')) return;
            try { await call(`/v1/submissions/${b.dataset.id}/decision`, { method: 'POST', body: JSON.stringify({ decision: b.dataset.dec }) }); load(); } catch (e) { iMsg.textContent = e.message; }
          });
          iList.querySelectorAll('[data-send]').forEach(b => b.onclick = () => {
            try { location.href = F.packetMail(items.find(x => x.id === b.dataset.send), data.portfolio).url; } catch (e) { iMsg.textContent = e.message; }
          });
          iList.querySelectorAll('[data-copy]').forEach(b => b.onclick = () => navigator.clipboard.writeText(items.find(x => x.id === b.dataset.copy).body).then(() => { iMsg.textContent = '답변을 복사했어요. 사이트에 붙여넣고 직접 제출해요.'; }, () => { iMsg.textContent = '복사하지 못했어요. 글을 길게 눌러 복사해 주세요.'; }));
          iList.querySelectorAll('[data-res]').forEach(b => b.onclick = async () => {
            try { await call(`/v1/submissions/${b.dataset.id}/result`, { method: 'POST', body: JSON.stringify({ result: b.dataset.res }) }); load(); } catch (e) { iMsg.textContent = e.message; }
          });
        } catch (e) { iMsg.textContent = e.message === 'Failed to fetch' ? '온라인 세콤에 닿지 못했어요. 주소를 확인해 주세요.' : e.message; }
      };
      $('#iLoad', view).onclick = load;
      if (inbox.base && inbox.key) load();
    },
    home() {
      const s = window.SecomAlba.summarize(data.items);
      const f = s.funnel;
      const rank = i => { const o = overlap(i, data.busy); return ['불합격', '포기'].includes(i.status) ? 3 : o ? o.clash.length / o.total : 2; };
      view.innerHTML = `<h1>세콤 알바</h1>
        ${broken ? '<div class="card"><b>저장된 기록을 읽지 못했어요.</b> 덮어쓰지 않으려고 저장을 멈췄어요. [내 데이터]를 확인해 주세요.</div>' : ''}
        ${data.items.length ? '' : `<div class="card"><b>처음이면 이 순서로 해요</b><p>1. [내 시간]에서 일 못 하는 시간을 눌러요.<br>2. [공고 추가]에 공고 글을 붙여넣어요.<br>3. 겹침을 보고 지원 문장을 복사해 보내요.</p><p class="sub">가입이 없고, 기록은 이 기기에만 남아요. 아이폰은 Safari 공유 버튼 → "홈 화면에 추가". 홈 화면 앱은 Safari와 기록이 따로예요.</p></div>`}
        <div class="card grid4"><div><div class="big">${f.applied}</div>지원</div><div><div class="big">${f.interview}</div>면접</div><div><div class="big">${f.offer}</div>합격</div><div><div class="big">${f.started}</div>첫 출근</div></div>
        <p class="sub">이번 주 지원 ${s.week} / ${s.goal}건</p>
        <div class="card"><b>가는 곳에서 사람 만나기</b><p class="sub">이야기를 나누거나, 궁금한 사람을 찾아요. 세코맵이 열리고 검색어와 날짜가 채워져요.</p>
          <label for="meetWhere">어디에 가요?</label><input id="meetWhere" maxlength="50" placeholder="예: 부산">
          <label for="meetDate">날짜</label><input id="meetDate" type="date">
          <div class="btns"><a class="btn" data-meet="meet">내 이야기 나누기</a><a class="btn" data-meet="wish">궁금한 사람 찾기</a></div></div>
        <div class="card"><b>나만의 방</b><p class="sub">내 음악을 틀고, 같이 하고 싶은 게임을 모아 두는 방이에요.</p>
          <div class="btns"><a class="btn" href="https://brainwire-games-edge.rogan2534.workers.dev/games/room-clean/market/room/">내 방 들어가기</a></div></div>
        ${s.actions.length ? '<h2>오늘 할 일</h2>' + s.actions.map(a => `<div class="card" data-open="${esc(a.id)}"><b>${esc(a.label)}</b><p class="sub">${esc(a.text)}</p></div>`).join('') : ''}
        <h2>공고 (덜 겹치는 순, 같으면 관심 키워드 순)</h2>
        ${[...data.items].sort((a, b) => rank(a) - rank(b) || match(b, data.keywords).length - match(a, data.keywords).length).map(i => `<div class="card"><div class="row"><b>${esc(i.company || '가게 이름 없음')}</b><span class="sub">${esc(i.status)}</span></div>
          <p class="sub">${esc((i.days || []).map(d => DAYS[d]).join('·'))} ${esc(i.start || '')}${i.end ? '~' + esc(i.end) : ''} ${i.pay ? '· 시급 ' + Number(i.pay).toLocaleString('ko-KR') + '원' : ''}</p>${badge(i)}${matchTag(i)}
          <div class="btns"><button data-open="${esc(i.id)}">열기</button></div></div>`).join('') || '<p class="sub">아직 없어요.</p>'}`;
      const link = () => view.querySelectorAll('[data-meet]').forEach(el => { el.href = 'https://brainwire-games-edge.rogan2534.workers.dev/games/room-clean/market/?' + new URLSearchParams({ kind: el.dataset.meet, q: $('#meetWhere', view).value.trim(), date: $('#meetDate', view).value }) + '#semap'; });
      $('#meetWhere', view).oninput = link; $('#meetDate', view).oninput = link; link();
    },

    add(id) {
      const item = data.items.find(i => i.id === id);
      const v = item || { status: '관심', days: [] };
      const q = encodeURIComponent(data.area);
      view.innerHTML = `<h1>${item ? '공고 열기' : '공고 추가'}</h1>
        ${item ? `<p>${badge(item)}${matchTag(item)}</p>` : `<div class="card"><label for="area">동네</label><input id="area" value="${esc(data.area)}" placeholder="예: 조치원">
          <div class="btns"><a class="btn" target="_blank" rel="noopener" id="s1" href="https://www.albamon.com/total-search?keyword=${q}">알바몬에서 찾기</a><a class="btn" target="_blank" rel="noopener" id="s2" href="https://www.alba.co.kr/search/Search.asp?wsSrchWord=${q}">알바천국에서 찾기</a><a class="btn" target="_blank" rel="noopener" id="s3" href="https://www.wanted.co.kr/search?query=${q}">원티드에서 찾기</a></div>
          <div class="btns"><a class="btn" target="_blank" rel="noopener" href="https://www.mediajob.co.kr">미디어잡 열기</a><a class="btn" target="_blank" rel="noopener" href="https://www.filmmakers.co.kr">필름메이커스 열기</a></div>
          <label for="keywords" style="margin-top:12px">관심 키워드 (쉼표로 나눠요)</label><input id="keywords" maxlength="300" value="${esc(data.keywords)}" placeholder="예: 촬영, 편집, 주말">
          <label for="paste" style="margin-top:12px">공고 글 붙여넣기</label><textarea id="paste" rows="3" placeholder="예: 카페 주말 13:00~18:00 시급 11,000원"></textarea><button id="read">요일·시간·시급 읽어오기</button><p class="sub" id="readMsg"></p></div>`}
        <form id="f" class="card">
          <label for="company">가게·회사 (몰라도 저장돼요)</label><input id="company" value="${esc(v.company)}">
          <label for="role">하는 일</label><input id="role" value="${esc(v.role)}">
          <label>근무 요일</label><div class="days">${DAYS.map((d, i) => `<button type="button" data-day="${i}" aria-pressed="${(v.days || []).includes(i)}">${d}</button>`).join('')}</div>
          <label for="start">시작</label><input id="start" type="time" value="${esc(v.start)}"><label for="end">끝</label><input id="end" type="time" value="${esc(v.end)}">
          <label for="pay">시급(원)</label><input id="pay" inputmode="numeric" value="${esc(v.pay)}">
          <label for="link">공고 링크</label><input id="link" type="url" value="${esc(v.link)}">
          <label for="status">상태</label><select id="status">${STATUSES.map(s => `<option${s === v.status ? ' selected' : ''}>${s}</option>`).join('')}</select>
          <label for="interviewAt">면접 일시</label><input id="interviewAt" type="datetime-local" value="${esc(v.interviewAt)}">
          <label for="startedOn">첫 출근일</label><input id="startedOn" type="date" value="${esc(v.startedOn)}">
          <label for="memo">메모</label><textarea id="memo" rows="2">${esc(v.memo)}</textarea>
          <button class="pri">저장</button>
          <div class="btns">${safeLink(v.link) ? `<a class="btn" target="_blank" rel="noopener noreferrer" href="${esc(v.link)}">공고 보러 가기</a>` : ''}${item ? '<button type="button" id="remove" style="color:var(--bad)">이 공고 삭제</button>' : ''}</div>
        </form>
        ${item ? `<div class="card"><label for="me">내 소개 한 줄 (다음에도 써요)</label><input id="me" value="${esc(data.me)}" placeholder="예: 근처에 살고, 카페 경험 6개월">
          <label for="msg">지원 문장 (고쳐 써도 돼요)</label><textarea id="msg" rows="6"></textarea><button id="copy" class="pri">복사하기</button>
          <p class="sub" id="copyMsg">세콤은 아무것도 보내지 않아요. 복사해서 문자나 알바 앱에 직접 보낸 뒤 상태를 "지원 완료"로 바꿔요.</p></div>` : ''}`;

      const f = $('#f', view);
      f.querySelectorAll('[data-day]').forEach(b => b.onclick = () => b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true'));
      const area = $('#area', view);
      if (area) area.oninput = () => { data.area = area.value; save(); $('#s1', view).href = 'https://www.albamon.com/total-search?keyword=' + encodeURIComponent(area.value); $('#s2', view).href = 'https://www.alba.co.kr/search/Search.asp?wsSrchWord=' + encodeURIComponent(area.value); $('#s3', view).href = 'https://www.wanted.co.kr/search?query=' + encodeURIComponent(area.value); };
      const keywords = $('#keywords', view);
      if (keywords) keywords.oninput = () => { data.keywords = keywords.value; save(); };
      const read = $('#read', view);
      if (read) read.onclick = () => {
        const raw = $('#paste', view).value, p = parse(raw);
        f.querySelectorAll('[data-day]').forEach(b => b.setAttribute('aria-pressed', p.days.includes(Number(b.dataset.day))));
        for (const k of ['start', 'end', 'pay']) $('#' + k, f).value = p[k];
        $('#memo', f).value = raw;
        const url = /https?:\/\/\S+/.exec(raw); if (url) $('#link', f).value = url[0];
        $('#readMsg', view).textContent = p.days.length || p.start || p.pay ? '읽은 값이 맞는지 아래에서 확인해 주세요.' : '읽지 못했어요. 아래에 직접 적어 주세요.';
      };
      f.onsubmit = e => {
        e.preventDefault();
        const next = { ...(item || { id: newId(), genre: '알바' }) };
        for (const k of ['company', 'role', 'start', 'end', 'pay', 'link', 'status', 'interviewAt', 'startedOn', 'memo']) next[k] = $('#' + k, f).value.trim();
        next.pay = next.pay.replace(/\D/g, '');
        next.days = [...f.querySelectorAll('[data-day][aria-pressed=true]')].map(b => Number(b.dataset.day));
        if (['지원 완료', '면접', '합격'].includes(next.status) && !next.appliedAt) next.appliedAt = new Date().toISOString();
        const stamped = window.SecomAlba.stamp(next);
        data.items = item ? data.items.map(i => i.id === item.id ? stamped : i) : [...data.items, stamped];
        save(); go('home');
      };
      if (item) {
        $('#remove', view).onclick = () => { if (confirm(`"${item.company || '가게 이름 없음'}" 공고를 지울까요?`)) { data.items = data.items.filter(i => i.id !== item.id); save(); go('home'); } };
        const me = $('#me', view), msg = $('#msg', view);
        const write = () => { msg.value = `안녕하세요, ${item.company ? item.company + ' ' : ''}${item.role || '아르바이트'} 공고를 보고 연락드립니다.\n${me.value ? me.value + '\n' : ''}면접 가능한 시간을 알려주시면 맞추겠습니다. 감사합니다.`; };
        me.oninput = () => { data.me = me.value; save(); write(); }; write();
        $('#copy', view).onclick = () => navigator.clipboard.writeText(msg.value).then(() => { $('#copyMsg', view).textContent = '복사했어요. 보낸 뒤 상태를 "지원 완료"로 바꿔 주세요.'; }, () => { msg.select(); $('#copyMsg', view).textContent = '길게 눌러서 복사해 주세요.'; });
      }
    },

    time() {
      view.innerHTML = `<h1>일 못 하는 시간</h1><p class="sub">수업·약속이 있는 칸을 눌러요. 새벽 0~6시, 오전 6~12시, 오후 12~18시, 저녁 18~24시.</p>
        <div class="card week"><span></span>${DAYS.map(d => `<span>${d}</span>`).join('')}
        ${SLOTS.map(([n], s) => `<span>${n}</span>` + DAYS.map((d, i) => `<button data-busy="${i}-${s}" aria-label="${d} ${n}" aria-pressed="${data.busy.includes(`${i}-${s}`)}">${data.busy.includes(`${i}-${s}`) ? '✕' : ''}</button>`).join('')).join('')}</div>
        <div class="card"><label for="table">시간표 글로 한 번에 넣기</label><textarea id="table" rows="4" placeholder="한 줄에 하나씩&#10;월,수 09:00~10:30&#10;금 13:00~16:00"></textarea><button id="fill">내 시간에 더하기</button><p class="sub" id="fillMsg">칸은 6시간 단위라, 조금만 겹쳐도 그 칸 전체가 막혀요.</p></div>`;
      $('#fill', view).onclick = () => {
        const r = busyFrom($('#table', view).value);
        if (!r.read) { $('#fillMsg', view).textContent = '읽지 못했어요. "월 09:00~10:30"처럼 적어 주세요.'; return; }
        data.busy = [...new Set([...data.busy, ...r.busy])]; save(); go('time');
        $('#fillMsg', view).textContent = `${r.read}줄을 넣었어요.` + (r.skipped.length ? ` 못 읽은 줄: ${r.skipped.join(' / ')}` : '');
      };
      view.querySelectorAll('[data-busy]').forEach(b => b.onclick = () => {
        const k = b.dataset.busy, on = !data.busy.includes(k);
        data.busy = on ? [...data.busy, k] : data.busy.filter(x => x !== k);
        b.setAttribute('aria-pressed', on); b.textContent = on ? '✕' : ''; save();
      });
    },

    data() {
      view.innerHTML = `<h1>내 데이터</h1>
        <div class="card"><b>PC 세콤 기능 대조표</b><p class="sub">웹에 들어온 것 ✓, 준비 중 ○</p>${F.FEATURES.map(([n, st]) => `<div>${st === 'web' ? '✓' : '○'} ${esc(n)}</div>`).join('')}</div>
        <div class="card"><b>어디에 있나요</b><p>이 기기, 이 브라우저 안에만 있어요. 서버로 보내지 않고 AI도 읽지 않아요. PC 세콤과는 아직 자동으로 맞춰지지 않아요.</p><p class="sub">브라우저 기록을 지우면 함께 사라질 수 있으니 가끔 내보내 두세요.</p></div>
        <div class="card"><div class="btns"><button id="exp">전부 내보내기</button><button id="imp">가져오기</button><button id="wipe" style="color:var(--bad)">전부 삭제</button></div><input id="file" type="file" accept="application/json,.json" hidden><p class="sub" id="dataMsg"></p></div>`;
      $('#exp', view).onclick = () => {
        const raw = broken ? localStorage.getItem(KEY) : JSON.stringify(data, null, 2);
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
        a.download = `secom-alba-${new Date().toISOString().slice(0, 10)}.json`;
        a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      };
      $('#imp', view).onclick = () => $('#file', view).click();
      $('#file', view).onchange = async e => {
        try {
          const next = clean(JSON.parse(await e.target.files[0].text()));
          if (!confirm(`공고 ${next.items.length}개로 지금 기록을 바꿀까요?`)) return;
          data = next; broken = false; save(); go('home');
        } catch { $('#dataMsg', view).textContent = '세콤 알바에서 내보낸 파일이 아니에요.'; }
      };
      $('#wipe', view).onclick = () => { if (confirm('이 기기의 세콤 알바 기록을 모두 지울까요? 되돌릴 수 없어요.')) { localStorage.removeItem(KEY); data = empty(); broken = false; go('home'); } };
    }
  };

  function go(tab, arg) {
    screens[tab](arg);
    document.querySelectorAll('#nav button').forEach(b => b.toggleAttribute('aria-current', false));
    $(`#nav [data-tab="${tab}"]`).setAttribute('aria-current', 'page');
    scrollTo(0, 0);
  }
  $('#nav').onclick = e => { const t = e.target.dataset.tab; if (t) go(t); };
  view.addEventListener('click', e => { const id = e.target.closest('[data-open]')?.dataset.open; if (id) go('add', id); });
  go('home');
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();

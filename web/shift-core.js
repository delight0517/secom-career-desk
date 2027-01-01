// 근무 시간과 내 일정의 겹침, 공고 글에서 요일·시간·시급 읽기. 화면과 테스트가 같이 씁니다.
(root => {
  const DAYS = ['월', '화', '수', '목', '금', '토', '일'];
  const SLOTS = [['새벽', 0, 6], ['오전', 6, 12], ['오후', 12, 18], ['저녁', 18, 24]];
  const hour = t => { const m = /^(\d{1,2}):(\d{2})$/.exec(t || ''); return m ? Number(m[1]) + Number(m[2]) / 60 : NaN; };

  // busy: ['0-1', ...] = 요일번호-시간대번호. 자정을 넘기면 다음 날 칸까지 봅니다.
  function overlap(shift, busy) {
    const set = new Set(busy), start = hour(shift.start), end = hour(shift.end), days = shift.days || [];
    if (!days.length || Number.isNaN(start) || Number.isNaN(end) || start === end) return null;
    const until = end > start ? end : end + 24;
    const clash = days.filter(d => SLOTS.some(([, a, b], i) =>
      (start < b && until > a && set.has(`${d}-${i}`)) || (until > a + 24 && set.has(`${(d + 1) % 7}-${i}`))));
    return { total: days.length, clash };
  }

  function parse(text) {
    const s = String(text || ''), out = { days: [], start: '', end: '', pay: '' };
    const found = new Set();
    const span = (a, b) => { for (let i = a; ; i = (i + 1) % 7) { found.add(i); if (i === b) break; } };
    if (/평일/.test(s)) span(0, 4);
    if (/주말/.test(s)) span(5, 6);
    const rest = s.replace(/([월화수목금토일])(?:요일)?\s*[~\-–]\s*([월화수목금토일])(?:요일)?/g, (_, a, b) => { span(DAYS.indexOf(a), DAYS.indexOf(b)); return ' '; });
    for (const m of rest.matchAll(/(?<![가-힣])([월화수목금토일](?:[,·\/ ]*[월화수목금토일])*)(?:요일)?(?![가-힣])/g))
      for (const c of m[1]) if (DAYS.includes(c)) found.add(DAYS.indexOf(c));
    for (const m of s.matchAll(/([월화수목금토일])요일/g)) found.add(DAYS.indexOf(m[1]));
    out.days = [...found].sort((a, b) => a - b);
    const t = /(\d{1,2})(?::(\d{2})|시)?\s*[~\-–]\s*(\d{1,2})(?::(\d{2})|시)/.exec(s);
    if (t && +t[1] < 24 && +t[3] <= 24) {
      const f = (h, m) => `${String(+h % 24).padStart(2, '0')}:${m || '00'}`;
      out.start = f(t[1], t[2]); out.end = f(t[3], t[4]);
    }
    const p = /시급\D{0,6}(\d{1,3}(?:,\d{3})+|\d{4,6})/.exec(s);
    if (p) out.pay = p[1].replace(/,/g, '');
    return out;
  }

  // 시간표 글(한 줄에 수업 하나, 예: "월,수 09:00~10:30")을 못 하는 시간 칸으로 바꿉니다.
  function busyFrom(text) {
    const busy = new Set(), skipped = [];
    let read = 0;
    for (const line of String(text || '').split(/[\n;]/).map(l => l.trim()).filter(Boolean)) {
      const p = parse(line), start = hour(p.start), end = hour(p.end);
      if (!p.days.length || Number.isNaN(start) || Number.isNaN(end) || start === end) { skipped.push(line); continue; }
      read += 1;
      const until = end > start ? end : end + 24;
      for (const d of p.days) SLOTS.forEach(([, a, b], i) => {
        if (start < b && until > a) busy.add(`${d}-${i}`);
        if (until > a + 24) busy.add(`${(d + 1) % 7}-${i}`);
      });
    }
    return { busy: [...busy].sort(), read, skipped };
  }

  const api = { DAYS, SLOTS, overlap, parse, busyFrom };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SecomShift = api;
})(typeof window !== 'undefined' ? window : globalThis);

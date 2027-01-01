(function(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SecomJobPreferences = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function() {
  const dateOK = s => {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const d = new Date(s + 'T12:00:00Z');
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  };
  const clean = (s, n = 120) => String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
  const defaults = () => ({version: 1, preferences: {skills: '', mode: '모두', maxMinutes: 120, minPay: 0, days: '', notes: ''}, residences: [], feedback: {}, candidates: []});
  function residence(raw) {
    const r = {id: clean(raw.id), label: clean(raw.label), area: clean(raw.area), start: raw.start, end: raw.end, priority: raw.priority === 'second' ? 'second' : 'primary'};
    if (!r.id || !r.label || !r.area || !dateOK(r.start) || !dateOK(r.end) || r.end < r.start) throw Error('거주지와 올바른 시작일·종료일을 입력하세요.');
    return r;
  }
  function activeResidences(list, date) {
    if (!dateOK(date)) return [];
    return list.filter(r => r.start <= date && date <= r.end).sort((a,b) => Number(b.priority === 'second') - Number(a.priority === 'second'));
  }
  function rank(candidate, prefs, feedback = {}) {
    const minutes = candidate.minutes === '' || candidate.minutes == null ? null : Number(candidate.minutes);
    const pay = candidate.pay === '' || candidate.pay == null ? null : Number(candidate.pay);
    const reasons = [];
    if (minutes !== null && (!Number.isFinite(minutes) || minutes < 0 || minutes > Number(prefs.maxMinutes))) reasons.push('이동시간 제한 초과 또는 오류');
    if (pay !== null && pay < Number(prefs.minPay)) reasons.push('희망 시급 미달');
    if (prefs.mode !== '모두' && candidate.mode && candidate.mode !== prefs.mode && candidate.mode !== '혼합') reasons.push('근무 방식 불일치');
    const terms = String(prefs.skills || '').split(/[,\n]/).map(s => s.trim().toLowerCase()).filter(Boolean);
    const matches = terms.filter(t => (candidate.title + ' ' + (candidate.tags || '')).toLowerCase().includes(t));
    const vote = feedback[candidate.id]?.rating || '';
    if (vote === '제외') reasons.push('사용자가 제외함');
    const score = matches.length * 10 + (vote === '좋아요' ? 25 : vote === '별로' ? -25 : 0) + (minutes === null ? 0 : Math.max(0, 15 - minutes / 10));
    return {score, reasons, needsCheck: minutes === null || pay === null, matches};
  }
  function overlaps(start, end, occurrences) {
    const a = Date.parse(start), b = Date.parse(end);
    if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return [];
    return (occurrences || []).filter(o => Date.parse(o.startAt) < b && (o.endAt ? Date.parse(o.endAt) : Date.parse(o.startAt) + Number(o.durationMinutes || 0) * 60000) > a);
  }
  function searchUrl(area, skills) {
    return 'https://search.naver.com/search.naver?query=' + encodeURIComponent([clean(area), clean(skills), '알바 채용'].filter(Boolean).join(' '));
  }
  return {dateOK, clean, defaults, residence, activeResidences, rank, overlaps, searchUrl};
});

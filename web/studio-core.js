// 세콤 제작팀: 허락받는 3D 공간의 후보·단계·담당. 계산만 둡니다. 실제 후보는 이 기기에만 저장합니다.
(function (root) {
  const GOAL = 10000;
  const STAGES = ['후보', '초안', '발송', '답장', '허락', '자료', '제작', '게시', '본인 수정'];
  const STOPS = ['보류', '거절', '반송'];
  // 담당: 단계마다 한 팀만 맡습니다.
  const TEAMS = { 찾기: ['후보'], 연락: ['초안', '발송', '답장'], '허락·자료': ['허락', '자료'], 제작: ['제작'], 검수: ['게시', '본인 수정'] };
  const PUBLISHED = ['게시', '본인 수정'];

  const norm = s => String(s || '').toLowerCase().replace(/[\s\W_]+/gu, '') || '';
  const clean = s => String(s || '').trim();
  const host = u => { try { return new URL(u).host.replace(/^www\./, ''); } catch { return ''; } };
  // 같은 이름·메일·홈페이지는 한 곳
  function keys(p) {
    const k = [];
    const name = clean(p.name).toLowerCase().replace(/\s+/g, '');
    if (name) k.push('n:' + name);
    if (clean(p.email)) k.push('e:' + clean(p.email).toLowerCase());
    const h = host(p.url);
    if (h) k.push('h:' + h + new URL(p.url).pathname.replace(/\/$/, ''));
    return k;
  }

  function place(p) {
    const stage = STAGES.includes(p.stage) || STOPS.includes(p.stage) ? p.stage : '후보';
    return { name: clean(p.name), kind: clean(p.kind), region: clean(p.region), url: /^https?:\/\//.test(clean(p.url)) ? clean(p.url) : '',
      email: clean(p.email), checked: clean(p.checked), note: clean(p.note), stage };
  }

  // 새 목록을 합칩니다. 이미 있는 곳의 단계는 그대로 두고 빈 칸만 채웁니다.
  function merge(list, incoming) {
    const out = (list || []).map(p => ({ ...p })), index = new Map();
    out.forEach((p, i) => keys(p).forEach(k => index.set(k, i)));
    let added = 0;
    for (const raw of incoming || []) {
      const p = place(raw || {});
      if (!p.name) continue;
      const hit = keys(p).map(k => index.get(k)).find(i => i !== undefined);
      if (hit === undefined) { out.push(p); added++; keys(p).forEach(k => index.set(k, out.length - 1)); continue; }
      for (const f of ['kind', 'region', 'url', 'email', 'checked', 'note']) if (!out[hit][f]) out[hit][f] = p[f];
      keys(out[hit]).forEach(k => index.set(k, hit));
    }
    return { list: out, added };
  }

  const teamOf = stage => Object.keys(TEAMS).find(t => TEAMS[t].includes(stage)) || null;

  function summary(list) {
    const byStage = {}, byTeam = {};
    for (const t of Object.keys(TEAMS)) byTeam[t] = 0;
    for (const p of list || []) {
      byStage[p.stage] = (byStage[p.stage] || 0) + 1;
      const t = teamOf(p.stage);
      if (t) byTeam[t]++;
    }
    const published = PUBLISHED.reduce((n, s) => n + (byStage[s] || 0), 0);
    return { total: (list || []).length, published, left: Math.max(0, GOAL - published), byStage, byTeam };
  }

  const api = { GOAL, STAGES, STOPS, TEAMS, merge, place, summary, teamOf };
  if (typeof module !== 'undefined') module.exports = api; else root.SecomStudio = api;
})(this);

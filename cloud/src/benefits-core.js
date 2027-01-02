// "내 혜택" 맞춤 계산. 조건은 benefits-data.json에, 계산만 여기에 둡니다.
(function (root) {
  // 'no' 하나라도 어긋남, 'unknown' 아직 안 적은 항목이 있음, 'yes' 적은 조건은 모두 맞음
  function match(program, profile, now = new Date()) {
    const need = program.need || {}, p = profile || {};
    let unknown = false;
    const test = (has, ok) => { if (!has) { unknown = true; return true; } return ok(); };
    if (need.ageMin != null || need.ageMax != null) {
      // 태어난 해만 알면 생일 전후 두 나이를 모두 봅니다. 하나만 맞으면 생일 확인이 필요해요.
      const year = new Date(now.getTime() + 9 * 3600e3).getUTCFullYear();
      const ages = Number.isFinite(p.age) ? [p.age] : Number.isFinite(p.birthYear) ? [year - p.birthYear - 1, year - p.birthYear] : [];
      const ok = ages.map(a => (need.ageMin == null || a >= need.ageMin) && (need.ageMax == null || a <= need.ageMax));
      if (!ages.length) unknown = true;
      else if (!ok.some(Boolean)) return 'no';
      else if (!ok.every(Boolean)) unknown = true;
    }
    if (need.region && !test(!!p.region, () => need.region.includes(p.region))) return 'no';
    if (need.housing && !test(!!p.housing, () => need.housing.includes(p.housing))) return 'no';
    for (const key of ['student', 'apart', 'noHome']) {
      if (need[key] && !test(typeof p[key] === 'boolean', () => p[key])) return 'no';
    }
    return unknown ? 'unknown' : 'yes';
  }

  // 한국 날짜 기준으로 남은 날 수. 마감이 없으면 null, 지났으면 음수.
  function daysLeft(program, now = new Date()) {
    if (!program.until) return null;
    const end = new Date(program.until);
    if (now > end) return -1;
    const day = d => Math.floor((d.getTime() + 9 * 3600e3) / 864e5);
    return day(end) - day(now);
  }

  // 마감 임박한 것 먼저, 지난 것과 대상 아닌 것은 뒤로.
  function rank(programs, profile, now = new Date()) {
    return programs.map(program => ({ program, match: match(program, profile, now), days: daysLeft(program, now) }))
      .map(r => ({ ...r, group: r.days !== null && r.days < 0 ? 'closed' : r.match === 'no' ? 'no' : 'open' }))
      .sort((a, b) => {
        const order = { open: 0, no: 1, closed: 2 };
        return order[a.group] - order[b.group]
          || (a.days ?? 1e9) - (b.days ?? 1e9)
          || (a.match === 'yes' ? 0 : 1) - (b.match === 'yes' ? 0 : 1);
      });
  }

  const api = { match, daysLeft, rank };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SecomBenefits = api;
})(typeof window === 'object' ? window : globalThis);

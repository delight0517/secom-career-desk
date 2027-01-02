// 알바 찾기·포폴 메일. 화면과 테스트가 같이 씁니다. 공고를 긁어오지 않고, 각 사이트 검색을 조건에 맞춰 열어 줍니다.
(root => {
  // 오늘 컨디션에 따라 검색에 붙일 말과, 추천할 근무 길이(시간).
  const CONDITIONS = {
    좋음: { hint: '', maxHours: 10, note: '긴 근무도 괜찮은 날이에요.' },
    보통: { hint: '', maxHours: 6, note: '6시간 이하 근무를 먼저 보여 줘요.' },
    지침: { hint: '단기', maxHours: 4, note: '짧고 가까운 일을 먼저 보여 줘요.' },
  };
  const enc = encodeURIComponent;
  const PLATFORMS = [
    ['알바몬', q => `https://www.albamon.com/total-search?keyword=${enc(q)}`],
    ['알바천국', q => `https://www.alba.co.kr/search/Search.asp?wsSrchWord=${enc(q)}`],
    ['잡코리아', q => `https://www.jobkorea.co.kr/Search/?stext=${enc(q)}`],
    ['사람인', q => `https://www.saramin.co.kr/zf_user/search?searchword=${enc(q)}`],
    ['인디드', q => `https://kr.indeed.com/jobs?q=${enc(q)}`],
    ['원티드', q => `https://www.wanted.co.kr/search?query=${enc(q)}`],
  ];

  // busy: ['요일-시간대'] (시간대 0 새벽 1 오전 2 오후 3 저녁). 비어 있는 때를 검색어로.
  function freeWords(busy = []) {
    const set = new Set(busy);
    const freeDay = d => [1, 2, 3].some(s => !set.has(`${d}-${s}`));
    const weekendFree = freeDay(5) || freeDay(6);
    const weekdayFree = [0, 1, 2, 3, 4].filter(freeDay).length >= 3;
    const out = [];
    if (weekendFree && !weekdayFree) out.push('주말');
    const evening = [0, 1, 2, 3, 4].filter(d => !set.has(`${d}-3`)).length >= 3;
    const daytime = [0, 1, 2, 3, 4].filter(d => !set.has(`${d}-1`) || !set.has(`${d}-2`)).length >= 3;
    if (evening && !daytime) out.push('저녁');
    return out;
  }

  function query({ area = '', job = '', condition = '보통', busy = [] } = {}) {
    const c = CONDITIONS[condition] || CONDITIONS.보통;
    return [area, job, c.hint, ...freeWords(busy)].map(s => String(s).trim()).filter(Boolean).join(' ').slice(0, 80);
  }

  const links = (q) => PLATFORMS.map(([name, url]) => ({ name, url: url(q) }));

  const hoursOf = (item) => {
    const m = /^(\d{1,2}):(\d{2})$/;
    const a = m.exec(item.start || ''), b = m.exec(item.end || '');
    if (!a || !b) return null;
    let h = (Number(b[1]) * 60 + Number(b[2]) - Number(a[1]) * 60 - Number(a[2])) / 60;
    if (h <= 0) h += 24;
    return h;
  };

  // 저장한 공고 중 오늘 지원하기 좋은 순서. overlap은 shift-core의 것을 받아 씁니다.
  function rank(items, { busy = [], condition = '보통', overlap, matchCount = () => 0 } = {}) {
    const c = CONDITIONS[condition] || CONDITIONS.보통;
    return items
      .filter(i => ['관심', '지원 준비'].includes(i.status))
      .map(i => {
        const o = overlap ? overlap(i, busy) : null;
        const h = hoursOf(i);
        let score = 0; const why = [];
        if (o && !o.clash.length) { score += 3; why.push('내 시간과 안 겹침'); }
        else if (o) score -= o.clash.length;
        if (h !== null && h <= c.maxHours) { score += 2; why.push(`${Math.round(h * 10) / 10}시간 근무`); }
        else if (h !== null) score -= 1;
        const m = matchCount(i);
        if (m) { score += m; why.push('관심 키워드'); }
        if (i.deadline) { score += 1; why.push(`마감 ${i.deadline}`); }
        return { item: i, score, why };
      })
      .sort((a, b) => b.score - a.score);
  }

  const isEmail = (v) => /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]+$/.test(String(v || '').trim());
  const isHttps = (v) => { try { return new URL(v).protocol === 'https:'; } catch { return false; } };

  // 지원 메일 초안. 포폴 링크가 하나도 없으면 만들지 않습니다(링크 없이 보내지 않기). 보내기는 메일 앱에서 직접.
  function mailDraft({ to, company = '', role = '', me = '', intro = '', links = [] }) {
    if (!isEmail(to)) throw new Error('받는 주소를 확인해 주세요.');
    const good = links.filter(l => l && isHttps(l.url)).slice(0, 5);
    if (!good.length) throw new Error('포폴 링크를 하나 이상 넣어 주세요. 링크 없는 메일은 만들지 않아요.');
    const where = [company, role].filter(Boolean).join(' ');
    const subject = `[지원] ${where || '지원합니다'}${me ? ` - ${me.split('\n')[0].slice(0, 30)}` : ''}`;
    const body = [
      '안녕하세요,',
      '',
      `${where ? `${where}에 ` : ''}지원하고 싶어 연락드립니다.`,
      intro.trim(),
      '',
      '제 작업과 이력은 아래에서 보실 수 있어요.',
      ...good.map(l => `- ${l.label ? `${l.label}: ` : ''}${l.url}`),
      '',
      '감사합니다.',
    ].filter((line, i, arr) => !(line === '' && arr[i - 1] === '')).join('\n');
    return { subject, body, url: `mailto:${String(to).trim()}?subject=${enc(subject)}&body=${enc(body)}` };
  }

  // PC 세콤 기능이 웹에 얼마나 들어왔는지. 화면의 대조표가 그대로 씁니다.
  const FEATURES = [
    ['지원 기록·진행판', 'web'], ['일 못 하는 시간', 'web'], ['공고 붙여넣기 읽기', 'web'], ['알바 찾기(여러 사이트)', 'web'],
    ['컨디션 맞춤 추천', 'web'], ['포폴 링크 모음', 'web'], ['지원 메일 초안(메일 앱으로)', 'web'], ['데이터 내보내기·가져오기', 'web'],
    ['GPT·Claude가 만든 접수 승인', 'web'], ['PC와 동기화', 'soon'], ['자료실(이력서 파일)', 'soon'], ['자기소개서 작성', 'soon'],
    ['수업·시험 일정', 'soon'], ['Gmail 답장 확인', 'soon'], ['Drive 연결', 'soon'],
  ];

  // 승인된 접수 패킷을 메일 앱 초안으로. 본문에 https 링크가 없으면 포폴 링크를 붙이고, 그래도 없으면 만들지 않습니다.
  function packetMail(packet, portfolio = []) {
    if (!packet || packet.method !== 'email' || !isEmail(packet.to)) throw new Error('이메일 접수 패킷이 아니에요.');
    let body = String(packet.body || '');
    if (!/https:\/\/\S+/.test(body)) {
      const good = portfolio.filter(l => l && isHttps(l.url)).slice(0, 5);
      if (!good.length) throw new Error('본문에 링크가 없어요. [내 포폴 링크]를 하나 넣으면 붙여서 열어 줘요.');
      body += `\n\n${good.map(l => `- ${l.label ? `${l.label}: ` : ''}${l.url}`).join('\n')}`;
    }
    const files = (packet.attachments || []).map(a => a.name).filter(Boolean);
    if (files.length) body += `\n\n(첨부할 파일: ${files.join(', ')})`;
    const subject = String(packet.subject || `[지원] ${[packet.company, packet.role].filter(Boolean).join(' ')}`);
    return { subject, body, url: `mailto:${packet.to}?subject=${enc(subject)}&body=${enc(body)}` };
  }

  const api = { packetMail, CONDITIONS, PLATFORMS, FEATURES, freeWords, query, links, rank, hoursOf, mailDraft, isEmail, isHttps };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SecomFind = api;
})(typeof window !== 'undefined' ? window : globalThis);

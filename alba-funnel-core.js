// 알바 진행판 계산: 지원 → 면접 → 합격 → 첫 출근. 화면과 테스트가 같이 씁니다.
(root => {
  const DAY = 24 * 60 * 60 * 1000;
  const FOLLOWUP_AFTER_DAYS = 3;
  const RANK = { '관심': 0, '검토 중': 0, '지원 준비': 0, '지원 완료': 1, '접수 확인': 1, '면접': 2, '합격': 3 };
  const ENDED = ['불합격', '포기', '지원 안 함', '지원 실패'];
  const NOT_APPLIED = ['지원 안 함', '지원 실패'];

  const day = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const addDays = (date, n) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + n);
  const weekStart = now => addDays(now, -((now.getDay() + 6) % 7));

  const isAlba = item => item.genre === '알바' || item.workspaceId === 'ws-part-time' || /알바|아르바이트|파트\s?타임/.test(`${item.employment || ''} ${item.role || ''}`);

  // 상태는 덮어써지므로, 면접·합격까지 갔던 사실은 따로 남깁니다. 앞 단계로 되돌리면 지웁니다.
  function stamp(item, now = new Date()) {
    const rank = RANK[item.status];
    if (rank === undefined) return item;
    const next = { ...item };
    if (rank >= 2) next.interviewedAt = next.interviewedAt || now.toISOString(); else delete next.interviewedAt;
    if (rank >= 3) next.offeredAt = next.offeredAt || now.toISOString(); else delete next.offeredAt;
    return next;
  }

  function reached(item, today) {
    const started = Boolean(item.startedOn) && item.startedOn <= today;
    const applied = !NOT_APPLIED.includes(item.status) && (started || RANK[item.status] >= 1 || (ENDED.includes(item.status) && Boolean(item.appliedAt)));
    const interview = applied && Boolean(item.interviewedAt || item.interviewAt);
    const offer = applied && (started || Boolean(item.offeredAt));
    return { applied, interview, offer, started };
  }

  function summarize(items, { now = new Date(), goal = 5 } = {}) {
    const today = day(now);
    const list = (Array.isArray(items) ? items : []).filter(isAlba);
    const funnel = { applied: 0, interview: 0, offer: 0, started: 0 };
    let week = 0;
    const actions = [];
    const add = (order, item, text) => actions.push({ order, id: item.id, label: [item.company || '가게 이름 없음', item.role].filter(Boolean).join(' · '), text });
    const monday = weekStart(now);
    for (const item of list) {
      const r = reached(item, today);
      for (const key of Object.keys(funnel)) if (r[key]) funnel[key] += 1;
      const appliedAt = item.appliedAt ? new Date(item.appliedAt) : null;
      if (r.applied && appliedAt && appliedAt >= monday) week += 1;
      if (ENDED.includes(item.status)) continue;
      if (item.startedOn) {
        if (item.startedOn >= today && item.startedOn <= day(addDays(now, 1))) add(0, item, `${item.startedOn === today ? '오늘' : '내일'} 첫 출근: 시간·장소·준비물 확인`);
        continue;
      }
      const interviewAt = item.interviewAt ? new Date(item.interviewAt) : null;
      if (interviewAt && !Number.isNaN(interviewAt.getTime()) && item.status !== '합격') {
        const left = interviewAt - now;
        if (left >= 0 && left <= 2 * DAY) add(1, item, `면접 ${item.interviewAt.slice(5, 16).replace('T', ' ')}: 장소 확인, 못 가면 미리 연락`);
        else if (left < 0) add(2, item, '면접 결과 기록하기 (합격이면 첫 출근일 입력)');
        continue;
      }
      if (item.status === '합격') { add(2, item, '첫 출근일 정하고 입력하기'); continue; }
      if (RANK[item.status] === 1 && appliedAt) {
        const days = Math.floor((now - appliedAt) / DAY);
        if (days >= FOLLOWUP_AFTER_DAYS && (!item.followup || item.followup <= today)) add(3, item, `지원한 지 ${days}일: 연락해 보기`);
      }
      if (RANK[item.status] === 0 && item.deadline && item.deadline >= today && item.deadline <= day(addDays(now, 3))) add(4, item, `마감 ${item.deadline.slice(5)}: 지원 여부 정하기`);
    }
    actions.sort((a, b) => a.order - b.order);
    return { total: list.length, funnel, week, goal, remaining: Math.max(0, goal - week), actions };
  }

  const api = { isAlba, stamp, summarize };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SecomAlba = api;
})(typeof window !== 'undefined' ? window : globalThis);

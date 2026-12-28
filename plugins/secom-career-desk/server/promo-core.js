// 세콤 홍보: 홍보 대상과 날마다 쌓이는 글 초안. 폰 웹과 Claude 플러그인이 같은 파일을 씁니다.
// 여기서는 아무것도 올리지 않습니다. 올리는 것은 사람이 누릅니다.
(function (root) {
  'use strict';
  // lines: 실제 화면에서 확인한 것만 적습니다. 숫자·후기·이용자 수를 지어내지 않습니다.
  const TARGETS = [
    { id: 'expo', name: '온라인 전시관', url: 'https://brainwire-games-edge.rogan2534.workers.dev/games/expo/', lines: [
      '작품을 걸어 다니면서 보는 3D 온라인 전시관을 만들었어요.',
      '그림 앞에서 크게 들여다보고, 보고 나서 한마디 남길 수 있어요.',
      '친구랑 함께 보기로 같이 둘러볼 수 있는 3D 전시관이에요.',
    ] },
    { id: 'semap', name: '세코맵', url: 'https://brainwire-games-edge.rogan2534.workers.dev/games/room-clean/market/#semap', lines: [
      '내가 가는 곳에서 사람을 만나는 지도, 세코맵을 만들고 있어요.',
      '내 이야기를 나누거나, 궁금한 직업의 사람을 지도에서 찾아보세요.',
      '방정리하다 나온 물건도, 가는 동네에서 직접 만나 거래할 수 있어요.',
    ] },
    { id: 'alba', name: '세콤 알바', repo: 'delight0517/secom-career-desk', url: 'https://delight0517.github.io/secom-career-desk/', lines: [
      '알바 공고를 붙여넣으면 요일·시간·시급을 읽어 주는 웹을 만들었어요.',
      '공고 시간이 내 수업 시간과 겹치는지 바로 보여 줘요.',
      '가입 없이 쓰고, 기록은 내 폰에만 남는 알바 지원 정리 웹이에요.',
    ] },
  ];
  const MAX_WAITING = 5;
  const waiting = (item) => item.state === '대기' || item.state === '승인';

  const allTargets = (custom) => TARGETS.concat((custom || []).filter((t) => t && t.id && /^https:\/\/\S+$/.test(t.url) && t.lines && t.lines.length));

  // 하루에 하나씩, 대상을 돌아가며 초안을 만듭니다. 대기가 쌓여 있으면 더 만들지 않습니다.
  function addDaily(state, today, { force = false, targetId } = {}) {
    const items = state.items || [];
    const targets = allTargets(state.custom);
    if (!force && (state.lastDay === today || items.filter(waiting).length >= MAX_WAITING)) return { state, added: null };
    const count = (id) => items.filter((i) => i.target === id).length;
    const target = targetId ? targets.find((t) => t.id === targetId) : targets.slice().sort((a, b) => count(a.id) - count(b.id))[0];
    if (!target) throw new Error('없는 홍보 대상입니다.');
    const n = count(target.id);
    const added = {
      id: `${target.id}-${today}-${n + 1}`, target: target.id, name: target.name, day: today, state: '대기',
      text: `${target.lines[n % target.lines.length]}\n${target.url}`,
    };
    return { state: { ...state, lastDay: today, items: items.concat(added) }, added };
  }

  // 개발 일지: 공개 저장소의 실제 변경 제목에서만 만듭니다. 이미 쓴 제목은 다시 쓰지 않습니다.
  function addDevlog(state, today, subjects, targetId = 'alba') {
    const target = allTargets(state.custom).find((t) => t.id === targetId && t.repo);
    if (!target) throw new Error('개발 일지를 만들 수 있는 대상이 아닙니다.');
    const used = state.logged || [];
    const fresh = [...new Set((subjects || []).map((s) => String(s).split('\n')[0].replace(/\s*\(#\d+\)$/, '').trim()))]
      .filter((s) => /[가-힣]/.test(s) && !/^Merge /.test(s) && !used.includes(s)).slice(0, 5);
    if (!fresh.length) return { state, added: null };
    const items = state.items || [];
    const added = {
      id: `${target.id}-log-${today}-${items.length + 1}`, target: target.id, name: target.name, day: today, state: '대기',
      text: `${target.name} 개발 일지\n${fresh.map((s) => `- ${s}`).join('\n')}\n${target.url}`,
    };
    return { state: { ...state, logged: used.concat(fresh), items: items.concat(added) }, added };
  }
  const commitsUrl = (repo) => `https://api.github.com/repos/${repo}/commits?per_page=30`;

  const api = { TARGETS, MAX_WAITING, allTargets, addDaily, addDevlog, commitsUrl };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.SecomPromo = api;
})(typeof self === 'undefined' ? this : self);

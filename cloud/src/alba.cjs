'use strict';
// 대화창(ChatGPT, Claude)에서 알바 지원을 준비하는 도구. 아무것도 보내거나 제출하지 않습니다.
const { parse, DAYS } = require('../../web/shift-core.js');

const str = (description) => ({ type: 'string', description });
const ALBA_TOOL = {
  name: 'prepare_alba_application',
  title: '알바 지원 준비',
  description: '공고 글에서 요일·시간·시급을 읽고, 사용자의 못 하는 시간과 겹치는지 보고, 지원 문장을 만듭니다. 아무것도 보내지 않습니다: 사용자가 문장을 복사해 직접 보냅니다. save=true면 지원 보드에 "지원 준비"로 저장합니다.',
  inputSchema: {
    type: 'object',
    properties: {
      listing: str('공고 글 전체'),
      company: str('가게·회사 이름'),
      role: str('하는 일. 모르면 비우세요.'),
      busy: str('사용자가 일 못 하는 시간. 예: "월수 09:00~12:00, 금 18:00~24:00". 사용자에게 물어보고 채우세요.'),
      intro: str('사용자가 직접 말한 소개 한 줄. 지어내지 마세요.'),
      url: str('공고 주소(https)'),
      save: { type: 'boolean', description: '지원 보드에 저장', default: false },
    },
    required: ['listing', 'company'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
};

const minutes = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };

// 주간 분 단위 구간. 끝이 시작보다 빠르면 다음 날까지입니다.
function intervals(days, start, end) {
  const from = minutes(start);
  let to = minutes(end);
  if (to <= from) to += 1440;
  return days.flatMap((d) => {
    const a = d * 1440 + from;
    const b = d * 1440 + to;
    return b <= 10080 ? [[d, a, b]] : [[d, a, 10080], [d, 0, b - 10080]];
  });
}

// "월수 09:00~12:00, 금 18~24시" 같은 글. 못 읽은 조각은 돌려줘서 되묻게 합니다.
function parseBusy(text) {
  const spans = [];
  const unread = [];
  for (const part of String(text || '').split(/[,;\n\/]+(?=\s*[월화수목금토일평주])/).map((s) => s.trim()).filter(Boolean)) {
    const p = parse(part);
    if (p.days.length && p.start && p.end) spans.push(...intervals(p.days, p.start, p.end));
    else unread.push(part);
  }
  return { spans, unread };
}

function prepareAlba({ listing, company, role = '', busy = '', intro = '' }) {
  const p = parse(listing);
  const mine = parseBusy(busy);
  const missing = [];
  if (!p.days.length) missing.push('근무 요일');
  if (!p.start || !p.end) missing.push('근무 시간');
  let overlap = null;
  if (!missing.length && mine.spans.length) {
    const clash = new Set();
    for (const [day, a, b] of intervals(p.days, p.start, p.end)) {
      if (mine.spans.some(([, c, d]) => a < d && c < b)) clash.add(day);
    }
    overlap = { workDays: p.days.length, clashDays: [...clash].sort().map((d) => DAYS[d]) };
  }
  const when = [p.days.map((d) => DAYS[d]).join('·'), p.start && p.end ? `${p.start}~${p.end}` : ''].filter(Boolean).join(' ');
  const message = [
    `안녕하세요, ${String(company).trim()} ${String(role).trim() || '아르바이트'} 공고를 보고 연락드립니다.`,
    String(intro).trim(),
    when && !(overlap && overlap.clashDays.length) ? `공고의 ${when} 근무가 가능합니다.` : '',
    '면접 가능한 시간을 알려 주시면 맞추겠습니다. 감사합니다.',
  ].filter(Boolean).join('\n');
  // 일정을 확인하지 못했으면 "가능합니다"를 쓰지 않습니다.
  const safe = overlap ? message : message.replace(/\n공고의 .*근무가 가능합니다\./, '');
  return {
    days: p.days.map((d) => DAYS[d]), start: p.start, end: p.end, pay: p.pay,
    missing, overlap, unreadBusy: mine.unread, message: safe, sent: false,
    note: '세콤은 아무것도 보내지 않습니다. 문장을 복사해 직접 보낸 뒤 상태를 "지원 완료"로 바꾸세요.',
  };
}

module.exports = { ALBA_TOOL, prepareAlba, parseBusy };

// Answers that need no AI call: blocked work, work queue, app list, pending inquiries.
// Inquiries (call summaries, web chat, messages) come from ~/.moasis/inquiries.json, written by an outside adapter.
const fs = require('node:fs');
const path = require('node:path');
const { catalogPath } = require('./app-catalog-core.cjs');

const MAX_BYTES = 2 * 1024 * 1024;
const clean = (value, max = 500) => String(value ?? '').slice(0, max);
const maskPhone = (value) => clean(value, 80).replace(/(\d{2,3})[- ]?(\d{3,4})[- ]?(\d{4})/g, '$1-****-$3');

function readInquiries(env = process.env) {
  const file = path.join(path.dirname(catalogPath(env)), 'inquiries.json');
  try {
    if (!fs.existsSync(file) || fs.statSync(file).size > MAX_BYTES) return { items: [], faqs: [] };
    const data = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    return { items: Array.isArray(data?.items) ? data.items : [], faqs: Array.isArray(data?.faqs) ? data.faqs : [] };
  } catch {
    return { items: [], faqs: [] };
  }
}

// Money, complaints and personal data always go to a person, even when a FAQ matches.
function triage(text, faqs = []) {
  const value = clean(text, 2000);
  if (/환불|결제|해지|불만|신고|법|개인정보|삭제|사람|상담원/.test(value)) return { handoff: true, reply: '' };
  const hit = faqs.find((faq) => Array.isArray(faq?.keywords) && faq.keywords.some((k) => k && value.includes(k)));
  return hit ? { handoff: false, reply: clean(hit.answer) } : { handoff: true, reply: '' };
}

const PATTERN = /^(막힌 ?일|막힌 ?것|작업 ?대기열|대기열|내 ?앱( ?목록)?|문의( ?목록| ?현황)?)( ?(보여 ?줘|알려 ?줘|뭐야|뭐 ?있어|있어))?[?.!]*$/;

// Returns a text answer, or null when the request should go to the AI as before.
function localAnswer(request, { catalog = { apps: [] }, queue = [], inquiries = { items: [], faqs: [] } } = {}) {
  const match = PATTERN.exec(String(request || '').trim());
  if (!match) return null;
  const topic = match[1];
  if (topic.startsWith('막힌')) {
    const blocked = catalog.blocked || [];
    return blocked.length ? `막힌 일 ${blocked.length}개\n${blocked.slice(0, 20).map((b) => `- ${b.app}: ${b.what}${b.nextAction ? ` → ${b.nextAction}` : ''}`).join('\n')}` : '기록된 막힌 일이 없어요.';
  }
  if (topic.includes('대기열')) {
    const open = queue.filter((i) => i.state !== '올림');
    return open.length ? `작업 대기열 ${open.length}개\n${open.slice(0, 20).map((i) => `- ${i.state} · ${i.app} · ${i.channel || i.kind}`).join('\n')}` : '대기 중인 작업이 없어요.';
  }
  if (topic.startsWith('문의')) {
    const open = inquiries.items.filter((i) => i && !i.done);
    return open.length ? `남은 문의 ${open.length}개\n${open.slice(0, 20).map((i) => {
      const t = triage(i.text, inquiries.faqs);
      return `- ${maskPhone(i.from)}: ${maskPhone(i.text).slice(0, 80)} → ${t.handoff ? '직접 답해 주세요' : `답 초안: ${t.reply}`}`;
    }).join('\n')}` : '남은 문의가 없어요.';
  }
  const apps = catalog.apps || [];
  return apps.length ? `내 앱 ${apps.length}개\n${apps.filter((a) => a.visibility !== 'hidden').slice(0, 30).map((a) => `- ${a.name}${a.status ? ` · ${a.status}` : ''}`).join('\n')}` : '앱 목록 파일이 아직 없어요.';
}

module.exports = { readInquiries, triage, maskPhone, localAnswer };

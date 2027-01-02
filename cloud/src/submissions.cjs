'use strict';
// 원서 접수 패킷. 에이전트(ChatGPT, Claude)는 패킷을 만들고 볼 수만 있습니다.
// 승인·거절은 MCP 도구가 아니라 사용자 기기(폰·PC, sync 토큰)의 HTTP 요청으로만 합니다.
// 그래서 에이전트가 스스로 승인할 수 없고, 승인된 패킷만 'submit_application' 명령으로 기기에 넘어갑니다.
// 채용 사이트의 동의·서명·최종 제출은 사용자 몫이라, 사이트 접수는 "열고 붙여넣기" 패킷까지만 만듭니다.
const crypto = require('node:crypto');

const METHODS = ['email', 'site'];
const STATES = ['승인 대기', '승인됨', '거절됨', '접수함', '접수 실패'];
const LIMITS = { to: 254, subject: 200, body: 20000, note: 1000 };
const str = (description, extra = {}) => ({ type: 'string', description, ...extra });
const tool = (name, title, description, properties, required, readOnly) => ({
  name, title, description,
  inputSchema: { type: 'object', properties, ...(required ? { required } : {}), additionalProperties: false },
  annotations: { readOnlyHint: readOnly, destructiveHint: false, openWorldHint: false },
});

const SUBMISSION_TOOLS = [
  tool('prepare_submission', '원서 접수 패킷 만들기',
    '지원 기록 하나의 원서 접수 내용을 만듭니다. 보내지 않습니다: 사용자가 폰에서 승인해야 접수 단계로 넘어갑니다. method="email"이면 받는 주소·제목·본문, "site"면 지원 페이지 주소와 항목별 답변(본문)을 넣으세요. 사용자가 말하지 않은 경력·사실은 지어내지 마세요.',
    {
      applicationId: str('지원 기록 id'),
      method: str('접수 방식', { enum: METHODS }),
      to: str('이메일 접수 받는 주소 (공고에 적힌 주소)'),
      url: str('사이트 접수 페이지 주소 (https)'),
      subject: str('메일 제목'),
      body: str('메일 본문 또는 사이트 항목별 답변'),
      attachments: { type: 'array', items: str('자료실 항목 id'), maxItems: 10, description: '첨부할 자료실 항목 id' },
      note: str('사용자에게 보여줄 확인 메모'),
    }, ['applicationId', 'method', 'body'], false),
  tool('list_submissions', '원서 접수 패킷 보기', '만든 접수 패킷과 상태(승인 대기, 승인됨, 거절됨, 접수함, 접수 실패)를 봅니다.',
    { state: str('이 상태만', { enum: STATES }) }, null, true),
];

const isEmail = (v) => /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]+$/.test(v || '');
const isHttps = (v) => { try { return new URL(v).protocol === 'https:'; } catch { return false; } };
const show = (r) => ({ id: r.id, ...r.data });

function createSubmissionHandlers(store, userId, actor) {
  return {
    prepare_submission({ applicationId, method, to = '', url = '', subject = '', body, attachments = [], note = '' }) {
      const app = store.get(userId, 'application', applicationId);
      if (!app) throw new Error(`id가 ${applicationId}인 지원 기록을 찾지 못했습니다.`);
      if (!METHODS.includes(method)) throw new Error('method는 email 또는 site입니다.');
      if (method === 'email' && !isEmail(to)) throw new Error('이메일 접수에는 받는 주소(to)가 필요합니다.');
      if (method === 'site' && !isHttps(url)) throw new Error('사이트 접수에는 https 주소(url)가 필요합니다.');
      for (const [k, v] of Object.entries({ to, subject, body, note })) if (String(v).length > LIMITS[k]) throw new Error(`${k}가 너무 깁니다(최대 ${LIMITS[k]}자).`);
      if (!String(body).trim()) throw new Error('본문(body)이 비어 있습니다.');
      const files = [];
      for (const id of attachments) {
        const rec = store.get(userId, 'library', id);
        if (!rec) throw new Error(`자료실에 ${id} 항목이 없습니다.`);
        files.push({ id, name: rec.data.name || id });
      }
      const now = new Date().toISOString();
      const id = `sub_${crypto.randomUUID()}`;
      const data = {
        applicationId, company: app.data.company || '', role: app.data.role || '', method,
        to: method === 'email' ? to : '', url: method === 'site' ? url : '', subject, body, attachments: files, note,
        state: '승인 대기', createdBy: actor, createdAt: now, decidedAt: '',
      };
      store.put(userId, 'submission', id, data, actor);
      return { id, ...data, sent: false, next: '사용자가 세콤 폰 화면에서 승인해야 접수 단계로 넘어갑니다.' };
    },
    list_submissions({ state } = {}) {
      const items = store.list(userId, 'submission').map(show).filter((s) => !state || s.state === state);
      return { count: items.length, items };
    },
  };
}

// 사용자 기기에서만 부르는 승인·거절. server.cjs가 sync|all 토큰일 때만 호출합니다.
function decideSubmission(store, userId, id, decision, device = 'phone') {
  if (!['approve', 'reject'].includes(decision)) throw new Error('invalid decision');
  const rec = store.get(userId, 'submission', id);
  if (!rec) return null;
  if (rec.data.state !== '승인 대기') throw Object.assign(new Error(`invalid state: 이미 ${rec.data.state}`), { status: 409 });
  const now = new Date().toISOString();
  const data = { ...rec.data, state: decision === 'approve' ? '승인됨' : '거절됨', decidedAt: now, decidedBy: String(device).slice(0, 80) };
  store.put(userId, 'submission', id, data, String(device).slice(0, 80));
  let commandId = null;
  if (decision === 'approve') {
    const { applicationId, method, to, url, subject, body, attachments } = data;
    commandId = store.enqueueCommand(userId, 'submit_application', { submissionId: id, applicationId, method, to, url, subject, body, attachments }).id;
  }
  return { id, ...data, commandId };
}

module.exports = { SUBMISSION_TOOLS, SUBMISSION_STATES: STATES, createSubmissionHandlers, decideSubmission };

// 폰 승인함 주소(Node 서버와 Cloudflare 워커가 같이 씀). 호출 쪽에서 폰 열쇠를 확인한 뒤에만 부릅니다.
//   GET  /v1/submissions?state=승인 대기
//   POST /v1/submissions/<id>/decision  {"decision":"approve"|"reject"}
//   POST /v1/submissions/<id>/result    {"result":"접수함"|"접수 실패", "note"}  승인된 것을 폰 메일 앱·사이트에서 보낸 뒤 기록
function phoneRoute(store, userId, { method, path, query = {}, body = {}, device = 'phone' }) {
  if (path === '/v1/submissions' && method === 'GET') {
    const items = store.list(userId, 'submission').map(show).filter((x) => !query.state || x.state === query.state);
    return { status: 200, body: { items } };
  }
  const m = String(path).match(/^\/v1\/submissions\/(sub_[\w-]+)\/(decision|result)$/);
  if (!m || method !== 'POST') return { status: 404, body: { error: 'not found' } };
  if (m[2] === 'decision') {
    const r = decideSubmission(store, userId, m[1], body && body.decision, (body && body.device) || device);
    return r ? { status: 200, body: r } : { status: 404, body: { error: 'no submission with that id' } };
  }
  const rec = store.get(userId, 'submission', m[1]);
  if (!rec) return { status: 404, body: { error: 'no submission with that id' } };
  const result = body && body.result;
  if (!['접수함', '접수 실패'].includes(result)) throw new Error('invalid result');
  if (rec.data.state !== '승인됨') throw Object.assign(new Error(`invalid state: ${rec.data.state}`), { status: 409 });
  const data = { ...rec.data, state: result, resultNote: String((body && body.note) || '').slice(0, 500), doneAt: new Date().toISOString() };
  store.put(userId, 'submission', m[1], data, String(device).slice(0, 80));
  if (result === '접수함') {
    const app = store.get(userId, 'application', data.applicationId);
    if (app && ['관심', '검토 중', '지원 준비'].includes(app.data.status)) store.put(userId, 'application', data.applicationId, { ...app.data, status: '지원 완료', appliedAt: app.data.appliedAt || data.doneAt.slice(0, 10) }, String(device).slice(0, 80));
  }
  return { status: 200, body: { id: m[1], ...data } };
}

module.exports.phoneRoute = phoneRoute;

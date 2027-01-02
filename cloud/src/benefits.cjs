'use strict';
// 받을 수 있는 지원 찾기. 목록은 공개 파일을 읽고, 받은 조건은 저장하지 않습니다.
const { rank } = require('./benefits-core.js');

const DATA_URL = 'https://delight0517.github.io/secom-career-desk/benefits-data.json';
const bool = (description) => ({ type: 'boolean', description });
const BENEFIT_TOOLS = [{
  name: 'find_benefits', title: '받을 수 있는 지원 찾기',
  description: '월세·장학금 같은 지원을 마감이 가까운 순서로 알려 줍니다. 조건은 사용자가 직접 말한 것만 넣고 추측하지 마세요. 주소는 받지 않습니다. match=yes 도 소득 같은 확인 조건(check)이 남아 있고, 신청은 사용자가 공식 사이트에서 합니다.',
  inputSchema: { type: 'object', additionalProperties: false, properties: {
    birthYear: { type: 'integer', description: '태어난 해' },
    region: { type: 'string', enum: ['세종', '기타'], description: '사는 지역' },
    housing: { type: 'string', enum: ['월세', '반전세', '전세', '기숙사', '부모 집'], description: '집 형태' },
    student: bool('대학생인가'), apart: bool('부모와 따로 사는가'), noHome: bool('본인 이름의 집이 없는가'),
  } },
  annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
}];

function createBenefitHandlers({ fetchImpl = fetch, url = DATA_URL, now = () => new Date() } = {}) {
  return {
    async find_benefits(profile = {}) {
      const res = await fetchImpl(url, { signal: AbortSignal.timeout(20000) });
      if (!res.ok) throw new Error(`지원 목록을 불러오지 못했습니다 (${res.status}).`);
      const data = await res.json();
      const rows = rank(data.programs, profile, now()).filter((r) => r.group === 'open');
      return {
        updated: data.updated,
        benefits: rows.map(({ program: p, match, days }) => ({ name: p.name, gives: p.gives, match, daysLeft: days, when: p.when, check: p.check, source: p.source, checked: p.checked })),
      };
    },
  };
}

// 이 도구 하나만 여는 작은 MCP. 로그인 없는 공개 주소와 플러그인이 함께 씁니다.
function createBenefitRpc(handlers = createBenefitHandlers()) {
  return async function rpc(message) {
    const { id, method, params = {} } = message && typeof message === 'object' ? message : {};
    if (typeof method !== 'string') return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } };
    if (id === undefined) return null;
    const ok = (result) => ({ jsonrpc: '2.0', id, result });
    const fail = (code, text) => ({ jsonrpc: '2.0', id, error: { code, message: text } });
    if (method === 'initialize') return ok({ protocolVersion: params.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'secom-benefits', version: '0.1.0' } });
    if (method === 'ping') return ok({});
    if (method === 'tools/list') return ok({ tools: BENEFIT_TOOLS });
    if (method !== 'tools/call') return fail(-32601, `Method not found: ${method}`);
    if (params.name !== 'find_benefits') return fail(-32602, `Unknown tool: ${params.name}`);
    const args = params.arguments && typeof params.arguments === 'object' ? params.arguments : {};
    try {
      const value = await handlers.find_benefits(args);
      return ok({ content: [{ type: 'text', text: JSON.stringify(value, null, 2) }], structuredContent: value });
    } catch (error) { return ok({ content: [{ type: 'text', text: error.message }], isError: true }); }
  };
}

module.exports = { BENEFIT_TOOLS, createBenefitHandlers, createBenefitRpc };

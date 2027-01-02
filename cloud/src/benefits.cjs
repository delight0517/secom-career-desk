'use strict';
// "내 혜택"을 대화창에서 찾기. 목록과 조건 계산은 web/benefits-* 를 그대로 쓰고, 알려 준 조건은 저장하지 않습니다.
const { rank } = require('../../web/benefits-core.js');
const data = require('../../web/benefits-data.json');

const bool = (description) => ({ type: 'boolean', description });
const BENEFIT_TOOL = {
  name: 'find_benefits',
  title: '내 혜택 찾기',
  description: '청년·학생 지원 제도를 마감 임박 순으로 보여주고 조건이 맞는지 표시합니다. 사용자가 직접 말한 조건만 넣고, 모르는 항목은 비우세요. 조건은 저장하지 않습니다. 신청은 사용자가 공식 페이지에서 합니다.',
  inputSchema: {
    type: 'object',
    properties: {
      age: { type: 'integer', minimum: 0, maximum: 120, description: '만 나이' },
      region: { type: 'string', description: '사는 시·도. 예: 세종, 서울' },
      housing: { type: 'string', enum: ['월세', '반전세', '전세', '자가', '가족집', '기숙사'] },
      student: bool('대학생·대학원생'), apart: bool('부모와 따로 삶'), noHome: bool('본인 명의 집 없음'),
    },
    additionalProperties: false,
  },
  annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
};

function findBenefits(profile = {}, now = new Date()) {
  return {
    updated: data.updated,
    note: 'match=yes는 적어 준 조건만 맞는다는 뜻입니다. check의 소득 기준 등은 공식 페이지(source)에서 확인하세요.',
    items: rank(data.programs, profile, now).filter((r) => r.group === 'open').map(({ program: p, match, days }) => ({
      name: p.name, gives: p.gives, match, daysLeft: days, when: p.when, check: p.check, source: p.source,
    })),
  };
}

module.exports = { BENEFIT_TOOL, findBenefits };

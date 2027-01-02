'use strict';
// Secom MCP core: tool definitions and the MCP JSON-RPC dispatcher.
// Pure Node (no Electron), so the same file runs inside the app and in the
// standalone stdio launcher. The backend that actually touches Secom data is
// injected: in the app it is the main process; in the launcher it forwards to
// the running app over the loopback HTTP endpoint.

const SERVER_NAME = 'secom-career-desk';
const SERVER_VERSION = '0.1.0';
const PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const STATUSES = ['관심', '검토 중', '지원 준비', '지원 완료', '접수 확인', '면접', '합격', '불합격', '포기', '지원 안 함', '지원 실패'];
const TASK_STATUSES = ['대기', '진행 중', '일시 중지', '완료', '취소'];

const INSTRUCTIONS = [
  '"세콤", "세콤 비서 앱", "Secom", "Secom Career Desk"는 모두 같은 앱입니다. 사용자가 어떤 이름으로 부르든 어느 앱인지 묻거나 링크를 달라고 하지 말고 이 도구를 쓰세요.',
  '세콤(Secom Career Desk)은 사용자의 취업 지원 관리 앱입니다. 이 도구로 지원 기록, 일정, 워크스페이스, 프로필, 작업 큐, 자료실을 읽고 다룰 수 있습니다.',
  '삭제 도구는 없습니다. 메일은 절대 직접 보내지 않습니다: open_mail_draft_for_review는 세콤 화면에 초안을 띄울 뿐이고, 보내기는 사용자가 앱에서 직접 누릅니다.',
  '지원 기록을 바꾸기 전에 get_application으로 현재 값을 확인하고, 사용자가 말하지 않은 경력·사실은 지어내지 마세요.',
].join('\n');

const str = (description, extra = {}) => ({ type: 'string', description, ...extra });
const DATE = { type: 'string', pattern: '^(\\d{4}-\\d{2}-\\d{2})?$', description: 'YYYY-MM-DD, 비우려면 빈 문자열' };

const TOOLS = [
  {
    name: 'create_youtube_storyboard',
    title: '유튜브 창작자 콘티 만들기',
    description: '주제, 지역, 결과물과 피드백으로 한영 대본과 촬영표 초안을 만듭니다. 실제 장소와 가격은 확인해야 합니다.',
    inputSchema: { type: 'object', properties: {
      topic: str('영상 주제'), place: str('지역'), payoff: str('마지막 결과물'),
      mode: str('콘티 유형', { enum: ['game', 'food', 'life'] }),
      feedback: str('이번 기획에 반영할 피드백, 최대 1000자')
    }, required: ['topic', 'place'], additionalProperties: false },
    annotations: { readOnlyHint: true }
  },
  {
    name: 'secom_status',
    title: '세콤 상태',
    description: '세콤 앱이 켜져 있는지, 지원 기록·작업·자료 개수와 상태별 요약을 돌려줍니다. 처음에 한 번 불러 연결을 확인하세요.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'list_applications',
    title: '지원 기록 목록',
    description: '지원 보드의 공고/지원 기록을 찾습니다. 상태, 검색어(회사·직무·메모), 워크스페이스로 거를 수 있습니다.',
    inputSchema: {
      type: 'object',
      properties: {
        status: str('상태로 거르기', { enum: STATUSES }),
        query: str('회사, 직무, 분야, 메모에서 찾을 말'),
        workspaceId: str('워크스페이스 id'),
        limit: { type: 'integer', minimum: 1, maximum: 200, default: 50 },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'get_application',
    title: '지원 기록 보기',
    description: '지원 기록 하나의 모든 항목을 돌려줍니다.',
    inputSchema: { type: 'object', properties: { id: str('지원 기록 id') }, required: ['id'], additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'upsert_application',
    title: '지원 기록 추가·수정',
    description: 'id가 없으면 새 지원 기록을 만들고(company, role 필수), id가 있으면 준 항목만 바꿉니다. 화면과 저장소가 함께 갱신됩니다. 삭제는 할 수 없습니다.',
    inputSchema: {
      type: 'object',
      properties: {
        id: str('수정할 기록 id. 새로 만들 때는 빼세요.'),
        company: str('회사'),
        role: str('직무'),
        genre: str('분야(예: 게임 기획)'),
        status: str('지원 상태', { enum: STATUSES }),
        location: str('근무지'),
        employment: str('고용 형태'),
        deadline: { ...DATE, description: '마감일 YYYY-MM-DD' },
        followup: { ...DATE, description: '다음 확인일 YYYY-MM-DD' },
        url: str('공고 주소(https)'),
        drive: str('관련 Drive 링크'),
        notes: str('메모(전체를 이 값으로 바꿉니다)'),
        appendNote: str('메모 끝에 날짜와 함께 덧붙일 한 줄'),
        nextAction: str('다음 할 일'),
        workspaceId: str('워크스페이스 id'),
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  },
  {
    name: 'list_schedule',
    title: '다가오는 일정',
    description: '마감일과 다음 확인일을 날짜순으로 돌려줍니다. 지난 일정은 overdue로 표시합니다.',
    inputSchema: {
      type: 'object',
      properties: {
        days: { type: 'integer', minimum: 1, maximum: 365, default: 30, description: '오늘부터 며칠 앞까지' },
        includeOverdue: { type: 'boolean', default: true },
        includeClosed: { type: 'boolean', default: false, description: '합격·불합격·포기 등 끝난 기록도 포함' },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'list_workspaces',
    title: '워크스페이스 목록',
    description: '취업 워크스페이스(분야별 묶음)와 각 지원 기록 수를 돌려줍니다.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'get_profile',
    title: '취업 프로필 보기',
    description: '세콤에 저장된 "내 취업 방향 · Secom 기억" 프로필 글을 돌려줍니다.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'append_profile_note',
    title: '프로필에 메모 덧붙이기',
    description: '프로필 끝에 날짜와 함께 한 단락을 덧붙입니다. 기존 내용은 지우거나 바꾸지 않습니다. 사용자가 직접 확인한 사실만 적으세요.',
    inputSchema: { type: 'object', properties: { text: str('덧붙일 내용(최대 1000자)') }, required: ['text'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false },
  },
  {
    name: 'list_tasks',
    title: '작업 큐 보기',
    description: '세콤 "내 작업 큐"의 작업들을 돌려줍니다.',
    inputSchema: { type: 'object', properties: { status: str('상태로 거르기', { enum: TASK_STATUSES }) }, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'add_task',
    title: '작업 추가',
    description: '작업 큐에 새 작업을 대기 상태로 넣습니다.',
    inputSchema: {
      type: 'object',
      properties: { title: str('작업 이름(최대 180자)'), type: str('작업 종류', { default: '문서 작업' }), note: str('작업 기록 한 줄') },
      required: ['title'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
  },
  {
    name: 'update_task',
    title: '작업 상태 바꾸기',
    description: '작업의 상태를 바꾸거나 작업 기록을 남깁니다.',
    inputSchema: {
      type: 'object',
      properties: { id: str('작업 id'), status: str('새 상태', { enum: TASK_STATUSES }), note: str('작업 기록 한 줄') },
      required: ['id'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
  },
  {
    name: 'list_library',
    title: '자료실 목록',
    description: '세콤 커리어 자료실(이력서, 포트폴리오, 강의 자료 등) 목록을 돌려줍니다.',
    inputSchema: {
      type: 'object',
      properties: { category: str('분류 id(예: resume, game_design)'), query: str('제목·요약·태그에서 찾을 말'), limit: { type: 'integer', minimum: 1, maximum: 300, default: 100 } },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'read_library_item',
    title: '자료 미리보기 읽기',
    description: '자료실 파일에서 뽑아 둔 본문 미리보기를 돌려줍니다. 연락처 등 민감한 값은 가려집니다.',
    inputSchema: { type: 'object', properties: { id: str('자료 id'), maxChars: { type: 'integer', minimum: 200, maximum: 50000, default: 12000 } }, required: ['id'], additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'save_library_document',
    title: '자료실에 문서 저장',
    description: '새 Markdown 문서를 자료실의 "Claude에서 받은 자료" 폴더에 저장하고 자료 목록에 올립니다. 같은 이름이 있으면 덮어쓰지 않고 이름을 바꿔 저장합니다.',
    inputSchema: {
      type: 'object',
      properties: { name: str('파일 이름(확장자 없이, 최대 80자)'), content: str('문서 내용(Markdown, 최대 200,000자)'), category: str('분류 id. 비우면 제목으로 자동 분류') },
      required: ['name', 'content'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
  },
  {
    name: 'open_mail_draft_for_review',
    title: '메일 초안을 세콤 검토 화면에 띄우기',
    description: '세콤 채팅 옆 검토 영역에 메일 작성 화면을 채워서 띄웁니다. 메일은 보내지 않습니다. 사용자가 세콤에서 내용을 확인하고 "초안 저장"과 "보내기"를 직접 눌러야 나갑니다.',
    inputSchema: {
      type: 'object',
      properties: { to: str('받는 사람 이메일 한 명'), subject: str('제목'), text: str('본문'), applicationId: str('관련 지원 기록 id(선택)') },
      required: ['to', 'subject', 'text'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  },
];

const TOOL_NAMES = new Set(TOOLS.map(tool => tool.name));

class ToolInputError extends Error {}

function checkArgs(tool, args) {
  if (args === undefined || args === null) args = {};
  if (typeof args !== 'object' || Array.isArray(args)) throw new ToolInputError('arguments must be an object');
  const schema = tool.inputSchema;
  for (const key of schema.required || []) if (args[key] === undefined || args[key] === '') throw new ToolInputError(`${key} 값이 필요합니다.`);
  for (const [key, value] of Object.entries(args)) {
    const spec = schema.properties[key];
    if (!spec) throw new ToolInputError(`알 수 없는 항목: ${key}`);
    if (value === undefined || value === null) continue;
    if (spec.type === 'string') {
      if (typeof value !== 'string') throw new ToolInputError(`${key}는 문자열이어야 합니다.`);
      if (spec.enum && value !== '' && !spec.enum.includes(value)) throw new ToolInputError(`${key}는 다음 중 하나여야 합니다: ${spec.enum.join(', ')}`);
      if (spec.pattern && !new RegExp(spec.pattern).test(value)) throw new ToolInputError(`${key} 형식이 맞지 않습니다(${spec.description}).`);
    } else if (spec.type === 'integer') {
      if (!Number.isInteger(value)) throw new ToolInputError(`${key}는 정수여야 합니다.`);
      if (spec.minimum !== undefined && value < spec.minimum) throw new ToolInputError(`${key}는 ${spec.minimum} 이상이어야 합니다.`);
      if (spec.maximum !== undefined && value > spec.maximum) throw new ToolInputError(`${key}는 ${spec.maximum} 이하여야 합니다.`);
    } else if (spec.type === 'boolean' && typeof value !== 'boolean') throw new ToolInputError(`${key}는 true/false여야 합니다.`);
  }
  return args;
}

function toolResult(value) {
  const structured = value && typeof value === 'object' && !Array.isArray(value) ? value : { result: value };
  return { content: [{ type: 'text', text: JSON.stringify(structured, null, 2) }], structuredContent: structured };
}
function toolError(message) {
  return { content: [{ type: 'text', text: String(message || '알 수 없는 오류') }], isError: true };
}

const rpcResult = (id, result) => ({ jsonrpc: '2.0', id, result });
const rpcError = (id, code, message) => ({ jsonrpc: '2.0', id: id === undefined ? null : id, error: { code, message } });

// backend.callTool(name, args) -> Promise<object>; throw to report a tool error.
function createMcpDispatcher(backend) {
  async function handleOne(message) {
    if (!message || typeof message !== 'object' || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
      if (message && typeof message === 'object' && ('result' in message || 'error' in message)) return null; // client response; nothing to do
      return rpcError(message && message.id, -32600, 'Invalid Request');
    }
    const isNotification = !('id' in message);
    const { id, method } = message;
    const params = message.params || {};
    if (isNotification) return null;
    try {
      if (method === 'initialize') {
        const requested = String(params.protocolVersion || '');
        return rpcResult(id, {
          protocolVersion: PROTOCOL_VERSIONS.includes(requested) ? requested : PROTOCOL_VERSIONS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: SERVER_NAME, title: '세콤 커리어 데스크', version: SERVER_VERSION },
          instructions: INSTRUCTIONS,
        });
      }
      if (method === 'ping') return rpcResult(id, {});
      if (method === 'tools/list') return rpcResult(id, { tools: TOOLS });
      if (method === 'resources/list') return rpcResult(id, { resources: [] });
      if (method === 'prompts/list') return rpcResult(id, { prompts: [] });
      if (method === 'tools/call') {
        const name = String(params.name || '');
        const tool = TOOLS.find(item => item.name === name);
        if (!tool) return rpcError(id, -32602, `Unknown tool: ${name}`);
        let args;
        try { args = checkArgs(tool, params.arguments); }
        catch (error) { return rpcResult(id, toolError(error.message)); }
        try { return rpcResult(id, toolResult(await backend.callTool(name, args))); }
        catch (error) { return rpcResult(id, toolError(error && error.message)); }
      }
      return rpcError(id, -32601, `Method not found: ${method}`);
    } catch (error) {
      return rpcError(id, -32603, (error && error.message) || 'Internal error');
    }
  }
  async function handle(payload) {
    if (Array.isArray(payload)) {
      if (!payload.length) return rpcError(null, -32600, 'Invalid Request');
      const replies = (await Promise.all(payload.map(handleOne))).filter(Boolean);
      return replies.length ? replies : null;
    }
    return handleOne(payload);
  }
  return { handle };
}

module.exports = { SERVER_NAME, SERVER_VERSION, PROTOCOL_VERSIONS, STATUSES, TASK_STATUSES, TOOLS, TOOL_NAMES, INSTRUCTIONS, createMcpDispatcher, checkArgs, toolResult, toolError };

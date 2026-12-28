'use strict';
// Read-only connectivity check for the Secom Cloud JSON MCP endpoint.

function parseEndpoint(value) {
  let url;
  try { url = new URL(value); } catch { throw new Error('MCP 주소 형식이 올바르지 않습니다.'); }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const loopback = host === '127.0.0.1' || host === '::1' || host === 'localhost';
  if (url.username || url.password || url.search || url.hash ||
      !['http:', 'https:'].includes(url.protocol) || (url.protocol === 'http:' && !loopback)) {
    throw new Error('인증정보 없는 HTTPS 주소 또는 로컬 HTTP 주소가 필요합니다.');
  }
  if (/^\/mcp\/sck_/.test(url.pathname)) throw new Error('주소에 토큰을 넣지 마세요.');
  return url;
}

async function checkConnection({ endpoint, token, fetchImpl = fetch }) {
  const url = parseEndpoint(endpoint);
  if (typeof token !== 'string' || !/^sck_[A-Za-z0-9_-]+$/.test(token)) {
    throw new Error('SECOM_MCP_TOKEN에 MCP 전용 토큰을 설정하세요.');
  }
  let session;
  let protocol = '2025-06-18';
  async function request(method, params, id) {
    const headers = {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      authorization: 'Bearer ' + token,
      'mcp-protocol-version': protocol,
    };
    if (session) headers['mcp-session-id'] = session;
    const payload = { jsonrpc: '2.0', method };
    if (params !== undefined) payload.params = params;
    if (id !== undefined) payload.id = id;
    let res;
    try {
      res = await fetchImpl(url, {
        method: 'POST', headers, body: JSON.stringify(payload),
        redirect: 'error', signal: AbortSignal.timeout(8000),
      });
    } catch { throw new Error('MCP 서버에 접속하지 못했습니다. 주소와 네트워크를 확인하세요.'); }
    if (!res.ok) throw new Error('MCP 요청 실패 (HTTP ' + res.status + '). 주소와 토큰 권한을 확인하세요.');
    if (method === 'initialize') session = res.headers.get('mcp-session-id');
    if (id === undefined) return;
    let body;
    try { body = await res.json(); } catch { throw new Error('서버가 JSON MCP 응답을 반환하지 않았습니다.'); }
    if (body.jsonrpc !== '2.0' || body.id !== id || body.error || !body.result) {
      throw new Error('유효한 MCP 응답을 받지 못했습니다.');
    }
    return body.result;
  }
  const init = await request('initialize', {
    protocolVersion: protocol, capabilities: {}, clientInfo: { name: 'secom-connection-check', version: '1.0.0' },
  }, 1);
  if (!['2025-06-18', '2025-03-26', '2024-11-05'].includes(init.protocolVersion)) {
    throw new Error('지원하지 않는 MCP 프로토콜 버전입니다.');
  }
  protocol = init.protocolVersion;
  await request('notifications/initialized');
  const list = await request('tools/list', {}, 2);
  const tools = Array.isArray(list.tools) ? list.tools : [];
  const status = tools.find(t => t.name === 'secom_status');
  if (!status || status.annotations?.readOnlyHint !== true) {
    throw new Error('읽기 전용 secom_status 도구를 찾지 못했습니다.');
  }
  const result = await request('tools/call', { name: 'secom_status', arguments: {} }, 3);
  if (result.isError || !Array.isArray(result.content)) throw new Error('세콤 상태 조회에 실패했습니다.');
  // Never return application data, credentials, or server-provided messages.
  return { connected: true, toolCount: tools.length, protocol };
}

if (require.main === module) {
  checkConnection({
    endpoint: process.env.SECOM_MCP_URL || 'http://127.0.0.1:8787/mcp',
    token: process.env.SECOM_MCP_TOKEN,
  }).then(result => {
    console.log('연결 성공 · 도구 ' + result.toolCount + '개 · MCP ' + result.protocol);
  }).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { parseEndpoint, checkConnection };

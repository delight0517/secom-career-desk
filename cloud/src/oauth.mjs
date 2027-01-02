// 혼자 쓰는 세콤의 로그인(OAuth 2.1 + PKCE). ChatGPT·claude.ai처럼 토큰을 직접 못 넣는 곳에서 씁니다.
// 저장하는 계정은 없습니다: 로그인 화면에 SECOM_KEY를 넣으면, 그 열쇠로 서명한 토큰을 줍니다.
// SECOM_KEY를 바꾸면 지금까지 준 토큰이 모두 끊깁니다.
import { identify } from './users.mjs';
const HOSTS = ['chatgpt.com', 'chat.openai.com', 'claude.ai', 'claude.com'];
const LOOPBACK = ['localhost', '127.0.0.1', '[::1]'];
const CODE_SEC = 300;
const ACCESS_SEC = 3600;
const REFRESH_SEC = 90 * 86400;

const enc = new TextEncoder();
const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (text) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const now = () => Math.floor(Date.now() / 1000);
const hmacKey = (secret) => crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
const sha = async (v) => b64(await crypto.subtle.digest('SHA-256', enc.encode(v)));

async function sign(env, data) {
  const body = b64(enc.encode(JSON.stringify(data)));
  return `${body}.${b64(await crypto.subtle.sign('HMAC', await hmacKey(env.SECOM_KEY), enc.encode(body)))}`;
}
export async function open(env, token, type) {
  try {
    const [body, mac, extra] = String(token || '').split('.');
    if (!body || !mac || extra !== undefined) return null;
    if (!await crypto.subtle.verify('HMAC', await hmacKey(env.SECOM_KEY), unb64(mac), enc.encode(body))) return null;
    const data = JSON.parse(new TextDecoder().decode(unb64(body)));
    return data.t === type && (!data.exp || data.exp > now()) ? data : null;
  } catch { return null; }
}

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
});
const fail = (error, description, status = 400) => json({ error, error_description: description }, status);

function allowedRedirect(env, uri) {
  let u; try { u = new URL(uri); } catch { return false; }
  if (u.hash || u.username || u.password) return false;
  if (LOOPBACK.includes(u.hostname)) return u.protocol === 'http:';
  const extra = String(env.SECOM_REDIRECT_HOSTS || '').split(',').map((h) => h.trim()).filter(Boolean);
  return u.protocol === 'https:' && [...HOSTS, ...extra].includes(u.hostname);
}

const escape = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const FIELDS = ['response_type', 'client_id', 'redirect_uri', 'state', 'code_challenge', 'code_challenge_method', 'resource', 'scope'];

function loginPage(params, wrong, signup) {
  const hidden = FIELDS.filter((f) => params.get(f) !== null).map((f) => `<input type="hidden" name="${f}" value="${escape(params.get(f))}">`).join('');
  const html = `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>세콤 연결</title>
<style>body{font-family:system-ui;max-width:24rem;margin:3rem auto;padding:0 1rem}input[type=password],button{width:100%;box-sizing:border-box;padding:.8rem;font-size:1rem;margin-top:.5rem}</style>
<h1>세콤 연결</h1><p><b>${escape(new URL(params.get('redirect_uri')).host)}</b> 에서 세콤 자료를 읽고 쓰려고 해요.</p>
<p>내가 방금 연결을 누른 게 아니면 이 창을 닫으세요.</p>${wrong ? '<p style="color:#b00">열쇠가 맞지 않아요.</p>' : ''}
${signup ? '<p>열쇠가 없으면 <a href="/signup" target="_blank" rel="noopener">새로 만들기</a></p>' : ''}
<form method="post" action="/oauth/authorize">${hidden}<label>세콤 열쇠<input type="password" name="secom_key" required autocomplete="off"></label><button>연결하기</button></form>`;
  return new Response(html, { status: wrong ? 401 : 200, headers: {
    'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer',
    'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'", 'x-frame-options': 'DENY',
  } });
}

// 처리한 요청이면 Response, 아니면 null. useOnce(id)는 로그인 코드를 한 번만 쓰게 합니다.
export async function handleOAuth(request, env, useOnce) {
  const url = new URL(request.url);
  const { pathname, origin } = url;
  const resource = `${origin}/mcp`;
  if (pathname === '/.well-known/oauth-protected-resource' || pathname === '/.well-known/oauth-protected-resource/mcp') {
    return json({ resource, authorization_servers: [origin], bearer_methods_supported: ['header'] });
  }
  if (pathname === '/.well-known/oauth-authorization-server') {
    return json({
      issuer: origin, authorization_endpoint: `${origin}/oauth/authorize`, token_endpoint: `${origin}/oauth/token`, registration_endpoint: `${origin}/oauth/register`,
      response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none'], authorization_response_iss_parameter_supported: true,
    });
  }
  if (!pathname.startsWith('/oauth/')) return null;
  const method = request.method;
  const text = method === 'POST' ? await request.text() : '';
  if (text.length > 16384) return fail('invalid_request', 'body too large', 413);

  if (pathname === '/oauth/register' && method === 'POST') {
    let body; try { body = JSON.parse(text); } catch { return fail('invalid_client_metadata', 'invalid JSON'); }
    const uris = Array.isArray(body?.redirect_uris) ? body.redirect_uris.slice(0, 10) : [];
    if (!uris.length || !uris.every((u) => allowedRedirect(env, u))) return fail('invalid_redirect_uri', 'redirect_uri is not allowed');
    return json({ client_id: await sign(env, { t: 'client', uris }), redirect_uris: uris, token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] }, 201);
  }

  if (pathname === '/oauth/authorize' && (method === 'GET' || method === 'POST')) {
    const params = method === 'GET' ? url.searchParams : new URLSearchParams(text);
    const client = await open(env, params.get('client_id'), 'client');
    const redirect = params.get('redirect_uri');
    // 주소가 확인되기 전에는 그쪽으로 되돌려 보내지 않습니다.
    if (!client || !client.uris.includes(redirect) || !allowedRedirect(env, redirect)) return fail('invalid_request', 'unknown client or redirect_uri');
    if (params.get('response_type') !== 'code' || params.get('code_challenge_method') !== 'S256' || !params.get('code_challenge')) return fail('invalid_request', 'PKCE S256 authorization code is required');
    if (params.get('resource') && params.get('resource').replace(/\/$/, '') !== resource) return fail('invalid_target', 'unknown resource');
    if (method === 'GET') return loginPage(params, false, Boolean(env.SECOM_USER_SECRET && env.SECOM_SIGNUP));
    const who = await identify(env, params.get('secom_key') || '');
    if (!who) return loginPage(params, true, Boolean(env.SECOM_USER_SECRET && env.SECOM_SIGNUP));
    const back = new URL(redirect);
    back.searchParams.set('code', await sign(env, { t: 'code', u: who, id: crypto.randomUUID(), c: await sha(params.get('client_id')), r: redirect, p: params.get('code_challenge'), exp: now() + CODE_SEC }));
    if (params.get('state') !== null) back.searchParams.set('state', params.get('state'));
    back.searchParams.set('iss', origin);
    return new Response(null, { status: 302, headers: { location: back.href, 'cache-control': 'no-store' } });
  }

  if (pathname === '/oauth/token' && method === 'POST') {
    const params = new URLSearchParams(text);
    const clientId = params.get('client_id');
    if (!await open(env, clientId, 'client')) return fail('invalid_client', 'unknown client', 401);
    const client = await sha(clientId);
    let who;
    if (params.get('grant_type') === 'authorization_code') {
      const code = await open(env, params.get('code'), 'code');
      if (!code || code.c !== client || code.r !== params.get('redirect_uri')
        || code.p !== await sha(params.get('code_verifier') || '') || !await useOnce(code.id, code.exp)) return fail('invalid_grant', 'code is not valid');
      who = code.u;
    } else if (params.get('grant_type') === 'refresh_token') {
      const refresh = await open(env, params.get('refresh_token'), 'refresh');
      if (!refresh || refresh.c !== client) return fail('invalid_grant', 'refresh token is not valid');
      who = refresh.u;
    } else return fail('unsupported_grant_type', 'unsupported grant_type');
    return json({
      token_type: 'Bearer', expires_in: ACCESS_SEC,
      access_token: await sign(env, { t: 'access', u: who, aud: resource, exp: now() + ACCESS_SEC }),
      refresh_token: await sign(env, { t: 'refresh', u: who, c: client, exp: now() + REFRESH_SEC }),
    });
  }
  return json({ error: 'not found' }, 404);
}

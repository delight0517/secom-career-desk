// Secom channel service: Cloudflare Worker + D1. Video bytes go straight from the
// browser to YouTube; this server only opens the upload session.
import { seal, open, signSession, readSession } from './crypto.mjs';
import { buildUpload, LIMITS } from './upload-rules.mjs';
import { listComments, postReply, listVideos, editVideo } from './channel.mjs';
import { page, privacy } from './pages.mjs';

const SCOPES = 'openid email https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.force-ssl';
const SESSION_MS = 30 * 24 * 3600 * 1000;

const SECURITY = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cache-control': 'no-store' };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...SECURITY, 'content-type': 'application/json; charset=utf-8' } });
const html = (body) => new Response(body, { headers: { ...SECURITY, 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self' https://www.googleapis.com; frame-ancestors 'none'; base-uri 'none'" } });
const cookie = (name, value, seconds) => `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${seconds}`;
const readCookie = (request, name) => (request.headers.get('cookie') || '').split(/;\s*/).find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1);
const redirect = (location, cookies = []) => {
  const headers = new Headers({ ...SECURITY, location });
  for (const c of cookies) headers.append('set-cookie', c);
  return new Response(null, { status: 302, headers });
};

async function googleToken(env, fetcher, params) {
  const res = await fetcher('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, ...params }).toString(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error('google token'), { status: data.error === 'invalid_grant' ? 401 : 502 });
  return data;
}

async function signedIn(request, env, now) {
  const id = await readSession(env.APP_SECRET, readCookie(request, 'sid'), now);
  return id ? env.DB.prepare('SELECT id, email, refresh_token FROM users WHERE id = ?').bind(id).first() : null;
}

// Count first (one atomic statement) so parallel requests cannot pass the limits.
async function take(env, now, userId, kind) {
  // YouTube resets quotas at Pacific midnight.
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(now);
  const [perUser, total] = LIMITS[kind];
  return env.DB.prepare(`INSERT INTO usage (day, user_id, kind, n)
      SELECT ?1, ?2, ?3, 1 WHERE (SELECT COALESCE(SUM(n), 0) FROM usage WHERE day = ?1 AND kind = ?3) < ?5
      ON CONFLICT(day, user_id, kind) DO UPDATE SET n = n + 1 WHERE n < ?4
      RETURNING n`).bind(day, userId, kind, perUser, total).first();
}

async function accessToken(env, fetcher, user) {
  try {
    return (await googleToken(env, fetcher, { grant_type: 'refresh_token', refresh_token: await open(env.APP_SECRET, user.id, user.refresh_token) })).access_token;
  } catch (error) {
    throw Object.assign(new Error(error.status === 401 ? '유튜브 연결이 끝났어요. 다시 로그인해 주세요.' : '구글에 연결하지 못했어요.'), { status: error.status === 401 ? 401 : 502, shown: true });
  }
}

export async function handle(request, env, { fetcher = fetch, now = Date.now() } = {}) {
  const url = new URL(request.url);
  const path = url.pathname;
  const redirectUri = `${url.origin}/auth/callback`;
  if (!env.APP_SECRET || env.APP_SECRET.length < 32) return json({ error: '서버 설정이 끝나지 않았어요.' }, 503);

  if (request.method === 'GET' && path === '/') return html(page);
  if (request.method === 'GET' && path === '/privacy') return html(privacy);

  if (request.method === 'GET' && path === '/auth/start') {
    const state = crypto.randomUUID();
    const auth = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    auth.search = new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, redirect_uri: redirectUri, response_type: 'code', scope: SCOPES, access_type: 'offline', prompt: 'consent', state }).toString();
    return redirect(auth.toString(), [cookie('oauth_state', state, 600)]);
  }

  if (request.method === 'GET' && path === '/auth/callback') {
    const state = url.searchParams.get('state');
    const code = url.searchParams.get('code');
    if (!code || !state || state !== readCookie(request, 'oauth_state')) return redirect('/?error=login');
    const tokens = await googleToken(env, fetcher, { grant_type: 'authorization_code', code, redirect_uri: redirectUri });
    if (!tokens.refresh_token || !['youtube.upload', 'youtube.force-ssl'].every((s) => String(tokens.scope || '').includes(s))) return redirect('/?error=scope');
    // id_token came directly from Google's token endpoint over TLS, so reading its payload is enough.
    const claims = JSON.parse(atob(tokens.id_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    await env.DB.prepare('INSERT INTO users (id, email, refresh_token, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET email = excluded.email, refresh_token = excluded.refresh_token')
      .bind(claims.sub, claims.email, await seal(env.APP_SECRET, claims.sub, tokens.refresh_token), new Date(now).toISOString()).run();
    return redirect('/', [cookie('sid', await signSession(env.APP_SECRET, claims.sub, now + SESSION_MS), SESSION_MS / 1000), cookie('oauth_state', '', 0)]);
  }

  if (!path.startsWith('/api/')) return json({ error: '없는 주소예요.' }, 404);
  if (request.method !== 'GET' && request.headers.get('origin') !== url.origin) return json({ error: '허용되지 않은 요청이에요.' }, 403);
  const user = await signedIn(request, env, now);
  if (!user) return json({ error: '로그인이 필요해요.' }, 401);

  if (path === '/api/me' && request.method === 'GET') return json({ email: user.email });

  if (path === '/api/disconnect' && request.method === 'POST') {
    const token = await open(env.APP_SECRET, user.id, user.refresh_token);
    await fetcher('https://oauth2.googleapis.com/revoke', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token }).toString() }).catch(() => {});
    await env.DB.prepare('DELETE FROM usage WHERE user_id = ?').bind(user.id).run();
    await env.DB.prepare('DELETE FROM users WHERE id = ?').bind(user.id).run();
    const res = json({ ok: true });
    res.headers.append('set-cookie', cookie('sid', '', 0));
    return res;
  }

  if (path === '/api/uploads' && request.method === 'POST') {
    let upload;
    try { upload = buildUpload(await request.json(), now); }
    catch (error) { return json({ error: error.status ? error.message : '요청을 읽지 못했어요.' }, 400); }
    if (!(await take(env, now, user.id, 'upload'))) return json({ error: `오늘 올릴 수 있는 수를 다 썼어요 (한 사람 ${LIMITS.upload[0]}개).` }, 429);
    let access;
    try { access = await accessToken(env, fetcher, user); }
    catch (error) { return json({ error: error.message }, error.status); }
    const res = await fetcher('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
      method: 'POST',
      headers: { authorization: `Bearer ${access}`, 'content-type': 'application/json; charset=utf-8', 'x-upload-content-length': String(upload.size), 'x-upload-content-type': upload.type, origin: url.origin },
      body: JSON.stringify(upload.body),
    });
    const uploadUrl = res.headers.get('location');
    if (!res.ok || !uploadUrl) return json({ error: '유튜브가 업로드를 받지 않았어요. 채널이 있는 계정인지 확인해 주세요.' }, 502);
    return json({ uploadUrl });
  }

  const route = {
    'GET /api/comments': ['read', listComments],
    'GET /api/videos': ['read', listVideos],
    'POST /api/replies': ['reply', postReply],
    'POST /api/videos': ['edit', editVideo],
  }[`${request.method} ${path}`];
  if (!route) return json({ error: '없는 주소예요.' }, 404);
  const [kind, action] = route;
  try {
    const input = request.method === 'POST' ? await request.json().catch(() => null) : null;
    const run = action.prepare(input); // refuses bad input before anything is counted or sent
    if (!(await take(env, now, user.id, kind))) return json({ error: '오늘 쓸 수 있는 횟수를 다 썼어요.' }, 429);
    const access = await accessToken(env, fetcher, user);
    return json(await run(async (resource, params, init = {}) => {
      const target = new URL(`https://www.googleapis.com/youtube/v3/${resource}`);
      target.search = new URLSearchParams(params).toString();
      const res = await fetcher(target.toString(), { ...init, headers: { authorization: `Bearer ${access}`, 'content-type': 'application/json; charset=utf-8' } });
      if (!res.ok) throw Object.assign(new Error('유튜브가 요청을 받지 않았어요.'), { status: 502, shown: true });
      return res.json();
    }));
  } catch (error) {
    if (!error.shown) throw error;
    return json({ error: error.message }, error.status);
  }
}

export default {
  fetch: (request, env) => handle(request, env).catch(() => json({ error: '서버에서 문제가 생겼어요.' }, 500)),
};

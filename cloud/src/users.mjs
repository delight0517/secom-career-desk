// 다른 사람도 쓰는 세콤: 사람마다 열쇠 하나, 자료 저장소(Durable Object) 하나.
// 계정 목록을 따로 두지 않습니다. 열쇠는 SECOM_USER_SECRET으로 서명돼 있어 그 값만으로 확인합니다.
//   SECOM_USER_SECRET  없으면 주인 혼자 쓰는 서버입니다. 바꾸면 모든 사용자 열쇠가 끊깁니다.
//   SECOM_SIGNUP       가입 초대 코드. 'open'이면 누구나, 없으면 새 가입을 받지 않습니다.
const enc = new TextEncoder();
const hex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
const digest = async (v) => hex(await crypto.subtle.digest('SHA-256', enc.encode(v)));
const mac = async (env, uid) => hex(await crypto.subtle.sign('HMAC',
  await crypto.subtle.importKey('raw', enc.encode(env.SECOM_USER_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']),
  enc.encode(uid)));
const multi = (env) => String(env.SECOM_USER_SECRET || '').length >= 32;

// 열쇠의 주인: 'owner' | 사용자 id | null
export async function identify(env, key) {
  const given = String(key || '');
  if (given && await digest(given) === await digest(env.SECOM_KEY)) return 'owner';
  const m = multi(env) && given.match(/^secom_([0-9a-f]{32})_([0-9a-f]{64})$/);
  return m && await digest(m[2]) === await digest(await mac(env, m[1])) ? m[1] : null;
}
export async function newUserKey(env) {
  const uid = hex(crypto.getRandomValues(new Uint8Array(16)));
  return `secom_${uid}_${await mac(env, uid)}`;
}

const page = (title, body, status = 200) => new Response(`<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>body{font-family:system-ui;max-width:26rem;margin:3rem auto;padding:0 1rem}input,button{width:100%;box-sizing:border-box;padding:.8rem;font-size:1rem;margin-top:.5rem}code{display:block;word-break:break-all;background:#eee;padding:.8rem}</style>
<h1>${title}</h1>${body}`, { status, headers: {
  'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer',
  'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'", 'x-frame-options': 'DENY',
} });

const NOTICE = '<p>이 서버는 개인이 운영합니다. 여기에 넣은 지원 기록·근무 기록은 이 서버(Cloudflare)에 저장되고, 운영자는 서버를 관리할 수 있습니다. 주민번호·계좌번호·비밀번호는 넣지 마세요. <a href="/account/delete">내 자료는 언제든 지울 수 있습니다.</a></p>';
const signupForm = (env, error = '') => `${NOTICE}${error && `<p style="color:#b00">${error}</p>`}<form method="post" action="/signup">${env.SECOM_SIGNUP === 'open' ? '' : '<label>초대 코드<input name="invite" required autocomplete="off"></label>'}<button>내 열쇠 만들기</button></form>`;
const deleteForm = (error = '') => `<p>내 열쇠로 저장한 자료를 모두 지우고 열쇠를 못 쓰게 합니다. 되돌릴 수 없습니다.</p>${error && `<p style="color:#b00">${error}</p>`}<form method="post" action="/account/delete"><label>내 세콤 열쇠<input type="password" name="secom_key" required autocomplete="off"></label><button>내 자료 모두 지우기</button></form>`;

// /signup, /account/delete 를 처리하면 Response, 아니면 null.
export async function handleUsers(request, env, dataFor) {
  const { pathname } = new URL(request.url);
  if (pathname !== '/signup' && pathname !== '/account/delete') return null;
  if (!multi(env)) return page('세콤', '<p>이 서버는 새 사용자를 받지 않습니다.</p>', 404);
  const post = request.method === 'POST';
  if (!post && request.method !== 'GET') return page('세콤', '<p>지원하지 않는 요청입니다.</p>', 405);
  const text = post ? await request.text() : '';
  if (text.length > 4096) return page('세콤', '<p>요청이 너무 큽니다.</p>', 413);
  const form = new URLSearchParams(text);
  if (pathname === '/signup') {
    if (!env.SECOM_SIGNUP) return page('세콤 가입', '<p>지금은 새 가입을 받지 않습니다.</p>', 403);
    if (!post) return page('세콤 가입', signupForm(env));
    if (env.SECOM_SIGNUP !== 'open' && await digest(form.get('invite') || '') !== await digest(env.SECOM_SIGNUP)) return page('세콤 가입', signupForm(env, '초대 코드가 맞지 않아요.'), 401);
    return page('내 세콤 열쇠', `<p><b>지금 한 번만 보입니다.</b> 비밀번호처럼 안전한 곳에 적어 두세요. 잃어버리면 다시 찾을 수 없습니다.</p><code>${await newUserKey(env)}</code><p>AI에 연결할 주소</p><code>${new URL(request.url).origin}/mcp</code>`);
  }
  if (!post) return page('내 자료 지우기', deleteForm());
  const uid = await identify(env, form.get('secom_key'));
  if (!uid || uid === 'owner') return page('내 자료 지우기', deleteForm('이 열쇠로는 지울 수 없어요.'), 401);
  await dataFor(uid).wipe();
  return page('내 자료 지우기', '<p>모두 지웠어요. 그 열쇠는 더 쓸 수 없습니다.</p>');
}

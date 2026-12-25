import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { handle } from '../src/worker.mjs';
import { page } from '../src/pages.mjs';

const ORIGIN = 'https://secom.example';
const NOW = Date.parse('2026-12-25T12:00:00Z');

function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  return { db, prepare: (sql) => ({ bind: (...args) => ({
    first: async () => db.prepare(sql).get(...args) ?? null,
    run: async () => db.prepare(sql).run(...args),
  }) }) };
}

function setup() {
  const calls = [];
  const env = { DB: d1(), APP_SECRET: 'x'.repeat(40), GOOGLE_CLIENT_ID: 'cid', GOOGLE_CLIENT_SECRET: 'sec' };
  const fetcher = async (url, init) => {
    calls.push({ url: String(url), init });
    if (String(url).includes('/token')) {
      const id = 'h.' + Buffer.from(JSON.stringify({ sub: 'u1', email: 'a@b.c' })).toString('base64url') + '.s';
      return Response.json({ access_token: 'at', refresh_token: 'refresh-secret', id_token: id, scope: 'openid https://www.googleapis.com/auth/youtube.upload' });
    }
    if (String(url).includes('/upload/youtube')) return new Response('', { headers: { location: 'https://www.googleapis.com/upload/session1' } });
    return new Response('');
  };
  const call = (path, { method = 'GET', cookie, body, origin = ORIGIN } = {}) => handle(
    new Request(ORIGIN + path, { method, headers: { ...(cookie && { cookie }), ...(method !== 'GET' && { origin }) }, body: body && JSON.stringify(body) }),
    env, { fetcher, now: NOW });
  const login = async () => {
    const start = await call('/auth/start');
    const state = new URL(start.headers.get('location')).searchParams.get('state');
    const done = await call(`/auth/callback?code=c&state=${state}`, { cookie: `oauth_state=${state}` });
    return done.headers.getSetCookie()[0].split(';')[0];
  };
  return { env, calls, call, login };
}

const good = { title: '첫 영상', size: 1000, type: 'video/mp4', madeForKids: false, mode: 'private' };

test('login stores the refresh token encrypted', async () => {
  const { env, login, call } = setup();
  const cookie = await login();
  const row = env.DB.db.prepare('SELECT * FROM users').get();
  assert.ok(!row.refresh_token.includes('refresh-secret'));
  assert.deepEqual(await (await call('/api/me', { cookie })).json(), { email: 'a@b.c' });
  assert.equal((await call('/api/me', { cookie: cookie + 'x' })).status, 401);
});

test('login refuses a wrong state', async () => {
  const { call, calls } = setup();
  const res = await call('/auth/callback?code=c&state=a', { cookie: 'oauth_state=b' });
  assert.equal(res.headers.get('location'), '/?error=login');
  assert.equal(calls.length, 0);
});

test('scheduled upload is sent to YouTube as private with publishAt', async () => {
  const { login, call, calls } = setup();
  const cookie = await login();
  const publishAt = new Date(NOW + 3600_000).toISOString();
  const res = await call('/api/uploads', { method: 'POST', cookie, body: { ...good, mode: 'scheduled', publishAt, confirmed: true } });
  assert.deepEqual(await res.json(), { uploadUrl: 'https://www.googleapis.com/upload/session1' });
  const sent = calls.at(-1);
  assert.deepEqual(JSON.parse(sent.init.body).status, { privacyStatus: 'private', selfDeclaredMadeForKids: false, publishAt });
  assert.equal(sent.init.headers.origin, ORIGIN);
});

test('nothing visible to others goes without the confirm tick; kids answer is required', async () => {
  const { login, call, calls } = setup();
  const cookie = await login();
  const before = calls.length;
  for (const body of [{ ...good, mode: 'public' }, { ...good, mode: 'unlisted' }, { ...good, madeForKids: undefined }, { ...good, mode: 'scheduled', confirmed: true, publishAt: new Date(NOW).toISOString() }]) {
    assert.equal((await call('/api/uploads', { method: 'POST', cookie, body })).status, 400);
  }
  assert.equal(calls.length, before);
});

test('other origins and the daily free limit are refused', async () => {
  const { env, login, call } = setup();
  const cookie = await login();
  assert.equal((await call('/api/uploads', { method: 'POST', cookie, body: good, origin: 'https://evil.example' })).status, 403);
  for (let i = 0; i < 3; i += 1) assert.equal((await call('/api/uploads', { method: 'POST', cookie, body: good })).status, 200);
  assert.equal((await call('/api/uploads', { method: 'POST', cookie, body: good })).status, 429);
  env.DB.db.exec("DELETE FROM usage; INSERT INTO usage VALUES ('2026-12-25', 'others', 100)");
  assert.equal((await call('/api/uploads', { method: 'POST', cookie, body: good })).status, 429);
});

test('disconnect revokes and erases', async () => {
  const { env, login, call, calls } = setup();
  const cookie = await login();
  assert.equal((await call('/api/disconnect', { method: 'POST', cookie })).status, 200);
  assert.ok(calls.at(-1).url.endsWith('/revoke'));
  assert.equal(env.DB.db.prepare('SELECT COUNT(*) n FROM users').get().n, 0);
});

test('page script parses', () => {
  new Function(page.split('<script>')[1].split('</script>')[0]);
});

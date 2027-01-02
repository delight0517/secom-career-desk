'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PLACE_TOOLS, createPlaceHandlers } = require('../cloud/src/places.cjs');

test('플러그인에 든 파일은 클라우드 것과 같다', () => {
  const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
  assert.equal(read('plugins/secom-career-desk/server/places.cjs'), read('cloud/src/places.cjs'));
});

test('사용자가 올리라고 하지 않으면 후기를 보내지 않는다', async () => {
  const sent = [];
  const h = createPlaceHandlers({ base: 'https://x.test', fetchImpl: async (url, o) => { sent.push([url, o]); return Response.json({ ok: true, id: 'r', token: 't', text: '좋았어요' }); } });
  await assert.rejects(h.add_review({ id: 'p', text: '좋았어요', user_approved: false }));
  assert.equal(sent.length, 0);
  const r = await h.add_review({ id: 'p', text: '좋았어요', user_approved: true });
  assert.equal(r.posted, '좋았어요');
  assert.equal(sent[0][0], 'https://x.test/api/places/review');
  assert.deepEqual(PLACE_TOOLS.map((t) => t.name), ['find_places', 'get_place', 'preview_review', 'add_review']);
});

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const {
  PUBLISH_CONTRACT_FILENAME,
  PUBLISH_HANDOFFS_FILENAME,
  buildPublishContractManifest,
  createPublishHandoffService,
} = require('../publish-handoff-core.cjs');

test('publish contract manifest exposes approved local_http_bearer contract with draftOnlyDefault', () => {
  const manifest = buildPublishContractManifest();
  assert.equal(manifest.approved, true);
  assert.equal(manifest.endpointType, 'local_http_bearer');
  assert.equal(manifest.endpoint, '/v1/publish-handoff');
  assert.equal(manifest.draftOnlyDefault, true);
  assert.ok(manifest.allowedSources.includes('aieb'));
});

test('publish handoff service stages drafts idempotently and persists across reload', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'secom-publish-handoff-'));
  try {
    const service = createPublishHandoffService(path.join(root, PUBLISH_HANDOFFS_FILENAME));
    const contractPath = service.writeContractSync(root);
    const writtenContract = JSON.parse(await fs.readFile(contractPath, 'utf8'));
    assert.equal(path.basename(contractPath), PUBLISH_CONTRACT_FILENAME);
    assert.equal(writtenContract.approved, true);

    const first = await service.stageHandoff({
      idempotencyKey: 'doc-1:secom_desk:abc123',
      docId: 'doc-1',
      title: 'AI 교육 도서 1장',
      subtitle: '요약 부제',
      body: '완성된 원고 본문입니다.',
      platform: 'secom_desk',
      sourceApp: 'aieb',
    });
    assert.equal(first.ok, true);
    assert.equal(first.status, 'draft_staged');
    assert.equal(first.idempotentHit, false);
    assert.match(first.canonicalUrl, /^secom:\/\/draft-handoff\/sh_[0-9a-f]{12}$/);

    const retry = await service.stageHandoff({
      idempotencyKey: 'doc-1:secom_desk:abc123',
      docId: 'doc-1',
      title: 'AI 교육 도서 1장',
      subtitle: '요약 부제',
      body: '완성된 원고 본문입니다.',
      platform: 'secom_desk',
      sourceApp: 'aieb',
    });
    assert.equal(retry.idempotentHit, true);
    assert.equal(retry.handoffId, first.handoffId);
    assert.equal(retry.canonicalUrl, first.canonicalUrl);

    const reloaded = createPublishHandoffService(path.join(root, PUBLISH_HANDOFFS_FILENAME));
    const list = await reloaded.listHandoffs();
    assert.equal(list.length, 1);
    assert.equal(list[0].handoffId, first.handoffId);
    assert.equal(list[0].title, 'AI 교육 도서 1장');
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('publish handoff service rejects empty title or body', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'secom-publish-invalid-'));
  try {
    const service = createPublishHandoffService(path.join(root, PUBLISH_HANDOFFS_FILENAME));
    await assert.rejects(
      () => service.stageHandoff({ idempotencyKey: 'k1', title: '', body: 'ok' }),
      /title/,
    );
    await assert.rejects(
      () => service.stageHandoff({ idempotencyKey: 'k1', title: 'ok', body: '   ' }),
      /body/,
    );
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('publish handoff HTTP roundtrip works over loopback with bearer auth', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'secom-publish-http-'));
  const service = createPublishHandoffService(path.join(root, PUBLISH_HANDOFFS_FILENAME));
  const token = 'test-bearer-token';
  const server = http.createServer(async (req, res) => {
    if (req.headers.authorization !== `Bearer ${token}`) {
      res.writeHead(401, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: 'Unauthorized' }));
      return;
    }
    if (req.method === 'POST' && req.url === '/v1/publish-handoff') {
      let raw = '';
      for await (const c of req) raw += c;
      const result = await service.stageHandoff(JSON.parse(raw));
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(result));
      return;
    }
    res.writeHead(404).end();
  });

  try {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const unauth = await fetch(`http://127.0.0.1:${port}/v1/publish-handoff`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ idempotencyKey: 'k', title: 'T', body: 'B' }),
    });
    assert.equal(unauth.status, 401);

    const authRes = await fetch(`http://127.0.0.1:${port}/v1/publish-handoff`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        idempotencyKey: 'doc-9:secom_desk:deadbeef',
        docId: 'doc-9',
        title: '도서 초안',
        body: '본문 내용',
      }),
    });
    assert.equal(authRes.status, 200);
    const json = await authRes.json();
    assert.equal(json.ok, true);
    assert.equal(json.status, 'draft_staged');
    assert.match(json.canonicalUrl, /^secom:\/\/draft-handoff\/sh_/);
  } finally {
    server.close();
    await fs.rm(root, { recursive: true, force: true });
  }
});

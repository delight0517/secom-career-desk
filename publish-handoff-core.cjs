'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const PUBLISH_CONTRACT_FILENAME = 'publish_contract.json';
const PUBLISH_HANDOFFS_FILENAME = 'secom-publish-handoffs.json';
const MAX_HANDOFF_HISTORY = 200;

function buildPublishContractManifest() {
  return {
    version: 1,
    approved: true,
    owner: 'secom-career-desk',
    endpointType: 'local_http_bearer',
    endpoint: '/v1/publish-handoff',
    statusEndpoint: '/v1/status',
    bridgeInfoPattern: 'secom-agent-bridge-*.json',
    draftOnlyDefault: true,
    allowedSources: ['aieb'],
  };
}

function hashPayloadContent(title, subtitle, body) {
  return crypto
    .createHash('sha256')
    .update(`${title}\n${subtitle}\n${body}`, 'utf8')
    .digest('hex')
    .slice(0, 16);
}

function normalizeHandoffPayload(input = {}) {
  const title = String(input.title || '').trim();
  if (!title || title.length > 300) {
    throw new Error('title must contain 1-300 characters.');
  }
  const subtitle = String(input.subtitle || '').trim().slice(0, 500);
  const body = String(input.body || '').replace(/\r\n/g, '\n').trim();
  if (!body || Buffer.byteLength(body, 'utf8') > 200_000) {
    throw new Error('body must contain 1-200,000 bytes.');
  }
  const idempotencyKey = String(input.idempotencyKey || '').trim();
  if (!idempotencyKey || idempotencyKey.length > 200) {
    throw new Error('idempotencyKey must contain 1-200 characters.');
  }
  const docId = String(input.docId || 'active').trim().slice(0, 120) || 'active';
  const platform = String(input.platform || 'secom_desk').trim().slice(0, 60) || 'secom_desk';
  const sourceApp = String(input.sourceApp || 'aieb').trim().slice(0, 60) || 'aieb';
  const targetUrl = String(input.targetUrl || '').trim().slice(0, 500);
  const draftOnly = input.draftOnly !== false;

  return {
    idempotencyKey,
    docId,
    title,
    subtitle,
    body,
    platform,
    sourceApp,
    targetUrl,
    draftOnly,
    contentHash: hashPayloadContent(title, subtitle, body),
  };
}

function createPublishHandoffService(storagePath) {
  const resolvedPath = path.resolve(storagePath);

  async function readAll() {
    try {
      const raw = await fsp.readFile(resolvedPath, 'utf8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed?.handoffs) ? parsed.handoffs : [];
    } catch (error) {
      if (error && error.code === 'ENOENT') return [];
      return [];
    }
  }

  async function writeAll(handoffs) {
    await fsp.mkdir(path.dirname(resolvedPath), { recursive: true });
    const trimmed = handoffs.slice(0, MAX_HANDOFF_HISTORY);
    const tmpPath = `${resolvedPath}.tmp-${process.pid}-${Date.now()}`;
    await fsp.writeFile(
      tmpPath,
      JSON.stringify({ version: 1, handoffs: trimmed }, null, 2),
      { encoding: 'utf8', mode: 0o600 },
    );
    await fsp.rename(tmpPath, resolvedPath);
  }

  async function stageHandoff(rawInput = {}) {
    const normalized = normalizeHandoffPayload(rawInput);
    const handoffs = await readAll();
    const existing = handoffs.find(
      (item) =>
        item &&
        item.idempotencyKey === normalized.idempotencyKey &&
        item.contentHash === normalized.contentHash,
    );

    if (existing) {
      return {
        ok: true,
        handoffId: existing.handoffId,
        status: existing.status,
        destination: 'secom_desk',
        canonicalUrl: existing.canonicalUrl,
        idempotencyKey: existing.idempotencyKey,
        idempotentHit: true,
        draftOnly: existing.draftOnly !== false,
        updatedAt: existing.updatedAt,
        message: 'Secom Career Desk에 동일한 도서 발행 초안이 이미 스테이징되어 있습니다 (멱등 재시도).',
      };
    }

    const handoffId = `sh_${crypto.randomBytes(6).toString('hex')}`;
    const now = new Date().toISOString();
    const canonicalUrl = `secom://draft-handoff/${handoffId}`;
    const record = {
      handoffId,
      idempotencyKey: normalized.idempotencyKey,
      docId: normalized.docId,
      sourceApp: normalized.sourceApp,
      platform: normalized.platform,
      targetUrl: normalized.targetUrl,
      draftOnly: normalized.draftOnly,
      title: normalized.title,
      subtitle: normalized.subtitle,
      body: normalized.body,
      contentHash: normalized.contentHash,
      status: 'draft_staged',
      destination: 'secom_desk',
      canonicalUrl,
      createdAt: now,
      updatedAt: now,
    };

    const remaining = handoffs.filter((item) => item && item.idempotencyKey !== normalized.idempotencyKey);
    await writeAll([record, ...remaining]);

    return {
      ok: true,
      handoffId,
      status: record.status,
      destination: record.destination,
      canonicalUrl,
      idempotencyKey: record.idempotencyKey,
      idempotentHit: false,
      draftOnly: record.draftOnly,
      updatedAt: now,
      message: 'Secom Career Desk에 완성 도서 포스팅 초안 페이로드가 안전하게 전달되었습니다.',
    };
  }

  async function listHandoffs() {
    const handoffs = await readAll();
    return handoffs.map(({ body, ...summary }) => ({
      ...summary,
      bodyLength: typeof body === 'string' ? body.length : 0,
    }));
  }

  function writeContractSync(userDataDir) {
    const contractPath = path.join(userDataDir, PUBLISH_CONTRACT_FILENAME);
    fs.mkdirSync(userDataDir, { recursive: true });
    fs.writeFileSync(contractPath, JSON.stringify(buildPublishContractManifest(), null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    });
    return contractPath;
  }

  return {
    stageHandoff,
    listHandoffs,
    writeContractSync,
  };
}

module.exports = {
  PUBLISH_CONTRACT_FILENAME,
  PUBLISH_HANDOFFS_FILENAME,
  buildPublishContractManifest,
  normalizeHandoffPayload,
  createPublishHandoffService,
};

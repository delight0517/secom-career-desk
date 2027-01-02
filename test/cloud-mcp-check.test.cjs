'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { openStore } = require('../cloud/src/store.cjs');
const { createServer } = require('../cloud/src/server.cjs');
const { parseEndpoint, checkConnection } = require('../cloud/src/check-mcp.cjs');

test('only HTTPS or loopback HTTP without embedded credentials is accepted', () => {
  for (const url of ['http://example.com/mcp', 'https://user:pass@example.com/mcp',
    'https://example.com/mcp?token=secret', 'https://example.com/mcp/sck_secret', 'not a url']) {
    assert.throws(() => parseEndpoint(url));
  }
  assert.equal(parseEndpoint('http://127.0.0.1:8787/mcp').pathname, '/mcp');
  assert.equal(parseEndpoint('https://example.com/mcp').protocol, 'https:');
});

test('checks a real local MCP server without modifying records', async () => {
  const store = openStore(':memory:');
  const user = store.createUser('check@example.com');
  const token = store.issueToken(user.id, 'check', 'mcp');
  const server = createServer(store);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const endpoint = 'http://127.0.0.1:' + server.address().port + '/mcp';
  try {
    const result = await checkConnection({ endpoint, token });
    assert.equal(result.connected, true);
    assert.ok(result.toolCount > 0);
    assert.equal(store.getUser(user.id).rev, 0);
    await assert.rejects(checkConnection({ endpoint, token: 'sck_invalid' }), /HTTP 401/);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('does not follow redirects or expose tokens in errors', async () => {
  const token = 'sck_secret';
  await assert.rejects(checkConnection({
    endpoint: 'https://example.com/mcp', token,
    fetchImpl: async (_url, options) => {
      assert.equal(options.redirect, 'error');
      throw new Error(token);
    },
  }), error => !error.message.includes(token));
});

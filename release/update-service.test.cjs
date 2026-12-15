const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { verifyManifest } = require('./update-service.cjs');
test('signed update requires matching version, filename and hash', () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
  const payload = { version: '1.0.0', file: 'setup.exe', sha512: 'hash' };
  const signature = crypto.sign(null, Buffer.from(JSON.stringify(payload)), privateKey).toString('base64');
  const manifest = { payload, signature };
  assert.equal(verifyManifest(manifest, publicKey, '1.0.0', 'setup.exe', 'hash'), true);
  assert.equal(verifyManifest(manifest, publicKey, '1.0.0', 'setup.exe', 'other'), false);
  assert.equal(verifyManifest(manifest, publicKey, '2.0.0', 'setup.exe', 'hash'), false);
  payload.file = 'evil.exe';
  assert.equal(verifyManifest(manifest, publicKey, '1.0.0', 'evil.exe', 'hash'), false);
});

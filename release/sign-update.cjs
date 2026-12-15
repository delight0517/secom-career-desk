const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const keyDir = path.join(process.env.LOCALAPPDATA || '', 'SecomCareerDeskReleaseSigning');
const keyFile = path.join(keyDir, 'update-key.dpapi');
function dpapi(value, protect) {
  if (process.platform !== 'win32' || !process.env.LOCALAPPDATA) throw new Error('Windows DPAPI is required.');
  const method = protect ? 'Protect' : 'Unprotect';
  const script = "Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String([Console]::In.ReadToEnd()); $r=[Security.Cryptography.ProtectedData]::" + method + "($b,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Write([Convert]::ToBase64String($r))";
  return Buffer.from(execFileSync('powershell.exe', ['-NoProfile','-NonInteractive','-Command',script], { input: value.toString('base64'), encoding: 'utf8', windowsHide: true, timeout: 15000 }), 'base64');
}
const [operation, target] = process.argv.slice(2);
if (operation === 'init') {
  if (!target) throw new Error('Provide a new public key output path.');
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
  fs.mkdirSync(keyDir, { recursive: true });
  const encrypted = dpapi(privateKey.export({ type: 'pkcs8', format: 'der' }), true);
  fs.writeFileSync(keyFile, encrypted, { flag: 'wx' });
  fs.writeFileSync(target, publicKey.export({ type: 'spki', format: 'pem' }), { flag: 'wx' });
  console.log('Created DPAPI-protected signing key and public key.');
} else if (operation === 'sign') {
  const version = require('../package.json').version;
  const dir = path.resolve(target || 'dist');
  const file = 'Secom-Career-Desk-' + version + '-x64.exe';
  const hash = crypto.createHash('sha512').update(fs.readFileSync(path.join(dir, file))).digest('base64');
  const payload = { version, file, sha512: hash };
  const privateKey = crypto.createPrivateKey({ key: dpapi(fs.readFileSync(keyFile), false), type: 'pkcs8', format: 'der' });
  const signature = crypto.sign(null, Buffer.from(JSON.stringify(payload)), privateKey).toString('base64');
  const publicKey = fs.readFileSync(path.join(__dirname, 'update-public.pem'));
  if (!crypto.verify(null, Buffer.from(JSON.stringify(payload)), publicKey, Buffer.from(signature, 'base64'))) throw new Error('Signing key does not match the application public key.');
  fs.writeFileSync(path.join(dir, 'update-signature.json'), JSON.stringify({ payload, signature }, null, 2) + '\n');
  console.log('Signed update manifest.');
} else throw new Error('Usage: node release/sign-update.cjs init <public-key-path> | sign [dist]');

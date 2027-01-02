'use strict';
// PC에서 한 번 실행: node cloud/deploy.cjs  (Cloudflare 로그인이 안 되어 있으면 wrangler가 브라우저를 엽니다)
// 열쇠를 만들어 올리고, 주소와 열쇠를 이 컴퓨터의 파일에만 적습니다. 다시 실행하면 같은 열쇠를 씁니다.
// 열쇠를 바꾸려면(새거나 잃어버렸을 때) 그 파일을 지우고 다시 실행하세요.
const { spawnSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const run = (args, input) => {
  const r = spawnSync('npx', ['--yes', 'wrangler@4', ...args], {
    cwd: __dirname, shell: process.platform === 'win32', encoding: 'utf8', input,
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  process.stdout.write(r.stdout || '');
  if (r.status !== 0) process.exit(r.status || 1);
  return r.stdout || '';
};

const out = run(['deploy']);
const base = (out.match(/https:\/\/[\w.-]+\.workers\.dev/) || [])[0] || 'https://<위에 나온 workers.dev 주소>';
const file = path.join(os.homedir(), 'secom-connect.txt');
const old = fs.existsSync(file) ? (fs.readFileSync(file, 'utf8').match(/^열쇠: ([\w-]{32,})$/m) || [])[1] : '';
const key = old || crypto.randomBytes(32).toString('base64url');
run(['secret', 'put', 'SECOM_KEY'], `${key}\n`);
// 폰 승인함 열쇠는 AI 열쇠와 따로 둡니다. AI가 스스로 승인하지 못하게요.
const oldPhone = fs.existsSync(file) ? (fs.readFileSync(file, 'utf8').match(/^폰 열쇠: ([\w-]{32,})$/m) || [])[1] : '';
const phoneKey = oldPhone || crypto.randomBytes(32).toString('base64url');
run(['secret', 'put', 'SECOM_PHONE_KEY'], `${phoneKey}\n`);
fs.writeFileSync(file, `주소: ${base}/mcp\n열쇠: ${key}\n폰 주소: ${base}\n폰 열쇠: ${phoneKey}\n(폰 열쇠는 세콤 폰 웹 [포폴·메일] 승인함에만 넣고, AI에게는 주지 마세요.)\n`, { mode: 0o600 });
console.log(`\n주소와 열쇠를 여기에 적었어요: ${file}\n열쇠는 비밀번호예요. 채팅이나 저장소에 붙이지 마세요.`);

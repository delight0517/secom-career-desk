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
// 다른 사람용: 사용자 열쇠를 서명하는 값(바꾸면 모두 끊김)과 가입 초대 코드.
const kept = (name) => fs.existsSync(file) ? (fs.readFileSync(file, 'utf8').match(new RegExp(`^${name}: ([\\w-]+)$`, 'm')) || [])[1] : '';
const userSecret = kept('사용자서명') || crypto.randomBytes(32).toString('base64url');
const invite = kept('초대코드') || crypto.randomBytes(12).toString('base64url');
run(['secret', 'put', 'SECOM_USER_SECRET'], `${userSecret}\n`);
run(['secret', 'put', 'SECOM_SIGNUP'], `${invite}\n`);
fs.writeFileSync(file, `주소: ${base}/mcp\n열쇠: ${key}\n초대코드: ${invite}\n사용자서명: ${userSecret}\n`, { mode: 0o600 });
console.log(`\n주소·열쇠·초대코드를 여기에 적었어요: ${file}\n친구에게는 ${base}/signup 과 초대코드만 주세요.\n열쇠는 비밀번호예요. 채팅이나 저장소에 붙이지 마세요.`);

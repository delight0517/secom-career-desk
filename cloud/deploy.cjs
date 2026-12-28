'use strict';
// PC에서 한 번 실행: node cloud/deploy.cjs  (Cloudflare 로그인이 안 되어 있으면 wrangler가 브라우저를 엽니다)
// 열쇠를 새로 만들어 올리고, ChatGPT에 넣을 주소를 이 컴퓨터의 파일에만 적습니다. 다시 실행하면 열쇠가 바뀝니다.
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
const base = (out.match(/https:\/\/[\w.-]+\.workers\.dev/) || [])[0];
const key = crypto.randomBytes(32).toString('base64url');
run(['secret', 'put', 'SECOM_KEY'], `${key}\n`);
const file = path.join(os.homedir(), 'secom-chatgpt-address.txt');
fs.writeFileSync(file, `${base || 'https://<위에 나온 workers.dev 주소>'}/mcp/${key}\n`, { mode: 0o600 });
console.log(`\nChatGPT에 넣을 주소를 여기에 적었어요: ${file}\n이 주소는 비밀번호예요. 다른 사람에게 보여 주지 마세요.`);

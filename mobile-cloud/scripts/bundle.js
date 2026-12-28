import { readFile, writeFile } from 'node:fs/promises';
const html = await readFile('worker/mobile.html', 'utf8');
const app = await readFile('worker/app.js', 'utf8');
const community = await readFile('worker/community.js', 'utf8');
const ui = await readFile('worker/community-ui.js', 'utf8');
const page = html.replace('/* COMMUNITY_UI */', ui);
await writeFile('dist/server/index.js', 'const MOBILE_HTML = ' + JSON.stringify(page) + ';\n' + app + '\n' + community);


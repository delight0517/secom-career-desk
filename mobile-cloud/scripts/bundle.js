import { readFile, writeFile } from 'node:fs/promises';
const html = await readFile('worker/mobile.html', 'utf8');
const app = await readFile('worker/app.js', 'utf8');
await writeFile('dist/server/index.js', 'const MOBILE_HTML = ' + JSON.stringify(html) + ';\n' + app);

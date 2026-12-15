const { spawnSync } = require('node:child_process');
for (const key of ['SECOM_STORE_IDENTITY','SECOM_STORE_PUBLISHER','SECOM_STORE_PUBLISHER_DISPLAY_NAME']) if (!process.env[key]) throw new Error('Missing ' + key);
const result = spawnSync(process.execPath, [require.resolve('electron-builder/out/cli/cli.js'), '--config', 'release/builder.cjs', '--win', 'appx', '--publish', 'never'], { stdio: 'inherit', env: { ...process.env, SECOM_STORE: '1' }, timeout: 600000 });
if (result.error || result.status !== 0) throw result.error || new Error('Store build failed');

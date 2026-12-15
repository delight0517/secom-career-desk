const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
if (process.platform !== 'win32') throw new Error('Build Windows packages on Windows.');
const root = path.resolve(__dirname, '..');
const result = spawnSync('cargo', ['build', '--release', '--locked', '--manifest-path', path.join(root, 'rust-secom-core', 'Cargo.toml'), '--target-dir', path.join(root, 'release', 'cargo-target')], { stdio: 'inherit', timeout: 600000 });
if (result.error || result.status !== 0) throw result.error || new Error('Rust build failed');
fs.mkdirSync(path.join(__dirname, 'bin'), { recursive: true });
fs.copyFileSync(path.join(__dirname, 'cargo-target', 'release', 'secom_core.exe'), path.join(__dirname, 'bin', 'secom_core.exe'));

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
function verifyManifest(manifest, publicKey, version, file, sha512) {
  try {
    const p = manifest.payload;
    return p.version === version && p.file === file && p.sha512 === sha512 &&
      crypto.verify(null, Buffer.from(JSON.stringify(p)), publicKey, Buffer.from(manifest.signature, 'base64'));
  } catch { return false; }
}
function hashFile(file) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha512');
    fs.createReadStream(file).on('data', chunk => hash.update(chunk)).on('error', reject).on('end', () => resolve(hash.digest('base64')));
  });
}
function start({ app, dialog, Menu, blocker }) {
  if (!app.isPackaged || process.platform !== 'win32' || process.windowsStore || process.argv.some(a => a.startsWith('--smoke') || a.startsWith('--google-task=') || a === '--self-check')) return;
  app.whenReady().then(() => {
    const { autoUpdater } = require('electron-updater');
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = false;
    autoUpdater.on('error', error => console.warn('Update check failed:', error.message));
    autoUpdater.on('update-downloaded', async info => {
      try {
        if (!/^\d+\.\d+\.\d+$/.test(info.version)) throw new Error('Invalid release version');
        const file = 'Secom-Career-Desk-' + info.version + '-x64.exe';
        const response = await fetch('https://github.com/delight0517/secom-career-desk/releases/download/v' + info.version + '/update-signature.json', { signal: AbortSignal.timeout(20000) });
        if (!response.ok) throw new Error('Signed release manifest unavailable');
        const manifest = await response.json();
        const key = fs.readFileSync(path.join(__dirname, 'update-public.pem'));
        if (!verifyManifest(manifest, key, info.version, file, await hashFile(info.downloadedFile))) throw new Error('Update signature verification failed');
        const answer = await dialog.showMessageBox({ type: 'info', buttons: ['나중에', '다시 시작하여 업데이트'], defaultId: 0, cancelId: 0, message: '새 버전 ' + info.version + '을 설치할까요?', detail: '작업을 저장한 후 다시 시작하세요.' });
        if (answer.response !== 1) return;
        if (blocker()) { await dialog.showMessageBox({ type: 'warning', message: '진행 중인 작업이 끝난 후 업데이트를 다시 확인하세요.' }); return; }
        autoUpdater.quitAndInstall(false, true);
      } catch (error) { console.warn('Update not installed:', error.message); }
    });
    const check = () => autoUpdater.checkForUpdates().catch(error => console.warn('Update check failed:', error.message));
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      { label: '파일', submenu: [{ role: 'quit' }] },
      { label: '편집', submenu: [{ role: 'undo' }, { role: 'redo' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
      { label: '도움말', submenu: [{ label: '업데이트 확인', click: check }] }
    ]));
    void check();
  }).catch(error => console.warn('Updater unavailable:', error.message));
}
module.exports = { start, verifyManifest, hashFile };

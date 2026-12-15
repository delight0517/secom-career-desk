const store = process.env.SECOM_STORE === '1';
const publisher = process.env.SECOM_SIGNING_PUBLISHER;
if (store && (!process.env.SECOM_STORE_IDENTITY || !process.env.SECOM_STORE_PUBLISHER || !process.env.SECOM_STORE_PUBLISHER_DISPLAY_NAME)) {
  throw new Error('Store identity, publisher and display name are required.');
}
module.exports = {
  appId: 'org.secom.careerdesk',
  productName: 'Secom Career Desk',
  asar: true,
  directories: { output: 'dist' },
  files: ['*.cjs', 'index.html', 'google-oauth-config.json', 'renderer/**', 'assets/**', 'evolution/**', 'providers/**', 'release/update-service.cjs', 'release/update-public.pem', 'release/public-chatgpt-adapter.cjs', 'shared-schedule-core.cjs', 'vendor/job-application-tracker/**', '!**/*.bak'],
  extraResources: [{ from: 'release/bin/secom_core.exe', to: 'secom_core.exe' }, { from: 'LICENSE', to: 'LICENSE.txt' }],
  win: { icon: 'assets/SecomDesk.ico', ...(publisher ? { publisherName: publisher } : {}), target: ['nsis'] },
  nsis: { oneClick: false, perMachine: false, allowToChangeInstallationDirectory: true, deleteAppDataOnUninstall: false, createDesktopShortcut: true, createStartMenuShortcut: true },
  ...(store ? { appx: { identityName: process.env.SECOM_STORE_IDENTITY, publisher: process.env.SECOM_STORE_PUBLISHER, publisherDisplayName: process.env.SECOM_STORE_PUBLISHER_DISPLAY_NAME } } : { publish: [{ provider: 'github', owner: 'delight0517', repo: 'secom-career-desk' }] }),
  artifactName: 'Secom-Career-Desk-${version}-${arch}.${ext}'
};

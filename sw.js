// 연결이 되면 새 파일을 받고, 끊기면 저장해 둔 화면을 씁니다.
const CACHE = 'secom-alba-v8';
// 스크립트 주소에 ?v=를 붙여 브라우저가 예전 파일을 쓰지 않게 합니다. 바꿀 때 index.html과 같이 올려요.
const V = '?v=7';
const FILES = ['./', 'index.html', 'app.js' + V, 'alba-funnel-core.js' + V, 'shift-core.js' + V, 'match-core.js' + V, 'studio.html', 'studio-core.js', 'studio.js', 'find-core.js' + V, 'manifest.webmanifest', 'icon.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return r; })
    .catch(() => caches.match(e.request)));
});

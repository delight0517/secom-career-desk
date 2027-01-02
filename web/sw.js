// 연결이 되면 새 파일을 받고, 끊기면 저장해 둔 화면을 씁니다.
const CACHE = 'secom-alba-v6';
const FILES = ['./', 'index.html', 'app.js', 'alba-funnel-core.js', 'shift-core.js', 'match-core.js', 'studio.html', 'studio-core.js', 'studio.js', 'manifest.webmanifest', 'icon.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return r; })
    .catch(() => caches.match(e.request)));
});

/* 토닥토닥 마음일기: 인터넷이 없어도 열리게 하는 서비스 워커
   - 화면(index.html): 인터넷이 되면 늘 새것, 안 되거나 3초 넘게 느리면 저장해 둔 것 → 새로 배포하면 다음에 열 때 바로 적용
   - 열려 있는 화면을 강제로 새로고침하지 않으므로 쓰던 글은 그대로
   - 일기(IndexedDB, localStorage)는 건드리지 않음 */
const CORE = 'maeum-core-v3', FONTS = 'maeum-fonts-v1';   // FONTS 이름은 index.html의 FONT_CACHE와 같아야 함
const CORE_FILES = ['/', '/manifest.webmanifest', '/icons/favicon-64.png?v=2', '/icons/apple-touch-icon-180.png?v=2', '/icons/icon-192.png?v=2', '/icons/icon-512.png?v=2', '/icons/icon-maskable-512.png?v=2',
  ...['sun','cloud','wind','rain','snow','rainbow'].map(n => `/weather/${n}.webp`)];
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com', 'cdn.jsdelivr.net'];

self.addEventListener('install', ev => {
  ev.waitUntil(caches.open(CORE)
    .then(c => c.addAll(CORE_FILES.map(u => new Request(u, {cache:'reload'}))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', ev => {
  ev.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith('maeum-') && k !== CORE && k !== FONTS).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const keep = async (name, key, res) => { try { await (await caches.open(name)).put(key, res); } catch(e){} };

function page(ev){
  const net = fetch(ev.request).then(async res => {
    if (res.ok && !res.redirected && (res.headers.get('content-type') || '').includes('text/html')) await keep(CORE, '/', res.clone());
    return res;
  });
  ev.waitUntil(net.catch(() => {}));
  return (async () => {
    const old = await caches.match('/', {cacheName: CORE});
    if (!old) return net;
    const slow = new Promise(r => setTimeout(() => r(null), 3000));
    const res = await Promise.race([net.catch(() => null), slow]);
    return res && res.status < 500 ? res : old;
  })();
}
// 저장해 둔 것을 먼저 쓰고, refresh면 뒤에서 새것으로 바꿔 둠
async function cached(ev, name, refresh){
  const req = ev.request, other = new URL(req.url).origin !== self.location.origin;
  const load = () => fetch(other ? new Request(req.url, {mode:'cors', credentials:'omit'}) : req).then(async res => {
    if (res.ok) await keep(name, req.url, res.clone());
    return res;
  });
  const hit = await caches.match(req.url, {cacheName: name});
  if (!hit) return load();
  if (refresh) ev.waitUntil(load().catch(() => {}));
  return hit;
}
self.addEventListener('fetch', ev => {
  if (ev.request.method !== 'GET') return;
  const u = new URL(ev.request.url);
  if (u.origin === self.location.origin) {
    if (ev.request.mode === 'navigate') { if (u.pathname === '/' || u.pathname === '/index.html') ev.respondWith(page(ev)); }
    else if (u.pathname.startsWith('/fonts/')) ev.respondWith(cached(ev, FONTS, false));
    else if (CORE_FILES.includes(u.pathname + u.search) && u.pathname !== '/') ev.respondWith(cached(ev, CORE, true));
  } else if (FONT_HOSTS.includes(u.hostname)) ev.respondWith(cached(ev, FONTS, u.hostname === 'fonts.googleapis.com'));
});

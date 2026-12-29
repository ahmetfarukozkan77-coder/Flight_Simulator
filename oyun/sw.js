// Oyunun kendi dosyalarını saklar; tekrar açılış hızlanır. Harita ve hava durumu (başka sitelerden gelenler) saklanmaz.
const V = 'flightsim-1', FRESH = /\/$|\.(html|js|css|webmanifest|xml)$|missions\.json$/;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith('flightsim-') && x !== V).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
const keep = async (r, a) => { if (a.ok && a.status === 200 && a.type === 'basic') { const c = await caches.open(V); try { await c.put(r, a.clone()); } catch { /* yer yok */ } } return a; };
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url), scope = new URL(self.registration.scope); if (r.method !== 'GET' || u.origin !== scope.origin || !u.pathname.startsWith(scope.pathname) || r.headers.has('range')) return;
  const k = u.origin + u.pathname;
  // Kod her açılışta yenilenir, internet yoksa saklanan kullanılır. Model, ses ve dokular bir kez iner.
  if (FRESH.test(u.pathname)) e.respondWith(fetch(r, { cache: 'no-cache' }).then((a) => { const c = a.clone(); e.waitUntil(keep(k, c)); return a; }).catch(async () => (await caches.match(k)) || Response.error()));
  else e.respondWith(caches.match(k).then((h) => h || fetch(r).then((a) => { const c = a.clone(); e.waitUntil(keep(k, c)); return a; })));
});

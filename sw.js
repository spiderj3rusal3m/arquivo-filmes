// Permite abrir o site sem internet. As páginas vêm da rede quando há rede; as imagens ficam guardadas depois de vistas.
const SITE = 'site-4', IMG = 'imagens-1', MAX = 600;
const BASE = ['./', 'style.css', 'entrada.js', 'config.js', 'app.js', 'map.json', 'vendor/firebase.js', 'manifest.webmanifest', 'icones/filminhos-180.png', 'icones/filminhos-192.png', 'icones/filminhos-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(SITE).then(c => c.addAll(BASE)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(k => k !== SITE && k !== IMG).map(k => caches.delete(k)))).then(() => self.clients.claim())));
const guardada = async (r, nome, max) => {
  const c = await caches.open(nome), g = await c.match(r); if (g) return g;
  const n = await fetch(r); if (n.ok) { await c.put(r, n.clone()); if (max) { const k = await c.keys(); if (k.length > max) await Promise.all(k.slice(0, k.length - max).map(x => c.delete(x))); } }
  return n;
};
const daRede = async r => {
  const c = await caches.open(SITE), g = await c.match(r, {ignoreSearch: true});
  const n = fetch(r).then(x => { if (x.ok) c.put(r, x.clone()); return x; });
  if (!g) return n;
  return Promise.race([n.catch(() => g), new Promise(ok => setTimeout(() => ok(g), 3000))]);
};
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET') return;
  if (u.hostname === 'image.tmdb.org') e.respondWith(guardada(e.request, IMG, MAX));
  else if (/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) e.respondWith(guardada(e.request, SITE));
  else if (u.origin === location.origin) e.respondWith(daRede(e.request));
});

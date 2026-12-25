// Permite abrir o site sem internet. As imagens ficam guardadas depois de vistas.
// Os ficheiros do site são guardados todos juntos, por versão, para nunca se misturarem ficheiros antigos e novos.
// Em cada alteração, subir o número de SITE: o navegador descarrega tudo de novo e a página recarrega sozinha (ver entrada.js).
const SITE = 'site-8', IMG = 'imagens-1', MAX = 600;
const BASE = ['./', 'style.css', 'entrada.js', 'config.js', 'app.js', 'map.json', 'vendor/firebase.js', 'manifest.webmanifest', 'icones/filminhos-180.png', 'icones/filminhos-192.png', 'icones/filminhos-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(SITE).then(c => c.addAll(BASE.map(u => new Request(u, {cache: 'reload'})))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(k => k !== SITE && k !== IMG).map(k => caches.delete(k)))).then(() => self.clients.claim())));
const guardada = async (r, nome, max) => {
  const c = await caches.open(nome), g = await c.match(r); if (g) return g;
  const n = await fetch(r); if (n.ok) { await c.put(r, n.clone()); if (max) { const k = await c.keys(); if (k.length > max) await Promise.all(k.slice(0, k.length - max).map(x => c.delete(x))); } }
  return n;
};
const doSite = async r => (await (await caches.open(SITE)).match(r.mode === 'navigate' ? './' : r, {ignoreSearch: true})) || fetch(r);
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET') return;
  if (u.hostname === 'image.tmdb.org') e.respondWith(guardada(e.request, IMG, MAX));
  else if (/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) e.respondWith(guardada(e.request, SITE));
  else if (u.origin === location.origin) e.respondWith(doSite(e.request));
});

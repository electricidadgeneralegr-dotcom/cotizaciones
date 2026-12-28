// Guarda la app en el teléfono para abrirla sin internet.
// Al publicar cambios, sube el número de VERSION.
const VERSION = 'egr-6';
const ARCHIVOS = ['./', 'index.html', 'estilo.css', 'manifest.webmanifest',
  'js/app.js', 'js/datos.js', 'js/util.js', 'js/solar.js', 'js/pantalla-solar.js', 'js/pantalla-informe.js', 'js/pantalla-gerencia.js', 'js/xlsx.js', 'js/documento.js', 'vendor/jspdf-4.2.1.js', 'vendor/docx-9.21.0.js', 'img/membrete.png', 'js/config.js', 'vendor/supabase-2.121.0.js',
  'img/logo.png', 'img/icono-180.png', 'img/icono-192.png', 'img/icono-512.png'];

self.addEventListener('install', e => e.waitUntil(
  caches.open(VERSION)
    .then(c => c.addAll(ARCHIVOS.map(a => new Request(a, { cache: 'reload' }))))
    .then(() => self.skipWaiting())));

self.addEventListener('activate', e => e.waitUntil(
  caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith('egr-') && k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(async c =>
    (await c.match(e.request, { ignoreSearch: true }))
    || (e.request.mode === 'navigate' && await c.match('index.html'))
    || fetch(e.request)));
});

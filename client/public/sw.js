// Minimal Service Worker for PWA installability.
// Never caches /api/* so live payment & seat data is always fresh.
self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open('library-desk-shell-v1').then((cache) => cache.addAll(['/manifest.webmanifest', '/icon.svg'])),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.pathname.startsWith('/api/')) {
    return;
  }
  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request)),
  );
});

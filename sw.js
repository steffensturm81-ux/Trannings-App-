const CACHE = 'gridiron-v6-5-football-performance';
const ASSETS = ['./', './index.html', './style.css', './data.js', './app.js', './app.webmanifest', './gridiron-preview.jpg'];
const SHELL = new Set(ASSETS.map(path => new URL(path, self.registration.scope).href));

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(ASSETS.map(path => new Request(new URL(path, self.registration.scope), {cache: 'reload'})));
    // Let existing workout tabs finish before activating a new app version.
  })());
});

self.addEventListener('message', event => {
  if (event.data?.type === 'ACTIVATE_UPDATE') event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('gridiron-') && key !== CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // Serve a consistent, versioned app shell until the next worker activates.
    const cached = await cache.match(request);
    if (cached && SHELL.has(request.url)) return cached;
    if (request.mode === 'navigate') {
      const url = new URL(request.url);
      if (url.pathname === new URL(self.registration.scope).pathname || url.pathname === new URL('index.html', self.registration.scope).pathname) {
        const shell = await cache.match('./index.html');
        if (shell) return shell;
      }
    }
    try {
      return await fetch(request);
    } catch {
      return cached || Response.error();
    }
  })());
});

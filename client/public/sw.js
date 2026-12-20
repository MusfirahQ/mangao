/* Mangao service worker.
   - Pages: network first, falls back to the cached app shell when offline.
   - Built assets (/assets/*) and fonts: cache first (file names change when content changes).
   - Product images (/catalog/* and /api/images/*): stale-while-revalidate.
   - Every other /api/* request is never cached, so logins, orders and payments stay live. */
const VERSION = 'mangao-v1';
const SHELL = `${VERSION}-shell`;
const STATIC = `${VERSION}-static`;
const IMAGES = `${VERSION}-images`;
const PRECACHE = ['/', '/mangi.svg', '/manifest.webmanifest', '/icons/icon-192.png'];
const MAX_IMAGES = 200;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL)
      .then((cache) => Promise.all(PRECACHE.map((url) => cache.add(new Request(url, { cache: 'reload' })).catch(() => null))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(`${VERSION}-`)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function trim(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i += 1) await cache.delete(keys[i]);
}

async function networkFirstPage(request) {
  try {
    const res = await fetch(request);
    if (res.ok && res.type === 'basic') {
      const cache = await caches.open(SHELL);
      cache.put('/', res.clone()); // the SPA serves the same shell for every route
    }
    return res;
  } catch {
    const cached = await caches.match('/', { cacheName: SHELL });
    return cached || new Response('<!doctype html><meta charset="utf-8"><title>Offline</title><p style="font-family:sans-serif;padding:2rem">You are offline. Check your connection and try again.</p>', { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const res = await fetch(request);
  if (res.ok) (await caches.open(STATIC)).put(request, res.clone());
  return res;
}

async function staleWhileRevalidate(request, event) {
  const cache = await caches.open(IMAGES);
  const cached = await cache.match(request);
  const update = fetch(request).then((res) => {
    if (res.ok) cache.put(request, res.clone()).then(() => trim(IMAGES, MAX_IMAGES));
    return res;
  }).catch(() => cached);
  if (cached) { event.waitUntil(update.then(() => undefined)); return cached; }
  return update;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith('/api/images/') || url.pathname.startsWith('/catalog/')) {
    event.respondWith(staleWhileRevalidate(request, event));
    return;
  }
  if (url.pathname.startsWith('/api/')) return; // never cache live data
  if (request.mode === 'navigate') { event.respondWith(networkFirstPage(request)); return; }
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/fonts/')) { event.respondWith(cacheFirst(request)); return; }
  if (PRECACHE.includes(url.pathname) || url.pathname.startsWith('/icons/')) {
    event.respondWith(caches.match(request).then((c) => c || fetch(request)));
  }
});

// Order notifications: tapping one focuses an open Mangao tab (or opens one) at data.url
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const raw = (event.notification.data && event.notification.data.url) || '/';
  let target;
  try {
    target = new URL(raw, self.location.origin);
    if (target.origin !== self.location.origin) target = new URL('/', self.location.origin);
  } catch { target = new URL('/', self.location.origin); }
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of all) {
      if (new URL(client.url).origin === self.location.origin && 'focus' in client) {
        await client.focus();
        if ('navigate' in client && client.url !== target.href) { try { await client.navigate(target.href); } catch { /* not controlled yet */ } }
        return;
      }
    }
    if (self.clients.openWindow) await self.clients.openWindow(target.href);
  })());
});

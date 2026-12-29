const CACHE_PREFIX = "watchlog-pwa-";
const CACHE = CACHE_PREFIX + "v1";
const OFFLINE_PAGE = "/offline.html";
const PRECACHE = [
  OFFLINE_PAGE,
  "/offline.css",
  "/offline.js",
  "/manifest.webmanifest",
  "/icons/watchlog-192.png",
  "/icons/watchlog-512.png",
  "/icons/watchlog-maskable-512.png",
];
const OFFLINE_ROUTES = new Set(["/", "/swipe", "/library", "/taste"]);

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE).map(key => caches.delete(key)),
  )).then(() => self.clients.claim()));
});

self.addEventListener("fetch", event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (request.mode === "navigate" && OFFLINE_ROUTES.has(url.pathname)) {
    // The network document can embed account data; only the public shell is cached.
    event.respondWith(fetch(request).catch(async () => (
      await caches.match(OFFLINE_PAGE, { cacheName: CACHE }) ?? Response.error()
    )));
    return;
  }

  if (!PRECACHE.includes(url.pathname) && !url.pathname.startsWith("/_next/static/") && !url.pathname.startsWith("/icons/")) return;
  const cache = caches.open(CACHE);
  const cached = cache.then(store => store.match(request)).catch(() => undefined);
  const fresh = fetch(request);
  event.waitUntil(fresh.then(async response => {
    if (response.ok && !response.redirected) await (await cache).put(request, response.clone());
  }).catch(() => {}));
  event.respondWith(cached.then(response => response ?? fresh));
});

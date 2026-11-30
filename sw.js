const CACHE_NAME = "riehle-family-shell-v44";
const APP_SHELL = [
  "/riehle/",
  "/riehle/index.html",
  "/riehle/manifest.webmanifest",
  "/riehle/assets/css/style.css?v=20261129-v39",
  "/riehle/assets/css/v4-foundation.css?v=20261129-v4",
  "/riehle/assets/js/config.js?v=20261128-membership",
  "/riehle/assets/js/app.js?v=20261129-v39",
  "/riehle/assets/js/v4-foundation.js?v=20261129-v4",
  "/riehle/assets/js/pwa.js?v=20261128-install-links-v3",
  "/riehle/assets/images/riehle-app-icon.svg",
  "/riehle/assets/images/riehle-family-crest.webp",
  "/riehle/pages/my-space.html",
  "/riehle/pages/our-home.html",
  "/riehle/pages/family-command.html"
];
self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || !url.pathname.startsWith("/riehle/")) return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) {
          // Clone immediately, then cache the independent body before returning
          // the original response to the browser.
          const cacheCopy = response.clone();
          try {
            const cache = await caches.open(CACHE_NAME);
            await cache.put("/riehle/index.html", cacheCopy);
          } catch (cacheError) {
            console.warn("Riehle offline page cache skipped:", cacheError);
          }
        }
        return response;
      } catch (networkError) {
        return (await caches.match("/riehle/index.html")) ||
          (await caches.match("/riehle/")) ||
          new Response("You are offline. Please reconnect and try again.", {
            status: 503,
            headers: { "Content-Type": "text/plain; charset=utf-8" }
          });
      }
    })());
    return;
  }

  if (APP_SHELL.some(path => url.pathname === path.split("?")[0])) {
    event.respondWith((async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok) {
        const cacheCopy = response.clone();
        try {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, cacheCopy);
        } catch (cacheError) {
          console.warn("Riehle asset cache skipped:", cacheError);
        }
      }
      return response;
    })());
  }
});
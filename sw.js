const CACHE_NAME = "riehle-family-shell-v9";
const APP_SHELL = [
  "/riehle/",
  "/riehle/index.html",
  "/riehle/manifest.webmanifest",
  "/riehle/assets/css/style.css?v=20261128-daily-journal-checklist-removed-v8",
  "/riehle/assets/js/config.js?v=20261128-membership",
  "/riehle/assets/js/app.js?v=20261128-daily-journal-checklist-removed-v8",
  "/riehle/assets/js/pwa.js?v=20261128-install-links-v3",
  "/riehle/assets/images/riehle-app-icon.svg",
  "/riehle/assets/images/riehle-family-crest.webp"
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
    event.respondWith(fetch(request).then(response => {
      if (response.ok) caches.open(CACHE_NAME).then(cache => cache.put("/riehle/index.html", response.clone()));
      return response;
    }).catch(async () => (await caches.match("/riehle/index.html")) || (await caches.match("/riehle/"))));
    return;
  }
  if (APP_SHELL.some(path => url.pathname === path.split("?")[0])) {
    event.respondWith(caches.match(request).then(cached => cached || fetch(request).then(response => {
      if (response.ok) caches.open(CACHE_NAME).then(cache => cache.put(request, response.clone()));
      return response;
    })));
  }
});
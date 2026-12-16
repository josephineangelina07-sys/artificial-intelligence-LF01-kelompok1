// NewsBit service worker: shows the branded /offline page when a page
// navigation fails on the network. It caches nothing else and handles no
// other request (/api/*, /_next/*, images, fonts, cross-origin), so every
// Digest, Story and per-User response always comes live from the network.
//
// Changing this file (for example bumping CACHE_NAME) makes browsers install
// the new worker, which re-fetches /offline and deletes the old cache.

const CACHE_NAME = "newsbit-offline-v1";
const OFFLINE_URL = "/offline";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.add(new Request(OFFLINE_URL, { cache: "reload" })))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter((name) => name !== CACHE_NAME)
            .map((name) => caches.delete(name)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  // Everything except page navigations goes straight to the network.
  if (request.mode !== "navigate" || request.method !== "GET") return;

  event.respondWith(
    fetch(request).catch(() =>
      caches
        .match(OFFLINE_URL, { cacheName: CACHE_NAME })
        .then((cached) => cached || Response.error()),
    ),
  );
});

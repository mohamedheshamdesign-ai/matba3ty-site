const cacheName = "matba3ty-static-2";
const resources = [
  "/offline.html",
  "/shop/icon-192.png",
  "/shop/icon-512.png",
  "/fonts/arabic-regular.woff2",
  "/fonts/arabic-bold.woff2",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(cacheName).then((cache) => cache.addAll(resources)),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const old = (await caches.keys()).filter(
        (key) => key.startsWith("matba3ty-static-") && key !== cacheName,
      );
      await Promise.all(old.map((key) => caches.delete(key)));
      await self.clients.claim();
    })(),
  );
});
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (
    url.origin !== self.location.origin ||
    request.method !== "GET" ||
    url.pathname.startsWith("/api/")
  )
    return;
  if (!url.search && resources.includes(url.pathname)) {
    event.respondWith(
      caches.match(request, { cacheName }).then((hit) => hit || fetch(request)),
    );
  } else if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(() => caches.match("/offline.html", { cacheName })),
    );
  }
});

const cacheName = "matba3ty-static-3";
const retiredCaches = ["matba3ty-static-1", "matba3ty-static-2"];
const resources = [
  "/offline.html",
  "/shop/icon-192.png",
  "/shop/icon-512.png",
  "/fonts/arabic-regular.woff2",
  "/fonts/arabic-bold.woff2",
];
const [offlineDocument, ...decorations] = resources;

async function cached(request) {
  try {
    return await caches.match(request, { cacheName });
  } catch {
    return undefined;
  }
}

async function offlinePage() {
  const page = await cached(offlineDocument);
  // The fallback describes a failed navigation, even when its HTML was cached.
  const headers = new Headers(page?.headers);
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  headers.delete("Content-Encoding");
  headers.delete("Content-Length");
  return new Response(
    page?.body ??
      `<!doctype html><html lang="ar" dir="rtl"><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="robots" content="noindex"><title>مطبعتي | الاتصال مقطوع</title>
    </head><body><main><h1>تعذّر الاتصال بالمطبعة</h1>
    <p>اتأكد من الإنترنت وجرّب تاني. لو الاتصال انقطع وقت الإرسال أو الدفع، راجع التتبّع قبل ما تعيد المحاولة.</p>
    <a href="" onclick="location.reload();return false">حاول تاني</a> · <a href="/track">تتبّع الطلب</a>
    </main></body></html>`,
    { status: 503, headers },
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(cacheName).then(async (cache) => {
      const add = (path) =>
        cache.add(
          new Request(path, {
            cache: "reload",
            credentials: "omit",
            redirect: "error",
          }),
        );
      await add(offlineDocument);
      await Promise.allSettled(decorations.map(add));
    }),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      await Promise.all(retiredCaches.map((key) => caches.delete(key)));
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
    url.pathname === "/api" ||
    url.pathname.startsWith("/api/")
  )
    return;
  const resource = !url.search && resources.includes(url.pathname);
  const navigation = request.mode === "navigate";
  if (!resource && !navigation) return;
  const response = resource
    ? cached(request).then((hit) => hit ?? fetch(request))
    : fetch(request);
  event.respondWith(navigation ? response.catch(offlinePage) : response);
});

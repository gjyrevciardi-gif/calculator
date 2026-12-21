const APP_VERSION = "20";
const CACHE_NAME = `smartcalculator-pwa-v${APP_VERSION}`;
const APP_SHELL = [
  "./",
  "./index.html",
  "./styles.css?v=20",
  "./app.js?v=20",
  "./manifest.json",
  "./icon-180.png?v=20",
  "./icon-192.png",
  "./icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(
      APP_SHELL.map((url) => new Request(url, { cache: "reload" }))
    ))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const obsoleteCaches = (await caches.keys()).filter((cacheName) =>
      cacheName.startsWith("smartcalculator-pwa-") && cacheName !== CACHE_NAME
    );
    await Promise.all(obsoleteCaches.map((cacheName) => caches.delete(cacheName)));
    await self.clients.claim();

    // Older Home Screen windows have no update listener. Navigate those windows
    // once so they also load the HTML and assets from this release.
    if (obsoleteCaches.length > 0) {
      const windows = await self.clients.matchAll({ type: "window" });
      for (const client of windows) {
        const url = new URL(client.url);
        if (!url.href.startsWith(self.registration.scope)
          || url.searchParams.get("build") === APP_VERSION) continue;
        url.searchParams.set("build", APP_VERSION);
        // Let activation finish before the navigation requests its assets.
        client.navigate(url.href).catch(() => {});
      }
    }
  })());
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request, { cache: "no-store" })
        .then((networkResponse) => {
          const responseClone = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put("./index.html", responseClone);
          });
          return networkResponse;
        })
        .catch(() => caches.match("./index.html"))
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      return cachedResponse || fetch(event.request).then((networkResponse) => {
        const responseClone = networkResponse.clone();
        caches.open(CACHE_NAME).then((cache) => {
          cache.put(event.request, responseClone);
        });
        return networkResponse;
      });
    })
  );
});

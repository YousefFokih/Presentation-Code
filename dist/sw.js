const SHELL_CACHE = "a3lmy100-shell-v1";
const RUNTIME_CACHE = "a3lmy100-runtime-v1";
const BASE_PATH = "/Presentation-Code/";

const ESSENTIAL_SHELL_URLS = [
  BASE_PATH,
  `${BASE_PATH}index.html`,
  `${BASE_PATH}manifest.webmanifest`,
  `${BASE_PATH}icons/icon-192.png`,
  `${BASE_PATH}icons/icon-512.png`,
];

const MAX_RUNTIME_IMAGES = 24;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(ESSENTIAL_SHELL_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== SHELL_CACHE && k !== RUNTIME_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

async function trimCache(cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length > maxEntries) {
    const toDelete = keys.slice(0, keys.length - maxEntries);
    await Promise.all(toDelete.map((req) => cache.delete(req)));
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // Never intercept or cache Admin Dashboard or Supabase Auth / Draft endpoints
  if (
    url.pathname.startsWith(`${BASE_PATH}admin`) ||
    url.hostname.endsWith(".supabase.co")
  ) {
    return;
  }

  // Only handle same-origin requests under /Presentation-Code/
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith(BASE_PATH)) return;

  // HTML navigation: Network-First so new deployments & manual Reload always get fresh HTML
  if (
    request.mode === "navigate" ||
    url.pathname === BASE_PATH ||
    url.pathname.endsWith(".html")
  ) {
    event.respondWith(
      fetch(request.url, { cache: "no-store" })
        .then(async (initialResponse) => {
          // WebKit can reject redirected responses returned by a service worker.
          // Fetch the final URL directly and never cache a redirect response.
          const response = initialResponse?.redirected
            ? await fetch(initialResponse.url, { cache: "no-store" })
            : initialResponse;

          if (response && response.ok && !response.redirected) {
            const cacheWrite = caches
              .open(SHELL_CACHE)
              .then((cache) => cache.put(request, response.clone()))
              .catch(() => {});
            event.waitUntil(cacheWrite);
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          return cached || caches.match(`${BASE_PATH}index.html`);
        })
    );
    return;
  }

  // Hashed Vite JS/CSS bundles: Cache-First (content-hashed filenames are immutable)
  if (
    url.pathname.startsWith(`${BASE_PATH}assets/`) &&
    /\.(js|css)$/i.test(url.pathname)
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        });
      })
    );
    return;
  }

  // Visited images/icons: Cache-on-demand only (never precache every slide image)
  if (/\.(webp|jpg|jpeg|png|svg|webmanifest)$/i.test(url.pathname)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(RUNTIME_CACHE).then(async (cache) => {
              await cache.put(request, copy);
              await trimCache(RUNTIME_CACHE, MAX_RUNTIME_IMAGES);
            });
          }
          return response;
        });
      })
    );
  }
});

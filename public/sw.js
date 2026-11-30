const CACHE_NAME = "stitchform-shell-v7";
const APP_SHELL = ["/", "/manifest.webmanifest", "/app-icon.svg", "/app-icon-192.png", "/app-icon-512.png", "/scan-sample.jpg"];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    const response = await fetch("/");
    if (!response.ok) throw new Error("Could not cache the app shell.");
    await cache.put("/", response.clone());
    const manifestResponse = await fetch("/precache-manifest.json", { cache: "no-store" });
    if (!manifestResponse.ok) throw new Error("Could not load the app asset list.");
    const assets = await manifestResponse.json();
    if (!Array.isArray(assets) || assets.some((asset) => typeof asset !== "string" || !asset.startsWith("/"))) {
      throw new Error("The app asset list is invalid.");
    }
    await cache.addAll([...APP_SHELL.slice(1), "/precache-manifest.json", ...assets]);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith("stitchform-") && key !== CACHE_NAME).map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(fetch(request).then((response) => {
      if (response.ok) caches.open(CACHE_NAME).then((cache) => cache.put("/", response.clone()));
      return response;
    }).catch(() => caches.match("/")));
    return;
  }

  if (["script", "style", "image", "font", "worker"].includes(request.destination) || new URL(request.url).pathname === "/manifest.webmanifest" || new URL(request.url).pathname.startsWith("/ocr/")) {
    event.respondWith(caches.match(request).then((cached) => {
      const update = fetch(request).then((response) => {
        if (response.ok) caches.open(CACHE_NAME).then((cache) => cache.put(request, response.clone()));
        return response;
      }).catch(() => cached);
      return cached || update;
    }));
  }
});

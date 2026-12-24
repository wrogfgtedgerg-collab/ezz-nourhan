const CACHE_NAME = "ezz-nourhan-shell-v2";
const SHELL = [
  "/",
  "/index.html",
  "/manifest.json",
  "/icons/ezz-nourhan-photo.jpg",
  "/ana-w-el-nona.html",
];

async function makePngIcon(size) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(`/icons/icon-${size}.png`);
  if (cached) return cached;

  const source = await cache.match("/icons/ezz-nourhan-photo.jpg");
  if (!source) throw new Error("PWA icon source is not cached");
  const bitmap = await createImageBitmap(await source.blob());
  const canvas = new OffscreenCanvas(size, size);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is unavailable");
  const scale = Math.max(size / bitmap.width, size / bitmap.height);
  const width = bitmap.width * scale;
  const height = bitmap.height * scale;
  context.drawImage(bitmap, (size - width) / 2, (size - height) / 2, width, height);
  bitmap.close();
  const blob = await canvas.convertToBlob({ type: "image/png" });
  const response = new Response(blob, { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=31536000, immutable" } });
  await cache.put(`/icons/icon-${size}.png`, response.clone());
  return response;
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(SHELL);
    await Promise.all([makePngIcon(192), makePngIcon(512)]);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith("ezz-nourhan-shell-") && key !== CACHE_NAME).map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  const iconMatch = url.pathname.match(/^\/icons\/icon-(192|512)\.png$/);
  if (iconMatch) {
    event.respondWith(makePngIcon(Number(iconMatch[1])));
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(fetch(request).then((response) => {
      if (response.ok) void caches.open(CACHE_NAME).then((cache) => cache.put("/index.html", response.clone()));
      return response;
    }).catch(async () => (await caches.match("/index.html")) || (await caches.match("/"))));
    return;
  }

  const isAppAsset = /\.(?:js|css|svg|png|jpe?g|webp|ico|html)$/i.test(url.pathname) || url.pathname === "/manifest.json";
  if (!isAppAsset) return;
  event.respondWith(caches.match(request).then((cached) => {
    if (cached) return cached;
    return fetch(request).then((response) => {
      if (response.ok) void caches.open(CACHE_NAME).then((cache) => cache.put(request, response.clone()));
      return response;
    });
  }));
});

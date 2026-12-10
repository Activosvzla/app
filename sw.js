/* Guarda la app en el teléfono para que abra sin internet. */
const CACHE = "apl-v6";
const BASE = [
  "./", "index.html", "admin.html", "manifest.webmanifest",
  "css/app.css", "js/config.js", "js/catalogo.js", "js/util.js", "js/demo_datos.js", "js/api.js", "js/app.js", "js/admin.js", "js/circuitos.js",
  "vendor/d3.min.js", "data/municipios.json", "data/estados.json",
  "fonts/atkinson-hyperlegible-latin-400-normal.woff2", "fonts/atkinson-hyperlegible-latin-700-normal.woff2",
  "fonts/big-shoulders-display-latin-800-normal.woff2", "icons/icon-192.png", "icons/icon-512.png"
];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(BASE.map(u => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => {
  // Si había una versión anterior, se borra y se recargan las pantallas abiertas para que todo quede en la versión nueva.
  e.waitUntil(caches.keys().then(async ks => {
    const viejas = ks.filter(k => k !== CACHE);
    await Promise.all(viejas.map(k => caches.delete(k)));
    await self.clients.claim();
    if (viejas.length) (await self.clients.matchAll({ type: "window" })).forEach(c => c.navigate(c.url).catch(() => {}));
  }));
});
self.addEventListener("fetch", e => {
  const req = e.request; const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin || /\/(rest|auth)\/v1\//.test(url.pathname)) return; // la base de datos nunca pasa por aquí
  // Páginas: primero la red (para recibir actualizaciones), si no hay, la copia guardada.
  if (req.mode === "navigate") {
    e.respondWith(
      Promise.race([fetch(req), new Promise((_, rej) => setTimeout(rej, 4000))])
        .then(res => { const c = res.clone(); caches.open(CACHE).then(k => k.put(req, c)); return res; })
        .catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match("index.html")))
    );
    return;
  }
  // Archivos: la copia guardada al instante y se actualiza por detrás.
  e.respondWith(caches.open(CACHE).then(async c => {
    const guardado = await c.match(req, { ignoreSearch: true });
    const red = fetch(req).then(res => { if (res.ok) c.put(req, res.clone()); return res; }).catch(() => guardado);
    return guardado || red;
  }));
});

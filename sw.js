// Cache storage is shared by every site on the same origin, so the name
// carries this site's own path and only caches under that path are removed.
const PREFIX = "holdreset:" + self.registration.scope + ":";
const CACHE = PREFIX + "fa9513756d636750";
const FILES = ["./","assets/index-Cp0EVtBi.js","assets/index-Cs9cnZaL.css","icon-dark.svg","icon.svg","manifest.webmanifest"];
const SHELL = new URL("./", self.registration.scope).href;
self.addEventListener("install", (event) => {
  // cache: "reload" skips the browser's own cache, so an older page can never
  // be stored alongside newer scripts.
  const requests = FILES.map((path) => new Request(new URL(path, self.registration.scope), { cache: "reload" }));
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(requests)));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith(PREFIX) && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});
// ignoreVary: some hosts answer with "Vary: Origin", and a page's own script
// request then fails to match the stored copy, leaving a blank page offline.
const MATCH = { ignoreSearch: true, ignoreVary: true };
// Looks in this worker's copy first, then in any other copy belonging to this
// site (a newer version that is installed and waiting has its files there).
async function stored(key) {
  const own = await (await caches.open(CACHE)).match(key, MATCH);
  if (own) return own;
  for (const name of await caches.keys()) {
    if (!name.startsWith(PREFIX) || name === CACHE) continue;
    const hit = await (await caches.open(name)).match(key, MATCH);
    if (hit) return hit;
  }
  return undefined;
}
// A fresh page is only used once it has arrived in full and every script and
// stylesheet it names is in hand, so a connection that drops part-way can
// never leave a new page without its files.
async function freshPage(request) {
  const response = await fetch(request, { cache: "no-cache" });
  if (response.type === "opaqueredirect") return response;
  if (!response.ok) throw new Error("bad status");
  const html = await response.text();
  const names = [...html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)].map((m) => new URL(m[1], SHELL).href);
  const cache = await caches.open(CACHE);
  await Promise.all(names.map(async (name) => {
    if (await stored(name)) return;
    const asset = await fetch(name, { cache: "no-cache" });
    if (!asset.ok) throw new Error("asset missing");
    await cache.put(name, asset);
  }));
  return new Response(html, { status: response.status, statusText: response.statusText, headers: response.headers });
}
self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    // Only the site's own front page is handled here; any other address gets
    // the host's normal answer.
    const page = url.origin + url.pathname;
    if (page !== SHELL && page !== SHELL + "index.html") return;
    // The page comes from the network when there is one, so a visitor sees a
    // new version on their next visit. Without a connection, or when it takes
    // longer than three seconds, the stored page is used.
    event.respondWith((async () => {
      let old;
      try { old = await stored(SHELL); } catch { return fetch(request); }
      const fresh = freshPage(request);
      if (!old) return fresh;
      const slow = new Promise((resolve) => setTimeout(() => resolve(old), 3000));
      return Promise.race([fresh.catch(() => old), slow]);
    })());
    return;
  }
  event.respondWith(stored(request).then((hit) => hit || fetch(request), () => fetch(request)));
});

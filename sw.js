// Cache storage is shared by every site on the same origin, so the name
// carries this site's own path and only caches under that path are removed.
const PREFIX = "holdreset:" + self.registration.scope + ":";
const CACHE = PREFIX + "efcb8c23fd40e842";
const FILES = ["./","assets/index-ChIHE0wP.css","assets/index-v512yUYa.js","delta-to-retroarch-gba.html","desmume-to-delta.html","desmume-to-sav.html","duckstation-to-retroarch.html","icon-dark.svg","icon.svg","manifest.webmanifest","retroarch-to-delta-n64.html","srm-to-sav.html"];
const SHELL = new URL("./", self.registration.scope).href;
// Every page of the site, by the address it is stored under. The front page
// answers to the folder and to index.html; a guide answers with or without
// its .html ending.
const PAGES = new Map([[SHELL, SHELL], [SHELL + "index.html", SHELL]]);
for (const path of FILES) {
  if (!path.endsWith(".html")) continue;
  const address = new URL(path, SHELL).href;
  PAGES.set(address, address);
  PAGES.set(address.slice(0, -5), address);
}
self.addEventListener("install", (event) => {
  // cache: "reload" skips the browser's own cache, so an older page can never
  // be stored alongside newer scripts.
  const requests = FILES.map((path) => new Request(new URL(path, self.registration.scope), { cache: "reload" }));
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(requests);
    // A page stored during a deployment could name files from the version
    // before. Installing then fails, and the worker already in place stays.
    for (const path of FILES) {
      if (path !== "./" && !path.endsWith(".html")) continue;
      const page = await cache.match(new URL(path, self.registration.scope).href, MATCH);
      for (const name of assetsOf(await page.text())) {
        if (!(await cache.match(name, MATCH))) throw new Error("page and files are from different versions");
      }
    }
  })());
});
function assetsOf(html) {
  return [...html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)].map((m) => new URL(m[1], SHELL).href);
}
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
// The page is asked for by its own stored address, so a host that answers an
// address without .html with some other page cannot put that page here.
async function freshPage(page) {
  const response = await fetch(page, { cache: "no-cache" });
  if (!response.ok) throw new Error("bad status");
  const html = await response.text();
  const names = assetsOf(html);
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
    // Only the site's own pages are handled here; any other address gets the
    // host's normal answer.
    const page = PAGES.get(url.origin + url.pathname);
    if (!page) return;
    // The page comes from the network when there is one, so a visitor sees a
    // new version on their next visit. Without a connection, or when it takes
    // longer than three seconds, the stored page is used.
    event.respondWith((async () => {
      let old;
      try { old = await stored(page); } catch { return fetch(request); }
      const fresh = freshPage(page);
      if (!old) return fresh;
      const slow = new Promise((resolve) => setTimeout(() => resolve(old), 3000));
      return Promise.race([fresh.catch(() => old), slow]);
    })());
    return;
  }
  event.respondWith(stored(request).then((hit) => hit || fetch(request), () => fetch(request)));
});

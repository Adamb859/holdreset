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
self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    // Only the site's own front page is handled here; any other address gets
    // the host's normal answer.
    const page = url.origin + url.pathname;
    if (page !== SHELL && page !== SHELL + "index.html") return;
    // The page itself comes from the network when there is one, so a visitor
    // sees a new version on their next visit rather than whenever every old
    // tab happens to have closed. Its scripts are named by content, so a new
    // page asks for new files and an old stored page keeps its old ones.
    // Without a connection, or when it is too slow, the stored page is used.
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const stored = await cache.match(SHELL, { ignoreSearch: true, ignoreVary: true });
        const fresh = fetch(SHELL, { cache: "no-cache" }).then((response) => (response.ok ? response : Promise.reject(new Error("bad status"))));
        if (!stored) return fresh;
        const slow = new Promise((resolve) => setTimeout(() => resolve(stored), 3000));
        return Promise.race([fresh.catch(() => stored), slow]);
      }),
    );
    return;
  }
  event.respondWith(
    caches.open(CACHE).then((cache) => cache.match(request, { ignoreSearch: true, ignoreVary: true }).then((hit) => hit || fetch(request))),
  );
});

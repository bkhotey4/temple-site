/* 離線功能：廟會現場人多常常沒訊號，看過的頁面、時間表、地圖照樣能打開。
   - 網頁和 data/：先上網抓最新的，抓不到（或 4 秒沒回應）才用手機裡存的（這份存檔網站改版也不清掉）
   - 其他檔案（程式、圖示）：先用手機裡存的，同時在背景更新（下次打開就是新的）
   - 地圖圖磚：看過的區域存起來，最多約 3000 張 */
const VER = "20261212b";
const CORE = "tn-core-" + VER, RUN = "tn-run-" + VER, TILES = "tn-tiles";
// 看過的網頁和資料（寺廟分檔、活動資料…）另外放一個不跟版本走的快取：網站更新後，看過的廟離線照樣打得開
const DATA = "tn-data";
const PRECACHE = ["index.html", "event.html", "calendar.html", "guide.html", "temple.html", "404.html",
  "data/events.json", "data/announcements.json", "data/festivals.json", "data/major-fests.json",
  "assets/vendor/maplibre-gl.js", "assets/vendor/maplibre-gl.css", "assets/vendor/qrcode.js",
  "assets/icons/icon-192.png", "assets/icons/icon.svg", "manifest.webmanifest"]
  // 上面幾頁用到的程式和樣式也先存：只開過首頁的人，到現場沒訊號時活動頁照樣打得開
  .concat(["css/style.css", "js/config.js", "js/common.js", "js/maputil.js", "js/festivals.js", "js/official-fest.js", "js/home.js", "js/temples.js",
    "js/event.js", "js/event-extra.js", "js/event-sources.js", "js/event-weather.js", "js/companion.js", "js/guide.js", "js/temple.js"]
    .map(f => "assets/" + f + "?v=" + VER));
const TILE_HOSTS = ["tiles.openfreemap.org", "elevation-tiles-prod.s3.amazonaws.com", "s3.amazonaws.com"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CORE).then(c => Promise.all(PRECACHE.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith("tn-") && ![CORE, RUN, TILES, DATA].includes(k)).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

function timeout(ms) { return new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms)); }

async function networkFirst(req, isPage) {
  const cache = await caches.open(DATA);
  const net = fetch(req).then(res => { if (res && res.ok) { cache.put(req, res.clone()).then(trimData, () => {}); } return res; });
  try {
    return await Promise.race([net, timeout(4000)]);
  } catch (err) {
    // 網路慢（超過 4 秒）或斷線：手機裡有存就先用存的
    const hit = await caches.match(req) || (isPage && await caches.match(req, { ignoreSearch: true }));
    if (hit) { net.catch(() => {}); return hit; }
    // 手機裡沒有存（第一次開）：只是慢的話繼續等網路，不要直接判定失敗
    try { return await net; }
    catch (e2) {
      if (isPage) return caches.match("index.html", { ignoreSearch: true });
      throw e2;
    }
  }
}
async function cacheFirst(req, name) {
  const hit = await caches.match(req);
  if (hit) return hit;
  try {
    const res = await fetch(req);
    if (res && (res.ok || res.type === "opaque")) {
      const c = await caches.open(name); c.put(req, res.clone());
      if (name === TILES) trimTiles();
    }
    return res;
  } catch (err) {
    const loose = await caches.match(req, { ignoreSearch: true });
    if (loose) return loose;
    throw err;
  }
}
async function staleWhileRevalidate(e, req) {
  const cache = await caches.open(RUN);
  const hit = await cache.match(req);
  const fresh = fetch(req).then(res => { if (res && res.ok) cache.put(req, res.clone()); return res; });
  if (hit) { e.waitUntil(fresh.catch(() => {})); return hit; }
  try { return await fresh; }
  catch (err) { const loose = await caches.match(req, { ignoreSearch: true }); if (loose) return loose; throw err; }
}
// 資料快取最多 400 筆（最舊的先刪）；大檔（全台名冊）不算在內一樣會存
let trimmingData = false;
async function trimData() {
  if (trimmingData) return; trimmingData = true;
  try { const c = await caches.open(DATA); const keys = await c.keys(); for (let i = 0; i < keys.length - 400; i++) await c.delete(keys[i]); }
  finally { trimmingData = false; }
}
let trimming = false;
async function trimTiles() {
  if (trimming) return; trimming = true;
  try {
    const c = await caches.open(TILES); const keys = await c.keys();
    for (let i = 0; i < keys.length - 3000; i++) await c.delete(keys[i]);
  } finally { trimming = false; }
}

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    const isPage = req.mode === "navigate" || url.pathname.endsWith(".html") || url.pathname.endsWith("/");
    if (isPage || url.pathname.includes("/data/") || url.pathname.endsWith("config.js")) e.respondWith(networkFirst(req, isPage));
    else e.respondWith(staleWhileRevalidate(e, req));
  } else if (TILE_HOSTS.includes(url.hostname)) {
    e.respondWith(cacheFirst(req, TILES));
  }
  // 其他外部網址（Google 試算表公告等）不攔截，永遠抓最新的
});

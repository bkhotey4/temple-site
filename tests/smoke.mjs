// 網站健檢：打開主要頁面，確認沒有 JavaScript 錯誤、重點內容有出現。
// 用法：先在網站資料夾跑 python3 -m http.server 8099，再 node tests/smoke.mjs
import { chromium } from "playwright";
const BASE = process.env.BASE || "http://localhost:8099/";
const ev = JSON.parse(await (await fetch(BASE + "data/events.json")).text()).events[0];
const t0 = new Date(ev.stops[1].eta).getTime() + 10 * 60000;
const now = new Date(t0 + 8 * 3600e3).toISOString().slice(0, 16);   // 台灣時間，活動進行中
const PAGES = [
  ["index.html", "#temple-count", /間/],
  [`event.html?id=${ev.id}&now=${now}`, ".now-pos .big", /./],
  [`event.html?id=${ev.id}&mode=watch&now=${now}`, ".hero h2", /./],
  ["event.html?id=__nope__", "#app", /找不到/],
  ["calendar.html", ".fest-list", /./],
  ["temple.html?id=1746804", ".hero h2", /./],
  ["routes.html", "#app", /./],
  ["footprints.html", "#bk-save", /備份/],
  ["guide.html", "#app", /./],
  ["for-temples.html", "body", /廟/],
  ["builder.html", "#paste-go", /轉成/],
  [`poster.html?id=${ev.id}`, "body", /./],
  [`staff.html?id=${ev.id}`, ".st td.t", /\d{1,2}:\d{2}/],
];
const browser = await chromium.launch();
let bad = 0;
for (const [url, sel, re] of PAGES) {
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", e => errs.push(e.message));
  // 外部地圖圖磚、字型等不影響健檢，擋掉避免網路不穩誤判
  await page.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  try {
    await page.goto(BASE + url, { waitUntil: "load" });
    await page.waitForSelector(sel, { timeout: 15000 });
    await page.waitForTimeout(800);
    const txt = await page.textContent(sel);
    if (!re.test(txt || "")) errs.push(`「${sel}」內容不對：${(txt || "").slice(0, 60)}`);
  } catch (e) { errs.push(e.message.split("\n")[0]); }
  console.log(errs.length ? `✗ ${url}\n   ${errs.join("\n   ")}` : `✓ ${url}`);
  if (errs.length) bad++;
  await ctx.close();
}
await browser.close();
if (bad) { console.log(`\n${bad} 個頁面有問題`); process.exit(1); }
console.log("\n全部頁面正常");

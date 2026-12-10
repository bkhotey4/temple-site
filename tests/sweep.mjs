// 大範圍巡檢：每個活動在活動前／中／後各種時間點、抽樣 25 間廟、各縣市目錄頁，
// 不能有 JavaScript 錯誤，手機寬 360px 不能左右滑動。
// 用法：先在網站資料夾跑 python3 -m http.server 8099，再 node tests/sweep.mjs
import { chromium } from "playwright";
import fs from "fs";
const B = process.env.BASE || "http://localhost:8099/";
const evs = (await (await fetch(B + "data/events.json")).json()).events;
const rows = (await (await fetch(B + "data/temples-home.json")).json()).rows;
const tw = t => new Date(t + 8 * 3600e3).toISOString().slice(0, 16);
const urls = [];
for (const e of evs) {
  const s = new Date(e.start).getTime(), en = new Date(e.end).getTime();
  for (const t of [s - 3 * 864e5, s - 3600e3, s + 1800e3, (s + en) / 2, en - 600e3, en + 3600e3, en + 10 * 864e5]) urls.push(`event.html?id=${e.id}&now=${tw(t)}`);
  urls.push(`event.html?id=${e.id}&mode=watch`, `recap.html?id=${e.id}`, `poster.html?id=${e.id}`, `staff.html?id=${e.id}`, `event.html?id=${e.id}&stop=2`);
}
for (let i = 0; i < 25; i++) urls.push("temple.html?id=" + encodeURIComponent(rows[Math.floor(i * rows.length / 25)][0]));
urls.push("temple.html?id=nope", "event.html?id=nope", "routes.html?theme=caishen", "footprints.html", "pitch.html", "404.html");
fs.readdirSync("dir").filter(f => f.endsWith(".html")).forEach(f => urls.push("dir/" + f));
const b = await chromium.launch();
const c = await b.newContext({ serviceWorkers: "block", viewport: { width: 360, height: 740 } });
await c.route(u => !String(u).startsWith(B), r => r.abort());
let bad = 0;
for (const u of urls) {
  const p = await c.newPage(), errs = [];
  p.on("pageerror", e => errs.push(e.message));
  p.on("console", m => { if (m.type() === "error" && !/Failed to load resource|net::|Failed to fetch|AJAXError/.test(m.text())) errs.push(m.text().split("\n")[0]); });
  await p.goto(B + u).catch(e => errs.push(e.message));
  await p.waitForTimeout(900);
  const ov = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth).catch(() => 0);
  if (errs.length || ov > 2) { bad++; console.log(`❌ ${u}${ov > 2 ? `（寬出 ${ov}px）` : ""}`, errs.slice(0, 2)); }
  await p.close();
}
await b.close();
console.log(bad ? `\n${bad} / ${urls.length} 頁有問題` : `\n巡檢 ${urls.length} 頁都正常`);
process.exit(bad ? 1 : 0);

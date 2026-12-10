// 離線檢查：只開過首頁、斷網後，活動頁和廟頁還打得開（廟會現場常沒訊號）
// 用法：先在網站資料夾跑 python3 -m http.server 8099，再 node tests/offline.mjs
import { chromium } from "playwright";
const BASE = process.env.BASE || "http://localhost:8099/";
const ev = JSON.parse(await (await fetch(BASE + "data/events.json")).text()).events[0];
const b = await chromium.launch(); const c = await b.newContext();
await c.route(u => !String(u).startsWith(BASE), r => r.abort());
const p = await c.newPage();
await p.goto(BASE + "index.html"); await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForTimeout(3000);
await c.setOffline(true);
let fail = 0;
for (const [path, sel, min] of [["event.html?id=" + encodeURIComponent(ev.id), ".timeline li[data-stop]", 2], ["calendar.html", "#app section.card", 2], ["guide.html", "#app section", 2]]) {
  const q = await c.newPage(); const errs = []; q.on("pageerror", e => errs.push(e.message));
  try { await q.goto(BASE + path); await q.waitForTimeout(2500); } catch (e) { errs.push(e.message); }
  const n = await q.$$eval(sel, e => e.length).catch(() => 0);
  if (n < min || errs.length) { fail = 1; console.log(`❌ 離線打不開 ${path}（${sel} ${n} 個）`, errs.slice(0, 2)); } else console.log(`✓ 離線 ${path}`);
  await q.close();
}
await b.close();
console.log(fail ? "\n離線檢查失敗" : "\n離線也打得開");
process.exit(fail);

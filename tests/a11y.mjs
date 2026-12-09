// 無障礙＋手機排版健檢：每頁用 360px 寬的手機尺寸打開
//  1) 不能有橫向捲動（有東西超出螢幕寬度）
//  2) axe 無障礙檢查（WCAG 2 A/AA），只擋「嚴重」「重大」等級
// 用法：python3 -m http.server 8099 之後 node tests/a11y.mjs（需要 npm i --no-save playwright@1 axe-core@4）
import { chromium } from "playwright";
import { createRequire } from "module";
import fs from "fs";
const require = createRequire(import.meta.url);
const AXE = fs.readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const BASE = process.env.BASE || "http://localhost:8099/";
const ev = JSON.parse(await (await fetch(BASE + "data/events.json")).text()).events[0];
const now = new Date(new Date(ev.stops[1].eta).getTime() + 10 * 60000 + 8 * 3600e3).toISOString().slice(0, 16);
const PAGES = ["index.html", `event.html?id=${ev.id}&now=${now}`, `event.html?id=${ev.id}&mode=watch&now=${now}`, "calendar.html",
  "temple.html?id=1746804", "routes.html", "footprints.html", "guide.html", "for-temples.html", "builder.html",
  `poster.html?id=${ev.id}`, `staff.html?id=${ev.id}`, "dir/index.html", "dir/tainan.html"];
const browser = await chromium.launch();
let bad = 0;
for (const url of PAGES) {
  const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width: 360, height: 740 } });
  const page = await ctx.newPage();
  await page.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  const errs = [];
  try {
    await page.goto(BASE + url, { waitUntil: "load" });
    await page.waitForTimeout(1500);
    const over = await page.evaluate(() => {
      const W = document.documentElement.clientWidth;
      if (document.documentElement.scrollWidth <= W + 2) return null;
      const el = [...document.querySelectorAll("body *")].filter(e => e.getBoundingClientRect().right > W + 2 && getComputedStyle(e).position !== "fixed")
        .sort((a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right)[0];
      return el ? `${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}${el.className && typeof el.className === "string" ? "." + el.className.split(" ")[0] : ""} 寬到 ${Math.round(el.getBoundingClientRect().right)}px` : "有東西超出";
    });
    if (over) errs.push("手機上會左右滑動：" + over);
    await page.addScriptTag({ content: AXE });
    const v = await page.evaluate(async () => (await axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] }, resultTypes: ["violations"] }))
      .violations.filter(x => x.impact === "serious" || x.impact === "critical").map(x => `${x.id}（${x.nodes.length} 處，例如 ${x.nodes[0].target.join(" ")}）`));
    v.forEach(x => errs.push("無障礙：" + x));
  } catch (e) { errs.push(e.message.split("\n")[0]); }
  console.log(errs.length ? `✗ ${url}\n   ${errs.join("\n   ")}` : `✓ ${url}`);
  if (errs.length) bad++;
  await ctx.close();
}
await browser.close();
if (bad) { console.log(`\n${bad} 個頁面有問題`); process.exit(1); }
console.log("\n無障礙與手機排版都正常");

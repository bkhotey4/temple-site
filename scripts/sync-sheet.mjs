// 把各場活動的 Google 試算表公告（發布為 CSV）備份進 data/announcements.json
// 網頁平常會直接讀即時試算表；這份備份讓「沒網路／試算表打不開」時也看得到公告（離線功能會存它）
// 來源：
//   1. data/events.json 每場活動的 liveCsv（每場活動一張表，表裡的 event_id 一律當成那場活動）
//   2. 舊的全站共用試算表 SHEET_CSV_URL（選填，Actions Secret）
// 用法：node scripts/sync-sheet.mjs        （GitHub Actions 每 3 天自動跑，見 .github/workflows/refresh-data.yml）
import { readFile, writeFile } from "node:fs/promises";

const OUT = "data/announcements.json";
const events = JSON.parse(await readFile("data/events.json", "utf8")).events;
let old = { items: [] };
try { old = JSON.parse(await readFile(OUT, "utf8")); } catch {}

const sources = events.filter(e => /^https:\/\//.test(e.liveCsv || "")).map(e => ({ url: e.liveCsv, eventId: e.id }));
if (process.env.SHEET_CSV_URL) sources.push({ url: process.env.SHEET_CSV_URL, eventId: null });
if (!sources.length) { console.log("沒有任何活動設定 liveCsv，也沒有 SHEET_CSV_URL，略過。"); process.exit(0); }

function parseCSV(t) {
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"' && t[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && t[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const head = (rows.shift() || []).map(h => h.replace(/^﻿/, "").trim());
  return rows.filter(r => r.some(x => x.trim())).map(r => Object.fromEntries(head.map((h, i) => [h, (r[i] || "").trim()])));
}

let items = [], ok = 0;
for (const s of sources) {
  try {
    const res = await fetch(s.url);
    if (!res.ok) throw new Error("HTTP " + res.status);
    const rows = parseCSV(await res.text()).map(o => {
      // 時間原樣保留（試算表可能是 2027/2/21 9:10、下午 1:30 等寫法），網頁讀取時會統一換算成台灣時間
      if (s.eventId) o.event_id = s.eventId;
      if (o.delay_minutes === "") delete o.delay_minutes; else if (o.delay_minutes) o.delay_minutes = Number(o.delay_minutes);
      return o;
    });
    items = items.concat(rows); ok++;
    console.log(`✅ ${s.eventId || "共用試算表"}：${rows.length} 則`);
  } catch (e) {
    // 抓不到就沿用上次備份的那場活動公告，不要整個清掉
    const keep = s.eventId ? (old.items || []).filter(a => a.event_id === s.eventId) : [];
    items = items.concat(keep);
    console.log(`⚠️ ${s.eventId || "共用試算表"} 讀取失敗（${e.message}），沿用上次 ${keep.length} 則`);
  }
}
if (!ok) { console.log("全部讀取失敗，不更新檔案。"); process.exit(0); }
await writeFile(OUT, JSON.stringify({ updatedAt: new Date().toISOString(), items }, null, 2) + "\n");
console.log(`已寫入 ${items.length} 則公告`);

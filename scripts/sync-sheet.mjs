// 從 Google 試算表（發布為 CSV）抓公告，寫入 data/announcements.json
// 用法：SHEET_CSV_URL="https://docs.google.com/.../pub?output=csv" node scripts/sync-sheet.mjs
// GitHub Actions 每 3 天會自動跑一次（見 .github/workflows/refresh-data.yml）
import { writeFile } from "node:fs/promises";

const url = process.env.SHEET_CSV_URL;
if (!url) { console.log("未設定 SHEET_CSV_URL，略過。"); process.exit(0); }

const res = await fetch(url);
if (!res.ok) throw new Error("下載失敗 " + res.status);
const text = await res.text();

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
  const head = rows.shift().map(h => h.trim());
  return rows.filter(r => r.some(x => x.trim())).map(r => Object.fromEntries(head.map((h, i) => [h, (r[i] || "").trim()])));
}

const items = parseCSV(text).map(o => {
  // 時間原樣保留（試算表可能是 2027/2/21 9:10、下午 1:30 等寫法），網頁讀取時會統一換算成台灣時間
  if (o.delay_minutes === "") delete o.delay_minutes; else if (o.delay_minutes) o.delay_minutes = Number(o.delay_minutes);
  return o;
});
await writeFile("data/announcements.json",
  JSON.stringify({ updatedAt: new Date().toISOString(), items }, null, 2) + "\n");
console.log(`已寫入 ${items.length} 則公告`);

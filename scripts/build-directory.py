"""產生「縣市寺廟目錄」靜態頁 dir/*.html：每個縣市一頁，依鄉鎮區列出名冊裡的每一間廟，連到介紹頁。
純 HTML、不靠 JavaScript，Google 和慢手機都讀得到；也順便把這些頁加進 sitemap.xml。

用法：python scripts/build-directory.py
temples.json 更新後要跑一次（每月的 refresh-temples 會自動跑）。"""
import json, os, re
from collections import defaultdict
from html import escape
from datetime import date

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)
cfg = open("assets/js/config.js", encoding="utf-8").read()
BASE = ((re.search(r'publicBaseUrl:\s*"([^"]*)"', cfg) or [None, ""])[1] or "https://taiwan-indie-lab.github.io/temple-site").rstrip("/")
SLUG = {"臺北市": "taipei", "新北市": "new-taipei", "基隆市": "keelung", "桃園市": "taoyuan", "新竹市": "hsinchu-city", "新竹縣": "hsinchu-county",
        "苗栗縣": "miaoli", "臺中市": "taichung", "彰化縣": "changhua", "南投縣": "nantou", "雲林縣": "yunlin", "嘉義市": "chiayi-city",
        "嘉義縣": "chiayi-county", "臺南市": "tainan", "高雄市": "kaohsiung", "屏東縣": "pingtung", "宜蘭縣": "yilan", "花蓮縣": "hualien",
        "臺東縣": "taitung", "澎湖縣": "penghu", "金門縣": "kinmen", "連江縣": "lienchiang"}
ORDER = list(SLUG)

D = json.load(open("data/temples.json", encoding="utf-8"))
F = {f: i for i, f in enumerate(D["fields"])}
by = defaultdict(lambda: defaultdict(list))
for r in D["rows"]:
    c = r[F["county"]]
    if c in SLUG: by[c][r[F["district"]] or "其他"].append(r)

def page(title, desc, body, canonical):
    return f"""<!DOCTYPE html>
<html lang="zh-Hant-TW">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{escape(title)}｜廟會通</title>
  <meta name="description" content="{escape(desc)}">
  <link rel="canonical" href="{canonical}">
  <meta property="og:title" content="{escape(title)}｜廟會通">
  <meta property="og:description" content="{escape(desc)}">
  <meta property="og:image" content="{BASE}/assets/og.png">
  <meta name="theme-color" content="#b3261e">
  <link rel="icon" href="../assets/icons/icon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="../assets/css/style.css">
  <style>.dir-list {{ columns: 2 16em; column-gap: 24px; padding-left: 1.1em; }} .dir-list li {{ break-inside: avoid; margin: 3px 0; }}
  .dir-list small {{ color: var(--muted); }} section[id] {{ scroll-margin-top: 70px; }} .chips a {{ display: inline-block; margin: 3px 4px 3px 0; padding: 4px 10px; border-radius: 99px; background: #f3e6d8; text-decoration: none; color: inherit; }}</style>
</head>
<body>
  <header class="topbar"><a href="../index.html">‹ 全台地圖</a><h1>⛩️ 寺廟目錄</h1></header>
  <main class="wrap">{body}</main>
  <footer><p>資料來源：內政部全國宗教資訊系統（寺廟登記），每月更新；更新日期 {escape(str(D.get("updatedAt", "")))}。</p>
  <p><a href="../index.html">回全台地圖</a>・<a href="index.html">全部縣市</a></p></footer>
</body>
</html>
"""

os.makedirs("dir", exist_ok=True)
urls = [f"{BASE}/dir/index.html"]
for c in ORDER:
    ds = by.get(c)
    if not ds: continue
    n = sum(len(v) for v in ds.values())
    dl = sorted(ds.items(), key=lambda kv: -len(kv[1]))
    chips = "".join(f'<a href="#{escape(d)}">{escape(d)}（{len(v)}）</a>' for d, v in dl)
    secs = []
    for i, (d, v) in enumerate(dl):
        v.sort(key=lambda r: r[F["name"]])
        items = "".join(f'<li><a href="../temple.html?id={escape(r[F["id"]])}">{escape(r[F["name"]])}</a> <small>{escape(r[F["god"]] or "")}</small></li>' for r in v)
        secs.append(f'<section class="card" id="{escape(d)}"><h2>{escape(c + d)}（{len(v)} 間）</h2><ul class="dir-list">{items}</ul></section>')
    body = f'<section class="card hero"><h2>{escape(c)}寺廟一覽（{n:,} 間）</h2><p class="muted">依鄉鎮市區排列，點廟名看地址、電話、導航、附近的廟和主神生日。</p><div class="chips">{chips}</div></section>' + "".join(secs)
    slug = SLUG[c]
    open(f"dir/{slug}.html", "w", encoding="utf-8", newline="\n").write(
        page(f"{c}寺廟一覽（{n:,} 間）", f"{c}{len(ds)} 個鄉鎮市區、{n:,} 間登記寺廟的名單，含主祀神明，點進去看地址、電話與導航。", body, f"{BASE}/dir/{slug}.html"))
    urls.append(f"{BASE}/dir/{slug}.html")
cards = "".join(f'<a href="{SLUG[c]}.html">{escape(c)}（{sum(len(v) for v in by[c].values()):,}）</a>' for c in ORDER if by.get(c))
open("dir/index.html", "w", encoding="utf-8", newline="\n").write(page("全台寺廟目錄", f"全台 {len(D['rows']):,} 間登記寺廟，依縣市、鄉鎮市區排列。",
    f'<section class="card hero"><h2>全台寺廟目錄</h2><p class="muted">共 {len(D["rows"]):,} 間登記寺廟，選一個縣市：</p><div class="chips">{cards}</div></section>', f"{BASE}/dir/index.html"))

# sitemap：把目錄頁加進去（已經有就不重複）
if os.path.exists("sitemap.xml"):
    sm = open("sitemap.xml", encoding="utf-8").read()
    add = "".join(f"  <url><loc>{escape(u)}</loc><lastmod>{date.today().isoformat()}</lastmod></url>\n" for u in urls if f"<loc>{escape(u)}</loc>" not in sm)
    if add:
        sm = sm.replace("</urlset>", add + "</urlset>")
        open("sitemap.xml", "w", encoding="utf-8", newline="\n").write(sm)
print(f"完成：{len(urls) - 1} 個縣市目錄頁（dir/）")

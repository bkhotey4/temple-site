"""產生每場活動的「分享頁」s/活動id.html（和預覽圖 assets/og/活動id.png）。
LINE、FB 抓預覽卡時不會執行 JavaScript，所以每場活動要有一個寫好標題、日期、圖片的靜態頁；
信眾點進去會立刻轉到真正的活動頁。

用法：python scripts/build-share.py            （網址讀 assets/js/config.js 的 publicBaseUrl）
     python scripts/build-share.py https://網址
新增或修改活動後跑一次。Cloudflare Pages 的 Build command 填這行就會每次自動跑。
預覽圖需要 Pillow（pip install pillow）；沒裝也可以，會改用網站共用圖。"""
import html, json, os, re, sys
from datetime import datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)
cfg = open("assets/js/config.js", encoding="utf-8").read()
BASE = (sys.argv[1] if len(sys.argv) > 1 else (re.search(r'publicBaseUrl:\s*"([^"]*)"', cfg) or [None, ""])[1]).rstrip("/")
if not BASE.startswith("http"):
    sys.exit("找不到網址：先在 config.js 填 publicBaseUrl，或執行 python scripts/build-share.py https://網址")

events = json.load(open("data/events.json", encoding="utf-8"))["events"]
WEEK = "一二三四五六日"

def date_text(ev):
    s = datetime.fromisoformat(ev["start"]); e = datetime.fromisoformat(ev["end"])
    t = f"{s.year}/{s.month}/{s.day}（{WEEK[s.weekday()]}）"
    if e.date() != s.date():
        t += f"～{e.month}/{e.day}（{WEEK[e.weekday()]}）"
    return t + f" {s:%H:%M} 起"

# ---- 預覽圖（選用）----
FONT = None
for f in [os.environ.get("SHARE_FONT", ""), "C:/Windows/Fonts/msjhbd.ttc", "C:/Windows/Fonts/msjh.ttc", "/System/Library/Fonts/PingFang.ttc",
          "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc", "/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc"]:
    if f and os.path.exists(f):
        FONT = f; break
try:
    from PIL import Image, ImageDraw, ImageFont
except ImportError:
    Image = None

def fit(draw, text, size, maxw):
    while size > 20:
        font = ImageFont.truetype(FONT, size)
        if draw.textlength(text, font=font) <= maxw:
            return font
        size -= 4
    return ImageFont.truetype(FONT, size)

def make_image(ev, path):
    W, H = 1200, 630
    color = (ev.get("theme") or {}).get("color", "#b3261e")
    im = Image.new("RGB", (W, H), color); d = ImageDraw.Draw(im)
    d.rectangle([24, 24, W - 24, H - 24], outline="#f2c14e", width=6)
    d.text((80, 80), ev["temple"]["name"], font=fit(d, ev["temple"]["name"], 52, W - 160), fill="#ffe08a")
    d.text((80, 170), ev["title"], font=fit(d, ev["title"], 96, W - 160), fill="#ffffff")
    d.text((80, 330), date_text(ev), font=fit(d, date_text(ev), 56, W - 160), fill="#ffffff")
    if ev.get("region"):
        d.text((80, 410), ev["region"], font=fit(d, ev["region"], 48, W - 160), fill="#ffe7c2")
    d.text((80, 520), "廟會通｜節目時間・地點・交通" if ev.get("venue") else "廟會通｜路線・神轎大約到哪・交管", font=ImageFont.truetype(FONT, 36), fill="#ffe08a")
    im.save(path, optimize=True)

os.makedirs("s", exist_ok=True)
if Image and FONT:
    os.makedirs("assets/og", exist_ok=True)
made_img = 0
for ev in events:
    eid = ev["id"]
    img = f"{BASE}/assets/og.png"
    if Image and FONT:
        make_image(ev, f"assets/og/{eid}.png"); made_img += 1
        img = f"{BASE}/assets/og/{eid}.png"
    title = f'{ev["title"]}｜{ev["temple"]["name"]}'
    desc = f'{date_text(ev)}　{ev.get("region", "")}。{ev.get("summary", "")}'
    e = html.escape
    page = f"""<!DOCTYPE html>
<html lang="zh-Hant-TW"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(title)}</title>
<meta name="description" content="{e(desc)}">
<meta property="og:type" content="website">
<meta property="og:title" content="{e(title)}">
<meta property="og:description" content="{e(desc)}">
<meta property="og:image" content="{e(img)}">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="og:url" content="{e(BASE)}/s/{e(eid)}.html">
<meta name="twitter:card" content="summary_large_image">
<meta name="robots" content="noindex">
<link rel="canonical" href="{e(BASE)}/event.html?id={e(eid)}">
<script>
  var q = new URLSearchParams(location.search), to = q.get("to") === "recap" ? "recap" : "event";
  q.delete("to"); q.set("id", {json.dumps(eid)});
  location.replace("../" + to + ".html?" + q.toString());
</script>
</head><body style="font-family:sans-serif;padding:24px;font-size:20px">
<p><a href="../event.html?id={e(eid)}">{e(title)}：點這裡看活動資訊</a></p>
</body></html>
"""
    open(f"s/{eid}.html", "w", encoding="utf-8", newline="\n").write(page)
print(f"完成：{len(events)} 個分享頁" + (f"，{made_img} 張預覽圖" if made_img else "（沒有 Pillow 或中文字型，預覽圖用共用圖）"))

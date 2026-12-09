"""上線前跑一次：python scripts/prepare-deploy.py https://你的網址
- 把網址寫進 assets/js/config.js（分享連結、QR 用）
- 每一頁加上分享預覽圖（LINE / FB 需要完整網址）
- 產生 sitemap.xml 和 robots.txt（讓 Google 找得到 1.2 萬間寺廟頁）
換網址（例如從 GitHub Pages 換到 Cloudflare）時再跑一次即可。"""
import glob, json, os, re, sys
from datetime import date
from xml.sax.saxutils import escape

if len(sys.argv) < 2 or not sys.argv[1].startswith("http"):
    sys.exit("用法：python scripts/prepare-deploy.py https://你的網址")
BASE = sys.argv[1].rstrip("/")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)

# 1) config.js
p = "assets/js/config.js"
s = open(p, encoding="utf-8").read()
s = re.sub(r'publicBaseUrl:\s*"[^"]*"', f'publicBaseUrl: "{BASE}"', s)
open(p, "w", encoding="utf-8", newline="\n").write(s)

# 2) 分享預覽圖
OG = f'<meta property="og:image" content="{BASE}/assets/og.png">'
TW = '<meta name="twitter:card" content="summary_large_image">'
for f in glob.glob("*.html"):
    h = open(f, encoding="utf-8").read()
    h = re.sub(r'\s*<meta property="og:image"[^>]*>', "", h)
    h = re.sub(r'\s*<meta name="twitter:card"[^>]*>', "", h)
    h = h.replace('<meta name="theme-color"', f'{OG}\n  {TW}\n  <meta name="theme-color"', 1)
    open(f, "w", encoding="utf-8", newline="\n").write(h)

# 3) sitemap.xml + robots.txt
today = date.today().isoformat()
urls = [f"{BASE}/{x}" for x in ["index.html", "calendar.html", "routes.html", "guide.html", "for-temples.html"]]
ev = json.load(open("data/events.json", encoding="utf-8"))["events"]
urls += [f"{BASE}/event.html?id={e['id']}" for e in ev if not e.get("demo")]
T = json.load(open("data/temples.json", encoding="utf-8"))
i_id, i_lng = T["fields"].index("id"), T["fields"].index("lng")
urls += [f"{BASE}/temple.html?id={r[i_id]}" for r in T["rows"] if r[i_lng] is not None]
urls += [f"{BASE}/dir/{f}" for f in sorted(os.listdir("dir")) if f.endswith(".html")] if os.path.isdir("dir") else []
with open("sitemap.xml", "w", encoding="utf-8", newline="\n") as fp:
    fp.write('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n')
    for u in urls:
        fp.write(f"  <url><loc>{escape(u)}</loc><lastmod>{today}</lastmod></url>\n")
    fp.write("</urlset>\n")
open("robots.txt", "w", encoding="utf-8", newline="\n").write(
    f"User-agent: *\nAllow: /\nDisallow: /builder.html\nDisallow: /footprints.html\n\nSitemap: {BASE}/sitemap.xml\n")
print(f"完成：網址 {BASE}，sitemap {len(urls)} 個網址")

# 4) 每場活動的分享頁與預覽圖
import subprocess
subprocess.run([sys.executable, os.path.join("scripts", "build-share.py"), BASE], check=False)

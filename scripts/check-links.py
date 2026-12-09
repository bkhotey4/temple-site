"""站內連結檢查：所有 .html 裡的 href/src 指到的本站檔案都要存在，#錨點也要在目標頁找得到
（JS 畫出來的錨點：assets/js 裡寫死的 id="..." 都算有；JS 裡寫死的 xxx.html#錨點 也會檢查）。"""
import re, sys, os, glob
from urllib.parse import urlsplit, unquote

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)
# 由 JS 畫出來、HTML 原始碼裡看不到的 id：assets/js 裡寫死的 id="..." 都算
JS = {f: open(f, encoding="utf-8").read() for f in glob.glob("assets/js/*.js")}
JS_IDS = set(i for t in JS.values() for i in re.findall(r'\bid="([a-z][\w-]*)"', t))
pages = sorted(glob.glob("*.html") + glob.glob("dir/*.html"))
ids_cache = {}
def ids_of(path):
    if path not in ids_cache:
        try: s = open(path, encoding="utf-8").read()
        except OSError: s = ""
        ids_cache[path] = set(re.findall(r'\bid="([^"]+)"', s)) | JS_IDS
    return ids_cache[path]

bad = []
for page in pages:
    if page in ("404.html",): continue
    s = open(page, encoding="utf-8").read()
    s = re.sub(r"<script\b[^>]*>.*?</script>", "", s, flags=re.S)   # 內嵌 JS 裡的樣板字串不算
    for m in re.finditer(r'\b(?:href|src)="([^"]+)"', s):
        u = m.group(1)
        if re.match(r"^(https?:|mailto:|tel:|webcal:|data:|javascript:|//)", u) or "${" in u: continue
        sp = urlsplit(u)
        target = os.path.normpath(os.path.join(os.path.dirname(page), unquote(sp.path))) if sp.path else page
        if sp.path.endswith("/") or sp.path == "": target = target if sp.path == "" else os.path.join(target, "index.html")
        if not os.path.exists(target):
            bad.append(f"{page}: 找不到檔案 {u}"); continue
        if sp.fragment and target.endswith(".html") and sp.fragment not in ids_of(target):
            bad.append(f"{page}: {target} 裡沒有 #{sp.fragment}")
# JS 裡寫死的「xxx.html#錨點」也檢查
for f, t in JS.items():
    for m in re.finditer(r'["`]([a-z][\w-]*\.html)(?:#([a-z][\w-]*))?["`?]', t):
        pg, frag = m.group(1), m.group(2)
        if not os.path.exists(pg): bad.append(f"{f}: 找不到檔案 {pg}")
        elif frag and frag not in ids_of(pg): bad.append(f"{f}: {pg} 裡沒有 #{frag}")
for b in bad: print("❌", b)
print(f"✅ 站內連結 {len(pages)} 頁都正常" if not bad else f"❌ {len(bad)} 個壞連結")
sys.exit(1 if bad else 0)

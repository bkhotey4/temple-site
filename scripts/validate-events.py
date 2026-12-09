"""檢查 data/events.json 有沒有填錯（貼資料時最常出錯的地方），用中文說明哪一場、哪一欄、怎麼改。
用法：python scripts/validate-events.py        有錯會回傳失敗（GitHub 上會顯示紅色 ✗），只有提醒則照常通過。
GitHub Actions（site-check.yml）每次推上來都會自動跑。"""
import json, re, sys
from datetime import datetime

PATH = "data/events.json"
errors, warns = [], []
E = lambda where, msg: errors.append(f"❌ {where}：{msg}")
W = lambda where, msg: warns.append(f"⚠️ {where}：{msg}")

try:
    raw = open(PATH, encoding="utf-8").read()
except FileNotFoundError:
    sys.exit(f"找不到 {PATH}")
try:
    data = json.loads(raw)
except json.JSONDecodeError as e:
    line = raw.splitlines()[e.lineno - 1] if e.lineno - 1 < len(raw.splitlines()) else ""
    print(f"❌ events.json 格式壞掉：第 {e.lineno} 行第 {e.colno} 個字附近（{e.msg}）\n   這一行是：{line.strip()[:120]}\n"
          "   常見原因：兩個活動之間少了逗號「,」、最後一個多了逗號、引號沒有成對、用了全形引號「」或“”。")
    sys.exit(1)

ISO = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(\+08:00|Z|[+-]\d{2}:\d{2})$")
def t(where, field, v, need=True):
    if v in (None, ""):
        if need: E(where, f"沒有填「{field}」")
        return None
    if not isinstance(v, str) or not ISO.match(v):
        E(where, f"「{field}」格式不對：{v!r}，要像 2027-02-20T07:00:00+08:00"); return None
    if not v.endswith("+08:00"): W(where, f"「{field}」不是台灣時間（+08:00）：{v}")
    return datetime.fromisoformat(v.replace("Z", "+00:00"))

def ll(where, o, need=True):
    lat, lng = o.get("lat"), o.get("lng")
    if lat is None or lng is None:
        if need: E(where, "沒有座標（lat／lng），請到產生器的地圖上點位置")
        return
    if not isinstance(lat, (int, float)) or not isinstance(lng, (int, float)):
        E(where, f"座標要是數字，不要加引號：lat={lat!r} lng={lng!r}"); return
    if not (21.8 <= lat <= 26.5 and 118 <= lng <= 122.2):
        if 21.8 <= lng <= 26.5 and 118 <= lat <= 122.2: E(where, f"緯度和經度填反了（lat={lat}, lng={lng}）")
        else: E(where, f"座標不在台灣（lat={lat}, lng={lng}）")

events = data.get("events")
if not isinstance(events, list): print("❌ events.json 最外層要有 \"events\": [ … ]"); sys.exit(1)
ids = {}
STOP_T = {"start", "stop", "rest", "end"}
POI_T = {"food", "toilet", "parking", "firstaid"}
for n, ev in enumerate(events, 1):
    eid = ev.get("id") or f"第 {n} 場"
    w = f"活動「{eid}」"
    if not ev.get("id"): E(w, "沒有 id")
    elif not re.fullmatch(r"[A-Za-z0-9_-]+", ev["id"]): E(w, "id 只能用英文、數字、- 和 _（會放在網址裡）")
    elif ev["id"] in ids: E(w, f"id 和第 {ids[ev['id']]} 場重複")
    else: ids[ev["id"]] = n
    if not ev.get("title"): E(w, "沒有活動名稱 title")
    s, e = t(w, "start", ev.get("start")), t(w, "end", ev.get("end"))
    if s and e and e <= s: E(w, "結束時間 end 比開始時間 start 早")
    if s and e and (e - s).days > 20: W(w, f"活動長達 {(e - s).days} 天，日期有填對嗎？")
    tp = ev.get("temple") or {}
    if not tp.get("name"): E(w, "temple 裡沒有廟名 name")
    ll(w + " 的廟", tp, need=False)
    if ev.get("liveCsv") and not str(ev["liveCsv"]).startswith("https://"): E(w, "liveCsv 要是 https:// 開頭的 Google 試算表發布網址")
    if ev.get("liveUrl") and not str(ev["liveUrl"]).startswith("https://"): E(w, "liveUrl（直播網址）要是 https:// 開頭")
    if ev.get("status") and ev["status"] not in ("cancelled", "postponed", "scheduled", "取消", "延期", "照常"):
        E(w, f"status 只能是 cancelled（取消）、postponed（延期）或留空：{ev['status']!r}")
    stops = ev.get("stops") or []
    if len(stops) < 2: E(w, "停駕點 stops 至少要 2 站（起駕、回駕）")
    prev = None
    for i, st in enumerate(stops, 1):
        sw = f"{w} 第 {i} 站「{st.get('name', '')}」"
        if not st.get("name"): E(sw, "沒有站名 name")
        et = t(sw, "eta", st.get("eta"))
        ll(sw, st)
        if st.get("type") and st["type"] not in STOP_T: E(sw, f"type 要是 start／stop／rest／end 其中之一：{st['type']!r}")
        if et and prev and et < prev: E(sw, "預計時間比上一站早，順序或時間有誤")
        if et and s and e and not (s.replace(hour=0, minute=0) <= et <= e.replace(hour=23, minute=59)): W(sw, "時間不在活動日期內")
        prev = et or prev
    for i, p in enumerate(ev.get("pois") or [], 1):
        pw = f"{w} 設施第 {i} 個「{p.get('name', '')}」"
        if p.get("type") not in POI_T: E(pw, f"type 要是 food／toilet／parking／firstaid：{p.get('type')!r}")
        ll(pw, p)
    for i, a in enumerate(ev.get("announcements") or [], 1):
        aw = f"{w} 公告第 {i} 則"
        t(aw, "time", a.get("time"))
        if not a.get("text"): E(aw, "沒有內容 text")
    for i, s2 in enumerate(ev.get("sources") or [], 1):
        if not str(s2.get("url", "")).startswith("http"): E(f"{w} 官方來源第 {i} 個", "url 要是 http 開頭的網址")

for m in warns: print(m)
for m in errors: print(m)
if errors:
    print(f"\n共 {len(errors)} 個錯誤要修正（{len(warns)} 個提醒）。")
    sys.exit(1)
print(f"✅ events.json 檢查通過：{len(events)} 場活動" + (f"，{len(warns)} 個提醒" if warns else ""))

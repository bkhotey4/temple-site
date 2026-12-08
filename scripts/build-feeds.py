"""產生可「訂閱」的廟會行事曆 feeds/*.ics：全台一個、各縣市各一個。
信眾在 Google 日曆／iPhone 行事曆訂閱一次，之後有新活動、改時間、取消都會自動更新（手機約半天到一天同步一次）。

用法：python scripts/build-feeds.py            （網址讀 assets/js/config.js 的 publicBaseUrl）
     python scripts/build-feeds.py https://網址
GitHub Actions 每 3 天、以及 events.json 有變動時會自動跑。
只放正式活動（範例 demo 不放），結束超過 30 天的不放。"""
import json, os, re, sys
from datetime import datetime, timedelta, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)
cfg = open("assets/js/config.js", encoding="utf-8").read()
BASE = (sys.argv[1] if len(sys.argv) > 1 else (re.search(r'publicBaseUrl:\s*"([^"]*)"', cfg) or [None, ""])[1]).rstrip("/")
if not BASE.startswith("http"):
    BASE = "https://bkhotey4.github.io/temple-site"

events = json.load(open("data/events.json", encoding="utf-8"))["events"]
try:
    ann = json.load(open("data/announcements.json", encoding="utf-8")).get("items", [])
except Exception:
    ann = []
TW = timezone(timedelta(hours=8))
now = datetime.now(TW)

def ev_status(v):
    s = str(v or "").strip().lower()
    if re.fullmatch(r"cancel|cancelled|canceled|取消|停辦", s): return "cancelled"
    if re.fullmatch(r"postpone|postponed|延期|延期舉行|改期", s): return "postponed"
    if s == "" or re.fullmatch(r"scheduled|normal|照常|照常舉行|恢復|恢復舉行", s): return ""
    return None

def status_of(ev):
    st = ev_status(ev.get("status")) or ""
    rows = [a for a in ann if a.get("event_id") == ev["id"] and not a.get("poi") and ev_status(a.get("status")) is not None and a.get("status")]
    rows = [a for a in rows if a.get("time")]
    if rows:
        def t(a):
            try: return datetime.fromisoformat(str(a["time"]).replace("/", "-"))
            except Exception: return datetime.min.replace(tzinfo=TW)
        last = max(rows, key=t)
        if t(last) <= now: st = ev_status(last["status"])
    return st

def esc(s):
    return re.sub(r"([,;\\])", r"\\\1", str(s or "")).replace("\n", "\\n")

def fold(line):
    # RFC 5545：每行最多 75 bytes，續行開頭空一格
    b = line.encode("utf-8"); out = []
    while len(b) > 75:
        cut = 75
        while cut and (b[cut] & 0xC0) == 0x80: cut -= 1
        out.append(b[:cut].decode("utf-8")); b = b" " + b[cut:]
    out.append(b.decode("utf-8"))
    return "\r\n".join(out)

def utc(s):
    return datetime.fromisoformat(s).astimezone(timezone.utc).strftime("%Y%m%dT%H%M%SZ")

def county(ev):
    r = (ev.get("region") or ev.get("temple", {}).get("address") or "").replace("台", "臺")
    return r[:3] if len(r) >= 3 and r[2] in "市縣" else ""

def vevent(ev):
    st = status_of(ev)
    url = f"{BASE}/event.html?id={ev['id']}"
    stops = "\n".join(f"{datetime.fromisoformat(s['eta']).strftime('%m/%d %H:%M')} {s['name']}" for s in ev.get("stops", []))
    title = ("【已取消】" if st == "cancelled" else "【延期】" if st == "postponed" else "") + f"{ev['temple']['name']} {ev['title']}"
    desc = f"{ev.get('summary', '')}\n\n即時位置、交管、公告：{url}\n\n預定行程：\n{stops}"
    L = ["BEGIN:VEVENT", f"UID:{ev['id']}@temple-site", f"DTSTAMP:{now.astimezone(timezone.utc):%Y%m%dT%H%M%SZ}",
         f"DTSTART:{utc(ev['start'])}", f"DTEND:{utc(ev['end'])}", f"SUMMARY:{esc(title)}", f"DESCRIPTION:{esc(desc)}",
         f"LOCATION:{esc(ev['temple'].get('address') or ev.get('region') or ev['temple']['name'])}", f"URL:{url}",
         "STATUS:" + ("CANCELLED" if st == "cancelled" else "TENTATIVE" if st == "postponed" else "CONFIRMED")]
    t = ev["temple"]
    if t.get("lat") is not None: L.append(f"GEO:{t['lat']};{t['lng']}")
    if not st:
        L += ["BEGIN:VALARM", "ACTION:DISPLAY", f"DESCRIPTION:{esc(title)}", "TRIGGER:-P1D", "END:VALARM"]
    L.append("END:VEVENT")
    return L

def write(path, name, evs):
    L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//temple-site//feeds//TW", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
         f"X-WR-CALNAME:{esc(name)}", "X-WR-TIMEZONE:Asia/Taipei", "REFRESH-INTERVAL;VALUE=DURATION:PT12H", "X-PUBLISHED-TTL:PT12H"]
    for ev in evs: L += vevent(ev)
    L.append("END:VCALENDAR")
    with open(path, "w", encoding="utf-8", newline="") as fp:
        fp.write("\r\n".join(fold(x) for x in L) + "\r\n")

real = [e for e in events if not e.get("demo") and datetime.fromisoformat(e["end"]) >= now - timedelta(days=30)]
os.makedirs("feeds/event", exist_ok=True)
for d in ["feeds", "feeds/event"]:
    for f in os.listdir(d):
        if f.endswith(".ics"): os.remove(os.path.join(d, f))
# 每場活動自己一個：從活動頁「加入行事曆」訂閱，廟方改時間或取消時，信眾手機上的那一筆也會跟著改
for e in real:
    write(f"feeds/event/{e['id']}.ics", f"{e['temple']['name']} {e['title']}", [e])
write("feeds/all.ics", "全台廟會遶境（廟會通）", real)
counties = {}
for e in real:
    c = county(e)
    if c: counties.setdefault(c, []).append(e)
for c, evs in counties.items():
    write(f"feeds/{c}.ics", f"{c}廟會遶境（廟會通）", evs)
json.dump({"updatedAt": now.isoformat(timespec="seconds"), "all": len(real), "events": [e["id"] for e in real], "counties": {c: len(v) for c, v in sorted(counties.items())}},
          open("feeds/index.json", "w", encoding="utf-8", newline="\n"), ensure_ascii=False, indent=1)
print(f"完成：全台 {len(real)} 場，{len(counties)} 個縣市")

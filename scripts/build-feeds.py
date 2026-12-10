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
    BASE = "https://taiwan-indie-lab.github.io/temple-site"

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

# ---- 初一十五／初二十六（做牙）拜拜提醒：農曆月首表直接讀 common.js 的 LUNAR_TABLE（和網頁同一份）----
# 從今年 1/1 起到表的最後；DTSTAMP 固定，內容一年才變一次，不會每次都產生新 commit
MN = ["", "正月", "二月", "三月", "四月", "五月", "六月", "七月", "八月", "九月", "十月", "冬月", "臘月"]
DAYS = {1: "初一", 2: "初二", 15: "十五", 16: "十六"}
common = open("assets/js/common.js", encoding="utf-8").read()
table = re.search(r'LUNAR_TABLE = "([0-9,]+)"', common).group(1).split(",")
y0 = datetime(now.year, 1, 1).date()
def lunar_feed(path, name, days, label):
    L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//temple-site//feeds//TW", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
         f"X-WR-CALNAME:{esc(name)}", "X-WR-TIMEZONE:Asia/Taipei", "REFRESH-INTERVAL;VALUE=DURATION:P7D", "X-PUBLISHED-TTL:P7D"]
    n = 0
    for x in table:
        start = datetime(int(x[:4]), int(x[4:6]), int(x[6:8])).date()
        m, leap = int(x[8:10]), x[10] == "1"
        for d in days:
            day = start + timedelta(days=d - 1)
            if day < y0: continue
            nx = day + timedelta(days=1)
            mon = ("閏" if leap else "") + MN[m]
            title = label(m, d, leap) + f"（農曆{mon}{DAYS[d]}）"
            L += ["BEGIN:VEVENT", f"UID:lunar-{day:%Y%m%d}-{d}@temple-site", f"DTSTAMP:{y0:%Y%m%d}T000000Z",
                  f"DTSTART;VALUE=DATE:{day:%Y%m%d}", f"DTEND;VALUE=DATE:{nx:%Y%m%d}", f"SUMMARY:{esc(title)}",
                  f"DESCRIPTION:{esc('附近的廟：' + BASE + '/index.html' + chr(10) + '神明生日行事曆：' + BASE + '/calendar.html')}",
                  "TRANSP:TRANSPARENT",
                  "BEGIN:VALARM", "ACTION:DISPLAY", f"DESCRIPTION:{esc(title)}", "TRIGGER:-PT4H", "END:VALARM", "END:VEVENT"]
            n += 1
    L.append("END:VCALENDAR")
    with open(path, "w", encoding="utf-8", newline="") as fp:
        fp.write("\r\n".join(fold(x) for x in L) + "\r\n")
    return n
def l115(m, d, leap):
    if m == 1 and d == 1 and not leap: return "🧧 春節・初一拜拜"
    if m == 1 and d == 15 and not leap: return "🏮 元宵・十五拜拜"
    if m == 7 and d == 15 and not leap: return "🙏 中元・十五拜拜"
    return "🙏 初一拜拜" if d == 1 else "🙏 十五拜拜"
def l216(m, d, leap):
    if m == 2 and d == 2 and not leap: return "🧧 頭牙（拜土地公）"
    if m == 12 and d == 16 and not leap: return "🧧 尾牙（拜土地公）"
    return "🧧 初二做牙" if d == 2 else "🧧 十六做牙"
nl = lunar_feed("feeds/lunar-1-15.ics", "初一十五拜拜提醒（廟會通）", [1, 15], l115)
lunar_feed("feeds/lunar-2-16.ics", "初二十六做牙提醒（廟會通）", [2, 16], l216)

# ---- 觀光署公告的民俗慶典（data/festivals.json）：全天事件、可跨多天，前 7 天和前 1 天提醒 ----
def gov_feed():
    try:
        d = json.load(open("data/festivals.json", encoding="utf-8"))
    except Exception:
        return 0
    L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//temple-site//feeds//TW", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
         "X-WR-CALNAME:全台民俗慶典（觀光署公告・廟會通）", "X-WR-TIMEZONE:Asia/Taipei", "REFRESH-INTERVAL;VALUE=DURATION:P1D", "X-PUBLISHED-TTL:P1D"]
    n = 0
    # 本站人工查證的大型廟會（data/major-fests.json，觀光署沒收的）也一起放進訂閱
    try:
        extra = [dict(x, curated=True) for x in json.load(open("data/major-fests.json", encoding="utf-8")).get("items", [])]
    except Exception:
        extra = []
    for x in d.get("items", []) + extra:
        try:
            s = datetime.fromisoformat(x["start"]).astimezone(TW)
            e = datetime.fromisoformat(x.get("end") or x["start"]).astimezone(TW)
        except Exception:
            continue
        if e < s: e = s
        # 結束寫「當天 00:00」代表那天整天都有（和網頁的算法一樣）
        last = e.date() if not (e.hour == 0 and e.minute == 0 and e.date() > s.date()) else e.date()
        if last < (now - timedelta(days=30)).date(): continue
        desc = (x.get("desc") or "") + ("\n" + x["url"] if x.get("url") else "") + ("\n本站查證：" + x.get("basis", "") + "；來源 " + x.get("srcName", "") if x.get("curated") else "\n資料來源：交通部觀光署") + "（日期以主辦單位公告為準）"
        L += ["BEGIN:VEVENT", f"UID:gov-fest-{x['id']}@temple-site", f"DTSTAMP:{now.astimezone(timezone.utc):%Y%m%dT%H%M%SZ}",
              f"DTSTART;VALUE=DATE:{s.date():%Y%m%d}", f"DTEND;VALUE=DATE:{last + timedelta(days=1):%Y%m%d}",
              f"SUMMARY:{esc('🎉 ' + x['name'])}", f"DESCRIPTION:{esc(desc)}", f"LOCATION:{esc(x.get('address') or x.get('city') or '')}", "TRANSP:TRANSPARENT"]
        if x.get("lat") is not None: L.append(f"GEO:{x['lat']};{x['lng']}")
        if x.get("url"): L.append(f"URL:{x['url']}")
        L += ["BEGIN:VALARM", "ACTION:DISPLAY", f"DESCRIPTION:{esc(x['name'])}", "TRIGGER:-P7D", "END:VALARM",
              "BEGIN:VALARM", "ACTION:DISPLAY", f"DESCRIPTION:{esc(x['name'])}", "TRIGGER:-P1D", "END:VALARM", "END:VEVENT"]
        n += 1
    L.append("END:VCALENDAR")
    with open("feeds/gov-fest.ics", "w", encoding="utf-8", newline="") as fp:
        fp.write("\r\n".join(fold(x) for x in L) + "\r\n")
    return n
ng = gov_feed()

json.dump({"updatedAt": now.isoformat(timespec="seconds"), "lunar": ["lunar-1-15", "lunar-2-16"], "govFest": ng, "all": len(real), "events": [e["id"] for e in real], "counties": {c: len(v) for c, v in sorted(counties.items())}},
          open("feeds/index.json", "w", encoding="utf-8", newline="\n"), ensure_ascii=False, indent=1)
print(f"完成：全台 {len(real)} 場，{len(counties)} 個縣市；初一十五提醒 {nl} 天；觀光署慶典 {ng} 個")

"""檢查每場活動的「相關官方來源」網頁有沒有變動（廟方網站、區公所、警察分局…）。
有新公告、而且看起來跟這場活動有關（提到廟名、地區或活動日期，並有遶境、管制、改道等字眼），
就自動寫進 data/auto-announcements.json，活動頁會顯示「自動擷取自○○，以原文為準」並附原文連結。
抓錯的話，到 data/auto-announcements.json 把那一筆刪掉即可（不會再被加回來）。

用法：python scripts/check-sources.py            （只檢查還沒結束的正式活動）
     python scripts/check-sources.py --demo     （連範例活動也檢查，測試用）
     python scripts/check-sources.py --soon     （只看 7 天內的活動；GitHub Actions 每小時跑一次）
結果：.source-watch/report.md（有變動才會有內容）；狀態存在 .source-watch/state.json
GitHub Actions 每 3 天會跑一次，有變動會開一張 Issue 當紀錄，方便你檢查有沒有抓錯。
臉書粉專要登入才看得到，無法自動檢查，報告裡會列出來請你手動看。"""
import hashlib, html, json, os, re, sys, urllib.request
from datetime import datetime, timedelta, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)
TZ = timezone(timedelta(hours=8))
NOW = datetime.now(TZ)
DIR = ".source-watch"
os.makedirs(DIR, exist_ok=True)
STATE_P = os.path.join(DIR, "state.json")
state = json.load(open(STATE_P, encoding="utf-8")) if os.path.exists(STATE_P) else {}
include_demo = "--demo" in sys.argv
soon_only = "--soon" in sys.argv   # 只看 7 天內開始或進行中的活動（每小時檢查用）

def norm(raw):
    t = re.sub(r"(?is)<(script|style|noscript|svg)[^>]*>.*?</\1>", " ", raw)
    t = re.sub(r"(?s)<!--.*?-->", " ", t)
    t = re.sub(r"(?i)<br\s*/?>|</(p|div|li|tr|h\d)>", "\n", t)
    t = html.unescape(re.sub(r"<[^>]+>", " ", t))
    lines = []
    for ln in t.split("\n"):
        ln = re.sub(r"\s+", " ", ln).strip()
        # 拿掉每次都會變的東西（瀏覽人次）；時鐘在比對時忽略，見 key()
        if not ln or re.search(r"瀏覽人次|訪客人數|在線人數|累計瀏覽|今日瀏覽|上線人數", ln) or len(ln) < 4:
            continue
        lines.append(ln)
    return lines

def key(ln):
    """比對用：去掉時鐘（像 10:22:01），避免網頁上的現在時間造成誤報"""
    return re.sub(r"\d{1,2}:\d{2}:\d{2}", "", ln).strip()

def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (temple-site source watch)", "Accept-Language": "zh-TW"})
    with urllib.request.urlopen(req, timeout=30) as r:
        raw = r.read(3_000_000)
        cs = r.headers.get_content_charset() or "utf-8"
    for enc in (cs, "utf-8", "big5", "cp950"):
        try: return raw.decode(enc)
        except (LookupError, UnicodeDecodeError): pass
    return raw.decode("utf-8", "ignore")

def sources(ev):
    out = []
    if ev.get("temple", {}).get("facebook"): out.append(("廟方臉書", ev["temple"]["facebook"]))
    for s in ev.get("sources", []): out.append((s.get("name") or s.get("kind", ""), s["url"]))
    for t in ev.get("traffic", []):
        src = t.get("source")
        if isinstance(src, dict) and src.get("url"): out.append((src.get("title") or "交管公告", src["url"]))
    seen, res = set(), []
    for n, u in out:
        if u and u not in seen: seen.add(u); res.append((n, u))
    return res

events = json.load(open("data/events.json", encoding="utf-8"))["events"]
AUTO_P = os.path.join("data", "auto-announcements.json")
auto = json.load(open(AUTO_P, encoding="utf-8")) if os.path.exists(AUTO_P) else {"note": "官方來源自動擷取的公告。抓錯就把該筆刪掉。", "items": []}
published = []

KEY = re.compile(r"遶境|繞境|進香|出巡|起駕|回駕|駐駕|停駕|安座|管制|封閉|封路|改道|替代道路|禁止通行|禁行|停車|接駁|延後|延期|取消|暫停|改期|活動|祭典|廟會|陣頭")
def relevant(line, ev):
    """保守判斷：要有活動字眼，而且提到這場活動的廟名、地區或日期"""
    if not (8 <= len(line) <= 200) or not KEY.search(line):
        return False
    t = ev.get("temple", {})
    core = re.sub(r"（.*?）|\(.*?\)", "", t.get("name", ""))
    hints = [core, core[-3:] if len(core) >= 3 else "", (ev.get("region") or "")[3:], ev.get("title", "")[-6:]]
    try:
        st, en = datetime.fromisoformat(ev["start"]), datetime.fromisoformat(ev["end"])
        d = st
        while d.date() <= en.date():
            hints += [f"{d.month}/{d.day}", f"{d.month}月{d.day}日", f"{d.month}月{d.day}號"]
            d += timedelta(days=1)
    except Exception:
        pass
    return any(h and len(h) >= 2 and h in line for h in hints)
changed, manual, failed, first = [], [], [], 0
for ev in events:
    if ev.get("demo") and not include_demo: continue
    if datetime.fromisoformat(ev["end"]) < NOW - timedelta(days=1): continue
    if soon_only and datetime.fromisoformat(ev["start"]) > NOW + timedelta(days=7): continue
    for name, url in sources(ev):
        label = f'{ev["title"]}｜{name}'
        if re.search(r"facebook\.com|fb\.me|instagram\.com|line\.me", url):
            manual.append((label, url)); continue
        try:
            lines = norm(fetch(url))
        except Exception as e:
            failed.append((label, url, str(e)[:80])); continue
        keys = [key(l) for l in lines]
        h = hashlib.sha256("\n".join(keys).encode()).hexdigest()
        old = state.get(url)
        cache_p = os.path.join(DIR, hashlib.md5(url.encode()).hexdigest() + ".txt")
        if not old:
            first += 1
        elif old["hash"] != h:
            prev = set(open(cache_p, encoding="utf-8").read().split("\n")) if os.path.exists(cache_p) else set()
            fresh = [l for l in lines if key(l) not in prev]
            changed.append((label, url, fresh[:8]))
            for l in [l for l in fresh if relevant(l, ev)][:3]:
                aid = hashlib.md5((ev["id"] + url + l).encode()).hexdigest()[:10]
                if any(a["id"] == aid for a in auto["items"]): continue
                item = {"id": aid, "event_id": ev["id"], "time": NOW.isoformat(timespec="minutes"), "level": "info",
                        "text": l[:200], "auto": True, "source": name, "url": url}
                if re.search(r"管制|封閉|封路|改道|禁止通行|禁行|延後|延期|取消|暫停|改期", l): item["level"] = "warn"
                auto["items"].append(item); published.append((label, item))
            old["changedAt"] = NOW.isoformat(timespec="minutes")
        # 不記錄每次的檢查時間：沒變動就不會產生新 commit（每小時檢查時才不會每小時都推一次、重建網站）
        state[url] = {"hash": h, "changedAt": (old or {}).get("changedAt", ""), "event": ev["id"]}
        open(cache_p, "w", encoding="utf-8", newline="\n").write("\n".join(keys[:3000]))

json.dump(state, open(STATE_P, "w", encoding="utf-8", newline="\n"), ensure_ascii=False, indent=1)
# 已結束超過 30 天的活動，自動公告就清掉
ended = {e["id"] for e in events if datetime.fromisoformat(e["end"]) < NOW - timedelta(days=30)}
auto["items"] = [a for a in auto["items"] if a["event_id"] not in ended]
json.dump(auto, open(AUTO_P, "w", encoding="utf-8", newline="\n"), ensure_ascii=False, indent=1)
rep = []
if published:
    rep.append(f"## ✅ 已自動上到活動頁：{len(published)} 則\n")
    rep.append("抓錯的話，到 `data/auto-announcements.json` 刪掉該筆（依 id 找），推上去就會消失。\n")
    for label, it in published:
        rep.append(f"- **{label}**（id `{it['id']}`）：{it['text'][:120]}")
    rep.append("")
if changed:
    rep.append(f"## 🔔 有 {len(changed)} 個官方來源有變動（沒提到這場活動的內容不會自動上架，請自己看一下）\n")
    for label, url, nl in changed:
        rep.append(f"- **{label}**　{url}")
        for l in nl: rep.append(f"  - 新出現：{l[:120]}")
    rep.append("")
if manual:
    rep.append("## 👀 這些要手動看（臉書等需要登入）\n")
    rep += [f"- {label}　{url}" for label, url in manual]
    rep.append("")
if failed:
    rep.append("## ⚠️ 打不開的網址（可能網站暫時故障或網址換了）\n")
    rep += [f"- {label}　{url}（{err}）" for label, url, err in failed]
open(os.path.join(DIR, "report.md"), "w", encoding="utf-8", newline="\n").write(
    (f"# 官方來源檢查 {NOW:%Y/%m/%d %H:%M}\n\n" + "\n".join(rep) + "\n") if rep else "")
print(f"檢查完成：自動上架 {len(published)}、變動 {len(changed)}、第一次記錄 {first}、手動 {len(manual)}、打不開 {len(failed)}")
if rep: print("\n".join(rep))
# 讓 GitHub Actions 知道要不要開 Issue
if os.environ.get("GITHUB_OUTPUT"):
    # 每小時檢查時，只有真的有變動才開 Issue；網站打不開（常常只是暫時故障）留到每 3 天那次再一起提醒，避免每小時一張 Issue
    notify = bool(changed or published or (failed and not soon_only))
    open(os.environ["GITHUB_OUTPUT"], "a").write(f"changed={'true' if notify else 'false'}\n")

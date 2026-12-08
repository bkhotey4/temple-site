"""下載交通部觀光署「觀光資訊資料庫－活動」（政府資料開放授權第1版），
篩出宮廟、民俗慶典相關活動，存成 data/festivals.json。
用法：python scripts/fetch-festivals.py        （建議每 3 天跑一次，GitHub Actions 已排程）
資料集：https://data.gov.tw/dataset/7778"""
import io, json, os, re, sys, urllib.request, zipfile
from datetime import datetime, timedelta, timezone

URL = "https://media.taiwan.net.tw/XMLReleaseAll_public/v2.0/Zh_tw/Event-json.zip"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TZ = timezone(timedelta(hours=8))

STRONG = re.compile(r"媽祖|遶境|繞境|進香|王船|迎王|王醮|建醮|醮典|神明|聖誕|千秋|神誕|祖師|城隍|保生大帝|關聖|關公|玄天上帝|三山國王|義民|福德|土地公|"
                    r"天公|玉皇|觀音|中元|普渡|普度|搶孤|放水燈|炸寒單|蜂炮|陣頭|藝閣|廟會|宮廟|廟宇|宗教|民俗|祭典|祈福|迓|謁祖|刈香|香科|平安祭|鹽水|"
                    r"燒王船|搶旗|犁頭|開漳聖王|清水祖師|廣澤尊王|太子爺|中壇元帥|王爺|千歲|天后|天上聖母|佛誕|浴佛|法會")
TEMPLE = re.compile(r"[^\s迷故龍]?(宮|廟|殿|寺|壇|堂)")
EXCLUDE = re.compile(r"迷宮|故宮|龍宮|天堂|教堂|禮拜堂|殿堂|講堂|音樂|馬拉松|路跑|市集|花季|燈會$|耶誕|聖誕節|聖誕樹|聖誕燈|聖誕市集|聖誕嘉年華|跨年|啤酒|電影")

def text(v):
    if isinstance(v, str): return v
    if isinstance(v, dict): return " ".join(text(x) for x in v.values())
    if isinstance(v, list): return " ".join(text(x) for x in v)
    return ""

def first(v, *keys):
    for k in keys:
        if isinstance(v, dict) and v.get(k): return v[k]
    return ""

def main():
    print("下載中…", URL)
    raw = urllib.request.urlopen(urllib.request.Request(URL, headers={"User-Agent": "temple-site-data-sync"}), timeout=120).read()
    z = zipfile.ZipFile(io.BytesIO(raw))
    name = [n for n in z.namelist() if n.lower().endswith(".json")][0]
    data = json.loads(z.read(name).decode("utf-8-sig"))
    # 找出活動陣列（觀光資料標準 V2.x 外層包裝可能不同）
    def find_list(o):
        if isinstance(o, list) and o and isinstance(o[0], dict) and ("EventName" in o[0] or "Name" in o[0]): return o
        if isinstance(o, dict):
            for v in o.values():
                r = find_list(v)
                if r: return r
        return None
    items = find_list(data) or []
    print("全部活動", len(items))
    if "--dump" in sys.argv:
        print(json.dumps(items[0], ensure_ascii=False, indent=1)[:3000]); return

    now = datetime.now(TZ)
    out, seen = [], set()
    for it in items:
        nm = (it.get("EventName") or it.get("Name") or "").strip()
        desc = (it.get("Description") or "").strip()
        hay = nm + " " + desc[:400] + " " + text(it.get("EventClasses")) + " " + text(it.get("Organizations"))
        if EXCLUDE.search(nm): continue
        # 「聖誕」多半是耶誕活動，除非同時提到神明
        if "聖誕" in nm and not re.search(r"媽祖|聖母|大帝|王爺|千歲|祖師|帝君|菩薩|佛|神|宮|廟", nm.replace("聖誕節", "")): continue
        if not (STRONG.search(nm) or (TEMPLE.search(nm) and not EXCLUDE.search(nm)) or (STRONG.search(hay) and TEMPLE.search(hay))): continue
        try:
            st = datetime.fromisoformat((it.get("StartDateTime") or "").replace("Z", "+00:00"))
            en = datetime.fromisoformat((it.get("EndDateTime") or it.get("StartDateTime") or "").replace("Z", "+00:00"))
        except ValueError:
            continue
        if st.tzinfo is None: st = st.replace(tzinfo=TZ)
        if en.tzinfo is None: en = en.replace(tzinfo=TZ)
        if en < now - timedelta(days=1) or st > now + timedelta(days=400): continue
        if (en - st).days > 120: continue   # 長期展覽類，不是慶典
        key = (nm, st.date())
        if key in seen: continue
        seen.add(key)
        city = text(it.get("LocatedCities")).split(" ")[0] if it.get("LocatedCities") else ""
        addr = it.get("PostalAddress")
        addr = (first(addr, "City", "") + first(addr, "Town", "") + first(addr, "StreetAddress", "")) if isinstance(addr, dict) else text(addr)
        lat, lng = it.get("PositionLat"), it.get("PositionLon")
        try: lat, lng = round(float(lat), 5), round(float(lng), 5)
        except (TypeError, ValueError): lat = lng = None
        if lat is not None and not (21.5 < lat < 26.5 and 118 < lng < 122.5): lat = lng = None
        orgs = it.get("Organizations") or []
        org = ""
        if isinstance(orgs, list) and orgs:
            org = text(orgs[0].get("Name") if isinstance(orgs[0], dict) else orgs[0])
        out.append({
            "id": str(it.get("EventID") or len(out)), "name": nm,
            "start": st.astimezone(TZ).isoformat(), "end": en.astimezone(TZ).isoformat(),
            "city": city or (addr[:3] if addr else ""), "address": addr[:80], "lat": lat, "lng": lng,
            "url": it.get("WebsiteURL") or "", "org": org[:40],
            "desc": re.sub(r"\s+", " ", desc)[:160]
        })
    out.sort(key=lambda x: x["start"])
    res = {"source": "交通部觀光署 觀光資訊資料庫－活動", "sourceUrl": "https://data.gov.tw/dataset/7778",
           "license": "政府資料開放授權條款－第1版", "updatedAt": now.isoformat(timespec="minutes"), "items": out}
    p = os.path.join(ROOT, "data", "festivals.json")
    json.dump(res, open(p, "w", encoding="utf-8", newline="\n"), ensure_ascii=False, separators=(",", ":"))
    print(f"宮廟／民俗相關、尚未結束：{len(out)} 筆 → data/festivals.json")
    for x in out[:400]: print(" ", x["start"][:10], x["city"], x["name"])

main()

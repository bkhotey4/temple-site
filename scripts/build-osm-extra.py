# 從 OpenStreetMap 宗教場所中，找出「政府寺廟名冊沒有」的宮廟／神壇
# 用法：python scripts/build-osm-extra.py raw/osm_worship.json data/temples.json data/temples_osm.json raw/osm_report.txt
# OSM 資料 © OpenStreetMap contributors，ODbL 授權
import json, sys, math, re, collections
osm_path, reg_path, out_path, rep_path = sys.argv[1:5]
els = json.load(open(osm_path, encoding="utf-8"))["elements"]
reg = json.load(open(reg_path, encoding="utf-8"))
F = {f: i for i, f in enumerate(reg["fields"])}

def in_tw(lng, lat):
    return ((120.0 <= lng <= 122.2 and 21.8 <= lat <= 25.4) or (119.2 <= lng <= 119.9 and 23.1 <= lat <= 23.85)
            or (118.1 <= lng <= 118.55 and 24.35 <= lat <= 24.6) or (119.85 <= lng <= 120.55 and 25.9 <= lat <= 26.4))

NON_TEMPLE_REL = {"christian", "muslim", "jewish", "hindu", "sikh", "shinto", "bahai"}
TEMPLE_NAME = re.compile(r"(宮|廟|壇|堂|殿|祠|寺|庵|府|亭|閣|院|巖|岩|館|觀|公|祖|佛|聖|帝|爺|媽|王|神)")
CHURCH_NAME = re.compile(r"(教會|教堂|禮拜堂|天主|基督|清真|聚會所|福音|浸信|長老|召會|摩門|耶穌|chapel|church)", re.I)

def norm(s):
    s = re.sub(r"[\s（）()〔〕\[\]【】・·．.\-－—]", "", s or "")
    return s.replace("台", "臺")

# 名冊座標索引（約 1km 格子）
grid = collections.defaultdict(list)
for r in reg["rows"]:
    if r[F["lng"]] is None: continue
    grid[(round(r[F["lng"]] * 100), round(r[F["lat"]] * 100))].append(r)
reg_names = collections.defaultdict(list)
for r in reg["rows"]: reg_names[norm(r[F["name"]])].append(r)

def dist_m(a, b):
    dx = (a[0] - b[0]) * 102000; dy = (a[1] - b[1]) * 111000
    return math.hypot(dx, dy)

def near(lng, lat, rad=2):
    gx, gy = round(lng * 100), round(lat * 100)
    for dx in range(-rad, rad + 1):
        for dy in range(-rad, rad + 1):
            yield from grid.get((gx + dx, gy + dy), [])

name_freq = collections.Counter(norm(r[F["name"]]) for r in reg["rows"])
common = {k for k, v in name_freq.items() if v >= 5}
nocoord_names = {norm(r[F["name"]]) for r in reg["rows"] if r[F["lng"]] is None and len(norm(r[F["name"]])) >= 3 and norm(r[F["name"]]) not in common}
stats = collections.Counter()
out, seen = [], set()
for e in els:
    t = e.get("tags", {})
    lng = e.get("lon") or (e.get("center") or {}).get("lon")
    lat = e.get("lat") or (e.get("center") or {}).get("lat")
    if lng is None or not in_tw(lng, lat): stats["範圍外或無座標"] += 1; continue
    rel = t.get("religion", "")
    name = t.get("name:zh-Hant") or t.get("name:zh") or t.get("name") or ""
    if rel in NON_TEMPLE_REL or CHURCH_NAME.search(name): stats["教會等非宮廟"] += 1; continue
    if re.search(r"(宗祠|祖厝|古厝|家廟|公廳|祭台|祭場|祖祠|墓)", name): stats["宗祠祖厝等（排除）"] += 1; continue
    if not name.strip(): stats["沒有名稱（排除）"] += 1; continue
    if rel == "" and t.get("amenity") != "place_of_worship" and t.get("building") != "temple": continue
    if rel == "buddhist" and re.search(r"(寺|禪|精舍|佛|講堂|蓮社)", name): kind = "佛寺"
    else: kind = "宮廟／神壇"
    stats["宮廟類（含佛寺）"] += 1
    n = norm(name)
    # 1) 同名且 1.5km 內  2) 無名但 60m 內有名冊寺廟  3) 名稱互相包含且 300m 內
    matched = False
    core = n[-3:] if len(n) >= 3 else n
    for r in near(lng, lat, 4):
        d = dist_m((lng, lat), (r[F["lng"]], r[F["lat"]]))
        rn = norm(r[F["name"]])
        if d < 25: matched = True; break                                   # 幾乎同一點
        if n and n == rn and d < 1500: matched = True; break                # 同名
        if n and (n in rn or rn in n) and len(min(n, rn, key=len)) >= 2 and d < 400: matched = True; break
        if n and len(core) >= 3 and rn.endswith(core) and d < 400: matched = True; break   # 例：旗後天后宮／旗津天后宮
        if not n and d < 80: matched = True; break
    if not matched and n:
        # 名冊裡沒座標的廟：名稱夠特別（不是常見廟名）就用名稱比對
        for rn in nocoord_names:
            if rn in n or n in rn: matched = True; break
    if matched: stats["名冊已有"] += 1; continue
    key = (n, round(lng, 3), round(lat, 3))
    if key in seen: continue
    seen.add(key)
    stats["名冊沒有"] += 1
    if not n: stats["名冊沒有_無名稱"] += 1
    # 用最近的名冊寺廟推估縣市／鄉鎮（5 公里內）
    best, bd = None, 1e9
    for r in near(lng, lat, 5):
        d = dist_m((lng, lat), (r[F["lng"]], r[F["lat"]]))
        if d < bd: best, bd = r, d
    county = best[F["county"]] if best else ""
    district = best[F["district"]] if best else ""
    addr = t.get("addr:full") or (t.get("addr:city", "") + t.get("addr:district", "") + t.get("addr:street", "") + t.get("addr:housenumber", ""))
    out.append([f'osm-{e["type"][0]}{e["id"]}', name, t.get("deity:zh") or t.get("deity") or "", county, district,
                addr or (f"{county}{district}（約略位置）" if county else ""), kind, "社群資料", t.get("phone", ""),
                round(lng, 5), round(lat, 5)])
json.dump({"source": "OpenStreetMap（© OpenStreetMap contributors，ODbL）", "note": "政府寺廟名冊比對不到的宗教場所，可能是未登記神壇，也可能是名冊名稱或座標不同的同一間廟",
           "fields": ["id", "name", "god", "county", "district", "address", "religion", "registration", "phone", "lng", "lat"], "count": len(out), "rows": out},
          open(out_path, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
kinds = collections.Counter(r[6] for r in out)
L = [f"OSM 元素: {len(els)}"] + [f"{k}: {v}" for k, v in stats.items()] + [f"輸出種類: {dict(kinds)}"]
L.append("有名稱範例: " + "、".join(r[1] for r in out if r[1])[:600])
open(rep_path, "w", encoding="utf-8").write("\n".join(L)); print("\n".join(L))

"""把寺廟資料切成 64 個小檔 data/t/{編號}.json，給「單一寺廟介紹頁」用。
原本每打開一間廟的介紹頁都要下載全台 1.2 萬間（壓縮後約 560 KB），手機慢、Google 也嫌慢；
切開後只要下載約 15 KB。每間廟另外先算好「3 公里內最近的 12 間」（只算政府名冊），介紹頁直接用。

用法：python scripts/build-temple-shards.py
temples.json 或 temples_osm.json 更新後要跑一次（每月的 refresh-temples 會自動跑）。
另外產生 data/temples-home.json（首頁地圖用的精簡檔）。
分檔規則：FNV-1a 雜湊（32 位元）再 h ^= h>>15，取 % 64（temple.js 用同樣算法）。"""
import json, math, os
from collections import defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)
N = 64
def shard(i):
    h = 2166136261                      # FNV-1a，分得比較平均
    for c in str(i): h = ((h ^ ord(c)) * 16777619) & 0xFFFFFFFF
    h ^= h >> 15
    return h % N

D = json.load(open("data/temples.json", encoding="utf-8"))
F = {f: i for i, f in enumerate(D["fields"])}
rows = [r + [0] for r in D["rows"]]           # 最後一欄 0 = 名冊
try:
    O = json.load(open("data/temples_osm.json", encoding="utf-8"))
    FO = {f: i for i, f in enumerate(O["fields"])}
    for r in O["rows"]:
        rows.append([r[FO[f]] if f in FO else None for f in D["fields"]] + [1])   # 1 = 社群資料（OSM）
except FileNotFoundError:
    pass

def dist(a, b):
    k = math.cos(math.radians((a[1] + b[1]) / 2))
    return math.hypot((a[0] - b[0]) * k, a[1] - b[1]) * 111320

# 附近的廟：只看名冊、3 公里內、最多 12 間（和介紹頁原本的算法一樣）
CELL = 0.03
grid = defaultdict(list)
for r in rows:
    if r[-1] == 0 and r[F["lng"]] is not None:
        grid[(int(r[F["lng"]] / CELL), int(r[F["lat"]] / CELL))].append(r)
near = {}
for r in rows:
    if r[F["lng"]] is None or r[-1] == 1: continue        # 社群資料（OSM）的廟不放附近清單，省空間
    p = (r[F["lng"]], r[F["lat"]]); cx, cy = int(p[0] / CELL), int(p[1] / CELL)
    cand = []
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for x in grid[(cx + dx, cy + dy)]:
                if x is r: continue
                d = dist(p, (x[F["lng"]], x[F["lat"]]))
                if d < 3000: cand.append((d, x))
    cand.sort(key=lambda t: t[0])
    near[r[F["id"]]] = [[x[F["id"]], x[F["name"]], x[F["god"]], x[F["district"]], x[F["lng"]], x[F["lat"]], round(d)] for d, x in cand[:12]]

out = defaultdict(list)
for r in rows: out[shard(r[F["id"]])].append(r)
os.makedirs("data/t", exist_ok=True)
for f in os.listdir("data/t"):
    if f.endswith(".json"): os.remove(os.path.join("data/t", f))
for k in range(N):
    rs = out.get(k, [])
    json.dump({"updatedAt": D.get("updatedAt"), "fields": D["fields"] + ["osm"], "rows": rs,
               "near": {r[F["id"]]: near[r[F["id"]]] for r in rs if r[F["id"]] in near}},
              open(f"data/t/{k}.json", "w", encoding="utf-8", newline="\n"), ensure_ascii=False, separators=(",", ":"))
# 首頁地圖用的精簡檔：只留地圖、搜尋、篩選要用的欄位（地址、電話點開時再從分檔抓），手機下載量少約四成
HF = ["id", "name", "god", "county", "district", "lng", "lat"]
json.dump({"updatedAt": D.get("updatedAt"), "regCount": len(D["rows"]), "fields": HF + ["osm"],
           "rows": [[r[F[f]] for f in HF] + [r[-1]] for r in rows]},
          open("data/temples-home.json", "w", encoding="utf-8", newline="\n"), ensure_ascii=False, separators=(",", ":"))
# 神明生日頁只需要「各主神有幾間廟」，不用為了這個下載整份名冊
from collections import Counter
gc = Counter((r[F["god"]] or "") for r in D["rows"])
json.dump({"updatedAt": D.get("updatedAt"), "counts": dict(gc.most_common())},
          open("data/god-counts.json", "w", encoding="utf-8", newline="\n"), ensure_ascii=False, separators=(",", ":"))
print(f"完成：{len(rows)} 間分成 {N} 檔（data/t/），主神統計 {len(gc)} 種")

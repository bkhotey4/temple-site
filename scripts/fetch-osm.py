# 從 OpenStreetMap Overpass API 下載全台宗教場所（© OpenStreetMap contributors，ODbL）
# 用法：python scripts/fetch-osm.py raw/osm_worship.json
import urllib.request, urllib.parse, sys, time, json, re
# 分區抓，避免 Overpass 逾時
import os
# 分區抓（整個台灣一次抓會逾時）；已存在的檔案會合併，失敗的區可以重跑
tiles = [(21.8, 119.9, 22.3, 122.1), (22.3, 119.9, 22.6, 121.0), (22.3, 121.0, 22.6, 122.1),
         (22.6, 119.9, 23.2, 122.1), (23.2, 119.9, 23.8, 122.1), (23.8, 119.9, 24.4, 122.1),
         (24.4, 119.9, 25.0, 122.1), (25.0, 119.9, 25.4, 122.1),
         (23.1, 119.2, 23.85, 119.9), (24.35, 118.1, 24.6, 118.55), (25.9, 119.85, 26.4, 120.55)]  # 澎湖 金門 馬祖
urls = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter"]
allel = {}
if os.path.exists(sys.argv[1]):
    for e in json.load(open(sys.argv[1], encoding='utf-8'))['elements']: allel[(e['type'], e['id'])] = e
print('existing', len(allel), flush=True)
for t in tiles:
    bbox = ",".join(map(str, t))
    q = f'[out:json][timeout:150];(nwr[amenity=place_of_worship]({bbox});nwr[building=temple]({bbox}););out center tags;'
    got = False
    for attempt in range(5):
        for url in urls:
            try:
                r = urllib.request.urlopen(urllib.request.Request(url, data=urllib.parse.urlencode({"data": q}).encode(),
                    headers={"User-Agent": "temple-notice-research/0.1"}), timeout=200)
                b = r.read()
                if not b.lstrip().startswith(b"{"):
                    print("not json", url, re.sub(rb"<[^>]+>", b" ", b)[-300:]); continue
                els = json.loads(b)["elements"]
                for e in els: allel[(e["type"], e["id"])] = e
                print("ok", bbox, url, len(els), flush=True); got = True; break
            except Exception as e:
                print("fail", bbox, url, e)
        if got: break
        time.sleep(15)
    time.sleep(3)
json.dump({"elements": list(allel.values())}, open(sys.argv[1], "w", encoding="utf-8"), ensure_ascii=False)
print("total", len(allel))

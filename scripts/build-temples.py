# 把內政部寺廟開放資料 XML 轉成網站用的 data/temples.json（不含負責人姓名）
# 下載：https://religion.moi.gov.tw/Report/temple.xml （data.gov.tw dataset 8203）
# 用法：python scripts/build-temples.py raw/temple.xml data/temples.json raw/report.txt
import xml.etree.ElementTree as ET, json, os, re, sys, collections
from datetime import datetime, timedelta, timezone
src, out, report = sys.argv[1:4]
root = ET.parse(src).getroot()
TODAY = datetime.now(timezone(timedelta(hours=8))).date().isoformat()
rows = []
for e in root:
    g = lambda t: (e.findtext(t) or "").strip()
    rows.append(dict(id=g("編號"), name=g("寺廟名稱"), god=g("主祀神祇"), county=g("行政區"), addr=g("地址"),
                     rel=g("教別"), reg=g("登記別"), phone=g("電話"), x=g("WGS84X"), y=g("WGS84Y")))
N = len(rows)
# 安全檢查：新資料比舊資料少超過 1 成，多半是下載不完整或政府網站出錯，不要覆蓋
if os.path.exists(out):
    try:
        prev = json.load(open(out, encoding="utf-8")).get("count", 0)
        if prev and N < prev * 0.9 and "--force" not in sys.argv:
            sys.exit(f"新資料只有 {N} 筆，比原本 {prev} 筆少太多，先不更新（確定沒問題可加 --force）")
    except ValueError:
        pass
# 台灣本島＋離島範圍（含澎湖、金門、馬祖、蘭嶼、綠島、東沙不含）
def in_tw(lng, lat):
    return (119.2 <= lng <= 122.2 and 21.8 <= lat <= 25.4) or (118.1 <= lng <= 120.6 and 24.3 <= lat <= 26.5)
issues = collections.defaultdict(list)
seen = collections.defaultdict(list)
out_rows = []
for r in rows:
    try: lng, lat = float(r["x"]), float(r["y"])
    except: lng = lat = None
    if lng is None or lng == 0 or lat == 0: issues["缺座標"].append(r); lng = lat = None
    elif not in_tw(lng, lat): issues["座標在台灣範圍外"].append(r); lng = lat = None
    if not r["god"]: issues["缺主祀神祇"].append(r)
    if not r["addr"]: issues["缺地址"].append(r)
    elif r["county"] and not r["addr"].startswith(r["county"][:2]) and r["county"][:2].replace("台","臺") not in r["addr"][:4].replace("台","臺"):
        issues["地址與行政區不一致"].append(r)
    seen[(r["name"], re.sub(r"\s", "", r["addr"]))].append(r)
    m = re.match(r"^(..[縣市])(.{1,3}?[鄉鎮市區])", r["addr"].replace("台", "臺"))
    dist = m.group(2) if m else ""
    out_rows.append([r["id"], r["name"], r["god"], r["county"], dist, r["addr"], r["rel"], r["reg"], r["phone"],
                     round(lng, 5) if lng else None, round(lat, 5) if lat else None])
dups = [v for v in seen.values() if len(v) > 1]
for v in dups: issues["疑似重複（同名同地址）"].extend(v[1:])
json.dump({"source": "內政部 全國宗教資訊系統資料－寺廟（政府資料開放平台 dataset 8203）",
           "sourceUrl": "https://data.gov.tw/dataset/8203",
           "fields": ["id","name","god","county","district","address","religion","registration","phone","lng","lat"],
           "updatedAt": TODAY, "count": N, "rows": out_rows}, open(out, "w", encoding="utf-8", newline="\n"), ensure_ascii=False, separators=(",", ":"))
county = collections.Counter(r["county"] for r in rows)
gods = collections.Counter(r["god"] for r in rows)
rel = collections.Counter(r["rel"] for r in rows); reg = collections.Counter(r["reg"] for r in rows)
L = [f"總筆數: {N}", "縣市: " + json.dumps(county.most_common(), ensure_ascii=False),
     "教別: " + json.dumps(rel.most_common(), ensure_ascii=False), "登記別: " + json.dumps(reg.most_common(), ensure_ascii=False),
     "主祀前20: " + json.dumps(gods.most_common(20), ensure_ascii=False)]
for k, v in issues.items(): L.append(f"{k}: {len(v)}  例: " + "; ".join(f'{x["name"]}({x["county"]})' for x in v[:5]))
open(report, "w", encoding="utf-8").write("\n".join(L))
print("\n".join(L))

#!/usr/bin/env python3
"""把每場活動停駕點之間的路線，改成「沿著道路走路」的路線，存進 data/events.json 的 legs。

遶境是用走的，地圖上不能直線切過房子和田。這支程式用免費的 OSRM 步行路線服務
（FOSSGIS 架的 routing.openstreetmap.de，資料來自 OpenStreetMap）預先算好每一段，
網頁本身不會即時呼叫路線服務。

  python scripts/build-routes.py            只算還沒算過、或站點被移動過的段
  python scripts/build-routes.py --force    全部重算
  python scripts/build-routes.py --file 另一個.json   處理單一活動檔（產生器下載的檔案）

events.json 的 legs[i] = 第 i 站 → 第 i+1 站的座標 [[lng,lat], ...]，頭尾就是兩站的座標。
站點之後被改過位置時，網頁會自動先用直線代替，等下次執行這支程式（每 3 天自動更新會跑）就補上。
"""
import json, math, re, sys, time, urllib.request, urllib.error

OSRM = "https://routing.openstreetmap.de/routed-foot/route/v1/foot/{a};{b}?overview=full&geometries=geojson"
UA = "temple-site-route-builder/1.0 (+https://github.com/taiwan-indie-lab/temple-site)"
MATCH_M = 15        # 跟網頁 T.routeLegs 一樣：頭尾離站點 15 公尺內才算對得上
DETOUR_MAX = 4.0    # 路線長度超過直線距離 4 倍（而且多出 1 公里以上），多半是點錯位置或過不了河，改用直線


def dist_m(a, b):
    dx = (a[0] - b[0]) * 111320 * math.cos(a[1] * math.pi / 180)
    dy = (a[1] - b[1]) * 110574
    return math.hypot(dx, dy)


def path_m(c):
    return sum(dist_m(c[i], c[i + 1]) for i in range(len(c) - 1))


def simplify(pts, tol=2.0):
    """Douglas-Peucker，誤差 2 公尺內的點拿掉，檔案小一點"""
    if len(pts) < 3:
        return pts
    a, b = pts[0], pts[-1]
    kx = 111320 * math.cos(a[1] * math.pi / 180); ky = 110574
    ax, ay, bx, by = a[0] * kx, a[1] * ky, b[0] * kx, b[1] * ky
    L = math.hypot(bx - ax, by - ay)
    best, idx = -1, 0
    for i in range(1, len(pts) - 1):
        px, py = pts[i][0] * kx, pts[i][1] * ky
        d = abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / L if L else math.hypot(px - ax, py - ay)
        if d > best:
            best, idx = d, i
    if best <= tol:
        return [a, b]
    return simplify(pts[:idx + 1], tol)[:-1] + simplify(pts[idx:], tol)


def leg_ok(leg, a, b):
    return isinstance(leg, list) and len(leg) >= 2 and dist_m(leg[0], a) < MATCH_M and dist_m(leg[-1], b) < MATCH_M


def fetch_leg(a, b):
    if dist_m(a, b) < 20:          # 同一個地方（例如起駕＝回駕都在廟埕）
        return [a, b]
    url = OSRM.format(a=f"{a[0]},{a[1]}", b=f"{b[0]},{b[1]}")
    for attempt in range(4):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=30) as r:
                j = json.load(r)
            if j.get("code") != "Ok" or not j.get("routes"):
                raise RuntimeError(j.get("code"))
            pts = [[round(x, 5), round(y, 5)] for x, y in j["routes"][0]["geometry"]["coordinates"]]
            pts = simplify(pts)
            leg = [a] + [p for p in pts if dist_m(p, a) > 1 and dist_m(p, b) > 1] + [b]
            straight = dist_m(a, b)
            if path_m(leg) > straight * DETOUR_MAX and path_m(leg) - straight > 1000:
                print(f"    ⚠️ 繞路太遠（{path_m(leg):.0f}m vs 直線 {straight:.0f}m），先用直線，請確認站點位置")
                return [a, b]
            return leg
        except (urllib.error.URLError, RuntimeError, TimeoutError, ValueError) as e:
            wait = 2 ** attempt * 2
            print(f"    路線服務暫時沒回應（{e}），{wait} 秒後重試")
            time.sleep(wait)
    return None


def build_event(ev, force=False):
    stops = [s for s in ev.get("stops", []) if s.get("lat") is not None and s.get("lng") is not None]
    old = ev.get("legs") if isinstance(ev.get("legs"), list) else []
    legs, changed, failed = [], 0, 0
    for i in range(len(stops) - 1):
        a = [stops[i]["lng"], stops[i]["lat"]]; b = [stops[i + 1]["lng"], stops[i + 1]["lat"]]
        # 舊的第 i 段對得上就沿用；站點順序調整過也找得到
        reuse = None if force else next((L for L in ([old[i]] if i < len(old) else []) + old if leg_ok(L, a, b)), None)
        if reuse:
            legs.append(reuse); continue
        print(f"  {ev.get('id')}：第 {i + 1}→{i + 2} 站 {stops[i].get('name')} → {stops[i + 1].get('name')}")
        leg = fetch_leg(a, b)
        time.sleep(1.1)            # 公益服務，一秒最多一次
        if leg is None:
            failed += 1; legs.append([a, b])
        else:
            changed += 1; legs.append(leg)
    if legs != old:
        ev["legs"] = legs
        ev["legsSource"] = "步行路線：OSRM（routing.openstreetmap.de），道路資料 © OpenStreetMap 貢獻者"
    return changed, failed


def dump(obj, path):
    text = json.dumps(obj, ensure_ascii=False, indent=2)
    # 座標寫成一行一段，不要一個數字一行
    text = re.sub(r"\[\s+(-?\d+(?:\.\d+)?),\s+(-?\d+(?:\.\d+)?)\s+\]", r"[\1, \2]", text)
    text = re.sub(r"\[\s+((?:\[-?[\d.]+, -?[\d.]+\],?\s*)+)\]",
                  lambda m: "[" + ", ".join(re.findall(r"\[-?[\d.]+, -?[\d.]+\]", m.group(1))) + "]", text)
    with open(path, "w", encoding="utf-8") as f:
        f.write(text + "\n")


def main():
    args = sys.argv[1:]
    force = "--force" in args
    path = args[args.index("--file") + 1] if "--file" in args else "data/events.json"
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    events = data["events"] if isinstance(data, dict) and "events" in data else [data]
    total_c = total_f = 0
    for ev in events:
        c, fl = build_event(ev, force)
        total_c += c; total_f += fl
    dump(data, path)
    print(f"完成：新算 {total_c} 段，失敗 {total_f} 段（失敗的先用直線，下次再試）")
    if total_f and not total_c:
        sys.exit(1)


if __name__ == "__main__":
    main()

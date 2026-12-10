/* 🗺️ 參拜路線：自動排一日路線，或把收藏的廟排成自己的路線，一鍵導航 */
(async function () {
  T.initFontToggle();
  const app = document.getElementById("app");
  let D, CR = null;
  // 開春求財路線（data/caishen-routes.json）讀不到也不影響其他功能
  const crP = fetch("data/caishen-routes.json").then(r => r.ok ? r.json() : null).catch(() => null);
  try { D = await (await fetch("data/temples.json")).json(); } catch (e) { T.showLoadError(app, e); return; }
  CR = await crP;
  const F = {}; D.fields.forEach((f, i) => (F[f] = i));
  const shared = (T.params.get("r") || "").split(",").map(x => x.trim()).filter(Boolean).slice(0, 30);
  // 分享來的路線裡有社群資料（osm-…）的廟，才多載社群資料
  if (shared.some(x => x.startsWith("osm-"))) {
    try { const O = await (await fetch("data/temples_osm.json")).json(); O.rows.forEach(r => { r.osm = true; D.rows.push(r); }); } catch (e) {}
  }
  const rows = D.rows.filter(r => r[F.lng] != null).map(r => ({ id: r[F.id], name: r[F.name], god: r[F.god], g: T.godGroup(r[F.god]),
    county: r[F.county], address: r[F.address], lng: r[F.lng], lat: r[F.lat], osm: !!r.osm }));
  const countyList = [...new Set(rows.filter(r => !r.osm).map(r => r.county))].filter(Boolean);
  const godCount = {}; rows.forEach(r => (godCount[r.g] = (godCount[r.g] || 0) + 1));
  const godList = Object.entries(godCount).sort((a, b) => b[1] - a[1]).slice(0, 25).map(x => x[0]);
  if (godCount["財神"] && !godList.includes("財神")) godList.push("財神");
  const byId = new Map(rows.map(r => [String(r.id), r]));
  // 只留資料裡找得到、有座標的廟，至少 2 間才算一條路線
  const crRoutes = ((CR && CR.routes) || []).map(rt => Object.assign({}, rt, {
    list: rt.stops.map(s => byId.get(String(s.id)) && Object.assign({}, byId.get(String(s.id)), { note: s.note })).filter(Boolean)
  })).filter(rt => rt.list.length >= 2);
  const crWanted = T.params.get("cr") || (T.params.get("theme") === "caishen" ? "" : null);

  let current = T.store.get("myRoute", []);
  let mode = current.length ? "mine" : "auto";

  app.innerHTML = (crRoutes.length ? `
    <section class="card caishen" id="caishen">
      <h2>🧧 ${T.esc(CR.title || "開春求財參拜路線")}</h2>
      <p class="muted">過年、初五迎財神、開工前，挑一條離你近的路線，一次拜好幾間財神廟。</p>
      ${[...new Set(crRoutes.map(r => r.region))].map(rg => `<div class="cr-region"><b>${T.esc(rg)}</b>
        <div class="filters wrap-chips">${crRoutes.filter(r => r.region === rg).map(r => `<button class="chip" data-cr="${T.esc(r.id)}">${T.esc(r.title)}</button>`).join("")}</div></div>`).join("")}
      ${CR.note ? `<p class="muted small">${T.esc(CR.note)}</p>` : ""}
      <a class="link-btn" href="calendar.html">📅 初五迎財神、財神生日加入手機行事曆 ›</a>
    </section>` : "") + `
    <section class="card">
      <h2>✨ 幫我排一條參拜路線</h2>
      <p class="muted">選縣市和神明，自動挑出彼此距離近的廟，排成一日路線。</p>
      <div class="selects">
        <select id="a-county" aria-label="縣市">${countyList.map(c => `<option${c === "臺南市" ? " selected" : ""}>${T.esc(c)}</option>`).join("")}</select>
        <select id="a-god" aria-label="神明"><option value="">不限神明</option>${godList.map(g => `<option${g === "王爺（千歲）" ? " selected" : ""}>${T.esc(g)}</option>`).join("")}</select>
      </div>
      <label class="field">要拜幾間？<select id="a-n"><option>4</option><option selected>6</option><option>8</option></select></label>
      <button class="btn" id="a-go" style="width:100%">🗺️ 排路線</button>
    </section>
    <section class="card" id="route-card"></section>
    <div class="side"><section class="card"><h2>📍 路線地圖</h2><div id="map" class="map"></div>
      <div class="legend"><i>數字＝參拜順序</i><i>距離是直線估算，實際以導航為準</i></div></section></div>
    <section class="card"><p class="muted">在任何一間廟的介紹頁按「⭐ 加入我的參拜路線」，就會出現在「我的路線」。</p>
      <a class="btn ghost" href="guide.html">🙏 第一次拜拜？看拜拜指南</a></section>`;

  // 有收藏的廟、又不是從財神路線連過來：「我的路線」放最上面，不用捲過財神路線和排路線
  if (current.length && crWanted === null) app.prepend(document.getElementById("route-card"));
  const map = MapUtil.createMap("map", { bounds: MapUtil.twBounds(), pitch: 40, bearing: 0 });
  let markers = [];

  function order(list, startPt) {
    // 最近鄰居法排順序，再用 2-opt 小幅改善
    if (list.length < 3) return list.slice();
    const rest = list.slice(); const out = [];
    let cur = startPt || rest[0];
    if (!startPt) out.push(rest.shift());
    while (rest.length) {
      let bi = 0, bd = Infinity;
      rest.forEach((r, i) => { const d = T.distM([cur.lng, cur.lat], [r.lng, r.lat]); if (d < bd) { bd = d; bi = i; } });
      cur = rest.splice(bi, 1)[0]; out.push(cur);
    }
    const D2 = (a, b) => T.distM([a.lng, a.lat], [b.lng, b.lat]);
    for (let improved = true, guard = 0; improved && guard < 50; guard++) {
      improved = false;
      for (let i = 0; i < out.length - 2; i++) for (let j = i + 2; j < out.length - 1; j++) {
        if (D2(out[i], out[j]) + D2(out[i + 1], out[j + 1]) < D2(out[i], out[i + 1]) + D2(out[j], out[j + 1]) - 1) {
          out.splice(i + 1, j - i, ...out.slice(i + 1, j + 1).reverse()); improved = true;
        }
      }
    }
    return out;
  }
  const totalKm = l => l.reduce((s, r, i) => i ? s + T.distM([l[i - 1].lng, l[i - 1].lat], [r.lng, r.lat]) : 0, 0) / 1000;
  function navLinks(l) {
    // Google 地圖一段最多 9 個中途點，超過就分段
    const links = [];
    for (let i = 0; i < l.length - 1; i += 10) {
      const seg = l.slice(i, i + 11);
      const p = r => `${r.lat},${r.lng}`;
      const w = seg.slice(1, -1).map(p).join("|");
      links.push(`https://www.google.com/maps/dir/?api=1&origin=${p(seg[0])}&destination=${p(seg[seg.length - 1])}${w ? "&waypoints=" + encodeURIComponent(w) : ""}&travelmode=driving`);
    }
    return links;
  }

  let curCr = null;   // 目前顯示的開春求財路線（分享時帶 ?cr=）
  function render(list, title, isMine, cr) {
    curCr = cr || null;
    document.querySelectorAll("[data-cr]").forEach(b => b.classList.toggle("on", !!cr && b.dataset.cr === cr.id));
    const card = document.getElementById("route-card");
    if (!list.length) {
      card.innerHTML = `<h2>⭐ 我的路線</h2><p class="muted">還沒有收藏的廟。可以先用上面的「排路線」，或到寺廟介紹頁按「⭐ 加入我的參拜路線」。</p>`;
      drawMap([]); return;
    }
    const links = navLinks(list);
    card.innerHTML = `<h2>${isMine ? "⭐ 我的路線" : "✨ " + T.esc(title)}</h2>
      ${cr && cr.intro ? `<p>${T.esc(cr.intro)}</p>` : ""}
      <p class="muted">${list.length} 間廟・直線距離約 ${totalKm(list).toFixed(1)} 公里</p>
      <ol class="route-list">${list.map((r, i) => `<li><span class="num">${i + 1}</span><div class="grow">
        <a href="temple.html?id=${encodeURIComponent(r.id)}"><b>${T.esc(r.name)}</b></a> <span class="badge">${T.esc(r.god || "")}</span><br>
        ${r.note ? `<span class="cr-note">${T.esc(r.note)}</span><br>` : ""}<span class="muted">${T.esc(r.address || r.county || "")}</span>
        ${i ? `<br><span class="dist">↑ 距上一間約 ${T.distText(T.distM([list[i - 1].lng, list[i - 1].lat], [r.lng, r.lat]))}</span>` : ""}</div>
        ${isMine ? `<div><button class="link-btn" data-up="${i}" aria-label="往前">⬆️</button><button class="link-btn" data-del="${i}" aria-label="移除">✖️</button></div>` : ""}</li>`).join("")}</ol>
      <div class="btn-row">
        ${links.map((u, i) => `<a class="btn" href="${u}" target="_blank" rel="noopener">🧭 Google 導航${links.length > 1 ? `（第 ${i + 1} 段）` : "全程"}</a>`).join("")}
        ${isMine ? `<button class="btn ghost" id="r-opt">🔁 自動排最順的順序</button><button class="btn ghost" id="r-clear">🗑️ 清空路線</button>`
                 : `<button class="btn ghost" id="r-save">⭐ 存成我的路線</button>`}
        <a class="btn line" href="${T.lineShareUrl(shareLink(list), (isMine ? "我的參拜路線" : title) + "：" + list.map(r => r.name).join("→"))}" target="_blank" rel="noopener">分享到 LINE</a>
      </div>
      ${!isMine && current.length ? `<button class="link-btn" id="r-mine" style="padding:0">← 回到我的路線（${current.length} 間）</button>` : ""}`;
    const q = s => card.querySelector(s);
    card.querySelectorAll("[data-del]").forEach(b => b.onclick = () => { current.splice(Number(b.dataset.del), 1); saveMine(); });
    card.querySelectorAll("[data-up]").forEach(b => b.onclick = () => { const i = Number(b.dataset.up); if (i > 0) { [current[i - 1], current[i]] = [current[i], current[i - 1]]; saveMine(); } });
    if (q("#r-opt")) q("#r-opt").onclick = () => { current = order(current); saveMine(); T.toast("已排成最順的順序"); };
    if (q("#r-clear")) q("#r-clear").onclick = () => { if (confirm("確定清空我的路線？")) { current = []; saveMine(); } };
    if (q("#r-save")) q("#r-save").onclick = () => { if (current.length && !confirm(`會取代你原本的路線（${current.length} 間），確定嗎？`)) return; current = list.map(r => Object.assign({}, r, { note: undefined })); saveMine(); T.toast("⭐ 已存成我的路線"); };
    if (q("#r-mine")) q("#r-mine").onclick = () => render(current, "", true);
    drawMap(list);
  }
  // 分享連結帶上路線（廟的編號），朋友打開看到的就是這條路線
  function shareLink(list) {
    if (curCr) return T.baseUrl() + "routes.html?cr=" + encodeURIComponent(curCr.id);
    return T.baseUrl() + "routes.html?r=" + list.map(r => encodeURIComponent(r.id)).join(",");
  }
  function saveMine() { T.store.set("myRoute", current); render(current, "", true); }

  function drawMap(list) {
    markers.forEach(m => m.remove()); markers = [];
    list.forEach((r, i) => {
      const el = document.createElement("div"); el.className = "marker-stop"; el.textContent = i + 1;
      markers.push(new maplibregl.Marker({ element: el }).setLngLat([r.lng, r.lat])
        .setPopup(new maplibregl.Popup({ offset: 18 }).setHTML(`<b>${i + 1}. ${T.esc(r.name)}</b><br><a href="temple.html?id=${encodeURIComponent(r.id)}">介紹頁 ›</a>`)).addTo(map));
    });
    MapUtil.onStyle(map, () => {
      const data = { type: "Feature", geometry: { type: "LineString", coordinates: list.length > 1 ? list.map(r => [r.lng, r.lat]) : [[0, 0], [0, 0]] } };
      if (map.getSource("r")) map.getSource("r").setData(data);
      else {
        map.addSource("r", { type: "geojson", data });
        map.addLayer({ id: "r", type: "line", source: "r", paint: { "line-color": "#b3261e", "line-width": 5, "line-dasharray": [2, 1] } });
      }
    });
    if (list.length) MapUtil.fitPoints(map, list.map(r => [r.lng, r.lat]), { maxZoom: 15, pitch: 40, bearing: 0, duration: 800 });
  }

  document.getElementById("a-go").onclick = () => {
    const c = document.getElementById("a-county").value, g = document.getElementById("a-god").value, n = Number(document.getElementById("a-n").value);
    const cand = rows.filter(r => !r.osm && r.county === c && (!g || r.g === g));
    if (cand.length < 2) { T.toast("這個組合的廟太少，換個條件試試"); return; }
    // 找「附近 5 公里內同類廟最多」的那間當起點，挑離它最近的幾間
    let seed = cand[0], best = -1;
    cand.forEach(a => { const k = cand.filter(b => T.distM([a.lng, a.lat], [b.lng, b.lat]) < 5000).length; if (k > best) { best = k; seed = a; } });
    const pick = cand.map(r => ({ r, d: T.distM([seed.lng, seed.lat], [r.lng, r.lat]) })).sort((a, b) => a.d - b.d).slice(0, n).map(o => o.r);
    render(order(pick), `${c}${g ? "・" + g : ""} 參拜路線`, false);
  };

  const showCr = rt => render(rt.list, rt.title, false, rt);
  document.querySelectorAll("[data-cr]").forEach(b => b.onclick = () => {
    showCr(crRoutes.find(r => r.id === b.dataset.cr));
    document.getElementById("route-card").scrollIntoView({ behavior: "smooth", block: "start" });
  });

  const sharedList = shared.map(id => byId.get(id)).filter(Boolean);
  const crPick = crWanted != null && (crRoutes.find(r => r.id === crWanted) || crRoutes[0]);
  if (sharedList.length) render(sharedList, "親友分享的參拜路線", false);
  else if (crPick) { showCr(crPick); document.getElementById("caishen").scrollIntoView(); }
  else if (mode === "mine") render(current, "", true);
  else document.getElementById("a-go").click();
})();

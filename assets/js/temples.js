/* 全台寺廟圖層與查詢（資料：內政部寺廟開放資料，約 1.2 萬筆） */
(async function () {
  // 兩份寺廟資料一開始就同時下載，不用等地圖載完、也不用一份等一份
  // 首頁用精簡檔（名冊＋社群資料合在一起、沒有地址電話，點開時再抓）；精簡檔抓不到才退回兩份完整檔
  const pHome = fetch("data/temples-home.json").then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
  const full = () => [fetch("data/temples.json").then(r => r.json()), fetch("data/temples_osm.json").then(r => r.json())];
  let pReg, pOsm;
  pHome.catch(() => {});
  const map = window.HOME_MAP || await new Promise(r => window.addEventListener("homemap", () => r(window.HOME_MAP), { once: true }));
  const $ = id => document.getElementById(id);
  let D, rows, regCount, osmCount = 0, F = {};
  try {
    D = await pHome;
    D.fields.forEach((f, i) => (F[f] = i));
    rows = D.rows.map(r => { if (r[F.osm]) r.osm = true; return r; });
    regCount = D.regCount || rows.filter(r => !r.osm).length;
    osmCount = rows.length - regCount;
  } catch (e0) {
    [pReg, pOsm] = full(); pOsm.catch(() => {});
    try { D = await pReg; } catch (e) { $("t-summary").textContent = "寺廟資料讀取失敗。"; return; }
    D.fields.forEach((f, i) => (F[f] = i));
    rows = D.rows; regCount = rows.length;
    // 社群資料（OpenStreetMap 上有、政府名冊沒有的宮廟／神壇），欄位格式相同
    try { const O = await pOsm; O.rows.forEach(r => { r.osm = true; rows.push(r); }); osmCount = O.rows.length; } catch (e) { console.warn("沒有社群資料", e); }
  }
  const where = r => (r[F.address] || ((r[F.county] || "") + (r[F.district] || "")));
  // 大家常搜的知名宮廟：搜尋時排前面，並加上俗稱（名冊上的名字常是「財團法人…」或沒寫地名）
  const FAMOUS = {
    "1770679": "艋舺龍山寺 萬華龍山寺", "1753468": "鹿港龍山寺", "1759946": "台南大天后宮 大媽祖廟", "1757189": "祀典武廟 台南武廟 大關帝廟",
    "1752271": "北港朝天宮 北港媽祖", "1764851": "大甲鎮瀾宮 大甲媽祖", "1753158": "新港奉天宮 新港媽祖", "1758983": "行天宮 恩主公廟",
    "1771286": "南鯤鯓代天府 王爺總廟", "1764324": "東港東隆宮 東港迎王", "1764986": "松山慈祐宮 松山媽祖", "1764026": "關渡宮 關渡媽祖",
    "1770084": "白沙屯拱天宮 白沙屯媽祖", "1748087": "鹿耳門天后宮", "1754721": "鹿耳門聖母廟", "1766999": "木柵指南宮 貓空指南宮 仙公廟",
    "1748975": "霞海城隍廟 迪化街城隍廟 月老", "1753162": "大龍峒保安宮", "1756124": "竹山紫南宮 發財金", "1756525": "北港武德宮 財神廟",
    "1768611": "西螺福興宮 太平媽", "1770853": "彰化元清觀 天公廟", "1764027": "三峽祖師廟 三峽長福巖", "1767274": "學甲慈濟宮 上白礁",
    "1748399": "麻豆代天府", "1766323": "鹿港天后宮 鹿港媽祖", "1755460": "鹿港新祖宮", "1748245": "新竹都城隍廟 新竹城隍廟",
    "1768693": "嘉義城隍廟", "1760718": "澎湖天后宮 媽宮", "1756814": "彰化南瑤宮", "1764989": "日月潭文武廟",
    "1769275": "台南天壇 天公廟", "1748892": "松山慈惠堂", "1753502": "台北天后宮 西門町天后宮", "1746821": "旗津天后宮",
    "1748447": "中台禪寺", "1749893": "淡水清水巖 淡水祖師廟", "1748034": "北埔慈天宮", "1756180": "烘爐地南山福德宮 烘爐地土地公"
  };
  const hay = r => r[F.name] + " " + where(r) + " " + (r[F.god] || "") + " " + (r.g || "") + (FAMOUS[r[F.id]] ? " " + FAMOUS[r[F.id]] : "");
  // 搜尋結果排序：知名宮廟 > 名字完全一樣 > 名字開頭 > 名字裡有 > 其他（例如只對到地區或神明）
  const rank = (list, q) => {
    const N = x => String(x || "").replace(/台/g, "臺").replace(/^(財團法人)?(臺灣省)?/, "");
    const ws = q.split(/\s+/).filter(Boolean).map(N);
    const sc = r => {
      const n = N(r[F.name]), al = N(FAMOUS[r[F.id]] || "").split(" "); let v = al[0] ? 100 : 0;
      for (const w of ws) v += n === w || al.includes(w) ? 30 : n.startsWith(w) ? 12 : n.includes(w) || al.some(a => a.includes(w)) ? 6 : 0;
      return v + (/財團法人/.test(r[F.name]) ? 2 : 0) + (r.osm ? 0 : 1);
    };
    return list.map((r, i) => [r, sc(r), i]).sort((a, b) => b[1] - a[1] || a[2] - b[2]).map(x => x[0]);
  };
  $("temple-count").textContent = `（${regCount.toLocaleString()} 間）`;
  $("osm-count").textContent = osmCount ? `（${osmCount.toLocaleString()} 處）` : "";
  if (!osmCount) $("show-osm").closest("label").hidden = true;
  $("t-updated").textContent = "名冊共 " + regCount.toLocaleString() + " 筆" + (D.updatedAt ? `，${T.solarText(new Date(D.updatedAt + "T12:00:00+08:00"))} 下載（每月更新）` : "");
  // 標題和搜尋框的數字跟著資料走（資料更新後不用改 HTML）
  const th = document.querySelector("#temple-finder h2"); if (th) th.textContent = `🛕 全台寺廟查詢（${regCount.toLocaleString()} 間）`;
  const sq = $("q"); if (sq) sq.placeholder = `🔍 搜尋全台 ${(regCount / 10000).toFixed(1)} 萬間寺廟、地區、神明…`;

  // 下拉選單：縣市依數量排序、神明取前 40 名
  const count = idx => { const m = new Map(); rows.forEach(r => m.set(r[idx], (m.get(r[idx]) || 0) + 1)); return [...m].filter(x => x[0]).sort((a, b) => b[1] - a[1]); };
  $("t-county").innerHTML += count(F.county).map(([k, n]) => `<option value="${T.esc(k)}">${T.esc(k)}（${n}）</option>`).join("");
  rows.forEach(r => (r.g = T.godGroup(r[F.god])));
  const godCount = (() => { const m = new Map(); rows.forEach(r => r.g && m.set(r.g, (m.get(r.g) || 0) + 1)); return [...m].sort((a, b) => b[1] - a[1]); })();
  $("t-god").innerHTML += godCount.slice(0, 40).map(([k, n]) => `<option value="${T.esc(k)}">${T.esc(k)}（${n}）</option>`).join("");

  const toGeo = (list, osm) => ({
    type: "FeatureCollection",
    features: list.filter(r => r[F.lng] != null && !!r.osm === !!osm).map(r => ({
      type: "Feature", properties: { i: r.__i }, geometry: { type: "Point", coordinates: [r[F.lng], r[F.lat]] }
    }))
  });
  rows.forEach((r, i) => (r.__i = i));

  const ready = () => {
    // 社群資料（紫色）先畫，放在名冊寺廟（黃色）下面
    map.addSource("temples-osm", { type: "geojson", data: toGeo(rows, true), cluster: true, clusterRadius: 45, clusterMaxZoom: 13 });
    map.addLayer({ id: "o-cluster", type: "circle", source: "temples-osm", filter: ["has", "point_count"],
      paint: { "circle-color": "#9575cd", "circle-radius": ["step", ["get", "point_count"], 12, 50, 16, 300, 22], "circle-stroke-width": 2, "circle-stroke-color": "#fff", "circle-opacity": 0.85 } });
    map.addLayer({ id: "o-count", type: "symbol", source: "temples-osm", filter: ["has", "point_count"],
      layout: { "text-field": ["get", "point_count_abbreviated"], "text-size": 12, "text-font": ["Noto Sans Bold"] }, paint: { "text-color": "#fff" } });
    map.addLayer({ id: "o-point", type: "circle", source: "temples-osm", filter: ["!", ["has", "point_count"]],
      paint: { "circle-color": "#7e57c2", "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 3.5, 16, 7], "circle-stroke-width": 1.5, "circle-stroke-color": "#fff" } });
    map.addSource("temples", { type: "geojson", data: toGeo(rows), cluster: true, clusterRadius: 45, clusterMaxZoom: 13 });
    map.addLayer({ id: "t-cluster", type: "circle", source: "temples", filter: ["has", "point_count"],
      paint: {
        "circle-color": ["step", ["get", "point_count"], "#f6d36b", 50, "#f0a830", 300, "#d9822b"],
        "circle-radius": ["step", ["get", "point_count"], 14, 50, 19, 300, 26],
        "circle-stroke-width": 2, "circle-stroke-color": "#fff", "circle-opacity": 0.9
      } });
    map.addLayer({ id: "t-count", type: "symbol", source: "temples", filter: ["has", "point_count"],
      layout: { "text-field": ["get", "point_count_abbreviated"], "text-size": 13, "text-font": ["Noto Sans Bold"] },
      paint: { "text-color": "#4a2c00" } });
    map.addLayer({ id: "t-point", type: "circle", source: "temples", filter: ["!", ["has", "point_count"]],
      paint: { "circle-color": "#c9a227", "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 4, 16, 8], "circle-stroke-width": 1.5, "circle-stroke-color": "#fff" } });

    [["t-cluster", "temples"], ["o-cluster", "temples-osm"]].forEach(([layer, src]) => map.on("click", layer, async e => {
      const f = e.features[0];
      const z = await map.getSource(src).getClusterExpansionZoom(f.properties.cluster_id);
      map.easeTo({ center: f.geometry.coordinates, zoom: z + 0.5 });
    }));
    ["t-point", "o-point"].forEach(l => map.on("click", l, e => openPopup(rows[e.features[0].properties.i])));
    ["t-cluster", "t-point", "o-cluster", "o-point"].forEach(l => {
      map.on("mouseenter", l, () => (map.getCanvas().style.cursor = "pointer"));
      map.on("mouseleave", l, () => (map.getCanvas().style.cursor = ""));
    });
    $("show-temples").addEventListener("change", e => {
      const v = e.target.checked ? "visible" : "none";
      ["t-cluster", "t-count", "t-point"].forEach(l => map.setLayoutProperty(l, "visibility", v));
    });
    $("show-osm").addEventListener("change", e => {
      const v = e.target.checked ? "visible" : "none";
      ["o-cluster", "o-count", "o-point"].forEach(l => map.setLayoutProperty(l, "visibility", v));
      run();
    });
  };
  // 不等全部底圖與地形下載完，樣式一好就先畫寺廟（比較快看到）
  const tryReady = () => {
    if (map.getSource("temples")) return true;
    try { ready(); } catch (e) { return false; }   // 樣式還沒好會丟錯，稍後再試
    run(); return true;
  };
  if (!tryReady()) {
    const iv = setInterval(() => { if (tryReady()) clearInterval(iv); }, 300);
  }

  // 被選到的廟：加一個會閃的紅圈，一眼看到在哪
  const hlEl = document.createElement("div"); hlEl.className = "temple-highlight";
  const hl = new maplibregl.Marker({ element: hlEl });
  function openPopup(r) {
    if (r[F.lng] == null) return;
    hl.setLngLat([r[F.lng], r[F.lat]]).addTo(map);
    const pp = new maplibregl.Popup({ offset: 10 }).setLngLat([r[F.lng], r[F.lat]]).setHTML(`
      <b>${r.osm ? "🟣" : "🛕"} ${T.esc(r[F.name])}</b><br>
      ${r.osm ? `<span class="badge osm">社群資料・政府名冊查無</span><br>` : ""}
      主祀：${T.esc(r[F.god] || "—")}<br>
      <span class="pp-addr">${T.esc(where(r))}</span><br>
      <span class="pp-tel">${r[F.phone] ? `📞 <a href="tel:${T.esc(r[F.phone].replace(/[^0-9+]/g, ""))}">${T.esc(r[F.phone])}</a><br>` : ""}</span>
      <a href="${T.navUrl(r[F.lat], r[F.lng])}" target="_blank" rel="noopener">🧭 開導航</a>
      ・<a href="temple.html?id=${encodeURIComponent(r[F.id])}">看介紹頁 ›</a>`).addTo(map);
    // 精簡檔沒有地址電話：從分檔補上
    if (F.address == null) T.templeInfo(r[F.id]).then(o => {
      if (!o) return;
      const el = pp.getElement(); if (!el) return;
      const a = el.querySelector(".pp-addr"), t = el.querySelector(".pp-tel");
      if (a && o.address) a.textContent = o.address;
      if (t && o.phone) t.innerHTML = `📞 <a href="tel:${T.esc(o.phone.replace(/[^0-9+]/g, ""))}">${T.esc(o.phone)}</a><br>`;
    });
  }

  // ---- 查詢 ----
  let timer;
  function renderList(list) {
    $("t-list").innerHTML = list.map(r => `<li data-i="${r.__i}">
      <b>${T.esc(r[F.name])}</b> <span class="badge">${T.esc(r[F.god] || "—")}</span>${r.osm ? ' <span class="badge osm">社群資料</span>' : ""}<br>
      <span class="muted">${T.esc(where(r))}</span>
      ${r[F.lng] == null ? '<br><span class="muted">（無座標）</span>' : ""}
      ${r.__d != null ? `<br><span class="dist">📍 距離約 ${T.distText(r.__d)}</span>` : ""}
      <a class="link-btn" style="padding:0" href="temple.html?id=${encodeURIComponent(r[F.id])}">介紹頁 ›</a></li>`).join("");
  }
  function run() {
    const q = $("tq").value.trim().replace(/台/g, "臺"), c = $("t-county").value, g = $("t-god").value;
    const showOsm = $("show-osm").checked;
    let hit = rows.filter(r => (showOsm || !r.osm) && (!c || r[F.county] === c) && (!g || r.g === g) &&
      (!q || T.matchQ(hay(r), r[F.god], q)));
    if (q) hit = rank(hit, q);
    const filtered = !!(q || c || g);
    if (map.getSource("temples")) {
      map.getSource("temples").setData(toGeo(filtered ? hit : rows));
      map.getSource("temples-osm").setData(toGeo(filtered ? hit : rows, true));
    }
    const noXY = hit.filter(r => r[F.lng] == null).length;
    run.lastHit = hit;
    const nOsm = hit.filter(r => r.osm).length;
    $("t-summary").textContent = `找到 ${hit.length.toLocaleString()} 間` + (nOsm ? `（名冊 ${(hit.length - nOsm).toLocaleString()}、社群資料 ${nOsm.toLocaleString()}）` : "") + (noXY ? `（其中 ${noXY} 間政府資料沒有座標，地圖上看不到）` : "") + (hit.length > 50 ? "，下方列出前 50 間" : "");
    renderList(hit.slice(0, 50));
    if (!hit.length && filtered) suggest(q, c, g, showOsm);
    if (!filtered && run.wasFiltered) MapUtil.taiwanView(map);
    run.wasFiltered = filtered;
    if (filtered && hit.length && hit.length < 3000) {
      const pts = hit.filter(r => r[F.lng] != null).map(r => [r[F.lng], r[F.lat]]);
      if (pts.length) MapUtil.fitPoints(map, pts, { maxZoom: 15, duration: 1000, pitch: 40 });
    }
  };
  // 找不到時給幾個方向：拿掉篩選、打開社群資料、名字很像的廟、Google 地圖
  function suggest(q, c, g, showOsm) {
    const count = (useOsm, cc, gg) => rows.filter(r => (useOsm || !r.osm) && (!cc || r[F.county] === cc) && (!gg || r.g === gg) && (!q || T.matchQ(hay(r), r[F.god], q))).length;
    const tips = [];
    if (c && count(showOsm, "", g)) tips.push(`<button class="chip" data-sg="county">拿掉「${T.esc(c)}」（${count(showOsm, "", g)} 間）</button>`);
    if (g && count(showOsm, c, "")) tips.push(`<button class="chip" data-sg="god">拿掉神明篩選（${count(showOsm, c, "")} 間）</button>`);
    if (!showOsm && count(true, c, g)) tips.push(`<button class="chip" data-sg="osm">也找社群資料（${count(true, c, g)} 間）</button>`);
    let near = [];
    if (q) {   // 名字很像：q 的字有一半以上出現在廟名裡
      const qs = [...new Set(q.replace(/\s+/g, ""))];
      near = rows.filter(r => (showOsm || !r.osm)).map(r => { const n = r[F.name] || ""; return [r, qs.filter(ch => n.includes(ch)).length / qs.length]; })
        .filter(([, sc]) => sc >= 0.6).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([r]) => r);
    }
    const gm = q ? `<a class="chip" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}" target="_blank" rel="noopener">到 Google 地圖找「${T.esc(q)}」</a>` : "";
    $("t-list").innerHTML = `<li class="sg"><b>找不到符合的廟</b>${tips.length ? `<div class="chips">${tips.join("")}</div>` : ""}
      ${near.length ? `<p class="muted" style="margin:8px 0 4px">名字很像的：</p>${near.map(r => `<a class="chip" href="temple.html?id=${encodeURIComponent(r[F.id])}">${T.esc(r[F.name])}<small class="muted">　${T.esc(r[F.county] || "")}${T.esc(r[F.district] || "")}</small></a>`).join(" ")}` : ""}
      ${gm ? `<p style="margin:8px 0 0">${gm}</p>` : ""}
      <p class="muted" style="font-size:.85rem;margin-top:8px">試試只打廟名的一兩個字，或神明的俗稱（媽祖、關公、土地公）。</p></li>`;
    $("t-list").querySelectorAll("[data-sg]").forEach(b => b.onclick = e => {
      e.stopPropagation();
      const k = b.dataset.sg;
      if (k === "county") $("t-county").value = ""; else if (k === "god") $("t-god").value = ""; else { $("show-osm").checked = true; $("show-osm").dispatchEvent(new Event("change")); return; }
      run();
    });
  }
  ["tq", "t-county", "t-god"].forEach(id => $(id).addEventListener(id === "tq" ? "input" : "change", () => { clearTimeout(timer); timer = setTimeout(run, 250); }));
  $("t-list").addEventListener("click", e => {
    if (e.target.closest("a")) return;
    const li = e.target.closest("li"); if (!li) return;
    const r = rows[Number(li.dataset.i)];
    if (r[F.lng] == null) { window.open("https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(r[F.name] + " " + where(r)), "_blank"); return; }
    map.flyTo({ center: [r[F.lng], r[F.lat]], zoom: 16.5, pitch: 55, duration: 1500 });
    openPopup(r);
    if (window.innerWidth < 1000) $("map").scrollIntoView({ behavior: "smooth", block: "center" });
  });
  // 網址帶 ?god=媽祖（天上聖母） 時先篩好（行事曆連過來用）
  const g0 = T.params.get("god");
  if (g0 && [...$("t-god").options].some(o => o.value === g0)) {
    $("t-god").value = g0;
    if (map.getSource("temples")) run();
    setTimeout(() => $("temple-finder").scrollIntoView({ behavior: "smooth" }), 300);
  }

  // ⬇️ 下載目前篩選結果（CSV，加 BOM 讓 Excel 正確顯示中文）
  $("btn-csv").addEventListener("click", async () => {
    let list = run.lastHit || rows;
    // 精簡檔沒有地址電話：下載 CSV 時才抓完整名冊補上
    let G = F;
    if (F.address == null) {
      $("btn-csv").disabled = true; T.toast("準備完整資料中…");
      try {
        const [R, O] = await Promise.all(full().map(p => p.catch(() => null)));
        const byId = new Map(); G = {}; R.fields.forEach((f, i) => (G[f] = i));
        R.rows.forEach(x => byId.set(x[G.id], x)); if (O) O.rows.forEach(x => { x.osm = true; byId.set(x[G.id], x); });
        list = list.map(x => Object.assign(byId.get(x[F.id]) || [], { g: x.g, osm: x.osm }));
      } catch (e) { T.toast("完整資料下載失敗，請稍後再試"); $("btn-csv").disabled = false; return; }
      $("btn-csv").disabled = false;
    }
    const head = ["名稱", "主祀神明", "神明分類", "縣市", "鄉鎮區", "地址", "電話", "教別", "登記", "經度", "緯度", "資料來源"];
    const q = v => `"${String(v == null ? "" : v).replace(/"/g, '""')}"`;
    const lines = [head.join(",")].concat(list.map(r => [r[G.name], r[G.god], r.g, r[G.county], r[G.district], r[G.address], r[G.phone],
      r[G.religion], r[G.registration], r[G.lng], r[G.lat], r.osm ? "OpenStreetMap" : "內政部寺廟名冊"].map(q).join(",")));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
    a.download = `寺廟名單_${$("t-county").value || "全台"}_${$("t-god").value || "全部"}.csv`;
    a.click();
  });

  // 📍 我附近的廟：用定位排序，列出最近 30 間
  let here = null;
  $("btn-near").addEventListener("click", () => {
    if (!navigator.geolocation) { $("t-summary").textContent = "這台裝置不支援定位。"; return; }
    $("t-summary").textContent = "定位中…（請允許瀏覽器使用位置）";
    navigator.geolocation.getCurrentPosition(p => {
      here = [p.coords.longitude, p.coords.latitude];
      showNear();
    }, () => { $("t-summary").textContent = "無法取得位置，請確認已允許定位，或改用搜尋。"; }, { enableHighAccuracy: true, timeout: 10000 });
  });
  function showNear() {
    const showOsm = $("show-osm").checked;
    const list = rows.filter(r => r[F.lng] != null && (showOsm || !r.osm));
    list.forEach(r => (r.__d = T.distM(here, [r[F.lng], r[F.lat]])));
    const near = list.sort((a, b) => a.__d - b.__d).slice(0, 30);
    $("t-summary").textContent = `離你最近的 ${near.length} 間（${T.distText(near[0].__d)} ～ ${T.distText(near[near.length - 1].__d)}）`;
    renderList(near);
    MapUtil.fitPoints(map, near.slice(0, 10).map(r => [r[F.lng], r[F.lat]]).concat([here]), { maxZoom: 16, duration: 1200, pitch: 40 });
    if (!window.__hereMarker) { const el = document.createElement("div"); el.className = "here-dot"; window.__hereMarker = new maplibregl.Marker({ element: el }); }
    window.__hereMarker.setLngLat(here).addTo(map);
    rows.forEach(r => delete r.__d);
  }
  if (!map.getSource("temples")) run();
})();

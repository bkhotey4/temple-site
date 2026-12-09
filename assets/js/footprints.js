/* 👣 我的參拜足跡：去過的廟在地圖上點亮（資料只存在手機） */
(function () {
  T.initFontToggle();
  const app = document.getElementById("app");
  const all = Object.values(T.store.get("visited", {}));
  const n = all.length;
  // 依參拜日期新到舊排（舊紀錄只有「2026/12/8」這種文字，用文字字串排會把 12 月排在 2 月前面）
  const when = v => v.ts || Date.parse(String(v.date || "").replace(/\//g, "-")) || 0;
  const counties = [...new Set(all.map(v => v.county).filter(Boolean))];
  const MEDALS = [[1, "🌱", "初次參拜"], [5, "🏮", "五廟巡禮"], [10, "⛩️", "十廟達人"], [30, "🐉", "三十廟"], [100, "👑", "百廟大師"]];
  const C_MEDALS = [[3, "🚗", "跑 3 縣市"], [10, "🗾", "跑 10 縣市"], [22, "🇹🇼", "全台走透透"]];
  const shareText = `我在「廟會通」已經參拜過 ${n} 間廟、${counties.length} 個縣市了！🙏`;
  const shareUrl = T.baseUrl() + "index.html";

  app.innerHTML = `
    <section class="card hero">
      <h2>👣 我已經參拜過 <span style="color:var(--brand)">${n}</span> 間廟</h2>
      <p class="muted">走過 ${counties.length} 個縣市${counties.length ? "：" + counties.map(T.esc).join("、") : ""}</p>
      <div class="medals">${MEDALS.map(([k, ic, t]) => `<div class="medal${n >= k ? " got" : ""}"><b>${ic}</b>${t}</div>`).join("")}
        ${C_MEDALS.map(([k, ic, t]) => `<div class="medal${counties.length >= k ? " got" : ""}"><b>${ic}</b>${t}</div>`).join("")}</div>
      <div class="btn-row">
        <a class="btn line" href="${T.lineShareUrl(shareUrl, shareText)}" target="_blank" rel="noopener">分享我的足跡到 LINE</a>
        ${n ? `<button class="btn ghost" id="fp-card">🖼️ 做成圖卡分享</button>` : ""}
        <a class="btn ghost" href="index.html">⛩️ 找下一間廟</a>
      </div>
    </section>
    ${n ? `<div class="side"><section class="card"><h2>🗺️ 足跡地圖</h2><div id="map" class="map"></div></section></div>` : ""}
    <section class="card">
      <h2>📒 參拜紀錄</h2>
      ${n ? `<ul class="temple-list">${all.sort((a, b) => when(b) - when(a)).map(v => `<li>
        <a href="temple.html?id=${encodeURIComponent(v.id)}"><b>${T.esc(v.name)}</b></a> <span class="badge">${T.esc(v.god || "")}</span><br>
        <span class="muted">${T.esc(v.county || "")}　${T.esc(v.date || "")} 參拜</span>${v.note ? `<br>📝 ${T.esc(v.note)}` : ""}</li>`).join("")}</ul>`
      : `<p>還沒有紀錄。到任何一間廟的介紹頁，按「👣 我來過了」就會點亮在這裡。</p>
         <p class="muted">小提醒：在首頁按「📍 我附近的廟」，就能找到身邊的廟。</p>`}
    </section>
    <section class="card">
      <h2>🧭 附近還沒去過的廟</h2>
      <p class="muted">用你現在的位置，找出附近還沒點亮的廟，順路去拜一下。</p>
      <button class="btn ghost" id="nb-go">📍 找我附近的</button>
      <div id="nb-out" aria-live="polite"></div>
    </section>
    <section class="card">
      <h2>💾 換手機也不怕：備份我的資料</h2>
      <p class="muted">參拜足跡、隨香路線、追的神明、轎到提醒都只存在這支手機。換手機或清除瀏覽器前，先存一個備份檔（可以傳到自己的 LINE「Keep 筆記」或雲端），到新手機再「還原」就好。</p>
      <div class="btn-row">
        <button class="btn" id="bk-save">💾 存備份檔</button>
        <label class="btn ghost" for="bk-file" style="cursor:pointer">📂 從備份檔還原</label>
      </div>
      <input type="file" id="bk-file" accept=".json,application/json" hidden>
      <p class="muted" id="bk-msg" role="status"></p>
    </section>`;

  // ---- 足跡圖卡（PNG，在手機上畫，不上傳）----
  const cardBtn = document.getElementById("fp-card");
  if (cardBtn && window.ShareCard) cardBtn.onclick = () => ShareCard.saveFootprints({
    n, counties: counties.length, text: shareText + " " + shareUrl, url: shareUrl,
    medals: MEDALS.filter(([k]) => n >= k).map(([, ic, t]) => ({ ic, t })).concat(C_MEDALS.filter(([k]) => counties.length >= k).map(([, ic, t]) => ({ ic, t }))),
    recent: all.slice().sort((a, b) => when(b) - when(a)).map(v => v.name),
    pts: all.filter(v => v.lng != null).map(v => [v.lng, v.lat])
  });

  // ---- 附近還沒去過的廟（首頁精簡檔，按了才下載）----
  document.getElementById("nb-go").onclick = () => {
    const out = document.getElementById("nb-out");
    if (!navigator.geolocation) { out.textContent = "這台裝置不支援定位。"; return; }
    out.textContent = "定位中…";
    navigator.geolocation.getCurrentPosition(async p => {
      const here = [p.coords.longitude, p.coords.latitude];
      out.textContent = "找附近的廟…";
      try {
        let D; try { D = await (await fetch("data/temples-home.json")).json(); } catch (e) { D = await (await fetch("data/temples.json")).json(); }
        const F = {}; D.fields.forEach((f, i) => (F[f] = i));
        if (F.osm != null) D.rows = D.rows.filter(r => !r[F.osm]);
        const seen = T.store.get("visited", {});
        const list = [];
        for (const r of D.rows) {
          if (r[F.lng] == null || r[F.lat] == null || seen[r[F.id]]) continue;
          const d = T.distM(here, [r[F.lng], r[F.lat]]);
          if (d <= 5000) list.push({ id: r[F.id], name: r[F.name], god: r[F.god], district: r[F.district], d });
        }
        list.sort((a, b) => a.d - b.d);
        out.innerHTML = list.length ? `<ul class="temple-list">${list.slice(0, 10).map(t => `<li>
          <a href="temple.html?id=${encodeURIComponent(t.id)}"><b>${T.esc(t.name)}</b></a> <span class="badge">${T.esc(t.god || "")}</span><br>
          <span class="muted">${T.esc(t.district || "")}　距離 ${T.distText(t.d)}</span></li>`).join("")}</ul>`
          : "5 公里內的廟你都拜過了，太厲害了 🙏";
      } catch (e) { out.textContent = "廟宇名冊載入失敗，請稍後再試。"; }
    }, () => { out.textContent = "無法取得位置，請確認有允許定位。"; }, { enableHighAccuracy: false, timeout: 10000 });
  };

  // ---- 備份／還原（只動本網站自己的資料，不上傳）----
  const SKIP = /^(lastOnlineData|offline:)/;
  document.getElementById("bk-save").onclick = () => {
    const data = {};
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (!SKIP.test(k)) data[k] = localStorage.getItem(k); }
    const d = T.ymd(T.now()).map((x, i) => i ? String(x).padStart(2, "0") : x).join("");
    T.download(JSON.stringify({ app: "temple-site", version: 1, savedAt: new Date().toISOString(), data }, null, 1), `temple-backup-${d}.json`, "application/json");
    document.getElementById("bk-msg").textContent = `已存好備份（參拜 ${n} 間）。`;
  };
  document.getElementById("bk-file").onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    const msg = document.getElementById("bk-msg");
    try {
      const j = JSON.parse(await f.text());
      if (j.app !== "temple-site" || !j.data) throw new Error("not ours");
      // 參拜足跡合併（兩支手機的都留）；其他設定以備份檔為準
      const mine = T.store.get("visited", {}), theirs = JSON.parse(j.data.visited || "{}");
      Object.entries(j.data).forEach(([k, v]) => { if (k !== "visited" && !SKIP.test(k) && typeof v === "string") localStorage.setItem(k, v); });
      const merged = Object.assign({}, theirs, mine);
      T.store.set("visited", merged);
      msg.textContent = `✅ 還原完成：參拜足跡共 ${Object.keys(merged).length} 間。重新整理中…`;
      setTimeout(() => location.reload(), 1200);
    } catch (err) { msg.textContent = "這不是廟會通的備份檔，請重新選擇。"; }
    e.target.value = "";
  };

  const pts = all.filter(v => v.lng != null);
  if (!pts.length) return;
  const map = MapUtil.createMap("map", { bounds: MapUtil.twBounds(), pitch: 30, bearing: 0 });
  pts.forEach(v => {
    const el = document.createElement("div"); el.className = "visited-dot"; el.textContent = "🏮";
    new maplibregl.Marker({ element: el }).setLngLat([v.lng, v.lat])
      .setPopup(new maplibregl.Popup({ offset: 14 }).setHTML(`<b>${T.esc(v.name)}</b><br>${T.esc(v.date || "")} 參拜<br><a href="temple.html?id=${encodeURIComponent(v.id)}">看介紹頁 ›</a>`)).addTo(map);
  });
  if (pts.length > 1) MapUtil.fitPoints(map, pts.map(v => [v.lng, v.lat]), { maxZoom: 13, pitch: 30, bearing: 0 });
  else map.jumpTo({ center: [pts[0].lng, pts[0].lat], zoom: 13 });
})();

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
        <a class="btn ghost" href="index.html">⛩️ 找下一間廟</a>
      </div>
    </section>
    ${n ? `<div class="side"><section class="card"><h2>🗺️ 足跡地圖</h2><div id="map" class="map"></div></section></div>` : ""}
    <section class="card">
      <h2>📒 參拜紀錄</h2>
      ${n ? `<ul class="temple-list">${all.sort((a, b) => when(b) - when(a)).map(v => `<li>
        <a href="temple.html?id=${encodeURIComponent(v.id)}"><b>${T.esc(v.name)}</b></a> <span class="badge">${T.esc(v.god || "")}</span><br>
        <span class="muted">${T.esc(v.county || "")}　${T.esc(v.date || "")} 參拜</span></li>`).join("")}</ul>`
      : `<p>還沒有紀錄。到任何一間廟的介紹頁，按「👣 我來過了」就會點亮在這裡。</p>
         <p class="muted">小提醒：在首頁按「📍 我附近的廟」，就能找到身邊的廟。</p>`}
    </section>`;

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

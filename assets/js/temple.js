/* 單一寺廟介紹頁（政府寺廟名冊或社群資料） */
(async function () {
  T.initFontToggle();
  const app = document.getElementById("app");
  const id = T.params.get("id") || "";
  let D, events = [];
  let NEAR = null;   // 分檔裡先算好的「附近的廟」
  try {
    // 先抓只有約 1/64 的分檔（data/t/），抓不到再退回全台大檔
    try {
      let h = 2166136261;   // FNV-1a，和 scripts/build-temple-shards.py 一致
      for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
      const k = ((h ^ (h >>> 15)) >>> 0) % 64;
      const S = await (await fetch("data/t/" + k + ".json")).json();
      const oi = S.fields.indexOf("osm");
      if (!S.rows.some(x => x[0] === id)) throw new Error("not in shard");
      D = { updatedAt: S.updatedAt, fields: S.fields, rows: S.rows.map(x => { if (x[oi]) x.osm = true; return x; }) };
      NEAR = S.near || {};
    } catch (e) { D = null; }
    if (!D) D = await (await fetch("data/temples.json")).json();
    if (NEAR && id.startsWith("osm-") && !NEAR[id]) NEAR = null;   // 社群資料的廟沒有預先算附近，改用大檔現算
    if (!NEAR && D.fields.indexOf("osm") >= 0) D = await (await fetch("data/temples.json")).json();
    if (!NEAR && id.startsWith("osm-")) {
      const O = await (await fetch("data/temples_osm.json")).json();
      O.rows.forEach(r => { r.osm = true; D.rows.push(r); });
    }
    try { events = (await T.loadData()).events; } catch (e) {}
  } catch (e) { T.showLoadError(app, e); return; }
  const F = {}; D.fields.forEach((f, i) => (F[f] = i));
  const r = D.rows.find(x => x[F.id] === id);
  // 縣市寺廟目錄頁（scripts/build-directory.py 產生的 dir/*.html）
  const DIR = { 臺北市: "taipei", 新北市: "new-taipei", 基隆市: "keelung", 桃園市: "taoyuan", 新竹市: "hsinchu-city", 新竹縣: "hsinchu-county", 苗栗縣: "miaoli",
    臺中市: "taichung", 彰化縣: "changhua", 南投縣: "nantou", 雲林縣: "yunlin", 嘉義市: "chiayi-city", 嘉義縣: "chiayi-county", 臺南市: "tainan", 高雄市: "kaohsiung",
    屏東縣: "pingtung", 宜蘭縣: "yilan", 花蓮縣: "hualien", 臺東縣: "taitung", 澎湖縣: "penghu", 金門縣: "kinmen", 連江縣: "lienchiang" };
  if (!r) { app.innerHTML = `<div class="card"><h2>找不到這間廟</h2><p><a href="index.html">回全台地圖搜尋</a></p></div>`; return; }

  const name = r[F.name], hasXY = r[F.lng] != null, ll = hasXY ? [r[F.lng], r[F.lat]] : null;
  const url = T.baseUrl() + "temple.html?id=" + encodeURIComponent(id);
  document.title = `${name}｜${r[F.county] || ""}${r[F.district] || ""}｜廟會通`;
  T.addRecent({ type: "temple", id, name, sub: (r[F.county] || "") + (r[F.district] || "") });
  T.seo({
    canonical: url,
    description: `${name}（${r[F.county] || ""}${r[F.district] || ""}）${r[F.god] ? "主祀" + r[F.god] + "，" : ""}地址、電話、導航、附近的廟與神明生日。`,
    jsonld: { "@context": "https://schema.org", "@type": "PlaceOfWorship", name, url,
      address: r[F.address] ? { "@type": "PostalAddress", streetAddress: r[F.address], addressRegion: r[F.county] || undefined, addressLocality: r[F.district] || undefined, addressCountry: "TW" } : undefined,
      telephone: r[F.phone] || undefined,
      geo: hasXY ? { "@type": "GeoCoordinates", latitude: r[F.lat], longitude: r[F.lng] } : undefined }
  });
  document.getElementById("top-title").textContent = name;
  document.getElementById("back").textContent = "‹ 全台地圖";

  // 附近的廟（3 公里內，最多 12 間，只看名冊）
  const near = NEAR ? (NEAR[id] || []).map(([i, n, g, a, lng, lat, d]) => { const x = []; x[F.id] = i; x[F.name] = n; x[F.god] = g; x[F.address] = a; x[F.lng] = lng; x[F.lat] = lat; return { x, d }; })
    : hasXY ? D.rows.filter(x => x !== r && x[F.lng] != null && !x.osm)
    .map(x => ({ x, d: T.distM(ll, [x[F.lng], x[F.lat]]) })).filter(o => o.d < 3000)
    .sort((a, b) => a.d - b.d).slice(0, 12) : [];
  // 這間廟的活動：先看名冊編號；活動沒填編號時，用「同縣市＋廟名相同」對應
  const norm = s => String(s || "").replace(/台/g, "臺").replace(/^財團法人/, "").replace(/^(..[縣市])/, "").replace(/[（(].*?[）)]/g, "").replace(/\s/g, "");
  const county = String(r[F.county] || "").replace(/台/g, "臺");
  const myEvents = events.filter(ev => ev.temple && !ev.demo && (ev.temple.registryId ? ev.temple.registryId === id
    : norm(ev.temple.name) === norm(name) && String(ev.region || ev.temple.address || "").replace(/台/g, "臺").startsWith(county)))
    .filter(ev => new Date(ev.end) > new Date(T.now().getTime() - 30 * 864e5));
  // 觀光署公告、還沒結束、標題或介紹提到這間廟（同縣市）的慶典
  let officials = [];
  try {
    const key = norm(name);
    if (key.length >= 3 && !/^(福德祠|福德廟|土地公廟|土地廟|觀音寺|媽祖廟|天后宮|關帝廟|城隍廟|王爺廟|有應公|萬善祠)$/.test(key)) {
      const FD = await (await fetch("data/festivals.json")).json();
      officials = (FD.items || []).filter(f => String(f.city || "").replace(/台/g, "臺") === county && new Date(f.end) >= T.now()
        && (f.name + (f.desc || "")).replace(/台/g, "臺").includes(key)).slice(0, 3);
    }
  } catch (e) {}
  const phone = r[F.phone];
  const mapQuery = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(name + " " + r[F.address]);

  app.innerHTML = `
    <section class="card hero">
      <p class="temple">📍 ${T.esc(r[F.county] || "")}${T.esc(r[F.district] || "")}</p>
      <h2>${r.osm ? "🟣" : "🛕"} ${T.esc(name)}</h2>
      ${r[F.god] ? `<span class="badge">主祀 ${T.esc(r[F.god])}</span>` : ""}
      ${r[F.religion] ? `<span class="badge">${T.esc(r[F.religion])}</span>` : ""}
      ${r.osm ? '<span class="badge osm">社群資料・政府名冊查無</span>' : `<span class="badge soon">${T.esc(r[F.registration])}</span>`}
      <p style="margin-top:10px">${T.esc(r[F.address] || "（沒有地址資料）")}</p>
      <div class="btn-row">
        <a class="btn" href="${hasXY ? T.navUrl(r[F.lat], r[F.lng]) : mapQuery}" target="_blank" rel="noopener">🧭 導航過去</a>
        ${phone ? `<a class="btn ghost" href="tel:${T.esc(phone.replace(/[^0-9+]/g, ""))}">📞 <span class="nw">${T.esc(phone)}</span></a>` : `<a class="btn ghost" href="${mapQuery}" target="_blank" rel="noopener">🔎 Google 地圖</a>`}
        <a class="btn line" href="${T.lineShareUrl(url, name)}" target="_blank" rel="noopener">分享到 LINE</a>
        <button class="btn ghost" id="btn-copy">📋 複製連結</button>
      </div>
    </section>

    <section class="card">
      <h2>🙏 我的參拜</h2>
      <div class="btn-row">
        <button class="btn" id="btn-visit"></button>
        <button class="btn ghost" id="btn-route"></button>
      </div>
      <div id="fest-remind"></div>
      <p class="muted" style="font-size:.85rem">記錄只存在你的手機裡，不會上傳。<a href="footprints.html">看我的足跡 ›</a>　<a href="routes.html">看我的路線 ›</a></p>
    </section>

    ${hasXY ? `<div class="side"><section class="card">
      <h2>🗺️ 位置</h2>
      <div class="map-tools">
        <button class="btn small ghost" id="view-top">⬇️ 俯視</button>
        <button class="btn small ghost" id="view-tilt">🏔️ 傾斜 3D</button>
      </div>
      <div id="map" class="map"></div>
      <div class="legend"><i>🔴 這間廟</i><i>🟡 附近 3 公里內的廟（點一下看名稱）</i></div>
    </section></div>` : `<section class="card"><p class="muted">政府資料沒有這間廟的座標，地圖無法顯示。可以用上面的「Google 地圖」按鈕找找看。</p></section>`}

    <section class="card">
      <h2>📅 活動公告</h2>
      ${myEvents.length ? myEvents.map(ev => `<p><a href="event.html?id=${encodeURIComponent(ev.id)}"><b>${T.esc(ev.title)}</b></a>${ev.status ? ` <span class="badge ${T.eventStatus(ev).key}">${T.eventStatus(ev).label}</span>` : ""}<br>
        <span class="muted">${T.solarText(new Date(ev.start))}　${T.lunar(new Date(ev.start)).text}</span></p>`).join("")
        : officials.length ? "" : `<p class="muted">目前沒有這間廟的活動公告。</p>`}
      ${officials.map(f => `<p>🎉 <b>${T.esc(f.name)}</b><br><span class="muted">${T.solarText(new Date(f.start))}${T.ymd(new Date(f.start)).join() !== T.ymd(new Date(f.end)).join() ? " ～ " + T.shortDate(new Date(f.end)) : ""}・交通部觀光署公告${f.url ? `・<a href="${T.esc(f.url)}" target="_blank" rel="noopener">原始公告</a>` : ""}</span></p>`).join("")}
      <a class="btn ghost" href="for-temples.html">🙋 我是這間廟的廟方，想做活動公告頁</a>
      ${(T.CFG.reportUrl || T.CFG.contactUrl) ? `<p style="margin-top:10px"><a href="${T.esc(T.CFG.reportUrl || T.CFG.contactUrl)}" target="_blank" rel="noopener">✏️ 這頁資料有誤？告訴我們</a>（請附上廟名：${T.esc(name)}）</p>` : ""}
    </section>

    <section class="card">
      <h2>📋 基本資料</h2>
      <table class="info">
        <tr><th>廟名</th><td>${T.esc(name)}</td></tr>
        <tr><th>主祀神明</th><td>${T.esc(r[F.god] || "—")}</td></tr>
        <tr><th>教別</th><td>${T.esc(r[F.religion] || "—")}</td></tr>
        <tr><th>登記</th><td>${r.osm ? "政府寺廟名冊查無（可能未登記，或名稱、位置不同）" : T.esc(r[F.registration])}</td></tr>
        <tr><th>地址</th><td>${T.esc(r[F.address] || "—")}</td></tr>
        <tr><th>電話</th><td>${phone ? T.esc(phone) : "—"}</td></tr>
      </table>
      <p class="muted" style="font-size:.85rem">資料來源：${r.osm
        ? '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>（© OpenStreetMap 貢獻者，ODbL）'
        : '<a href="https://data.gov.tw/dataset/8203" target="_blank" rel="noopener">內政部 全國宗教資訊系統－寺廟（政府資料開放平台）</a>' + (D.updatedAt ? `，${T.shortDate(new Date(D.updatedAt + "T12:00:00+08:00"))} 下載` : "")}。
        本頁整理自公開資料，<b>不是廟方官方網頁</b>；資料有誤請以廟方為準。</p>
    </section>

    ${near.length ? `<section class="card">
      <h2>🛕 附近的廟</h2>
      <ul class="temple-list">${near.map(o => `<li><a href="temple.html?id=${encodeURIComponent(o.x[F.id])}"><b>${T.esc(o.x[F.name])}</b></a>
        <span class="badge">${T.esc(o.x[F.god] || "—")}</span><br><span class="dist">📍 ${T.distText(o.d)}</span>
        <span class="muted">${T.esc(o.x[F.address])}</span></li>`).join("")}</ul>
    </section>` : ""}
    ${DIR[r[F.county]] && !r.osm ? `<p style="text-align:center"><a href="dir/${DIR[r[F.county]]}.html#${encodeURIComponent(r[F.district] || "")}">📚 ${T.esc((r[F.county] || "") + (r[F.district] || ""))}的所有寺廟 ›</a></p>` : ""}`;

  document.getElementById("footer").innerHTML = `<p>本頁整理自公開資料，非廟方官方網頁。</p><p>本站不收集任何個人資料。</p>${T.translateLinks(T.baseUrl() + "temple.html?id=" + encodeURIComponent(id))}`;
  document.getElementById("btn-copy").onclick = async () => {
    try { await navigator.clipboard.writeText(name + "\n" + url); document.getElementById("btn-copy").textContent = "✅ 已複製"; } catch (e) {}
  };

  // 👣 我來過了／⭐ 加入路線
  const me = { id, name, lng: r[F.lng], lat: r[F.lat], county: r[F.county], god: r[F.god] };
  const vBtn = document.getElementById("btn-visit"), rBtn = document.getElementById("btn-route");
  const paint = () => {
    const v = T.store.get("visited", {})[id];
    vBtn.textContent = v ? `✅ 來過了（${v.date}）` : "👣 我來過了";
    vBtn.className = v ? "btn ghost" : "btn";
    // 📝 參拜小記：來過了才出現，只存在這支手機
    let note = document.getElementById("visit-note");
    if (v && !note) {
      note = document.createElement("label"); note.id = "visit-note"; note.className = "field";
      note.innerHTML = `📝 記一句話（只存在這支手機）<input class="in" maxlength="120" placeholder="例如：和媽媽一起來，求了平安符">`;
      (vBtn.closest(".btn-row") || vBtn).after(note);
      const inp = note.querySelector("input");
      inp.value = v.note || "";
      inp.onchange = () => { const all = T.store.get("visited", {}); if (all[id]) { all[id].note = inp.value.trim(); T.store.set("visited", all); T.toast("已記下"); } };
    } else if (!v && note) note.remove();
    const inRoute = T.store.get("myRoute", []).some(x => x.id === id);
    rBtn.textContent = inRoute ? "✔️ 已在我的路線" : "⭐ 加入我的參拜路線";
  };
  vBtn.onclick = () => {
    const all = T.store.get("visited", {});
    if (all[id]) { if (!confirm("要取消這間廟的參拜紀錄嗎？")) return; delete all[id]; }
    else { all[id] = Object.assign({}, me, { date: new Date().toLocaleDateString("zh-TW"), ts: Date.now() }); T.toast(`🎉 已點亮！你總共參拜過 ${Object.keys(all).length} 間廟`); }
    T.store.set("visited", all); paint();
  };
  rBtn.onclick = () => {
    let list = T.store.get("myRoute", []);
    if (list.some(x => x.id === id)) list = list.filter(x => x.id !== id);
    else { if (!hasXY) { T.toast("這間廟沒有座標，無法排進路線"); return; } list.push(me); T.toast(`⭐ 已加入，路線裡有 ${list.length} 間廟`); }
    T.store.set("myRoute", list); paint();
  };
  paint();

  // 🎂 主神生日提醒
  if (window.Festivals) {
    const g = T.godGroup(r[F.god]);
    const fs = Festivals.upcoming(370).filter(f => f.god === g);
    if (fs.length) {
      const f = fs[0];
      document.getElementById("fest-remind").innerHTML = `<div class="eta-box">🎂 這間廟的主神 <b>${T.esc(g)}</b>：下一個重要日子是「${T.esc(f.name)}」<b>${T.solarText(f.date)}</b>（${T.lunar(f.date).text}，還有 ${f.days} 天）
        <br><button class="btn small" id="btn-fest" style="margin-top:6px">📅 提前提醒我（未來 3 年）</button></div>`;
      // 行事曆檔放未來 3 年（農曆節日無法設每年重複）
      const fs3 = Festivals.upcoming(3 * 365 + 5).filter(x => x.god === g);
      document.getElementById("btn-fest").onclick = () => T.download(T.ics(fs3.map(x => ({ uid: `fest-${id}-${x.m}-${x.d}-${T.ymd(x.date)[0]}`, start: x.date, allDay: true,
        title: `🙏 ${name}：${x.name}`, desc: `${T.lunar(x.date).text}\n${url}`, location: r[F.address], alarms: [7 * 1440, 1440] })), name + "生日"), `${name}_生日提醒.ics`);
    }
  }

  if (!hasXY) return;
  const mapEl = document.getElementById("map");
  await MapUtil.whenVisible(mapEl);
  try { await MapUtil.loadLib(); }
  catch (e) { mapEl.innerHTML = `<p class="muted" style="padding:12px">地圖載入失敗，請檢查網路後重新整理。</p>`; return; }
  const map = MapUtil.createMap("map", { center: ll, zoom: 15.5, pitch: 55 });
  const el = document.createElement("div"); el.className = "marker-temple"; el.textContent = "🛕 " + name;
  new maplibregl.Marker({ element: el }).setLngLat(ll).addTo(map);
  near.forEach(o => {
    const d = document.createElement("div"); d.className = "near-dot"; d.setAttribute("role", "button"); d.tabIndex = 0;
    new maplibregl.Marker({ element: d }).setLngLat([o.x[F.lng], o.x[F.lat]])
      .setPopup(new maplibregl.Popup({ offset: 10 }).setHTML(`<b>${T.esc(o.x[F.name])}</b><br>${T.distText(o.d)}<br>
        <a href="temple.html?id=${encodeURIComponent(o.x[F.id])}">看介紹頁 ›</a>`)).addTo(map);
  });
  document.getElementById("view-top").onclick = () => MapUtil.topView(map);
  document.getElementById("view-tilt").onclick = () => MapUtil.tiltView(map);
})();

/* 單一活動頁 */
(async function () {
  T.initFontToggle();
  const app = document.getElementById("app");
  let data;
  try { data = await T.loadData(); }
  catch (e) { T.showLoadError(app, e); return; }

  const id = T.params.get("id");
  const ev = data.events.find(x => x.id === id);
  if (!ev) {
    app.innerHTML = `<div class="card"><h2>找不到這個活動</h2><p>可能是網址打錯，或活動已經下架了。</p>
      <div class="btn-row"><a class="btn" href="index.html">🗺️ 看全台廟會活動</a></div></div>`;
    document.getElementById("footer").innerHTML = "";
    return;
  }
  const keepNow = T.params.get("now") ? "?now=" + encodeURIComponent(T.params.get("now")) : "";
  document.getElementById("back").href = "index.html" + keepNow;

  if (ev.theme && ev.theme.color) document.documentElement.style.setProperty("--brand", ev.theme.color);
  document.title = `${ev.title}｜${ev.temple.name}`;
  if (!T.params.get("draft")) T.addRecent({ type: "event", id: ev.id, name: ev.title, sub: ev.temple.name });
  // 搜尋引擎：正式活動加上 Event 結構化資料（Google 搜尋可能顯示日期、地點）；範例活動不讓搜尋引擎收錄
  T.seo(ev.demo || T.params.get("draft") ? { noindex: true } : {
    canonical: T.eventUrl(ev),
    description: `${T.solarText(new Date(ev.start))} ${ev.temple.name}${ev.title}：時間、路線、停駕點、交通管制。${ev.summary || ""}`,
    jsonld: {
      "@context": "https://schema.org", "@type": "Event", name: ev.title, startDate: ev.start, endDate: ev.end,
      eventStatus: "https://schema.org/" + ({ cancelled: "EventCancelled", postponed: "EventPostponed" }[ev.status] || "EventScheduled"), eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
      isAccessibleForFree: true, description: ev.summary || "", url: T.eventUrl(ev),
      image: [T.baseUrl() + "assets/og/" + encodeURIComponent(ev.id) + ".png"],
      location: { "@type": "Place", name: ev.temple.name, address: ev.temple.address || ev.region || "",
        geo: ev.temple.lat ? { "@type": "GeoCoordinates", latitude: ev.temple.lat, longitude: ev.temple.lng } : undefined },
      organizer: { "@type": "Organization", name: ev.temple.name, url: ev.temple.facebook || undefined }
    }
  });
  document.getElementById("top-title").textContent = ev.temple.name;

  const start = new Date(ev.start), end = new Date(ev.end);
  const st = T.eventStatus(ev);
  const url = T.eventUrl(ev);
  const surl = T.shareUrl(ev);
  const delay = Number(ev.delayMinutes) || 0;

  // 各站調整後時間（延誤分鐘數套用在起駕之後的站）。
  // 多日活動：延誤公告只影響公告當天的站，不會把隔天、後天的行程也往後推
  const delayDay = ev.delayFrom ? T.shortDate(new Date(ev.delayFrom)) : null;
  const stops = (ev.stops || []).map((s, i) => {
    const orig = new Date(s.eta);
    const hit = i > 0 && (!delayDay || T.shortDate(orig) === delayDay);
    const adj = hit ? new Date(orig.getTime() + delay * 60000) : orig;
    return Object.assign({}, s, { i, orig, adj });
  });
  const legs = T.routeLegs(ev);              // 沿道路的各段路線（沒算過的段先用直線）
  const off = st.key === "cancelled" || st.key === "postponed";   // 取消／延期：不推估神轎位置
  // 定點活動（煙火、晚會：ev.venue = true）沒有神轎移動，時間表是「節目表」，改顯示「現在進行到哪個節目」
  const V = !!ev.venue;
  const where = () => V ? venueAt(stops) : T.palanquinAt(stops, legs);
  const pos = off ? null : where();   // 神轎位置：共用函式，其他功能可傳不同時間呼叫

  // ---- 公告列 ----
  renderTicker();

  // ---- 直播：廟方在 events.json 填 liveUrl（臉書／YouTube 直播網址），活動當天才顯示 ----
  const liveUrl = /^https:\/\//.test(ev.liveUrl || "") ? ev.liveUrl : "";
  const liveOn = liveUrl && !off && (st.key === "live" || (st.key === "soon" && start - T.now() < 864e5));
  const liveBtn = liveOn ? `<a class="btn live-btn" href="${T.esc(liveUrl)}" target="_blank" rel="noopener">${st.key === "live" ? "🔴 看直播" : "📺 直播連結"}</a>` : "";
  // ---- 主內容 ----
  const multi = T.shortDate(start) !== T.shortDate(end);
  app.innerHTML = `
    ${(st.key === "done" && ev.recap && ev.recap.published) ? `<a class="card recap-banner" href="recap.html?id=${encodeURIComponent(ev.id)}${T.params.get("now") ? "&now=" + encodeURIComponent(T.params.get("now")) : ""}">
      <span style="font-size:2rem">🎉</span><span><b>活動圓滿落幕！</b><br>看照片與路線回顧 ›</span></a>` : ""}
    ${off ? `<section class="card status-banner ${st.key}" role="alert">
      <b>${st.key === "cancelled" ? "⛔ 本次活動已取消" : "⏸️ 本次活動延期，新日期請等廟方公告"}</b>
      ${ev.statusNote ? `<p>${T.esc(ev.statusNote)}</p>` : ""}
      <p class="muted">${ev.statusTime ? T.shortDate(new Date(ev.statusTime)) + " " + T.timeText(new Date(ev.statusTime)) + " 公告。" : ""}下面是原本的行程，僅供參考，請勿前往。</p>
    </section>` : ""}
    ${ev.demo ? `<section class="card status-banner demo" role="note"><b>🧪 這是示範頁，不是真的活動</b>
      <p>廟名、地址、時間、路線都是虛構的，只是讓廟方看看活動頁長什麼樣子。請不要依這頁前往。</p>
      <a href="index.html">看真實收錄的活動 ›</a></section>` : ""}
    <section class="card hero">
      <p class="temple">🏮 ${T.esc(ev.temple.name)}｜主祀 ${T.esc(ev.temple.god || "")}</p>
      <h2>${T.esc(ev.title)}</h2>
      <span class="badge ${st.key}">${st.label}</span>
      <span class="badge">${T.esc(ev.type)}</span>
      ${ev.demo ? '<span class="badge demo">示範資料</span>' : ""}
      <div class="datebox">
        <div><small>國曆</small><b>${T.solarText(start)}</b>${multi ? `<br><small>至 ${T.solarText(end)}</small>` : ""}</div>
        <div><small>農曆</small><b>${T.lunar(start).text.replace("農曆", "")}</b>${multi ? `<br><small>至 ${T.lunar(end).text.replace("農曆", "")}</small>` : ""}</div>
      </div>
      ${st.key === "soon" ? `<div class="countdown" id="countdown"></div>` : ""}
      <div>⏰ ${T.timeText(start)} ${V ? "開始" : "起駕"}　→　${multi ? T.shortDate(end) + " " : ""}${T.timeText(end)} 結束</div>
      ${ev.summary ? `<p>${T.esc(ev.summary)}</p>` : ""}
      <div class="btn-row">
        <a class="btn line" href="${T.lineShareUrl(surl, ev.title)}" target="_blank" rel="noopener">分享到 LINE</a>
        ${liveBtn}
        <button class="btn ghost" id="btn-share">📤 分享 / 複製</button>
        <button class="btn ghost" id="btn-ics"${off ? " hidden" : ""}>📅 加入行事曆</button>
        <a class="btn ghost"${off ? " hidden" : ""} href="poster.html?id=${encodeURIComponent(ev.id)}" target="_blank">🖨️ 海報／LINE 圖卡</a>
        <a class="btn ghost" id="btn-watch" href="event.html?id=${encodeURIComponent(ev.id)}&mode=watch${T.params.get("now") ? "&now=" + encodeURIComponent(T.params.get("now")) : ""}">👀 外地親友看這裡</a>
      </div>
    </section>

    <div class="side">
    ${pos ? `<section class="card now-pos">
      <h2>${V ? "🎆 現在進行到哪個節目？" : "🙏 神轎現在大約在哪？"}</h2>
      <div class="big">${T.esc(pos.text)}</div>
      <div class="sub">${T.esc(pos.sub)}</div>
      <div class="progress"><span style="width:${pos.pct}%"></span></div>
      <div class="sub" style="margin-top:6px">依時間表${delay ? `與最新公告（延後 ${delay} 分鐘）` : ""}推估，實際以現場為準。</div>
      <div class="btn-row" style="grid-template-columns:1fr 1fr">
        ${"speechSynthesis" in window ? `<button class="btn small" id="btn-speak">🔊 唸給我聽</button>` : ""}
        ${pos.lngLat ? `<button class="btn small ghost" id="btn-findme">📍 在地圖上看</button>` : ""}
      </div>
      ${pos.before || pos.done ? "" : `<a class="btn small line" style="width:100%;margin-top:8px" target="_blank" rel="noopener"
        href="${T.lineShareUrl(T.shareUrl(ev, "watch"), `【${ev.temple.name.replace(/（.*?）/, "")} ${ev.title}】${T.timeText(T.now())} ${V ? "現場" : "神轎"}${pos.text.startsWith("在") || pos.text.startsWith("「") ? "" : "："}${pos.text}。${pos.sub}（依時間表推估）`)}">📤 ${V ? "把現在進行到哪傳給家人" : "把神轎現在位置傳給家人"}（LINE）</a>`}
    </section>` : ""}

    <section class="card">
      <h2>${V ? "🗺️ 活動地點" : "🗺️ 路線地圖"}</h2>
      <div class="map-tools">
        <button class="btn small ghost" id="view-top">⬇️ 俯視</button>
        <button class="btn small ghost" id="view-tilt">🏔️ 傾斜 3D</button>
        ${V ? "" : `<button class="btn small ghost" id="view-route">🔁 看整條路線</button>`}
        ${"serviceWorker" in navigator ? `<button class="btn small ghost" id="save-offline">📥 存離線地圖</button>` : ""}
        ${V ? "" : `<button class="btn small ghost" id="dl-gpx" title="給 Google 地球、登山、單車 App 用">🧭 下載路線檔（GPX）</button>`}
      </div>
      <div id="map" class="map"></div>
      <div class="legend">
        <i>${V ? "① 活動地點（點一下可導航）" : "① 停駕點（點一下可導航）"}</i><i>🍱 供餐</i><i>🚻 廁所</i><i>🅿️ 停車</i><i>⛑️ 醫護</i><i style="color:#d32f2f">━ ━ 交通管制</i><i style="color:#b34f00">━ ━ 鞭炮／人潮</i>
      </div>
    </section>

    </div>

    <section class="card">
      <h2>${V ? "🕒 節目表" : "🕒 時間表"}</h2>
      <ol class="timeline">${stops.map((s, i) => dayHead(s, i) + stopItem(s, i)).join("")}</ol>
    </section>

    <div id="ex-weather"></div>
    <div id="ex-remind"></div>
    <div id="ex-join"></div>
    <div id="ex-facility"></div>
    <div id="ex-warn"></div>
    <div id="ex-sources"></div>
    ${off || V || !stops.length ? "" : `<details class="card along" id="along">
      <summary><h2 style="display:inline">🛕 沿途可以順道參拜的廟</h2></summary>
      <p class="muted">遶境路線旁 300 公尺內、政府寺廟名冊上的廟，依神轎經過的順序排列。</p>
      <div id="along-list" class="muted">載入中…</div>
    </details>`}

    ${(ev.traffic && ev.traffic.some(t => !t.kind)) ? `<section class="card ex-practical">
      <h2>🚧 交通管制</h2>
      <p class="disclaimer">⚠️ 警方會視現場人潮機動調整，請以警察局原始公告為準。</p>
      ${ev.traffic.filter(t => !t.kind).map((t, i) => `<div class="traffic-item">
        <b>${T.esc(t.road)}</b> <span data-tw="${i}"></span><br>
        ⏰ ${T.esc(t.time)}<br>
        ↪️ 替代道路：${T.esc(t.detour || "—")}<br>
        ${t.source && t.source.url ? `📄 <a href="${T.esc(t.source.url)}" target="_blank" rel="noopener">原始公告：${T.esc(t.source.title || t.source.url)}</a>` : ""}
      </div>`).join("")}
    </section>` : ""}

    <section class="card ex-practical">
      <h2>🛕 宮廟資訊</h2>
      <p>📍 ${T.esc(ev.temple.address || "")}</p>
      <div class="btn-row">
        <a class="btn" href="${T.navUrl(ev.temple.lat, ev.temple.lng)}" target="_blank" rel="noopener">🧭 導航到廟</a>
        ${ev.temple.phone ? `<a class="btn ghost" href="tel:${T.esc(ev.temple.phone.replace(/[^0-9+]/g, ""))}">📞 打電話</a>` : ""}
        ${ev.temple.facebook ? `<a class="btn ghost" href="${T.esc(ev.temple.facebook)}" target="_blank" rel="noopener">臉書粉專</a>` : ""}
      </div>
    </section>

    <section class="card qr-box">
      <h2 style="justify-content:center">📱 掃描分享給親友</h2>
      <div id="qr"></div>
      <p style="word-break:break-all;color:var(--muted);font-size:.85rem">${T.esc(url)}</p>
      <div id="install-slot"></div>
    </section>`;

  document.getElementById("footer").innerHTML = `
    <p>${T.esc(ev.credit || "")}</p>
    <p>資料更新：${T.solarText(new Date(data.updatedAt))}。${T.esc(data.refreshNote || "")}</p>
    <p>本頁不收集任何個人資料，不代收任何款項。</p>
    ${T.translateLinks(url)}`;

  // ---- QR ----
  if (window.qrcode) {
    const qr = qrcode(0, "M"); qr.addData(url); qr.make();
    document.getElementById("qr").innerHTML = `<img alt="QR code" src="${qr.createDataURL(6, 2)}">`;
  }

  T.installHint(document.getElementById("install-slot"));

  // ---- 分享 / 行事曆 ----
  document.getElementById("btn-share").onclick = async () => {
    const text = `${ev.title}｜${ev.temple.name}\n${T.solarText(start)} ${T.lunar(start).text}`;
    if (navigator.share) { try { await navigator.share({ title: ev.title, text, url: surl }); } catch (e) {} }
    else { await navigator.clipboard.writeText(text + "\n" + surl); alertLite("已複製連結，可以貼到 LINE 或臉書"); }
  };
  // 加入行事曆：正式活動可以「訂閱」（廟方改時間、取消會自動更新）；範例或還沒產生訂閱檔就下載一次
  document.getElementById("btn-ics").onclick = async () => {
    let feeds = null;
    if (!ev.demo) try { feeds = await (await fetch("feeds/index.json", { cache: "no-cache" })).json(); } catch (e) {}
    if (!feeds || !(feeds.events || []).includes(ev.id)) return downloadICS();
    let box = document.getElementById("ics-box");
    if (box) { box.remove(); return; }
    const u = T.baseUrl() + "feeds/event/" + encodeURIComponent(ev.id) + ".ics", wc = u.replace(/^https?:/, "webcal:");
    document.getElementById("btn-ics").closest(".btn-row").insertAdjacentHTML("afterend", `<div class="ics-box" id="ics-box">
      <p><b>📅 加入行事曆</b>：用「訂閱」的話，廟方之後改時間或取消，你手機裡這一筆也會自動更新。</p>
      <div class="btn-row">
        <a class="btn" href="https://calendar.google.com/calendar/r?cid=${encodeURIComponent(wc)}" target="_blank" rel="noopener">訂閱到 Google 日曆</a>
        <a class="btn ghost" href="${T.esc(wc)}">訂閱到 iPhone 行事曆</a>
        <button class="btn ghost" id="ics-once">只下載一次</button>
      </div></div>`);
    document.getElementById("ics-once").onclick = () => downloadICS();
  };

  // ---- 地圖 ----
  const line = T.routeLine(legs);
  await T.afterPaint();
  const map = MapUtil.createMap("map", { center: [ev.temple.lng, ev.temple.lat], zoom: 14, pitch: 55 });
  // 拉遠看整條路線時，供餐／廁所圖示縮小，不要蓋住停駕點
  const farPoi = () => map.getContainer().classList.toggle("poi-far", map.getZoom() < 14.5);
  map.on("zoomend", farPoi); map.on("load", farPoi);
  const fitRoute = (o) => MapUtil.fitPoints(map, line.concat((ev.pois || []).map(p => [p.lng, p.lat])), o);
  fitRoute();
  MapUtil.onStyle(map, () => {
    map.addSource("route", { type: "geojson", data: { type: "Feature", geometry: { type: "LineString", coordinates: line } } });
    map.addLayer({ id: "route-casing", type: "line", source: "route", paint: { "line-color": "#fff", "line-width": 10 }, layout: { "line-cap": "round", "line-join": "round" } });
    map.addLayer({ id: "route", type: "line", source: "route", paint: { "line-color": getComputedStyle(document.documentElement).getPropertyValue("--brand").trim() || "#b3261e", "line-width": 6 }, layout: { "line-cap": "round", "line-join": "round" } });
    const traffic = (ev.traffic || []).filter(t => t.path && t.path.length > 1 && !t.kind);
    if (traffic.length) {
      map.addSource("traffic", { type: "geojson", data: { type: "FeatureCollection", features: traffic.map(t => ({ type: "Feature", properties: { road: t.road, time: t.time, detour: t.detour || "", done: trafficDone(t) }, geometry: { type: "LineString", coordinates: t.path } })) } });
      map.addLayer({ id: "traffic", type: "line", source: "traffic", paint: { "line-color": ["case", ["get", "done"], "#9e9e9e", "#d32f2f"], "line-opacity": ["case", ["get", "done"], 0.45, 1], "line-width": 7, "line-dasharray": [1.5, 1] } });
      map.on("click", "traffic", e => {
        const p = e.features[0].properties;
        new maplibregl.Popup().setLngLat(e.lngLat).setHTML(`🚧 <b>${T.esc(p.road)}</b><br>${T.esc(p.time)}<br>替代：${T.esc(p.detour)}`).addTo(map);
      });
    }
  });

  const nowT = T.now();
  const stopMarkers = [];
  stops.forEach((s, idx) => {
    if (V && idx > 0 && s.lat === stops[0].lat && s.lng === stops[0].lng) return;   // 定點活動：同一個地點只畫一個標記
    const el = document.createElement("div");
    el.className = "marker-stop" + (s.adj < nowT && pos && idx < pos.idx ? " passed" : "");
    el.textContent = idx + 1; el.style.zIndex = "3";   // 停駕點蓋在供餐、廁所圖示上面，號碼才不會被擋住
    const mk = new maplibregl.Marker({ element: el }).setLngLat([s.lng, s.lat]).setPopup(new maplibregl.Popup({ offset: 20 }).setHTML(`
      <b>${idx + 1}. ${T.esc(s.name)}</b><br>預計 ${T.timeText(s.adj)}${multi ? "（" + T.shortDate(s.adj) + "）" : ""}<br>
      ${s.note ? T.esc(s.note) + "<br>" : ""}<a href="${T.navUrl(s.lat, s.lng)}" target="_blank" rel="noopener">🧭 開導航</a>`)).addTo(map);
    stopMarkers.push(mk);
  });
  const ICON = { food: "🍱", toilet: "🚻", parking: "🅿️", firstaid: "⛑️", water: "🚰" };
  (ev.pois || []).forEach(p => {
    const el = document.createElement("div");
    el.className = "marker-poi"; el.textContent = ICON[p.type] || "📍"; el.style.zIndex = "1";
    new maplibregl.Marker({ element: el }).setLngLat([p.lng, p.lat]).setPopup(new maplibregl.Popup({ offset: 14 }).setHTML(`
      <b>${T.esc(p.name)}</b><br>${p.note ? T.esc(p.note) + "<br>" : ""}<a href="${T.navUrl(p.lat, p.lng)}" target="_blank" rel="noopener">🧭 開導航</a>`)).addTo(map);
  });
  let palMarker = null;
  if (pos && pos.lngLat) {
    const el = document.createElement("div"); el.className = "marker-palanquin"; el.textContent = "🛕"; el.style.zIndex = "5";
    palMarker = new maplibregl.Marker({ element: el }).setLngLat(pos.lngLat).setPopup(new maplibregl.Popup({ offset: 24 }).setHTML(`<b>神轎預估位置</b><br>${T.esc(pos.text)}`)).addTo(map);
    const btn = document.getElementById("btn-findme");
    if (btn) btn.onclick = () => {
      map.flyTo({ center: pos.lngLat, zoom: 16.5, pitch: 60, duration: 1500 });
      document.getElementById("map").scrollIntoView({ behavior: "smooth", block: "center" });
    };
  }
  // 點時間表的「在地圖上看」→ 地圖飛到該站並打開說明
  document.querySelectorAll("[data-fly]").forEach(b => b.addEventListener("click", () => {
    const i = Number(b.dataset.fly);
    map.flyTo({ center: [stops[i].lng, stops[i].lat], zoom: 17, pitch: 60, duration: 1500 });
    stopMarkers.forEach((m, j) => { const p = m.getPopup(); if (j === i) { if (!p.isOpen()) m.togglePopup(); } else if (p.isOpen()) m.togglePopup(); });
    if (window.innerWidth < 1000) document.getElementById("map").scrollIntoView({ behavior: "smooth", block: "center" });
  }));

  // 🔗 分享某一站：「我們在第 5 站等」，對方點開會直接跳到那一站
  const stopLink = i => { const u = T.shareUrl(ev); return u + (u.includes("?") ? "&" : "?") + "stop=" + (i + 1); };
  document.addEventListener("click", async e => {
    const b = e.target.closest("[data-share-stop]"); if (!b) return;
    const i = Number(b.dataset.shareStop), s = stops[i], u = stopLink(i);
    const text = `${ev.title}｜第 ${i + 1} 站「${s.name}」，預計 ${T.shortDate(s.adj)} ${T.timeText(s.adj)} 到`;
    if (navigator.share) { try { await navigator.share({ title: ev.title, text, url: u }); } catch (err) {} return; }
    try { await navigator.clipboard.writeText(text + "\n" + u); T.toast("已複製這一站的連結，貼到 LINE 就好"); }
    catch (err) { window.open(T.lineShareUrl(u, text), "_blank", "noopener"); }
  });
  // 網址帶 ?stop=N：標出那一站、捲過去、地圖飛過去
  const stop0 = Number(T.params.get("stop")) - 1;
  if (stops[stop0]) {
    const li = document.querySelector(`.timeline li[data-stop="${stop0}"]`);
    if (li) { li.classList.add("shared"); setTimeout(() => li.scrollIntoView({ behavior: "smooth", block: "center" }), 400); }
    map.jumpTo({ center: [stops[stop0].lng, stops[stop0].lat], zoom: 16.5 });
    const mk = stopMarkers[stop0]; if (mk && !mk.getPopup().isOpen()) mk.togglePopup();
  }

  // 🚧 交通管制：依現在時間標「管制中／幾點開始／已解除」，每分鐘更新；地圖上已解除的變灰
  function trafficDone(t) { const w = T.windowStatus(T.timeWindows(t.time, ev.start)); return !!(w && w.key === "done"); }
  function trafficBadges() {
    const list = (ev.traffic || []).filter(t => !t.kind);
    document.querySelectorAll("[data-tw]").forEach(el => {
      const w = T.windowStatus(T.timeWindows(list[Number(el.dataset.tw)].time, ev.start));
      el.innerHTML = !w ? "" : w.key === "live" ? `<span class="badge live">管制中・${T.timeText(w.until)} 解除</span>`
        : w.key === "soon" ? `<span class="badge soon">${T.timeText(w.from)} 開始管制</span>`
        : w.key === "done" ? `<span class="badge">已解除</span>` : "";
      el.closest(".traffic-item").classList.toggle("done", !!w && w.key === "done");
    });
    const src = map.getSource && map.getSource("traffic");
    if (src) src.setData({ type: "FeatureCollection", features: (ev.traffic || []).filter(t => t.path && t.path.length > 1 && !t.kind).map(t => ({ type: "Feature", properties: { road: t.road, time: t.time, detour: t.detour || "", done: trafficDone(t) }, geometry: { type: "LineString", coordinates: t.path } })) });
  }
  trafficBadges(); setInterval(trafficBadges, 60e3);

  // 🔊 唸給我聽（瀏覽器內建語音，不用網路服務）
  const speakBtn = document.getElementById("btn-speak");
  if (speakBtn) speakBtn.onclick = () => {
    speechSynthesis.cancel();
    const lines = [`${ev.temple.name.replace(/（.*?）/g, "")}，${ev.title}。`, pos.text.replace(/[「」→]/g, m => m === "→" ? "往" : "") + "。", pos.sub.replace(/[「」]/g, "") + "。"];
    const latest = (ev.announcements || [])[0];
    if (latest) lines.push("最新公告：" + latest.text);
    const u = new SpeechSynthesisUtterance(lines.join(""));
    u.lang = "zh-TW"; u.rate = 0.85;
    const v = speechSynthesis.getVoices().find(v => /zh[-_]TW/i.test(v.lang));
    if (v) u.voice = v;
    speechSynthesis.speak(u);
  };

  // 倒數計時
  const cd = document.getElementById("countdown");
  if (cd) {
    const tick = () => {
      let ms = start - T.now(); if (ms < 0) ms = 0;
      const d = Math.floor(ms / 864e5), h = Math.floor(ms / 36e5) % 24, m = Math.floor(ms / 6e4) % 60;
      cd.innerHTML = `距離${V ? "開始" : "起駕"}還有 <b>${d}</b> 天 <b>${h}</b> 小時 <b>${m}</b> 分`;
    };
    tick(); setInterval(tick, 30000);
  }

  // 活動進行中：神轎位置每分鐘在原地更新；每 2 分鐘檢查有沒有新公告、延誤或取消，
  // 有變動才提示「更新畫面」（不再整頁自動重新整理，看到一半的地圖和捲動位置不會跑掉）
  const simulated = !!T.params.get("now");
  if (pos && !pos.before && !pos.done && !simulated) setInterval(() => {
    const p = where(), card = document.querySelector(".now-pos"); if (!p || !card) return;
    card.querySelector(".big").textContent = p.text;
    card.querySelectorAll(".sub")[0].textContent = p.sub;
    card.querySelector(".progress span").style.width = p.pct + "%";
    if (window.__EV && __EV.palMarker && p.lngLat) __EV.palMarker.setLngLat(p.lngLat);
  }, 60000);
  const fp = e => JSON.stringify([(e.announcements || []).map(a => [a.time, a.text]), e.delayMinutes || 0, e.delayFrom || "", e.status || "", (e.stops || []).map(s => s.eta), e.start, e.end]);
  const watching = !simulated && (st.key === "live" || (st.key === "soon" && start - T.now() < 864e5));
  if (watching) {
    const mine = fp(ev);
    let hiddenAt = 0, changed = false;
    const check = async () => {
      if (changed) return;
      try {
        const d = await T.loadData(), e2 = d.events.find(x => x.id === ev.id);
        if (!e2 || fp(e2) === mine) return;
        changed = true;
        const bar = document.createElement("div");
        bar.className = "update-bar"; bar.setAttribute("role", "status");
        bar.innerHTML = `📢 有新公告或時間更新　<button class="btn small">更新畫面</button>`;
        bar.querySelector("button").onclick = () => location.reload();
        document.body.appendChild(bar);
        if (document.hidden) hiddenAt = hiddenAt || Date.now();
      } catch (err) { /* 沒網路就下次再試 */ }
    };
    setInterval(check, 2 * 60000);
    // 手機切回這個頁面時：離開超過 3 分鐘先檢查；已知有變動就直接更新
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) { hiddenAt = Date.now(); return; }
      if (changed) location.reload();
      else if (hiddenAt && Date.now() - hiddenAt > 3 * 60000) check();
      hiddenAt = 0;
    });
  }

  document.getElementById("view-top").onclick = () => MapUtil.topView(map);
  document.getElementById("view-tilt").onclick = () => MapUtil.tiltView(map);
  if (!V) document.getElementById("view-route").onclick = () => fitRoute({ duration: 1000 });

  // ---- 存離線地圖：遶境現場人多常常沒訊號，事先把路線附近的地圖存進手機 ----
  const offBtn = document.getElementById("save-offline");
  if (offBtn) offBtn.onclick = async () => {
    if (!navigator.serviceWorker.controller) { T.toast("這個瀏覽器還沒準備好離線功能，重新整理一次再試"); return; }
    const pts = stops.map(s => [s.lng, s.lat]).concat((ev.pois || []).map(p => [p.lng, p.lat]), legs.flat()).filter(p => p && p[0] != null);
    if (!pts.length) return;
    const pad = 0.006;   // 路線外圍多存約 600 公尺
    const W = Math.min(...pts.map(p => p[0])) - pad, E = Math.max(...pts.map(p => p[0])) + pad;
    const S = Math.min(...pts.map(p => p[1])) - pad, N = Math.max(...pts.map(p => p[1])) + pad;
    const tx = (lng, z) => Math.floor((lng + 180) / 360 * 2 ** z);
    const ty = (lat, z) => { const r = lat * Math.PI / 180; return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * 2 ** z); };
    const urls = [];
    const style = map.getStyle();
    for (const [id, src] of Object.entries(style.sources || {})) {
      const live = map.getSource(id);
      const tpl = (live && live.tiles) || src.tiles;
      if (!tpl || !tpl.length || !/^(vector|raster|raster-dem)$/.test(src.type)) continue;
      const maxz = Math.min((live && live.maxzoom) || src.maxzoom || 14, 15), minz = Math.max(10, maxz - 4);
      for (let z = minz; z <= maxz; z++)
        for (let x = tx(W, z); x <= tx(E, z); x++)
          for (let y = ty(N, z); y <= ty(S, z); y++) urls.push(tpl[0].replace("{z}", z).replace("{x}", x).replace("{y}", y));
    }
    if (style.sprite) { const sp = typeof style.sprite === "string" ? style.sprite : (style.sprite[0] || {}).url; if (sp) ["", "@2x"].forEach(r => [".json", ".png"].forEach(x => urls.push(sp + r + x))); }
    const list = [...new Set(urls)].slice(0, 1200);
    offBtn.disabled = true;
    let done = 0, fail = 0;
    const next = async () => { while (list.length) { const u = list.shift(); try { const r = await fetch(u, { mode: "cors" }); if (!r.ok) fail++; } catch (e) { fail++; } done++; offBtn.textContent = `📥 下載中 ${done}…`; } };
    await Promise.all([next(), next(), next(), next()]);
    offBtn.disabled = false;
    offBtn.textContent = fail && fail === done ? "📥 存離線地圖" : "✅ 已存離線地圖";
    T.toast(fail === done ? "下載失敗，請確認有網路再試一次" : `已存好路線附近的地圖（${done - fail} 張），沒訊號也能看路線。這一頁也已經存在手機裡`);
    try { localStorage.setItem("offline:" + ev.id, new Date().toISOString()); } catch (e) {}
  };
  if (offBtn && localStorage.getItem("offline:" + ev.id)) offBtn.textContent = "✅ 已存離線地圖（再按更新）";

  // ---- 路線檔 GPX：跟著進香走的人常用登山／單車 App 導航，匯入就有整條路線和停駕點 ----
  if (!V) document.getElementById("dl-gpx").onclick = () => {
    const x = v => String(v == null ? "" : v).replace(/[<>&"']/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" }[c]));
    const f = n => Number(n).toFixed(6);
    const wpts = stops.map((s, i) => `<wpt lat="${f(s.lat)}" lon="${f(s.lng)}"><time>${new Date(s.eta).toISOString()}</time><name>${x(`${i + 1}. ${s.name}`)}</name><desc>${x(`預計 ${T.shortDate(new Date(s.eta))} ${T.timeText(new Date(s.eta))}${s.note ? "｜" + s.note : ""}`)}</desc></wpt>`)
      .concat((ev.pois || []).filter(p => p.lat != null).map(p => `<wpt lat="${f(p.lat)}" lon="${f(p.lng)}"><name>${x(p.name)}</name><desc>${x(p.note || "")}</desc><type>${x(p.type)}</type></wpt>`));
    const trk = T.routeLine(legs).map(p => `<trkpt lat="${f(p[1])}" lon="${f(p[0])}"></trkpt>`).join("");
    const gpx = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="廟會通" xmlns="http://www.topografix.com/GPX/1/1">
<metadata><name>${x(ev.title)}</name><desc>${x((ev.temple && ev.temple.name || "") + "｜時間為預估，以現場與公告為準｜" + T.eventUrl(ev))}</desc></metadata>
${wpts.join("\n")}
<trk><name>${x(ev.title)}</name><trkseg>${trk}</trkseg></trk>
</gpx>`;
    T.download(gpx, `${ev.id}.gpx`, "application/gpx+xml");
  };

  // 給 event-extra.js（提醒、隨香、設施、預警、遠端看）用
  // ---- 沿途順道參拜：展開時才下載寺廟名冊（離線時用快取） ----
  const alongEl = document.getElementById("along");
  if (alongEl) alongEl.addEventListener("toggle", async () => {
    if (!alongEl.open || alongEl.dataset.done) return;
    alongEl.dataset.done = "1";
    const box = document.getElementById("along-list");
    try {
      let D; try { D = await (await fetch("data/temples-home.json")).json(); } catch (e) { D = await (await fetch("data/temples.json")).json(); }   // 精簡檔就夠用
      const F = {}; D.fields.forEach((f, i) => (F[f] = i));
      if (F.osm != null) D.rows = D.rows.filter(r => !r[F.osm]);   // 只列政府名冊
      const pts = legs.flat();
      const lo = [Math.min(...pts.map(p => p[0])) - .004, Math.min(...pts.map(p => p[1])) - .004];
      const hi = [Math.max(...pts.map(p => p[0])) + .004, Math.max(...pts.map(p => p[1])) + .004];
      const own = ev.temple && ev.temple.registryId;
      const hits = D.rows.filter(r => r[F.lng] != null && r[F.lng] > lo[0] && r[F.lng] < hi[0] && r[F.lat] > lo[1] && r[F.lat] < hi[1] && r[F.id] !== own)
        .map(r => ({ r, p: T.passTimeAt(stops, legs, [r[F.lng], r[F.lat]]) }))
        .filter(o => o.p && o.p.d <= 300 && T.distM([o.r[F.lng], o.r[F.lat]], [ev.temple.lng, ev.temple.lat]) > 40)
        .sort((a, b) => (a.p.i - b.p.i) || (a.p.f - b.p.f)).slice(0, 30);
      if (!hits.length) { box.textContent = "路線旁 300 公尺內沒有名冊上的其他廟。"; return; }
      box.className = "";
      box.innerHTML = `<ul class="temple-list">${hits.map(o => `<li><a href="temple.html?id=${encodeURIComponent(o.r[F.id])}"><b>${T.esc(o.r[F.name])}</b></a>
        ${o.r[F.god] ? `<span class="badge">${T.esc(o.r[F.god])}</span>` : ""}<br>
        <span class="muted">離路線約 ${T.distText(o.p.d)}・神轎約 ${multi ? T.shortDate(o.p.time) + " " : ""}${T.timeText(o.p.time)} 經過附近</span>
        <a class="nav" href="${T.navUrl(o.r[F.lat], o.r[F.lng])}" target="_blank" rel="noopener">🧭 導航</a></li>`).join("")}</ul>`;
      if (map && window.maplibregl) hits.forEach(o => {
        const el = document.createElement("div"); el.className = "near-dot"; el.setAttribute("role", "button"); el.tabIndex = 0; el.title = o.r[F.name];
        new maplibregl.Marker({ element: el }).setLngLat([o.r[F.lng], o.r[F.lat]])
          .setPopup(new maplibregl.Popup({ offset: 10 }).setHTML(`<b>${T.esc(o.r[F.name])}</b><br><a href="temple.html?id=${encodeURIComponent(o.r[F.id])}">看介紹頁 ›</a>`)).addTo(map);
      });
    } catch (e) { box.textContent = "寺廟資料讀取失敗，請稍後再試。"; }
  });

  // 資料有誤／現場狀況回報（Google 表單）
  if (T.CFG.reportUrl || T.CFG.contactUrl) app.insertAdjacentHTML("beforeend", `<p class="muted report-link" style="text-align:center;margin:18px 0">
    <a href="${T.esc(T.CFG.reportUrl || T.CFG.contactUrl)}" target="_blank" rel="noopener">✏️ 資料有誤、或現場跟網頁不一樣？告訴我們</a><br><small>（請附上活動名稱：${T.esc(ev.title)}）</small></p>`);

  window.__EV = { ev, stops, pos, map, line, legs, delay, multi, url, stopMarkers, palMarker };
  window.dispatchEvent(new Event("ev-ready"));

  // ===== helpers =====
  function renderTicker() {
    const list = ev.announcements || [];
    const box = document.getElementById("ticker");
    if (!list.length) return;
    const a = list[0];
    box.className = "ticker" + (a.level === "warn" ? " warn" : "");
    box.innerHTML = `<div class="wrap">📢 <span class="when">${T.shortDate(new Date(a.time))} ${T.timeText(new Date(a.time))}</span>${T.esc(a.text)}${T.annSrc(a)}
      ${list.length > 1 ? `<details><summary>看全部 ${list.length} 則公告</summary><ul>${list.map(x =>
        `<li><span class="when">${T.shortDate(new Date(x.time))} ${T.timeText(new Date(x.time))}</span>${T.esc(x.text)}${T.annSrc(x)}</li>`).join("")}</ul></details>` : ""}</div>`;
  }

  // 多日活動：每天第一站前面加「第 N 天」標題，長長的行程比較好找
  function dayHead(s, idx) {
    if (!multi) return "";
    const dayNo = x => { const [y, m, dd] = T.ymd(x); return Date.UTC(y, m - 1, dd) / 864e5; };
    const d = T.ymd(s.adj).join("-");
    if (idx > 0 && T.ymd(stops[idx - 1].adj).join("-") === d) return "";
    const n = dayNo(s.adj) - dayNo(start) + 1;
    const today = T.ymd(T.now()).join("-") === d;
    return `<li class="day-head${today ? " today" : ""}"><b>第 ${n} 天</b>　${T.solarText(s.adj)}${today ? "　<span class=\"badge live\">今天</span>" : ""}</li>`;
  }

  function stopItem(s, idx) {
    let cls = "";
    if (pos) { if (idx < pos.idx) cls = "passed"; else if (idx === pos.idx && pos.atStop) cls = "current"; else if (idx === pos.nextIdx) cls = "next"; }
    const TAG = V ? { start: "開場", end: "結束", rest: "中場", stop: "節目" } : { start: "起駕", end: "回駕", rest: "休息・供餐", stop: "停駕" };
    return `<li class="${cls}" data-stop="${idx}" title="點一下在地圖上看">
      <span class="dot">${idx + 1}</span>
      <div class="time">${multi ? T.shortDate(s.adj) + " " : ""}${T.timeText(s.adj)}${delay && idx > 0 ? `<del>${T.timeText(s.orig)}</del>` : ""}</div>
      <div class="name">${T.esc(s.name)}<span class="tag">${TAG[s.type] || TAG.stop}</span></div>
      ${s.note ? `<div class="note">${T.esc(s.note)}</div>` : ""}
      <div class="stop-acts"><a class="nav" href="${T.navUrl(s.lat, s.lng)}" target="_blank" rel="noopener">🧭 導航</a>
      <button class="link-btn" data-fly="${idx}">🗺️ 地圖</button>
      <button class="link-btn" data-share-stop="${idx}" aria-label="分享第 ${idx + 1} 站的連結">🔗 分享</button></div>
    </li>`;
  }

  function downloadICS() {
    const f = d => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
    const esc = s => String(s || "").replace(/[,;\\]/g, m => "\\" + m).replace(/\n/g, "\\n");
    const desc = stops.map((s, i) => `${i + 1}. ${T.timeText(s.adj)} ${s.name}`).join("\n") + "\n" + url;
    const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//temple-notice//TW", "BEGIN:VEVENT",
      `UID:${ev.id}@temple-notice`, `DTSTAMP:${f(new Date())}`, `DTSTART:${f(start)}`, `DTEND:${f(end)}`,
      `SUMMARY:${esc(ev.title + "｜" + ev.temple.name)}`, `LOCATION:${esc(ev.temple.address)}`,
      `DESCRIPTION:${esc(desc)}`, `URL:${url}`,
      "BEGIN:VALARM", "TRIGGER:-P1D", "ACTION:DISPLAY", "DESCRIPTION:明天有廟會活動", "END:VALARM",
      "END:VEVENT", "END:VCALENDAR"].join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
    a.download = ev.id + ".ics"; a.click();
  }

  function alertLite(msg) {
    const d = document.createElement("div");
    d.textContent = msg;
    d.style.cssText = "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#222;color:#fff;padding:12px 18px;border-radius:12px;z-index:99;font-size:1rem";
    document.body.appendChild(d); setTimeout(() => d.remove(), 2500);
  }

  // 定點活動：依節目表找出現在進行的節目（和 T.palanquinAt 回傳一樣的格式，lngLat 為 null，地圖不畫神轎）
  function venueAt(list) {
    if (!list || list.length < 2) return null;
    const t = T.now().getTime(), at = s => s.adj.getTime();
    const first = at(list[0]), last = at(list[list.length - 1]);
    if (t < first) { const d = T.relDays(list[0].adj);
      return { idx: -1, nextIdx: 0, pct: 0, lngLat: null, before: true, atStop: false, text: "還沒開始", sub: `${d > 0 ? d + " 天後，" : "今天 "}${T.timeText(list[0].adj)} 開始：${list[0].name}` }; }
    if (t >= last) return { idx: list.length, nextIdx: -1, pct: 100, lngLat: null, done: true, atStop: false, text: "活動已結束", sub: "感謝大家參與，回程注意安全！" };
    let i = 0; while (i < list.length - 2 && at(list[i + 1]) <= t) i++;
    const nx = list[i + 1], mins = Math.round((at(nx) - t) / 60000);
    return { idx: i, nextIdx: i + 1, pct: Math.round((t - first) / (last - first) * 100), lngLat: null, atStop: true,
      text: `正在進行：${list[i].name}`, sub: `下一段「${nx.name}」約 ${T.timeText(nx.adj)}（${mins >= 60 ? Math.floor(mins / 60) + " 小時 " : ""}${mins % 60} 分鐘後）` };
  }
})();

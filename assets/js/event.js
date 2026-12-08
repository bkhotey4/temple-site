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
  const pos = estimatePosition(stops);

  // ---- 公告列 ----
  renderTicker();

  // ---- 主內容 ----
  const multi = T.shortDate(start) !== T.shortDate(end);
  app.innerHTML = `
    ${(st.key === "done" && ev.recap && ev.recap.published) ? `<a class="card recap-banner" href="recap.html?id=${encodeURIComponent(ev.id)}${T.params.get("now") ? "&now=" + encodeURIComponent(T.params.get("now")) : ""}">
      <span style="font-size:2rem">🎉</span><span><b>活動圓滿落幕！</b><br>看照片與路線回顧 ›</span></a>` : ""}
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
      <div>⏰ ${T.timeText(start)} 起駕　→　${multi ? T.shortDate(end) + " " : ""}${T.timeText(end)} 結束</div>
      ${ev.summary ? `<p>${T.esc(ev.summary)}</p>` : ""}
      <div class="btn-row">
        <a class="btn line" href="${T.lineShareUrl(surl, ev.title)}" target="_blank" rel="noopener">分享到 LINE</a>
        <button class="btn ghost" id="btn-share">📤 分享 / 複製</button>
        <button class="btn ghost" id="btn-ics">📅 加入行事曆</button>
        <a class="btn ghost" href="poster.html?id=${encodeURIComponent(ev.id)}" target="_blank">🖨️ QR 海報</a>
        <a class="btn ghost" id="btn-watch" href="event.html?id=${encodeURIComponent(ev.id)}&mode=watch${T.params.get("now") ? "&now=" + encodeURIComponent(T.params.get("now")) : ""}">👀 外地親友看這裡</a>
      </div>
    </section>

    <div class="side">
    ${pos ? `<section class="card now-pos">
      <h2>🙏 神轎現在大約在哪？</h2>
      <div class="big">${T.esc(pos.text)}</div>
      <div class="sub">${T.esc(pos.sub)}</div>
      <div class="progress"><span style="width:${pos.pct}%"></span></div>
      <div class="sub" style="margin-top:6px">依時間表${delay ? `與最新公告（延後 ${delay} 分鐘）` : ""}推估，實際以現場為準。</div>
      <div class="btn-row" style="grid-template-columns:1fr 1fr">
        ${"speechSynthesis" in window ? `<button class="btn small" id="btn-speak">🔊 唸給我聽</button>` : ""}
        ${pos.lngLat ? `<button class="btn small ghost" id="btn-findme">📍 在地圖上看</button>` : ""}
      </div>
    </section>` : ""}

    <section class="card">
      <h2>🗺️ 路線地圖</h2>
      <div class="map-tools">
        <button class="btn small ghost" id="view-top">⬇️ 俯視</button>
        <button class="btn small ghost" id="view-tilt">🏔️ 傾斜 3D</button>
        <button class="btn small ghost" id="view-route">🔁 看整條路線</button>
      </div>
      <div id="map" class="map"></div>
      <div class="legend">
        <i>① 停駕點（點一下可導航）</i><i>🍱 供餐</i><i>🚻 廁所</i><i>🅿️ 停車</i><i>⛑️ 醫護</i><i style="color:#d32f2f">━ ━ 交通管制</i><i style="color:#ef6c00">━ ━ 鞭炮／人潮</i>
      </div>
    </section>

    </div>

    <section class="card">
      <h2>🕒 時間表</h2>
      <ol class="timeline">${stops.map(stopItem).join("")}</ol>
    </section>

    <div id="ex-remind"></div>
    <div id="ex-join"></div>
    <div id="ex-facility"></div>
    <div id="ex-warn"></div>
    <div id="ex-sources"></div>

    ${(ev.traffic && ev.traffic.some(t => !t.kind)) ? `<section class="card ex-practical">
      <h2>🚧 交通管制</h2>
      <p class="disclaimer">⚠️ 警方會視現場人潮機動調整，請以警察局原始公告為準。</p>
      ${ev.traffic.filter(t => !t.kind).map(t => `<div class="traffic-item">
        <b>${T.esc(t.road)}</b><br>
        ⏰ ${T.esc(t.time)}<br>
        ↪️ 替代道路：${T.esc(t.detour || "—")}<br>
        ${t.source && t.source.url ? `📄 <a href="${T.esc(t.source.url)}" target="_blank" rel="noopener">原始公告：${T.esc(t.source.title || t.source.url)}</a>` : ""}
      </div>`).join("")}
    </section>` : ""}

    <section class="card ex-practical">
      <h2>⛩️ 宮廟資訊</h2>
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
    </section>`;

  document.getElementById("footer").innerHTML = `
    <p>${T.esc(ev.credit || "")}</p>
    <p>資料更新：${T.solarText(new Date(data.updatedAt))}。${T.esc(data.refreshNote || "")}</p>
    <p>本頁不收集任何個人資料，不代收任何款項。</p>`;

  // ---- QR ----
  if (window.qrcode) {
    const qr = qrcode(0, "M"); qr.addData(url); qr.make();
    document.getElementById("qr").innerHTML = `<img alt="QR code" src="${qr.createDataURL(6, 2)}">`;
  }

  // ---- 分享 / 行事曆 ----
  document.getElementById("btn-share").onclick = async () => {
    const text = `${ev.title}｜${ev.temple.name}\n${T.solarText(start)} ${T.lunar(start).text}`;
    if (navigator.share) { try { await navigator.share({ title: ev.title, text, url: surl }); } catch (e) {} }
    else { await navigator.clipboard.writeText(text + "\n" + surl); alertLite("已複製連結，可以貼到 LINE 或臉書"); }
  };
  document.getElementById("btn-ics").onclick = () => downloadICS();

  // ---- 地圖 ----
  const line = (ev.route && ev.route.length) ? ev.route : stops.map(s => [s.lng, s.lat]);
  const map = MapUtil.createMap("map", { center: [ev.temple.lng, ev.temple.lat], zoom: 14, pitch: 55 });
  const fitRoute = (o) => MapUtil.fitPoints(map, line.concat((ev.pois || []).map(p => [p.lng, p.lat])), o);
  fitRoute();
  MapUtil.onStyle(map, () => {
    map.addSource("route", { type: "geojson", data: { type: "Feature", geometry: { type: "LineString", coordinates: line } } });
    map.addLayer({ id: "route-casing", type: "line", source: "route", paint: { "line-color": "#fff", "line-width": 10 }, layout: { "line-cap": "round", "line-join": "round" } });
    map.addLayer({ id: "route", type: "line", source: "route", paint: { "line-color": getComputedStyle(document.documentElement).getPropertyValue("--brand").trim() || "#b3261e", "line-width": 6 }, layout: { "line-cap": "round", "line-join": "round" } });
    const traffic = (ev.traffic || []).filter(t => t.path && t.path.length > 1 && !t.kind);
    if (traffic.length) {
      map.addSource("traffic", { type: "geojson", data: { type: "FeatureCollection", features: traffic.map(t => ({ type: "Feature", properties: { road: t.road, time: t.time, detour: t.detour || "" }, geometry: { type: "LineString", coordinates: t.path } })) } });
      map.addLayer({ id: "traffic", type: "line", source: "traffic", paint: { "line-color": "#d32f2f", "line-width": 7, "line-dasharray": [1.5, 1] } });
      map.on("click", "traffic", e => {
        const p = e.features[0].properties;
        new maplibregl.Popup().setLngLat(e.lngLat).setHTML(`🚧 <b>${T.esc(p.road)}</b><br>${T.esc(p.time)}<br>替代：${T.esc(p.detour)}`).addTo(map);
      });
    }
  });

  const nowT = T.now();
  const stopMarkers = [];
  stops.forEach((s, idx) => {
    const el = document.createElement("div");
    el.className = "marker-stop" + (s.adj < nowT && pos && idx < pos.idx ? " passed" : "");
    el.textContent = idx + 1;
    const mk = new maplibregl.Marker({ element: el }).setLngLat([s.lng, s.lat]).setPopup(new maplibregl.Popup({ offset: 20 }).setHTML(`
      <b>${idx + 1}. ${T.esc(s.name)}</b><br>預計 ${T.timeText(s.adj)}${multi ? "（" + T.shortDate(s.adj) + "）" : ""}<br>
      ${s.note ? T.esc(s.note) + "<br>" : ""}<a href="${T.navUrl(s.lat, s.lng)}" target="_blank" rel="noopener">🧭 開導航</a>`)).addTo(map);
    stopMarkers.push(mk);
  });
  const ICON = { food: "🍱", toilet: "🚻", parking: "🅿️", firstaid: "⛑️", water: "🚰" };
  (ev.pois || []).forEach(p => {
    const el = document.createElement("div");
    el.className = "marker-poi"; el.textContent = ICON[p.type] || "📍";
    new maplibregl.Marker({ element: el }).setLngLat([p.lng, p.lat]).setPopup(new maplibregl.Popup({ offset: 14 }).setHTML(`
      <b>${T.esc(p.name)}</b><br>${p.note ? T.esc(p.note) + "<br>" : ""}<a href="${T.navUrl(p.lat, p.lng)}" target="_blank" rel="noopener">🧭 開導航</a>`)).addTo(map);
  });
  let palMarker = null;
  if (pos && pos.lngLat) {
    const el = document.createElement("div"); el.className = "marker-palanquin"; el.textContent = "🛕";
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
      cd.innerHTML = `距離起駕還有 <b>${d}</b> 天 <b>${h}</b> 小時 <b>${m}</b> 分`;
    };
    tick(); setInterval(tick, 30000);
  }

  // 活動進行中：每 5 分鐘自動重新整理（拿最新公告與位置），不用手動按
  if (st.key === "live" && !T.params.get("now")) setTimeout(() => location.reload(), 5 * 60000);

  document.getElementById("view-top").onclick = () => MapUtil.topView(map);
  document.getElementById("view-tilt").onclick = () => MapUtil.tiltView(map);
  document.getElementById("view-route").onclick = () => fitRoute({ duration: 1000 });

  // 給 event-extra.js（提醒、隨香、設施、預警、遠端看）用
  window.__EV = { ev, stops, pos, map, line, delay, multi, url, stopMarkers, palMarker, estimate: () => estimatePosition(stops) };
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

  function stopItem(s, idx) {
    let cls = "";
    if (pos) { if (idx < pos.idx) cls = "passed"; else if (idx === pos.idx && pos.atStop) cls = "current"; else if (idx === pos.nextIdx) cls = "next"; }
    const TAG = { start: "起駕", end: "回駕", rest: "休息・供餐", stop: "停駕" };
    return `<li class="${cls}" data-stop="${idx}" title="點一下在地圖上看">
      <span class="dot">${idx + 1}</span>
      <div class="time">${multi ? T.shortDate(s.adj) + " " : ""}${T.timeText(s.adj)}${delay && idx > 0 ? `<del>${T.timeText(s.orig)}</del>` : ""}</div>
      <div class="name">${T.esc(s.name)}<span class="tag">${TAG[s.type] || "停駕"}</span></div>
      ${s.note ? `<div class="note">${T.esc(s.note)}</div>` : ""}
      <a class="nav" href="${T.navUrl(s.lat, s.lng)}" target="_blank" rel="noopener">🧭 導航到這裡</a>
      <button class="link-btn" data-fly="${idx}">🗺️ 在地圖上看</button>
    </li>`;
  }

  // 依時間表推估神轎位置（不需 GPS）
  function estimatePosition(stops) {
    if (stops.length < 2) return null;
    const t = T.now().getTime();
    const first = stops[0].adj.getTime(), last = stops[stops.length - 1].adj.getTime();
    if (t < first) {
      const d = T.relDays(stops[0].adj);
      return { idx: -1, nextIdx: 0, pct: 0, text: "尚未起駕", sub: `${d > 0 ? d + " 天後，" : "今天 "}${T.timeText(stops[0].adj)} 於「${stops[0].name}」起駕` };
    }
    if (t > last) return { idx: stops.length, nextIdx: -1, pct: 100, text: "已回駕安座", sub: "活動圓滿結束，感謝大家參與！" };
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i], b = stops[i + 1];
      const ta = a.adj.getTime(), tb = b.adj.getTime();
      if (t >= ta && t < tb) {
        const pct = Math.round(((t - first) / (last - first)) * 100);
        const mins = Math.round((tb - t) / 60000);
        // 下一站在隔天以後、而且相隔超過 6 小時（多日活動過夜、駐駕）：神轎停在這一站，不要畫成在路上慢慢走
        if (tb - ta > 6 * 36e5 && T.shortDate(a.adj) !== T.shortDate(b.adj)) {
          return {
            idx: i, nextIdx: i + 1, pct, lngLat: [a.lng, a.lat], atStop: true,
            text: `在「${a.name}」駐駕／休息中`,
            sub: `下一個行程「${b.name}」${T.relDays(b.adj) > 0 ? T.shortDate(b.adj) + " " : ""}${T.timeText(b.adj)} 開始`
          };
        }
        const f = (t - ta) / (tb - ta);
        const lngLat = [a.lng + (b.lng - a.lng) * f, a.lat + (b.lat - a.lat) * f];
        const atStop = (t - ta) < 20 * 60000;
        return {
          idx: i, nextIdx: i + 1, pct, lngLat, atStop,
          text: atStop ? `在「${a.name}」附近` : `「${a.name}」→「${b.name}」途中`,
          sub: `下一站「${b.name}」預計 ${T.timeText(b.adj)} 抵達（約 ${mins >= 60 ? Math.floor(mins / 60) + " 小時 " : ""}${mins % 60} 分鐘後）`
        };
      }
    }
    return null;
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
})();

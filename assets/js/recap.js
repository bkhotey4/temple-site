/* 活動後成果頁：數字摘要、路線動畫回顧、相簿 */
(async function () {
  T.initFontToggle();
  const app = document.getElementById("app");
  let data;
  try { data = await T.loadData(); }
  catch (e) { T.showLoadError(app, e); return; }

  const ev = data.events.find(x => x.id === T.params.get("id"));
  // 成果頁要廟方確認（published: true）而且活動真的結束了才開放，避免活動前就顯示「圓滿落幕」
  if (!ev || !ev.recap || !ev.recap.published || T.eventStatus(ev).key !== "done") {
    app.innerHTML = `<div class="card"><h2>這個活動還沒有成果頁</h2><p>成果頁會在活動結束、廟方整理好照片後開放。</p>
      <div class="btn-row">${ev ? `<a class="btn" href="event.html?id=${encodeURIComponent(ev.id)}${T.params.get("now") ? "&now=" + encodeURIComponent(T.params.get("now")) : ""}">看活動資訊</a>` : ""}<a class="btn ghost" href="index.html">看全台廟會活動</a></div></div>`;
    return;
  }
  const R = ev.recap;
  const keepNow = T.params.get("now") ? "&now=" + encodeURIComponent(T.params.get("now")) : "";
  document.getElementById("back").href = "event.html?id=" + encodeURIComponent(ev.id) + keepNow;
  document.getElementById("back").textContent = "‹ 活動頁";
  if (ev.theme && ev.theme.color) document.documentElement.style.setProperty("--brand", ev.theme.color);
  document.title = `${ev.title} 成果回顧｜${ev.temple.name}`;
  document.getElementById("top-title").textContent = ev.temple.name + "｜成果回顧";

  const start = new Date(ev.start), end = new Date(ev.end);
  const stops = ev.stops || [];
  const legs = T.routeLegs(ev);
  const line = T.routeLine(legs);   // 沿道路的路線
  // 每一站在整條路線上的累積距離（公里），重播時用來判斷經過哪一站
  const legEnd = []; legs.reduce((acc, L) => { acc += pathKm(L); legEnd.push(acc); return acc; }, 0);
  const km = pathKm(line);
  const hours = Math.round((end - start) / 36e5 * 10) / 10;
  const url = T.shareUrl(ev, "recap");

  const autoStats = [
    { label: "遶境距離", value: `約 ${km.toFixed(1)} 公里` },
    { label: "停駕點", value: `${stops.length} 站` },
    { label: "活動時間", value: `${hours} 小時` }
  ];
  const stats = autoStats.concat(R.stats || []);

  app.innerHTML = `
    <section class="card hero recap-hero">
      <p class="temple">🏮 ${T.esc(ev.temple.name)}</p>
      <h2>${T.esc(ev.title)}｜圓滿落幕</h2>
      ${ev.demo ? '<span class="badge demo">示範資料</span>' : ""}
      <p class="recap-headline">${T.esc(R.headline || "感謝大家參與！")}</p>
      <div class="muted">${T.solarText(start)}　${T.lunar(start).text}</div>
      ${R.summary ? `<p>${T.esc(R.summary)}</p>` : ""}
      <div class="btn-row">
        <a class="btn line" href="${T.lineShareUrl(url, ev.title + " 成果回顧")}" target="_blank" rel="noopener">分享到 LINE</a>
        <button class="btn ghost" id="btn-share">📤 分享 / 複製</button>
      </div>
    </section>

    <section class="card">
      <h2>📊 活動數字</h2>
      <div class="stats">${stats.map(s => `<div class="stat"><b>${T.esc(s.value)}</b><small>${T.esc(s.label)}</small></div>`).join("")}</div>
    </section>

    <div class="side">
      <section class="card">
        <h2>🗺️ 路線回顧</h2>
        <div class="map-tools">
          <button class="btn small" id="btn-replay">▶️ 重播路線</button>
          <button class="btn small ghost" id="view-top">⬇️ 俯視</button>
          <button class="btn small ghost" id="view-tilt">🏔️ 傾斜 3D</button>
        </div>
        <div id="map" class="map"></div>
        <div class="legend" id="replay-status">按「重播路線」看神轎一路走過的地方</div>
      </section>
    </div>

    ${(R.photos && R.photos.length) ? `<section class="card">
      <h2>📷 精彩照片</h2>
      <div class="gallery">${R.photos.map((p, i) => `<figure data-i="${i}"><img loading="lazy" src="${T.esc(p.src)}" alt="${T.esc(p.caption || "")}"><figcaption>${T.esc(p.caption || "")}</figcaption></figure>`).join("")}</div>
      <p class="muted" style="font-size:.85rem">照片由${T.esc(ev.temple.name)}提供，請勿任意轉載。</p>
    </section>` : ""}

    ${R.video ? `<section class="card"><h2>🎬 影片</h2><a class="btn" href="${T.esc(R.video)}" target="_blank" rel="noopener">觀看活動影片</a></section>` : ""}

    <section class="card">
      <h2>🕒 當天行程</h2>
      <ol class="timeline">${stops.map((s, i) => `<li class="passed"><span class="dot">${i + 1}</span>
        <div class="time">${T.timeText(new Date(s.eta))}</div><div class="name">${T.esc(s.name)}</div></li>`).join("")}</ol>
    </section>

    ${R.nextEvent ? `<section class="card next-event"><h2>📅 下次見</h2><p>${T.esc(R.nextEvent)}</p>
      <a class="btn ghost" href="index.html">看其他廟會活動</a></section>` : ""}

    <div class="lightbox" id="lightbox" hidden><button aria-label="關閉">✕</button><img alt=""><p></p></div>`;

  document.getElementById("footer").innerHTML = `<p>${T.esc(ev.credit || "")}</p><p>本頁不收集任何個人資料。</p>`;

  document.getElementById("btn-share").onclick = async () => {
    const text = `${ev.title} 成果回顧｜${ev.temple.name}`;
    if (navigator.share) { try { await navigator.share({ title: text, url }); } catch (e) {} }
    else { await navigator.clipboard.writeText(text + "\n" + url); }
  };

  // ---- 相簿放大 ----
  const lb = document.getElementById("lightbox");
  let cur = 0;
  const show = i => {
    const p = R.photos[(i + R.photos.length) % R.photos.length]; cur = R.photos.indexOf(p);
    lb.querySelector("img").src = p.src; lb.querySelector("p").textContent = `${cur + 1} / ${R.photos.length}　${p.caption || ""}`;
    lb.hidden = false;
  };
  app.querySelectorAll(".gallery figure").forEach(f => f.addEventListener("click", () => show(Number(f.dataset.i))));
  lb.addEventListener("click", e => {
    if (e.target.tagName === "IMG") show(cur + 1); else lb.hidden = true;
  });
  document.addEventListener("keydown", e => {
    if (lb.hidden) return;
    if (e.key === "Escape") lb.hidden = true;
    if (e.key === "ArrowRight") show(cur + 1);
    if (e.key === "ArrowLeft") show(cur - 1);
  });

  // ---- 路線動畫 ----
  const map = MapUtil.createMap("map", { center: [ev.temple.lng, ev.temple.lat], zoom: 14, pitch: 55 });
  MapUtil.fitPoints(map, line);
  const brand = getComputedStyle(document.documentElement).getPropertyValue("--brand").trim() || "#b3261e";
  const palEl = document.createElement("div"); palEl.className = "marker-palanquin"; palEl.textContent = "🛕";
  const pal = new maplibregl.Marker({ element: palEl }).setLngLat(line[0]);
  stops.forEach((s, i) => {
    const el = document.createElement("div"); el.className = "marker-stop"; el.textContent = i + 1;
    new maplibregl.Marker({ element: el }).setLngLat([s.lng, s.lat])
      .setPopup(new maplibregl.Popup({ offset: 20 }).setHTML(`<b>${i + 1}. ${T.esc(s.name)}</b><br>${T.timeText(new Date(s.eta))}`)).addTo(map);
  });
  MapUtil.onStyle(map, () => {
    map.addSource("full", { type: "geojson", data: lineFeature(line) });
    map.addLayer({ id: "full", type: "line", source: "full", paint: { "line-color": brand, "line-width": 4, "line-opacity": 0.25 } });
    map.addSource("done", { type: "geojson", data: lineFeature([line[0], line[0]]) });
    map.addLayer({ id: "done", type: "line", source: "done", paint: { "line-color": brand, "line-width": 7 }, layout: { "line-cap": "round", "line-join": "round" } });
    pal.addTo(map);
    setTimeout(play, 800);
  });
  document.getElementById("btn-replay").onclick = play;
  document.getElementById("view-top").onclick = () => MapUtil.topView(map);
  document.getElementById("view-tilt").onclick = () => MapUtil.tiltView(map);

  let raf;
  function play() {
    if (!map.getSource("done")) return;
    cancelAnimationFrame(raf);
    const segs = [], status = document.getElementById("replay-status");
    let total = 0;
    for (let i = 0; i < line.length - 1; i++) { const d = dist(line[i], line[i + 1]); segs.push(d); total += d; }
    const DURATION = 8000, t0 = performance.now();
    const step = now => {
      const f = Math.min((now - t0) / DURATION, 1);
      let target = f * total, acc = 0, coords = [line[0]], pos = line[0];
      for (let i = 0; i < segs.length; i++) {
        if (acc + segs[i] >= target) {
          const r = segs[i] ? (target - acc) / segs[i] : 0;
          pos = [line[i][0] + (line[i + 1][0] - line[i][0]) * r, line[i][1] + (line[i + 1][1] - line[i][1]) * r];
          coords.push(pos); break;
        }
        acc += segs[i]; coords.push(line[i + 1]); pos = line[i + 1];
      }
      map.getSource("done").setData(lineFeature(coords.length > 1 ? coords : [line[0], line[0]]));
      pal.setLngLat(pos);
      const passed = legEnd.filter(d => d <= target + 1e-9).length;
      const s = stops[Math.min(passed, stops.length - 1)];
      status.textContent = f >= 1 ? `✅ 全程約 ${km.toFixed(1)} 公里，圓滿回駕` : `🛕 經過「${s ? s.name : ""}」…`;
      if (f < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }

  function lineFeature(c) { return { type: "Feature", geometry: { type: "LineString", coordinates: c } }; }
  function dist(a, b) {
    const R = 6371, toR = x => x * Math.PI / 180;
    const dLat = toR(b[1] - a[1]), dLng = toR(b[0] - a[0]);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(toR(a[1])) * Math.cos(toR(b[1])) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function pathKm(c) { let s = 0; for (let i = 0; i < c.length - 1; i++) s += dist(c[i], c[i + 1]); return s; }
})();

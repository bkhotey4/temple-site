/* 🎉 全台民俗慶典：交通部觀光署公開資料（data/festivals.json，由 scripts/fetch-festivals.py 產生）。
   這些不是本站製作的活動頁，只列出官方公告的日期與連結。 */
(function () {
  let cache = null;
  async function load() {
    if (cache) return cache;
    try {
      const [d, m] = await Promise.all([fetch("data/festivals.json").then(r => r.json()),
        fetch("data/major-fests.json").then(r => r.json()).catch(() => ({}))]);
      // 本站人工查證的大型廟會（觀光署資料沒收的）：併進同一個清單，標明是推算還是公告
      d.items = (d.items || []).concat((m.items || []).map(x => Object.assign({ curated: true }, x)));
      d.pending = m.pending || []; d.checkedAt = m.checkedAt || "";
      const now = T.now();
      // 觀光署資料的結束時間常寫成「當天 00:00」，其實是指那一天整天都有活動 → 算到那天 23:59
      const endOf = v => /T00:00(:00)?/.test(v || "") ? new Date(new Date(v).getTime() + 864e5 - 1000) : new Date(v);
      d.items = (d.items || []).map(x => Object.assign(x, { s: new Date(x.start), e: x.end && x.end > x.start ? endOf(x.end) : endOf(x.start) }))
        .filter(x => x.e >= now).sort((a, b) => a.s - b.s);
      cache = d;
    } catch (e) { cache = { items: [], pending: [] }; }
    return cache;
  }
  const md = d => T.shortDate(d);
  function range(x) {
    const same = T.shortDate(x.s) === T.shortDate(x.e);
    return same ? T.solarText(x.s) : `${T.solarText(x.s)} ～ ${md(x.e)}`;
  }
  function status(x) {
    const now = T.now();
    if (x.s <= now && now <= x.e) return `<span class="badge live">進行中</span>`;
    const days = T.relDays(x.s);
    return days <= 30 ? `<span class="badge soon">${days} 天後</span>` : "";
  }
  function icsOne(x) {
    return T.ics([{ uid: `gov-fest-${x.id}`, start: x.s, allDay: true, title: `🎉 ${x.name}`,
      desc: `${range(x)}\n${x.desc}\n${x.url || ""}\n${srcText(x)}（日期以主辦單位公告為準）`, location: x.address || x.city,
      alarms: [7 * 1440, 1440] }], "全台民俗慶典");
  }
  const srcText = x => x.curated ? `本站查證：${x.basis || ""}；來源 ${x.srcName || ""}` : "資料來源：交通部觀光署";
  function item(x, opts) {
    return `<li class="gf-item">
      <div class="gf-date"><b>${md(x.s)}</b><small>${T.lunar(x.s).text.replace("農曆", "")}</small></div>
      <div class="grow"><b>${T.esc(x.name)}</b> ${status(x)}<br>
        <span class="muted">${T.esc(x.city)}　${range(x)}</span>
        ${x.curated ? `<div class="gf-desc">📌 ${T.esc(x.basis || "")}（本站查證，非觀光署資料）</div>` : ""}
        ${x.desc ? `<div class="gf-desc">${T.esc(x.desc.slice(0, 70))}${x.desc.length > 70 ? "…" : ""}</div>` : ""}
        <div class="gf-acts">
          ${x.url ? `<a class="link-btn" href="${T.esc(x.url)}" target="_blank" rel="noopener">${x.curated ? "資料來源" : "官方資訊"} ›</a>` : ""}
          ${x.templeId ? `<a class="link-btn" href="temple.html?id=${encodeURIComponent(x.templeId)}">🛕 廟頁</a>` : ""}
          ${opts.map && x.lat ? `<button class="link-btn" data-gf-fly="${T.esc(x.id)}">🗺️ 地圖</button>` : ""}
          <button class="link-btn" data-gf-ics="${T.esc(x.id)}">📅 提醒我</button>
        </div></div></li>`;
  }
  // 在 el 裡畫出慶典清單；opts.map 有給就加上地圖標記與「地圖」按鈕
  async function render(el, opts) {
    opts = opts || {};
    const d = await load();
    if (!d.items.length) { el.hidden = true; return d; }
    const list = d.items.slice(0, opts.limit || 50);
    el.hidden = false;
    el.innerHTML = `<h2>🎉 全台民俗慶典（官方公告）</h2>
      <p class="muted">鹽水蜂炮、媽祖遶境、中元祭這類大型慶典，日期來自交通部觀光署公開資料；標 📌 的是本站另外查證補上的。這些不是本站的活動頁，細節請點「官方資訊」或「資料來源」。</p>
      ${opts.subscribe ? (() => { const u = T.baseUrl() + "feeds/gov-fest.ics", wc = u.replace(/^https?:/, "webcal:");
        return `<div class="btn-row"><a class="btn small" href="https://calendar.google.com/calendar/r?cid=${encodeURIComponent(wc)}" target="_blank" rel="noopener">全部訂閱到 Google 日曆</a>
          <a class="btn small ghost" href="${T.esc(wc)}">訂閱到 iPhone 行事曆</a></div>
          <p class="muted" style="font-size:.85rem">訂閱後，觀光署有新的慶典或改日期，手機行事曆會自己更新，前 7 天和前 1 天提醒。</p>`; })() : ""}
      <ul class="gf-list">${list.map(x => item(x, opts)).join("")}</ul>
      ${opts.pending && d.pending.length ? `<h3 id="gov-fest-tba">⏳ 2027 年還沒公布日期的大型廟會</h3>
        <p class="muted">這些每年（或每三年）都有，但 2027 年的日期廟方還沒公告，所以不寫日期。公告後本站會補上。${d.checkedAt ? `（${T.esc(d.checkedAt)} 查證）` : ""}</p>
        <ul class="gf-list">${d.pending.map(p => `<li class="gf-item"><div class="gf-date"><b>待公告</b></div><div class="grow"><b>${T.esc(p.name)}</b><br>
          <span class="muted">${T.esc(p.city)}</span><div class="gf-desc">${T.esc(p.when)}</div>
          <div class="gf-acts"><a class="link-btn" href="${T.esc(p.url)}" target="_blank" rel="noopener">資料來源 ›</a>
          ${p.templeId ? `<a class="link-btn" href="temple.html?id=${encodeURIComponent(p.templeId)}">🛕 廟頁</a>` : ""}</div>
          <div class="muted" style="font-size:.8rem">${T.esc(p.srcName || "")}</div></div></li>`).join("")}</ul>` : ""}
      ${d.items.length > list.length ? `<p class="muted">還有 ${d.items.length - list.length} 個，見 <a href="calendar.html#gov-fest">神明生日行事曆</a>。</p>` : ""}
      <p class="muted" style="font-size:.85rem">資料來源：<a href="${T.esc(d.sourceUrl)}" target="_blank" rel="noopener">${T.esc(d.source)}</a>（${T.esc(d.license)}），
        ${d.updatedAt ? T.solarText(new Date(d.updatedAt)) + " 更新" : ""}。日期、地點以主辦單位公告為準。</p>`;
    el.addEventListener("click", e => {
      const b = e.target.closest("[data-gf-ics],[data-gf-fly]"); if (!b) return;
      const x = d.items.find(i => i.id === (b.dataset.gfIcs || b.dataset.gfFly));
      if (b.dataset.gfIcs) T.download(icsOne(x), `${x.name}.ics`, "text/calendar");
      else if (opts.map) {
        opts.map.flyTo({ center: [x.lng, x.lat], zoom: 13 });
        const m = markers.find(m => m._gf === x.id); if (m && !m.getPopup().isOpen()) m.togglePopup();
        if (window.innerWidth < 1000) opts.map.getContainer().scrollIntoView({ behavior: "smooth", block: "center" });
      }
    });
    if (opts.map) addMarkers(opts.map, d.items);
    return d;
  }
  let markers = [];
  function addMarkers(map, items) {
    markers = items.filter(x => x.lat).map(x => {
      const el = MapUtil.labelEl("marker-gf", "🎉", x.name.replace(/^\d{4}\s*/, "").slice(0, 10));
      const pop = new maplibregl.Popup({ offset: 16 }).setHTML(`<b>${T.esc(x.name)}</b><br>${range(x)}<br>${T.lunar(x.s).text}<br>
        <span class="muted">${x.curated ? "本站查證：" + T.esc(x.basis || "") : "官方公告（交通部觀光署）"}</span>${x.url ? `<br><a href="${T.esc(x.url)}" target="_blank" rel="noopener">${x.curated ? "資料來源" : "官方資訊"} ›</a>` : ""}`);
      const m = new maplibregl.Marker({ element: el }).setLngLat([x.lng, x.lat]).setPopup(pop).addTo(map);
      m._gf = x.id; if (MapUtil.addLabel) MapUtil.addLabel(map, m, 20); return m;
    });
    const t = document.getElementById("show-gf");
    if (t) { t.onchange = () => { markers.forEach(m => (m.getElement().style.display = t.checked ? "" : "none")); if (map.__lblRun) map.__lblRun(); };
      const c = document.getElementById("gf-count"); if (c) c.textContent = `(${markers.length})`; }
  }
  window.OfficialFest = { load, render, range };
})();

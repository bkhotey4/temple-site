/* 首頁：台灣地圖 + 活動列表 */
(async function () {
  T.initFontToggle();
  const listEl = document.getElementById("list");
  let data;
  try { data = await T.loadData(); }
  catch (e) { T.showLoadError(listEl, e); return; }

  const events = data.events.slice().sort((a, b) => new Date(a.start) - new Date(b.start));
  document.getElementById("updated").textContent =
    "資料更新：" + T.solarText(new Date(data.updatedAt)) + "　" + (data.refreshNote || "");

  // ---- 地圖 ----
  const map = MapUtil.createMap("map", { bounds: MapUtil.twBounds(), pitch: 30, bearing: 0 });
  window.HOME_MAP = map;
  window.dispatchEvent(new Event("homemap"));
  document.getElementById("view-top").onclick = () => MapUtil.topView(map);
  document.getElementById("view-tilt").onclick = () => MapUtil.tiltView(map);
  document.getElementById("view-taiwan").onclick = () => MapUtil.taiwanView(map);
  const vi = document.getElementById("view-islands"); if (vi) vi.onclick = () => MapUtil.islandsView(map);

  for (const ev of events) {
    const st = T.eventStatus(ev);
    // 範例活動標「範例」、灰色，避免和同一天、同一區的真實活動（例如安南區元宵）搞混
    const el = MapUtil.labelEl("marker-temple " + st.key + (ev.demo ? " demo" : ""),
      ev.demo ? "🧪" : st.key === "live" ? "🔴" : "🏮", (ev.demo ? "範例｜" : "") + ev.temple.name.replace(/（.*?）/, ""));
    const s = new Date(ev.start);
    const popup = new maplibregl.Popup({ offset: 18 }).setHTML(`
      <b>${T.esc(ev.title)}</b><br>
      ${T.esc(ev.temple.name)}<br>
      ${T.solarText(s)}　${T.lunar(s).text}<br>
      <span class="badge ${st.key}">${st.label}</span>${ev.demo ? ' <span class="badge demo">示範資料・不是真的活動</span>' : ""}<br>
      <a href="event.html?id=${encodeURIComponent(ev.id)}${keepNow()}">看活動詳情 ›</a>`);
    const mk = new maplibregl.Marker({ element: el }).setLngLat([ev.temple.lng, ev.temple.lat]).setPopup(popup).addTo(map);
    // 先放真實活動（進行中 > 即將 > 結束），範例活動最後
    MapUtil.addLabel(map, mk, (ev.demo ? 40 : 0) + ({ live: 0, soon: 2, done: 30, cancelled: 30, postponed: 30 }[st.key] ?? 5));
  }

  // 全台民俗慶典（觀光署公開資料）
  if (window.OfficialFest) OfficialFest.render(document.getElementById("gov-fest"), { map, limit: 6 });

  // ---- 篩選與列表 ----
  const filters = [
    { key: "all", label: "全部" },
    { key: "weekend", label: "🎉 這個週末" },
    { key: "live", label: "進行中" },
    { key: "soon", label: "即將舉行" },
    { key: "done", label: "已結束" }
  ];
  let cur = "all", region = "", q = "";
  const regions = [...new Set(events.map(ev => (ev.region || "").slice(0, 3)))].filter(Boolean);
  const rEl = document.getElementById("regions");
  rEl.innerHTML = [`<button class="chip on" data-r="">全部縣市</button>`].concat(regions.map(r => `<button class="chip" data-r="${T.esc(r)}">${T.esc(r)}</button>`)).join("");
  rEl.addEventListener("click", e => {
    if (e.target.dataset.r === undefined) return;
    region = e.target.dataset.r;
    rEl.querySelectorAll(".chip").forEach(c => c.classList.toggle("on", c.dataset.r === region));
    render(true);
  });
  // 上方搜尋框同時搜「廟會活動」和「全台寺廟」
  document.getElementById("q").addEventListener("input", e => {
    q = e.target.value.trim(); render();
    const tq = document.getElementById("tq");
    if (tq) { tq.value = q; tq.dispatchEvent(new Event("input")); }
  });
  const fEl = document.getElementById("filters");
  fEl.innerHTML = filters.map(f => `<button class="chip${f.key === cur ? " on" : ""}" data-k="${f.key}">${f.label}</button>`).join("");
  fEl.addEventListener("click", e => {
    const k = e.target.dataset.k; if (!k) return;
    cur = k;
    fEl.querySelectorAll(".chip").forEach(c => c.classList.toggle("on", c.dataset.k === k));
    render();
  });

  // 這個週末（週六 00:00 ～ 週一 00:00）
  function weekendRange() {
    const n = new Date(T.now().toLocaleString("en-US", { timeZone: "Asia/Taipei" }));
    const dow = n.getDay(); const sat = new Date(n); sat.setHours(0, 0, 0, 0);
    sat.setDate(sat.getDate() + (dow === 0 ? -1 : 6 - dow));
    const mon = new Date(sat.getTime() + 2 * 864e5);
    const off = T.now().getTime() - n.getTime();   // 換回真正時間
    return [new Date(sat.getTime() + off), new Date(mon.getTime() + off), sat];
  }
  let here = null;
  function render(fly) {
    const [ws, we, satLocal] = weekendRange();
    let rows = events.filter(ev =>
      (cur === "all" || (cur === "weekend" ? (new Date(ev.start) < we && new Date(ev.end) >= ws) : T.eventStatus(ev).key === cur)) &&
      (!region || (ev.region || "").startsWith(region)) &&
      (!q || T.matchQ([ev.title, ev.temple.name, ev.region, ev.type, ev.temple.god].join(" "), ev.temple.god, q)));
    if (fly && rows.length) MapUtil.fitPoints(map, rows.map(ev => [ev.temple.lng, ev.temple.lat]), { maxZoom: 12, duration: 1200 });
    if (here) rows = rows.slice().sort((a, b) => T.distM(here, [a.temple.lng, a.temple.lat]) - T.distM(here, [b.temple.lng, b.temple.lat]));
    // 取消／延期的排到最後（還是列出來，讓人知道不用去）
    const off = ev => /^(cancelled|postponed)$/.test(T.eventStatus(ev).key);
    rows = rows.filter(ev => !off(ev)).concat(rows.filter(off));
    // 範例活動一律排在真實活動後面，前面加一行說明
    const real = rows.filter(ev => !ev.demo), demos = rows.filter(ev => ev.demo);
    rows = real.concat(demos);
    let pre = "";
    if (cur === "weekend") {
      const fs = window.Festivals ? Festivals.upcoming(10).filter(f => f.date >= ws && f.date < we) : [];
      pre = `<div class="card muted">📅 ${satLocal.getMonth() + 1}/${satLocal.getDate()}（六）～ ${new Date(satLocal.getTime() + 864e5).getMonth() + 1}/${new Date(satLocal.getTime() + 864e5).getDate()}（日）
        ${fs.length ? `<br>🎂 這個週末有：${fs.map(f => `<b>${T.esc(f.name)}</b>`).join("、")}` : ""}
        ${rows.length ? "" : "<br>這個週末還沒有收錄的廟會活動。"}</div>`;
    }
    listEl.innerHTML = pre + (rows.length ? real.map(card).join("") + (demos.length ? `<div class="card muted demo-sep">🧪 <b>以下是範例活動，不是真的</b>：用來示範活動頁長什麼樣子，廟名、地址、時間都是虛構的，請不要前往。</div>` + demos.map(card).join("") : "") : cur === "weekend" ? "" : (q ? `<div class="card muted">「${T.esc(q)}」沒有廟會活動，下方是<b>全台寺廟</b>的搜尋結果 ↓</div>` : `<div class="card">目前沒有符合的活動。</div>`));
    listEl.querySelectorAll("[data-fly]").forEach(b => b.addEventListener("click", e => {
      e.preventDefault();
      const ev = events.find(x => x.id === b.dataset.fly);
      map.flyTo({ center: [ev.temple.lng, ev.temple.lat], zoom: 14.5, pitch: 60, bearing: -20, duration: 2000 });
      document.getElementById("map").scrollIntoView({ behavior: "smooth", block: "center" });
    }));
  }

  function card(ev) {
    const s = new Date(ev.start), e = new Date(ev.end), st = T.eventStatus(ev);
    const multi = T.shortDate(s) !== T.shortDate(e);
    const color = (ev.theme && ev.theme.color) || "";
    return `<a class="card event-card${ev.demo ? " demo" : ""}" style="border-left-color:${T.esc(color)}" href="${st.key === "done" && ev.recap && ev.recap.published ? "recap" : "event"}.html?id=${encodeURIComponent(ev.id)}${keepNow()}">
      <span class="badge ${st.key}">${st.label}</span> <span class="badge">${T.esc(ev.type)}</span>
      ${ev.demo ? '<span class="badge demo">示範資料・非真實活動</span>' : ""}
      ${here ? `<span class="badge">📍 ${T.distText(T.distM(here, [ev.temple.lng, ev.temple.lat]))}</span>` : ""}
      <h3>${T.esc(ev.title)}</h3>
      <div class="meta">🏮 ${T.esc(ev.temple.name)}｜${T.esc(ev.region)}</div>
      <div class="meta">📅 ${T.solarText(s)}${multi ? " ～ " + T.shortDate(e) : ""}　${T.lunar(s).text}</div>
      <div class="btn-row" style="grid-template-columns:1fr 1fr">
        <span class="btn small">${st.key === "done" && ev.recap && ev.recap.published ? "看成果回顧 ›" : "看詳情 ›"}</span>
        <button class="btn small ghost" data-fly="${T.esc(ev.id)}">在地圖上看</button>
      </div>
    </a>`;
  }
  function keepNow() { return T.params.get("now") ? "&now=" + encodeURIComponent(T.params.get("now")) : ""; }

  // 📍 離我近的活動排前面
  const nb = document.getElementById("btn-near-ev");
  if (nb) nb.onclick = () => {
    if (!navigator.geolocation) { T.toast("這台裝置不支援定位"); return; }
    navigator.geolocation.getCurrentPosition(p => { here = [p.coords.longitude, p.coords.latitude]; nb.textContent = "📍 已依距離排序"; render(); },
      () => T.toast("無法取得位置"), { timeout: 10000 });
  };
  render();

  // 🕘 最近看過的活動和廟（只存在這支手機）
  const rc = T.store.get("recent", []).slice(0, 6), rEl2 = document.getElementById("recent");
  if (rc.length && rEl2) {
    rEl2.innerHTML = `<span class="muted">🕘 最近看過</span>` + rc.map(x => `<a class="chip" href="${x.type === "event" ? "event.html" : "temple.html"}?id=${encodeURIComponent(x.id)}">${x.type === "event" ? "🏮" : "🛕"} ${T.esc(x.name)}</a>`).join("");
    rEl2.hidden = false;
  }

  // 最近的神明生日
  if (window.Festivals) {
    const f = Festivals.upcoming(120)[0];
    const b = document.getElementById("fest-banner");
    if (f && b) {
      const now = T.now();
      b.innerHTML = `<span style="font-size:1.8rem">🎂</span><span><small class="muted">今天 ${T.shortDate(now)}（${T.esc(T.lunar(now).text)}）</small><br><b>${T.esc(f.name)}</b>　${f.days === 0 ? "就是今天！" : `還有 ${f.days} 天`}<br>
        <span class="muted">${T.solarText(f.date)}　${T.lunar(f.date).text}　｜看全年神明生日行事曆 ›</span></span>`;
      b.hidden = false;
    }
    // 🧧 初五迎財神前 45 天到當天：首頁多一條開春求財路線的入口
    const cs = Festivals.upcoming(45).find(x => x.god === "財神" && x.m === 1);
    if (cs && b) {
      const a = document.createElement("a");
      a.className = b.className; a.href = "routes.html?theme=caishen"; a.id = "caishen-banner";
      a.innerHTML = `<span style="font-size:1.8rem">🧧</span><span><b>開春求財參拜路線</b>　${cs.days === 0 ? "今天初五迎財神！" : `初五迎財神還有 ${cs.days} 天`}<br>
        <span class="muted">北中南東 8 條財神廟路線，一鍵導航 ›</span></span>`;
      b.after(a);
    }
    // 🐉 12 月到元宵：今年犯太歲的生肖
    const ty = T.taisuiYear();
    if (b && ty.season) {
      const t = T.taisui(ty.year), a = document.createElement("a");
      a.className = b.className; a.href = "guide.html#taisui"; a.id = "taisui-banner";
      a.innerHTML = `<span style="font-size:1.8rem">${{ 鼠: "🐭", 牛: "🐮", 虎: "🐯", 兔: "🐰", 龍: "🐲", 蛇: "🐍", 馬: "🐴", 羊: "🐑", 猴: "🐵", 雞: "🐔", 狗: "🐶", 豬: "🐷" }[t.animal] || "🧧"}</span><span><b>${t.year} ${t.animal}年安太歲</b>　屬${t.animal}、屬${t.chong}的人<br>
        <span class="muted">哪些年次、什麼時候去、要注意什麼 ›</span></span>`;
      b.after(a);
    }
    // 🙏 今天／明天是初一或十五：小提醒，點了到訂閱頁
    if (b) for (const i of [0, 1]) {
      const p = T.lunarParts(new Date(T.now().getTime() + i * 864e5));
      if (p.day !== 1 && p.day !== 15) continue;
      const a = document.createElement("a");
      a.className = b.className; a.href = "calendar.html#lunar"; a.id = "lunar-banner";
      a.innerHTML = `<span style="font-size:1.8rem">🙏</span><span><b>${i ? "明天" : "今天"}是${T.esc(p.month)}${p.day === 1 ? "初一" : "十五"}</b>　記得拜拜<br>
        <span class="muted">每次都提醒我（訂閱初一十五行事曆）›</span></span>`;
      b.after(a);
      break;
    }
  }
})();

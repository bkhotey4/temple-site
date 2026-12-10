/* 📝 活動資料產生器：廟方填表、在地圖上點位置，產生 events.json 的一個活動區塊。
   全部存在本機瀏覽器（localStorage），不上傳。 */
(async function () {
  T.initFontToggle();
  const app = document.getElementById("app");
  const SKEY = "builderState";
  const POI = { food: "🍱 供餐", toilet: "🚻 廁所", parking: "🅿️ 停車", firstaid: "⛑️ 醫護" };
  const STOP = { start: "起駕", stop: "停駕", rest: "午休／用餐", end: "回駕" };
  const TYPES = ["遶境", "進香", "神明生日祝壽", "平安宴", "建醮", "迎王", "其他"];

  const blank = () => ({
    title: "", type: "遶境", region: "", start: "", end: "", summary: "", color: "#b3261e",
    temple: { name: "", god: "", address: "", phone: "", facebook: "", lat: null, lng: null, registryId: "" },
    stops: [], pois: [], traffic: [], sources: [], firstNote: "", liveCsv: "", liveUrl: ""
  });
  let S = Object.assign(blank(), T.store.get(SKEY, {}));
  S.sources = S.sources || [];
  S.legCache = S.legCache || {};   // 沿道路的步行路線，key = "起點;終點"
  const SRC = { district: "區公所／鄉鎮公所", village: "里辦公處", police: "警察局／分局", gov: "縣市政府", temple: "廟方網站", other: "其他" };
  let pick = null, pasteOpen = false;   // 目前要在地圖上設定位置的對象：{kind:"temple"} / {kind:"stops", i} / {kind:"pois", i}

  // 名冊：輸入廟名就能帶出地址、主神、座標
  let REG = [];
  fetch("data/temples.json").then(r => r.json()).then(D => {
    const F = {}; D.fields.forEach((f, i) => (F[f] = i));
    REG = D.rows.map(r => ({ id: r[F.id], name: r[F.name], god: r[F.god], county: r[F.county], district: r[F.district],
      address: r[F.address], phone: r[F.phone], lng: r[F.lng], lat: r[F.lat] }));
  }).catch(() => {});

  const save = () => { try { T.store.set(SKEY, S); } catch (e) { T.toast("手機空間不夠存草稿了，刪掉幾份舊草稿再試"); } renderCheck(); drawMap(); updDrafts(); };
  let draftKey = "";
  const updDrafts = () => { const k = [hasContent(S), draftName(S), S.start, S.stops.length].join("|"); if (k !== draftKey) renderDrafts(); };

  // ---------- 📁 多份草稿：正在編的那份放 SKEY，其他的收在 SHELF（不重複存，省空間） ----------
  const SHELF = "builderShelf";
  const newId = () => "d" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  if (!S._draftId) S._draftId = newId();
  const hasContent = s => !!(s && (s.title || (s.temple && s.temple.name) || (s.stops || []).length));
  const draftName = s => s.title || (s.temple && s.temple.name ? s.temple.name + "的活動" : "") || "（還沒取名）";
  function shelve() {   // 把目前這份收進草稿匣
    if (!hasContent(S)) return true;
    const sh = T.store.get(SHELF, []).filter(x => x.id !== S._draftId);
    sh.unshift({ id: S._draftId, ts: Date.now(), state: S });
    try { T.store.set(SHELF, sh.slice(0, 12)); return true; }
    catch (e) { T.toast("手機空間不夠，請先刪掉幾份舊草稿"); return false; }
  }
  function switchTo(state, msg) {
    S = Object.assign(blank(), state); S.sources = S.sources || []; S.legCache = S.legCache || {};
    if (!S._draftId) S._draftId = newId();
    pick = null; setPick(null); renderAll(); save(); renderDrafts();
    if (msg) T.toast(msg);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function renderDrafts() {
    const el = document.getElementById("sec-drafts"); if (!el) return;
    draftKey = [hasContent(S), draftName(S), S.start, S.stops.length].join("|");
    const sh = T.store.get(SHELF, []);
    el.hidden = !sh.length && !hasContent(S);
    const meta = s => [String(s.start || "").slice(0, 10), (s.stops || []).length ? s.stops.length + " 站" : ""].filter(Boolean).join("・");
    el.innerHTML = `<h2>📁 我的草稿</h2>
      <p>正在編：<b>${T.esc(draftName(S))}</b> <span class="muted">${T.esc(meta(S))}</span></p>
      <div class="btn-row"><button class="btn small ghost" id="dr-new">➕ 開新的一份（這份會先收起來）</button></div>
      ${sh.length ? `<ul class="draft-list">${sh.map(x => `<li><span class="grow"><b>${T.esc(draftName(x.state))}</b><br><span class="muted">${T.esc(meta(x.state))}${meta(x.state) ? "・" : ""}${T.esc(T.shortDate(new Date(x.ts)))} 收起來</span></span>
        <button class="btn small" data-dr-open="${T.esc(x.id)}">打開</button>
        <button class="btn small ghost" data-dr-del="${T.esc(x.id)}" aria-label="刪除草稿 ${T.esc(draftName(x.state))}">🗑️</button></li>`).join("")}</ul>` : ""}
      <p class="muted" style="font-size:.85rem">草稿只存在這台手機或電腦的瀏覽器裡，最多 12 份。同時幫幾間廟、或今年明年各一份都可以。</p>`;
  }
  const iso = v => (v ? (v.length === 16 ? v + ":00" : v) + "+08:00" : "");
  const local = v => (v ? String(v).slice(0, 16) : "");

  function eventId() {
    const d = (S.start || "").slice(0, 10).replace(/-/g, "") || "date";
    return (S.temple.registryId ? "t" + S.temple.registryId : "temple") + "-" + d;
  }
  function toEvent() {
    const t = S.temple;
    return {
      id: eventId(), title: S.title.trim(), type: S.type, region: S.region.trim(),
      start: iso(S.start), end: iso(S.end), summary: S.summary.trim(), theme: { color: S.color },
      temple: Object.assign({ name: t.name.trim(), god: t.god.trim(), address: t.address.trim(), phone: t.phone.trim(), lat: t.lat, lng: t.lng, facebook: t.facebook.trim() },
        t.registryId ? { registryId: String(t.registryId) } : {}),
      delayMinutes: 0, announcements: [],
      stops: S.stops.map(s => Object.assign({ name: s.name.trim(), eta: iso(s.eta), lat: s.lat, lng: s.lng, type: s.type, note: s.note.trim() },
        (s.intro || "").trim() ? { intro: s.intro.trim() } : {},
        s.join ? { join: true, joinNote: (s.joinNote || "").trim() } : {})),
      pois: S.pois.map(p => ({ type: p.type, name: p.name.trim(), lat: p.lat, lng: p.lng, note: p.note.trim() })),
      traffic: S.traffic.map(x => Object.assign({ road: x.road.trim(), time: x.time.trim(), detour: x.detour.trim() },
        x.source.trim() ? { source: { title: x.sourceTitle?.trim() || "原始公告", url: x.source.trim() } } : {},
        // 從舊活動帶進來的鞭炮／人潮提醒和路段線條，原樣保留
        x.kind ? { kind: x.kind } : {}, x.note ? { note: x.note } : {}, Array.isArray(x.path) && x.path.length > 1 ? { path: x.path } : {})),
      sources: S.sources.filter(x => x.url.trim()).map(x => ({ kind: x.kind, name: x.name.trim(), url: x.url.trim() })),
      ...((S.liveCsv || "").trim() ? { liveCsv: S.liveCsv.trim() } : {}),
      ...((S.liveUrl || "").trim() ? { liveUrl: S.liveUrl.trim() } : {}),
      legs: currentLegs(),
      legsSource: "步行路線：OSRM（routing.openstreetmap.de），道路資料 © OpenStreetMap 貢獻者",
      updatedAt: new Date().toISOString(),
      credit: t.name ? `本頁由${t.name.trim()}提供資料` : ""
    };
  }

  // ---------- 畫面 ----------
  app.innerHTML = `
    <section class="card"><h2>🙌 怎麼用</h2>
      <ol class="muted" style="padding-left:1.2em;margin:0">
        <li>輸入廟名，從清單選你的廟，地址和位置會自動帶入</li>
        <li>填活動名稱和時間</li>
        <li>按「＋ 新增一站」，再到地圖上點那一站的位置</li>
        <li>按「👀 預覽活動頁」看信眾看到的樣子，沒問題就下載資料檔交給我們</li>
      </ol></section>
    <section class="card" id="sec-drafts" hidden></section>
    <section class="card" id="sec-load"></section>
    <section class="card" id="sec-temple"></section>
    <section class="card" id="sec-event"></section>
    <section class="card" id="sec-stops"></section>
    <section class="card" id="sec-pois"></section>
    <section class="card" id="sec-traffic"></section>
    <section class="card" id="sec-sources"></section>
    <section class="card" id="sec-check"></section>
    <div class="side"><section class="card"><h2>📍 地圖</h2>
      <div id="pick-hint" class="eta-box" style="display:none"></div>
      <div id="map" class="map"></div>
      <div class="legend"><i>⛩️ 廟</i><i>數字＝停駕順序</i><i>可以拖曳標記微調位置</i></div></section></div>`;

  const inp = (k, v, ph, type) => `<input class="in" data-k="${k}" type="${type || "text"}" value="${T.esc(v ?? "")}" placeholder="${T.esc(ph || "")}">`;
  const pickBtn = (kind, i, has) => `<button class="btn small ${has ? "ghost" : ""}" data-pick="${kind}" data-i="${i ?? ""}">${has ? "📍 改位置" : "📍 在地圖上點"}</button>`;

  function renderTemple() {
    const t = S.temple;
    document.getElementById("sec-temple").innerHTML = `<h2>⛩️ 廟的資料</h2>
      <label class="field">廟名（打字會出現名冊上的廟）
        <input class="in" id="t-search" data-k="temple.name" value="${T.esc(t.name)}" placeholder="例如：安南示範宮" autocomplete="off"></label>
      <ul id="t-sug" class="sug"></ul>
      ${t.registryId ? `<p class="muted">✅ 已對應政府寺廟名冊（編號 ${T.esc(t.registryId)}），寺廟介紹頁會自動連到這場活動。</p>` : ""}
      <label class="field">主祀神明 ${inp("temple.god", t.god, "例如：天上聖母")}</label>
      <label class="field">地址 ${inp("temple.address", t.address)}</label>
      <label class="field">電話 ${inp("temple.phone", t.phone, "", "tel")}</label>
      <label class="field">臉書粉專網址（選填） ${inp("temple.facebook", t.facebook, "https://www.facebook.com/…", "url")}</label>
      <div>廟的位置：${t.lat ? `<b>已設定</b>` : `<span class="warn-text">還沒設定</span>`}　${pickBtn("temple", "", !!t.lat)}</div>`;
    const q = document.getElementById("t-search"), sug = document.getElementById("t-sug");
    q.addEventListener("input", () => {
      const v = q.value.trim();
      if (v.length < 2 || !REG.length) { sug.innerHTML = ""; return; }
      const hits = REG.filter(r => r.name.includes(v)).slice(0, 8);
      sug.innerHTML = hits.map(r => `<li><button data-reg="${T.esc(r.id)}"><b>${T.esc(r.name)}</b>　<span class="muted">${T.esc((r.county || "") + (r.district || ""))}・${T.esc(r.god || "")}</span></button></li>`).join("");
    });
    sug.addEventListener("click", e => {
      const b = e.target.closest("[data-reg]"); if (!b) return;
      const r = REG.find(x => String(x.id) === b.dataset.reg);
      Object.assign(S.temple, { name: r.name, god: r.god || "", address: r.address || "", phone: r.phone || "", registryId: r.id,
        lat: r.lat ?? null, lng: r.lng ?? null });
      if (!S.region) S.region = (r.county || "") + (r.district || "");
      renderTemple(); renderEvent(); save();
      if (r.lat) map.flyTo({ center: [r.lng, r.lat], zoom: 15 });
    });
  }

  function renderEvent() {
    document.getElementById("sec-event").innerHTML = `<h2>🏮 活動</h2>
      <label class="field">活動名稱 ${inp("title", S.title, "例如：2027 元宵平安遶境")}</label>
      <label class="field">類型 <select class="in" data-k="type">${TYPES.map(x => `<option${x === S.type ? " selected" : ""}>${x}</option>`).join("")}</select></label>
      <label class="field">地區 ${inp("region", S.region, "例如：臺南市安南區")}</label>
      <label class="field">開始時間 ${inp("start", local(S.start), "", "datetime-local")}</label>
      <label class="field">結束時間 ${inp("end", local(S.end), "", "datetime-local")}</label>
      <p class="muted" id="lunar-hint"></p>
      <label class="field">一段話介紹 <textarea class="in" data-k="summary" rows="3" placeholder="例如：恭迎主神出巡，繞行轄內六里，歡迎信眾沿途參拜。">${T.esc(S.summary)}</textarea></label>`;
    lunarHint();
  }
  function lunarHint() {
    const el = document.getElementById("lunar-hint"); if (!el) return;
    el.textContent = S.start ? `${T.lunar(new Date(iso(S.start))).text}（網頁會自動顯示，不用自己算）` : "";
  }

  // 手機上一長串很難捲：填好（有名稱、時間、位置）的站預設收起來；使用者自己展開／收起的記住
  const openRows = new Map();
  const rowOpen = (s, i) => openRows.has(i) ? openRows.get(i) : !(s.name && s.eta && s.lat) || (pick && pick.kind === "stops" && pick.i === i);
  function renderStops() {
    document.getElementById("sec-stops").innerHTML = `<h2>🚩 路線與停駕點</h2>
      <p class="muted">照順序一站一站加。時間填「預計抵達」，當天有延誤只要在試算表填延後幾分鐘，全部時間會自動往後推。</p>
      <p class="muted" id="route-status"></p>
      ${S.stops.length > 3 ? `<p class="muted" style="font-size:.9rem">填好的站會收起來，點一下就能展開修改。</p>` : ""}
      ${S.stops.map((s, i) => `<details class="b-row${pick && pick.kind === "stops" && pick.i === i ? " picking" : ""}" data-row="${i}"${rowOpen(s, i) ? " open" : ""}>
        <summary class="b-sum"><span class="num">${i + 1}</span><b>${T.esc(s.name || "（未命名）")}</b>
          <span class="muted">${s.eta ? T.esc(local(s.eta).slice(11, 16)) : ""}</span>${s.lat ? "" : ' <span class="warn-text">⚠️ 沒位置</span>'}</summary>
        <div class="b-head">
          <select class="in" data-k="stops.${i}.type">${Object.entries(STOP).map(([k, v]) => `<option value="${k}"${k === s.type ? " selected" : ""}>${v}</option>`).join("")}</select>
          <button class="btn small ghost" data-up="stops" data-i="${i}" aria-label="往上移"${i ? "" : " disabled"}>⬆️</button>
          <button class="btn small ghost" data-del="stops" data-i="${i}" aria-label="刪除">✖️</button></div>
        <label class="field">地點名稱 ${inp(`stops.${i}.name`, s.name, "例如：海佃里活動中心")}</label>
        <label class="field">預計抵達 ${inp(`stops.${i}.eta`, local(s.eta), "", "datetime-local")}</label>
        <label class="field">備註（選填） ${inp(`stops.${i}.note`, s.note, "例如：設香案接駕、供餐")}</label>
        <label class="field">小香客介紹（選填，到站時角色會說） ${inp(`stops.${i}.intro`, s.intro || "", "例如：這間是福德祠，主祀土地公，香案前有平安餅")}</label>
        <label class="check"><input type="checkbox" class="in" data-k="stops.${i}.join"${s.join ? " checked" : ""}> 適合信眾在這裡加入隨香</label>
        ${s.join ? `<label class="field">怎麼會合 ${inp(`stops.${i}.joinNote`, s.joinNote, "例如：活動中心前空地好會合")}</label>` : ""}
        <div>${s.lat ? "位置 <b>已設定</b>" : `<span class="warn-text">還沒設定位置</span>`}　${pickBtn("stops", i, !!s.lat)}</div>
      </details>`).join("")}
      <button class="btn" id="add-stop" style="width:100%">＋ 新增一站（接著在地圖上點位置）</button>
      <details class="paste-box"${S.stops.length && !pasteOpen ? "" : " open"}>
        <summary>📋 已經有臉書上的行程表？整段貼上，自動變成停駕點</summary>
        <p class="muted">一行一站，例如「08:00 起駕」「09:30 海佃里活動中心」「下午 1:30 鎮安宮」。遇到「2/21」「第二天」這種行會自動換日期。名冊上找得到的廟會自動放好位置，其他的再到地圖上點。</p>
        <textarea id="paste-text" rows="6" placeholder="07:00 本宮起駕&#10;08:30 海佃里活動中心&#10;11:30 和順公園（午休）&#10;14:00 安和路口福德祠&#10;19:00 回駕安座"></textarea>
        <button class="btn" id="paste-go" style="width:100%">轉成停駕點（加在上面清單的後面）</button>
        <p class="muted" id="paste-msg"></p>
      </details>`;
  }

  // ---------- 貼上行程表 → 停駕點 ----------
  // 回傳 [{ name, eta:"YYYY-MM-DDTHH:MM", type, guessed }]；baseDate = "YYYY-MM-DD"
  function parseSchedule(text, baseDate) {
    const z2 = n => String(n).padStart(2, "0");
    const toW = s => s.replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/[：]/g, ":");
    let date = baseDate, year = Number(baseDate.slice(0, 4)), lastMin = -1, dayShift = 0;
    const base = new Date(baseDate + "T12:00:00+08:00");
    const addDays = n => { const d = new Date(base.getTime() + n * 864e5); return T.ymd(d).map((x, i) => i ? z2(x) : x).join("-"); };
    const NUM = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7 };
    const out = [];
    for (let raw of text.split(/\r?\n/)) {
      let line = toW(raw).trim(); if (!line) continue;
      // 換日期：2/21、2月21日、第二天、Day 2
      const md = line.match(/(?:^|[^\d:])(\d{1,2})\s*[\/月]\s*(\d{1,2})\s*日?/);
      const nd = line.match(/第\s*([一二三四五六七\d])\s*[天日]|day\s*(\d)/i);
      if (md) { const m = +md[1], d = +md[2]; if (m >= 1 && m <= 12 && d >= 1 && d <= 31) { date = `${year}-${z2(m)}-${z2(d)}`; if (date < baseDate && m < Number(baseDate.slice(5, 7))) date = `${year + 1}-${z2(m)}-${z2(d)}`; lastMin = -1; } line = line.replace(md[0], " "); }
      else if (nd) { dayShift = (NUM[nd[1]] || +nd[1] || +nd[2]) - 1; date = addDays(dayShift); lastMin = -1; line = line.replace(nd[0], " "); }
      // 時間：08:00、8點30分、14時、上午/下午/晚上
      const tm = line.match(/(上午|早上|清晨|中午|下午|晚上|傍晚|凌晨)?\s*(\d{1,2})\s*(?::|點|時)\s*(\d{1,2}|半)?\s*分?/);
      let min = null;
      if (tm) {
        let h = +tm[2], m = tm[3] === "半" ? 30 : +(tm[3] || 0);
        if (/下午|晚上|傍晚/.test(tm[1] || "") && h < 12) h += 12;
        if (tm[1] === "中午" && h < 11) h += 12;
        if (h <= 23 && m <= 59) { min = h * 60 + m; line = line.replace(tm[0], " "); }
      }
      // 沒寫上下午、時間又比上一站早很多（例如 1:30 接在 11:30 後面）→ 當成下午
      if (min != null && !(tm && tm[1]) && lastMin >= 0 && min < lastMin && min + 720 >= lastMin && min < 720) min += 720;
      let name = line.replace(/^[\s\-–—~～→>、,，.。:：|｜•●○◎★☆▶►]+|[\s\-–—~～→>、,，.。:：|｜]+$/g, "")
        .replace(/^(抵達|到達|前往|至|到)\s*/, "").replace(/\s*(抵達|到達)$/, "").trim();
      if (!name && min == null) continue;
      const guessed = min == null;
      if (min == null) min = lastMin >= 0 ? lastMin : 8 * 60;
      lastMin = min;
      const type = /起駕|出發|啟程/.test(name) ? "start" : /回駕|安座|回宮|入廟|返廟/.test(name) ? "end" : /午休|午餐|用餐|休息|中餐/.test(name) ? "rest" : "stop";
      out.push({ name: name || "（未命名）", eta: `${date}T${z2(Math.floor(min / 60))}:${z2(min % 60)}`, type, guessed });
    }
    // 只有第一站是起駕、最後一站是回駕；中間的「出發」「回宮」（多日活動）當一般停駕
    out.forEach((s, i) => { if ((s.type === "start" && i) || (s.type === "end" && i < out.length - 1)) s.type = "stop"; });
    if (out.length) out[0].type = "start";
    return out;
  }
  // 停駕點名稱對應名冊：同縣市、名稱完全相同（或括號外相同）且只有一間 → 帶入座標
  function locate(name) {
    const county = (S.temple.address || S.region || "").slice(0, 3).replace("台", "臺");
    const key = name.replace(/[（(].*?[）)]/g, "").replace(/\s/g, "").replace(/^台/, "臺");
    if (key.length < 3 || !REG.length) return null;
    const pool = REG.filter(r => r.lat != null && (!county || (r.county || "").replace("台", "臺") === county));
    const nm = r => r.name.replace(/^台/, "臺");
    let hits = pool.filter(r => nm(r) === key);                       // 名稱完全相同
    if (!hits.length && county) hits = pool.filter(r => nm(r).endsWith(key) || key.endsWith(nm(r)) && nm(r).length >= 3);   // 例：祀典武廟 ↔ 臺灣祀典武廟
    return hits.length === 1 ? hits[0] : null;
  }
  function importSchedule() {
    const text = document.getElementById("paste-text").value;
    const base = (S.start || (S.stops.length ? S.stops[S.stops.length - 1].eta : "") || T.ymd(T.now()).map((x, i) => i ? String(x).padStart(2, "0") : x).join("-")).slice(0, 10);
    const rows = parseSchedule(text, base);
    if (!rows.length) { document.getElementById("paste-msg").textContent = "看不出行程，請一行寫一站，例如「09:30 海佃里活動中心」。"; return; }
    let located = 0;
    rows.forEach((r, k) => {
      const st = { name: r.name, eta: r.eta, type: S.stops.length || k ? r.type : "start", note: "", intro: "", join: false, joinNote: "", lat: null, lng: null };
      if (r.type === "start" || r.type === "end") {
        // 起駕、回駕多半在本廟
        if (/^(本宮|本廟|本殿)?\s*(起駕|回駕|回駕安座|安座|回宮)$/.test(r.name) && S.temple.lat) { st.lat = S.temple.lat; st.lng = S.temple.lng; located++; }
      }
      if (st.lat == null) { const g = locate(r.name); if (g) { st.lat = g.lat; st.lng = g.lng; st.note = "位置取自寺廟名冊，請確認"; located++; } }
      S.stops.push(st);
    });
    if (!S.start) S.start = rows[0].eta;
    if (!S.end) S.end = rows[rows.length - 1].eta;
    const guess = rows.filter(r => r.guessed).length;
    pasteOpen = true; renderEvent(); renderStops(); save();
    const n = S.stops.findIndex(s => !s.lat); if (n >= 0) setPick({ kind: "stops", i: n });
    document.getElementById("paste-msg").innerHTML = `✅ 加入 ${rows.length} 站，${located} 站已自動放好位置` +
      (n >= 0 ? `，其餘請在地圖上依序點位置。` : "。") + (guess ? `<br><span class="warn-text">有 ${guess} 站沒寫時間，先用上一站的時間，請檢查。</span>` : "");
  }
  window.__parseSchedule = parseSchedule;

  function renderPois() {
    document.getElementById("sec-pois").innerHTML = `<h2>🍱 供餐、廁所、停車、醫護（選填）</h2>
      <p class="muted">當天志工可以用試算表把狀態改成「供餐中／已發完」，名稱要和這裡一樣。</p>
      ${S.pois.map((p, i) => `<div class="b-row${pick && pick.kind === "pois" && pick.i === i ? " picking" : ""}">
        <div class="b-head"><select class="in" data-k="pois.${i}.type">${Object.entries(POI).map(([k, v]) => `<option value="${k}"${k === p.type ? " selected" : ""}>${v}</option>`).join("")}</select>
          <button class="btn small ghost" data-del="pois" data-i="${i}" aria-label="刪除">✖️</button></div>
        <label class="field">名稱 ${inp(`pois.${i}.name`, p.name, "例如：午餐供餐點")}</label>
        <label class="field">說明 ${inp(`pois.${i}.note`, p.note, "例如：11:30–13:00 素食便當")}</label>
        <div>${p.lat ? "位置 <b>已設定</b>" : `<span class="warn-text">還沒設定位置</span>`}　${pickBtn("pois", i, !!p.lat)}</div>
      </div>`).join("")}
      <button class="btn ghost" id="add-poi" style="width:100%">＋ 新增一個地點</button>`;
  }

  function renderTraffic() {
    document.getElementById("sec-traffic").innerHTML = `<h2>🚧 交通管制（選填）</h2>
      <p class="muted">請附上警察局或公所的原始公告連結，信眾才知道是官方消息。</p>
      ${S.traffic.map((x, i) => `<div class="b-row">
        <div class="b-head"><b>${x.kind === "firecracker" ? "🧨 鞭炮提醒" : x.kind === "crowd" ? "👥 人潮提醒" : "管制"} ${i + 1}</b><button class="btn small ghost" data-del="traffic" data-i="${i}" aria-label="刪除">✖️</button></div>
        <label class="field">路段 ${inp(`traffic.${i}.road`, x.road, "例如：海佃路三段")}</label>
        <label class="field">時間 ${inp(`traffic.${i}.time`, x.time, "例如：2/21 08:00–10:00")}</label>
        <label class="field">替代道路 ${inp(`traffic.${i}.detour`, x.detour, "例如：改走安和路")}</label>
        <label class="field">原始公告連結 ${inp(`traffic.${i}.source`, x.source, "https://…", "url")}</label>
        <label class="field">公告單位（選填） ${inp(`traffic.${i}.sourceTitle`, x.sourceTitle, "例如：臺南市政府警察局第三分局")}</label>
      </div>`).join("")}
      <button class="btn ghost" id="add-traffic" style="width:100%">＋ 新增管制路段</button>`;
  }

  function renderSources() {
    document.getElementById("sec-sources").innerHTML = `<h2>📌 相關官方來源（選填）</h2>
      <p class="muted">區公所、里辦公處、警察分局如果也有公告這場活動，把網址貼在這裡。信眾可以一鍵看原文，系統也會每 3 天檢查這些網頁有沒有新消息、提醒你更新。廟方臉書已經在上面填過，不用重複。</p>
      ${S.sources.map((x, i) => `<div class="b-row">
        <div class="b-head"><select class="in" data-k="sources.${i}.kind">${Object.entries(SRC).map(([k, v]) => `<option value="${k}"${k === x.kind ? " selected" : ""}>${v}</option>`).join("")}</select>
          <button class="btn small ghost" data-del="sources" data-i="${i}" aria-label="刪除">✖️</button></div>
        <label class="field">名稱 ${inp(`sources.${i}.name`, x.name, "例如：臺南市安南區公所")}</label>
        <label class="field">網址 ${inp(`sources.${i}.url`, x.url, "https://…", "url")}</label>
      </div>`).join("")}
      <button class="btn ghost" id="add-source" style="width:100%">＋ 新增官方來源</button>
      <h3 style="margin-top:18px">📢 當天公告用的試算表（這場活動專用）</h3>
      <p class="muted">每場活動一張自己的 Google 試算表，只有你們廟的人能改，不會動到別的廟。</p>
      <ol class="muted" style="padding-left:1.2em;margin:0 0 8px">
        <li>下載範本 → 到 Google 試算表「檔案 → 匯入」</li>
        <li>「檔案 → 共用 → 發布到網路」→ 選這個工作表、格式選「逗號分隔值 (.csv)」→ 發布 → 複製網址貼到下面</li>
        <li>當天在手機上加一列就能發公告、改延誤時間、改供餐狀態（約 5 分鐘內出現在網頁）。只把編輯權限給自己廟的人</li>
      </ol>
      <button class="btn ghost small" id="b-sheet">⬇️ 下載公告試算表範本</button>
      <label class="field" style="margin-top:8px">試算表「發布到網路」的 CSV 網址（選填，可以之後再補）
        <input class="in" data-k="liveCsv" type="url" value="${T.esc(S.liveCsv || "")}" placeholder="https://docs.google.com/spreadsheets/d/e/…/pub?output=csv"></label>
      <h3 style="margin-top:18px">📺 直播（選填）</h3>
      <p class="muted">有在臉書或 YouTube 直播的話，貼上直播網址（或粉專的「直播」頁）。活動當天活動頁會出現「🔴 看直播」按鈕，外地親友也看得到。</p>
      <label class="field">直播網址 <input class="in" data-k="liveUrl" type="url" value="${T.esc(S.liveUrl || "")}" placeholder="https://www.facebook.com/…/live 或 https://youtube.com/…"></label>`;
  }

  function problems() {
    const out = [], warn = [];
    const t = S.temple;
    if (!t.name.trim()) out.push("還沒填廟名");
    if (!t.lat) warn.push("廟的位置還沒設定");
    S.traffic.forEach((x, i) => { if (x.time && !T.timeWindows(x.time, iso(S.start) || undefined).length) warn.push(`第 ${i + 1} 筆交通管制的時間看不懂，活動頁不會自動標「管制中」（寫成 2/21 08:00–10:00 這樣）`); });
    if (!S.title.trim()) out.push("還沒填活動名稱");
    if (!S.start || !S.end) out.push("開始、結束時間要填");
    else if (S.end <= S.start) out.push("結束時間要比開始晚");
    if (S.stops.length < 2) out.push("至少要有 2 站（起駕和回駕）");
    S.stops.forEach((s, i) => {
      if (!s.name.trim()) out.push(`第 ${i + 1} 站沒有名稱`);
      if (!s.eta) out.push(`第 ${i + 1} 站沒有時間`);
      if (!s.lat) out.push(`第 ${i + 1} 站沒有位置`);
      if (i && s.eta && S.stops[i - 1].eta && s.eta < S.stops[i - 1].eta) warn.push(`第 ${i + 1} 站的時間比上一站早，順序對嗎？`);
      if (s.eta && S.start && S.end && (s.eta < S.start || s.eta > S.end)) warn.push(`第 ${i + 1} 站的時間不在活動時間內`);
    });
    S.pois.forEach((p, i) => { if (!p.name.trim() || !p.lat) warn.push(`設施 ${i + 1} 缺名稱或位置`); });
    S.traffic.forEach((x, i) => { if (!x.kind && !x.source.trim()) warn.push(`管制 ${i + 1} 建議附上原始公告連結`); });
    const lc = (S.liveCsv || "").trim();
    if (lc && !/^https:\/\/docs\.google\.com\/spreadsheets\/.+(output|format)=csv/.test(lc)) warn.push("公告試算表網址看起來不是「發布到網路 → CSV」的網址，請再確認一次");
    if ((S.liveUrl || "").trim() && !/^https:\/\//.test(S.liveUrl.trim())) warn.push("直播網址要用 https:// 開頭");
    if (!S.temple.facebook.trim() && !S.sources.length) warn.push("建議填廟方臉書或官方來源，信眾才知道去哪看最新消息");
    return { out, warn };
  }

  function renderCheck() {
    const { out, warn } = problems();
    const ok = !out.length;
    const el = document.getElementById("sec-check");
    el.innerHTML = `<h2>✅ 檢查與產生</h2>
      ${ok ? `<p>👍 必填的都填好了。${warn.length ? "以下是小提醒：" : ""}</p>` : `<p class="warn-text">還差這些：</p><ul>${out.map(x => `<li>${T.esc(x)}</li>`).join("")}</ul>`}
      ${warn.length ? `<ul class="muted">${warn.map(x => `<li>${T.esc(x)}</li>`).join("")}</ul>` : ""}
      <div class="btn-row">
        <button class="btn" id="b-preview"${ok ? "" : " disabled"}>👀 預覽活動頁</button>
        <button class="btn ghost" id="b-poster"${ok ? "" : " disabled"}>🖨️ 預覽 QR 海報</button>
        <button class="btn ghost" id="b-staff"${ok ? "" : " disabled"}>🧾 工作人員行程表</button>
        <button class="btn ghost" id="b-download"${ok ? "" : " disabled"}>⬇️ 下載資料檔</button>
        <button class="btn ghost" id="b-copy"${ok ? "" : " disabled"}>📋 複製資料</button>
      </div>

      <p style="margin-top:18px"><button class="btn ghost small" id="b-reset">🗑️ 清空重來</button></p>`;
    if (!ok) return;
    const store = () => T.store.set("draftEvent", toEvent());
    el.querySelector("#b-preview").onclick = () => { store(); window.open(`event.html?id=${encodeURIComponent(eventId())}&draft=1`, "_blank"); };
    el.querySelector("#b-staff").onclick = () => { store(); window.open(`staff.html?id=${encodeURIComponent(eventId())}&draft=1`, "_blank"); };
    el.querySelector("#b-poster").onclick = () => { store(); window.open(`poster.html?id=${encodeURIComponent(eventId())}&draft=1`, "_blank"); };
    el.querySelector("#b-download").onclick = () => T.download(JSON.stringify(toEvent(), null, 2), `${eventId()}.json`, "application/json");
    el.querySelector("#b-copy").onclick = async () => {
      try { await navigator.clipboard.writeText(JSON.stringify(toEvent(), null, 2)); T.toast("已複製，可以直接貼到 LINE 傳給我們"); }
      catch (e) { T.toast("這個瀏覽器不能自動複製，請改用下載"); }
    };
  }

  function sheetTemplate() {
    const id = eventId();
    const day = (S.start || "2027-01-01").slice(0, 10);
    const rows = [["event_id", "time", "level", "text", "delay_minutes", "poi", "status"],
      [id, `${day}T06:00:00+08:00`, "info", "今天準時 7:00 起駕，歡迎沿途參拜。", "", "", ""],
      [id, `${day}T09:10:00+08:00`, "warn", "進度延後約 30 分鐘。", "30", "", ""]];
    const food = S.pois.find(p => p.type === "food");
    if (food) rows.push([id, `${day}T12:40:00+08:00`, "", "", "", food.name, "soldout"]);
    const csv = rows.map(r => r.map(c => /[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c).join(",")).join("\n");
    T.download("﻿" + csv, "公告試算表範本.csv", "text/csv");
  }

  // ---------- 📂 從舊活動開始（去年的資料改一改就好） ----------
  const shiftLocal = (v, days) => (v ? new Date(Date.parse(String(v).slice(0, 16) + ":00Z") + days * 864e5).toISOString().slice(0, 16) : v);
  // 明年同一個農曆日期，差幾天（找不到回傳 null）；農曆三十明年沒有就用廿九
  function lunarShiftDays(startLocal) {
    if (!startLocal) return null;
    const base = new Date(iso(startLocal)), lp = T.lunarParts(base);
    for (const want of lp.day === 30 ? [30, 29] : [lp.day]) {
      for (let d = 330; d <= 400; d++) {
        const p = T.lunarParts(new Date(base.getTime() + d * 864e5));
        if (p.m === lp.m && !p.leap && p.day === want) return d;
      }
    }
    return null;
  }
  function fromEvent(ev, days) {
    days = days || 0;
    const t = ev.temple || {}, sh = v => shiftLocal(local(v), days);
    const o = blank();
    Object.assign(o, {
      title: ev.title || "", type: TYPES.includes(ev.type) ? ev.type : "其他", region: ev.region || "",
      start: sh(ev.start), end: sh(ev.end), summary: ev.summary || "", color: (ev.theme && ev.theme.color) || "#b3261e",
      temple: { name: t.name || "", god: t.god || "", address: t.address || "", phone: t.phone || "", facebook: t.facebook || "",
        lat: t.lat ?? null, lng: t.lng ?? null, registryId: t.registryId ? String(t.registryId) : "" },
      stops: (ev.stops || []).map(x => ({ name: x.name || "", eta: sh(x.eta), type: STOP[x.type] ? x.type : "stop", note: x.note || "", intro: x.intro || "",
        join: !!x.join, joinNote: x.joinNote || "", lat: x.lat ?? null, lng: x.lng ?? null })),
      pois: (ev.pois || []).map(x => ({ type: POI[x.type] ? x.type : "food", name: x.name || "", note: x.note || "", lat: x.lat ?? null, lng: x.lng ?? null })),
      traffic: (ev.traffic || []).map(x => ({ road: x.road || "", time: x.time || "", detour: x.detour || "",
        source: (x.source && x.source.url) || "", sourceTitle: (x.source && x.source.title) || "",
        ...(x.kind ? { kind: x.kind } : {}), ...(x.note ? { note: x.note } : {}), ...(Array.isArray(x.path) ? { path: x.path } : {}) })),
      sources: (ev.sources || []).map(x => ({ kind: SRC[x.kind] ? x.kind : "other", name: x.name || "", url: x.url || "" })),
      firstNote: "", liveCsv: days ? "" : (ev.liveCsv || ""), liveUrl: days ? "" : (ev.liveUrl || ""), legCache: {}
    });
    // 沿道路的路線直接沿用（站點位置沒變就不用重算）
    const st = o.stops.filter(x => x.lat != null && x.lng != null);
    (ev.legs || []).forEach((L, i) => {
      if (!st[i + 1] || !Array.isArray(L) || L.length < 2) return;
      o.legCache[legKey([st[i].lng, st[i].lat], [st[i + 1].lng, st[i + 1].lat])] = L;
    });
    if (days) {   // 改到明年：標題裡的年份也一起 +1
      const y = Number(String(ev.start || "").slice(0, 4)), y2 = Number((o.start || "").slice(0, 4));
      if (y && y2 > y) o.title = o.title.replace(new RegExp(String(y), "g"), String(y2));
    }
    return o;
  }
  let LOADED = [];
  function renderLoad() {
    const el = document.getElementById("sec-load");
    el.innerHTML = `<details${S.stops.length ? "" : " open"}><summary><b>📂 從舊活動開始（去年辦過就不用重填）</b></summary>
      <p class="muted">選一個已經上線的活動，或讀入之前下載的資料檔。路線、停駕點、設施都會帶進來，再改一改就好。</p>
      <label class="field">已上線的活動 <select class="in-x" id="ld-pick"><option value="">— 選一個 —</option>${LOADED.map((e, i) => `<option value="${i}">${T.esc(e.title)}（${T.esc(String(e.start || "").slice(0, 10))}）</option>`).join("")}</select></label>
      <label class="field">或讀入資料檔（.json） <input type="file" id="ld-file" accept=".json,application/json"></label>
      <div id="ld-act"></div></details>`;
    let chosen = null;
    const act = () => {
      const box = el.querySelector("#ld-act");
      if (!chosen) { box.innerHTML = ""; return; }
      const d = lunarShiftDays(local(chosen.start));
      const to = d ? shiftLocal(local(chosen.start), d) : "";
      box.innerHTML = `<p>讀到：<b>${T.esc(chosen.title || "（沒有標題）")}</b>，${(chosen.stops || []).length} 站。${hasContent(S) ? `<br><span class="muted">你現在填到一半的那份會自動收進「我的草稿」。</span>` : ""}</p>
        <div class="btn-row">
          ${d ? `<button class="btn" id="ld-next">📅 改到明年同一個農曆日（${T.esc(to.slice(0, 10))}）</button>` : ""}
          <button class="btn ghost" id="ld-same">照原本日期帶入</button></div>
        ${d ? `<p class="muted" style="font-size:.85rem">改到明年會把所有時間往後挪 ${d} 天（時刻不變），公告試算表網址會清空（每年請開新的一份）。交通管制是舊的，記得換成今年的公告。</p>` : ""}`;
      const go = days => {
        if (!shelve()) return;
        const st = fromEvent(chosen, days); st._draftId = newId(); S = st; pick = null; setPick(null); renderAll(); save(); renderDrafts();
        T.toast(days ? "已帶入並改到明年，請逐站確認時間" : "已帶入");
        document.getElementById("sec-temple").scrollIntoView({ behavior: "smooth", block: "start" });
      };
      if (d) box.querySelector("#ld-next").onclick = () => go(d);
      box.querySelector("#ld-same").onclick = () => go(0);
    };
    el.querySelector("#ld-pick").onchange = e => { chosen = e.target.value === "" ? null : LOADED[Number(e.target.value)]; act(); };
    el.querySelector("#ld-file").onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      try {
        let j = JSON.parse(await f.text());
        if (Array.isArray(j.events)) j = j.events[0];
        if (!j || !Array.isArray(j.stops)) throw new Error("no stops");
        chosen = j; act();
      } catch (err) { chosen = null; act(); T.toast("看不懂這個檔案，請選「下載資料檔」存下來的 .json"); }
    };
  }
  window.__builderShift = { lunarShiftDays, shiftLocal };
  fetch("data/events.json").then(r => r.json()).then(D => { LOADED = (D.events || []).filter(e => Array.isArray(e.stops) && e.stops.length); renderLoad(); }).catch(() => {});

  // ---------- 事件 ----------
  app.addEventListener("input", e => {
    const el = e.target.closest(".in[data-k]"); if (!el) return;
    const path = el.dataset.k.split(".");
    let o = S; for (let i = 0; i < path.length - 1; i++) o = o[path[i]];
    const last = path[path.length - 1];
    o[last] = el.type === "checkbox" ? el.checked : el.value;
    if (el.dataset.k === "temple.name") S.temple.registryId = "";
    if (el.type === "checkbox") renderStops();
    if (el.dataset.k === "start") lunarHint();
    save();
  });
  app.addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.id === "add-stop") {
      const prev = S.stops[S.stops.length - 1];
      S.stops.push({ name: "", eta: prev ? prev.eta : S.start, type: S.stops.length ? "stop" : "start", note: "", intro: "", join: false, joinNote: "", lat: null, lng: null });
      setPick({ kind: "stops", i: S.stops.length - 1 }); renderStops(); save();
    } else if (b.id === "paste-go") {
      importSchedule();
    } else if (b.id === "add-poi") {
      S.pois.push({ type: "food", name: "", note: "", lat: null, lng: null });
      setPick({ kind: "pois", i: S.pois.length - 1 }); renderPois(); save();
    } else if (b.id === "add-source") {
      S.sources.push({ kind: "district", name: "", url: "" }); renderSources(); save();
    } else if (b.id === "add-traffic") {
      S.traffic.push({ road: "", time: "", detour: "", source: "", sourceTitle: "" }); renderTraffic(); save();
    } else if (b.dataset.pick) {
      setPick({ kind: b.dataset.pick, i: b.dataset.i === "" ? null : Number(b.dataset.i) });
      if (window.innerWidth < 1000) document.getElementById("map").scrollIntoView({ behavior: "smooth", block: "center" });
    } else if (b.dataset.del) {
      const k = b.dataset.del, i = Number(b.dataset.i);
      S[k].splice(i, 1); pick = null; setPick(null); rerenderList(k); save();
    } else if (b.dataset.up) {
      const i = Number(b.dataset.i);
      [S.stops[i - 1], S.stops[i]] = [S.stops[i], S.stops[i - 1]]; renderStops(); save();
    } else if (b.id === "b-sheet") sheetTemplate();
    else if (b.id === "dr-new") {
      if (!shelve()) return;
      switchTo(blank(), "已開新的一份，剛剛那份在「我的草稿」");
    } else if (b.dataset.drOpen) {
      const sh = T.store.get(SHELF, []), x = sh.find(d => d.id === b.dataset.drOpen); if (!x) return;
      if (!shelve()) return;
      T.store.set(SHELF, T.store.get(SHELF, []).filter(d => d.id !== x.id));
      switchTo(x.state, "已打開「" + draftName(x.state) + "」");
    } else if (b.dataset.drDel) {
      if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "確定刪除？"; return; }
      T.store.set(SHELF, T.store.get(SHELF, []).filter(d => d.id !== b.dataset.drDel)); renderDrafts();
    }
    else if (b.id === "b-reset") {
      if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "確定要清空？再按一次"; return; }
      S = blank(); S._draftId = newId(); pick = null; setPick(null); renderAll(); save(); renderDrafts();
    }
  });
  const rerenderList = k => (k === "stops" ? renderStops() : k === "pois" ? renderPois() : k === "sources" ? renderSources() : renderTraffic());

  function label(p) {
    if (!p) return "";
    if (p.kind === "temple") return "廟的位置";
    if (p.kind === "stops") return `第 ${p.i + 1} 站「${S.stops[p.i].name || "未命名"}」`;
    return `設施「${S.pois[p.i].name || "未命名"}」`;
  }
  function setPick(p) {
    pick = p;
    const h = document.getElementById("pick-hint");
    if (p) { h.style.display = ""; h.innerHTML = `👆 請在地圖上點一下：<b>${T.esc(label(p))}</b>　<button class="btn small ghost" id="pick-cancel">取消</button>`;
      h.querySelector("#pick-cancel").onclick = () => setPick(null);
      map.getCanvas().style.cursor = "crosshair";
    } else { h.style.display = "none"; map.getCanvas().style.cursor = ""; }
    document.querySelectorAll(".b-row.picking").forEach(x => x.classList.remove("picking"));
  }

  // ---------- 地圖 ----------
  const t0 = S.temple.lat ? { center: [S.temple.lng, S.temple.lat], zoom: 14.5 } : { bounds: MapUtil.twBounds() };
  const map = MapUtil.createMap("map", Object.assign({ pitch: 0, bearing: 0, terrain: false }, t0));
  let markers = [];
  app.addEventListener("toggle", e => { const d = e.target; if (d.dataset && d.dataset.row != null) openRows.set(Number(d.dataset.row), d.open); }, true);
  map.on("click", e => {
    if (!pick) return;
    const ll = { lng: +e.lngLat.lng.toFixed(5), lat: +e.lngLat.lat.toFixed(5) };
    const target = pick.kind === "temple" ? S.temple : S[pick.kind][pick.i];
    if (!target) return setPick(null);
    Object.assign(target, ll);
    const k = pick.kind; setPick(null);
    // 自動接著設定下一個還沒有位置的點，一路點下去
    if (k !== "temple") { const n = S[k].findIndex(x => !x.lat); if (n >= 0) setPick({ kind: k, i: n }); }
    if (k === "temple") renderTemple(); else rerenderList(k);
    save();
    // 手機：全部點完了，捲回剛剛在填的那一區
    if (!pick && window.innerWidth < 1000) {
      const sec = document.getElementById(k === "temple" ? "sec-temple" : k === "stops" ? "sec-stops" : "sec-pois");
      if (sec) setTimeout(() => sec.scrollIntoView({ behavior: "smooth", block: "start" }), 400);
    }
  });
  function mk(html, cls, ll, onDrag) {
    const el = document.createElement("div"); el.className = cls; el.innerHTML = html;
    const m = new maplibregl.Marker({ element: el, draggable: true }).setLngLat(ll).addTo(map);
    m.on("dragend", () => { const p = m.getLngLat(); onDrag(+p.lng.toFixed(5), +p.lat.toFixed(5)); });
    markers.push(m);
  }
  function drawMap() {
    markers.forEach(m => m.remove()); markers = [];
    const t = S.temple;
    if (t.lat) mk("⛩️ " + T.esc(t.name || "廟"), "marker-temple", [t.lng, t.lat], (lng, lat) => { Object.assign(t, { lng, lat }); T.store.set(SKEY, S); });
    S.stops.forEach((s, i) => { if (s.lat) mk(String(i + 1), "marker-stop", [s.lng, s.lat], (lng, lat) => { Object.assign(s, { lng, lat }); T.store.set(SKEY, S); drawLine(); }); });
    S.pois.forEach(p => { if (p.lat) mk((POI[p.type] || "📍").split(" ")[0], "marker-poi", [p.lng, p.lat], (lng, lat) => { Object.assign(p, { lng, lat }); T.store.set(SKEY, S); }); });
    drawLine();
  }
  // ---------- 沿道路的步行路線：點好站之後自動向免費路線服務（OSRM foot）要路線 ----------
  const LEG_URL = "https://routing.openstreetmap.de/routed-foot/route/v1/foot/";
  const legKey = (a, b) => a.join(",") + ";" + b.join(",");
  function pairs() {
    const st = S.stops.filter(s => s.lat != null && s.lng != null);
    return st.slice(1).map((s, i) => [[st[i].lng, st[i].lat], [s.lng, s.lat]]);
  }
  function currentLegs() { return pairs().map(([a, b]) => S.legCache[legKey(a, b)] || [a, b]); }
  let routing = false, routeAgain = false, routeFailAt = 0;
  async function routeMissing() {
    if (routing) { routeAgain = true; return; }
    if (Date.now() - routeFailAt < 60000) return;
    routing = true;
    try {
      for (const [a, b] of pairs()) {
        const k = legKey(a, b);
        if (S.legCache[k]) continue;
        if (T.distM(a, b) < 20) { S.legCache[k] = [a, b]; continue; }
        try {
          const r = await fetch(LEG_URL + k + "?overview=full&geometries=geojson");
          const j = await r.json();
          if (j.code !== "Ok" || !j.routes || !j.routes[0]) throw new Error(j.code);
          const pts = j.routes[0].geometry.coordinates.map(p => [+p[0].toFixed(5), +p[1].toFixed(5)])
            .filter((p, i, arr) => !i || T.distM(p, arr[i - 1]) > 3);
          let leg = [a, ...pts.filter(p => T.distM(p, a) > 1 && T.distM(p, b) > 1), b];
          const straight = T.distM(a, b), len = T.pathM(leg);
          if (len > straight * 4 && len - straight > 1000) leg = [a, b];   // 繞太遠多半是點錯位置，先用直線
          S.legCache[k] = leg;
        } catch (e) { routeFailAt = Date.now(); break; }
        // 停駕點被拖走後，舊的路線就用不到了，順手清掉
        const keep = new Set(pairs().map(([x, y]) => legKey(x, y)));
        Object.keys(S.legCache).forEach(x => { if (!keep.has(x)) delete S.legCache[x]; });
        T.store.set(SKEY, S); drawLine(true);
        await new Promise(r => setTimeout(r, 1100));   // 公益服務，一秒最多一次
      }
    } finally { routing = false; }
    drawLine(true);
    if (routeAgain) { routeAgain = false; routeMissing(); }
  }
  function routeStatus() {
    const el = document.getElementById("route-status"); if (!el) return;
    const P = pairs(); if (!P.length) { el.textContent = ""; return; }
    const done = P.filter(([a, b]) => S.legCache[legKey(a, b)]).length;
    el.innerHTML = done === P.length ? `🛣️ 路線已沿著道路畫好（${P.length} 段）。走法不對的話，把停駕點拖到正確的路口就會重算。`
      : routing ? `🛣️ 正在沿著道路畫路線…（${done}/${P.length} 段）`
      : `🛣️ 有 ${P.length - done} 段暫時連不到路線服務，先用直線表示；上線後系統會自動補上沿路的路線。`;
  }
  function drawLine(fromRouting) {
    if (!fromRouting) routeMissing();
    routeStatus();
    const coords = T.routeLine(currentLegs());
    const data = { type: "Feature", geometry: { type: "LineString", coordinates: coords.length > 1 ? coords : [] } };
    MapUtil.onStyle(map, () => {
      if (map.getSource("b-line")) map.getSource("b-line").setData(data);
      else {
        map.addSource("b-line", { type: "geojson", data });
        map.addLayer({ id: "b-line", type: "line", source: "b-line", paint: { "line-color": "#b3261e", "line-width": 5, "line-opacity": .8 } });
      }
    });
  }

  // 手機：右下角固定的捷徑（地圖、檢查與產生）
  if (window.innerWidth < 1000) {
    const fab = document.createElement("div"); fab.className = "b-fab";
    fab.innerHTML = `<a class="btn small ghost" href="#map">🗺️ 地圖</a><a class="btn small" href="#sec-check">✅ 檢查與產生</a>`;
    fab.addEventListener("click", e => { const a = e.target.closest("a"); if (!a) return; e.preventDefault(); document.querySelector(a.getAttribute("href")).scrollIntoView({ behavior: "smooth", block: a.getAttribute("href") === "#map" ? "center" : "start" }); });
    document.body.appendChild(fab); document.body.style.paddingBottom = "64px";
  }
  function renderAll() { renderLoad(); renderTemple(); renderEvent(); renderStops(); renderPois(); renderTraffic(); renderSources(); renderCheck(); drawMap(); }
  renderAll(); renderDrafts();
})();

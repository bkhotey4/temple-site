/* 活動頁的信眾功能：轎到前提醒、加入隨香、設施狀態、鞭炮人潮預警、遠端看熱鬧 */
(function () {
  const start = () => run(window.__EV);
  if (window.__EV) start(); else window.addEventListener("ev-ready", start, { once: true });

  function run(C) {
    const { ev, stops, map } = C;
    const $ = id => document.getElementById(id);
    const watch = T.params.get("mode") === "watch";
    const tt = d => (C.multi ? T.shortDate(d) + " " : "") + T.timeText(d);

    // ========== 10. 遠端看熱鬧 ==========
    if (watch) {
      document.body.classList.add("watch-mode");
      document.querySelectorAll(".ex-practical").forEach(el => el.remove());
      const photos = ev.livePhotos || (ev.recap && ev.recap.photos) || [];
      const anns = ev.announcements || [];
      const box = document.createElement("section");
      box.className = "card";
      box.innerHTML = `<h2>👀 外地親友看熱鬧</h2>
        <p class="muted">這個畫面專門給不在現場的家人朋友：${ev.venue ? "節目進行到哪" : "神轎大概到哪"}、最新消息、現場照片。進行中每 5 分鐘自動更新。</p>
        ${/^https:\/\//.test(ev.liveUrl || "") && T.eventStatus(ev).key === "live" ? `<p><a class="btn live-btn" href="${T.esc(ev.liveUrl)}" target="_blank" rel="noopener">🔴 看廟方直播</a></p>` : ""}
        ${anns.length ? `<h3>📢 最新消息</h3><ul class="ann-list">${anns.slice(0, 5).map(a => `<li><span class="when">${T.shortDate(new Date(a.time))} ${T.timeText(new Date(a.time))}</span> ${T.esc(a.text)}${T.annSrc(a)}</li>`).join("")}</ul>` : ""}
        ${photos.length ? `<h3>📷 現場照片</h3><div class="gallery">${photos.map(p => `<figure><img loading="lazy" src="${T.esc(p.src)}" alt=""><figcaption>${p.time ? T.timeText(new Date(p.time)) + " " : ""}${T.esc(p.caption || "")}</figcaption></figure>`).join("")}</div>` : ""}
        <div class="btn-row"><a class="btn line" href="${T.lineShareUrl(T.shareUrl(ev, "watch"), ev.title + "（即時看熱鬧）")}" target="_blank" rel="noopener">分享這個畫面到 LINE</a>
        <a class="btn ghost" href="event.html?id=${encodeURIComponent(ev.id)}">看完整活動資訊</a></div>`;
      const hero = document.querySelector(".hero");
      hero.after(box);
      if (T.eventStatus(ev).key === "live" && !T.params.get("now")) setTimeout(() => location.reload(), 5 * 60000);
      return;   // 遠端模式不顯示現場用的功能
    }

    // 活動取消／延期：不提醒、不顯示會合點與現場設施
    if (ev.status) return;

    // 定點活動（煙火、晚會，ev.venue）沒有神轎移動：不顯示轎到前提醒、加入隨香
    if (!ev.venue) (() => {
    // ========== 1. 轎到前提醒 ==========
    const KEY = "remind:" + ev.id;
    const saved = JSON.parse(localStorage.getItem(KEY) || "null");
    $("ex-remind").innerHTML = `<section class="card remind">
      <h2>🔔 轎到前提醒</h2>
      <p class="muted">選一個你要等的地方，神轎快到時提醒你，不用整天站著等。</p>
      <label class="field">在哪裡等？
        <select id="rm-where">
          ${stops.map((s, i) => `<option value="stop:${i}">${i + 1}. ${T.esc(s.name)}（預計 ${tt(s.adj)}）</option>`).join("")}
          <option value="here">📍 用我現在的位置（找路線上最近的點）</option>
          <option value="map">🗺️ 在地圖上點一個地方（例如家門口）</option>
        </select></label>
      <label class="field">提早多久提醒？
        <select id="rm-min"><option value="15">15 分鐘前</option><option value="30" selected>30 分鐘前</option><option value="60">1 小時前</option></select></label>
      <div class="eta-box" id="rm-eta"></div>
      <div class="btn-row">
        <button class="btn" id="rm-notify">🔔 開啟提醒</button>
        <button class="btn ghost" id="rm-ics">📅 加入手機行事曆</button>
      </div>
      <div id="rm-catch"></div>
      <p class="muted" style="font-size:.85rem">「開啟提醒」需要讓這個網頁開著；「加入手機行事曆」關掉網頁也會響。時間是依時間表和最新公告推估，若有延後，再打開這頁會自動重算並提示。</p>
    </section>`;

    let target = null; // {type, idx | lng/lat, label}
    if (saved) {
      $("rm-min").value = String(saved.minutes || 30);
      if (saved.type === "stop") $("rm-where").value = "stop:" + saved.idx;
      else $("rm-where").value = saved.type === "map" ? "map" : "here";
      target = saved;
    } else {
      // 預設選「下一個還沒到的停駕點」
      const nx = stops.findIndex(s => s.adj > T.now());
      target = { type: "stop", idx: nx >= 0 ? nx : stops.length - 1 };
    }
    if (target.type === "stop") $("rm-where").value = "stop:" + target.idx;

    function etaFor(t) {
      if (!t) return null;
      if (t.type === "stop") { const s = stops[t.idx]; return s ? { time: s.adj, label: s.name } : null; }
      // 自己選的地點：投影到沿道路的路線上，用和神轎位置相同的算法推估經過時間
      const best = T.passTimeAt(stops, C.legs, [t.lng, t.lat], t.leg);
      if (!best) return null;
      const where = t.type === "map" ? "你在地圖上選的地方" : "你附近的路段";
      return { time: best.time, label: `${where}（離路線約 ${T.distText(best.d)}，介於「${stops[best.i].name}」和「${stops[best.i + 1].name}」之間）`, far: best.d > 1500 };
    }

    // 自己選的等待地點在地圖上標一個 🏠
    let mine = null;
    function showMine() {
      if (mine) { mine.remove(); mine = null; }
      if (!target || target.type === "stop" || !map || !window.maplibregl) return;
      const el = document.createElement("div"); el.className = "marker-poi"; el.textContent = "🏠"; el.title = "我要等的地方";
      mine = new maplibregl.Marker({ element: el }).setLngLat([target.lng, target.lat]).addTo(map);
    }
    showMine();

    function showEta() {
      const e = etaFor(target), m = Number($("rm-min").value);
      if (!e) { $("rm-eta").textContent = ""; return; }
      const remind = new Date(e.time.getTime() - m * 60000);
      const left = Math.round((e.time - T.now()) / 60000);
      $("rm-eta").innerHTML = `🛕 神轎預計 <b>${tt(e.time)}</b> 到 ${T.esc(e.label)}<br>
        ${left > 0 ? `⏰ 會在 <b>${tt(remind)}</b> 提醒你（還有 ${left >= 60 ? Math.floor(left / 60) + " 小時 " : ""}${left % 60} 分鐘神轎才到）` : "神轎預計已經經過這裡了。"}
        ${e.far ? `<br><span class="warn-text">你離遶境路線有點遠，時間只能參考。</span>` : ""}`;
      return e;
    }
    // 之前設過、但公告延後導致時間改變 → 提示
    if (saved && saved.eta) {
      const e = etaFor(saved);
      if (e && Math.abs(e.time - new Date(saved.eta)) >= 5 * 60000) {
        T.toast(`⚠️ 時間有變！神轎改為 ${T.timeText(e.time)} 到（原本 ${T.timeText(new Date(saved.eta))}）`);
        $("rm-eta").insertAdjacentHTML("beforebegin", `<div class="changed">⚠️ 因為行程延後／提前，神轎改為 <b>${T.timeText(e.time)}</b> 到（原本 ${T.timeText(new Date(saved.eta))}）。提醒時間已自動更新${saved.ics ? "；手機行事曆請重新加入一次" : ""}。</div>`);
      }
    }
    showEta();
    $("rm-min").onchange = () => { showEta(); save(); };
    $("rm-where").onchange = () => {
      const v = $("rm-where").value;
      if (v === "here") {
        if (!navigator.geolocation) { T.toast("這台裝置不支援定位"); return; }
        $("rm-eta").textContent = "定位中…";
        navigator.geolocation.getCurrentPosition(p => {
          target = { type: "point", lng: p.coords.longitude, lat: p.coords.latitude };
          showMine(); showEta(); save();
        }, () => { $("rm-eta").textContent = "無法取得位置，請改選一個停駕點。"; }, { enableHighAccuracy: true, timeout: 10000 });
      } else if (v === "map") {
        $("rm-eta").innerHTML = "👆 請在上面的路線地圖點一下你要等的地方…";
        const mapEl = document.getElementById("map");
        if (mapEl) mapEl.scrollIntoView({ behavior: "smooth", block: "center" });
        map.getCanvas().style.cursor = "crosshair";
        map.once("click", e => {
          map.getCanvas().style.cursor = "";
          target = { type: "map", lng: +e.lngLat.lng.toFixed(5), lat: +e.lngLat.lat.toFixed(5) };
          showMine(); showEta(); save();
          $("ex-remind").scrollIntoView({ behavior: "smooth", block: "center" });
        });
      } else { target = { type: "stop", idx: Number(v.split(":")[1]) }; showMine(); showEta(); save(); }
    };
    // 🏃 現在出發去接駕：活動當天（起駕前 12 小時起）才顯示
    const firstT = stops[0].adj.getTime(), lastT = stops[stops.length - 1].adj.getTime();
    if (T.now().getTime() > firstT - 12 * 36e5 && T.now().getTime() < lastT) {
      $("rm-catch").innerHTML = `<div class="catch-box"><button class="btn ghost" id="rm-go">🏃 我現在出發，去哪裡最快遇到神轎？</button><div id="rm-go-out" aria-live="polite"></div></div>`;
      let goMk = null;
      $("rm-go").onclick = () => {
        const out = $("rm-go-out");
        if (!navigator.geolocation) { out.textContent = "這台裝置不支援定位。"; return; }
        out.textContent = "定位中…";
        navigator.geolocation.getCurrentPosition(p => {
          const here = [p.coords.longitude, p.coords.latitude];
          show(T.catchPoint(stops, C.legs, here));
        }, () => { out.textContent = "無法取得位置，請確認有允許定位。"; }, { enableHighAccuracy: true, timeout: 10000 });
        function show(r) {
          if (goMk) { goMk.remove(); goMk = null; }
          if (!r || !r.ok) { out.innerHTML = r && r.reason === "done" ? "神轎已經回駕了。" : "依時間表推估，走路已經趕不上神轎了 🙏 可以看「神轎現在在哪」決定要不要搭車追。"; return; }
          const atS = [stops[r.i], stops[r.i + 1]].find(x => T.distM([x.lng, x.lat], r.lngLat) < 30);
          const seg = atS ? `「${atS.name}」` : `「${stops[r.i].name}」→「${stops[r.i + 1].name}」之間的路上`;
          const hm = m => m >= 60 ? `${Math.floor(m / 60)} 小時${m % 60 ? " " + (m % 60) + " 分鐘" : ""}` : m + " 分鐘";
          const far = r.walkMin > 45;
          out.innerHTML = `<div class="eta-box">🚶 走路約 <b>${r.walkMin} 分鐘</b>（約 ${T.distText(r.dist)}）到 ${T.esc(seg)}，
            神轎預計 <b>${tt(r.time)}</b> 經過，你大約可以提早 ${hm(r.spare)}到。
            ${far ? `<br><span class="warn-text">路有點遠，建議搭車或騎車。</span>` : ""}
            ${r.near ? `<br>不想走那麼遠：走 ${r.near.walkMin} 分鐘到「${T.esc(stops[r.near.i].name)}」→「${T.esc(stops[r.near.i + 1].name)}」之間，神轎約 ${tt(r.near.time)} 經過（要等比較久）。<button class="btn small ghost" id="rm-go-near">改去這裡</button>` : ""}</div>
            <div class="btn-row"><a class="btn" href="${T.navUrl(r.lngLat[1].toFixed(5), r.lngLat[0].toFixed(5))}" target="_blank" rel="noopener">🧭 導航過去</a>
            <button class="btn ghost" id="rm-go-set">🔔 就在這裡等，幫我提醒</button></div>`;
          if (map && window.maplibregl) {
            const el = document.createElement("div"); el.className = "marker-poi"; el.textContent = "🏃"; el.title = "最快遇到神轎的地方";
            goMk = new maplibregl.Marker({ element: el }).setLngLat(r.lngLat).addTo(map);
          }
          $("rm-go-set").onclick = () => {
            target = { type: "map", lng: +r.lngLat[0].toFixed(5), lat: +r.lngLat[1].toFixed(5), leg: r.i };
            $("rm-where").value = "map";
            if (goMk) { goMk.remove(); goMk = null; }
            showMine(); showEta(); save();
            T.toast("已設成等待地點，記得按「開啟提醒」或加入行事曆");
          };
          if (r.near) $("rm-go-near").onclick = () => show(r.near);
        }
      };
    }

    function save(extra) {
      const e = etaFor(target); if (!e) return;
      const o = Object.assign({}, target, { minutes: Number($("rm-min").value), eta: e.time.toISOString() }, saved && saved.ics ? { ics: true } : {}, extra || {});
      localStorage.setItem(KEY, JSON.stringify(o));
      schedule();
    }

    let timer = null;
    function schedule() {
      clearTimeout(timer);
      const o = JSON.parse(localStorage.getItem(KEY) || "null");
      if (!o || !o.notify || !("Notification" in window) || Notification.permission !== "granted") return;
      const e = etaFor(o); if (!e) return;
      const wait = e.time.getTime() - o.minutes * 60000 - Date.now();
      if (T.params.get("now")) return;     // 模擬時間時不真的通知
      if (wait < 0 && e.time > Date.now()) return fire(e);
      if (wait > 0 && wait < 2 ** 31) timer = setTimeout(() => fire(e), wait);
    }
    function fire(e) {
      const title = "🛕 神轎快到了！", opt = { body: `預計 ${T.timeText(e.time)} 到 ${e.label.slice(0, 40)}`, icon: "assets/icons/icon-192.png", tag: KEY };
      T.toast("🛕 神轎快到了！預計 " + T.timeText(e.time));
      // Android 的 Chrome 不允許網頁直接 new Notification()，要透過離線功能（service worker）發通知
      const viaSW = () => navigator.serviceWorker && navigator.serviceWorker.getRegistration().then(r => r ? r.showNotification(title, opt) : Promise.reject());
      try { new Notification(title, opt); }
      catch (err) { const p = viaSW(); if (p) p.catch(() => {}); }
    }
    schedule();
    $("rm-notify").onclick = async () => {
      if (!("Notification" in window)) { T.toast("這個瀏覽器不支援通知，請改用「加入手機行事曆」"); return; }
      const p = await Notification.requestPermission();
      if (p !== "granted") { T.toast("沒有允許通知，請改用「加入手機行事曆」"); return; }
      save({ notify: true });
      T.toast("✅ 已開啟提醒，請讓這個網頁保持開著");
    };
    $("rm-ics").onclick = () => {
      const e = etaFor(target); if (!e) return;
      const m = Number($("rm-min").value);
      T.download(T.ics([{ uid: KEY + "-" + e.time.getTime(), start: e.time, title: `🛕 神轎預計到：${ev.title}`,
        desc: `${e.label}\n預計 ${T.timeText(e.time)}（依時間表推估，實際以現場為準）\n${C.url}`, url: C.url, location: target.type === "stop" ? stops[target.idx].name : "", alarms: [m] }]), `轎到提醒_${ev.id}.ics`);
      save({ ics: true });
    };
    })();

    // ========== 2. 哪裡可以加入隨香 ==========
    const parks = (ev.pois || []).filter(p => p.type === "parking");
    let joins = stops.filter(s => s.join);
    if (!joins.length) joins = stops.filter(s => s.type === "stop" || s.type === "rest");
    if (joins.length && !ev.venue) {
      $("ex-join").innerHTML = `<section class="card">
        <h2>🙋 哪裡可以加入隨香</h2>
        <p class="muted">外地來的信眾可以在這些點會合、加入隊伍。</p>
        ${joins.map(s => {
          const near = parks.map(p => ({ p, d: T.distM([s.lng, s.lat], [p.lng, p.lat]) })).sort((a, b) => a.d - b.d)[0];
          return `<div class="join-item">
            <b>${T.esc(s.name)}</b>　<span class="dist">${tt(s.adj)} 左右到</span><br>
            ${s.joinNote ? T.esc(s.joinNote) + "<br>" : ""}
            ${near && near.d < 1500 ? `🅿️ 最近停車：${T.esc(near.p.name)}（約 ${T.distText(near.d)}）<br>` : ""}
            <a href="${T.navUrl(s.lat, s.lng)}" target="_blank" rel="noopener">🧭 導航到會合點</a>
          </div>`; }).join("")}
      </section>`;
    }

    // ========== 3. 設施狀態 ==========
    const ST = { open: ["🟢", "開放中"], busy: ["🟡", "人多"], soldout: ["🔴", "已發完"], closed: ["⚫", "已關閉"] };
    const ST_FOOD = { open: ["🟢", "供餐中"] };
    const ICON = { food: "🍱 供餐", toilet: "🚻 廁所", parking: "🅿️ 停車", firstaid: "⛑️ 醫護", water: "🚰 飲水" };
    const pois = ev.pois || [];
    if (pois.length) {
      $("ex-facility").innerHTML = `<section class="card">
        <h2>🚻 廁所・供餐・停車</h2>
        <table class="info">${pois.map(p => {
          const st = (p.type === "food" && ST_FOOD[p.status]) || ST[p.status];
          return `<tr><th>${ICON[p.type] || "📍"}</th><td><b>${T.esc(p.name)}</b>
            ${st ? ` <span class="badge st-${p.status}">${st[0]} ${st[1]}</span>` : ""}<br>
            <span class="muted">${T.esc(p.note || "")}${p.statusTime ? `（${T.timeText(new Date(p.statusTime))} 更新）` : ""}</span>
            <a href="${T.navUrl(p.lat, p.lng)}" target="_blank" rel="noopener">導航</a></td></tr>`; }).join("")}</table>
        <p class="muted" style="font-size:.85rem">狀態由廟方或志工更新，僅供參考。</p>
      </section>`;
    }

    // ========== 4. 鞭炮、人潮預警 ==========
    const warns = (ev.traffic || []).filter(t => t.kind);
    if (warns.length) {
      const KIND = { firecracker: ["🧨", "鞭炮"], crowd: ["👥", "人潮"] };
      $("ex-warn").innerHTML = `<section class="card">
        <h2>⚠️ 注意路段（帶長輩、小孩、寵物）</h2>
        ${warns.map(w => `<div class="traffic-item warn-item"><b>${(KIND[w.kind] || ["⚠️", ""])[0]} ${T.esc(w.road)}</b>　<span class="badge">${(KIND[w.kind] || ["", "注意"])[1]}</span><br>
          ⏰ ${T.esc(w.time)}<br>${T.esc(w.note || "")}</div>`).join("")}
        <p class="muted" style="font-size:.85rem">地圖上的橘色虛線就是這些路段。</p>
      </section>`;
      MapUtil.onStyle(map, () => {
        map.addSource("warn", { type: "geojson", data: { type: "FeatureCollection", features: warns.filter(w => w.path).map(w => ({ type: "Feature", properties: { road: w.road, time: w.time, note: w.note || "", icon: (KIND[w.kind] || ["⚠️"])[0] }, geometry: { type: "LineString", coordinates: w.path } })) } });
        map.addLayer({ id: "warn", type: "line", source: "warn", paint: { "line-color": "#ef6c00", "line-width": 8, "line-dasharray": [1, 1], "line-opacity": 0.9 } });
        map.on("click", "warn", e => {
          const p = e.features[0].properties;
          new maplibregl.Popup().setLngLat(e.lngLat).setHTML(`${p.icon} <b>${T.esc(p.road)}</b><br>${T.esc(p.time)}<br>${T.esc(p.note)}`).addTo(map);
        });
      });
    }
  }
})();

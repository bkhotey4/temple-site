/* 🧒 小香客「小香」：陪你走遶境的原創 Q 版角色
   - 地圖上站在神轎旁邊，轎子走到哪就跟到哪；停駕時坐下喝水休息
   - 到停駕點會冒出一句介紹；前面有鞭炮、人潮路段會提醒
   - 每到一個停駕點按「我到了」打卡，小香就多一個配件，可以存成圖片分享
   - 按 A+ 放大字（長輩模式）會自動隱藏，不干擾看時間表
   角色是「跟著隨香的香客」，不是神明，造型為本站原創。打卡紀錄只存在這支手機。 */
(function () {
  const start = () => run(window.__EV);
  if (window.__EV) start(); else window.addEventListener("ev-ready", start, { once: true });

  // 配件：照打卡順序解鎖，全部站都打卡就全部送
  const GEAR = [
    ["hat", "斗笠", "遮太陽！"],
    ["amulet", "平安符", "保平安～"],
    ["towel", "毛巾", "擦擦汗"],
    ["flag", "香旗", "跟上隊伍！"],
    ["fan", "扇子", "搧搧涼"],
    ["sash", "隨香彩帶", "我是正港隨香客"]
  ];
  const TIPS = [
    "神轎經過時，不要從轎子正前方穿越喔。",
    "想鑽轎腳祈福，要聽現場工作人員指揮排隊。",
    "拍照可以，但別擋到隊伍前進～",
    "天氣熱記得補水、戴帽子！",
    "垃圾記得帶走，讓街坊鄰居也開心。",
    "每到一個停駕點，按「我到了」幫我集配件！"
  ];

  function run(C) {
    const { ev, stops, map } = C;
    if (!stops || stops.length < 2 || ev.status || ev.venue) return;   // 取消／延期、定點活動（沒有神轎）時不出現
    const watch = T.params.get("mode") === "watch";
    const simulated = !!T.params.get("now");
    const KEY = "xk:" + ev.id, OFF = "xk:off";
    const warns = (ev.traffic || []).filter(t => t.kind && t.path && t.path.length);
    const god = ev.temple.god ? `，主祀${ev.temple.god}` : "";

    let got = (T.store.get(KEY, []) || []).filter(i => i >= 0 && i < stops.length);
    let pos = C.pos;
    // 神轎位置一律用共用函式（沿道路走的 T.palanquinAt；舊版用 event.js 的 estimate），小香不自己算
    const estimate = () => T.palanquinAt ? T.palanquinAt(stops, C.legs || (T.routeLegs && T.routeLegs(ev))) : C.estimate();
    let tipIdx = -1, said = "";

    // ---------- 卡片 ----------
    const card = document.createElement("section");
    card.className = "card xk-card";
    card.id = "xk-card";
    const anchor = document.querySelector(".layout-event > .side") || document.querySelector(".hero");
    anchor.after(card);

    // ---------- 地圖上的小香 ----------
    const mEl = document.createElement("div");
    mEl.className = "xk-marker";
    mEl.innerHTML = `<div class="xk-bubble" role="status"></div><div class="xk-fig"></div>`;
    mEl.title = "小香（點我聽小提醒）";
    const marker = new maplibregl.Marker({ element: mEl, anchor: "bottom", offset: [-34, 14] });
    mEl.addEventListener("click", e => { e.stopPropagation(); nextTip(); });

    // ---------- 狀態 ----------
    function where(p) {
      if (!p) return null;
      if (p.lngLat) return p.lngLat;
      if (p.waitAt) return p.waitAt;
      if (p.idx < 0) return [stops[0].lng, stops[0].lat];
      const s = stops[stops.length - 1]; return [s.lng, s.lat];
    }
    function pose(p) {
      if (!p || p.idx < 0) return "wave";
      if (p.idx >= stops.length) return "stand";
      if (p.atStop || resting(p)) return "rest";
      return "walk";
    }
    // 「休息・供餐」站：抵達後 1 小時內算在休息（時間表只給抵達時間）
    function resting(p) { const s = stops[p.idx]; return !!s && s.type === "rest" && T.now() - s.adj < 60 * 60000; }
    function nearWarn(p, kind) {
      const at = where(p); if (!at) return false;
      // 走路中、30 分鐘內會到下一站：下一站附近的鞭炮也先提醒
      const nx = stops[p.nextIdx];
      const ahead = nx && !resting(p) && !p.atStop && nx.adj - T.now() < 30 * 60000 ? [nx.lng, nx.lat] : at;
      return warns.some(w => w.kind === kind && w.path.some(q => T.distM(at, q) < 350 || T.distM(ahead, q) < 150));
    }
    function line(p) {
      if (!p) return "";
      if (p.idx < 0) return `還沒起駕喔！${T.relDays(stops[0].adj) > 0 ? T.shortDate(stops[0].adj) + " " : ""}${T.timeText(stops[0].adj)} 在「${stops[0].name}」起駕，我先去廟口等你～`;
      if (p.idx >= stops.length) return "平安回駕囉！謝謝你陪我走完全程 🙏";
      const s = stops[p.idx], nx = stops[p.nextIdx];
      if (p.atStop && nx && T.shortDate(s.adj) !== T.shortDate(nx.adj) && nx.adj - s.adj > 6 * 36e5)
        return `今天走到這裡，在「${s.name}」駐駕休息，${T.shortDate(nx.adj)} 見！`;
      const w = nearWarn(p, "firecracker") ? (p.atStop ? "這附近會放鞭炮，摀耳朵、別靠太近！🧨" : "前面要放鞭炮囉，摀耳朵、別靠太近！🧨")
        : nearWarn(p, "crowd") ? (p.atStop ? "這裡人很多，牽好小朋友、顧好包包喔！" : "前面人很多，牽好小朋友、顧好包包喔！") : "";
      if (p.atStop) {
        const base = s.intro ? s.intro
          : p.idx === 0 ? `從「${s.name}」出發囉！這裡是${ev.temple.name}${god}。`
          : s.type === "rest" ? `休息時間！在「${s.name}」找個陰涼處坐一下、喝口水～${s.note ? "（" + s.note + "）" : ""}`
          : `到「${s.name}」了！${s.note || "跟著神轎在這裡停一下～"}`;
        return w ? base + " " + w : base;
      }
      if (w) return w;
      if (resting(p) && nx) return `在「${s.name}」休息中，先喝口水～下一站「${nx.name}」預計 ${T.timeText(nx.adj)} 到。`;
      const mins = nx ? Math.max(0, Math.round((nx.adj - T.now()) / 60000)) : 0;
      return nx ? `跟著神轎慢慢走，下一站「${nx.name}」大約 ${mins >= 60 ? Math.floor(mins / 60) + " 小時 " : ""}${mins % 60} 分鐘後到～` : "";
    }

    function say(text, flash) {
      said = text;
      const b = mEl.querySelector(".xk-bubble");
      b.textContent = text; b.classList.toggle("show", !!text);
      const cb = card.querySelector(".xk-say"); if (cb) cb.textContent = text;
      clearTimeout(say.t);
      if (flash) say.t = setTimeout(() => b.classList.remove("show"), 9000);
    }
    function nextTip() {
      tipIdx = (tipIdx + 1) % (TIPS.length + 1);
      say(tipIdx === TIPS.length ? line(pos) : TIPS[tipIdx], true);
    }

    function gearOn() {
      if (got.length >= stops.length) return GEAR.map(g => g[0]).concat("full");
      return GEAR.slice(0, got.length).map(g => g[0]);
    }

    // ---------- 畫面 ----------
    function render() {
      const hidden = isElder() || localStorage.getItem(OFF) === "1";
      mEl.style.display = hidden ? "none" : "";
      if (isElder()) { card.hidden = true; return; }   // 長輩模式：整個不出現
      card.hidden = false;
      if (localStorage.getItem(OFF) === "1") {
        card.className = "xk-off";
        card.innerHTML = `<button class="link-btn" id="xk-on">🧒 叫小香客出來陪我走</button>`;
        card.querySelector("#xk-on").onclick = () => { localStorage.removeItem(OFF); render(); place(true); };
        return;
      }
      card.className = "card xk-card";
      const gear = gearOn(), n = got.length, N = stops.length;
      const next = GEAR[n] && n < N ? GEAR[n] : null;
      card.innerHTML = `
        <h2>🧒 小香客「小香」陪你走</h2>
        <div class="xk-hero">
          <div class="xk-big">${svg(pose(pos), gear)}</div>
          <div class="xk-say-box"><div class="xk-say">${T.esc(said)}</div></div>
        </div>
        ${watch ? `<p class="muted">小香在地圖上神轎旁邊，跟著轎子走。到現場的親友可以幫小香打卡集配件喔！</p>` : `
        <div class="xk-stamps" aria-label="集章">${stops.map((s, i) => `<span class="xk-stamp${got.includes(i) ? " got" : ""}" title="${T.esc(s.name)}">${got.includes(i) ? "✓" : i + 1}</span>`).join("")}</div>
        <p class="xk-count">已集 <b>${n}</b> / ${N} 站${n >= N ? "　🎉 全程隨香，配件全收集！" : next ? `　下一個配件：<b>${next[1]}</b>` : ""}</p>
        <div class="xk-gear">${GEAR.map(g => `<span class="${gear.includes(g[0]) ? "on" : ""}">${gear.includes(g[0]) ? "✅" : "🔒"} ${g[1]}</span>`).join("")}</div>
        <div class="btn-row">
          <button class="btn" id="xk-check">📍 我到了，打卡</button>
          <button class="btn ghost" id="xk-img">📸 存成圖片分享</button>
        </div>
        <p class="muted" style="font-size:.85rem">在停駕點附近（約 300 公尺內）按「我到了」就能打卡。打卡紀錄只存在你的手機，不會上傳。點地圖上的小香可以聽小提醒。</p>`}
        <button class="link-btn" id="xk-hide">收起小香客</button>`;
      card.querySelector("#xk-hide").onclick = () => { localStorage.setItem(OFF, "1"); render(); };
      const ck = card.querySelector("#xk-check"); if (ck) ck.onclick = checkIn;
      const im = card.querySelector("#xk-img"); if (im) im.onclick = shareImage;
      mEl.querySelector(".xk-fig").innerHTML = svg(pose(pos), gear);
    }

    function place(fly) {
      const at = where(pos); if (!at) return;
      marker.setLngLat(at);
      if (!place.added) { marker.addTo(map); place.added = true; }
      if (fly) map.easeTo({ center: at, duration: 800 });
    }

    // ---------- 打卡 ----------
    function award(i) {
      if (got.includes(i)) { T.toast(`「${stops[i].name}」已經打過卡囉！`); return; }
      const before = gearOn().length;
      got.push(i); T.store.set(KEY, got);
      const after = gearOn();
      const g = GEAR.find(x => x[0] === after[after.length - 1]);
      say(got.length >= stops.length ? "全程走完！所有配件都收集到了，謝謝你一路陪我 🎉"
        : after.length > before && g ? `打卡成功！我拿到「${g[1]}」了，${g[2]}` : `「${stops[i].name}」打卡成功！`, true);
      render();
    }
    function checkIn() {
      if (simulated) {
        // 模擬時間（?now=）：示範用，不用 GPS，直接打最近經過、還沒打卡的站
        const last = pos ? Math.min(pos.idx, stops.length - 1) : -1;
        let i = -1; for (let k = last; k >= 0; k--) if (!got.includes(k)) { i = k; break; }
        if (i < 0) { T.toast(last < 0 ? "神轎還沒起駕，等出發後再打卡喔" : "目前經過的站都打過卡了"); return; }
        T.toast("（模擬時間示範打卡）"); award(i); return;
      }
      if (!navigator.geolocation) { T.toast("這台裝置不支援定位，沒辦法打卡"); return; }
      T.toast("定位中…");
      navigator.geolocation.getCurrentPosition(p => {
        const me = [p.coords.longitude, p.coords.latitude];
        const near = stops.map((s, i) => ({ i, d: T.distM(me, [s.lng, s.lat]) })).sort((a, b) => a.d - b.d)[0];
        if (near.d <= 300) award(near.i);
        else T.toast(`離最近的停駕點「${stops[near.i].name}」還有約 ${T.distText(near.d)}，到了再打卡喔`);
      }, () => T.toast("沒辦法取得位置，請確認有允許定位"), { enableHighAccuracy: true, timeout: 12000 });
    }

    // ---------- 存成圖片 ----------
    async function shareImage() {
      const W = 1080, cv = document.createElement("canvas"); cv.width = cv.height = W;
      const g = cv.getContext("2d");
      const brand = getComputedStyle(document.documentElement).getPropertyValue("--brand").trim() || "#b3261e";
      g.fillStyle = "#fbf6ee"; g.fillRect(0, 0, W, W);
      g.strokeStyle = brand; g.lineWidth = 24; g.strokeRect(12, 12, W - 24, W - 24);
      const font = (w, s) => `${w} ${s}px "Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif`;
      g.textAlign = "center"; g.fillStyle = brand;
      g.font = font(800, 58); g.fillText(ev.temple.name.slice(0, 16), W / 2, 120);
      g.fillStyle = "#1d1b1a"; g.font = font(700, 44); g.fillText(ev.title.slice(0, 20), W / 2, 190);
      const img = await svgImage(svg("stand", gearOn()));
      if (img) g.drawImage(img, W / 2 - 230, 220, 460, 644);
      const n = got.length, N = stops.length;
      g.fillStyle = brand; g.font = font(800, 56);
      g.fillText(n >= N ? "🎉 我陪小香走完全程！" : `我陪小香走了 ${n} / ${N} 站`, W / 2, 930);
      g.fillStyle = "#5f5753"; g.font = font(500, 32);
      g.fillText("廟會通｜" + T.baseUrl().replace(/^https?:\/\//, ""), W / 2, 1000);
      cv.toBlob(async blob => {
        if (!blob) return;
        const file = new File([blob], `小香客_${ev.id}.png`, { type: "image/png" });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          try { await navigator.share({ files: [file], title: ev.title, text: `我陪小香走了「${ev.title}」！`, url: T.shareUrl(ev) }); return; } catch (e) { if (e && e.name === "AbortError") return; }
        }
        const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = file.name;
        document.body.appendChild(a); a.click(); a.remove();
        T.toast("圖片已存好，可以傳到 LINE 或臉書");
      }, "image/png");
    }
    function svgImage(str) {
      return new Promise(res => {
        const im = new Image();
        im.onload = () => res(im); im.onerror = () => res(null);
        im.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(str.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" width="460" height="644" '));
      });
    }

    // ---------- 跟著神轎移動（網頁開著時每 30 秒更新一次）----------
    function tick() {
      const np = estimate();
      const changed = !pos || !np || np.idx !== pos.idx || !!np.atStop !== !!pos.atStop || pose(np) !== pose(pos);
      pos = np;
      if (pos && pos.lngLat && C.palMarker) C.palMarker.setLngLat(pos.lngLat);
      place(false);
      if (changed) { say(line(pos), true); render(); }
    }

    // 長輩模式（按 A+ 放大字）
    function isElder() { return parseFloat(localStorage.getItem("fontScale") || "1.15") > 1.2; }
    document.querySelectorAll("[data-font]").forEach(b => b.addEventListener("click", () => setTimeout(() => { render(); if (!isElder()) place(false); }, 0)));

    say(line(pos), true);
    render();
    place(false);
    if (!simulated) setInterval(tick, 30000);
  }

  // ---------- 角色（原創 Q 版香客，SVG）----------
  function svg(pose, gear) {
    const has = k => gear.includes(k);
    const sit = pose === "rest";
    const up = sit ? 'transform="translate(0 12)"' : "";
    const skin = "#ffdcbc", line = "#5a3b2a";
    const legs = sit
      ? `<g><rect x="38" y="110" width="30" height="10" rx="5" fill="#3b4a6b"/><rect x="44" y="116" width="30" height="10" rx="5" fill="#2f3c58"/>
         <ellipse cx="72" cy="116" rx="5" ry="6" fill="#e9483b"/><ellipse cx="78" cy="122" rx="5" ry="6" fill="#e9483b"/></g>`
      : `<g class="xk-leg l"><rect x="40" y="96" width="9" height="30" rx="4" fill="#3b4a6b"/><ellipse cx="44" cy="128" rx="7" ry="4.5" fill="#e9483b"/></g>
         <g class="xk-leg r"><rect x="51" y="96" width="9" height="30" rx="4" fill="#2f3c58"/><ellipse cx="56" cy="128" rx="7" ry="4.5" fill="#e9483b"/></g>`;
    const armL = `<g class="xk-arm l"><rect x="25" y="68" width="10" height="26" rx="5" fill="${skin}"/><circle cx="30" cy="68" r="6" fill="#fff"/><circle cx="30" cy="95" r="5" fill="${skin}"/>
      ${has("flag") ? `<line x1="30" y1="104" x2="30" y2="34" stroke="#8b5a2b" stroke-width="2.6" stroke-linecap="round"/><path d="M30 36 L8 47 L30 58Z" fill="#d62828" stroke="#f4c02f" stroke-width="2.2" stroke-linejoin="round"/>` : ""}</g>`;
    const armR = sit
      ? `<g><path d="M66 70 Q76 74 70 58" stroke="${skin}" stroke-width="10" fill="none" stroke-linecap="round"/><circle cx="70" cy="68" r="6" fill="#fff"/>
         <g class="xk-bottle" transform="rotate(-35 64 50)"><rect x="58" y="38" width="11" height="22" rx="4" fill="#7fc8f8" stroke="#3a86c8" stroke-width="1.5"/><rect x="60" y="34" width="7" height="5" rx="1.5" fill="#3a86c8"/></g>
         <circle cx="68" cy="56" r="5" fill="${skin}"/></g>`
      : `<g class="xk-arm r${pose === "wave" ? " wave" : ""}"><rect x="65" y="68" width="10" height="26" rx="5" fill="${skin}"/><circle cx="70" cy="68" r="6" fill="#fff"/><circle cx="70" cy="95" r="5" fill="${skin}"/>
         ${has("fan") ? `<path d="M70 96 L80 76 A22 22 0 0 1 92 90 Z" fill="#fbe3a1" stroke="#c9a227" stroke-width="1.5"/><path d="M70 96 L84 79 M70 96 L88 84" stroke="#c9a227" stroke-width="1"/>` : ""}</g>`;
    const eyes = sit
      ? `<path d="M36 47 Q40 43 44 47 M56 47 Q60 43 64 47" stroke="#222" stroke-width="2.6" fill="none" stroke-linecap="round"/>`
      : `<ellipse cx="40" cy="46" rx="3.2" ry="4.2" fill="#222"/><ellipse cx="60" cy="46" rx="3.2" ry="4.2" fill="#222"/><circle cx="41" cy="44.5" r="1.1" fill="#fff"/><circle cx="61" cy="44.5" r="1.1" fill="#fff"/>`;
    const sparkle = (x, y, s) => `<path transform="translate(${x} ${y}) scale(${s})" d="M0 -6 L1.6 -1.6 L6 0 L1.6 1.6 L0 6 L-1.6 1.6 L-6 0 L-1.6 -1.6Z" fill="#f4c02f"/>`;
    return `<svg viewBox="0 0 100 140" class="xk xk-${pose}" role="img" aria-label="小香客小香">
      <ellipse cx="50" cy="134" rx="24" ry="4.5" fill="rgba(0,0,0,.18)"/>
      ${has("full") ? sparkle(10, 20, 1) + sparkle(90, 30, .8) + sparkle(88, 110, 1.1) + sparkle(12, 100, .7) : ""}
      ${legs}
      <g ${up}><g class="xk-up">
        ${armL}
        <rect x="34" y="64" width="32" height="38" rx="11" fill="#fff" stroke="${line}" stroke-width="1"/>
        <path d="M34 75 Q34 64 45 64 L45 102 L41 102 Q34 102 34 95Z" fill="#f4c02f"/><path d="M66 75 Q66 64 55 64 L55 102 L59 102 Q66 102 66 95Z" fill="#f4c02f"/>
        <path d="M45 64 L45 102 M55 64 L55 102" stroke="#d62828" stroke-width="1.6"/>
        ${has("sash") ? `<path d="M36 68 L41 64 L66 96 L61 101Z" fill="#d62828" opacity=".95"/><circle cx="51" cy="82" r="3" fill="#f4c02f"/>` : ""}
        ${has("amulet") ? `<path d="M44 64 L50 77 L56 64" stroke="#d62828" stroke-width="1.4" fill="none"/><rect x="45" y="76" width="10" height="13" rx="2" fill="#d62828"/><rect x="47.5" y="79" width="5" height="7" rx="1" fill="#f4c02f"/>` : ""}
        ${has("towel") ? `<path d="M33 62 Q50 72 67 62 L67 68 Q50 78 33 68Z" fill="#fff" stroke="#bbb" stroke-width="1"/><path d="M34 65 Q50 75 66 65" stroke="#4a90d9" stroke-width="1.6" fill="none"/><rect x="59" y="65" width="7" height="18" rx="2" fill="#fff" stroke="#bbb" stroke-width="1"/><rect x="59" y="78" width="7" height="2" fill="#4a90d9"/>` : ""}
        ${armR}
        <circle cx="50" cy="40" r="26" fill="${skin}" stroke="${line}" stroke-width="1"/>
        <path d="M24 40 Q25 13 50 13 Q75 13 76 40 Q71 26 56 25 Q52 30 44 27 Q30 28 24 40Z" fill="#2b2220"/>
        <path d="M50 14 q3 -10 11 -7 q-7 2 -8 9z" fill="#2b2220"/>
        ${eyes}
        <circle cx="34" cy="54" r="4.2" fill="#ff9e9e" opacity=".6"/><circle cx="66" cy="54" r="4.2" fill="#ff9e9e" opacity=".6"/>
        <path d="M45 55 Q50 60 55 55" stroke="#8a3b2a" stroke-width="2.2" fill="none" stroke-linecap="round"/>
        ${has("hat") ? `<path d="M12 31 L50 5 L88 31 Q50 38 12 31Z" fill="#e0b867" stroke="#a37a2c" stroke-width="1.4" stroke-linejoin="round"/><path d="M50 5 L32 33 M50 5 L50 35 M50 5 L68 33" stroke="#a37a2c" stroke-width="1"/><path d="M27 34 Q30 60 42 62 M73 34 Q70 60 58 62" stroke="#a37a2c" stroke-width="1" fill="none"/>` : ""}
      </g></g>
    </svg>`;
  }
})();

/* 共用工具：讀資料、農曆換算、日期格式、公告、分享 */
(function () {
  const CFG = window.SITE_CONFIG || {};
  const TZ = "Asia/Taipei";
  const params = new URLSearchParams(location.search);

  // ?now=2027-02-21T10:00 可模擬「現在時間」，方便展示給廟方看
  function now() {
    const p = params.get("now");
    if (p) {
      const d = new Date(p.length <= 16 ? p + ":00+08:00" : p);
      if (!isNaN(d)) return d;
    }
    return new Date();
  }

  // 先讓瀏覽器把文字畫出來，再做地圖這種吃 CPU 的事（手機上首屏快很多）
  const afterPaint = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
  async function getJSON(url) {
    const res = await fetch(url, { cache: "no-cache" });
    if (!res.ok) throw new Error(url + " " + res.status);
    return res.json();
  }

  async function loadData() {
    if (location.protocol === "file:") {
      throw new Error("FILE_PROTOCOL");
    }
    const [events, ann, autoAnn] = await Promise.all([
      getJSON("data/events.json"),
      getJSON("data/announcements.json").catch(() => ({ items: [] })),
      getJSON("data/auto-announcements.json").catch(() => ({ items: [] }))   // 官方來源自動擷取
    ]);
    // 廟方用「活動資料產生器」預覽草稿：?draft=1 時把手機裡的草稿加進來
    if (params.get("draft")) {
      try {
        const d = JSON.parse(localStorage.getItem("draftEvent") || "null");
        if (d && d.id) { events.events = events.events.filter(e => e.id !== d.id); events.events.unshift(d); }
      } catch (e) {}
    }
    let items = (ann.items || []).concat(autoAnn.items || []);
    // 當天即時公告：每場活動各自一張 Google 試算表（events.json 的 liveCsv）。
    // 一張表只能改自己那場活動：表裡的 event_id 一律當成這場活動，填別場的 id 也不會影響別場
    const csvText = url => Promise.race([
      fetch(url, { cache: "no-cache" }).then(r => { if (!r.ok) throw new Error(r.status); return r.text(); }),
      new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 6000))
    ]);
    const lives = events.events.filter(ev => /^https:\/\//.test(ev.liveCsv || "")).map(ev =>
      csvText(ev.liveCsv).then(t => parseCSV(t).map(o => Object.assign(o, { event_id: ev.id })))
        .catch(e => { console.warn("讀取試算表公告失敗：" + ev.id, e); return []; }));
    // 舊的全站共用試算表（config.js liveAnnouncementsCsv）仍可用，但建議改成每場活動一張
    if (CFG.liveAnnouncementsCsv) lives.push(csvText(CFG.liveAnnouncementsCsv).then(parseCSV).catch(e => { console.warn("讀取試算表公告失敗", e); return []; }));
    (await Promise.all(lives)).forEach(rows => { items = items.concat(rows); });
    // 同一則公告可能同時出現在每 3 天同步的 announcements.json 和即時試算表，只留一則
    const seenAnn = new Set();
    items = items.filter(a => { const k = [a.event_id, a.time, a.text, a.poi, a.status, a.delay_minutes].join("|"); if (seenAnn.has(k)) return false; seenAnn.add(k); return true; });
    // 把公告合併到各活動。時間還沒到的公告（預先排好的、或範例資料）先不顯示，也不套用延誤
    const t = now();
    for (const ev of events.events) {
      const mine = items.filter(a => a.event_id === ev.id)
        .map(a => Object.assign({}, a, { time: normTime(a.time, ev.start) }))
        .filter(a => a.time && new Date(a.time) <= t);
      // 試算表可用 poi + status 欄位更新設施狀態（例如：午餐供餐點 / soldout）
      mine.filter(a => a.poi && a.status).sort((a, b) => new Date(a.time) - new Date(b.time)).forEach(a => {
        const p = (ev.pois || []).find(p => p.name === a.poi);
        if (p) { p.status = a.status; p.statusTime = a.time; }
      });
      // 整場活動取消／延期：試算表填一行 status（不填 poi），最新一行為準；也可直接在 events.json 寫 status
      ev.status = evStatus(ev.status) || "";
      const sRow = mine.filter(a => !a.poi && a.status && evStatus(a.status) !== null).sort((a, b) => new Date(b.time) - new Date(a.time))[0];
      if (sRow) { ev.status = evStatus(sRow.status); ev.statusTime = sRow.time; if (sRow.text) ev.statusNote = sRow.text; }
      if (!ev.status) { delete ev.statusNote; }
      const extra = mine.filter(a => a.text);
      ev.announcements = (ev.announcements || []).filter(a => a.time && new Date(a.time) <= t).concat(extra)
        .sort((a, b) => new Date(b.time) - new Date(a.time));
      const withDelay = mine.concat(ev.announcements).filter(a => a.delay_minutes !== undefined && a.delay_minutes !== "")
        .sort((a, b) => new Date(b.time) - new Date(a.time))[0];
      if (withDelay) { ev.delayMinutes = Number(withDelay.delay_minutes) || 0; ev.delayFrom = withDelay.time; }
    }
    // 「資料更新」用真正最後一次更新的時間（活動資料、公告、各活動自己的更新時間取最新）
    const stamps = [events.updatedAt, ann.updatedAt, autoAnn.updatedAt].concat(events.events.map(e => e.updatedAt))
      .map(x => new Date(x)).filter(d => !isNaN(d) && d <= new Date());
    if (stamps.length) events.updatedAt = new Date(Math.max(...stamps)).toISOString();
    if (navigator.onLine) try { localStorage.setItem("lastOnlineData", new Date().toLocaleString("zh-TW", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false })); } catch (e) {}
    return events;
  }

  function parseCSV(text) {
    const rows = [];
    let row = [], cell = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
        else if (c === '"') q = false;
        else cell += c;
      } else if (c === '"') q = true;
      else if (c === ",") { row.push(cell); cell = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(cell); rows.push(row); row = []; cell = "";
      } else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    const head = (rows.shift() || []).map(h => h.replace(/^\ufeff/, "").trim());
    return rows.filter(r => r.some(x => x.trim())).map(r => {
      const o = {};
      head.forEach((h, i) => (o[h] = (r[i] || "").trim()));
      return o;
    });
  }

  // 公告時間：試算表常見寫法都接受（2027-02-21T09:10:00+08:00、2027/2/21 9:10、2027/2/21 下午 1:30:00、2/21 9:10、只寫 9:10）
  // 只寫時間就用活動開始那天；沒寫時區一律當台灣時間。看不懂就回傳空字串（這筆不顯示）
  function normTime(v, eventStart) {
    let s = String(v == null ? "" : v).trim();
    if (!s) return "";
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:?\d{2})$/.test(s)) return isNaN(new Date(s)) ? "" : s;
    const pm = /下午|PM|pm|晚上/.test(s), am = /上午|AM|am|早上|凌晨/.test(s);
    s = s.replace(/上午|下午|早上|晚上|凌晨|AM|PM|am|pm/g, " ").replace(/\s+/g, " ").trim();
    let y, mo, d, rest;
    let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})[ T]?(.*)$/);
    if (m) { [, y, mo, d, rest] = m; }
    else if ((m = s.match(/^(\d{1,2})[/-](\d{1,2})[ T](.*)$/))) { [, mo, d, rest] = m; y = String(eventStart || "").slice(0, 4) || String(new Date().getFullYear()); }
    else if (/^\d{1,2}:\d{2}/.test(s) && eventStart) { [y, mo, d] = String(eventStart).slice(0, 10).split("-"); rest = s; }
    else return "";
    const tm = (rest || "").trim().match(/^(\d{1,2})(?::(\d{2}))?(?::(\d{2}))?$/) || (rest ? null : ["", "0", "0", "0"]);
    if (!tm) return "";
    let h = Number(tm[1]);
    if (pm && h < 12) h += 12;
    if (am && h === 12) h = 0;
    const p2 = x => String(Number(x || 0)).padStart(2, "0");
    const out = `${y}-${p2(mo)}-${p2(d)}T${p2(h)}:${p2(tm[2])}:${p2(tm[3])}+08:00`;
    return isNaN(new Date(out)) ? "" : out;
  }

  // ---- 日期 ----
  const NUM = ["", "一", "二", "三", "四", "五", "六", "七", "八", "九", "十"];
  function lunarDayText(n) {
    if (n <= 10) return "初" + NUM[n];
    if (n < 20) return "十" + NUM[n - 10];
    if (n === 20) return "二十";
    if (n < 30) return "廿" + NUM[n - 20];
    return "三十";
  }
  // 農曆月首對照表（2025/12～2036/1，依香港天文台資料，與中央氣象署一致）：YYYYMMDD＋農曆月(2位)＋是否閏月。
  // 瀏覽器內建的農曆（ICU）在朔日接近午夜時會差一天（例如 2027 春節是 2/6，ICU 算成 2/7），所以範圍內一律查表
  const LUNAR_TABLE = "20251220110,20260119120,20260217010,20260319020,20260417030,20260517040,20260615050,20260714060,20260813070,20260911080,20261010090,20261109100,20261209110,20270108120,20270206010,20270308020,20270407030,20270506040,20270605050,20270704060,20270802070,20270901080,20270930090,20271029100,20271128110,20271228120,20280126010,20280225020,20280326030,20280425040,20280524050,20280623051,20280722060,20280820070,20280919080,20281018090,20281116100,20281216110,20290115120,20290213010,20290315020,20290414030,20290513040,20290612050,20290711060,20290810070,20290908080,20291008090,20291106100,20291205110,20300104120,20300203010,20300304020,20300403030,20300502040,20300601050,20300701060,20300730070,20300829080,20300927090,20301027100,20301125110,20301225120,20310123010,20310221020,20310323030,20310422031,20310521040,20310620050,20310719060,20310818070,20310917080,20311016090,20311115100,20311214110,20320113120,20320211010,20320312020,20320410030,20320509040,20320608050,20320707060,20320806070,20320905080,20321004090,20321103100,20321203110,20330101120,20330131010,20330301020,20330331030,20330429040,20330528050,20330627060,20330726070,20330825080,20330923090,20331023100,20331122110,20331222111,20340120120,20340219010,20340320020,20340419030,20340518040,20340616050,20340716060,20340814070,20340913080,20341012090,20341111100,20341211110,20350109120,20350208010,20350310020,20350408030,20350508040,20350606050,20350705060,20350804070,20350902080,20351001090,20351031100,20351130110,20351229120,20360128010".split(",").map(x => ({ t: Date.UTC(+x.slice(0, 4), +x.slice(4, 6) - 1, +x.slice(6, 8)), m: +x.slice(8, 10), leap: x[10] === "1" }));
  const MONTH_NAMES = ["", "正月", "二月", "三月", "四月", "五月", "六月", "七月", "八月", "九月", "十月", "冬月", "臘月"];
  const icuLunar = new Intl.DateTimeFormat("zh-TW-u-ca-chinese", { timeZone: TZ, month: "long", day: "numeric" });
  // 回傳 { m: 農曆月 1-12, leap: 是否閏月, day: 1-30, month: "正月"/"閏六月" }
  function lunarParts(date) {
    const [y, mo, d] = ymd(date), t = Date.UTC(y, mo - 1, d);
    let lo = 0, hi = LUNAR_TABLE.length - 1;
    if (t >= LUNAR_TABLE[0].t && t < LUNAR_TABLE[hi].t + 30 * 864e5) {
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (LUNAR_TABLE[mid].t <= t) lo = mid; else hi = mid - 1; }
      const e = LUNAR_TABLE[lo], day = Math.round((t - e.t) / 864e5) + 1;
      if (day <= 30) return { m: e.m, leap: e.leap, day, month: (e.leap ? "閏" : "") + MONTH_NAMES[e.m] };
    }
    const p = icuLunar.formatToParts(date);
    const month = (p.find(x => x.type === "month") || {}).value || "";
    const leap = month.startsWith("閏"), name = month.replace("閏", "");
    return { m: MONTH_NAMES.indexOf(name), leap, day: parseInt((p.find(x => x.type === "day") || {}).value, 10), month };
  }
  function lunar(date) {
    try {
      const p = lunarParts(date);
      return { month: p.month, day: lunarDayText(p.day), text: `農曆${p.month}${lunarDayText(p.day)}` };
    } catch (e) {
      return { text: "" };
    }
  }
  const WEEK = ["日", "一", "二", "三", "四", "五", "六"];
  function fmt(date, opt) {
    return new Intl.DateTimeFormat("zh-TW", Object.assign({ timeZone: TZ }, opt)).format(date);
  }
  function solarText(date) {
    const p = fmt(date, { year: "numeric", month: "numeric", day: "numeric" });
    const w = WEEK[new Date(date.toLocaleString("en-US", { timeZone: TZ })).getDay()];
    return `${p}（${w}）`;
  }
  function timeText(date) {
    return fmt(date, { hour: "2-digit", minute: "2-digit", hour12: false });
  }
  // 台灣時間的 [年, 月, 日]（數字），不受手機所在時區影響
  function ymd(date) {
    return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(date).split("-").map(Number);
  }
  function shortDate(date) {
    return fmt(date, { month: "numeric", day: "numeric" });
  }
  function relDays(date) {
    const day = d => new Date(d.toLocaleString("en-US", { timeZone: TZ })).setHours(0, 0, 0, 0);
    return Math.round((day(date) - day(now())) / 86400000);
  }

  // 活動狀態欄位：cancelled（取消）／postponed（延期）／空白（照常）。看不懂的值回傳 null（當成設施狀態或忽略）
  function evStatus(v) {
    const s = String(v == null ? "" : v).trim().toLowerCase();
    if (!s || /^(scheduled|normal|照常|照常舉行|恢復|恢復舉行)$/.test(s)) return "";
    if (/^(cancel|cancelled|canceled|取消|停辦)$/.test(s)) return "cancelled";
    if (/^(postpone|postponed|延期|延期舉行|改期)$/.test(s)) return "postponed";
    return null;
  }
  function eventStatus(ev) {
    if (ev.status === "cancelled") return { key: "cancelled", label: "已取消" };
    if (ev.status === "postponed") return { key: "postponed", label: "延期" };
    const t = now(), s = new Date(ev.start), e = new Date(ev.end);
    if (t < s) {
      const d = relDays(s);
      return { key: "soon", label: d === 0 ? "今天" : d === 1 ? "明天" : `還有 ${d} 天` };
    }
    if (t <= e) return { key: "live", label: "進行中" };
    return { key: "done", label: "已結束" };
  }

  // ---- 網址與分享 ----
  function baseUrl() {
    if (CFG.publicBaseUrl) return CFG.publicBaseUrl.replace(/\/$/, "") + "/";
    return location.href.replace(/[?#].*$/, "").replace(/[^/]*$/, "");
  }
  // 外國遊客：用 Google 翻譯打開這一頁（只有公開網址才能翻；本機預覽時不顯示）
  function translateLinks(url) {
    if (!/^https:\/\//.test(url || "") || params.get("draft")) return "";
    const g = tl => `https://translate.google.com/translate?sl=zh-TW&tl=${tl}&u=${encodeURIComponent(url)}`;
    return `<p class="translate-links">🌐 <a href="${g("en")}" target="_blank" rel="noopener" lang="en">English</a>・<a href="${g("ja")}" target="_blank" rel="noopener" lang="ja">日本語</a>・<a href="${g("ko")}" target="_blank" rel="noopener" lang="ko">한국어</a><span class="muted">（Google 翻譯）</span></p>`;
  }
  function eventUrl(ev) { return baseUrl() + "event.html?id=" + encodeURIComponent(ev.id); }
  // 分享用網址：上線後走 s/活動id.html（LINE/FB 預覽卡會顯示活動名稱和圖片），本機則直接用活動頁
  function shareUrl(ev, page) {
    if (!CFG.publicBaseUrl || ev.demo || params.get("draft")) return page === "recap" ? baseUrl() + "recap.html?id=" + encodeURIComponent(ev.id) : eventUrl(ev) + (page === "watch" ? "&mode=watch" : "");
    return baseUrl() + "s/" + encodeURIComponent(ev.id) + ".html" + (page === "recap" ? "?to=recap" : page === "watch" ? "?mode=watch" : "");
  }
  // 自動擷取的公告：標明來源和「以原文為準」
  function annSrc(a) {
    if (!a || !a.auto) return "";
    return ` <a class="ann-src" href="${esc(a.url || "#")}" target="_blank" rel="noopener">（自動擷取自${esc(a.source || "官方來源")}，以原文為準 ›）</a>`;
  }
  // 搜尋引擎用：結構化資料（JSON-LD）、標準網址、說明、noindex
  function seo({ jsonld, canonical, description, noindex }) {
    const head = document.head;
    const meta = (name, content) => { let m = head.querySelector(`meta[name="${name}"]`); if (!m) { m = document.createElement("meta"); m.name = name; head.appendChild(m); } m.content = content; };
    if (description) meta("description", description.slice(0, 160));
    if (noindex) meta("robots", "noindex");
    if (canonical) { let l = head.querySelector('link[rel="canonical"]'); if (!l) { l = document.createElement("link"); l.rel = "canonical"; head.appendChild(l); } l.href = canonical; }
    if (jsonld) { const sc = document.createElement("script"); sc.type = "application/ld+json"; sc.textContent = JSON.stringify(jsonld).replace(/</g, "\\u003c"); head.appendChild(sc); }
  }
  function lineShareUrl(url, text) {
    return "https://social-plugins.line.me/lineit/share?url=" + encodeURIComponent(url) +
      (text ? "&text=" + encodeURIComponent(text) : "");
  }
  function navUrl(lat, lng) {
    return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  // ---- 字體大小（長輩模式） ----
  function initFontToggle() {
    const key = "fontScale";
    const apply = v => document.documentElement.style.setProperty("--scale", v);
    apply(localStorage.getItem(key) || "1.15");
    document.querySelectorAll("[data-font]").forEach(btn =>
      btn.addEventListener("click", () => {
        const cur = parseFloat(localStorage.getItem(key) || "1.15");
        const next = btn.dataset.font === "up" ? Math.min(cur + 0.15, 1.6) : Math.max(cur - 0.15, 0.9);
        localStorage.setItem(key, next.toFixed(2)); apply(next.toFixed(2));
      }));
  }

  function showLoadError(el, err) {
    const isFile = err && err.message === "FILE_PROTOCOL";
    el.innerHTML = `<div class="card error">
      <h2>${isFile ? "請用「start.bat」開啟網頁" : "資料讀取失敗"}</h2>
      <p>${isFile
        ? "直接雙擊 HTML 檔案時，瀏覽器不允許讀取資料檔。請雙擊資料夾裡的 <b>start.bat</b>，它會自動開啟 http://localhost:8080 。"
        : "請稍後再試，或確認 data/events.json 格式正確。（" + esc(err && err.message) + "）"}</p></div>`;
  }

  // ---- 神明名稱分類（同一位神明有很多寫法）----
  const GOD_GROUPS = [
    // 財神放最前面：「財神土地公」「財神王爺」「招福德武財神」都算財神
    ["財神", /財神|財帛|玄壇|趙公明/],
    ["媽祖（天上聖母）", /天上聖母|媽祖|天后|湄洲|聖母娘/],
    ["觀音菩薩", /觀(世)?音|南海古佛|大士/],
    ["土地公（福德正神）", /福德|土地/],
    ["王爺（千歲）", /千歲|王爺|府王|代天巡狩/],
    ["玄天上帝", /玄天|上帝公|帝爺公|北極(玄|真)?/],
    ["關聖帝君", /關聖|關帝|關公|恩主|協天/],
    ["釋迦牟尼佛", /釋迦/],
    ["保生大帝", /保生|大道公/],
    ["中壇元帥（太子爺）", /中壇|太子|哪吒/],
    ["三山國王", /三山國王/],
    ["清水祖師", /清水祖師|祖師公/],
    ["城隍爺", /城隍/],
    ["玉皇大帝", /玉皇|天公/],
    ["瑤池金母", /瑤池|王母|金母/],
    ["神農大帝", /神農|五穀/],
    ["三官大帝", /三官|三界公/],
    ["註生娘娘", /註生/],
    ["文昌帝君", /文昌|孔子|至聖先師/],
    ["阿彌陀佛", /彌陀/],
    ["地藏王菩薩", /地藏/],
    ["開漳聖王", /開漳/],
    ["廣澤尊王", /廣澤|郭聖王/],
    ["有應公（萬善爺）", /萬善|有應|大眾爺|百姓公|義民/]
  ];
  // 最近看過（活動頁、寺廟頁記錄，首頁顯示捷徑）：最多 8 筆，只存在這支手機
  // 📲 加到主畫面：Android 用瀏覽器的安裝提示，iPhone 教他按分享鈕
  let installEv = null;
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); installEv = e; document.querySelectorAll("[data-install-slot]").forEach(installHint); });
  function installHint(el) {
    if (!el) return;
    el.setAttribute("data-install-slot", "");
    const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) && !/CriOS|FxiOS|Line\//.test(navigator.userAgent);
    if (standalone) { el.innerHTML = ""; return; }
    if (installEv) {
      el.innerHTML = `<button class="btn small ghost" type="button">📲 加到手機主畫面</button><p class="muted" style="font-size:.85rem">像 App 一樣一點就開，沒網路也看得到看過的頁面。</p>`;
      el.querySelector("button").onclick = async () => { installEv.prompt(); try { await installEv.userChoice; } catch (e) {} installEv = null; el.innerHTML = ""; };
    } else if (ios) {
      el.innerHTML = `<p class="muted" style="font-size:.85rem">📲 iPhone：按下方的分享鈕 <b>⬆️</b>，選「加入主畫面」，之後像 App 一樣一點就開。</p>`;
    }
  }
  // 🚧 管制時間文字 →［開始, 結束］：「2/20 08:00–10:00」「10/18–10/22 每日 08:00–18:00」「13:30–15:00」（活動第一天）
  function timeWindows(text, eventStart) {
    const t = String(text || "").replace(/[～~〜—－]/g, "–").replace(/\s*-\s*(?=\d)/g, "–").replace(/：/g, ":");
    const st = new Date(eventStart || now()), [y0, m0] = ymd(st);
    const yr = m => (m < m0 - 6 ? y0 + 1 : m > m0 + 6 ? y0 - 1 : y0);
    const at = (y, m, d, hm) => { const [h, mi] = hm.split(":").map(Number); return new Date(Date.UTC(y, m - 1, d, h - 8, mi)); };
    const tm = t.match(/(\d{1,2}:\d{2})\s*–\s*(\d{1,2}:\d{2})/); if (!tm) return [];
    const dm = t.match(/(\d{1,2})\/(\d{1,2})(?:\s*–\s*(?:(\d{1,2})\/)?(\d{1,2})(?!:))?/);
    let days = [];
    if (dm) {
      const m1 = +dm[1], d1 = +dm[2], y1 = yr(m1);
      if (dm[4]) { const m2 = dm[3] ? +dm[3] : m1; for (let d = new Date(Date.UTC(y1, m1 - 1, d1)), e = new Date(Date.UTC(yr(m2), m2 - 1, +dm[4])); d <= e && days.length < 31; d = new Date(d.getTime() + 864e5)) days.push([d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()]); }
      else days = [[y1, m1, d1]];
    } else days = [ymd(st)];
    return days.map(([y, m, d]) => { const a = at(y, m, d, tm[1]); let b = at(y, m, d, tm[2]); if (b <= a) b = new Date(b.getTime() + 864e5); return [a, b]; });
  }
  // 管制狀態：live 管制中 / soon 還沒開始（2 小時內）/ later / done 已解除；看不懂時間就回傳 null
  function windowStatus(ws) {
    if (!ws.length) return null;
    const n = now();
    const cur = ws.find(([a, b]) => a <= n && n < b); if (cur) return { key: "live", until: cur[1] };
    const nx = ws.find(([a]) => a > n); if (!nx) return { key: "done" };
    return { key: nx[0] - n < 2 * 3600e3 ? "soon" : "later", from: nx[0] };
  }
  function addRecent(item) {
    try {
      const list = store.get("recent", []).filter(x => !(x.type === item.type && x.id === item.id));
      list.unshift(Object.assign({ ts: Date.now() }, item));
      store.set("recent", list.slice(0, 8));
    } catch (e) {}
  }
  // 搜尋：空白分開的每個詞都要符合；詞是神明俗稱（媽祖、土地公、關公、太子爺…）時，主神同一類的也算
  // 簡體字也找得到（廟名常用字）
  const S2T = {}; ["宫宮","庙廟","妈媽","关關","圣聖","观觀","寿壽","灵靈","龙龍","凤鳳","济濟","显顯","应應","云雲","宝寶","坛壇","万萬","兴興","东東","门門","华華","义義","岩巖","莲蓮","阳陽","丰豐","护護","佑佑","祖祖","爷爺","财財","德德","赵趙","张張","陈陳","郑鄭","黄黃","刘劉","将將","军軍","严嚴","广廣","众眾","会會","宁寧","岛島","县縣","区區","乡鄉","镇鎮","里里","湾灣","双雙","开開","馆館","祠祠","阁閣","楼樓","殿殿","寺寺","堂堂","无無","极極","玄玄","武武","农農","药藥","尧堯","汉漢","吕呂","钟鍾","岳嶽"].forEach(p => { if (p[0] !== p[1]) S2T[p[0]] = p[1]; });
  const S2T_RE = new RegExp("[" + Object.keys(S2T).join("") + "]", "g");
  function matchQ(hay, god, q) {
    const norm = x => String(x || "").replace(/台/g, "臺").replace(S2T_RE, ch => S2T[ch]).toLowerCase();
    const H = norm(hay), g = godGroup(god || "");
    const isGod = t => { const tg = godGroup(t); return tg !== t && tg === g; };
    const tok = t => H.includes(t) || isGod(t);
    // 沒打空白也找得到：「鹿港天后宮」＝「鹿港」＋「天后宮」、「北港媽祖」＝「北港」＋「媽祖」
    // （先試拆開，再試整串當神明名，不然「鹿港天后宮」會變成全台所有媽祖廟）
    const split = t => t.length >= 4 && [...Array(t.length - 3)].some((_, i) => tok(t.slice(0, i + 2)) && tok(t.slice(i + 2)));
    // 整串當神明名：拿掉神明字之後只剩「宮、廟、菩薩、娘娘…」這類字才算（「天后宮」算，「鹿港天后宮」不算）
    const pureGod = t => { const re = (GOD_GROUPS.find(([, r]) => r.test(t)) || [])[1];
      return !!re && /^[宮廟殿寺堂壇府祠觀巖岩菩薩正神娘爺公媽婆大帝元帥祖師聖君王尊佛老三上金牟尼]*$/.test(t.replace(new RegExp(re.source, "g"), "")) && isGod(t); };
    const ok = t => H.includes(t) || split(t) || pureGod(t);
    return norm(q).split(/\s+/).filter(Boolean).every(ok);
  }
  function godGroup(name) {
    if (!name) return "";
    for (const [g, re] of GOD_GROUPS) if (re.test(name)) return g;
    return name;
  }
  function distM(a, b) { // [lng,lat]
    const dx = (a[0] - b[0]) * 111320 * Math.cos(a[1] * Math.PI / 180);
    const dy = (a[1] - b[1]) * 110574;
    return Math.hypot(dx, dy);
  }
  function distText(m) { return m < 1000 ? Math.round(m / 10) * 10 + " 公尺" : (m / 1000).toFixed(1) + " 公里"; }

  // ---- 遶境路線：沿道路的步行路線（建資料時用 OSRM foot 預先算好，存在 events.json 的 legs）----
  // ev.legs[i] = 第 i 站 → 第 i+1 站沿路走的座標 [[lng,lat], ...]，頭尾就是兩站的座標。
  // 站點被移動過（頭尾對不上）或還沒算過的段，就先用直線代替，等下次更新資料時重新計算。
  function routeLegs(ev) {
    const st = (ev && ev.stops || []).filter(s => s.lat != null && s.lng != null);
    const legs = ev && Array.isArray(ev.legs) ? ev.legs : [];
    const out = [];
    for (let i = 0; i < st.length - 1; i++) {
      const a = [st[i].lng, st[i].lat], b = [st[i + 1].lng, st[i + 1].lat], L = legs[i];
      const ok = Array.isArray(L) && L.length >= 2 && distM(L[0], a) < 15 && distM(L[L.length - 1], b) < 15;
      out.push(ok ? L : [a, b]);
    }
    return out;
  }
  // 把各段接成一整條線（畫地圖用）
  function routeLine(legs) {
    const line = [];
    legs.forEach(L => L.forEach((p, j) => { if (!(j === 0 && line.length && distM(line[line.length - 1], p) < 0.5)) line.push(p); }));
    return line;
  }
  function pathM(c) { let m = 0; for (let i = 0; i < c.length - 1; i++) m += distM(c[i], c[i + 1]); return m; }
  // 沿著路線走到 f（0～1，依距離）的位置；bearing 是行進方向（北=0，順時針度數），給小角色轉向用
  function pointAlong(c, f) {
    if (!c || !c.length) return null;
    if (c.length === 1) return { lngLat: c[0], bearing: 0 };
    f = Math.max(0, Math.min(1, f || 0));
    const target = pathM(c) * f;
    let acc = 0;
    for (let i = 0; i < c.length - 1; i++) {
      const d = distM(c[i], c[i + 1]);
      if (acc + d >= target || i === c.length - 2) {
        const r = d ? Math.min(1, Math.max(0, (target - acc) / d)) : 0;
        const a = c[i], b = c[i + 1];
        const bearing = (Math.atan2((b[0] - a[0]) * Math.cos(a[1] * Math.PI / 180), b[1] - a[1]) * 180 / Math.PI + 360) % 360;
        return { lngLat: [a[0] + (b[0] - a[0]) * r, a[1] + (b[1] - a[1]) * r], bearing, seg: i };
      }
      acc += d;
    }
  }

  // ---- 神轎位置（共用）：依時間表推估，不需 GPS，沿道路走 ----
  // stops：每站要有 adj（調整後抵達時間 Date，沒有就用 eta）；legs：routeLegs(ev)；time：要算的時間（預設現在）
  // 回傳 { idx, nextIdx, pct, lngLat, bearing, atStop, moving, text, sub }；站數不足回傳 null
  // 還沒起駕／已回駕時 lngLat 是 null（地圖上不畫神轎），waitAt 是起駕點／回駕點
  // 規則：抵達一站後先停留（最多 20 分鐘、或這段時間的 3 成），再沿路線以等速走到下一站
  function palanquinAt(stops, legs, time) {
    if (!stops || stops.length < 2) return null;
    const at = s => (s.adj || new Date(s.eta)).getTime();
    const t = (time ? new Date(time) : now()).getTime();
    const first = at(stops[0]), last = at(stops[stops.length - 1]);
    const ll = s => [s.lng, s.lat];
    if (t < first) {
      const d = relDays(new Date(first));
      return { idx: -1, nextIdx: 0, pct: 0, lngLat: null, waitAt: ll(stops[0]), bearing: 0, atStop: false, moving: false, before: true, text: "尚未起駕",
        sub: `${d > 0 ? d + " 天後，" : "今天 "}${timeText(new Date(first))} 於「${stops[0].name}」起駕` };
    }
    if (t > last) return { idx: stops.length, nextIdx: -1, pct: 100, lngLat: null, waitAt: ll(stops[stops.length - 1]), bearing: 0, atStop: false, moving: false, done: true,
      text: "已回駕安座", sub: "活動圓滿結束，感謝大家參與！" };
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i], b = stops[i + 1], ta = at(a), tb = at(b);
      if (t >= ta && t < tb) {
        const pct = Math.round(((t - first) / (last - first)) * 100);
        const mins = Math.round((tb - t) / 60000);
        // 下一站在隔天以後、而且相隔超過 6 小時（多日活動過夜、駐駕）：神轎停在這一站，不要畫成在路上慢慢走
        if (tb - ta > 6 * 36e5 && shortDate(new Date(ta)) !== shortDate(new Date(tb))) {
          return { idx: i, nextIdx: i + 1, pct, lngLat: ll(a), bearing: 0, atStop: true, moving: false,
            text: `在「${a.name}」駐駕／休息中`,
            sub: `下一個行程「${b.name}」${relDays(new Date(tb)) > 0 ? shortDate(new Date(tb)) + " " : ""}${timeText(new Date(tb))} 開始` };
        }
        const dwell = Math.min(20 * 60000, (tb - ta) * 0.3);
        const leg = (legs && legs[i]) || [ll(a), ll(b)];
        const f = t - ta < dwell ? 0 : (t - ta - dwell) / (tb - ta - dwell);
        const p = pointAlong(leg, f) || { lngLat: ll(a), bearing: 0 };
        const atStop = t - ta < dwell;
        return { idx: i, nextIdx: i + 1, pct, lngLat: p.lngLat, bearing: p.bearing, atStop, moving: !atStop, legPct: f,
          text: atStop ? `在「${a.name}」附近` : `「${a.name}」→「${b.name}」途中`,
          sub: `下一站「${b.name}」預計 ${timeText(new Date(tb))} 抵達（約 ${mins >= 60 ? Math.floor(mins / 60) + " 小時 " : ""}${mins % 60} 分鐘後）` };
      }
    }
    return null;
  }

  // 反過來算：神轎大約幾點經過某個地點（沿道路路線找最近的點，時間算法和 palanquinAt 一致）
  // 回傳 { time, d（離路線公尺）, i（第幾段）, f（該段比例）, q（路線上最近點） }
  function passTimeAt(stops, legs, lngLat, onlyLeg) {   // onlyLeg：只找第幾段（繞一圈回原點的路線，同一地點會經過兩次）
    if (!stops || stops.length < 2 || !lngLat) return null;
    const at = s => (s.adj || new Date(s.eta)).getTime();
    const k = Math.cos(lngLat[1] * Math.PI / 180);
    let best = null;
    for (let i = 0; i < stops.length - 1; i++) {
      if (onlyLeg != null && onlyLeg >= 0 && onlyLeg < stops.length - 1 && i !== onlyLeg) continue;
      const a = stops[i], b = stops[i + 1];
      const leg = (legs && legs[i]) || [[a.lng, a.lat], [b.lng, b.lat]];
      const total = pathM(leg) || 1;
      let acc = 0;
      for (let j = 0; j < leg.length - 1; j++) {
        const p = leg[j], q = leg[j + 1], seg = distM(p, q);
        const ax = p[0] * k, ay = p[1], bx = q[0] * k, by = q[1], px = lngLat[0] * k, py = lngLat[1];
        const L = (bx - ax) ** 2 + (by - ay) ** 2;
        const r = L ? Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / L)) : 0;
        const pt = [p[0] + (q[0] - p[0]) * r, p[1] + (q[1] - p[1]) * r];
        const d = distM(lngLat, pt);
        if (!best || d < best.d - 0.5) best = { d, i, f: (acc + seg * r) / total, q: pt };
        acc += seg;
      }
    }
    const a = stops[best.i], b = stops[best.i + 1], ta = at(a), tb = at(b);
    // 過夜駐駕段：神轎停在前一站，經過時間就用前一站時間
    if (tb - ta > 6 * 36e5 && shortDate(new Date(ta)) !== shortDate(new Date(tb))) return Object.assign(best, { time: new Date(ta) });
    const dwell = Math.min(20 * 60000, (tb - ta) * 0.3);
    return Object.assign(best, { time: new Date(best.f <= 0 ? ta : ta + dwell + best.f * (tb - ta - dwell)) });
  }

  // 「我現在出發去接駕」：沿路線每 40 公尺取一點，算神轎離開那點的時間，
  // 找「走路趕得上（含緩衝）、而且最早遇到神轎」的點。here=[lng,lat]；speed 公尺／分（預設 70）、detour 繞路係數（直線 ×1.3）、buffer 提早幾分鐘到
  // 回傳 { ok, lngLat, time, walkMin, dist, i, spare, near? } 或 { ok:false, reason:"done"|"none" }
  function catchPoint(stops, legs, here, time, opt) {
    if (!stops || stops.length < 2 || !here) return null;
    opt = opt || {};
    const v = opt.speed || 70, k = opt.detour || 1.3, buf = (opt.buffer == null ? 5 : opt.buffer) * 60000;
    const at = s => (s.adj || new Date(s.eta)).getTime();
    const t0 = (time ? new Date(time) : now()).getTime();
    const last = stops[stops.length - 1];
    if (t0 > at(last)) return { ok: false, reason: "done" };
    const ll = s => [s.lng, s.lat];
    let best = null, near = null;
    const consider = (p, tp, i) => {
      if (tp <= t0) return;
      const dist = distM(here, p) * k, walk = dist / v * 60000;
      if (t0 + walk + buf > tp) return;
      const o = () => ({ ok: true, lngLat: p, time: new Date(tp), walkMin: Math.max(1, Math.round(walk / 60000)), dist, i, spare: Math.round((tp - t0 - walk) / 60000) });
      if (!best || tp < best.time.getTime() - 1000 || (Math.abs(tp - best.time.getTime()) <= 1000 && dist < best.dist)) best = o();
      if (!near || dist < near.dist - 1) near = o();
    };
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i], b = stops[i + 1], ta = at(a), tb = at(b);
      if (tb - ta > 6 * 36e5 && shortDate(new Date(ta)) !== shortDate(new Date(tb))) { consider(ll(a), tb, i); continue; }  // 過夜駐駕：停到隔天出發
      const dwell = Math.min(20 * 60000, (tb - ta) * 0.3);
      const leg = (legs && legs[i]) || [ll(a), ll(b)];
      const total = pathM(leg) || 1;
      let acc = 0;
      consider(leg[0], ta + dwell, i);   // 在這站停留到出發為止
      for (let j = 0; j < leg.length - 1; j++) {
        const p = leg[j], q = leg[j + 1], seg = distM(p, q), n = Math.max(1, Math.ceil(seg / 40));
        for (let s = 1; s <= n; s++) {
          const r = s / n, pt = [p[0] + (q[0] - p[0]) * r, p[1] + (q[1] - p[1]) * r];
          consider(pt, ta + dwell + ((acc + seg * r) / total) * (tb - ta - dwell), i);
        }
        acc += seg;
      }
    }
    consider(ll(last), at(last) + 30 * 60000, stops.length - 2);   // 回駕後還會在廟裡一陣子
    if (best && near && near.dist < best.dist * 0.7) best.near = near;   // 另一個選擇：走比較少路、但要等比較久
    return best || { ok: false, reason: "none" };
  }

  // ---- 安太歲：某一年的干支、值太歲（本命年）與沖太歲生肖，和各生肖的出生年（列 1～100 歲）----
  // 太歲年從立春／農曆新年算起；生日在國曆 1、2 月的人生肖要看農曆，所以只列年份當參考
  const STEM = "甲乙丙丁戊己庚辛壬癸", BRANCH = "子丑寅卯辰巳午未申酉戌亥", ZODIAC = "鼠牛虎兔龍蛇馬羊猴雞狗豬";
  function taisui(year) {
    const b = ((year - 4) % 12 + 12) % 12, c = (b + 6) % 12;
    const born = k => { const out = []; for (let y = year; y > year - 100; y--) if (((y - 4) % 12 + 12) % 12 === k) out.push(y); return out; };
    return { year, gz: STEM[((year - 4) % 10 + 10) % 10] + BRANCH[b], animal: ZODIAC[b], chong: ZODIAC[c], zhiYears: born(b), chongYears: born(c) };
  }
  // 現在該提醒哪一年的太歲：國曆 12 月起看明年；1～2 月農曆過年前也是看「即將到來」的那一年（＝今年國曆年）
  // 回傳 { year, season }，season=true 代表正值安太歲旺季（12 月到元宵）
  function taisuiYear(d) {
    d = d || now();
    const [y, m] = ymd(d), lp = lunarParts(d);
    if (m === 12) return { year: y + 1, season: true };
    if (m <= 2) return { year: y, season: lp.m === 12 || lp.m === 11 || (lp.m === 1 && !lp.leap && lp.day <= 15) };
    return { year: y, season: false };
  }

  // ---- 單一寺廟的完整資料（地址、電話…）：從 data/t/ 分檔抓（約 1/64），和 build-temple-shards.py 同算法 ----
  const shardCache = new Map();
  function templeShardNo(id) {
    let h = 2166136261;
    for (const c of String(id)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
    return ((h ^ (h >>> 15)) >>> 0) % 64;
  }
  async function templeInfo(id) {
    const k = templeShardNo(id);
    if (!shardCache.has(k)) shardCache.set(k, fetch("data/t/" + k + ".json").then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }));
    try {
      const S = await shardCache.get(k), row = S.rows.find(x => x[0] === String(id));
      if (!row) return null;
      const o = {}; S.fields.forEach((f, i) => (o[f] = row[i]));
      return o;
    } catch (e) { shardCache.delete(k); return null; }
  }

  // ---- 行事曆檔（.ics）：手機行事曆會自己提醒，網頁關掉也有效 ----
  // items: [{uid, start: Date, end?: Date, allDay?: bool, title, desc?, location?, url?, alarms?: [提前分鐘數]}]
  function ics(items, calName) {
    const f = d => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
    const day = d => { const t = new Date(d.toLocaleString("en-US", { timeZone: TZ })); return `${t.getFullYear()}${String(t.getMonth() + 1).padStart(2, "0")}${String(t.getDate()).padStart(2, "0")}`; };
    const e = s => String(s || "").replace(/[,;\\]/g, m => "\\" + m).replace(/\n/g, "\\n");
    const L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//temple-notice//TW", "CALSCALE:GREGORIAN"];
    if (calName) L.push("X-WR-CALNAME:" + e(calName));
    items.forEach(it => {
      L.push("BEGIN:VEVENT", `UID:${it.uid}@temple-notice`, `DTSTAMP:${f(new Date())}`);
      if (it.allDay) {
        const next = new Date(it.start.getTime() + 864e5);
        L.push(`DTSTART;VALUE=DATE:${day(it.start)}`, `DTEND;VALUE=DATE:${day(next)}`);
      } else {
        L.push(`DTSTART:${f(it.start)}`, `DTEND:${f(it.end || new Date(it.start.getTime() + 30 * 60000))}`);
      }
      L.push(`SUMMARY:${e(it.title)}`);
      if (it.desc) L.push(`DESCRIPTION:${e(it.desc)}`);
      if (it.location) L.push(`LOCATION:${e(it.location)}`);
      if (it.url) L.push(`URL:${it.url}`);
      (it.alarms || []).forEach(m => L.push("BEGIN:VALARM", `TRIGGER:-PT${m}M`, "ACTION:DISPLAY", `DESCRIPTION:${e(it.title)}`, "END:VALARM"));
      L.push("END:VEVENT");
    });
    L.push("END:VCALENDAR");
    return L.join("\r\n");
  }
  function download(text, filename, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: type || "text/calendar;charset=utf-8" }));
    a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  }
  function toast(msg) {
    const d = document.createElement("div");
    d.textContent = msg; d.className = "toast";
    document.body.appendChild(d); setTimeout(() => d.remove(), 3000);
  }

  // ---- 只存在這支手機裡的資料（不上傳、不需註冊）----
  const store = {
    get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } },
    set(k, v) { localStorage.setItem(k, JSON.stringify(v)); }
  };

  // 離線功能（https 或本機才會啟用）
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
  }
  function offlineBar() {
    let b = document.getElementById("offline-bar");
    if (navigator.onLine) { if (b) b.remove(); return; }
    if (b) return;
    b = document.createElement("div"); b.id = "offline-bar"; b.className = "offline-bar"; b.setAttribute("role", "status");
    const t = localStorage.getItem("lastOnlineData");
    b.textContent = "📵 目前沒有網路，顯示的是手機裡存的資料" + (t ? `（${t} 更新）` : "") + "，有訊號後會自動更新。";
    document.body.prepend(b);
  }
  window.addEventListener("online", () => { offlineBar(); if (document.body.dataset.reloadOnline) location.reload(); });
  window.addEventListener("offline", offlineBar);
  document.addEventListener("DOMContentLoaded", offlineBar);

  if (params.get("draft")) document.addEventListener("DOMContentLoaded", () => {
    const b = document.createElement("div"); b.className = "draft-bar";
    b.innerHTML = "📝 草稿預覽：只有這台裝置看得到，網址還不能分享。<a href=\"builder.html\">回去修改</a>";
    document.body.prepend(b);
  });

  window.T = { timeWindows, windowStatus, installHint, afterPaint, addRecent, matchQ, translateLinks, templeInfo, templeShardNo, passTimeAt, catchPoint, taisui, taisuiYear, store, ics, download, toast, godGroup, distM, distText, CFG, now, loadData, parseCSV, normTime, lunar, lunarParts, solarText, timeText, shortDate, ymd, relDays, eventStatus,
    routeLegs, routeLine, pathM, pointAlong, palanquinAt,
    baseUrl, eventUrl, shareUrl, seo, annSrc, lineShareUrl, navUrl, esc, initFontToggle, showLoadError, params };
})();

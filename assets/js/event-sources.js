/* 活動頁：公告新鮮度、相關官方來源、廟方臉書最新貼文
   廟方常常只在臉書發、區公所和警察分局也各自公告，這裡讓信眾知道「這頁多久沒更新」並一鍵看原文。 */
(function () {
  const start = () => run(window.__EV);
  if (window.__EV) start(); else window.addEventListener("ev-ready", start, { once: true });

  const KIND = { temple: "⛩️ 廟方", district: "🏛️ 區公所／鄉鎮公所", village: "🏘️ 里辦公處", police: "🚓 警察局／分局", gov: "🏢 縣市政府", news: "📰 新聞報導", other: "🔗 其他" };

  function ago(ms) {
    const m = Math.round(ms / 60000);
    if (m < 1) return "剛剛";
    if (m < 60) return `${m} 分鐘前`;
    const h = Math.round(m / 60);
    if (h < 48) return `${h} 小時前`;
    return `${Math.round(h / 24)} 天前`;
  }

  // 所有來源：活動資料的 sources ＋ 廟方臉書 ＋ 交管公告的原始連結（重複的只留一個）
  function allSources(ev) {
    const out = [], seen = new Set();
    const add = (kind, name, url) => {
      if (!url || seen.has(url)) return; seen.add(url);
      out.push({ kind: KIND[kind] ? kind : "other", name: name || "", url });
    };
    if (ev.temple && ev.temple.facebook) add("temple", ev.temple.name + " 臉書粉專", ev.temple.facebook);
    (ev.sources || []).forEach(s => add(s.kind, s.name, s.url));
    (ev.traffic || []).forEach(t => t.source && t.source.url && add("police", t.source.title || "交通管制原始公告", t.source.url));
    return out;
  }

  function run(C) {
    const { ev } = C;
    const now = T.now();
    const st = T.eventStatus(ev);
    const fb = ev.temple && ev.temple.facebook;
    const sources = allSources(ev);

    // ---------- 1. 公告新鮮度 ----------
    const times = (ev.announcements || []).map(a => new Date(a.time)).filter(d => !isNaN(d) && d <= now);
    if (ev.updatedAt) times.push(new Date(ev.updatedAt));
    const last = times.length ? new Date(Math.max(...times)) : null;
    const startsIn = (new Date(ev.start) - now) / 864e5;
    const relevant = st.key === "live" || (st.key === "soon" && startsIn <= 7);
    const limitH = st.key === "live" ? 3 : 24;
    const stale = relevant && (!last || (now - last) / 36e5 > limitH);
    if (st.key !== "done" && (last || fb)) {
      const box = document.createElement("div");
      box.className = "fresh" + (stale ? " stale" : "");
      box.setAttribute("role", "status");
      box.innerHTML = `${last ? `🕒 這頁的公告最後更新：<b>${ago(now - last)}</b>（${T.shortDate(last)} ${T.timeText(last)}）` : "🕒 這頁還沒有發過公告"}
        ${stale ? `<br>⚠️ 可能不是最新的。${fb ? "廟方有時只在臉書發消息，" : ""}出門前請再看一下官方來源。` : ""}
        ${fb ? `<br><a href="${T.esc(fb)}" target="_blank" rel="noopener">👉 看廟方臉書最新消息</a>` : ""}
        ${sources.length > (fb ? 1 : 0) ? `　<a href="#ex-sources">📌 所有官方來源</a>` : ""}`;
      const hero = document.querySelector(".hero");
      if (hero) hero.after(box);
    }

    // ---------- 2. 相關官方來源 ----------
    const sbox = document.getElementById("ex-sources") || (() => {
      const d = document.createElement("div"); d.id = "ex-sources";
      const ref = document.querySelector(".qr-box") || document.getElementById("app").lastElementChild;
      ref.before(d); return d;
    })();
    if (sources.length) {
      sbox.innerHTML = `<section class="card">
        <h2>📌 相關官方來源</h2>
        <p class="muted">廟方、公所、警察分局有時只在自己的網站或臉書公告。這頁跟它們不一樣時，<b>以官方公告為準</b>；交通管制一律以警方公告為準。</p>
        <ul class="src-list">${sources.map(s => `<li><span class="src-kind">${KIND[s.kind]}</span>
          <a href="${T.esc(s.url)}" target="_blank" rel="noopener">${T.esc(s.name || s.url)} ›</a></li>`).join("")}</ul>
      </section>`;
    }

    // ---------- 3. 廟方臉書最新貼文（按了才載入） ----------
    if (fb && /facebook\.com\//.test(fb)) {
      const fbox = document.createElement("section");
      fbox.className = "card";
      fbox.innerHTML = `<h2>📘 廟方臉書最新貼文</h2>
        <p class="muted">直接在這裡看廟方粉專的最新貼文。按下去才會連到臉書（臉書可能會記錄瀏覽），沒按就不會。</p>
        <button class="btn ghost" id="fb-load" style="width:100%">📘 載入廟方臉書貼文</button>
        <div id="fb-frame"></div>`;
      sbox.after(fbox);
      fbox.querySelector("#fb-load").onclick = e => {
        const w = Math.max(180, Math.min(500, Math.floor(fbox.clientWidth - 32)));
        const src = "https://www.facebook.com/plugins/page.php?href=" + encodeURIComponent(fb) +
          `&tabs=timeline&width=${w}&height=640&small_header=true&adapt_container_width=true&hide_cover=true&show_facepile=false`;
        document.getElementById("fb-frame").innerHTML = `<iframe title="廟方臉書貼文" src="${src}" width="${w}" height="640" style="border:none;overflow:hidden;max-width:100%" scrolling="no" frameborder="0" allow="encrypted-media" loading="lazy"></iframe>
          <p class="muted" style="font-size:.85rem">看不到貼文？可能是粉專設定不公開或瀏覽器擋了臉書，<a href="${T.esc(fb)}" target="_blank" rel="noopener">直接開臉書看</a>。</p>`;
        e.target.remove();
      };
    }
  }
})();

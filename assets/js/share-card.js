/* 📱 LINE／臉書圖卡：在手機上直接畫成 PNG（正方形 1080×1080、限時動態 1080×1920），不經過伺服器 */
window.ShareCard = (function () {
  const FONT = `"Noto Sans TC", "PingFang TC", "Microsoft JhengHei", "Heiti TC", sans-serif`;
  // 中文逐字換行（英數字整段不拆）
  function wrap(ctx, text, maxW, maxLines) {
    const tokens = String(text || "").match(/[A-Za-z0-9.:/'’-]+|\s+|./gu) || [];
    const lines = []; let cur = "";
    for (const t of tokens) {
      if (ctx.measureText(cur + t).width > maxW && cur.trim()) { lines.push(cur.trim()); cur = t.trim() ? t : ""; }
      else cur += t;
    }
    if (cur.trim()) lines.push(cur.trim());
    if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] = lines[maxLines - 1].replace(/.$/u, "…"); }
    return lines;
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function draw(ev, url, story) {
    const W = 1080, H = story ? 1920 : 1080, M = 48, P = story ? 90 : 70;
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const ctx = c.getContext("2d");
    const brand = (ev.theme && ev.theme.color) || "#b3261e";
    ctx.fillStyle = brand; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#fffaf3"; roundRect(ctx, M, M, W - 2 * M, H - 2 * M, 36); ctx.fill();
    ctx.textBaseline = "top"; ctx.textAlign = "center";
    const cx = W / 2, inner = W - 2 * M - 2 * P;
    let y = M + (story ? 130 : 60);
    const s0 = new Date(ev.start), e0 = new Date(ev.end), multi = T.shortDate(s0) !== T.shortDate(e0);
    ctx.fillStyle = "#6b5a4a"; ctx.font = `600 ${story ? 50 : 40}px ${FONT}`;
    ctx.fillText((ev.temple && ev.temple.name) || "", cx, y, inner); y += story ? 90 : 66;
    // 標題：字級從大到小試，盡量兩行內、最後一行不要只剩一兩個字
    let fs = story ? 96 : 76, lines;
    for (; fs >= (story ? 60 : 52); fs -= 4) {
      ctx.font = `900 ${fs}px ${FONT}`;
      lines = wrap(ctx, ev.title, inner, 3);
      if (lines.length <= 2 && (lines.length === 1 || [...lines[lines.length - 1]].length > 2)) break;
    }
    ctx.fillStyle = brand; ctx.font = `900 ${fs}px ${FONT}`;
    lines = wrap(ctx, ev.title, inner, story ? 3 : 2);
    for (const line of lines) { ctx.fillText(line, cx, y, inner); y += Math.round(fs * 1.25); }
    y += story ? 30 : 10;
    ctx.fillStyle = "#2b2118"; ctx.font = `800 ${story ? 60 : 48}px ${FONT}`;
    ctx.fillText(T.solarText(s0) + (multi ? " ～ " + T.shortDate(e0) : ""), cx, y, inner); y += story ? 84 : 64;
    ctx.fillStyle = "#6b5a4a"; ctx.font = `500 ${story ? 46 : 38}px ${FONT}`;
    ctx.fillText(T.lunar(s0).text + "　" + T.timeText(s0) + " 起駕", cx, y, inner); y += story ? 70 : 54;
    const first = (ev.stops || [])[0];
    if (first && story) { ctx.fillText("📍 " + first.name, cx, y, inner); y += 70; }
    // QR
    const qr = qrcode(0, "M"); qr.addData(url); qr.make();
    const n = qr.getModuleCount(), size = story ? 600 : 400, cell = Math.floor(size / (n + 4)), qs = cell * (n + 4);
    const capH = story ? 48 : 36, gapQ = story ? 34 : 20, bottom = H - M - (story ? 80 : 40);
    const qy = Math.round(y + Math.max(story ? 40 : 24, (bottom - y - qs - gapQ - capH) / 2));   // 剩下的空間裡置中
    const qx = cx - qs / 2;
    ctx.fillStyle = "#fff"; ctx.fillRect(qx, qy, qs, qs);
    ctx.fillStyle = "#000";
    for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (qr.isDark(r, k)) ctx.fillRect(qx + (k + 2) * cell, qy + (r + 2) * cell, cell, cell);
    ctx.fillStyle = "#2b2118"; ctx.font = `800 ${story ? 48 : 36}px ${FONT}`;
    ctx.fillText(ev.venue ? "📱 掃描看節目表・交管・最新公告" : "📱 掃描看神轎在哪・交管・最新公告", cx, qy + qs + gapQ, inner);
    ctx.fillStyle = "#fff"; ctx.font = `700 ${story ? 36 : 28}px ${FONT}`;
    ctx.fillText("廟會通" + (ev.demo ? "（範例）" : ""), cx, H - M + (M - (story ? 36 : 28)) / 2, inner);
    return c;
  }
  // 👣 足跡圖卡：參拜幾間、幾個縣市、拿到的徽章、足跡點點地圖、最近去過的廟
  function drawFootprints(d) {
    const W = 1080, H = 1080, M = 48;
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const ctx = c.getContext("2d"), brand = "#b3261e";
    ctx.fillStyle = brand; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#fffaf3"; roundRect(ctx, M, M, W - 2 * M, H - 2 * M, 36); ctx.fill();
    ctx.textBaseline = "top"; ctx.textAlign = "center";
    ctx.fillStyle = "#6b5a4a"; ctx.font = `600 40px ${FONT}`; ctx.fillText("我的參拜足跡", W / 2, 96);
    ctx.fillStyle = brand; ctx.font = `900 112px ${FONT}`; ctx.fillText(`👣 ${d.n} 間廟`, W / 2, 150);
    ctx.fillStyle = "#2b2118"; ctx.font = `700 44px ${FONT}`; ctx.fillText(`走過 ${d.counties} 個縣市`, W / 2, 285);
    // 徽章
    const got = d.medals.slice(-5);
    if (got.length) {
      const bw = 168, gap = 14, x0 = W / 2 - (got.length * bw + (got.length - 1) * gap) / 2;
      got.forEach((m, i) => {
        const x = x0 + i * (bw + gap);
        ctx.fillStyle = "#fff1d6"; roundRect(ctx, x, 360, bw, 120, 18); ctx.fill();
        ctx.fillStyle = "#2b2118"; ctx.font = `48px ${FONT}`; ctx.fillText(m.ic, x + bw / 2, 372);
        ctx.font = `600 26px ${FONT}`; ctx.fillText(m.t, x + bw / 2, 436, bw - 12);
      });
    }
    // 點點地圖（台灣本島＋離島範圍）
    const mx = 110, my = 520, mw = 330, mh = 440;
    ctx.fillStyle = "#f3e6d8"; roundRect(ctx, mx, my, mw, mh, 24); ctx.fill();
    const L = { w: 119.2, e: 122.1, s: 21.85, n: 25.35 };
    const k = Math.min(mw / (L.e - L.w), mh / (L.n - L.s)) * 0.92;
    const ox = mx + (mw - (L.e - L.w) * k) / 2, oy = my + (mh - (L.n - L.s) * k) / 2;
    // 粗略的台灣本島輪廓（示意用）＋澎湖
    const TW = [[121.51,25.30],[121.92,25.13],[122.0,25.01],[121.85,24.85],[121.83,24.55],[121.68,24.25],[121.62,23.98],[121.52,23.6],[121.40,23.2],[121.17,22.8],[120.98,22.5],[120.88,22.3],[120.84,21.9],[120.70,21.95],[120.62,22.28],[120.45,22.47],[120.30,22.6],[120.17,22.95],[120.10,23.15],[120.15,23.45],[120.20,23.7],[120.32,23.95],[120.43,24.15],[120.57,24.4],[120.75,24.7],[120.92,24.92],[121.05,25.05],[121.25,25.12],[121.40,25.18]];
    const P = ([lng, lat]) => [ox + (lng - L.w) * k, oy + (L.n - lat) * k];
    ctx.fillStyle = "#e6d2bc"; ctx.beginPath(); TW.forEach((q, i) => { const [x, y] = P(q); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.closePath(); ctx.fill();
    [[119.6, 23.57, 0.09], [119.55, 23.35, 0.05]].forEach(([lng, lat, r]) => { const [x, y] = P([lng, lat]); ctx.beginPath(); ctx.arc(x, y, r * k, 0, 7); ctx.fill(); });
    ctx.fillStyle = brand;
    d.pts.forEach(([lng, lat]) => {
      if (lng < L.w || lng > L.e || lat < L.s || lat > L.n) return;
      ctx.beginPath(); ctx.arc(ox + (lng - L.w) * k, oy + (L.n - lat) * k, 9, 0, 7); ctx.fill();
    });
    ctx.fillStyle = "#6b5a4a"; ctx.font = `500 24px ${FONT}`; ctx.fillText("足跡地圖", mx + mw / 2, my + mh - 40);
    // 最近參拜
    ctx.textAlign = "left"; ctx.fillStyle = "#2b2118"; ctx.font = `800 34px ${FONT}`;
    ctx.fillText("最近參拜", 480, 530);
    ctx.font = `500 32px ${FONT}`; ctx.fillStyle = "#4a3b2e";
    d.recent.slice(0, 5).forEach((nm, i) => ctx.fillText("・" + nm, 480, 584 + i * 50, 470));
    // QR
    const qr = qrcode(0, "M"); qr.addData(d.url); qr.make();
    const n = qr.getModuleCount(), cell = Math.floor(170 / (n + 2)), qs = cell * (n + 2), qx = W - M - 60 - qs, qy = H - M - 50 - qs;
    ctx.fillStyle = "#fff"; ctx.fillRect(qx, qy, qs, qs); ctx.fillStyle = "#000";
    for (let r = 0; r < n; r++) for (let j = 0; j < n; j++) if (qr.isDark(r, j)) ctx.fillRect(qx + (j + 1) * cell, qy + (r + 1) * cell, cell, cell);
    ctx.fillStyle = "#2b2118"; ctx.font = `700 30px ${FONT}`; ctx.textAlign = "right";
    ctx.fillText("一起來集廟章 🙏", qx - 24, qy + qs / 2 - 34);
    ctx.fillStyle = "#6b5a4a"; ctx.font = `500 26px ${FONT}`; ctx.fillText("掃描打開「廟會通」", qx - 24, qy + qs / 2 + 8);
    ctx.textAlign = "center"; ctx.fillStyle = "#fff"; ctx.font = `700 28px ${FONT}`; ctx.fillText("廟會通", W / 2, H - M + 10);
    return c;
  }
  async function saveFootprints(d) {
    const b = await blob(drawFootprints(d));
    const file = new File([b], "my-footprints.png", { type: "image/png" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], text: d.text }); return; } catch (e) { if (e && e.name === "AbortError") return; }
    }
    const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "my-footprints.png";
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }
  const blob = c => new Promise(r => c.toBlob(r, "image/png"));
  async function save(ev, url, story) {
    const b = await blob(draw(ev, url, story));
    const a = document.createElement("a"); a.href = URL.createObjectURL(b);
    a.download = `${ev.id}-${story ? "story" : "card"}.png`; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }
  async function share(ev, url) {
    const b = await blob(draw(ev, url, false));
    const file = new File([b], `${ev.id}-card.png`, { type: "image/png" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: ev.title, text: `${ev.title} ${url}` }); return true; } catch (e) { return e && e.name === "AbortError"; }
    }
    return false;
  }
  return { draw, save, share, drawFootprints, saveFootprints };
})();

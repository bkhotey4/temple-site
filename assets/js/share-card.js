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
    ctx.fillText("📱 掃描看神轎在哪・交管・最新公告", cx, qy + qs + gapQ, inner);
    ctx.fillStyle = "#fff"; ctx.font = `700 ${story ? 36 : 28}px ${FONT}`;
    ctx.fillText("廟會通" + (ev.demo ? "（範例）" : ""), cx, H - M + (M - (story ? 36 : 28)) / 2, inner);
    return c;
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
  return { draw, save, share };
})();

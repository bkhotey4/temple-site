/* 🖨️ 工作人員行程表：一張 A4 紙本，時間大字、各段距離與步行時間、設施、交通管制、緊急聯絡 */
(async function () {
  const box = document.getElementById("sheet");
  let data;
  try { data = await T.loadData(); } catch (e) { T.showLoadError(box, e); return; }
  const ev = data.events.find(x => x.id === T.params.get("id"));
  if (!ev) { box.innerHTML = `<h1>找不到這個活動</h1><p><a href="index.html">回全台地圖</a></p>`; return; }
  document.title = ev.title + "｜工作人員行程表";
  const stops = (ev.stops || []).filter(s => s.lat != null && s.lng != null);
  const legs = T.routeLegs(ev);
  const s0 = new Date(ev.start), e0 = new Date(ev.end);
  const multi = T.shortDate(s0) !== T.shortDate(e0);
  // 定點活動（煙火、晚會）沒有移動：不寫距離，類型改「開場／節目／散場」
  const V = !!ev.venue;
  const TYPE = V ? { start: "開場", stop: "節目", rest: "休息", end: "散場" } : { start: "起駕", stop: "停駕", rest: "午休／用餐", end: "回駕" };
  const POI = { food: "🍱 供餐", toilet: "🚻 廁所", parking: "🅿️ 停車", firstaid: "⛑️ 醫護" };
  const mins = m => (m >= 60 ? `${Math.floor(m / 60)} 小時${m % 60 ? " " + (m % 60) + " 分" : ""}` : `${m} 分`);
  const url = T.eventUrl(ev);
  const qr = qrcode(0, "M"); qr.addData(url); qr.make();

  let lastDay = "", totalM = 0;
  const rows = stops.map((s, i) => {
    const t = new Date(s.eta), day = T.shortDate(t);
    let head = "";
    if (multi && day !== lastDay) head = `<tr class="day"><td colspan="6">📅 ${T.solarText(t)}　${T.esc(T.lunar(t).text)}</td></tr>`;
    lastDay = day;
    let legInfo = "";
    if (i > 0) {
      const m = T.pathM(legs[i - 1] || []), gap = Math.round((t - new Date(stops[i - 1].eta)) / 60000);
      totalM += m;
      legInfo = V ? (gap > 0 && gap < 6 * 60 ? `<div class="sub">距上一個節目 ${mins(gap)}</div>` : "")
        : `<div class="sub">上一站過來約 ${T.distText(m)}${gap > 0 && gap < 6 * 60 ? `，預留 ${mins(gap)}` : ""}</div>`;
    }
    const notes = [s.note, s.join ? "🙋 隨香會合點" + (s.joinNote ? "：" + s.joinNote : "") : ""].filter(Boolean).map(T.esc).join("<br>");
    return head + `<tr><td class="n">${i + 1}</td><td class="t">${T.timeText(t)}</td>
      <td><b>${T.esc(s.name)}</b>${legInfo}</td><td>${TYPE[s.type] || ""}</td><td>${notes}</td><td class="ok"></td></tr>`;
  }).join("");

  const pois = ev.pois || [], traffic = ev.traffic || [];
  box.innerHTML = `
    <header class="head"><div>
      <div class="muted">${T.esc(ev.temple && ev.temple.name || "")}　工作人員行程表</div>
      <h1>${T.esc(ev.title)}</h1>
      <div><b>${T.solarText(s0)}${multi ? " ～ " + T.shortDate(e0) : ""}</b>　${T.esc(T.lunar(s0).text)}</div>
      <div class="sub muted">${V ? `共 ${stops.length} 個節目` : `全程約 ${T.distText(totalM || 0)}，共 ${stops.length} 站`}${ev.temple && ev.temple.phone ? `　廟方電話：${T.esc(ev.temple.phone)}` : ""}</div>
    </div>
    <div class="qr"><img src="${qr.createDataURL(4, 1)}" alt="活動頁 QR code">${V ? "信眾問節目時間就給他掃" : "信眾問路線就給他掃"}</div></header>
    <table class="st"><thead><tr><th>#</th><th>預計</th><th>${V ? "節目" : "地點"}</th><th>類型</th><th>備註</th><th>${V ? "實際開始" : "實際到達"}</th></tr></thead><tbody>${rows}</tbody></table>
    ${pois.length ? `<h2>📍 沿途設施</h2><ul>${pois.map(p => `<li>${POI[p.type] || ""}　<b>${T.esc(p.name)}</b>${p.note ? "　" + T.esc(p.note) : ""}</li>`).join("")}</ul>` : ""}
    ${traffic.length ? `<h2>🚧 交通管制</h2><ul>${traffic.map(x => `<li><b>${T.esc(x.road)}</b>　${T.esc(x.time || "")}${x.detour ? `<br><span class="sub">改道：${T.esc(x.detour)}</span>` : ""}</li>`).join("")}</ul>` : ""}
    <h2>☎️ 緊急聯絡</h2>
    <ul><li>報案 110　救護 119</li>${ev.temple && ev.temple.phone ? `<li>${T.esc(ev.temple.name)}：${T.esc(ev.temple.phone)}</li>` : ""}<li>現場負責人：＿＿＿＿＿＿＿＿　手機：＿＿＿＿＿＿＿＿</li></ul>
    <p class="sub muted" style="margin-top:14px">時間依活動資料預估；當天有延後，請以群組通知和活動頁公告為準。印出時間：${T.solarText(new Date())} ${T.timeText(new Date())}</p>`;
})();

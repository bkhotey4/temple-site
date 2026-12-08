// 活動當天天氣：活動前 7 天起，顯示遶境時段（廟的位置）的降雨機率、溫度、紫外線與建議
// 資料來源：Open-Meteo 免費預報（不需金鑰）；僅供參考，以中央氣象署為準
(function () {
  const start = () => run(window.__EV);
  if (window.__EV) start(); else window.addEventListener("ev-ready", start, { once: true });

  const WX = [[0, "☀️", "晴"], [2, "⛅", "多雲"], [3, "☁️", "陰"], [48, "🌫️", "有霧"], [57, "🌦️", "毛毛雨"],
    [67, "🌧️", "下雨"], [77, "🌨️", "雪"], [82, "🌧️", "陣雨"], [86, "🌨️", "陣雪"], [99, "⛈️", "雷雨"]];
  const wx = c => WX.find(w => c <= w[0]) || WX[WX.length - 1];

  async function forecast(lat, lng) {
    const key = "wx:" + lat.toFixed(2) + "," + lng.toFixed(2);
    try { const c = JSON.parse(sessionStorage.getItem(key) || "null"); if (c && Date.now() - c.at < 3600e3) return c.data; } catch (e) {}
    const u = "https://api.open-meteo.com/v1/forecast?latitude=" + lat + "&longitude=" + lng +
      "&hourly=temperature_2m,precipitation_probability,weather_code,uv_index&timezone=Asia%2FTaipei&forecast_days=8";
    const r = await Promise.race([fetch(u), new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 6000))]);
    if (!r.ok) throw new Error(r.status);
    const data = await r.json();
    try { sessionStorage.setItem(key, JSON.stringify({ at: Date.now(), data })); } catch (e) {}
    return data;
  }

  const ymd = d => T.ymd(d).map((n, i) => String(n).padStart(i ? 2 : 4, "0")).join("-");

  // 把活動時段切成每天一段（台北時間），回傳 [{ day:"2027-02-20", from, to }]
  function daySpans(s, e) {
    const out = [];
    const last = ymd(e);
    for (let d = new Date(ymd(s) + "T12:00:00+08:00"); ymd(d) <= last; d = new Date(d.getTime() + 86400e3)) {
      const day = ymd(d);
      out.push({ day, from: day === ymd(s) ? s : new Date(day + "T06:00:00+08:00"), to: day === last ? e : new Date(day + "T22:00:00+08:00") });
    }
    return out;
  }

  function run(C) {
    const { ev } = C;
    const box = document.getElementById("ex-weather");
    if (!box || ev.status || !ev.temple || ev.temple.lat == null) return;
    const s = new Date(ev.start), e = new Date(ev.end), t = T.now();
    if (e < t || s - t > 7 * 86400e3) return;            // 已結束或 7 天以上：不顯示
    if (T.params.get("now")) {                             // 模擬時間時沒有真實預報可看
      box.innerHTML = `<section class="card"><h2>🌤️ 活動當天天氣</h2><p class="muted">（模擬時間示範中，真正使用時會在活動前 7 天起顯示遶境時段的降雨機率與溫度）</p></section>`;
      return;
    }
    forecast(ev.temple.lat, ev.temple.lng).then(data => {
      const h = data.hourly; if (!h || !h.time) return;
      const rows = daySpans(s, e).map(sp => {
        const idx = h.time.map((x, i) => [new Date(x + ":00+08:00"), i])
          .filter(([d]) => d >= new Date(sp.from.getTime() - 3600e3) && d <= sp.to && d >= new Date(t.getTime() - 3600e3)).map(([, i]) => i);
        if (!idx.length) return null;
        const pick = k => idx.map(i => h[k][i]).filter(v => v != null);
        const temps = pick("temperature_2m"), rain = pick("precipitation_probability"), uv = pick("uv_index"), codes = pick("weather_code");
        if (!temps.length) return null;
        return { day: sp.day, tmin: Math.round(Math.min(...temps)), tmax: Math.round(Math.max(...temps)),
          rain: rain.length ? Math.max(...rain) : null, uv: uv.length ? Math.max(...uv) : null, code: codes.length ? Math.max(...codes) : 0 };
      }).filter(Boolean);
      if (!rows.length) return;
      const tips = new Set();
      rows.forEach(r => {
        if (r.rain != null && r.rain >= 50) tips.add("🧥 可能下雨：帶輕便雨衣比撐傘好（人多撐傘容易戳到人、擋到別人看神轎）");
        else if (r.rain != null && r.rain >= 30) tips.add("☂️ 有機會下雨，包包放一件輕便雨衣");
        if (r.tmax >= 30 || (r.uv != null && r.uv >= 8)) tips.add("🧴 日曬強：戴帽子、擦防曬，水要喝夠，長輩小孩注意中暑");
        if (r.tmin <= 15) tips.add("🧣 早晚偏涼，多帶一件外套");
      });
      box.innerHTML = `<section class="card weather">
        <h2>🌤️ 活動當天天氣</h2>
        <div class="wx-rows">${rows.map(r => { const w = wx(r.code); return `<div class="wx-row">
          <b>${T.shortDate(new Date(r.day + "T12:00:00+08:00"))}</b>
          <span class="wx-ico" title="${w[2]}">${w[1]}</span><span>${w[2]}</span>
          <span>🌡️ ${r.tmin === r.tmax ? r.tmin : r.tmin + "–" + r.tmax}°C</span>
          ${r.rain != null ? `<span>💧 降雨 ${r.rain}%</span>` : ""}
          ${r.uv != null && r.uv >= 6 ? `<span>🔆 紫外線 ${Math.round(r.uv)}</span>` : ""}
        </div>`; }).join("")}</div>
        ${tips.size ? `<ul class="wx-tips">${[...tips].map(x => `<li>${x}</li>`).join("")}</ul>` : ""}
        <p class="muted small">遶境時段、廟附近的預報，資料來自 <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>，僅供參考；請以<a href="https://www.cwa.gov.tw/" target="_blank" rel="noopener">中央氣象署</a>為準。</p>
      </section>`;
    }).catch(err => console.warn("天氣預報讀取失敗", err));
  }
})();

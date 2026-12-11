/* 地圖共用：MapLibre + OpenFreeMap 底圖 + 免費地形（台灣山脈 3D） */
(function () {
  const TAIWAN = { center: [120.95, 23.65], zoom: 6.6 };
  const TW_BOUNDS = [[119.3, 21.85], [122.05, 25.35]];  // 台灣本島＋澎湖
  const TW_ALL = [[118.15, 21.85], [122.05, 26.4]];      // 再加上金門、馬祖
  const ISLANDS = [[118.15, 23.2], [120.1, 26.4]];       // 金門、馬祖、澎湖
  // 螢幕夠寬就連金門馬祖一起看；手機直式畫面太窄，金馬另外用「離島」按鈕
  const twBounds = () => (window.innerWidth >= 700 ? TW_ALL : TW_BOUNDS);

  // 地圖程式庫很大（約 800 KB），只有真的要看地圖時才載入
  let libP = null;
  function loadLib() {
    if (window.maplibregl) return Promise.resolve();
    return libP || (libP = new Promise((ok, no) => {
      if (!document.querySelector('link[href*="maplibre-gl.css"]')) {
        const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "assets/vendor/maplibre-gl.css"; document.head.append(l);
      }
      const sc = document.createElement("script"); sc.src = "assets/vendor/maplibre-gl.js";
      sc.onload = () => ok(); sc.onerror = () => { libP = null; no(new Error("maplibre")); }; document.head.append(sc);
    }));
  }
  // 元素快捲到畫面裡（預設前 200px）才 resolve
  function whenVisible(el, margin) {
    return new Promise(r => {
      if (!el || !("IntersectionObserver" in window)) return r();
      const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); r(); } }, { rootMargin: margin || "200px" });
      io.observe(el);
    });
  }

  function createMap(container, opts) {
    opts = opts || {};
    const map = new maplibregl.Map({
      container,
      style: T.CFG.mapStyle,
      center: opts.center || TAIWAN.center,
      zoom: opts.zoom || TAIWAN.zoom,
      bounds: opts.bounds,
      fitBoundsOptions: { padding: 20 },
      pitch: opts.pitch == null ? 50 : opts.pitch,
      bearing: opts.bearing == null ? -15 : opts.bearing,
      maxPitch: 75,
      attributionControl: { compact: true },
      cooperativeGestures: false
    });
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
    map.addControl(new maplibregl.GeolocateControl({ trackUserLocation: false }), "top-right");

    map.on("load", () => {
      // 免費地形資料（Terrarium 格式），讓中央山脈立體起來
      try {
        const dem = {
          type: "raster-dem",
          tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"],
          encoding: "terrarium", tileSize: 256, maxzoom: 12,
          attribution: "Terrain: Mapzen/AWS"
        };
        map.addSource("dem", dem);
        map.addSource("dem-shade", Object.assign({}, dem, { attribution: "" }));
        map.addLayer({
          id: "hillshade", type: "hillshade", source: "dem-shade",
          paint: { "hillshade-exaggeration": 0.35, "hillshade-shadow-color": "#5a4636" }
        }, firstSymbolLayer(map));
        if (opts.terrain !== false) map.setTerrain({ source: "dem", exaggeration: 1.4 });
      } catch (e) { console.warn("地形載入失敗", e); }
    });
    // 底圖太久沒出來（網路慢或被擋）時提示使用者
    const slow = setTimeout(() => {
      if (map.loaded()) return;
      const n = document.createElement("div");
      n.className = "map-notice";
      n.textContent = "地圖載入中，網路較慢請稍候…";
      map.getContainer().appendChild(n);
      map.once("load", () => n.remove());
    }, 8000);
    map.once("load", () => clearTimeout(slow));
    return map;
  }

  function firstSymbolLayer(map) {
    const l = map.getStyle().layers.find(l => l.type === "symbol");
    return l && l.id;
  }

  // 樣式一準備好就執行（不等所有圖磚下載完）
  function onStyle(map, fn) {
    let done = false;
    const tryIt = () => { if (done) return true; try { fn(); done = true; } catch (e) { if (!/style is not done loading/i.test(e.message)) { console.error(e); done = true; } } return done; };
    if (!tryIt()) { const iv = setInterval(() => { if (tryIt()) clearInterval(iv); }, 300); }
  }

  function topView(map) { map.easeTo({ pitch: 0, bearing: 0, duration: 900 }); }
  function tiltView(map) { map.easeTo({ pitch: 60, bearing: -20, duration: 900 }); }
  function taiwanView(map) { map.fitBounds(twBounds(), { padding: 20, pitch: 30, bearing: 0, duration: 1500 }); }
  function islandsView(map) { map.fitBounds(ISLANDS, { padding: 20, pitch: 0, bearing: 0, duration: 1500 }); }

  function fitPoints(map, coords, opts) {
    if (!coords.length) return;
    const b = coords.reduce((b, c) => b.extend(c), new maplibregl.LngLatBounds(coords[0], coords[0]));
    map.fitBounds(b, Object.assign({ padding: 60, maxZoom: 15.5, pitch: 50, bearing: -15, duration: 0 }, opts));
  }

  // 標籤避讓：很多活動擠在一起時，重疊的標籤縮成小圓點（只留圖示），點一下照樣跳出說明。
  // pri 越小越重要（進行中的真實活動最先放），每次移動、縮放後重新排。
  function addLabel(map, marker, pri) {
    const L = map.__labels || (map.__labels = []);
    const el = marker.getElement();
    el.style.zIndex = String(Math.max(1, 100 - pri));
    if (!el.title) el.title = el.dataset.full || el.textContent;
    L.push({ el, pri });
    if (!map.__lblRun) {
      let raf = 0;
      map.__lblRun = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => {
        const placed = [];
        const items = map.__labels.slice().sort((a, b) => a.pri - b.pri);
        for (const x of items) {
          x.el.classList.remove("mk-dot");
          if (x.el.style.display === "none") continue;
          let r = x.el.getBoundingClientRect();
          if (!r.width) continue;
          if (placed.some(p => r.left < p.right + 2 && r.right > p.left - 2 && r.top < p.bottom + 2 && r.bottom > p.top - 2)) {
            x.el.classList.add("mk-dot"); r = x.el.getBoundingClientRect();
          }
          placed.push(r);
        }
      }); };
      map.on("moveend", map.__lblRun); map.on("load", map.__lblRun); map.on("resize", map.__lblRun);
    }
    map.__lblRun();
  }
  // 標籤元素：圖示 + 文字（縮成圓點時只留圖示）
  function labelEl(cls, icon, text) {
    const el = document.createElement("div"); el.className = cls;
    el.dataset.full = icon + " " + text;
    el.innerHTML = `<span class="mk-ic">${icon}</span><span class="mk-tx"> ${T.esc(text)}</span>`;
    return el;
  }

  window.MapUtil = { addLabel, labelEl, loadLib, whenVisible, createMap, topView, tiltView, taiwanView, islandsView, fitPoints, onStyle, TAIWAN, TW_BOUNDS, TW_ALL, twBounds };
})();

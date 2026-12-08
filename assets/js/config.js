// 網站設定：之後換廟、換網址只要改這裡
window.SITE_CONFIG = {
  siteName: "廟會通｜宮廟活動公告",
  // 正式上線後的網址（GitHub Pages / Cloudflare Pages），用於分享連結與 QR
  // 留空 = 自動使用目前網址
  publicBaseUrl: "https://bkhotey4.github.io/temple-site",
  // 地圖底圖（OpenFreeMap，免費、免金鑰，支援 3D 建物）
  mapStyle: "https://tiles.openfreemap.org/styles/liberty",
  // Google 試算表「發布到網路」的 CSV 網址（選填）
  // 欄位：event_id, time, level, text, delay_minutes
  // 有填就會在頁面開啟時讀取最新公告；沒填就只用 data/announcements.json
  liveAnnouncementsCsv: "",
  // 廟方聯絡你的方式（LINE 官方帳號或表單網址）。有填才會在寺廟頁顯示「免費試做活動頁」按鈕
  contactUrl: "",
  // 「資料有誤／漏掉的廟」回報表單（例如 Google 表單網址）。沒填就用 contactUrl；兩個都沒填就不顯示
  reportUrl: ""
};

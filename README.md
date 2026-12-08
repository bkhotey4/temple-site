# 廟會通｜宮廟活動公告網頁

手機優先的靜態網站：全台 3D 廟會地圖、活動時間表（農曆＋國曆）、路線與停駕點、交通管制、即時公告列、LINE 分享、QR 海報。
不需要後端、不需要資料庫，可以免費放在 GitHub Pages 或 Cloudflare Pages。

> 目前 `data/events.json` 裡的 4 個活動都是**示範資料**（廟名都加了「範例」），不是任何宮廟的正式公告。

## 在自己電腦上看

1. 雙擊 **`start.bat`**（需要已安裝 Python 或 Node.js）。
2. 瀏覽器會自動打開 <http://localhost:8080/>。
3. 想看「遶境當天」的樣子，打開：
   `http://localhost:8080/event.html?id=annan-lantern-2027&now=2027-02-20T10:15`
   （`now=` 可以模擬任何時間，向廟方展示時很好用）

> 直接雙擊 `index.html` 不行，因為瀏覽器不允許 `file://` 讀取資料檔。

## 資料夾結構

```
index.html            首頁：全台地圖＋活動列表
event.html?id=xxx     單一活動頁
poster.html?id=xxx    A4 QR 海報（可列印或存 PDF）
recap.html?id=xxx     活動後成果頁（照片、路線動畫回顧）
temple.html?id=xxx    單一寺廟介紹頁（id 用名冊編號，社群資料是 osm-...）
calendar.html         神明聖誕行事曆（可訂閱神明、加入手機行事曆）
footprints.html       我的參拜足跡（存在手機，不上傳）
routes.html           參拜路線（自動排＋我的路線＋開春求財路線 ?cr= / ?theme=caishen；路線清單在 data/caishen-routes.json）
guide.html            拜拜指南（第一次拜拜、供品、擲筊、遶境禮儀）
for-temples.html      我是廟方：介紹、三步驟、常見問題
builder.html          活動資料產生器：廟方填表＋地圖點位置 → 預覽（?draft=1）→ 下載活動資料檔
404.html / _headers   找不到頁面、Cloudflare 快取與安全設定
sw.js                 離線功能：看過的頁面、資料、地圖沒訊號也能開（網頁和資料永遠先抓最新的）
scripts/prepare-deploy.py  上線前跑一次：寫入網址、分享預覽圖、sitemap.xml、robots.txt、每場活動的分享頁
scripts/check-sources.py   檢查各活動的官方來源網頁，跟活動有關的新公告自動寫進 data/auto-announcements.json（每 3 天自動跑，並開 Issue 當紀錄）
scripts/build-share.py     新增活動後跑：產生 s/活動id.html（LINE/FB 預覽卡顯示活動名稱）和 assets/og/活動id.png
event.html?id=xxx&mode=watch  外地親友看熱鬧模式
data/temples.json     政府寺廟名冊（12,433 間）
data/temples_osm.json 社群資料：OSM 上有、名冊查無的宮廟（約 5,500 處）
data/festivals.json   全台民俗慶典（交通部觀光署公開資料，scripts/fetch-festivals.py 每 3 天更新）
data/events.json      活動資料（廟、時間、停駕點、供餐/廁所、交管、liveCsv 當天公告試算表）
data/announcements.json  公告（可由 Google 試算表自動產生）
assets/js/config.js   網站設定（網址、地圖、試算表網址）
assets/vendor/        MapLibre 地圖、QR 產生器（已內建，不靠外部 CDN）
scripts/sync-sheet.mjs   把各場活動的公告試算表備份進 data/announcements.json
.github/workflows/    每 3 天更新公告與慶典、活動前每小時檢查官方來源、每月更新寺廟名冊（refresh-temples.yml）
docs/產品差異化提案.md
docs/營運手冊.md       日常操作：新增活動、當天發公告、活動後成果
```

## 怎麼新增一場活動

複製 `data/events.json` 裡的一個活動區塊，改：

- `id`：英文小寫＋連字號，例如 `xx-temple-2027-mazu`（會變成網址）
- `start` / `end`：國曆時間（`+08:00`）。農曆會自動換算
- `stops`：每站名稱、預計時間 `eta`、座標 `lat`/`lng`、類型 `start | stop | rest | end`；`join: true`＋`joinNote` 標成「適合加入隨香」的點；`intro`（選填）是小香客到站時說的話
- `pois`：`food`（供餐）、`toilet`（廁所）、`parking`（停車）、`firstaid`（醫護）；可加 `status`：`open | busy | soldout | closed`
- `traffic`：管制路段、時間、替代道路、`path` 座標、`source` 警方原始公告連結；加 `kind: "firecracker"`（鞭炮）或 `"crowd"`（人潮）會改顯示在「現場注意」
- `sources`：`[{kind, name, url}]` 相關官方來源，kind 可填 `district`（公所）`village`（里辦）`police`（警察）`gov`（縣市政府）`temple`（廟方網站）`other`
- `updatedAt`：資料最後更新時間（產生器會自動填），活動頁用來顯示「多久沒更新」
- `livePhotos`：`[{time, src, caption}]`，給外地親友看的現場照片
- `liveCsv`：這場活動當天公告用的 Google 試算表 CSV 網址（見下方「用 Google 試算表更新公告」）
- `delayMinutes`：整體延後分鐘數（也可以由公告的 `delay_minutes` 自動帶入）
- `demo`：正式上線時改成 `false` 或刪掉；`credit` 改成「本頁由○○宮委託製作」

座標取得：Google 地圖上按右鍵 → 第一行數字就是「緯度, 經度」。

## 活動後成果頁

在活動資料裡加一個 `recap` 區塊（範例見 `annan-lantern-2027`）：

- `published: true` 才會顯示；活動結束後，活動頁頂端和首頁卡片會自動改連到成果頁
- `headline`、`summary`：一句感謝詞＋簡短說明
- `stats`：自訂數字（參與人數、陣頭數、瀏覽數…）。距離、停駕點數、活動時數會自動算
- `photos`：照片放在 `assets/photos/廟名/`，填 `src` 和 `caption`（只用廟方提供或同意的照片）
- `nextEvent`：下次活動預告；`video`：影片連結（選填）

展示用：`recap.html?id=annan-lantern-2027&now=2027-02-21T09:00`（成果頁要活動結束、`published: true` 才會開放），或 `event.html?id=annan-lantern-2027&now=2027-02-21T09:00` 看活動結束後的樣子。

## 用 Google 試算表更新公告（每場活動一張）

每場活動用**自己的一張試算表**，只把編輯權限給那間廟的人，A 廟不會改到 B 廟的公告（表裡填別場的 `event_id` 也只會算在這場）。

1. 在 `builder.html` 下載「公告試算表範本」，到 Google 試算表「檔案 → 匯入」。第一列欄位：`event_id, time, level, text, delay_minutes, poi, status`（`event_id` 可以空白）
   - `time`：公告時間，這些寫法都可以：`2027/2/21 9:10`、`2027/2/21 下午 1:30:00`、`2/21 9:10`、只寫 `9:10`（＝活動開始那天）。**時間還沒到的公告不會顯示**（可以先排好），看不懂的時間那一列會被略過
   - `level`：`info` 一般、`warn` 紅色警示
   - `delay_minutes`：例如 `30`，時間表會自動往後推 30 分鐘（只影響公告當天的站）
   - 選填 `poi, status`：填供餐點/廁所名稱和狀態（open/busy/soldout/closed），現場志工就能用手機改「供餐中／已發完」
   - 整場取消／延期：`poi` 空白、`status` 填 `取消`／`延期`／`照常`（或 cancelled/postponed/scheduled），最新一列為準。也可直接在 events.json 的活動加 `"status": "cancelled"` 和 `"statusNote"`
2. 檔案 → 共用 → **發布到網路** → 選該工作表、格式 CSV → 複製網址
3. 把網址填進這場活動的 `liveCsv`（`data/events.json` 該活動裡，或在產生器裡貼上）。之後：
   - **網頁每次打開都直接讀最新**（Google 發布約 5 分鐘內更新）
   - **GitHub Actions 每 3 天備份一份**到 `data/announcements.json`，試算表打不開或沒網路時還看得到（重複的公告只會顯示一次）

> 舊做法（全站共用一張表，`config.js` 的 `liveAnnouncementsCsv`、Actions Secret `SHEET_CSV_URL`）還能用，但所有廟要共用編輯權限，不建議。

## 上線（今晚一起做）

拿到網址後先跑：`python scripts/prepare-deploy.py https://你的網址`（換網址時再跑一次）。
廟方傳來的活動資料檔（builder 下載的 .json），貼進 `data/events.json` 的 `events` 陣列即可。

### 遶境路線沿著道路走（legs）
停駕點之間不是直線，而是沿道路的步行路線，存在每場活動的 `legs`（第 i 站 → 第 i+1 站的座標，頭尾就是兩站座標）。
- 產生器點完站點會自動向免費的 OSRM 步行路線服務（routing.openstreetmap.de）要路線，下載的資料檔已經含 `legs`。
- 手動改過站點位置或新增站：跑 `python scripts/build-routes.py`（只算新的或移動過的段；`--force` 全部重算）。每 3 天的自動更新也會跑。
- 還沒算到的段，網頁會先用直線代替，不會壞掉。活動頁不會即時呼叫路線服務。
- 神轎位置共用函式：`T.palanquinAt(stops, T.routeLegs(ev), 時間)`，回傳座標、行進方向 `bearing`、文字說明；沿路線取點用 `T.pointAlong(座標陣列, 0～1)`。


1. `git init` → 建 GitHub repo → push
2. GitHub Pages：Settings → Pages → Deploy from branch → `main` / root
3. Cloudflare Pages：連結同一個 GitHub repo，Build command 留空，Output directory 填 `/`
4. 把正式網址填進 `assets/js/config.js` 的 `publicBaseUrl`（QR 和分享連結才會指向正式網址）

## 使用的免費服務

- 地圖：[MapLibre GL JS](https://maplibre.org/)（BSD）＋ [OpenFreeMap](https://openfreemap.org/) 底圖（© OpenStreetMap 貢獻者）
- 地形：AWS Terrain Tiles（Mapzen Terrarium）
- QR：qrcode-generator（MIT）

## 寺廟資料

- 更新名冊：見 `docs/寺廟資料檢查報告.md` 最後的步驟
- 活動要連到某間廟的介紹頁：在活動的 `temple` 裡加 `"registryId": "名冊編號"`
- 想讓廟方能聯絡你：在 `assets/js/config.js` 填 `contactUrl`（LINE 官方帳號或表單），寺廟頁就會出現「我是廟方，想免費試做」按鈕

## 可訂閱的廟會行事曆（feeds/）
`scripts/build-feeds.py` 產生 `feeds/all.ics`（全台）和 `feeds/縣市.ics`，信眾在 `calendar.html` 選地區後按「加到 Google 日曆／iPhone 行事曆」訂閱，之後新活動、改時間、取消（events.json `status` 或試算表 `status`）都會自動同步。只放正式活動（`demo` 不放）。events.json 或公告一有變動，GitHub Actions（build-feeds.yml）會自動重新產生；每 3 天的 refresh-data 也會跑。

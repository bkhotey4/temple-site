/* 🙏 拜拜指南：一般習俗整理（各廟不同，以現場指示為準） */
(function () {
  T.initFontToggle();
  const app = document.getElementById("app");
  const speak = id => `${"speechSynthesis" in window ? `<button class="link-btn" data-say="${id}">🔊 唸給我聽</button>` : ""}`;
  app.classList.remove("layout-side");
  app.innerHTML = `
    <section class="card hero">
      <h2>第一次去廟裡拜拜？</h2>
      <p>這裡整理台灣廟宇常見的參拜方式。<b>每間廟的習慣不一樣，到了現場請以廟方的告示和廟公、志工的說明為準。</b></p>
      <div class="btn-row"><a class="btn ghost" href="#steps">📿 參拜順序</a><a class="btn ghost" href="#offer">🍎 供品</a><a class="btn ghost" href="#poe">🌙 擲筊求籤</a><a class="btn ghost" href="#parade">🛕 遶境禮儀</a><a class="btn ghost" href="#taisui">🐉 安太歲</a></div>
    </section>

    <section class="card guide" id="steps">
      <h2>📿 一般參拜順序 ${speak("steps")}</h2>
      <ol data-text>
        <li><b>進廟前</b>：衣著整齊、輕聲說話。門檻要跨過去，不要踩。</li>
        <li><b>從哪個門進</b>：很多廟習慣「龍邊進、虎邊出」，也就是面對廟門時<b>從右手邊的門進去、左手邊的門出來</b>。中間的門通常是留給神明走的。</li>
        <li><b>拿香、點香</b>：照廟方準備的數量拿香。現在很多廟推動減香，只拿一炷香，或「以手代香」雙手合十，也一樣有誠意。</li>
        <li><b>先拜天公</b>：通常第一個拜「天公爐」，面向廟外、對著天空拜。</li>
        <li><b>再拜主神</b>：轉身面向正殿主神。心裡或小聲說出自己的<b>姓名、住址</b>，再說想祈求或感謝的事。</li>
        <li><b>拜其他神明</b>：依照廟裡標示的順序（很多廟會貼「參拜順序 1、2、3…」），一一參拜、插香。</li>
        <li><b>離開前</b>：可以再向主神合十致意，從另一邊的門出去。</li>
      </ol>
    </section>

    <section class="card guide" id="offer">
      <h2>🍎 供品怎麼準備 ${speak("offer")}</h2>
      <ul data-text>
        <li>最常見的是<b>鮮花、水果、餅乾、飲料</b>，量不用多，心意最重要。</li>
        <li>民間習俗常<b>避免用番茄、芭樂</b>當供品，各地說法不同，不確定可以問廟方。</li>
        <li>常聽到的例子：拜<b>土地公</b>常用麻糬、花生；拜<b>文昌帝君</b>常放蔥（聰明）、芹菜（勤學）、粽子（包中）；神明生日常見<b>壽桃、麵線</b>。</li>
        <li>供品拜完，記得<b>收回帶走</b>，不要留在供桌上。</li>
        <li><b>金紙</b>種類很多，依廟方說明購買和焚燒；很多廟已經改成集中處理或減量。</li>
      </ul>
    </section>

    <section class="card guide" id="poe">
      <h2>🌙 擲筊、求籤 ${speak("poe")}</h2>
      <ul data-text>
        <li><b>擲筊</b>：雙手拿起兩個筊杯，先說明想問的事，再輕輕丟在地上。</li>
        <li>一平一凸＝<b>聖筊</b>（神明同意）；兩個平面朝上＝<b>笑筊</b>（神明笑而不答，可以再問清楚一點）；兩個凸面朝上＝<b>陰筊</b>（不同意，或時機不對）。</li>
        <li><b>求籤</b>：先擲筊請示可不可以求籤，抽出一支籤後，再擲筊確認是不是這支（通常要聖筊）。再依籤號去拿籤詩，看不懂可以請廟方解籤。</li>
        <li>擲完把筊杯放回原位，排隊時不要催促別人。</li>
      </ul>
    </section>

    <section class="card guide" id="parade">
      <h2>🛕 遶境、看熱鬧的禮儀 ${speak("parade")}</h2>
      <ul data-text>
        <li>神轎經過時，可以<b>合十致意、讓出路</b>，不要從神轎正前方橫越。</li>
        <li>想「鑽轎腳」祈福，請聽現場工作人員指揮排隊。</li>
        <li><b>鞭炮</b>多的地方要保持距離，帶長輩、小孩、寵物的話，先看活動頁的「⚠️ 注意路段」。</li>
        <li>隨香要準備：<b>好走的鞋、帽子、雨具、水</b>，以及行動電源。</li>
        <li>拍照可以，但不要擋到陣頭和神轎；有些廟不希望近拍神像，請尊重。</li>
        <li>垃圾帶走，供餐點拿取適量，留給後面的信眾。</li>
      </ul>
    </section>

    <section class="card guide" id="taisui">${taisuiHtml()}</section>

    <section class="card">
      <p class="muted">以上為台灣常見的民間習俗整理，僅供參考，各廟、各地做法不同。</p>
      <div class="btn-row"><a class="btn" href="index.html">⛩️ 找附近的廟</a><a class="btn ghost" href="routes.html">🗺️ 排參拜路線</a></div>
    </section>`;

  function taisuiHtml() {
    const ty = T.taisuiYear(), t = T.taisui(ty.year);
    const yrs = a => a.map(y => `<span class="badge">${y}（${ty.year - y + 1} 歲）</span>`).join(" ");
    return `<h2>🐉 ${t.year} 年（${t.gz}・${t.animal}年）安太歲 ${speak("taisui")}</h2>
      <div data-text>
      <p>民間習俗認為生肖和當年太歲相同（<b>值太歲</b>、本命年）或相對（<b>沖太歲</b>）的人，可以到廟裡「安太歲」祈求整年平安。${t.year} 年是：</p>
      <ul>
        <li><b>屬${t.animal}</b>（值太歲）：${yrs(t.zhiYears.slice(0, 8))}</li>
        <li><b>屬${t.chong}</b>（沖太歲）：${yrs(t.chongYears.slice(0, 8))}</li>
      </ul>
      <ul>
        <li>歲數是一般廟方用的<b>虛歲</b>。國曆 1、2 月出生的人，生肖要看出生那天是不是已經過農曆年。</li>
        <li>有的廟也會把<b>刑、害、破</b>太歲的生肖列進去，各廟說法不同，請以廟方公告為準。</li>
        <li>多半在<b>農曆年前到元宵</b>辦理，年底再「謝太歲」。費用、要不要本人到場，請先打電話問廟方。</li>
      </ul></div>`;
  }

  app.querySelectorAll("[data-say]").forEach(b => b.onclick = () => {
    speechSynthesis.cancel();
    const sec = document.getElementById(b.dataset.say);
    const u = new SpeechSynthesisUtterance(sec.querySelector("[data-text]").innerText.replace(/[（）「」＝]/g, "，"));
    u.lang = "zh-TW"; u.rate = 0.85;
    const v = speechSynthesis.getVoices().find(v => /zh[-_]TW/i.test(v.lang)); if (v) u.voice = v;
    speechSynthesis.speak(u);
  });
  if (location.hash) { const el = document.getElementById(location.hash.slice(1)); if (el) el.scrollIntoView(); }
})();

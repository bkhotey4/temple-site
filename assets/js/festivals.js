/* 神明聖誕（農曆）→ 自動換算國曆。日期採台灣民間常見說法，各廟可能不同 */
(function () {
  const LIST = [
    { m: 1, d: 5, god: "財神", name: "初五迎財神（開工開市）" },
    { m: 1, d: 6, god: "清水祖師", name: "清水祖師聖誕" },
    { m: 1, d: 9, god: "玉皇大帝", name: "天公生（玉皇大帝聖誕）" },
    { m: 1, d: 15, god: "三官大帝", name: "上元天官大帝聖誕・元宵" },
    { m: 2, d: 2, god: "土地公（福德正神）", name: "土地公生（頭牙）" },
    { m: 2, d: 3, god: "文昌帝君", name: "文昌帝君聖誕" },
    { m: 2, d: 15, god: "開漳聖王", name: "開漳聖王聖誕" },
    { m: 2, d: 19, god: "觀音菩薩", name: "觀世音菩薩聖誕" },
    { m: 2, d: 25, god: "三山國王", name: "三山國王聖誕" },
    { m: 3, d: 3, god: "玄天上帝", name: "玄天上帝聖誕" },
    { m: 3, d: 15, god: "保生大帝", name: "保生大帝聖誕" },
    { m: 3, d: 15, god: "財神", name: "武財神趙公明聖誕" },
    { m: 3, d: 20, god: "註生娘娘", name: "註生娘娘聖誕" },
    { m: 3, d: 23, god: "媽祖（天上聖母）", name: "媽祖聖誕" },
    { m: 4, d: 8, god: "釋迦牟尼佛", name: "浴佛節（佛誕）" },
    { m: 4, d: 26, god: "神農大帝", name: "神農大帝聖誕" },
    { m: 5, d: 13, god: "城隍爺", name: "城隍爺聖誕（霞海城隍）" },
    { m: 6, d: 18, god: "王爺（千歲）", name: "池府千歲聖誕" },
    { m: 6, d: 19, god: "觀音菩薩", name: "觀世音菩薩成道日" },
    { m: 6, d: 24, god: "關聖帝君", name: "關聖帝君聖誕" },
    { m: 7, d: 15, god: "三官大帝", name: "中元地官大帝聖誕・中元普渡" },
    { m: 7, d: 18, god: "瑤池金母", name: "瑤池金母聖誕" },
    { m: 7, d: 22, god: "財神", name: "增福財神聖誕" },
    { m: 7, d: 30, god: "地藏王菩薩", name: "地藏王菩薩聖誕" },
    { m: 8, d: 15, god: "土地公（福德正神）", name: "土地公生・中秋" },
    { m: 8, d: 22, god: "廣澤尊王", name: "廣澤尊王聖誕" },
    { m: 9, d: 9, god: "中壇元帥（太子爺）", name: "中壇元帥聖誕・重陽" },
    { m: 9, d: 19, god: "觀音菩薩", name: "觀世音菩薩出家日" },
    { m: 10, d: 15, god: "三官大帝", name: "下元水官大帝聖誕" },
    { m: 11, d: 17, god: "阿彌陀佛", name: "阿彌陀佛聖誕" },
    { m: 12, d: 16, god: "土地公（福德正神）", name: "尾牙" }
  ];
  const MONTH = { "正月": 1, "二月": 2, "三月": 3, "四月": 4, "五月": 5, "六月": 6, "七月": 7, "八月": 8, "九月": 9, "十月": 10, "冬月": 11, "十一月": 11, "臘月": 12, "十二月": 12 };
  const fmt = new Intl.DateTimeFormat("zh-TW-u-ca-chinese", { timeZone: "Asia/Taipei", month: "long", day: "numeric" });

  // 從今天起 days 天內，每天換成農曆，對到清單就收進來。
  // 日期一律用「台灣當天中午」計算，海外親友的手機（不同時區）也不會差一天
  const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" });
  function upcoming(days = 400, from = T.now()) {
    const out = [];
    const [Y, M, D] = ymd.format(from).split("-").map(Number);
    let prev = null;
    for (let i = 0; i <= days; i++) {
      const d = new Date(Date.UTC(Y, M - 1, D + i, 4));   // 台灣中午 12:00
      const p = fmt.formatToParts(d);
      const mon = (p.find(x => x.type === "month") || {}).value || "";
      const m = mon.startsWith("閏") ? 0 : MONTH[mon], day = parseInt((p.find(x => x.type === "day") || {}).value, 10);
      // 小月沒有三十：前一天是該月最後一天，把「三十」的節日排在那天（例如地藏王菩薩聖誕 7/30）
      if (prev && prev.m && day === 1 && prev.day === 29 && i > 0) {
        LIST.filter(f => f.m === prev.m && f.d === 30).forEach(f => out.push(Object.assign({ date: prev.date, days: i - 1 }, f)));
      }
      prev = { m, day, date: d };
      if (i === days || !m) continue;          // 閏月不重複過節
      LIST.filter(f => f.m === m && f.d === day).forEach(f => out.push(Object.assign({ date: d, days: i }, f)));
    }
    return out;
  }
  window.Festivals = { LIST, upcoming };
})();

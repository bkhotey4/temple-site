#!/usr/bin/env bash
# 快速檢查：JS 語法、所有 JSON 能讀、各頁快取版本一致、活動資料格式、站內連結
set -e
cd "$(dirname "$0")/.."
fail=0
for f in assets/js/*.js sw.js; do node --check "$f" || { echo "❌ JS 語法錯誤：$f"; fail=1; }; done
for f in data/*.json feeds/index.json manifest.webmanifest; do [ -f "$f" ] && { python3 -c "import json,sys;json.load(open(sys.argv[1],encoding='utf-8'))" "$f" || { echo "❌ JSON 壞掉：$f"; fail=1; }; }; done
vers=$(grep -ho '?v=[0-9a-z]*' *.html | sort -u)
sw=$(grep -o 'const VER = "[^"]*"' sw.js | cut -d'"' -f2)
if [ "$(echo "$vers" | wc -l)" != "1" ] || [ "$vers" != "?v=$sw" ]; then echo "❌ 快取版本不一致：頁面 $(echo $vers) / sw.js $sw（改 CSS/JS 後要全部一起改）"; fail=1; else echo "✅ 快取版本一致 $sw"; fi
python3 scripts/check-links.py || fail=1
python3 scripts/validate-events.py || fail=1
exit $fail

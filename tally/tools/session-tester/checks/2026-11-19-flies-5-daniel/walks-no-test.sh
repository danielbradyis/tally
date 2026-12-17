#!/bin/bash
# Walks every pack's scripted walk (test/<pack>[-name].json) with DUMP=1 and lists the ones whose plan ends with no
# test, with the reason. Run from tally/ after node tools/session-tester/build.mjs:
#   bash tools/session-tester/checks/2026-11-19-flies-5-daniel/walks-no-test.sh > out.txt
cd "$(dirname "$0")/../../../.." || exit 1
for f in tools/session-tester/test/*.json; do
  b=$(basename "$f" .json); pack=${b%%-*}
  [ -f "tools/session-tester/packs/$pack.json" ] || continue
  out=$(DUMP=1 timeout 300 node tools/session-tester/test/walk.mjs "$pack" "$f" 2>&1)
  node -e '
    const t = require("fs").readFileSync(0, "utf8"), i = t.indexOf("{\n \"facts\""); let j = -1, d = 0;
    if (i < 0) { console.log(process.argv[1] + "\tno dump (walk did not reach the end)"); process.exit(); }
    for (let k = i; k < t.length; k++) { if (t[k] === "{") d++; else if (t[k] === "}" && --d === 0) { j = k; break; } }
    const c = JSON.parse(t.slice(i, j + 1)).choice;
    console.log(process.argv[1] + "\t" + (c.id ? "test: " + c.id : "NO TEST: " + String(c.unsupported || c.label).slice(0, 160)));
  ' "$b" <<< "$out"
done

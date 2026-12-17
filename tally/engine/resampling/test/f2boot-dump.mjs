import { readFileSync, writeFileSync } from 'node:fs';
// Writes the resample row numbers that test/f2boot.py needs: node f2boot-dump.mjs <out.json>
const T = new URL('./', import.meta.url).href;
const { loadDist } = await import(new URL('../../lm/boost-dist.mjs', T).href);
const { createBootstrap } = await import(new URL('../bootstrap.mjs', T).href);
const { dissolution } = await import(new URL('../../qc/dissolution.mjs', T).href);
const dist = await loadDist(), boot = createBootstrap({ dist });
const data = JSON.parse(readFileSync(new URL('f2-data.json', T), 'utf8'));
const out = {};
for (const [id, c] of Object.entries(data.cases)) {
  const qc = dissolution(c.ref, c.test, { truncateAt85: c.truncateAt85 });
  const n = c.ref.length + c.test.length, strata = Array.from({ length: n }, (_, i) => (i < c.ref.length ? 'R' : 'T'));
  const idxs = []; let first = true;
  boot.run({ n, R: 10000, seed: 7, strata, statistic: idx => { if (first) first = false; else idxs.push(Array.from(idx)); return 0; } });
  out[id] = { P: qc.pointsUsed, idx: idxs };
}
writeFileSync(process.argv[2], JSON.stringify(out));

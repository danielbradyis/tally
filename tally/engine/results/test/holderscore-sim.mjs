// Null rejection and coverage of holderScore (survival2.mjs), the main test of vialfrailty with few holders (results-27,
// QUESTIONS.md 19 November 2026). Seeded. Not part of npm test. Run: node test/holderscore-sim.mjs 4000 (about 10 minutes).
// Columns: holders a group, holder variance, share censored, design, true ratio; rejection at 0.05 (MC SE); coverage of the
// true ratio; per cent with an open limit; data sets refused (holder sizes differing between the groups).
const { load } = await import('../survival2.mjs'); const V = await load();
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function gamma(u, k) { if (k < 1) return gamma(u, k + 1) * Math.pow(u(), 1 / k); const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
  for (;;) { let x, v; do { const a = u(), b = u(); x = Math.sqrt(-2 * Math.log(a || 1e-300)) * Math.cos(2 * Math.PI * b); v = 1 + c * x; } while (v <= 0); v = v * v * v; const w = u(); if (Math.log(w || 1e-300) < 0.5 * x * x + d - d * v + d * Math.log(v)) return d * v; } }
const reps = Number(process.argv[2]); let ci = 0; const scen = [];
for (const G of [3, 5, 8, 10, 15, 19]) for (const theta of [0, 0.2, 0.5]) for (const cens of [0, 0.2]) scen.push({ G, theta, cens, design: 'plain', hr: 1 });
for (const G of [4, 6, 10]) for (const theta of [0, 0.4]) { scen.push({ G, theta, cens: 0.2, design: 'blocks2', hr: 1 }, { G, theta, cens: 0.2, design: 'paired', hr: 1 }, { G, theta, cens: 0.5, design: 'uneq', hr: 1 }); }
for (const G of [3, 5, 10]) scen.push({ G, theta: 0, cens: 0.2, design: 'plain', hr: 2 }, { G, theta: 0, cens: 0.2, design: 'blocks2', hr: 2 });
// heavily tied times (deaths recorded every `coarse` days: about 8 and 5 distinct times), where Breslow residuals failed
for (const coarse of [5, 10]) scen.push({ G: 5, theta: 0, cens: 0, design: 'plain', hr: 3, coarse }, { G: 10, theta: 0, cens: 0, design: 'plain', hr: 5, coarse }, { G: 5, theta: 0.3, cens: 0.2, design: 'plain', hr: 1, coarse }, { G: 5, theta: 0, cens: 0.2, design: 'blocks2', hr: 2, coarse });
if (process.argv[3] === 'coarse') scen.splice(0, scen.length - 8);
console.log('G theta cens design hr | reject (se) | cover open% refused');
for (const c of scen) { const u = rng(808080 + 13 * ci++); let rej = 0, cov = 0, open = 0, bad = 0;
  for (let r = 0; r < reps; r++) { const time = [], event = [], x = [], cluster = [], strata = [];
    for (let s = 0; s < 2; s++) for (let v = 0; v < c.G; v++) { const w = c.theta > 0 ? gamma(u, 1 / c.theta) * c.theta : 1, nv = c.design === 'uneq' ? 15 + Math.floor(u() * 11) : 20, blk = c.design === 'blocks2' ? v % 2 : c.design === 'paired' ? v : 0;
      for (let i = 0; i < nv; i++) { let t = Math.max(1, Math.round((60 - 4 * (blk % 3)) * Math.pow(-Math.log(1 - u()) / (w * (s ? c.hr : 1)), 1 / 5))), e = 1; if (u() < c.cens) { t = Math.max(1, Math.round(t * u())); e = 0; } if (c.coarse) t = Math.ceil(t / c.coarse) * c.coarse;
        time.push(t); event.push(e); x.push(s); cluster.push(s + '_' + v); strata.push('b' + blk); } }
    const h = V.holderScore({ time, event, x, cluster, strata: c.design === 'plain' || c.design === 'uneq' ? null : strata }, 0.95);
    if (!h.ok) { bad++; continue; }
    rej += h.p < 0.05; const b = Math.log(c.hr); cov += (h.lower == null || h.lower <= b) && (h.upper == null || b <= h.upper); open += h.lower == null || h.upper == null; }
  const n = reps - bad, p = rej / n;
  console.log(c.G, c.theta, c.cens, c.design + (c.coarse ? '/every' + c.coarse : ''), c.hr, '|', p.toFixed(4), Math.sqrt(p * (1 - p) / n).toFixed(4), '|', (cov / n).toFixed(4), (100 * open / n).toFixed(1), bad); }

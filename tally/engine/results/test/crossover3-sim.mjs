// Null rejection and interval coverage of crossover3 (paired.mjs) when the conditions differ in spread or the readings are
// correlated over time (QUESTIONS.md 19 November 2026, crossover3-hfl). Seeded. Not part of npm test.
// Run: node test/crossover3-sim.mjs <sets a cell> <seed> [out.json]   (2,000 sets: about 6 minutes)
// Cells: k 3 and 4 conditions; 3 to 30 units; orders 'latin' (k 3: the six orders in turn; k 4: a Williams square in turn;
// unbalanced when n is not a multiple) and 'random' (a fresh random order for every unit and data set); no condition effect,
// no carry-over, a period effect of 0.5 a period, a unit effect of SD 1; error:
//   cs      equal SDs, independent (compound symmetry)
//   condsd  condition SDs 0.5, 1, 2.5 (k 4: 0.5, 1, 1.5, 2.5), independent (the cluster audit's case)
//   ar1     AR(1) over the periods, rho 0.8        ar1het  the same with period SDs 1, 2, 3 (, 4)
//   both    AR(1) over the periods times the condition SDs
//   extreme condition SDs 0.2, 1, 5 (k 4: 0.2, 0.5, 1, 5): a stress case beyond the brief
// Columns: rejection at 0.05 of the uncorrected F (checks.uncorrected_f) and of the main P; the lowest coverage of 0 among the
// pairs for the pooled and the reported 95% intervals; coverage of all pairs at once by the Bonferroni intervals; share of data
// sets with any Holm P below 0.05; mean epsilon; data sets refused (random orders that confound condition with period).
import { readFileSync, writeFileSync } from 'node:fs';
const { load } = await import('../paired.mjs'); const R = await load();
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const norm = u => Math.sqrt(-2 * Math.log(u() || 1e-300)) * Math.cos(2 * Math.PI * u());
const SIX = [[0, 1, 2], [1, 2, 0], [2, 0, 1], [0, 2, 1], [1, 0, 2], [2, 1, 0]], WILLIAMS = [[0, 1, 3, 2], [1, 2, 0, 3], [2, 3, 1, 0], [3, 0, 2, 1]];
const SDS = { condsd: { 3: [0.5, 1, 2.5], 4: [0.5, 1, 1.5, 2.5] }, extreme: { 3: [0.2, 1, 5], 4: [0.2, 0.5, 1, 5] } };
const orders = (n, k, design, u) => Array.from({ length: n }, (_, i) => { if (design === 'latin') return (k === 3 ? SIX : WILLIAMS)[i % (k === 3 ? 6 : 4)];
  const a = [...Array(k).keys()]; for (let x = k - 1; x > 0; x--) { const y = Math.floor(u() * (x + 1)); [a[x], a[y]] = [a[y], a[x]]; } return a; });
function gen(n, k, cov, ord, u) {
  const vals = Array.from({ length: k }, () => new Array(n)), sds = SDS[cov === 'both' ? 'condsd' : cov];
  for (let i = 0; i < n; i++) { const ui = norm(u), e = new Array(k);
    if (cov === 'ar1' || cov === 'ar1het' || cov === 'both') { e[0] = norm(u); for (let p = 1; p < k; p++) e[p] = 0.8 * e[p - 1] + 0.6 * norm(u); if (cov === 'ar1het') for (let p = 0; p < k; p++) e[p] *= 1 + p; }
    else for (let p = 0; p < k; p++) e[p] = norm(u);
    for (let p = 0; p < k; p++) { const c = ord[i][p]; vals[c][i] = 10 + ui + 0.5 * p + (sds ? sds[k][c] : 1) * e[p]; } }
  return vals.map((values, c) => ({ name: 'c' + c, values }));
}
const reps = Number(process.argv[2] || 2000), seed = Number(process.argv[3] || 20261123), outFile = process.argv[4], cells = [];
// Recheck mode: node test/crossover3-sim.mjs recheck <seed> <file.json>: every cell of the file whose main P rejected above 0.052 is
// run again with 10 times the sets on the new seed; `recheck` (the main P rejection) and `recheckSets` are added to the cell.
if (process.argv[2] === 'recheck') { const J = JSON.parse(readFileSync(outFile, 'utf8')), shard = process.argv[5] ? process.argv[5].split('/').map(Number) : [0, 1]; let q = -1;   // optional shard i/m, written to <file>.i
  for (const c of J.cells) { if (!(c.main > 0.052)) continue; q++; if (q % shard[1] !== shard[0]) continue; const u = rng(seed + 104729 * q); let N = 0, mn = 0;
    for (let r = 0; r < 10 * J.sets; r++) { const ord = orders(c.n, c.k, c.order, u), a = R.crossover3(gen(c.n, c.k, c.cov, ord, u), { order: ord }); if (!a.ok || a.test == null) continue; N++; mn += a.test.p < 0.05; }
    c.recheck = mn / N; c.recheckSets = N; console.log(c.k, c.n, c.cov, c.order, c.main.toFixed(4), '->', c.recheck.toFixed(4)); }
  J.recheckSeed = seed; writeFileSync(outFile + (process.argv[5] ? '.' + shard[0] : ''), JSON.stringify(J, null, 0) + '\n'); process.exit(0); }
console.log('k  n cov     order  | F uncorrected, main P | lowest pair coverage: pooled, reported | all pairs (Bonferroni) | any Holm | epsilon | refused');
let ci = 0;
for (const k of [3, 4]) for (const n of [3, 4, 5, 6, 8, 12, 18, 24, 30]) for (const cov of ['cs', 'condsd', 'ar1', 'ar1het', 'both', 'extreme']) for (const design of ['latin', 'random']) {
  const u = rng(seed + 7919 * ci++), m = k * (k - 1) / 2, cp = new Array(m).fill(0), cr = new Array(m).fill(0); let N = 0, bad = 0, un = 0, mn = 0, all = 0, holm = 0, eps = 0;
  for (let r = 0; r < reps; r++) { const ord = orders(n, k, design, u), a = R.crossover3(gen(n, k, cov, ord, u), { order: ord });
    if (!a.ok || a.test == null) { bad++; continue; } N++;
    un += a.checks.find(c => c.id === 'uncorrected_f').p < 0.05; mn += a.test.p < 0.05; eps += a.test.epsilon;
    let every = true, any = false;
    a.effect.pairs.forEach((q, j) => { cp[j] += q.pooled.ci[0] <= 0 && 0 <= q.pooled.ci[1]; cr[j] += q.ci[0] <= 0 && 0 <= q.ci[1]; if (!(q.simultaneousCi[0] <= 0 && 0 <= q.simultaneousCi[1])) every = false; if (q.pHolm < 0.05) any = true; });
    all += every; holm += any; }
  const c = { k, n, cov, order: design, sets: N, refused: bad, uncorrected: un / N, main: mn / N, pairCoveragePooled: Math.min(...cp) / N, pairCoverage: Math.min(...cr) / N, simultaneousCoverage: all / N, anyHolm: holm / N, epsilon: eps / N };
  cells.push(c); const f = v => v.toFixed(4);
  console.log(k, String(n).padStart(2), cov.padEnd(7), design.padEnd(6), '|', f(c.uncorrected), f(c.main), '|', f(c.pairCoveragePooled), f(c.pairCoverage), '|', f(c.simultaneousCoverage), '|', f(c.anyHolm), '|', f(c.epsilon), '|', bad);
}
if (outFile) writeFileSync(outFile, JSON.stringify({ sets: reps, seed, cells }, null, 0) + '\n');

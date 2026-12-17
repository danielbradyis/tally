// Seeded coverage simulation of Callaway-Sant'Anna inference (did-9, extended in did-10; not run by npm test, a light
// rerun is test/small-sample.test.mjs against test/coverage-grid.json). Dynamic aggregate, never-treated controls.
// Design 'thirds': 6 periods; floor(n/3) units first treated at 3, floor(n/3) at 5, the rest never.
// Design 'half': ceil(n/2) units first treated at 4, the rest never. Design 'two': 2 units treated at 4, the rest never.
// Design 'hetero' (thirds cohorts, noise SD 2 for treated units, 0.5 for the others).
// y = unit effect N(0,1) + 0.2 t + effect(e) + noise, effect(e) = 1 + 0.5 e for e >= 0, else 0.
// 'before' = R did 2.5.1 method (smallSample: false: influence-function SE, z, Rademacher sup-t band);
// 'after' = the did-10 default (jackknife SE and t(G-1) from 5 to 19 units, bands withheld below 12).
// Pointwise = share of all event-time intervals covering the truth; simultaneous = share of runs whose band covers all.
// did-11 designs (few treated units): 'k<K>one' = K units first treated at 4, the rest never; 'k<K>two' = K at 3 and K at 5;
// 'uneq<A>_<B>' = A at 3 and B at 5; noise SD 1. A ':notyet' suffix uses not-yet-treated controls ('before' = smallSample: false,
// 'after' = the did-11 default: withheld below 3 treated per cohort, jackknife below 20 up to 200 units).
// did-12 designs (few comparison units): 'c<C>' = C units never treated, the other n - C split into cohorts at 3 (floor half)
// and 5; noise SD 1. Method 'jackknife' = smallSample: 'jackknife' (forced), used by test/comparison-coverage.mjs.
// Usage: node test/band-coverage.mjs [reps=1000] [design=thirds|half|two|hetero|k3one|k5two:notyet|uneq3_15] [sizes=5,6,8,11,12,20] [draws=999]
import { did } from './ref.mjs';
export function normal(seed) {
  let s = seed >>> 0, spare = null;
  const u = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return (s + 0.5) / 2 ** 32; };
  return () => { if (spare !== null) { const v = spare; spare = null; return v; } const r = Math.sqrt(-2 * Math.log(u())), a = 2 * Math.PI * u(); spare = r * Math.sin(a); return r * Math.cos(a); };
}
export function panel(n, rnd, design) {
  const k = Math.floor(n / 3), d = { id: [], t: [], y: [], g: [] };
  for (let u = 0; u < n; u++) {
    const m = /^k(\d+)(one|two)$/.exec(design), q = /^uneq(\d+)_(\d+)$/.exec(design), cc = /^c(\d+)$/.exec(design);
    const g = cc ? (u >= n - +cc[1] ? 0 : u < Math.floor((n - +cc[1]) / 2) ? 3 : 5) : m ? (m[2] === 'one' ? (u < +m[1] ? 4 : 0) : u < +m[1] ? 3 : u < 2 * m[1] ? 5 : 0) : q ? (u < +q[1] ? 3 : u < +q[1] + +q[2] ? 5 : 0)
      : design === 'half' ? (u < Math.ceil(n / 2) ? 4 : 0) : design === 'two' ? (u < 2 ? 4 : 0) : u < k ? 3 : u < 2 * k ? 5 : 0, a = rnd();
    const sd = design === 'hetero' ? (g ? 2 : 0.5) : 1;
    for (let t = 1; t <= 6; t++) { const e = g ? t - g : -1; d.id.push(u + 1); d.t.push(t); d.g.push(g); d.y.push(a + 0.2 * t + (g && e >= 0 ? 1 + 0.5 * e : 0) + sd * rnd()); }
  }
  return d;
}
const truth = (e) => (e >= 0 ? 1 + 0.5 * e : 0);
const seedOf = (d) => (d === 'half' ? 0 : d === 'two' ? 7919 : d === 'hetero' ? 15485 : d === 'thirds' ? 0 : 20011 + [...d].reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 100003, 0));
export function coverage(n, spec, reps, draws = 999, methods = ['before', 'after']) {
  const res = {}, [design, cg] = spec.split(':');
  for (const method of methods) {
    const rnd = normal(1000 + n + seedOf(design));
    let pw = 0, pwN = 0, band = 0, bandN = 0, withheld = 0;
    for (let r = 0; r < reps; r++) {
      const fit = did.attGt(panel(n, rnd, design), { controlGroup: cg === 'notyet' ? 'notyettreated' : 'nevertreated' });
      if (fit.ok === false) { withheld++; continue; }
      const a = did.aggregate(fit, 'dynamic', { draws: n === 12 || n === 13 ? undefined : draws, seed: r + 1, smallSample: method === 'jackknife' ? 'jackknife' : method === 'after' });
      if (a.ok === false || a.overall.lower === null) { withheld++; continue; }
      for (const it of a.items) { pwN++; if (it.lower <= truth(it.e) && truth(it.e) <= it.upper) pw++; }
      if (a.band && Number.isFinite(a.band.crit)) { bandN++; if (a.items.every((it) => it.bandLower <= truth(it.e) && truth(it.e) <= it.bandUpper)) band++; }
    }
    const f = (c, m) => (m ? +(c / m).toFixed(3) : null);
    res[method] = { pointwise: f(pw, pwN), simultaneous: f(band, bandN), runs: reps - withheld, withheld };
  }
  return { n, design: spec, reps, ...res };
}
if (import.meta.url === 'file://' + process.argv[1]) {
  const reps = +(process.argv[2] ?? 1000), design = process.argv[3] ?? 'thirds', sizes = (process.argv[4] ?? '5,6,8,11,12,20').split(',').map(Number), draws = +(process.argv[5] ?? 999);
  for (const n of sizes) console.log(JSON.stringify(coverage(n, design, reps, draws)));
}

// Tally engine, results: cell culture arithmetic (catalogue row 11.4): haemocytometer counts and viability, population
// doublings (PDL), doubling time from two counts or from a growth curve, and seeding volume.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the standard formulas (Freshney, Culture of Animal Cells, 7th ed.,
// chapters on counting and growth curves; formulas only):
//   haemocytometer: cells per mL = mean count per large square x dilution x 10^4 (a 1 mm^2 square, 0.1 mm deep);
//     viability = live / (live + dead) with a Wilson interval
//   population doublings PD = log2(N_harvest / N_seeded); cumulative PDL = sum of PD over passages
//   doubling time from two counts Td = (t2 - t1) ln 2 / ln(N2 / N1)
//   growth curve (exponential phase given by the user): least squares of ln N on t; Td = ln 2 / slope, interval from the
//     slope's t interval (null where the slope interval reaches 0)
//   seeding: volume = cells wanted / cells per mL
// Reference: test/refs-sb2.json (NumPy, SciPy 1.18 linregress).
//   createCellCounts({ dist }).cellCounts({ squares, dilution, live, dead, passages, counts, curve, seed }, { level })
//     squares: counts per large square (list); dilution (default 1, the dilution factor, e.g. 2 for 1:1 trypan blue)
//     live, dead: whole numbers; passages: [{ seeded, harvested }]; counts: { t1, n1, t2, n2 }; curve: { times, counts };
//     seed: { cellsWanted } (uses the concentration from squares, or seed.cellsPerMl)
// Refusals { ok: false, analysis: 'cell_counts', reason }: nothing_to_calculate, bad_squares, bad_dilution, bad_live_dead,
// bad_passages, bad_counts, bad_curve, curve_needs_3_points, bad_seed_request, bad_level.
import { refuse, numbers, plain, isList, fin, mean, sd, sum } from './sbkit.mjs';

const ID = 'cell_counts';
const pos = v => fin(v) && v > 0 && v < 1e75;
export function createCellCounts({ dist }) {
  function cellCounts(input, options = {}) {
    const q = plain(input) ? input : {}, o = plain(options) ? options : {};
    const level = o.level === undefined ? 0.95 : o.level;
    if (!(typeof level === 'number' && level > 0.5 && level < 1)) return refuse(ID, 'bad_level');
    const out = { ok: true, analysis: ID, level };
    let conc = null;
    if (q.squares !== undefined) {
      const s = numbers(q.squares);
      if (s.reason || s.values.some(v => v < 0)) return refuse(ID, 'bad_squares');
      const dil = q.dilution === undefined ? 1 : q.dilution;
      if (!pos(dil)) return refuse(ID, 'bad_dilution');
      conc = mean(s.values) * dil * 1e4;
      out.concentration = { cellsPerMl: conc, meanPerSquare: mean(s.values), sdPerSquare: s.values.length > 1 ? sd(s.values) : null, squares: s.values.length, dilution: dil };
    }
    if (q.live !== undefined || q.dead !== undefined) {
      const L = q.live, D = q.dead;
      if (!(Number.isInteger(L) && Number.isInteger(D) && L >= 0 && D >= 0 && L + D > 0 && L + D < 2 ** 53)) return refuse(ID, 'bad_live_dead');
      const n = L + D, p = L / n, z = -dist.normInv((1 - level) / 2), den = 1 + z * z / n;
      const c = (p + z * z / (2 * n)) / den, h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / den;
      out.viability = { live: L, dead: D, proportion: p, interval: [Math.max(0, c - h), Math.min(1, c + h)], method: 'wilson' };
    }
    if (q.passages !== undefined) {
      if (!isList(q.passages) || !q.passages.length || !Array.from(q.passages).every(r => plain(r) && pos(r.seeded) && pos(r.harvested))) return refuse(ID, 'bad_passages');
      const pd = Array.from(q.passages).map(r => Math.log2(r.harvested) - Math.log2(r.seeded));
      let cum = 0;
      out.populationDoublings = pd.map(v => ({ doublings: v, cumulative: (cum += v), ...(v < 0 ? { flag: 'fewer_cells_than_seeded' } : {}) }));
    }
    if (q.counts !== undefined) {
      const c = q.counts;
      if (!plain(c) || !fin(c.t1) || !fin(c.t2) || !(c.t2 > c.t1) || !Number.isFinite(c.t2 - c.t1) || !pos(c.n1) || !pos(c.n2) || c.n1 === c.n2) return refuse(ID, 'bad_counts');
      const r = (Math.log(c.n2) - Math.log(c.n1)) / (c.t2 - c.t1);
      out.doublingTime = { doublingTime: r > 0 ? Math.LN2 / r : null, growthRate: r, from: 'two_counts', ...(r > 0 ? {} : { reason: 'not_growing' }) };
    }
    if (q.curve !== undefined) {
      const c = plain(q.curve) ? q.curve : {}, t = numbers(c.times), N = numbers(c.counts);
      if (t.reason || N.reason || t.values.length !== N.values.length || N.values.some(v => !pos(v))) return refuse(ID, 'bad_curve');
      const n = t.values.length;
      if (n < 3) return refuse(ID, 'curve_needs_3_points');
      const x = t.values, y = N.values.map(Math.log), mx = mean(x), my = mean(y), sxx = sum(x.map(v => (v - mx) ** 2));
      if (!(sxx > 0)) return refuse(ID, 'bad_curve');
      const b = sum(x.map((v, i) => (v - mx) * (y[i] - my))) / sxx, a = my - b * mx;
      const rss = sum(y.map((v, i) => (v - a - b * x[i]) ** 2)), se = Math.sqrt(rss / (n - 2) / sxx), tq = Math.abs(dist.tInv((1 - level) / 2, n - 2));
      const lo = b - tq * se, hi = b + tq * se;
      out.growthCurve = { growthRate: b, growthRateInterval: [lo, hi], doublingTime: b > 0 ? Math.LN2 / b : null,
        doublingTimeInterval: lo > 0 ? [Math.LN2 / hi, Math.LN2 / lo] : null, n, ...(b > 0 ? {} : { reason: 'not_growing' }) };
    }
    if (q.seed !== undefined) {
      const s = plain(q.seed) ? q.seed : {}, cpm = s.cellsPerMl === undefined ? conc : s.cellsPerMl;
      if (!pos(s.cellsWanted) || !pos(cpm)) return refuse(ID, 'bad_seed_request');
      out.seeding = { cellsWanted: s.cellsWanted, cellsPerMl: cpm, volumeMl: s.cellsWanted / cpm };
    }
    if (Object.keys(out).length === 3) return refuse(ID, 'nothing_to_calculate');
    return out;
  }
  return { cellCounts };
}

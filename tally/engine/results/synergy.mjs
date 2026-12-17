// Tally engine, results: drug combination synergy (catalogue row 10.19): Bliss independence, highest single agent (HSA),
// Loewe additivity and the zero interaction potency (ZIP) delta score, per dose pair and as a summary.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the papers' formulas only: Bliss (1939) Ann Appl Biol 26:585;
// Berenbaum (1989) Pharmacol Rev 41:93 (HSA, Loewe); Loewe (1953) Arzneimittelforschung 3:285; Yadav, Wennerberg,
// Aittokallio and Tang (2015) Comput Struct Biotechnol J 13:504-513 (ZIP). SynergyFinder (GPL) was not read.
//
//   createSynergy({ nls }).drugSynergy({ rows: [{ doseA, doseB, response }] } or the list of rows, { responseIs })
// response: percent inhibition (0 no effect, 100 full), or percent viability (responseIs: 'viability', turned into
// 100 - viability). Doses 0 or above; replicates of a dose pair are averaged for the observed value. The grid needs the
// untreated pair (0, 0), and each agent alone at 2 or more doses above 0 (monotherapy rows: the other dose 0).
// Monotherapy curves: the four-parameter log-logistic curve of ../nls (y = c + (d - c) / (1 + exp(b (ln x - ln e))),
// drc LL.4) fitted to every row of that agent alone, the untreated rows included.
// Per combination (both doses above 0), with yA, yB the observed means of the agents alone at those doses:
//   Bliss   expected yA + yB - yA yB / 100;  HSA expected max(yA, yB);  score = observed - expected (above 0: synergy)
//   Loewe   expected y solves a / xA(y) + b / xB(y) = 1, xA, xB the doses at which each fitted curve gives y (both curves
//           must rise with dose; y between the higher lower plateau and the lower upper plateau, else no value, reason
//           loewe_outside_curves); found by bisection to 1e-12.
//   ZIP     for each dose of B above 0, the curve of A at that dose of B (all doses of A, 0 included) is fitted with its
//           lower plateau fixed at the fitted effect of B alone and its upper at 100 (free slope and midpoint); the same
//           the other way round. delta = (fitted A|B + fitted B|A) / 2 - (fA + fB - fA fB / 100), fA, fB the fitted
//           monotherapy curves. A fit that fails leaves its cells without a ZIP value (reason zip_fit_failed).
// Summary per method: the mean score over the combination cells that have one, and their count.
// Reference: test/refs-sb8.json (SciPy curve_fit and brentq; Bliss, HSA, Loewe and ZIP written in NumPy from the papers).
// Refusals { ok: false, analysis: 'drug_synergy', reason }: rows_missing, bad_row (index), too_many_rows, too_many_doses
// (above 30 per agent), bad_response_is, untreated_missing, monotherapy_missing (agent), no_combinations. A monotherapy
// fit that fails is not a refusal: Bliss and HSA need no fit and are still given, Loewe and ZIP are not (warning
// monotherapy_fit_failed).
import { refuse, plain, isList, fin, mean } from './sbkit.mjs';

const ID = 'drug_synergy', MAX_ROWS = 3000, MAX_DOSES = 30;
export function createSynergy({ nls }) {
  const ll4 = (th, x) => { const [b, c, d, e] = th; if (x === 0) return b < 0 ? c : b > 0 ? d : (c + d) / 2; return c + (d - c) / (1 + Math.exp(b * (Math.log(x) - Math.log(e)))); };
  function fitMono(x, y) {
    const f = nls.fit('LL4', x, y);
    return f.status === 'ok' ? { th: f.theta.slice(), estimates: { ...f.estimates }, se: { ...f.se }, rss: f.rss, df: f.df } : { reason: f.status === 'boundary' ? 'curve_not_identifiable' : f.reason };
  }
  // the dose of a rising fitted curve that gives y, or null outside (c, d)
  const doseAt = (th, y) => { const [b, c, d, e] = th, s = (d - c) / (y - c) - 1; return y > c && y < d && s > 0 ? Math.exp(Math.log(e) + Math.log(s) / b) : null; };
  function loewe(a, b, A, B) {
    if (!(A[0] < 0 && B[0] < 0)) return { reason: 'curve_not_rising' };
    const lo = Math.max(A[1], B[1]), hi = Math.min(A[2], B[2]);
    if (!(lo < hi)) return { reason: 'loewe_outside_curves' };
    const F = y => { const xa = doseAt(A, y), xb = doseAt(B, y); return (xa === null ? Infinity : a / xa) + (xb === null ? 0 : b / xb) - 1; };
    // F falls from +Infinity at lo; the root exists when F < 0 just below hi
    let l = lo, h = hi - (hi - lo) * 1e-13;
    if (!(F(h) < 0)) return { reason: 'loewe_outside_curves' };
    for (let it = 0; it < 200 && h - l > 1e-12 * Math.max(1, Math.abs(h)); it++) { const m = (l + h) / 2; if (F(m) > 0) l = m; else h = m; }
    return { expected: (l + h) / 2 };
  }
  function drugSynergy(input, options = {}) {
    const o = plain(options) ? options : {};
    const responseIs = o.responseIs === undefined ? 'inhibition' : o.responseIs;
    if (responseIs !== 'inhibition' && responseIs !== 'viability') return refuse(ID, 'bad_response_is');
    const rows = isList(input) ? input : plain(input) ? input.rows : undefined;
    if (!isList(rows) || !rows.length) return refuse(ID, 'rows_missing');
    if (rows.length > MAX_ROWS) return refuse(ID, 'too_many_rows', { limit: MAX_ROWS });
    const R = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!plain(r) || !fin(r.doseA) || !fin(r.doseB) || !fin(r.response) || r.doseA < 0 || r.doseB < 0 || r.doseA > 1e100 || r.doseB > 1e100 || Math.abs(r.response) > 1e6) return refuse(ID, 'bad_row', { index: i });
      R.push({ a: r.doseA, b: r.doseB, y: responseIs === 'viability' ? 100 - r.response : r.response });
    }
    const dA = [...new Set(R.map(r => r.a))].sort((p, q) => p - q), dB = [...new Set(R.map(r => r.b))].sort((p, q) => p - q);
    if (dA.length > MAX_DOSES + 1 || dB.length > MAX_DOSES + 1) return refuse(ID, 'too_many_doses', { limit: MAX_DOSES });
    const cell = new Map(), key = (a, b) => dA.indexOf(a) * 1000 + dB.indexOf(b);
    for (const r of R) { const k = key(r.a, r.b); if (!cell.has(k)) cell.set(k, { a: r.a, b: r.b, ys: [] }); cell.get(k).ys.push(r.y); }
    if (!cell.has(key(0, 0))) return refuse(ID, 'untreated_missing');
    const monoA = R.filter(r => r.b === 0), monoB = R.filter(r => r.a === 0);
    if (new Set(monoA.filter(r => r.a > 0).map(r => r.a)).size < 2) return refuse(ID, 'monotherapy_missing', { agent: 'A' });
    if (new Set(monoB.filter(r => r.b > 0).map(r => r.b)).size < 2) return refuse(ID, 'monotherapy_missing', { agent: 'B' });
    const obs = (a, b) => { const c = cell.get(key(a, b)); return c ? mean(c.ys) : null; };
    const combos = [...cell.values()].filter(c => c.a > 0 && c.b > 0).sort((p, q) => p.a - q.a || p.b - q.b);
    if (!combos.length) return refuse(ID, 'no_combinations');
    const fA = fitMono(monoA.map(r => r.a), monoA.map(r => r.y)), fB = fitMono(monoB.map(r => r.b), monoB.map(r => r.y));
    const fitsOk = !fA.reason && !fB.reason;
    // ZIP conditional fits: A along each dose of B, B along each dose of A
    const cond = (rowsOf, lower) => {
      if (new Set(rowsOf.map(r => r.x)).size < 3) return null;
      const f = nls.fit('LL4', rowsOf.map(r => r.x), rowsOf.map(r => r.y), { fixed: { c: lower, d: 100 } });
      return f.status === 'ok' ? f.theta.slice() : null;
    };
    const aGivenB = new Map(), bGivenA = new Map();
    if (fitsOk) {
      for (const b of dB) if (b > 0 && combos.some(c => c.b === b)) aGivenB.set(b, cond(R.filter(r => r.b === b).map(r => ({ x: r.a, y: r.y })), ll4(fB.th, b)));
      for (const a of dA) if (a > 0 && combos.some(c => c.a === a)) bGivenA.set(a, cond(R.filter(r => r.a === a).map(r => ({ x: r.b, y: r.y })), ll4(fA.th, a)));
    }
    const out = combos.map(c => {
      const y = mean(c.ys), yA = obs(c.a, 0), yB = obs(0, c.b), res = { doseA: c.a, doseB: c.b, observed: y, n: c.ys.length };
      if (yA === null || yB === null) { res.bliss = res.hsa = { reason: 'monotherapy_dose_missing' }; }
      else {
        const eb = yA + yB - yA * yB / 100, eh = Math.max(yA, yB);
        res.bliss = { expected: eb, score: y - eb }; res.hsa = { expected: eh, score: y - eh };
      }
      if (!fitsOk) { res.loewe = res.zip = { reason: 'monotherapy_fit_failed' }; return res; }
      const L = loewe(c.a, c.b, fA.th, fB.th);
      res.loewe = L.reason ? L : { expected: L.expected, score: y - L.expected };
      const ab = aGivenB.get(c.b), ba = bGivenA.get(c.a);
      if (!ab || !ba) res.zip = { reason: 'zip_fit_failed' };
      else {
        const pa = ll4(fA.th, c.a), pb = ll4(fB.th, c.b), e = pa + pb - pa * pb / 100, comb = (ll4(ab, c.a) + ll4(ba, c.b)) / 2;
        res.zip = { expected: e, fitted: comb, score: comb - e };
      }
      return res;
    });
    const summary = {};
    for (const m of ['bliss', 'hsa', 'loewe', 'zip']) {
      const s = out.map(r => r[m].score).filter(v => v !== undefined);
      summary[m] = s.length ? { mean: mean(s), cells: s.length } : { mean: null, cells: 0 };
    }
    return { ok: true, analysis: ID, responseIs, scale: 'percent_inhibition', dosesA: dA, dosesB: dB,
      monotherapy: { A: fA.reason ? { reason: fA.reason } : { estimates: fA.estimates, se: fA.se }, B: fB.reason ? { reason: fB.reason } : { estimates: fB.estimates, se: fB.se } },
      ...(fitsOk ? {} : { warnings: ['monotherapy_fit_failed'] }), cells: out, summary };
  }
  return { drugSynergy };
}

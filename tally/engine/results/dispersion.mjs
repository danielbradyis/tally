// Tally engine, results: dispersion effects in two-level factorials (catalogue row 3.27).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Box and Meyer (1986) Technometrics 28:11 (the statistic
// F*_i = ln(S^2(i+) / S^2(i-)) from the residuals of a location model in an unreplicated two-level design) and Bartlett and
// Kendall (1946) JRSS Suppl 8:128 with Box (1988) Technometrics 30:1 (ln s of the replicates of each run as the response).
//
// dispersionEffects({ design, names, y }, { location, dispersion })
//   design: one row per run of -1 and +1 (k factor columns, 2 to 20 factors); names: the factor names (default A, B, ...;
//   strings without ':', not '__proto__'). A term is a factor name or a product of names joined by ':' ('A:B').
//   y a list of numbers (one per run, unreplicated): Box-Meyer. The location model is an intercept and the location terms
//   (default every factor), fitted by least squares; it must leave at least 1 residual df (location_saturated). For each
//   dispersion term (default every factor): ssPlus and ssMinus, the residual sums of squares at its + and - level, and
//   F* = ln(ssPlus / ssMinus) (null with reason zero_residuals when either sum is 0). Residuals are returned.
//   y a list of lists (the replicates of each run, each 2 or more values): ln s per run (s the SD, n - 1) and for each
//   dispersion term the effect mean(ln s at +) - mean(ln s at -) and the ratio of geometric-mean SDs exp(effect).
//   Every term column must hold both levels (term_one_level). No P values: the statistics are for a normal or half-normal
//   plot, as in the paper.
// Work: up to 100,000 runs; runs x (dispersion + location terms) at most 2e7 and runs x (location terms + 1)^2 at most 5e7
// (too_large); location terms at most 200.
// Reference: test/refs-sb14.json (make_refs_sb14.py: NumPy lstsq).
// Refusals { ok: false, analysis: 'dispersion_effects', reason }: design_missing, bad_design (row), too_few_factors,
// too_many_factors, too_large, bad_names, duplicate_names, y_missing, lengths_differ, missing_values, values_not_numbers,
// values_too_large, too_few_replicates (run), bad_location, bad_dispersion, bad_term (term), term_one_level (term),
// location_saturated, no_spread (run).
import { refuse, isList, plain, fin, MAX_SIZE, leastSquares, sd } from './sbkit.mjs';
import { isConstant, ssIsZero } from './zerotest.mjs';

const ID = 'dispersion_effects';

function readY(v) {
  if (v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v))) return 'missing_values';
  if (!fin(v)) return 'values_not_numbers';
  if (Math.abs(v) > MAX_SIZE) return 'values_too_large';
  return null;
}

export function dispersionEffects(input, options = {}) {
  const q = plain(input) ? input : {}, o = plain(options) ? options : {};
  const D = q.design;
  if (!isList(D) || !D.length || !isList(D[0])) return refuse(ID, 'design_missing');
  const n = D.length, k = D[0].length;
  if (n > 1e5) return refuse(ID, 'too_large');
  if (k < 2) return refuse(ID, 'too_few_factors', { min: 2 });
  if (k > 20) return refuse(ID, 'too_many_factors', { max: 20 });
  for (let i = 0; i < n; i++) {
    if (!isList(D[i]) || D[i].length !== k) return refuse(ID, 'bad_design', { row: i });
    for (const v of D[i]) if (v !== 1 && v !== -1) return refuse(ID, 'bad_design', { row: i });
  }
  let names = Array.from({ length: k }, (_, j) => String.fromCharCode(65 + j));
  if (q.names !== undefined && q.names !== null) {
    if (!isList(q.names) || q.names.length !== k) return refuse(ID, 'bad_names');
    const seen = new Set();
    for (const s of q.names) {
      if (typeof s !== 'string' || !s.length || s.length > 100 || s.includes(':') || s === '__proto__') return refuse(ID, 'bad_names');
      if (seen.has(s)) return refuse(ID, 'duplicate_names', { name: s });
      seen.add(s);
    }
    names = Array.from(q.names);
  }
  const index = new Map(names.map((s, j) => [s, j]));
  // a term -> its column of -1 and +1, or a refusal
  const column = (t, what) => {
    if (typeof t !== 'string') return refuse(ID, 'bad_' + what);
    const parts = t.split(':'), js = new Set();
    for (const p of parts) { if (!index.has(p) || js.has(index.get(p))) return refuse(ID, 'bad_term', { term: t }); js.add(index.get(p)); }
    const c = new Float64Array(n).fill(1);
    for (const j of js) for (let i = 0; i < n; i++) c[i] *= D[i][j];
    let plus = 0; for (const v of c) if (v > 0) plus++;
    if (plus === 0 || plus === n) return refuse(ID, 'term_one_level', { term: t });
    return { term: t, c };
  };
  const terms = (v, what, max) => {
    if (v === undefined || v === null) return names.map(s => column(s, what));
    if (!isList(v) || v.length > max) return [refuse(ID, 'bad_' + what)];
    return Array.from(v, t => column(t, what));
  };
  const nTerms = v => (isList(v) ? v.length : k);
  if (n * (nTerms(o.dispersion) + nTerms(o.location)) > 2e7 || n * (nTerms(o.location) + 1) ** 2 > 5e7) return refuse(ID, 'too_large');
  const disp = terms(o.dispersion, 'dispersion', 1000);
  for (const d of disp) if (!d.c) return d;
  const Y = q.y;
  if (!isList(Y)) return refuse(ID, 'y_missing');
  if (Y.length !== n) return refuse(ID, 'lengths_differ');
  const out = t => ({ term: t.term });
  if (Y.some(isList)) {
    // replicated: ln s per run
    let total = 0;
    for (let i = 0; i < n; i++) {
      if (!isList(Y[i])) return refuse(ID, 'too_few_replicates', { run: i });
      total += Y[i].length;
      if (total > 1e6) return refuse(ID, 'too_large');
      if (Y[i].length < 2) return refuse(ID, 'too_few_replicates', { run: i });
      for (const v of Y[i]) { const r = readY(v); if (r) return refuse(ID, r, { run: i }); }
    }
    const lns = Array.from(Y, r => {
      const a = Array.from(r), s = sd(a);   // relative test: decimal rounding is not spread
      return isConstant(a) || ssIsZero(s * s * (a.length - 1), a) ? null : Math.log(s);
    });
    const bad = lns.indexOf(null);
    if (bad >= 0) return refuse(ID, 'no_spread', { run: bad });
    const effects = disp.map(t => {
      let sp = 0, np = 0, sm = 0, nm = 0;
      for (let i = 0; i < n; i++) if (t.c[i] > 0) { sp += lns[i]; np++; } else { sm += lns[i]; nm++; }
      const effect = sp / np - sm / nm;
      return { ...out(t), effect, sdRatio: Math.exp(effect) };
    });
    return { method: 'replicated', lnS: lns, effects };
  }
  for (let i = 0; i < n; i++) { const r = readY(Y[i]); if (r) return refuse(ID, r, { run: i }); }
  const loc = terms(o.location, 'location', 200);
  for (const d of loc) if (!d.c) return d;
  const X = Array.from({ length: n }, (_, i) => [1, ...loc.map(t => t.c[i])]);
  const fit = leastSquares(X, Array.from(Y));
  if (n - fit.rank < 1) return refuse(ID, 'location_saturated');
  const e = fit.residuals, tiny = 1e-24 * (1 + fit.rss);
  const effects = disp.map(t => {
    let ssPlus = 0, ssMinus = 0;
    for (let i = 0; i < n; i++) if (t.c[i] > 0) ssPlus += e[i] * e[i]; else ssMinus += e[i] * e[i];
    const ok = ssPlus > tiny && ssMinus > tiny;
    return { ...out(t), ssPlus, ssMinus, fStar: ok ? Math.log(ssPlus / ssMinus) : null, ...(ok ? {} : { reason: 'zero_residuals' }) };
  });
  return { method: 'box_meyer', location: loc.map(t => t.term), coefficients: fit.coef, residualDf: n - fit.rank, residuals: e, effects };
}

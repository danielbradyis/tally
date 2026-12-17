// Tally engine, results: the interaction with its interval, in place of "it worked in one group and not in the other" (catalogue
// row 9.13). MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Aiken and West (1991) Multiple Regression: Testing and
// Interpreting Interactions, ch. 2 and 7 (simple slopes, their variances; logistic on the link scale); Johnson and Neyman (1936)
// and Bauer and Curran (2005) Multivar Behav Res 40:373-400 (the region of significance, roots of a quadratic); Gelman and Stern
// (2006) Am Stat 60:328-331 and Brookes et al. (2004) J Clin Epidemiol 57:229 (a difference in significance is not a significant
// difference); formulas only. engine/lm/slopes.mjs gives the same simple slopes and region for a fit from engine/lm; this file
// gives the whole report (each group's effect, their difference with its interval, the joint test) for linear and logistic models.
//   Model: y ~ 1 + x + G + x:G + covariates (group: labels, treatment coding, first level by sortLevels or groupReference as
//   reference), or y ~ 1 + x + w + x:w + covariates (moderator: numbers). x: numbers, or labels with two levels (0/1 for the
//   level other than the reference). outcome 'continuous': least squares, t on n - p df; 'binary' (y 0/1): logistic maximum
//   likelihood (Newton-Raphson), Wald z, every effect on the log-odds scale with its odds ratio beside.
//   Group: effect of x in group g = b_x + b_x:g (b_x in the reference), se from the coefficient covariance; difference from the
//   reference = b_x:g, with its interval; joint test of every x:g: Wald F (q, n - p) for least squares (equal to the nested-model
//   F), Wald chi-square (q) for logistic. separateVerdictsDiffer: one group's interval excludes 0 and another's includes it;
//   warning one_group_only_not_an_interaction when that happens and the joint test is not significant at 1 - level.
//   Moderator: simple slopes b_x + b_x:w w at the values `at` (default mean - SD, mean, mean + SD of w); Johnson-Neyman values,
//   where |b_x + b_x:w w| / se = critical (t or z): (b3^2 - c^2 V33) w^2 + 2 (b1 b3 - c^2 V13) w + b1^2 - c^2 V11 = 0;
//   significantOutside true: the slope differs from 0 outside [lower, upper], false: inside; always / never; the observed range
//   of w beside, as the region is read only within it.
// Input { y, x, group | moderator, covariates: { name: numbers } }. Options: outcome, level (0.5, 1), at (1 to 20 numbers),
//   reference (level of a label x), groupReference.
// Refusals { ok: false, analysis: 'interaction_interval', reason }: numbers() / labels() reasons (with column), lengths_differ,
//   modifier_needed (neither or both of group and moderator), bad_outcome, bad_level, bad_at, bad_reference, x_not_two_levels,
//   y_not_binary, no_spread (y, x, the moderator or a covariate constant; a group with one level), x_constant_in_group (with
//   group), aliased_columns, too_few_rows (below parameters + 2), too_many_columns (covariates above 20, groups above 20),
//   bad_column_name, perfect_fit (residual sum of squares zero, zerotest.mjs rssIsZero), separation (logistic estimates run away),
//   not_converged, too_large (rows x parameters^2 above 2e7; logistic at most 30 Newton steps).
import { refuse, numbers, plain, isList, mean, sd } from './sbkit.mjs';
import { labels } from './sb20kit.mjs';
import { nearConstant, rssIsZero, sumSquares } from './zerotest.mjs';
import { spdInverse, cdf, guard, badLabel } from './sb21kit.mjs';

// work: least squares costs rows x parameters^2 once; logistic up to MAX_IT Newton steps of that size
const ID = 'interaction_interval', MAX_WORK = 2e7, MAX_IT = 30;
export function createInteraction({ dist }) {
  function ols(X, y) {
    const n = y.length, p = X[0].length;
    const A = Array.from({ length: p }, () => new Array(p).fill(0)), r = new Array(p).fill(0);
    for (let i = 0; i < n; i++) { const xi = X[i]; for (let a = 0; a < p; a++) { r[a] += xi[a] * y[i]; for (let b = 0; b <= a; b++) A[a][b] += xi[a] * xi[b]; } }
    for (let a = 0; a < p; a++) for (let b = 0; b < a; b++) A[b][a] = A[a][b];
    const inv = spdInverse(A); if (!inv) return { reason: 'aliased_columns' };
    let beta = inv.map(row => row.reduce((s, v, j) => s + v * r[j], 0));
    // one step of iterative refinement on the residuals (normal equations lose digits)
    const res = y.map((v, i) => v - X[i].reduce((s, x, j) => s + x * beta[j], 0));
    const r2 = new Array(p).fill(0); for (let i = 0; i < n; i++) for (let a = 0; a < p; a++) r2[a] += X[i][a] * res[i];
    beta = beta.map((b, a) => b + inv[a].reduce((s, v, j) => s + v * r2[j], 0));
    let rss = 0; for (let i = 0; i < n; i++) { const f = X[i].reduce((s, x, j) => s + x * beta[j], 0); rss += (y[i] - f) ** 2; }
    const my = mean(y); let tss = 0; for (const v of y) tss += (v - my) ** 2;
    if (rssIsZero(rss, tss, sumSquares(y))) return { reason: 'perfect_fit' };
    const df = n - p, s2 = rss / df;
    return { beta, V: inv.map(row => row.map(v => v * s2)), df };
  }
  function logistic(X, y) {
    const n = y.length, p = X[0].length, L = cdf('logit', dist);
    let beta = new Array(p).fill(0), ll = -Infinity;
    const llOf = b => { let s = 0; for (let i = 0; i < n; i++) { const e = X[i].reduce((t, x, j) => t + x * b[j], 0); s += y[i] ? Math.log(L.F(e)) : Math.log(L.F(-e)); } return s; };
    // separation: a fitted log-odds beyond 30 (probability within 1e-13 of 0 or 1) at the maximum, or beyond 50 on the way
    const maxEta = b => { let m = 0; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(X[i].reduce((t, x, j) => t + x * b[j], 0))); return m; };
    ll = llOf(beta);
    for (let it = 0; it < MAX_IT; it++) {
      const A = Array.from({ length: p }, () => new Array(p).fill(0)), g = new Array(p).fill(0);
      for (let i = 0; i < n; i++) {
        const xi = X[i], e = xi.reduce((t, x, j) => t + x * beta[j], 0), mu = L.F(e), w = mu * (1 - mu);
        for (let a = 0; a < p; a++) { g[a] += xi[a] * (y[i] - mu); for (let b = 0; b <= a; b++) A[a][b] += w * xi[a] * xi[b]; }
      }
      for (let a = 0; a < p; a++) for (let b = 0; b < a; b++) A[b][a] = A[a][b];
      const inv = spdInverse(A); if (!inv) return { reason: 'separation' };
      const step = inv.map(row => row.reduce((s, v, j) => s + v * g[j], 0));
      const dec = step.reduce((s, v, j) => s + v * g[j], 0);
      if (dec < 1e-20 || dec < 1e-18 * Math.abs(ll)) return maxEta(beta) > 30 ? { reason: 'separation' } : { beta, V: inv, df: Infinity };
      let t = 1, ok = false;
      for (let h = 0; h < 50; h++, t /= 2) { const c = beta.map((b, j) => b + t * step[j]), l2 = llOf(c); if (l2 >= ll - 1e-12 * Math.abs(ll)) { beta = c; ll = l2; ok = true; break; } }
      if (!ok) break;
      if (maxEta(beta) > 50) return { reason: 'separation' };
    }
    return { reason: maxEta(beta) > 15 ? 'separation' : 'not_converged' };   // still climbing towards a probability of 0 or 1
  }
  function interaction(input, options = {}) {
    const q = plain(input) ? input : {}, o = plain(options) ? options : {};
    const outcome = o.outcome === undefined ? 'continuous' : o.outcome, level = o.level === undefined ? 0.95 : o.level;
    if (outcome !== 'continuous' && outcome !== 'binary') return refuse(ID, 'bad_outcome');
    if (!(typeof level === 'number' && level > 0.5 && level < 1)) return refuse(ID, 'bad_level');
    if ((q.group === undefined) === (q.moderator === undefined)) return refuse(ID, 'modifier_needed');
    const yv = numbers(q.y); if (yv.reason) return refuse(ID, yv.reason, { column: 'y' });
    const y = yv.values, n = y.length;
    if (outcome === 'binary' && y.some(v => v !== 0 && v !== 1)) return refuse(ID, 'y_not_binary');
    if (nearConstant(y)) return refuse(ID, 'no_spread', { column: 'y' });
    // x
    let x, xLevels = null;
    if (isList(q.x) && Array.from(q.x).some(v => typeof v === 'string')) {
      const l = labels(q.x, n); if (l.reason) return refuse(ID, l.reason, { column: 'x' });
      if (l.levels.length !== 2) return refuse(ID, 'x_not_two_levels');
      let ref = 0;
      if (o.reference !== undefined) { ref = l.levels.indexOf(String(o.reference)); if (ref < 0) return refuse(ID, 'bad_reference'); }
      x = Array.from(l.codes, c => +(c !== ref)); xLevels = { reference: l.levels[ref], compared: l.levels[1 - ref] };
    } else {
      const v = numbers(q.x); if (v.reason) return refuse(ID, v.reason, { column: 'x' });
      if (v.values.length !== n) return refuse(ID, 'lengths_differ', { column: 'x' });
      x = v.values;
    }
    if (nearConstant(x)) return refuse(ID, 'no_spread', { column: 'x' });
    // covariates
    const cov = [], covNames = [];
    if (q.covariates !== undefined) {
      if (!plain(q.covariates)) return refuse(ID, 'values_missing', { column: 'covariates' });
      const keys = Object.keys(q.covariates); if (keys.length > 20) return refuse(ID, 'too_many_columns');
      for (const k of keys) {
        if (badLabel(k)) return refuse(ID, 'bad_column_name');
        const v = numbers(q.covariates[k]); if (v.reason) return refuse(ID, v.reason, { column: k });
        if (v.values.length !== n) return refuse(ID, 'lengths_differ', { column: k });
        if (nearConstant(v.values)) return refuse(ID, 'no_spread', { column: k });
        cov.push(v.values); covNames.push(k);
      }
    }
    const crit = outcome === 'binary' ? dist.normInv(1 - (1 - level) / 2) : null;
    const fitWith = X => {
      const p = X[0].length;
      if (n < p + 2) return { reason: 'too_few_rows' };
      if (n * p * p > MAX_WORK) return { reason: 'too_large' };
      return outcome === 'binary' ? logistic(X, y) : ols(X, y);
    };
    const lin = (f, Lv) => { let e = 0, v = 0; for (let a = 0; a < Lv.length; a++) { e += Lv[a] * f.beta[a]; for (let b = 0; b < Lv.length; b++) v += Lv[a] * Lv[b] * f.V[a][b]; } return { e, se: Math.sqrt(Math.max(v, 0)) }; };
    const describe = (f, Lv, c) => {
      const { e, se } = lin(f, Lv), stat = e / se;
      const p = outcome === 'binary' ? 2 * dist.normSf(Math.abs(stat)) : dist.tTwoSided(stat, f.df);
      const out = { estimate: e, se, [outcome === 'binary' ? 'z' : 't']: stat, p, ci: [e - c * se, e + c * se] };
      if (outcome === 'binary') { out.oddsRatio = Math.exp(e); out.oddsRatioCi = out.ci.map(Math.exp); }
      return out;
    };
    const base = { ok: true, analysis: ID, outcome, level, n, x: xLevels ? { coding: 'two_levels', ...xLevels } : { coding: 'numeric' }, covariates: covNames };
    if (q.group !== undefined) {
      const g = labels(q.group, n); if (g.reason) return refuse(ID, g.reason, { column: 'group' });
      const k = g.levels.length;
      if (k < 2) return refuse(ID, 'no_spread', { column: 'group' });
      if (k > 20) return refuse(ID, 'too_many_columns');
      let ref = 0;
      if (o.groupReference !== undefined) { ref = g.levels.indexOf(String(o.groupReference)); if (ref < 0) return refuse(ID, 'bad_reference'); }
      for (let l = 0; l < k; l++) if (nearConstant(x.filter((_, i) => g.codes[i] === l))) return refuse(ID, 'x_constant_in_group', { group: g.levels[l].slice(0, 80) });
      const others = [...Array(k).keys()].filter(l => l !== ref);
      // columns: 1, x, D_g (g != ref), x D_g, covariates
      const X = Array.from({ length: n }, (_, i) => [1, x[i], ...others.map(l => +(g.codes[i] === l)), ...others.map(l => x[i] * +(g.codes[i] === l)), ...cov.map(c => c[i])]);
      const f = fitWith(X); if (f.reason) return refuse(ID, f.reason);
      const p = X[0].length, c = crit ?? dist.tInv(1 - (1 - level) / 2, f.df);
      const unit = j => Array.from({ length: p }, (_, a) => +(a === j));
      const effects = g.levels.map((lvl, l) => { const Lv = unit(1); if (l !== ref) Lv[2 + others.length + others.indexOf(l)] = 1; return { group: lvl, ...describe(f, Lv, c) }; });
      const differences = others.map((l, j) => ({ group: g.levels[l], reference: g.levels[ref], ...describe(f, unit(2 + others.length + j), c) }));
      // joint Wald test of every x:g
      const idx = others.map((_, j) => 2 + others.length + j), b = idx.map(j => f.beta[j]), Vs = idx.map(a => idx.map(bb => f.V[a][bb])), Vi = spdInverse(Vs);
      if (!Vi) return refuse(ID, 'aliased_columns');
      let w = 0; for (let a = 0; a < b.length; a++) for (let d = 0; d < b.length; d++) w += b[a] * Vi[a][d] * b[d];
      const qd = b.length, joint = outcome === 'binary' ? { chi2: w, df: qd, p: dist.chi2Sf(w, qd) } : { F: w / qd, df1: qd, df2: f.df, p: dist.fSf(w / qd, qd, f.df) };
      const sig = effects.map(e => e.ci[0] > 0 || e.ci[1] < 0), differ = sig.some(s => s) && sig.some(s => !s);
      return { ...base, modifier: 'group', reference: g.levels[ref], counts: Array.from(g.counts), effects, differences, interaction: joint,
        separateVerdictsDiffer: differ, df: Number.isFinite(f.df) ? f.df : null, critical: c,
        warnings: differ && !(joint.p < 1 - level) ? ['one_group_only_not_an_interaction'] : [] };
    }
    const mv = numbers(q.moderator); if (mv.reason) return refuse(ID, mv.reason, { column: 'moderator' });
    const w = mv.values; if (w.length !== n) return refuse(ID, 'lengths_differ', { column: 'moderator' });
    if (nearConstant(w)) return refuse(ID, 'no_spread', { column: 'moderator' });
    let at;
    if (o.at !== undefined) {
      if (!Array.isArray(o.at) || o.at.length < 1 || o.at.length > 20 || !o.at.every(v => typeof v === 'number' && Number.isFinite(v))) return refuse(ID, 'bad_at');
      at = o.at.slice();
    } else { const m = mean(w), s = sd(w); at = [m - s, m, m + s]; }
    const X = Array.from({ length: n }, (_, i) => [1, x[i], w[i], x[i] * w[i], ...cov.map(c => c[i])]);
    const f = fitWith(X); if (f.reason) return refuse(ID, f.reason);
    const p = X[0].length, c = crit ?? dist.tInv(1 - (1 - level) / 2, f.df);
    const slopes = at.map(v => { const Lv = new Array(p).fill(0); Lv[1] = 1; Lv[3] = v; return { at: v, ...describe(f, Lv, c) }; });
    const Lint = new Array(p).fill(0); Lint[3] = 1;
    const b1 = f.beta[1], b3 = f.beta[3], V = f.V, c2 = c * c;
    const A = b3 * b3 - c2 * V[3][3], B = 2 * (b1 * b3 - c2 * V[1][3]), C = b1 * b1 - c2 * V[1][1], disc = B * B - 4 * A * C;
    const jn = { lower: null, upper: null, significantOutside: null, always: false, never: false, critical: c };
    if (!(disc > 0) || A === 0) { if (A > 0 || (A === 0 && C > 0)) jn.always = true; else jn.never = true; }
    else { const s = -0.5 * (B + Math.sign(B || 1) * Math.sqrt(disc)), r = [s / A, C / s].sort((u, v) => u - v); jn.lower = r[0]; jn.upper = r[1]; jn.significantOutside = A > 0; }
    let lo = Infinity, hi = -Infinity; for (const v of w) { if (v < lo) lo = v; if (v > hi) hi = v; }
    return { ...base, modifier: 'moderator', slopes, interaction: describe(f, Lint, c), johnsonNeyman: { ...jn, observedRange: [lo, hi] },
      df: Number.isFinite(f.df) ? f.df : null, critical: c, warnings: [] };
  }
  return { interaction: guard(ID, interaction) };
}

// Statistics batch 15 (8 Dec 2026): design of experiments. References: refs-sb15.json, made by make_refs_sb15.py (NumPy
// 2.5, SciPy 1.18.1, statsmodels 0.15.0), Cornell (2002) Table 2.3 published fit, and design properties checked here from
// their definitions. Tolerances: closed-form fits 1e-9 relative; REML fits 1e-5; designs exact (whole-number properties).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs-sb15.json', import.meta.url), 'utf8'));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);
const nearAll = (got, want, tol, what) => { assert.equal(got.length, want.length, what + ' length'); want.forEach((w, i) => near(got[i], w, tol, `${what} ${i}`)); };
const A = await load();
const fitMatches = (g, r, what) => {
  nearAll(g.coefficients.map(c => c.estimate), r.coef, 1e-9, what + ' coef'); nearAll(g.coefficients.map(c => c.se), r.se, 1e-9, what + ' se');
  nearAll(g.coefficients.map(c => c.p), r.p, 1e-8, what + ' p'); nearAll(g.coefficients.map(c => c.interval[0]), r.lo, 1e-9, what + ' lo');
  near(g.anova[0].F, r.F, 1e-9, what + ' F'); near(g.anova.find(a => a.source === 'residual').ss, r.rss, 1e-9, what + ' rss');
};

test('3.14 mixture designs: lattice and centroid points, pseudo-components', () => {
  const choose = (n, k) => { let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return Math.round(r); };
  for (const [q, m] of [[3, 2], [3, 3], [4, 3], [5, 2], [6, 4]]) {
    const g = A.mixture_design({ q, degree: m });
    assert.equal(g.runs, choose(q + m - 1, m));
    const keys = new Set(g.points.map(p => p.map(v => Math.round(v * m)).join(',')));
    assert.equal(keys.size, g.runs, 'distinct');
    for (const p of g.points) { assert.ok(Math.abs(p.reduce((s, v) => s + v, 0) - 1) < 1e-12); for (const v of p) assert.ok(Math.abs(v * m - Math.round(v * m)) < 1e-12 && v >= 0); }
  }
  const c = A.mixture_design({ q: 4, design: 'centroid' });
  assert.equal(c.runs, 15);
  for (const p of c.points) { const nz = p.filter(v => v > 0); assert.ok(nz.every(v => Math.abs(v - 1 / nz.length) < 1e-12)); }
  const l = A.mixture_design({ q: 3, degree: 2, lower: [0.1, 0.2, 0.3] });
  for (const [z, x] of l.points.map((z, i) => [z, l.proportions[i]])) z.forEach((v, i) => near(x[i], [0.1, 0.2, 0.3][i] + 0.4 * v, 1e-14, 'pseudo'));
  assert.equal(A.mixture_design({}).reason, 'q_needed');
  assert.equal(A.mixture_design({ q: 3, lower: [0.5, 0.3, 0.2] }).reason, 'lower_bounds_sum_to_one_or_more');
  assert.equal(A.mixture_design({ q: 12, degree: 6 }).reason, 'too_many_points');
  assert.equal(A.mixture_design({ q: 3, names: ['a', '__proto__', 'c'] }).reason, 'bad_names');
});

test('3.14 Scheffe fits equal statsmodels OLS and Cornell Table 2.3', () => {
  const r = REF.cornell, g = A.mixture_fit({ x: r.x, y: r.y });
  assert.equal(g.ok, true); fitMatches(g, r.quadratic, 'cornell');
  nearAll(g.coefficients.map(c => c.estimate), [11.7, 9.4, 16.4, 19.0, 11.4, -9.6], 1e-9, 'Cornell published');
  const m = REF.mix4;
  fitMatches(A.mixture_fit({ x: m.x, y: m.y }, { model: 'special_cubic' }), m.special_cubic, 'special cubic');
  const lin = A.mixture_fit({ x: m.x, y: m.y }, { model: 'linear' });
  fitMatches(lin, m.linear, 'linear');
  const pe = lin.anova.find(a => a.source === 'pure_error'); near(pe.ss, m.pureSS, 1e-9, 'pure error'); assert.equal(pe.df, m.pureDf);
  assert.equal(A.mixture_fit({ x: { a: [0.5, 1], b: [0.4, 0] }, y: [1, 2] }).reason, 'rows_not_proportions');
  assert.equal(A.mixture_fit({ x: r.x, y: r.y }, { model: 'quartic' }).reason, 'bad_model');
});

test('3.14 robust parameter design: mean and ln variance models and S/N ratios equal NumPy and statsmodels', () => {
  const r = REF.robust;
  const g = A.robust_parameter_design({ factors: r.factors, y: r.y }, { snr: 'nominal' });
  assert.equal(g.ok, true);
  nearAll(g.perRun.map(u => u.mean), r.mean, 1e-12, 'mean'); nearAll(g.perRun.map(u => u.variance), r.var, 1e-10, 'var');
  nearAll(g.meanModel.coefficients.map(c => c.estimate), r.meanCoef, 1e-9, 'mean coef'); nearAll(g.meanModel.coefficients.map(c => c.se), r.meanSe, 1e-9, 'mean se');
  nearAll(g.lnVarianceModel.coefficients.map(c => c.estimate), r.lnVarCoef, 1e-9, 'lnvar coef'); nearAll(g.lnVarianceModel.coefficients.map(c => c.p), r.lnVarP, 1e-8, 'lnvar p');
  nearAll(g.perRun.map(u => u.snr), r.snrNominal, 1e-10, 'snr nominal');
  nearAll(A.robust_parameter_design({ factors: r.factors, y: r.y }, { snr: 'larger' }).perRun.map(u => u.snr), r.snrLarger, 1e-10, 'snr larger');
  nearAll(A.robust_parameter_design({ factors: r.factors, y: r.y }, { snr: 'smaller' }).perRun.map(u => u.snr), r.snrSmaller, 1e-10, 'snr smaller');
  assert.equal(A.robust_parameter_design({ factors: r.factors, y: r.y }).snrModel, undefined);
  assert.equal(A.robust_parameter_design({ factors: r.factors, y: r.y }, { snr: 'loud' }).reason, 'bad_snr');
});
// log det of X'X computed here (Gaussian elimination), for checking designs a file returns
function logDet(rows) {
  const p = rows[0].length, M = Array.from({ length: p }, (_, a) => Array.from({ length: p }, (_, b) => rows.reduce((s, r) => s + r[a] * r[b], 0)));
  let ld = 0;
  for (let c = 0; c < p; c++) {
    let piv = c; for (let r = c + 1; r < p; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    [M[c], M[piv]] = [M[piv], M[c]]; if (!(Math.abs(M[c][c]) > 1e-12)) return -Infinity; ld += Math.log(Math.abs(M[c][c]));
    for (let r = c + 1; r < p; r++) { const f = M[r][c] / M[c][c]; for (let k = c; k < p; k++) M[r][k] -= f * M[c][k]; }
  }
  return ld;
}
const expand = (x, kind) => { const k = x.length, r = [1, ...x];
  if (kind !== 'linear') for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) r.push(x[i] * x[j]);
  if (kind === 'quadratic') for (let i = 0; i < k; i++) r.push(x[i] * x[i]);
  return r; };

test('3.21 D-optimal exchange reaches the exhaustive optimum of NumPy; reported log det recomputed', () => {
  for (const c of REF.dopt) for (const seed of [1, 7]) {
    const g = A.d_optimal_design({ factors: c.factors, model: c.model, runs: c.runs, seed });
    assert.equal(g.ok, true);
    near(g.logDetXtX, c.best, 1e-9, `optimum ${JSON.stringify(c.factors)} n=${c.runs}`);
    near(logDet(g.design.map(x => expand(x, c.model))), g.logDetXtX, 1e-9, 'recomputed');
    const levels = Object.values(c.factors);
    for (const x of g.design) x.forEach((v, i) => assert.ok(levels[i].includes(v)));
  }
  const ff = A.d_optimal_design({ factors: { A: [-1, 1], B: [-1, 1], C: [-1, 1] }, model: 'interaction', runs: 8 });
  near(ff.dEfficiency, 100, 1e-12, 'full factorial D-efficiency');
  const t = A.d_optimal_design({ candidates: { a: [0, 1, 2, 3, 0, 1], b: [0, 0, 1, 1, 2, 3] }, terms: ['a', 'b', 'a:b'], runs: 5 });
  assert.equal(t.ok, true); assert.equal(t.terms.join(','), '(Intercept),a,b,a:b');
  assert.equal(A.d_optimal_design({ factors: { A: [-1, 1] }, runs: 1 }).reason, 'too_few_runs');
  assert.equal(A.d_optimal_design({ factors: { A: [-1, 1] }, seed: -1 }).reason, 'bad_seed');
  assert.equal(A.d_optimal_design({ factors: { A: [-1, 1] }, terms: ['A', 'Z'] }).reason, 'unknown_factor_in_term');
  assert.equal(A.d_optimal_design({ factors: JSON.parse('{"__proto__": [1, 2]}') }).reason, 'bad_name');
});

test('3.21 D-optimal work cap: a large search stops under 5 s on several seeds', () => {
  const L = [-1, -0.5, 0, 0.5, 1];
  for (const seed of [1, 2, 3]) {
    const t0 = Date.now(), g = A.d_optimal_design({ factors: { A: L, B: L, C: L, D: L, E: L, F: [-1, 0, 1] }, starts: 100, seed });
    assert.equal(g.ok, true); assert.ok(Date.now() - t0 < 5000, 'time ' + (Date.now() - t0));
  }
});
test('3.25 definitive screening designs: conference property, orthogonality to second-order terms, Paley matrices of NumPy', () => {
  for (const m of [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 15, 16, 20, 21, 24, 27, 30, 48]) for (const fakeFactors of [0, 2]) {
    if (m + fakeFactors > 50) continue;
    const g = A.definitive_screening_design({ m, fakeFactors });
    assert.equal(g.ok, true, 'm ' + m);
    const D = g.design, n = g.conferenceOrder;
    assert.equal(D.length, 2 * n + 1); assert.ok(n >= m + fakeFactors);
    if (fakeFactors === 0 && m % 2 === 0 && ![16, 22, 28, 34, 36, 40, 46].includes(m)) assert.equal(D.length, 2 * m + 1);
    if (fakeFactors === 0 && m % 2 === 1 && ![15, 21, 27, 33, 35, 39, 45].includes(m)) assert.equal(D.length, 2 * m + 3);
    const col = (f) => D.map(f), dotc = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
    // the first n rows are n x m of a conference matrix: columns orthogonal, n - 1 nonzero entries each
    const top = D.slice(0, n);
    for (let i = 0; i < m; i++) {
      assert.equal(top.filter(r => r[i] === 0).length, 1, 'one zero per column');
      for (let j = i + 1; j < m; j++) assert.equal(dotc(top.map(r => r[i]), top.map(r => r[j])), 0, 'C\'C');
      const xi = col(r => r[i]);
      for (let a = 0; a < m; a++) { assert.equal(dotc(xi, col(r => r[a] * r[a])), 0, 'main vs quadratic');
        for (let b = a + 1; b < m; b++) assert.equal(dotc(xi, col(r => r[a] * r[b])), 0, 'main vs interaction'); }
    }
  }
  // the order-6, 8, 12, 14 matrices equal the Paley matrices built in Python (Euler's criterion)
  for (const [n, C] of Object.entries(REF.conference)) assert.deepEqual(A.definitive_screening_design({ m: +n }).design.slice(0, +n), C);
  assert.equal(A.definitive_screening_design({ m: 1 }).reason, 'bad_m');
  assert.equal(A.definitive_screening_design({ m: 6, fakeFactors: 1.5 }).reason, 'bad_fake_factors');
});

test('3.25 definitive screening fit equals statsmodels OLS (main effects; requested second-order terms)', () => {
  const r = REF.dsd, g = A.definitive_screening_fit({ factors: r.factors, y: r.y });
  assert.equal(g.ok, true); assert.equal(g.model, 'main_effects');
  nearAll(g.coefficients.map(c => c.estimate), r.main.coef, 1e-9, 'coef'); nearAll(g.coefficients.map(c => c.se), r.main.se, 1e-9, 'se');
  nearAll(g.coefficients.map(c => c.p), r.main.p, 1e-8, 'p'); near(g.anova[0].F, r.main.F, 1e-9, 'F');
  const h = A.definitive_screening_fit({ factors: r.factors, y: r.y }, { terms: ['A:A', 'A:C'] });
  nearAll(h.coefficients.map(c => c.estimate), r.quad.coef, 1e-9, 'quad coef'); nearAll(h.coefficients.map(c => c.se), r.quad.se, 1e-9, 'quad se');
  assert.equal(A.definitive_screening_fit({ factors: r.factors, y: r.y }, { terms: ['A:Z'] }).reason, 'bad_term');
});
// properties of a resolvable block design read from its plots: each treatment once per replicate, block sizes k,
// concurrence histogram
function blockProps(g) {
  const reps = new Map(), blocks = new Map();
  for (const p of g.plots) {
    if (!reps.has(p.replicate)) reps.set(p.replicate, []); reps.get(p.replicate).push(p.treatment);
    const key = p.replicate + ':' + p.block; if (!blocks.has(key)) blocks.set(key, []); blocks.get(key).push(p.treatment);
  }
  for (const ts of reps.values()) assert.deepEqual([...ts].sort((a, b) => a - b), Array.from({ length: g.v }, (_, i) => i + 1));
  for (const b of blocks.values()) assert.equal(b.length, g.k);
  const M = new Map();
  for (const b of blocks.values()) for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) { const key = Math.min(b[i], b[j]) * 1e5 + Math.max(b[i], b[j]); M.set(key, (M.get(key) || 0) + 1); }
  const h = { 0: g.v * (g.v - 1) / 2 - M.size };
  for (const c of M.values()) h[c] = (h[c] || 0) + 1;
  return h;
}

test('3.15 alpha designs: resolvable, concurrences, efficiency factor of NumPy for alpha(0,1) arrays', () => {
  for (const c of REF.alpha) {
    const g = A.alpha_design({ v: c.v, k: c.k, r: c.r, seed: 3 });
    assert.equal(g.ok, true); assert.equal(g.method, 'alpha_0_1');
    const h = blockProps(g);
    assert.deepEqual(Object.fromEntries(Object.entries(h).filter(([, n]) => n)), c.conc);
    near(g.efficiencyFactor, c.E, 1e-9, 'E');
  }
  for (const [v, k, r] of [[30, 5, 3], [24, 4, 3], [36, 6, 4], [12, 3, 3], [60, 6, 2]]) {
    const g = A.alpha_design({ v, k, r });
    assert.equal(g.ok, true);
    const h = blockProps(g);
    assert.deepEqual(Object.fromEntries(Object.entries(h).filter(([, n]) => n).map(([a, b]) => [a, b])), Object.fromEntries(Object.entries(g.concurrences).map(([a, b]) => [a, b])));
    if ((k - 1) * r <= Math.ceil(v / k) && v / k !== 6) assert.ok(g.maxConcurrence <= 1, `${v} ${k} ${r}`);
  }
  for (const seed of [1, 2, 3]) { const t0 = Date.now(); const g = A.alpha_design({ v: 1000, k: 25, r: 4, seed, searches: 200000 }); assert.equal(g.ok, true); assert.ok(Date.now() - t0 < 5000, 'time'); }
  assert.equal(A.alpha_design({ v: 21, k: 4 }).reason, 'v_not_a_multiple_of_k');
  assert.equal(A.alpha_design({ v: 20, k: 5 }).reason, 'block_size_over_blocks_per_replicate');
});

test('3.15 alpha analysis: fixed blocks equal statsmodels OLS; random blocks equal statsmodels MixedLM (REML)', () => {
  const r = REF.alphaFit, d = { y: r.y, treatment: r.treatment, block: r.block, replicate: r.replicate };
  const f = A.incomplete_block_analysis(d, { blocks: 'fixed' });
  assert.equal(f.ok, true);
  nearAll(f.adjustedMeans.map(m => m.mean), r.fixed.means, 1e-9, 'fixed means'); nearAll(f.adjustedMeans.map(m => m.se), r.fixed.se, 1e-9, 'fixed se');
  near(f.sed.mean, r.fixed.sedMean, 1e-9, 'sed'); near(f.sed.max, r.fixed.sedMax, 1e-9, 'sed max');
  near(f.treatmentTest.F, r.fixed.F, 1e-9, 'F'); assert.equal(f.treatmentTest.df2, r.fixed.df2); near(f.residualVariance, r.fixed.sigma2, 1e-9, 's2');
  const g = A.incomplete_block_analysis(d);
  assert.equal(g.ok, true, JSON.stringify(g));
  nearAll(g.adjustedMeans.map(m => m.mean), r.random.means, 1e-5, 'random means'); nearAll(g.adjustedMeans.map(m => m.se), r.random.se, 1e-5, 'random se');
  near(g.blockVariance, r.random.blockVar, 1e-5, 'block var'); near(g.residualVariance, r.random.sigma2, 1e-5, 'resid var'); near(g.sed.mean, r.random.sedMean, 1e-5, 'sed');
  assert.equal(A.incomplete_block_analysis(d, { blocks: 'mixed' }).reason, 'bad_blocks');
});

test('3.15 augmented designs: layout, and adjusted means and four SEDs equal statsmodels OLS', () => {
  const g = A.augmented_design({ checks: ['A', 'B', 'C'], entries: 10, blocks: 4, seed: 9 });
  assert.equal(g.ok, true); assert.deepEqual([...g.blockSizes].sort(), [5, 5, 6, 6]);
  for (let b = 1; b <= 4; b++) assert.deepEqual(g.plots.filter(p => p.block === b && p.check).map(p => p.treatment).sort(), ['A', 'B', 'C']);
  assert.equal(new Set(g.plots.filter(p => !p.check).map(p => p.treatment)).size, 10);
  const r = REF.augmented, h = A.augmented_analysis({ y: r.y, treatment: r.treatment, block: r.block });
  assert.equal(h.ok, true); assert.deepEqual(h.checks, ['c1', 'c2', 'c3']);
  for (const m of h.adjustedMeans) near(m.mean, r.lsmeans[m.treatment], 1e-9, 'lsmean ' + m.treatment);
  for (const k of Object.keys(r.sed)) near(h.sed[k], r.sed[k], 1e-9, 'sed ' + k);
  near(h.residualVariance, r.sigma2, 1e-9, 's2'); assert.equal(h.residualDf, r.df);
  assert.equal(A.augmented_analysis({ y: r.y, treatment: r.treatment, block: r.block }, { checks: ['zz'] }).reason, 'check_not_in_data');
});
test('3.24 p-rep designs: counts of NumPy, copies in different blocks, balance', () => {
  for (const c of REF.prep) for (const seed of [1, 2]) {
    const g = A.p_rep_design({ entries: c.entries, fraction: c.fraction, blocks: c.blocks, checks: c.checks, seed });
    assert.equal(g.ok, true); assert.equal(g.nDuplicated, c.d);
    assert.deepEqual([...g.blockSizes].sort((a, b) => a - b), c.sizes); assert.deepEqual([...g.duplicatesPerBlock].sort((a, b) => a - b), c.dups);
    const where = new Map();
    for (const p of g.plots) if (!p.check) { if (!where.has(p.entry)) where.set(p.entry, []); where.get(p.entry).push(p.block); }
    assert.equal(where.size, c.entries);
    for (const [x, bl] of where) { assert.equal(bl.length, g.duplicated.includes(x) ? 2 : 1); if (bl.length === 2) assert.notEqual(bl[0], bl[1]); }
    for (let b = 1; b <= c.blocks; b++) assert.equal(g.plots.filter(p => p.block === b && p.check).length, c.checks);
    assert.ok(g.blockPairs.max - g.blockPairs.min <= 2, 'pairs ' + JSON.stringify(g.blockPairs));
  }
  const f = A.p_rep_design({ entries: ['a', 'b', 'c', 'd', 'e'], replicated: ['a', 'b', 'c'], fraction: 0.2 });
  assert.equal(f.nDuplicated, 3); assert.deepEqual([...f.duplicated].sort(), ['a', 'b', 'c']);
  const t0 = Date.now(); assert.equal(A.p_rep_design({ entries: 10000, fraction: 1, blocks: 500 }).ok, true); assert.ok(Date.now() - t0 < 5000);
  assert.equal(A.p_rep_design({ entries: 20, fraction: 0 }).reason, 'bad_fraction');
  assert.equal(A.p_rep_design({ entries: 20, replicated: ['zz'] }).reason, 'bad_replicated');
});

// Review polish (9 Dec 2026): a fit that leaves only rounding (exactly additive decimals) is refused as
// no_residual_variation (zerotest.mjs), and smaller-the-better S/N with an all-zero run has its own reason.
test('exact decimal fits refuse as no_residual_variation; S/N smaller with an all-zero run', () => {
  const idx = a => { const m = new Map(); return a.map(v => { if (!m.has(v)) m.set(v, m.size); return m.get(v); }); };
  const r = REF.alphaFit, ti = idx(r.treatment), bi = idx(r.block.map((b, i) => r.replicate[i] + '/' + b));
  const y = ti.map((t, i) => 0.1 * t + 0.3 * bi[i] + 0.7);
  assert.equal(A.incomplete_block_analysis({ y, treatment: r.treatment, block: r.block, replicate: r.replicate }, { blocks: 'fixed' }).reason, 'no_residual_variation');
  const g = REF.augmented, at = idx(g.treatment), ab = idx(g.block);
  assert.equal(A.augmented_analysis({ y: at.map((t, i) => 0.1 * t + 0.3 * ab[i]), treatment: g.treatment, block: g.block }).reason, 'no_residual_variation');
  const c = REF.cornell, names = Object.keys(c.x);
  const my = c.y.map((_, i) => names.reduce((s, k, j) => s + (0.1 + 0.2 * j) * c.x[k][i], 0));
  assert.equal(A.mixture_fit({ x: c.x, y: my }, { model: 'linear' }).reason, 'no_residual_variation');
  const d = REF.dsd, fn = Object.keys(d.factors);
  assert.equal(A.definitive_screening_fit({ factors: d.factors, y: d.y.map((_, i) => fn.reduce((s, k, j) => s + 0.1 * (j + 1) * d.factors[k][i], 0.3)) }).reason, 'no_residual_variation');
  const rb = REF.robust, yz = rb.y.map((a, i) => (i === 0 ? a.map(() => 0) : a));
  const s = A.robust_parameter_design({ factors: rb.factors, y: yz }, { snr: 'smaller' });
  assert.equal(s.ok, true, s.reason); assert.equal(s.snrModel, null); assert.equal(s.snrReason, 'all_responses_zero');
});

// Science review (9 Dec 2026): magnitude floor (zerotest.mjs). An exact fit on data with a large mean and a small spread
// leaves storage rounding (about 1e-16 x |y| per value), far above 1e-20 x tss; it must still refuse.
test('exact fits on large-mean, small-spread data refuse as no_residual_variation', () => {
  const idx = a => { const m = new Map(); return a.map(v => { if (!m.has(v)) m.set(v, m.size); return m.get(v); }); };
  const r = REF.alphaFit, ti = idx(r.treatment), bi = idx(r.block.map((b, i) => r.replicate[i] + '/' + b));
  const y = ti.map((t, i) => 1e6 + 0.001 * t + 0.003 * bi[i]);
  assert.equal(A.incomplete_block_analysis({ y, treatment: r.treatment, block: r.block, replicate: r.replicate }, { blocks: 'fixed' }).reason, 'no_residual_variation');
  const g = REF.augmented, at = idx(g.treatment), ab = idx(g.block);
  assert.equal(A.augmented_analysis({ y: at.map((t, i) => 1e6 + 0.001 * t + 0.003 * ab[i]), treatment: g.treatment, block: g.block }).reason, 'no_residual_variation');
  const c = REF.cornell, names = Object.keys(c.x);
  const my = c.y.map((_, i) => names.reduce((s, k, j) => s + (1e6 + 0.001 * j) * c.x[k][i], 0));
  assert.equal(A.mixture_fit({ x: c.x, y: my }, { model: 'linear' }).reason, 'no_residual_variation');
  const d = REF.dsd, fn = Object.keys(d.factors);
  assert.equal(A.definitive_screening_fit({ factors: d.factors, y: d.y.map((_, i) => fn.reduce((s, k, j) => s + 0.001 * (j + 1) * d.factors[k][i], 1e6)) }).reason, 'no_residual_variation');
  const rb = REF.robust, rn = Object.keys(rb.factors);
  const ry = rb.y.map((a, i) => { const m = rn.reduce((s, k, j) => s + 0.001 * (j + 1) * rb.factors[k][i], 1e6); return a.map((_, h) => m + 0.5 * (h - (a.length - 1) / 2)); });
  assert.equal(A.robust_parameter_design({ factors: rb.factors, y: ry }).reason, 'no_residual_variation');
  // real noise of SD 1e-3 on the same mean still fits
  const noisy = A.definitive_screening_fit({ factors: d.factors, y: d.y.map(v => 1e6 + 1e-3 * (v - d.y[0])) });
  assert.equal(noisy.ok, true, noisy.reason);
});

// job stats-g3-s3 (10 Dec 2026): the I value of a D-optimal design, as the I-optimal door gives it, against NumPy on unique D-optimal designs
// (refs-g3s3-ivalue.json, make_refs_g3s3_ivalue.py); aTrace is trace((X'X)^-1), the A value of optimal_design
test('3.21 D-optimal iValue equals NumPy on unique optimal designs; aTrace is the trace of the inverse', () => {
  const IV = JSON.parse(readFileSync(new URL('./refs-g3s3-ivalue.json', import.meta.url), 'utf8'));
  for (const c of IV.cases) {
    const g = A.d_optimal_design({ factors: c.factors, model: c.model, runs: c.runs });
    assert.equal(g.ok, true, g.reason);
    assert.deepEqual(g.design.map(r => r.join(',')).sort(), c.design.map(r => r.join(',')).sort(), 'the unique optimum');
    near(g.iValue, c.I, 1e-12, 'I value'); assert.equal(g.iBasis, 'region');
    near(g.aTrace, g.aValue * g.p / g.runs, 1e-12, 'aTrace');
  }
});

// fix round 1: the I value is the region I-criterion trace(W (X'X)^-1), W the moments of the uniform distribution over the box
// of the factors' ranges (NumPy by Gauss-Legendre quadrature, refs-g3s3-ivalue.json 'region'); the I-optimal search reaches the
// exhaustive optimum (2 factors quadratic 8 runs: 0.521795 over 12,870 designs; the engine's D design 0.744444 or 0.561111,
// looked up by its rows); the same in raw units (invariant under coding); a candidate list keeps the candidate average.
test('3.21 region I value: D and I designs against NumPy; raw units; candidate lists averaged over the candidates', () => {
  const IV = JSON.parse(readFileSync(new URL('./refs-g3s3-ivalue.json', import.meta.url), 'utf8'));
  const key = d => d.map(r => r.map(v => String(Number(v)).replace(/^(-?\d+)$/, '$1.0')).join(',')).sort().join(';');
  for (const c of IV.region) {
    const g = A.d_optimal_design({ factors: c.factors, model: c.model, runs: c.runs });
    assert.equal(g.ok, true, g.reason);
    const want = c.IofD[key(g.design)];
    assert.ok(want !== undefined, `${c.name}: the engine's D design is one of the D-optimal designs`);
    near(g.iValue, want, 1e-9, `${c.name} I of D`);
    const o = A.optimal_design({ criterion: 'I', factors: c.factors, model: c.model, runs: c.runs, starts: 20 });
    assert.equal(o.ok, true, o.reason); assert.equal(o.iBasis, 'region');
    near(o.value, c.Iopt, 1e-9, `${c.name} I optimum`); near(o.iValue, o.value, 1e-12, 'iValue is the value');
  }
  near(IV.region[0].Iopt, 0.521795, 1e-6, 'brief value');
  // a candidate list: the mean of d(x) over the candidates
  const cands = { a: [-1, 0, 1, -1, 1, 0], b: [-1, -1, 0, 1, 1, 0.5] };
  const g = A.d_optimal_design({ candidates: cands, model: 'linear', runs: 4 });
  assert.equal(g.iBasis, 'candidates');
  const o = A.optimal_design({ criterion: 'I', candidates: cands, model: 'linear', runs: 4 });
  assert.equal(o.iBasis, 'candidates');
});

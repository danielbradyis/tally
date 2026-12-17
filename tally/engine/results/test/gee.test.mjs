// results/gee.mjs (clustered) against R 4.3.3: gee::gee 4.13-26 (fit, alpha, dispersion, robust and naive SE),
// geepack::geeglm 1.3.10 (coefficients and robust SE with its own alpha held fixed), and a base-R
// Mancl-DeRouen computation written from the paper (MD SE, t on G - p, limits, P). Numbers in refs-gee.json,
// made by make_refs_gee.R on invented data. Run: npm test (from tally/engine/results).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../gee.mjs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createGee } from '../../gee/gee.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs-gee.json', import.meta.url)));
const C = await load();
const gee = createGee({ la: await loadLinalg(readFileSync(new URL('../../linalg/pkg/tally_linalg.wasm', import.meta.url))), dist: await loadDist() });
const near = (got, want, rel, what) => assert.ok(Math.abs(got - want) <= 1e-12 + rel * Math.abs(want), `${what}: ${got} vs ${want}`);
const rowsOf = d => d.y.map((v, i) => ({ group: d.group[i], holder: d.holder[i], value: v }));
const OUT = { binomial: 'binary', poisson: 'count', gaussian: 'measure' };
const MEAS = { binomial: 'odds_ratio', poisson: 'rate_ratio', gaussian: 'difference' };
const dataOf = c => ({ groups: ['control', 'treated'], rows: rowsOf(c.data) });

for (const c of REF.cases) {
  test(`${c.id}: effect, MD interval and P against base R on gee::gee's fit`, () => {
    const r = C.clustered(dataOf(c), { outcome: OUT[c.family] });
    assert.ok(r.ok, r.reason);
    assert.equal(r.effect.measure, MEAS[c.family]); const L = c.family === 'gaussian' ? v => v : Math.log;
    assert.equal(r.effect.method, 'gee_exchangeable_md'); assert.equal(r.model.correlation, 'exchangeable');
    near(L(r.effect.estimate), c.gee.coefficients[1], 1e-8, 'log effect');
    near(r.effect.se, c.mdBaseR.se[1], 1e-7, 'MD se');
    near(L(r.effect.ci[0]), c.mdBaseR.lower[1], 1e-7, 'lower'); near(L(r.effect.ci[1]), c.mdBaseR.upper[1], 1e-7, 'upper');
    near(r.test.p, c.mdBaseR.p[1], 1e-6, 'P'); assert.equal(r.test.df, c.mdBaseR.df);
    near(r.model.alpha, c.gee.alpha, 1e-7, 'alpha'); near(r.model.dispersion, c.gee.dispersion, 1e-7, 'dispersion');
    // holders and their sizes
    const holders = new Set(c.data.holder);
    assert.equal(r.counts.holders.total, holders.size); assert.equal(r.model.holders, holders.size);
    assert.equal(r.counts.total, c.data.y.length);
    for (const h of holders) assert.equal(r.counts.holderSizes.find(s => s.holder === h).n, c.data.holder.filter(x => x === h).length);
    assert.equal(r.groups[0].holders + r.groups[1].holders, holders.size);
    assert.ok(r.checks.some(k => k.id === 'cluster_leverage') && r.checks.some(k => k.id === 'largest_holder_residual'));
    assert.equal(r.sensitivity.id, 'independence_working_correlation');
  });

  test(`${c.id}: the engine's fit against gee::gee (LZ and naive SE) and geepack::geeglm (alpha held at geepack's)`, () => {
    const m = { response: 'y', terms: ['group'], factors: { group: ['control', 'treated'] }, family: c.family, cluster: 'holder', correlation: 'exchangeable' };
    const f = gee.fit(m, c.data);
    c.gee.coefficients.forEach((b, j) => { near(f.coefficients[j], b, 1e-8, 'gee b'); near(f.seLZ[j], c.gee.robustSE[j], 1e-7, 'gee robust se'); near(f.seNaive[j], c.gee.naiveSE[j], 1e-7, 'gee naive se'); });
    const g = gee.fit({ ...m, alpha: c.geepack.alpha }, c.data);   // geepack converges to about 1e-8
    c.geepack.coefficients.forEach((b, j) => { near(g.coefficients[j], b, 1e-6, 'geepack b'); near(g.seLZ[j], c.geepack.robustSE[j], 1e-6, 'geepack se'); });
  });
}

const vials = REF.cases[0];
test('refusals: fewer than 5 holders (C7, no estimate), holder in two groups, bad values', () => {
  const keep = new Set([1, 2, 9, 10]), d = dataOf(vials);
  const few = C.clustered({ groups: d.groups, rows: d.rows.filter(r => keep.has(r.holder)) }, { outcome: 'binary' });
  assert.equal(few.reason, 'fewer_than_5_holders'); assert.equal(few.resultClass, 'C7'); assert.equal(few.effect, undefined);
  assert.equal(few.counts.holders.total, 4);
  const mixed = d.rows.map((r, i) => (i === 0 ? { ...r, group: 'treated' } : r));
  const m = C.clustered({ groups: d.groups, rows: mixed }, { outcome: 'binary' });
  assert.equal(m.reason, 'holder_in_two_groups'); assert.deepEqual(m.holders, [d.rows[0].holder]);
  assert.equal(C.clustered({ groups: d.groups, rows: d.rows.map((r, i) => (i ? r : { ...r, value: 2 })) }, { outcome: 'binary' }).reason, 'binary_needs_0_or_1');
  assert.equal(C.clustered({ groups: d.groups, rows: d.rows.map((r, i) => (i ? r : { ...r, value: 0.5 })) }, { outcome: 'count' }).reason, 'count_needs_whole_numbers');
  assert.equal(C.clustered({ groups: d.groups, rows: d.rows.map((r, i) => (i ? r : { ...r, holder: '' })) }, { outcome: 'binary' }).reason, 'missing_holder');
  assert.equal(C.clustered(d, { outcome: 'binary', theta: 2 }).reason, 'bad_theta');
  assert.equal(C.clustered(d, { outcome: 'yes' }).reason, 'bad_outcome');
  const oneVial = d.rows.filter(r => r.group === 'control' || r.holder === 9);
  const o = C.clustered({ groups: d.groups, rows: oneVial }, { outcome: 'binary' });
  assert.equal(o.reason, 'a_group_has_fewer_than_2_holders'); assert.equal(o.resultClass, 'C7');
});

test('Gaussian, equal holder sizes: the difference equals the difference of means; residual check on holder means', () => {
  const rows = [];
  for (let h = 0; h < 10; h++) for (let j = 0; j < 4; j++) rows.push({ group: h < 5 ? 'a' : 'b', holder: 'h' + h, value: 10 + (h < 5 ? 0 : 2) + ((h * 7) % 5) * 0.6 + ((j * 3 + h) % 4) * 0.3 });
  const r = C.clustered({ groups: ['a', 'b'], rows }, { outcome: 'measure', sesoi: 1 });
  assert.ok(r.ok, r.reason);
  const m = g => rows.filter(x => x.group === g).reduce((s, x) => s + x.value, 0) / 20;
  near(r.effect.estimate, m('b') - m('a'), 1e-9, 'difference'); assert.equal(r.effect.kind, 'difference');
  const sw = r.checks.find(k => k.id === 'residual_shape');
  assert.equal(sw.on, 'holder_mean_residuals_from_group_means'); assert.equal(sw.n, 10); assert.equal(sw.switchesTest, false);
  assert.ok(['C1', 'C2', 'C3', 'C4', 'C5'].includes(r.resultClass));
  assert.equal(r.groups[0].holderSize.min, 4); assert.equal(r.groups[1].holderSize.max, 4);
});

test('three groups: each against control with Holm; joint Wald F as information; negative binomial with theta', () => {
  const c = REF.cases.find(x => x.id === 'cages.poisson'), d = dataOf(c), extra = [];
  for (let h = 0; h < 6; h++) for (let j = 0; j < 4; j++) extra.push({ group: 'third', holder: 100 + h, value: (h * 3 + j * 5) % 7 });
  const r = C.clustered({ groups: ['control', 'treated', 'third'], rows: [...d.rows, ...extra] }, { outcome: 'count' });
  assert.ok(r.ok, r.reason);
  const [a, b] = r.effect.pairs, lo = Math.min(a.p, b.p), hi = Math.max(a.p, b.p);
  near(Math.min(a.pHolm, b.pHolm), Math.min(1, 2 * lo), 1e-12, 'Holm smaller'); near(Math.max(a.pHolm, b.pHolm), Math.max(Math.min(1, 2 * lo), hi), 1e-12, 'Holm larger');
  assert.equal(r.test.statistic, 'F'); assert.deepEqual(r.test.df, [2, r.model.holders - 3]); assert.equal(r.test.role, 'information');
  assert.ok(r.test.p > 0 && r.test.p < 1); assert.equal(r.effect.family.adjustment, 'holm'); assert.equal(r.resultClass, undefined);
  for (const q of r.effect.pairs) {   // policy 4.4: the Holm P decides; an interval that excludes 1 without it is flagged
    const ex = q.ci[0] > 1 || q.ci[1] < 1;
    assert.equal(q.rangeNotAdjustedNote, ex && !(q.pHolm < 0.05)); assert.equal(q.pHolmShown, q.pHolm >= 1 ? '1.0' : q.pHolm.toPrecision(2));
  }
  const nb = C.clustered(d, { outcome: 'count', theta: 3 });
  assert.ok(nb.ok, nb.reason); assert.equal(nb.family, 'negativeBinomial'); assert.equal(nb.effect.measure, 'rate_ratio'); assert.equal(nb.model.theta, 3);
  assert.ok(C.clustered(d, { outcome: 'count' }).checks.some(k => k.id === 'overdispersion'));
});

test('policy 4.4: a pair whose interval excludes 0 but whose Holm P is 0.05 or more carries rangeNotAdjustedNote', () => {
  let s = 1;                                                     // fixed LCG: the search is the same on every run
  const u = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  let found = null;
  for (let trial = 0; trial < 400 && !found; trial++) {
    const rows = [];
    for (let g = 0; g < 3; g++) for (let h = 0; h < 6; h++) { const b = u() - 0.5; for (let j = 0; j < 4; j++) rows.push({ group: 'g' + g, holder: g * 10 + h, value: 0.45 * g + b + (u() - 0.5) }); }
    const r = C.clustered({ groups: ['g0', 'g1', 'g2'], rows }, { outcome: 'measure' });
    if (r.ok) found = r.effect.pairs.find(q => (q.ci[0] > 0 || q.ci[1] < 0) && q.pHolm >= 0.05) && r;
  }
  assert.ok(found, 'no such case in 400 trials');
  const q = found.effect.pairs.find(x => (x.ci[0] > 0 || x.ci[1] < 0) && x.pHolm >= 0.05);
  assert.equal(q.rangeNotAdjustedNote, true); assert.equal(q.resultClass, 'C0_inconclusive');
  assert.ok(found.sensitivity.result.pairs.every(x => typeof x.rangeNotAdjustedNote === 'boolean'));
});

// FG (Fay and Graubard 2001) and KCMD (Ford and Westgate 2017) through the wrapper, against refs-gee-fg.json
// (make_refs_gee_fg.R: saws::saws d5 for FG's covariance and per-coefficient df, base R from the papers for
// KC, MD, KCMD and FG's covariance, all on gee::gee's fit). Base R and saws agree on FG to 6e-15.
const FG = JSON.parse(readFileSync(new URL('./refs-gee-fg.json', import.meta.url)));
for (const c of FG.cases) {
  const d = { groups: c.levels, rows: rowsOf(c.data) }, k = c.levels.length, L = c.family === 'gaussian' ? v => v : Math.log;
  const rowsOfFit = r => (k === 2 ? [{ ...r.effect, ...r.test, se: r.effect.se }] : r.effect.pairs.map(q => ({ ...q, p: q.p, value: q.t })));
  test(`${c.id}: variance KCMD against base R (t on G - p)`, () => {
    const r = C.clustered(d, { outcome: OUT[c.family], variance: 'KCMD' });
    assert.ok(r.ok, r.reason);
    assert.equal(r.model.variance, 'KCMD'); assert.equal(r.model.G, c.G); assert.equal(r.model.dfMethod, 'g_minus_p');
    assert.equal(r.model.df, c.G - k); assert.deepEqual(r.model.dfEach, Array(k).fill(c.G - k));
    assert.equal(r.effect.method, 'gee_exchangeable_kcmd'); near(r.model.alpha, c.alpha, 1e-7, 'alpha');
    rowsOfFit(r).forEach((q, i) => { const j = i + 1;
      near(L(q.estimate), c.coefficients[j], 1e-8, 'b'); near(q.se, c.kcmd.se[j], 1e-7, 'KCMD se'); assert.equal(q.df, c.G - k);
      near(L(q.ci[0]), c.kcmd.lower[j], 1e-7, 'lower'); near(L(q.ci[1]), c.kcmd.upper[j], 1e-7, 'upper'); near(q.p, c.kcmd.p[j], 1e-6, 'P'); });
  });
  for (const fg of c.fg) test(`${c.id}: variance FG, b = ${fg.fgBound}, against saws d5 (per-coefficient df)`, () => {
    const r = C.clustered(d, { outcome: OUT[c.family], variance: 'FG', fgBound: fg.fgBound });
    assert.ok(r.ok, r.reason);
    assert.equal(r.model.variance, 'FG'); assert.equal(r.model.G, c.G); assert.equal(r.model.fgBound, fg.fgBound);
    assert.equal(r.model.dfMethod, 'fay_graubard_d5_per_coefficient'); assert.equal(r.model.df, null);
    fg.df.forEach((v, j) => near(r.model.dfEach[j], v, 1e-7, 'dfEach'));
    assert.equal(r.effect.method, 'gee_exchangeable_fg');
    rowsOfFit(r).forEach((q, i) => { const j = i + 1;
      near(L(q.estimate), c.coefficients[j], 1e-8, 'b'); near(q.se, fg.se[j], 1e-7, 'FG se'); near(q.df, fg.df[j], 1e-7, 'df');
      near(L(q.ci[0]), fg.lower[j], 1e-7, 'lower'); near(L(q.ci[1]), fg.upper[j], 1e-7, 'upper'); near(q.p, fg.p[j], 1e-6, 'P'); });
    if (k > 2) {   // no joint test with FG; Holm on the per-pair P values
      assert.equal(r.test.reason, 'fg_joint_test'); assert.ok(Number.isNaN(r.test.p)); assert.deepEqual(r.test.df, [k - 1, null]);
      const [a, b] = r.effect.pairs, lo = Math.min(a.p, b.p);
      near(Math.min(a.pHolm, b.pHolm), Math.min(1, 2 * lo), 1e-12, 'Holm');
    } else assert.equal(r.test.df, r.model.dfEach[1]);
    assert.ok(r.sensitivity.result.pairs.every(x => Number.isFinite(x.p)));   // independence refit also on FG
  });
}

test('FG and KCMD options: fgBound only with FG and in (0, 1); default b 0.75; MD note only for MD', () => {
  const d = dataOf(vials);
  assert.equal(C.clustered(d, { outcome: 'binary', variance: 'MD', fgBound: 0.5 }).reason, 'bad_fg_bound');
  for (const b of [0, 1, -0.2, 'x', NaN]) assert.equal(C.clustered(d, { outcome: 'binary', variance: 'FG', fgBound: b }).reason, 'bad_fg_bound');
  assert.equal(C.clustered(d, { outcome: 'binary', variance: 'XX' }).reason, 'bad_variance');
  assert.equal(C.clustered(d, { outcome: 'binary', variance: 'FG' }).model.fgBound, 0.75);
  assert.equal(C.clustered(d, { outcome: 'binary', variance: 'KCMD' }).model.fgBound, undefined);
  const md = C.clustered(d, { outcome: 'binary' });
  assert.equal(md.model.dfMethod, 'g_minus_p'); assert.equal(md.model.G, 16); assert.ok(md.model.clusterSizeCV > 0);
  assert.equal(C.clustered(d, { outcome: 'binary', variance: 'LZ' }).model.dfMethod, 'g_minus_1');
});

test('FG: a pair whose d is undefined has no interval or P (fg_df_undefined, not_computable); Holm keeps the planned size', async () => {
  const { createClustered } = await import('../gee.mjs');
  const kill = new Set([1]);   // the engine sets dfEach, pValues, lower and upper NaN for such a coefficient; mimic it on coefficient 1
  const stub = { fit: (m, cols) => { const f = gee.fit(m, cols); if (!f.ok || m.variance !== 'FG') return f;
    const nan = (a) => a.map((v, j) => (kill.has(j) ? NaN : v));
    return { ...f, dfEach: nan(f.dfEach), pValues: nan(f.pValues), lower: nan(f.lower), upper: nan(f.upper), warnings: [...f.warnings, 'fg-df-undefined'] }; }, wald: gee.wald };
  const S = createClustered({ gee: stub, Stats: globalThis.Stats });
  const two = S.clustered(dataOf(vials), { outcome: 'binary', variance: 'FG' });
  assert.ok(two.ok, two.reason); assert.ok(Number.isNaN(two.test.p)); assert.equal(two.test.shown, null); assert.equal(two.test.reason, 'fg_df_undefined');
  assert.equal(two.resultClass, 'not_computable'); assert.ok(two.warnings.includes('fg_df_undefined'));
  const c = FG.cases.find(x => x.levels.length === 3), r = S.clustered({ groups: c.levels, rows: rowsOf(c.data) }, { outcome: 'measure', variance: 'FG' });
  const [a, b] = r.effect.pairs;
  assert.equal(a.reason, 'fg_df_undefined'); assert.ok(Number.isNaN(a.pHolm)); assert.equal(a.pHolmShown, null); assert.equal(a.resultClass, 'not_computable');
  assert.equal(a.rangeNotAdjustedNote, false);
  near(b.pHolm, Math.min(1, 2 * b.p), 1e-12, 'Holm with m = 2 planned');   // one testable pair of two planned
});

test('validated: the engine status is passed on (reference in the R-checked scope; selfOnly for negative binomial with FG or KCMD)', () => {
  const c = FG.cases.find(x => x.family === 'poisson'), d = { groups: c.levels, rows: rowsOf(c.data) };
  for (const v of ['MD', 'FG', 'KCMD']) {
    const r = C.clustered(d, { outcome: 'count', variance: v });
    assert.equal(r.validated, 'reference'); assert.equal(r.unvalidatedBecause, undefined); assert.equal(r.sensitivity.result.validated, 'reference');
    const nb = C.clustered(d, { outcome: 'count', theta: 2, variance: v });
    assert.ok(nb.ok, nb.reason); assert.equal(nb.validated, 'selfOnly'); assert.ok(nb.unvalidatedBecause.includes('negative_binomial'));
    if (v !== 'MD') assert.ok(nb.unvalidatedBecause.includes('variance_' + v)); assert.equal(nb.sensitivity.result.validated, 'selfOnly');
  }
});

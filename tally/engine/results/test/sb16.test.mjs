// Statistics batch 16 (9 Dec 2026): Brown-Forsythe spread test and Bonett interval (1.9), ROUT and Grubbs (1.13), Gaussian fit
// of a histogram (1.20), Bartlett-Box F (1.24), assumption report (1.11), sealed and outcome-blind value rules (1.14).
// References: refs-sb16.json, made by make_refs_sb16.py (NumPy 2.5, SciPy 1.18.1, statsmodels 0.15.0) and the primary papers.
// Tolerances are stated per test.
// MIT, Copyright (c) 2026 Daniel Brady.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs-sb16.json', import.meta.url), 'utf8'));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);
const A = await load();
const named = gs => gs.map((values, i) => ({ name: 'g' + (i + 1), values }));

// 1.9: closed forms; F 1e-10 relative, P 1e-9 (Boost against SciPy's F tail).
test('1.9 brown_forsythe_spread equals scipy.stats.levene(center="median"); levene_median is the same function', () => {
  for (const [k, c] of REF.bf.entries()) {
    const r = A.brown_forsythe_spread(named(c.groups));
    assert.equal(r.ok, true, `case ${k}`);
    assert.equal(r.center, 'median'); assert.equal(r.test.method, 'brown_forsythe_1974_median');
    near(r.test.value, c.F, 1e-10, `case ${k} F`); near(r.test.p, c.p, 1e-9, `case ${k} P`); assert.deepEqual(r.test.df, c.df);
  }
  assert.strictEqual(A.levene_median, A.brown_forsythe_spread);
  assert.notStrictEqual(A.brown_forsythe, A.brown_forsythe_spread);   // brown_forsythe stays the ANOVA of means
  assert.equal(A.brown_forsythe_spread(named([[1, 2, 3]])).ok, false);
  assert.equal(A.brown_forsythe_spread(named([[1, 1, 1], [2, 2, 2]])).ok, false);
  assert.equal(A.brown_forsythe_spread(named([[1, NaN, 3], [2, 4, 6]])).ok, false);
});

// 1.9: Bonett (2006), against an independent Python coding of the paper (trimmed means by sorting, P by bisection); ratio,
// kurtosis, se and interval 1e-10 relative, P 1e-8 (the engine's root finder against 200 bisection steps).
test('1.9 Bonett interval and P of two_variances equal an independent coding of Bonett (2006); no "not yet validated" label', () => {
  for (const c of REF.bonett) {
    const r = A.two_variances({ x: c.x, y: c.y }, c.options);
    assert.equal(r.ok, true);
    near(r.ratio, c.ratio, 1e-10, 'ratio'); near(r.bonett.pooledKurtosis, c.kurtosis, 1e-10, 'kurtosis'); near(r.bonett.se, c.se, 1e-10, 'se');
    near(r.bonett.p, c.p, 1e-8, 'P ' + JSON.stringify(c.options));
    if (c.ci[0] !== null) near(r.bonett.ci[0], c.ci[0], 1e-10, 'lower');
    if (c.ci[1] !== null) near(r.bonett.ci[1], c.ci[1], 1e-10, 'upper'); else assert.equal(r.bonett.ci[1], Infinity);
    assert.equal('label' in r.bonett, false);
    assert.ok(!r.warnings.some(w => w.includes('not_yet_validated')));
  }
});

// 1.13: ROUT against own Python from Motulsky and Brown (2006) (global grid search of the Lorentzian objective, statsmodels
// fdr_bh). Centre and RSDR 1e-9 relative (two fixed-point searches meeting), P 1e-7, flags exact, kept mean and SD 1e-9.
test('1.13 ROUT: robust centre, RSDR, P values, FDR flags and the summary of the rest equal the Python reference', () => {
  for (const [k, c] of REF.rout.entries()) {
    const r = A.rout({ values: c.x }, { q: c.q });
    assert.equal(r.ok, true, `case ${k} ${r.reason}`);
    near(r.centre, c.centre, 1e-9, `case ${k} centre`); near(r.rsdr, c.rsdr, 1e-9, `case ${k} rsdr`);
    c.p.forEach((p, i) => near(r.p[i], p, 1e-7, `case ${k} P ${i}`));
    assert.deepEqual(r.flagged, c.flagged, `case ${k} flags`);
    near(r.kept.mean, c.keptMean, 1e-9, `case ${k} kept mean`); near(r.kept.sd, c.keptSd, 1e-9, `case ${k} kept sd`);
  }
  assert.equal(A.rout([1, 2, 3, 4, 50]).q, 0.01);
  assert.equal(A.rout([1, 2]).reason, 'too_few_values');
  assert.equal(A.rout([1, NaN, 3, 4]).reason, 'missing_values');
  assert.equal(A.rout([5, 5, 5, 5, 5, 5, 5, 5, 9]).reason, 'robust_spread_zero');
  assert.equal(A.rout([1, 2, 3, 4], { q: 0.6 }).reason, 'bad_q');
  assert.equal(A.rout(new Array(100001).fill(1)).reason, 'too_large');
  const lcg = n => { const a = []; let s = 1; for (let i = 0; i < n; i++) { s = (s * 16807) % 2147483647; a.push(s / 2147483647); } return a; };
  const t = Date.now(); assert.equal(A.rout(lcg(1e5)).ok, true); assert.ok(Date.now() - t < 5000, 'under 5 s at the cap');
});

// 1.13: Grubbs is built (outliers, method grubbs; checked against NIST/SEMATECH 1.3.5.17 in outliers.test.mjs); confirmed here.
test('1.13 Grubbs is reachable at the front door (outliers, method grubbs)', () => {
  const r = A.outliers([{ name: 'a', values: [1, 2, 3, 4, 10] }], { method: 'grubbs' });
  assert.equal(r.ok, true);
});

// 1.20: scipy.optimize.curve_fit (MINPACK lm, tolerances 1e-15). Parameters 1e-8 relative, standard errors 1e-6 (they come
// from (J'J)^-1 at the fitted point, so they carry the parameters' last digits squared), RSS 1e-10.
test('1.20 Gaussian fit to a histogram: amplitude, mean, SD and their standard errors equal scipy.optimize.curve_fit', () => {
  const chk = (r, c, what) => {
    assert.equal(r.ok, true, what + ' ' + r.reason);
    near(r.amplitude, c.amplitude, 1e-8, what + ' amplitude'); near(r.mean, c.mean, 1e-8, what + ' mean'); near(r.sd, c.sd, 1e-8, what + ' sd');
    near(r.se.amplitude, c.se[0], 1e-6, what + ' se amplitude'); near(r.se.mean, c.se[1], 1e-6, what + ' se mean'); near(r.se.sd, c.se[2], 1e-6, what + ' se sd');
    near(r.rss, c.rss, 1e-10, what + ' rss'); assert.equal(r.df, c.centres.length - 3);
  };
  for (const [k, c] of REF.hg.entries()) chk(A.histogram_gauss({ centres: c.centres, counts: c.counts }), c, 'case ' + k);
  const v = REF.hgValues, r = A.histogram_gauss({ values: v.values, edges: v.edges });
  chk(r, v, 'values'); assert.equal(r.nOutside, v.nOutside);
  assert.equal(A.histogram_gauss({ centres: [1, 2, 3], counts: [1, 2, 1] }).reason, 'too_few_bins');
  assert.equal(A.histogram_gauss({ centres: [1, 2, 3, 4], counts: [1, -2, 1, 0] }).reason, 'bad_counts');
  assert.equal(A.histogram_gauss({ centres: [1, 2, 3, 4], counts: [0, 0, 0, 0] }).reason, 'no_counts');
  assert.equal(A.histogram_gauss({ centres: [1, 2, 3, 4], counts: [0, 9, 0, 0] }).reason, 'no_spread');
  assert.equal(A.histogram_gauss({ centres: [1, 3, 2, 4], counts: [1, 2, 2, 1] }).reason, 'bad_centres');
  assert.equal(A.histogram_gauss({ centres: [1, 2, 3, NaN], counts: [1, 2, 2, 1] }).reason, 'bad_centres');
  assert.equal(A.histogram_gauss({ centres: [1, 2, 3], counts: [1, 2, 2, 1] }).reason, 'lengths_differ');
  assert.equal(A.histogram_gauss({}).reason, 'input_missing');
  assert.equal(A.histogram_gauss({ values: new Array(1e6 + 1).fill(1), edges: [0, 1, 2, 3, 4] }).reason, 'too_large');
  const lcg = n => { const a = []; let s = 7; for (let i = 0; i < n; i++) { s = (s * 16807) % 2147483647; a.push(s / 2147483647); } return a; };
  const big = lcg(1e6).map((u, i, a) => u + a[(i * 7919) % a.length] + a[(i * 104729) % a.length]), edges = Array.from({ length: 1001 }, (_, j) => 3 * j / 1000);
  const t = Date.now(); assert.equal(A.histogram_gauss({ values: big, edges }).ok, true); assert.ok(Date.now() - t < 5000, 'under 5 s at the cap');
});

// 1.24: own Python from Box (1949) and Rencher (closed forms): M, c1, F and df 1e-10 relative, P 1e-9; the chi-square form
// against scipy.stats.bartlett, statistic 1e-10, P 1e-9. Also equal to the engine's own bartlett id.
test('1.24 Bartlett-Box F equals the Box (1949) F approximation; its chi-square form equals scipy.stats.bartlett', () => {
  for (const [k, c] of REF.bbox.entries()) {
    const r = A.bartlett_box(named(c.groups));
    assert.equal(r.ok, true, `case ${k} ${r.reason}`);
    near(r.M, c.M, 1e-10, `case ${k} M`); near(r.c1, c.c1, 1e-10, `case ${k} c1`);
    near(r.f.statistic, c.F, 1e-10, `case ${k} F`); assert.equal(r.f.df1, c.df1); near(r.f.df2, c.df2, 1e-10, `case ${k} df2`); near(r.f.p, c.p, 1e-9, `case ${k} P`);
    near(r.chiSquare.statistic, c.chi, 1e-10, `case ${k} chi`); near(r.chiSquare.p, c.chiP, 1e-9, `case ${k} chi P`);
    const b = A.bartlett(named(c.groups));
    if (b.ok) near(b.test.value, c.chi, 1e-10, `case ${k} bartlett id`);
  }
  assert.equal(A.bartlett_box(c => c).reason, 'groups_missing');
  assert.equal(A.bartlett_box([[1, 2, 3]]).reason, 'too_few_groups');
  assert.equal(A.bartlett_box([[1, 2, 3], [4]]).reason, 'too_few_values');
  assert.equal(A.bartlett_box([[1, 2, 3], [4, 4, 4]]).reason, 'no_spread');
  assert.equal(A.bartlett_box([[1, NaN, 3], [4, 5, 7]]).reason, 'missing_values');
  assert.equal(A.bartlett_box([new Array(1e6).fill(0).map((_, i) => i), [1, 2]]).reason, 'too_large');
});

// 1.11: structure and thresholds. The W and P it carries come from the engine's Shapiro-Wilk (Royston 1995), checked here
// against scipy.stats.shapiro (W 1e-6, P 1e-4 relative: both are Royston's approximation, coded separately); the spread item
// from brown_forsythe_spread (checked above).
test('1.11 assumption report: items, outcome names and thresholds; no wording', () => {
  const S = globalThis.Stats, sw = REF.sw.map(c => S.shapiroWilk(c.values));
  sw.forEach((r, i) => { near(r.W, REF.sw[i].W, 1e-6, `W ${i}`); near(r.p, REF.sw[i].p, 1e-4, `P ${i}`); });
  const spread = A.brown_forsythe_spread(named(REF.bf[0].groups));
  const small = S.shapiroWilk([1, 2, 3, 4, 5, 7, 8]);   // 7 values: below the engine's 12, so not judged
  const r = A.assumption_report({ normality: [{ name: 'a', result: sw[0] }, { name: 'b', result: sw[1] }, { name: 'c', result: sw[2] },
    { name: 'd', result: small }, { name: 'e', result: { ok: false, reason: 'constant' } }], spread });
  assert.equal(r.ok, true);
  assert.deepEqual(r.items.map(i => [i.check, i.group, i.outcome, i.reason]), [['normality', 'a', 'no_departure', null], ['normality', 'b', 'departure', null],
    ['normality', 'c', 'no_departure', null], ['normality', 'd', 'not_run', 'too_few_to_judge'], ['normality', 'e', 'not_run', 'constant'], ['equal_spread', null, 'departure', null]]);
  assert.deepEqual(r.counts, { departure: 2, no_departure: 2, not_run: 2 });
  assert.equal(r.items[1].statistic, sw[1].W); assert.equal(r.items[1].p, sw[1].p); assert.equal(r.items[3].p, null);
  assert.equal(r.items[5].method, 'brown_forsythe_1974_median'); assert.equal(r.items[5].p, spread.test.p);
  for (const it of r.items) assert.deepEqual(Object.keys(it).sort(), ['check', 'group', 'method', 'n', 'outcome', 'p', 'reason', 'statistic']);
  // thresholds: P equal to alpha is no departure; below is a departure; alpha can be set
  const at = p => A.assumption_report({ spread: { ok: true, analysis: 'levene', test: { value: 2, p } } }, { alpha: 0.05 }).items[0].outcome;
  assert.equal(at(0.05), 'no_departure'); assert.equal(at(0.0499999), 'departure'); assert.equal(at(0.9), 'no_departure');
  assert.equal(A.assumption_report({ normality: [{ name: 'b', result: sw[1] }] }, { alpha: 0.0001 }).items[0].outcome, 'no_departure');
  // the engine's own check objects, and a suppressed P
  const chk = { id: 'residual_shape', method: 'shapiro_wilk', statistic: 'W', value: 0.95, p: 0.01, outcome: 'departure', n: 30 };
  assert.equal(A.assumption_report({ normality: [{ name: 'x', result: chk }] }).items[0].outcome, 'departure');
  assert.equal(A.assumption_report({ normality: [{ name: 'x', result: { id: 'residual_shape', outcome: 'not_run', reason: 'too_few_to_judge' } }] }).items[0].reason, 'too_few_to_judge');
  assert.equal(A.assumption_report({ normality: [{ name: 'x', result: { ok: true, W: 0.99, p: NaN, n: 6000, pSuppressed: true } }] }).items[0].reason, 'p_not_given');
  assert.equal(A.assumption_report({ spread: A.brown_forsythe_spread(named([[1, 2, 3]])) }).items[0].outcome, 'not_run');
  assert.equal(A.assumption_report({ spread: A.bartlett_box(named(REF.bbox[0].groups)) }).items[0].outcome, 'departure');
  // refusals; and no wording anywhere in the output
  assert.equal(A.assumption_report({}).reason, 'nothing_to_report');
  assert.equal(A.assumption_report(null).reason, 'input_missing');
  assert.equal(A.assumption_report({ spread }, { alpha: 0.7 }).reason, 'bad_alpha');
  assert.equal(A.assumption_report({ normality: [3] }).reason, 'bad_normality');
  assert.equal(A.assumption_report({ normality: new Array(1001).fill({ name: 'a', result: null }) }).reason, 'too_large');
  assert.ok(!/normal|holds|shows|assum/i.test(JSON.stringify(r.items.map(i => [i.outcome, i.reason]))));
});

// 1.14 (a): the canonical JSON and SHA-256 equal Python's json (sorted keys, no spaces) and hashlib, exactly.
test('1.14 seal_value_rules: canonical JSON and SHA-256 of the rules equal Python json and hashlib; same rules, same seal', async () => {
  const c = REF.seal, r = await A.seal_value_rules({ rules: c.rules, outcome: c.outcome });
  assert.equal(r.ok, true, r.reason);
  assert.equal(r.canonical, c.canonical); assert.equal(r.sha256, c.sha256);
  // key order, undefined keys and the order of outcome names do not change the seal; a changed bound does
  const shuffled = c.rules.map(x => Object.fromEntries(Object.entries(x).reverse().concat([['max', x.max]]).filter(([, v]) => v !== undefined)));
  assert.equal((await A.seal_value_rules({ rules: shuffled, outcome: [c.outcome] })).sha256, c.sha256);
  assert.notEqual((await A.seal_value_rules({ rules: [{ ...c.rules[0], max: 121 }, ...c.rules.slice(1)], outcome: c.outcome })).sha256, c.sha256);
  assert.equal((await A.seal_value_rules({ rules: [] })).reason, 'rules_missing');
  assert.equal((await A.seal_value_rules({ rules: [{ column: 'a', min: 5, max: 1 }] })).reason, 'bad_rule');
  assert.equal((await A.seal_value_rules({ rules: [{ column: 'a' }] })).reason, 'bad_rule');
  assert.equal((await A.seal_value_rules({ rules: [{ min: 1 }] })).reason, 'bad_rule');
  assert.equal((await A.seal_value_rules({ rules: [{ column: 'weight', min: 0 }], outcome: 'weight' })).reason, 'rule_reads_outcome');
  assert.equal((await A.seal_value_rules({ rules: [{ column: 'a', min: 0 }], outcome: [{}] })).reason, 'bad_outcome');
  assert.equal(A.seal_value_rules({ rules: [{ column: 'a', min: 0 }], other: 1 }).reason, 'field_not_taken');
});

// 1.14 (b): outcome-blind. Exact: the flags with the outcome hidden equal the flags of the same rules on the data without the
// outcome column, for 200 random outcome columns (any values, any length, one that throws when read).
test('1.14 impossible_values with the outcome hidden: changing outcome values never changes which rows are flagged', () => {
  const lcg = (() => { let s = 3; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  const n = 60, age = Array.from({ length: n }, () => Math.round(lcg() * 140 - 10)), sex = Array.from({ length: n }, () => ['F', 'M', 'X', ''][Math.floor(lcg() * 4)]);
  const rules = [{ column: 'age', min: 0, max: 120, integer: true }, { column: 'sex', allowed: ['F', 'M'] }];
  const base = A.impossible_values({ columns: [{ name: 'age', values: age }, { name: 'sex', values: sex }], rules });
  assert.equal(base.ok, true); assert.ok(base.flaggedRows > 0);
  const flags = r => JSON.stringify(r.rules.map(x => x.flags.map(f => f.row)));
  const pool = [() => lcg() * 1e6, () => NaN, () => 'text', () => null, () => -Infinity, () => 1e308, () => true];
  for (let k = 0; k < 200; k++) {
    const len = k % 10 === 0 ? Math.floor(lcg() * 2 * n) : n;
    const weight = Array.from({ length: len }, () => pool[Math.floor(lcg() * pool.length)]());
    const r = A.impossible_values({ columns: [{ name: 'age', values: age }, { name: 'weight', values: weight }, { name: 'sex', values: sex }], rules }, { outcome: 'weight' });
    assert.equal(r.ok, true, r.reason); assert.equal(flags(r), flags(base)); assert.equal(r.flaggedRows, base.flaggedRows); assert.equal(r.hidden, 1);
  }
  const trap = new Proxy([], { get() { throw new Error('outcome read'); } });
  const t = A.impossible_values({ columns: [{ name: 'age', values: age }, { name: 'weight', values: trap }, { name: 'sex', values: sex }], rules }, { outcome: ['weight'] });
  assert.equal(t.ok, true, t.reason); assert.equal(flags(t), flags(base));
  assert.equal(A.impossible_values({ columns: [{ name: 'weight', values: [1] }], rules: [{ column: 'weight', min: 0 }] }, { outcome: 'weight' }).reason, 'rule_reads_outcome');
  assert.equal(A.impossible_values({ columns: [{ name: 'age', values: [1] }], rules }, { outcome: [{}] }).reason, 'bad_outcome');
});

// Fix round (batch 16 reviews): spread that is only rounding on decimal constants is refused, never flagged or tested.
test('fix 1: rout refuses a column whose spread is only floating-point rounding', () => {
  const ulp = 2 ** -56, ks = [0, 0, 0, 1, 1, 1, -1, -1, -1, 0, 1, -1, 0, 1, 30];
  assert.equal(A.rout(ks.map(k => 0.1 + k * ulp)).reason, 'robust_spread_zero');
  assert.equal(A.rout([0.1, 0.3 - 0.2, 0.1, 0.3 - 0.2, 0.3 - 0.2]).reason, 'robust_spread_zero');
  assert.equal(A.rout(REF.rout[0].x).ok, true);
});

test('fix 2: bartlett_box refuses no_spread for a group whose spread is zero or only rounding', () => {
  assert.equal(A.bartlett_box([[0.1, 0.1, 0.3 - 0.2], [0.1, 0.3 - 0.2, 0.3 - 0.2]]).reason, 'no_spread');
  assert.equal(A.bartlett_box([[0.1, 0.1, 0.1], [0.1, 0.1, 0.1]]).reason, 'no_spread');
  assert.equal(A.bartlett_box([[0.1, 0.1, 0.1], [1, 2, 4]]).reason, 'no_spread');
  assert.equal(A.bartlett_box(named(REF.bbox[0].groups)).ok, true);
});

test('fix 3: bartlett, levene and two_variances refuse spread that is only rounding; real data unchanged', () => {
  const noise = [0.1, 0.1, 0.3 - 0.2, 0.1, 0.3 - 0.2, 0.1, 0.1, 0.3 - 0.2, 0.1, 0.3 - 0.2, 0.1, 0.1, 0.3 - 0.2, 0.1, 0.3 - 0.2, 0.1, 0.1, 0.3 - 0.2, 0.1, 0.3 - 0.2];
  const real = [1, 2, 3, 4, 5, 6];
  assert.equal(A.bartlett(named([noise, real])).reason, 'a_group_has_no_spread');
  // Levene compares the deviations, so one group of rounding beside a real spread gives the F of an exact constant (the
  // rounding changes nothing beyond 1e-12); when every group is only rounding it is refused (results.mjs, relative guard)
  near(A.levene(named([noise, real])).test.value, A.levene(named([noise.map(() => 0.1), real])).test.value, 1e-12, 'levene');
  assert.equal(A.levene(named([noise, noise.slice(0, 7)])).reason, 'no_spread');
  assert.equal(A.brown_forsythe_spread(named([noise, noise.slice(0, 7)])).reason, 'no_spread');
  const tv = A.two_variances({ x: noise, y: real });
  assert.equal(tv.ok, false); assert.equal(tv.reason, 'no_spread');
  assert.equal(A.two_variances({ x: REF.bonett[0].x, y: REF.bonett[0].y }).ok, true);
  assert.equal(A.bartlett(named(REF.bbox[0].groups)).ok, true);
});

test('fix 4: histogram_gauss refuses flat counts and a fit with a zero standard error', () => {
  assert.equal(A.histogram_gauss({ centres: [1, 2, 3, 4], counts: [0.1, 0.1, 0.1, 0.1] }).reason, 'flat_counts');
  assert.equal(A.histogram_gauss({ centres: [1, 2, 3, 4, 5], counts: [3, 3, 3, 3, 3] }).reason, 'flat_counts');
  const r = A.histogram_gauss({ centres: [1, 2, 3, 4, 5, 6], counts: [5, 5, 5, 5, 5, 6] });
  assert.ok(r.ok === false ? ['flat_counts', 'singular_fit', 'not_converged'].includes(r.reason) : r.sd <= 500 && Object.values(r.se).every(v => v > 0), JSON.stringify(r.reason || r.sd));
  const c = REF.hg[0]; assert.equal(A.histogram_gauss({ centres: c.centres, counts: c.counts }).ok, true);
});

test('fix 5: brown_forsythe_spread carries its own id; a normality item with no n is not run', () => {
  const r = A.brown_forsythe_spread(named(REF.bf[0].groups));
  assert.equal(r.analysis, 'brown_forsythe_spread'); assert.equal(r.center, 'median');
  assert.equal(A.brown_forsythe_spread(named(REF.bf[0].groups), { center: 'mean' }).reason, 'option_not_taken');
  assert.equal(A.brown_forsythe_spread(named([[1, 2, 3]])).analysis, 'brown_forsythe_spread');
  const it = A.assumption_report({ normality: [{ name: 'x', result: { ok: true, W: 0.97, p: 0.6 } }] }).items[0];
  assert.equal(it.outcome, 'not_run'); assert.equal(it.reason, 'too_few_to_judge');
});

// The engine's canonical text (valuerules.mjs canonText, kept in the engine for the engine pack) equals tally/seal/seal.mjs
// canonicalText for every sealed record, so the fingerprint the plan records is the seal module's own (build gate, 9 Dec 2026).
test('1.14 seal_value_rules: canonical text equals seal.mjs canonicalText', async () => {
  const { canonicalText } = await import('../../../seal/seal.mjs');
  const sets = [
    { rules: REF.seal.rules, outcome: REF.seal.outcome },
    { rules: [{ column: 'Dose', min: -0, max: 1e21, integer: true, name: 'dose é "range"' }, { column: 'Grade', allowed: ['é', 'a"b', 'x\\y', 'zz'] }], outcome: 'Weight' },
    { rules: [{ column: 'a', min: 2.5e-7, max: 0.1 }] },
  ];
  for (const s of sets) {
    const r = await A.seal_value_rules(s);
    assert.equal(r.ok, true, r.reason);
    assert.equal(r.canonical, canonicalText({ outcome: r.outcome, rules: r.rules, version: 1 }));
  }
});

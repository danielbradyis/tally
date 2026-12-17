// Descriptives (Patch 0A, 8 Dec 2026): every number of source/web/descriptives.js against SciPy 1.18 and statsmodels 0.15
// (tests/descriptives/refs.json, made by tests/descriptives/make_refs.py), and the wording of its table, Methods and Results
// (SAMPL 2015: mean (SD), never a plus-minus sign, P to 2 significant figures; ASA 2019: no "significant", a normality test never
// shows that values are normal). The numbers come from stats.js and the engine; the 95% CI of the median and the
// D'Agostino-Pearson K2 are this module's own and are checked here against SciPy (binom.ppf, normaltest).
// Run from tally/: node --test tests/descriptives.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), web = path.join(here, '..', 'source', 'web');
const ctx = { console }; ctx.globalThis = ctx; vm.createContext(ctx);
for (const f of ['stats.js', 'families/registry.js', 'charts.js', 'descriptives.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f });
const { load } = await import(pathToFileURL(path.join(here, '..', 'engine', 'results', 'index.mjs')).href);
const E = await load(), S = ctx.Stats, D = ctx.TallyDescriptives;
const refs = JSON.parse(fs.readFileSync(path.join(here, 'descriptives', 'refs.json'), 'utf8'));
/* arrays made inside the vm context have that context's prototypes: compared as plain JSON */
const same = (a, b, m) => assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), m);
const EM = String.fromCharCode(0x2014);
const close = (a, b, tol = 1e-9, what = '') => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: ${a} against ${b}`);
const groups = Object.entries(refs.groups).map(([name, values]) => ({ name, values }));
const ALL = Object.fromEntries(D.OPTIONS.map(x => [x[0], true]));

test('each group: n, mean, SD, SEM, CI, median, quartiles, geometric mean, GSD and CI, CV, range, skewness, kurtosis, Shapiro-Wilk, Anderson-Darling, Lilliefors', async () => {
  const R = await D.compute(groups, { S, E });
  for (const g of R.groups) {
    const r = refs.each[g.name], d = g.d;
    assert.equal(g.n, r.n);
    for (const k of ['mean', 'sd', 'sem', 'median', 'q1', 'q3', 'min', 'max', 'range']) close(d[k], r[k], 1e-12, `${g.name} ${k}`);
    close(d.ci[0], r.ci[0], 1e-9, 'CI low'); close(d.ci[1], r.ci[1], 1e-9, 'CI high');
    close(d.skewness, r.skewness, 1e-10, 'skewness G1'); close(d.kurtosis, r.kurtosis, 1e-10, 'excess kurtosis G2');
    close(g.geo.mean, r.geomean, 1e-12, 'geometric mean'); close(g.geo.sd, r.gsd, 1e-12, 'geometric SD');
    close(g.geo.ci[0], r.geoCI[0], 1e-9, 'geometric CI low'); close(g.geo.ci[1], r.geoCI[1], 1e-9, 'geometric CI high');
    close(g.cv, r.cv, 1e-10, 'CV (%)');
    same(g.medianCI.ci, r.medianCI); close(g.medianCI.coverage, r.medianCICoverage, 1e-12, 'median CI coverage');
    close(g.sw.W, r.swW, 1e-6, 'Shapiro-Wilk W'); close(g.sw.p, r.swP, 1e-4, 'Shapiro-Wilk P');
    close(g.ad.A2, r.adA2, 1e-9, 'Anderson-Darling A2'); close(g.ad.p, r.adP, 1e-9, 'Anderson-Darling P');
    close(g.lil.D, r.lilD, 1e-9, 'Lilliefors D');
    /* statsmodels reports its upper bound (0.99) where Dallal and Wilkinson's formula is out of range (above 0.1): Tally says "> 0.1" */
    if (r.lilP > 0.1) assert.equal(g.lil.above, true); else close(g.lil.p, r.lilP, 1e-6, 'Lilliefors P');
    assert.equal(g.dag, null, 'K2 needs 20 values');
  }
});

test("20 values: D'Agostino-Pearson K2 and P equal SciPy normaltest; the pooled column equals one group of all the values", async () => {
  const all = [...refs.groups.Control, ...refs.groups.Treated];
  const one = await D.compute([{ name: 'All', values: all }], { S, E });
  close(one.groups[0].dag.K2, refs.overall.k2, 1e-9, 'K2'); close(one.groups[0].dag.p, refs.overall.k2P, 1e-9, 'K2 P');
  const R = await D.compute(groups, { S, E });
  close(R.all.d.mean, refs.overall.mean, 1e-12, 'pooled mean'); close(R.all.d.sd, refs.overall.sd, 1e-12, 'pooled SD');
  same(R.all.medianCI.ci, refs.overall.medianCI);
});

test('the 95% CI of the median: the order statistics SciPy binom.ppf gives, none below 6 values', () => {
  for (const [n, ci] of Object.entries(refs.medianCIsmall)) {
    const r = D.medianCI(Array.from({ length: +n }, (_, i) => i + 1));
    same(r ? r.ci : null, ci, `n = ${n}`);
  }
  /* large n: no overflow in the binomial sums */
  const big = D.medianCI(Array.from({ length: 5001 }, (_, i) => i));
  assert.ok(big && big.ci[0] < 2500 && big.ci[1] > 2500 && big.coverage >= 0.95 && big.coverage < 0.96);
  /* 100,000 values in well under a second (one pass over the binomial terms) */
  const t0 = Date.now(), huge = D.medianCI(Array.from({ length: 100000 }, (_, i) => i));
  assert.ok(Date.now() - t0 < 1000 && huge.ci[0] < 50000 && huge.ci[1] > 50000 && huge.coverage >= 0.95 && huge.coverage < 0.951);
});

test('spread: the F test and its CI equal SciPy; three groups: Brown-Forsythe equals SciPy levene(center = median)', async () => {
  const R = await D.compute(groups, { S, E }), v = R.spread;
  close(v.F, refs.ftest.F, 1e-12, 'F'); close(v.p, refs.ftest.p, 1e-9, 'F test P'); close(v.ci[0], refs.ftest.ci[0], 1e-9); close(v.ci[1], refs.ftest.ci[1], 1e-9);
  same(v.df, [refs.ftest.df1, refs.ftest.df2]);
  const three = await D.compute(refs.three.map((values, i) => ({ name: 'G' + i, values })), { S, E });
  close(three.spread.F, refs.brownForsythe.F, 1e-9, 'Brown-Forsythe F'); close(three.spread.p, refs.brownForsythe.p, 1e-9, 'Brown-Forsythe P');
  const paired = await D.compute(groups, { S, E, paired: true });
  assert.equal(paired.spread, null, 'no spread test between conditions of the same units'); assert.equal(paired.all, null, 'no pooled column');
});

test('the table, Methods and Results: SAMPL and ASA wording, rounded as shown', async () => {
  const R = Object.assign(await D.compute(groups, { S, E }), { measure: 'Weight', unit: 'g', decimals: 1, holder: '' });
  const t = D.rows(R, ALL), row = l => t.rows.find(r => r[0] === l);
  same(t.columns, ['', 'Control', 'Treated', 'All']);
  same(row('Mean (SD)'), ['Mean (SD)', '4.96 (0.70)', '7.10 (1.01)', '6.03 (1.39)']);
  same(row('Median (Q1 to Q3)').slice(1, 3), ['5.00 (4.48 to 5.42)', '6.90 (6.35 to 7.63)']);
  same(row('95% CI of the median').slice(1, 3), ['4.2 to 5.8', '6.1 to 8.2']);
  same(row('Geometric mean (geometric SD)').slice(1, 3), ['4.91 (1.16)', '7.04 (1.15)']);
  same(row('95% CI of the geometric mean').slice(1, 3), ['4.43 to 5.45', '6.38 to 7.77']);
  same(row('Skewness').slice(1, 3), ['-0.12', '0.82']);
  same(row('Shapiro-Wilk'), ['Shapiro-Wilk', 'W = 0.982, P = 0.97', 'W = 0.943, P = 0.59', '']);
  same(row('Lilliefors').slice(1, 3), ['D = 0.087, P > 0.1', 'D = 0.139, P > 0.1']);
  assert.equal(D.spreadLine(R), 'Ratio of variances, Control to Treated: 0.49 (95% CI 0.12 to 1.95); F test P = 0.30; Bonett\'s test P = 0.33');
  const words = [D.methods(R, ALL), D.results(R, ALL), D.tsv(R, ALL), ...D.FIGS.map(([k]) => D.legend(k, R))].join('\n');
  assert.match(D.results(R, ALL), /Control \(n = 10\): mean 4\.96 \(SD 0\.70\), median 5\.00 \(Q1 to Q3, 4\.48 to 5\.42\)\./);
  assert.match(D.results(R, ALL), /does not show that the values come from a normal distribution/);
  assert.doesNotMatch(words, new RegExp('±|' + EM + '|\\bsignifican|\\bshows? (that )?(the )?(data|values) (are|is) normal|\\bproves?\\b|\\bnormally distributed\\b|\\bclearly\\b|\\bstrong(ly)?\\b|\\bmarked(ly)?\\b', 'i'));
  /* a tiny P is never shown as 0: the floor */
  const skew = Array.from({ length: 40 }, (_, i) => Math.exp(i / 4));
  const Rs = Object.assign(await D.compute([{ name: 'Skewed', values: skew }], { S, E }), { measure: 'x', unit: '', decimals: 2, holder: '' });
  assert.match(D.rows(Rs, { sw: true }).rows.find(r => r[0] === 'Shapiro-Wilk')[1], /P <\s0\.001$/);
});

test('values of 0 or below: no geometric mean, CV or log figures, and the reason is said once', async () => {
  const R = Object.assign(await D.compute([{ name: 'A', values: [-1, 0, 2, 3, 4, 5] }, { name: 'B', values: [1, 2, 3] }], { S, E }), { measure: 'x', unit: '', decimals: 0, holder: '' });
  const t = D.rows(R, { core: true, geo: true, cv: true, medianci: true });
  assert.equal(t.rows.find(r => r[0] === 'Geometric mean (geometric SD)')[1], '–');
  assert.equal(t.notes.length, 1);
  assert.match(t.notes[0], /6 values.*every value above 0/);
});

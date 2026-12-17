// Simple slopes, complete cases, means over a subset of levels, mixed by groups, split plots and
// CR2 with case weights, against R 4.3.3 (emmeans 1.10.0, clubSandwich 0.5.10, aov): numbers
// only, lm2-refs.json made by lm2-refs.R. Plus refs-step2 C8.28 (NumPy, SciPy, statsmodels) and
// refs-2 G1.splitPlot.1 (statsmodels), each to its stated tolerance.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createLm } from '../lm.mjs';
import { createEmm } from '../emm.mjs';
import { createSlopes } from '../slopes.mjs';
import { createSplitPlot } from '../splitplot.mjs';
import { createRobust } from '../robust.mjs';
import { loadDist, loadMvt } from '../boost-dist.mjs';

const here = p => new URL(p, import.meta.url);
const json = p => JSON.parse(readFileSync(here(p), 'utf8'));
const R = '../../../docs/research/2026-11-16 R reference values/';
const caseOf = (file, id) => json(R + file).cases.find(c => c.id === id);
const ref = json('./lm2-refs.json'), C = ref.cases;
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist(), mvt = await loadMvt();
const lm = createLm({ la, dist }), emm = createEmm({ la, dist, mvt }), sl = createSlopes({ emm, dist });
const sp = createSplitPlot({ dist }), robust = createRobust({ la, dist });
const D = ref.data.main;
let count = 0;
const close = (a, b, tol) => Number.isFinite(a) && Math.abs(a - b) <= 1e-12 + tol * Math.abs(b);
function same(got, want, label, tol = 1e-9) {
  want = [].concat(want);
  assert.equal(got.length, want.length, label + ': length');
  got.forEach((g, i) => {
    if (want[i] === null) { assert.ok(!Number.isFinite(g), `${label}[${i}]: R gives NA, got ${g}`); return; }
    assert.ok(close(g, want[i], tol), `${label}[${i}]: got ${g}, expected ${want[i]}`);
  });
  count += got.length;
}
const rowsLike = (rows, r, label, tol) => {
  same(rows.map(x => x.estimate), r.est, label + ' est', tol); same(rows.map(x => x.se), r.se, label + ' se', tol);
  if (r.df) same(rows.map(x => x.df), r.df, label + ' df', tol);
  if (r.t) same(rows.map(x => x.t), r.t, label + ' t', tol);
  if (r.p) same(rows.map(x => x.adjust === undefined ? (x.pAdjusted ?? x.p) : x.p), r.p, label + ' p', tol);
};

test('simple slopes: emtrends by group, overall, pairwise, proportional, by a second factor, at a value', () => {
  const m1 = lm.fit({ response: 'y', terms: ['g', 'x', 'g:x', 'h', 'z'] }, D);
  rowsLike(sl.trends(m1, ['g'], 'x').rows, C['s1.g.equal'], 's1');
  rowsLike(sl.trends(m1, [], 'x').rows, C['s1.overall'], 's1 overall');
  rowsLike(emm.contrast(sl.trends(m1, ['g'], 'x'), 'pairwise').rows, C['s1.pairs'], 's1 pairs');
  const m2 = lm.fit({ response: 'y', terms: ['g', 'h', 'x', 'g:h', 'g:x', 'h:x', 'g:h:x', 'z'] }, D);
  for (const w of ['equal', 'proportional']) rowsLike(sl.trends(m2, ['g'], 'x', { weights: w }).rows, C['s2.g.' + w], 's2 ' + w);
  rowsLike(sl.trends(m2, ['g', 'h'], 'x').rows, C['s2.gh'], 's2 gh');
  rowsLike(emm.contrast(sl.trends(m2, ['g', 'h'], 'x'), 'pairwise', { by: 'h', adjust: 'tukey' }).rows, C['s2.byh.tukey'], 's2 tukey', 1e-6);
  const m3 = lm.fit({ response: 'y', terms: ['x', 'z', 'x:z', 'g'] }, D);
  rowsLike(sl.trends(m3, ['g'], 'x', { at: { z: 2.5 } }).rows, C['s3.at'], 's3 at z');
  // x and x:x: our derivative is exact; R's emtrends takes a step of 1e-7, so 1e-6 here
  const m4 = lm.fit({ response: 'y', terms: ['g', 'x', 'g:x', 'x:x'] }, D);
  rowsLike(sl.trends(m4, ['g'], 'x').rows, C['s4.g'], 's4', 1e-6);
  rowsLike(sl.trends(m4, ['g'], 'x', { at: { x: 3 } }).rows, C['s4.at'], 's4 at x', 1e-6);
});

test('simple slopes: C8.28 (slope at mean - sd, mean, mean + sd of the moderator; Johnson-Neyman)', () => {
  const c = caseOf('refs-step2.json', 'C8.28.simpleslopes.1'), e = c.expect, tol = c.tol.rel;
  const fit = lm.fit({ response: 'y', terms: ['x', 'm', 'x:m'] }, c.args);
  for (const at of ['low', 'mean', 'high']) {
    const r = sl.trends(fit, [], 'x', { at: { m: e['at.' + at] } }).rows[0];
    same([r.estimate, r.se, r.t, r.p], [e['slope.' + at], e['se.' + at], e['t.' + at], e['p.' + at]], 'C8.28 ' + at, tol);
  }
  const jn = sl.johnsonNeyman(fit, 'x', 'm');
  same([jn.lower, jn.upper, +jn.significantOutside], [e['jn.lower'], e['jn.upper'], e['jn.significantOutside']], 'C8.28 JN', tol);
});

test('simple slopes: an inestimable first slope leaves the others their intervals (review round 1)', () => {
  const d = { y: [1, 2, 3, 2, 4, 5, 7, 3, 3.5, 5.1, 4, 6.2], g: ['a', 'a', 'a', 'a', 'b', 'b', 'b', 'b', 'c', 'c', 'c', 'c'], x: [2, 2, 2, 2, 1, 2, 3, 4, 1, 2, 4, 5] };
  const fit = lm.fit({ response: 'y', terms: ['g', 'x', 'g:x'] }, d), r = sl.trends(fit, ['g'], 'x').rows;
  assert.equal(r[0].estimable, false);
  for (const row of r.slice(1)) {
    const half = dist.tInv(0.975, row.df) * row.se;
    same([row.lower, row.upper], [row.estimate - half, row.estimate + half], 'interval ' + row.label, 1e-12);
  }
  const m = lm.fit({ response: 'y', terms: ['x', 'h', 'x:h'] }, D);
  assert.throws(() => sl.johnsonNeyman(m, 'x', 'h'), /numeric covariates/);
});

test('missing drop: a cluster array of the original length follows the kept rows (review round 1)', () => {
  const dm = ref.data.missing, model = { response: 'y', terms: ['g', 'x', 'h'], missing: 'drop' };
  const fit = lm.fit(model, dm), cl = dm.y.map((_, i) => 1 + (i % 7));
  const a = robust.vcov(fit, { type: 'CR1', cluster: cl }).cov.flat();
  const b = robust.vcov(fit, { type: 'CR1', cluster: fit.missing.rows.map(i => cl[i]) }).cov.flat();
  same(a, b, 'cluster array', 1e-14);
});

test('simple slopes: refusals and a deliberate error', () => {
  const m1 = lm.fit({ response: 'y', terms: ['g', 'x', 'g:x', 'h'] }, D);
  assert.throws(() => sl.trends(m1, ['g'], 'h'), /factor/);
  assert.throws(() => sl.trends(m1, ['g'], 'z'), /not in the model/);
  assert.throws(() => sl.johnsonNeyman(m1, 'x', 'g'), /slopes:/);
  // the slope taken as the coefficient of x alone (ignoring g:x) fails group c
  const r = C['s1.g.equal'];
  assert.ok(!close(m1.coef('x').estimate, r.est[2], 1e-3));
});

test('missing values: refused by default; drop gives complete cases (R na.omit), rows reported', () => {
  const dm = ref.data.missing, model = { response: 'y', terms: ['g', 'x', 'h', 'g:x'] }; // R's order for g * x + h
  assert.throws(() => lm.fit(model, dm), /lm:/);
  assert.throws(() => lm.fit({ ...model, missing: 'skip' }, dm), /missing must be/);
  const fit = lm.fit({ ...model, missing: 'drop' }, dm), r = C.miss;
  assert.deepEqual(fit.missing.dropped, [3, 8, 16, 21]); // z (row 30) is not in the model
  assert.equal(fit.missing.nOriginal, 40); assert.equal(fit.n, r.nobs); assert.equal(fit.dfResidual, r.dfResidual);
  same(fit.coefficients, r.coef, 'coef'); same(fit.se, r.se, 'se');
  same(lm.anova(fit, { type: 1 }).rows.map(x => x.ss).concat(lm.anova(fit, { type: 1 }).residual.ss), r.type1, 'type 1');
  same(emm.emmeans(fit, 'g').rows.map(x => x.estimate), r['emm.g'], 'emm g'); // covariate mean over the kept rows
  // a level present only in dropped rows is reported
  const lost = lm.fit({ response: 'y', terms: ['g'], missing: 'drop' }, { y: [1, 2, null, 4, 5], g: ['a', 'a', 'c', 'b', 'b'] });
  assert.deepEqual(lost.missing.levelsLost, { g: ['c'] });
  // case weights given as an array follow the kept rows
  const w = dm.y.map((_, i) => 1 + (i % 3));
  const fw = lm.fit({ ...model, missing: 'drop', weights: w }, dm);
  const keep = fw.missing.rows, sub = Object.fromEntries(Object.entries(dm).map(([k, v]) => [k, keep.map(i => v[i])]));
  same(fw.coefficients, lm.fit({ ...model, weights: keep.map(i => w[i]) }, sub).coefficients, 'weights kept', 1e-12);
});

test('means over a subset of levels (emmeans at = list(...)), equal and proportional', () => {
  const m5 = lm.fit({ response: 'y', terms: ['g', 'h', 'g:h', 'x'] }, D);
  for (const w of ['equal', 'proportional']) {
    rowsLike(emm.emmeans(m5, 'h', { weights: w, levels: { g: ['a', 'c'] } }).rows, C['sub.h.' + w], 'sub h ' + w);
    rowsLike(emm.emmeans(m5, 'h', { weights: w, levels: { g: ['a', 'c'], h: 'q' } }).rows, C['sub.both.' + w], 'sub both ' + w);
  }
  rowsLike(emm.emmeans(m5, 'g', { levels: { g: ['a', 'c'] } }).rows, C['sub.g'], 'sub g');
  rowsLike(emm.contrast(emm.emmeans(m5, 'g', { levels: { g: ['b', 'c'] } }), 'pairwise').rows, C['sub.g.pairs'], 'sub pairs');
  assert.throws(() => emm.emmeans(m5, 'g', { levels: { g: ['d'] } }), /not a level/);
  assert.throws(() => emm.emmeans(m5, 'g', { levels: { k: ['a'] } }), /not a factor/);
  assert.throws(() => emm.emmeans(m5, 'g', { levels: { g: [] } }), /no level/);
});

test('by groups with one estimable mean beside groups with several (empty cell), Holm and Tukey', () => {
  const de = Object.fromEntries(Object.keys(D).map(k => [k, []]));
  D.y.forEach((_, i) => { if (!(D.g[i] === 'c' && D.h[i] === 'q')) for (const k of Object.keys(D)) de[k].push(D[k][i]); });
  const m6 = lm.fit({ response: 'y', terms: ['g', 'h', 'g:h'] }, de);
  const cells = emm.emmeans(m6, ['g', 'h']);
  rowsLike(cells.rows, C['mixed.cells'], 'cells');
  for (const adj of ['holm', 'tukey']) {
    const got = emm.contrast(cells, 'pairwise', { by: 'h', adjust: adj }).rows, r = C['mixed.' + adj];
    same(got.map(x => x.estimate), r.est, adj + ' est'); same(got.map(x => x.se), r.se, adj + ' se');
    same(got.map(x => x.pAdjusted), r.p, adj + ' p', adj === 'tukey' ? 1e-6 : 1e-9);
  }
  const byg = emm.contrast(emm.emmeans(m6, ['h', 'g']), 'pairwise', { by: 'g' }).rows;
  same(byg.map(x => x.estimate), C['mixed.pairs.h'].est, 'by g est'); same(byg.map(x => x.p), C['mixed.pairs.h'].p, 'by g p');
  // every group holds one mean: nothing to compare
  assert.throws(() => emm.contrast(emm.emmeans(m6, ['g']), 'pairwise', { by: 'g' }), /nothing to compare/);
});

function strataLike(got, want, label, tol = 1e-9) {
  const names = Object.keys(want).map(k => k.replace(/^Error: /, ''));
  assert.deepEqual(got.strata.map(s => s.name), names, label + ': strata');
  got.strata.forEach((s, i) => {
    const w = want['Error: ' + s.name], terms = [].concat(w.term);
    assert.deepEqual(s.rows.map(r => r.term).concat(s.residual.df > 0 ? ['Residuals'] : []), terms, label + ' ' + s.name + ' terms');
    same(s.rows.map(r => r.df).concat(s.residual.df > 0 ? [s.residual.df] : []), w.df, label + ' ' + s.name + ' df', tol);
    same(s.rows.map(r => r.ss).concat(s.residual.df > 0 ? [s.residual.ss] : []), w.ss, label + ' ' + s.name + ' ss', tol);
    if (s.residual.df > 0) {
      same(s.rows.map(r => r.F), [].concat(w.F).slice(0, s.rows.length), label + ' ' + s.name + ' F', tol);
      same(s.rows.map(r => r.p), [].concat(w.p).slice(0, s.rows.length), label + ' ' + s.name + ' p', tol);
    }
  });
}

test('split plot: G1.splitPlot.1 (strata F, mean squares, P) to its stated 1e-10', () => {
  const c = caseOf('refs-2.json', 'G1.splitPlot.1'), e = c.expect, tol = c.tol.rel;
  const t = sp.aov({ response: 'y', terms: ['forage', 'N', 'forage:N'], error: 'block/forage' }, c.args[0]);
  const whole = t.stratum('block:forage'), within = t.stratum('Within');
  const row = (s, k) => s.rows.find(r => r.term === k);
  same([row(whole, 'forage').F, row(within, 'N').F, row(within, 'forage:N').F], [e['forage.F'], e['N.F'], e['forageN.F']], 'F', tol);
  same([whole.residual.ms, within.residual.ms], [e['MS.mainPlotError'], e['MS.subPlotError']], 'MS', tol);
  same([row(whole, 'forage').p, row(within, 'N').p, row(within, 'forage:N').p], [e['forage.p'], e['N.p'], e['forageN.p']], 'p', 1e-8);
  assert.equal(t.balanced, true);
});

test('split plot: R aov with Error() (split-split plot; unbalanced; covariate)', () => {
  strataLike(sp.aov({ response: 'y', terms: ['A', 'B', 'C', 'A:B', 'A:C', 'B:C', 'A:B:C'], error: 'block/A/B' }, ref.data.split), C.ssp, 'ssp');
  const u = sp.aov({ response: 'y', terms: ['A', 'B', 'A:B'], error: ['block', 'block:A'], duplicates: 'units' }, ref.data.splitUnbal);
  strataLike(u, C['ssp.unbal'], 'unbalanced', 1e-8);
  assert.equal(u.balanced, false);
  strataLike(sp.aov({ response: 'y', terms: ['x', 'A', 'B', 'A:B'], error: 'block/A', duplicates: 'units' }, ref.data.splitCov), C['sp.cov'], 'covariate', 1e-8);
  // deliberate error: the whole-plot factor tested against the sub-plot residual fails R
  const t = sp.aov({ response: 'y', terms: ['A', 'B', 'C', 'A:B', 'A:C', 'B:C', 'A:B:C'], error: 'block/A/B' }, ref.data.split);
  const a = t.stratum('block:A').rows[0];
  assert.ok(!close(a.ms / t.stratum('Within').residual.ms, C.ssp['Error: block:A'].F[0], 1e-3));
  assert.throws(() => sp.aov({ response: 'y', terms: ['A'], error: 'block//A' }, ref.data.split), /splitplot:/);
});

test('CR2 with case weights: clubSandwich vcovCR, Satterthwaite df and p, HTZ Wald test', () => {
  const fit = lm.fit({ response: 'y', terms: ['g', 'x', 'h'], weights: 'w' }, D), r = C.cr2w;
  const v = robust.vcov(fit, { type: 'CR2', cluster: 'cl' });
  same(v.cov.flat(), r.V, 'V');
  const rows = robust.coefficients(fit, { type: 'CR2', cluster: 'cl' }).rows;
  same(rows.map(x => x.se), r.se, 'se'); same(rows.map(x => x.df), r.df, 'df', 1e-8); same(rows.map(x => x.p), r.p, 'p', 1e-8);
  const p = fit.p, Lrow = j => Array.from({ length: p }, (_, k) => +(k === j));
  const w = robust.wald(fit, [Lrow(1), Lrow(2)], { type: 'CR2', cluster: 'cl' });
  same([w.F, w.df2, w.p], [r.F, r.df2, r.pW], 'HTZ', 1e-8);
  // without weights the two CR2 paths agree
  const plain = lm.fit({ response: 'y', terms: ['g', 'x', 'h'] }, D);
  const ones = lm.fit({ response: 'y', terms: ['g', 'x', 'h'], weights: D.y.map(() => 1) }, D);
  const a = robust.coefficients(plain, { type: 'CR2', cluster: 'cl' }).rows, b = robust.coefficients(ones, { type: 'CR2', cluster: 'cl' }).rows;
  same(b.map(x => x.se), a.map(x => x.se), 'unit weights se', 1e-10); same(b.map(x => x.df), a.map(x => x.df), 'unit weights df', 1e-10);
});

test('count', () => { console.log('lm2-refs.json and stated cases: ' + count + ' values compared'); });

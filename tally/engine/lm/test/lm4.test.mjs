// Split-plot marginal means with error strata, random blocks (balanced), the Tukey and Dunnett
// wrappers and missingPeriod per subject in the crossover, against R 4.3.3 (emmeans 1.10.0 on
// aov with Error() and on lme4 1.1.35.1 lmer, Kenward-Roger by pbkrtest 0.5.2, Satterthwaite by
// lmerTest 3.1.3) and the stored refs-2 cases: numbers only, lm4-refs.json made by lm4-refs.R.
// Tolerance: 1e-9 relative against emmeans on aov and lm (exact arithmetic); 1e-5 against lmer
// (its optimiser stops at about 1e-7 in the variance components).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createSplitPlot } from '../splitplot.mjs';
import { createWrappers } from '../wrappers.mjs';
import { createCrossover } from '../crossover.mjs';
import { loadDist, loadMvt } from '../boost-dist.mjs';

const here = p => new URL(p, import.meta.url);
const json = p => JSON.parse(readFileSync(here(p), 'utf8'));
const { cases: C, data: D } = json('./lm4-refs.json');
const refs2 = new Map([...json('../../../docs/research/2026-11-16 R reference values/refs-2.json').cases,
  ...json('../../../docs/research/2026-11-followup/reference-values.json').cases].map(c => [c.id, c]));
const L2 = json('./lm2-refs.json').data, L3 = json('./lm3-refs.json').data;
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist(), mvt = await loadMvt();
const sp = createSplitPlot({ la, dist }), w = createWrappers({ la, dist, mvt }), cx = createCrossover({ la, dist, mvt });
const close = (a, b, tol) => Number.isFinite(a) && Math.abs(a - b) <= 1e-12 + tol * Math.abs(b);
function same(got, want, label, tol = 1e-9) {
  want = [].concat(want); got = [].concat(got);
  assert.equal(got.length, want.length, label + ': length');
  got.forEach((g, i) => assert.ok(close(g, want[i], tol), `${label}[${i}]: got ${g}, expected ${want[i]}`));
}
const means = (rows, ref, label, tol = 1e-9) => {
  same(rows.map(r => r.estimate), ref.est, label + ' est', tol); same(rows.map(r => r.se), ref.se, label + ' se', tol); same(rows.map(r => r.df), ref.df, label + ' df', tol);
};
const ctr = (rows, ref, label, tol = 1e-9, p = 'p') => {
  same(rows.map(r => r.estimate), ref.est, label + ' est', tol); same(rows.map(r => r.se), ref.se, label + ' se', tol);
  same(rows.map(r => r.df), ref.df, label + ' df', tol); same(rows.map(r => r[p]), ref.p, label + ' p', tol * 10);
  if (ref.lo) rows.forEach((r, i) => { // limits: tolerance on the scale of the standard error (a limit can be near 0)
    for (const [g, want] of [[r.lower, ref.lo[i]], [r.upper, ref.hi[i]]]) assert.ok(Math.abs(g - want) <= tol * (ref.se[i] + Math.abs(ref.est[i])), `${label} limit[${i}]: got ${g}, expected ${want}`);
  });
};
const SP = refs2.get('G1.splitPlot.1');
const spModel = { response: 'y', terms: ['forage', 'N', 'forage:N'], error: 'block/forage' };

test('split plot G1.splitPlot.1: means and differences with error strata, as emmeans on aov with Error()', () => {
  for (const [k, specs] of [['forage', ['forage']], ['N', ['N']], ['cell', ['forage', 'N']], ['overall', []]]) means(sp.means(spModel, SP.args[0], specs).rows, C['sp.aov.' + k], 'aov ' + k);
  const f = sp.means(spModel, SP.args[0], ['forage']), cell = sp.means(spModel, SP.args[0], ['forage', 'N']), n = sp.means(spModel, SP.args[0], ['N']);
  ctr(sp.contrast(f, 'pairwise').rows, C['sp.aov.pairs.forage'], 'aov forage pairs');
  ctr(sp.contrast(n, 'pairwise', { adjust: 'holm' }).rows, { ...C['sp.aov.pairs.N'], lo: null }, 'aov N pairs holm', 1e-9, 'pAdjusted'); // R's Holm intervals are Bonferroni; ours stay unadjusted
  ctr(sp.contrast(cell, 'pairwise', { by: 'forage' }).rows, C['sp.aov.pairs.NbyF'], 'aov N within forage');
  ctr(sp.contrast(cell, 'pairwise', { by: 'N' }).rows, C['sp.aov.pairs.FbyN'], 'aov forage within N (two strata, Satterthwaite)');
  // variance components and strata against the stored REML (Kenward-Roger) values of refs-2
  const e = SP.expect, vc = Object.fromEntries(f.components.map(c => [c.term, c.variance]));
  same([vc.block, vc['block:forage'], vc.Residual], [e['var.block'], e['var.mainPlot'], e['var.resid']], 'refs-2 var', 1e-8);
  assert.equal(f.negativeComponent, false);
  // deliberate error: every mean on the sub-plot error (block and main plots fixed) fails
  const wrong = f.stratumVariance.at(-1).variance / 16;
  assert.ok(!close(Math.sqrt(wrong), C['sp.aov.forage'].se[0], 1e-3));
});

test('split plot against lmer (block and block:forage random): Kenward-Roger and Satterthwaite', () => {
  const cell = sp.means(spModel, SP.args[0], ['forage', 'N']);
  for (const [k, specs] of [['forage', ['forage']], ['N', ['N']], ['cell', ['forage', 'N']], ['overall', []]]) means(sp.means(spModel, SP.args[0], specs).rows, C['sp.lmer.' + k], 'lmer ' + k, 1e-5);
  means(cell.rows, C['sp.sat.cell'], 'lmer sat cell', 1e-5);
  ctr(sp.contrast(cell, 'pairwise', { by: 'N' }).rows, C['sp.lmer.pairs.FbyN'], 'lmer forage within N', 1e-5);
  ctr(sp.contrast(cell, 'pairwise', { by: 'forage' }).rows, C['sp.lmer.pairs.NbyF'], 'lmer N within forage', 1e-5);
  const vc = Object.fromEntries(cell.components.map(c => [c.term, c.variance]));
  same([vc.block, vc['block:forage'], vc.Residual], [C['sp.vc'].block, C['sp.vc']['block:forage'], C['sp.vc'].Residual], 'lmer vc', 1e-5);
});

test('split-split plot (four strata): as aov strata; a negative component is flagged, where lmer (set to 0) differs', () => {
  const m = { response: 'y', terms: ['A', 'B', 'C', 'A:B', 'A:C', 'B:C', 'A:B:C'], error: 'block/A/B' };
  const abc = sp.means(m, L2.split, ['A', 'B', 'C']);
  means(abc.rows, C['ssp.aov.ABC'], 'aov ABC');
  assert.equal(abc.negativeComponent, true);
  assert.ok(abc.components.find(c => c.term === 'block:A').variance < 0);
  assert.equal(C['ssp.vc']['block:A'], 0); // lmer's boundary fit
  // C is in the bottom stratum: its comparisons do not involve block:A, so they agree with lmer
  ctr(sp.contrast(abc, 'pairwise', { by: ['A', 'B'] }).rows, C['ssp.pairs.CbyAB'], 'C within A x B (lmer)', 1e-5);
  // A involves block:A: here the two analyses differ (stated, not hidden)
  const a = sp.means(m, L2.split, ['A']);
  assert.ok(!close(a.rows[0].se, C['ssp.A'].se[0], 1e-3));
});

test('a positive-component split plot (seed 4): as aov and lmer; the nested animal case G1.nested.mixed.kr', () => {
  const mm = { response: 'y', terms: ['A', 'B', 'A:B'], error: 'block/A' };
  const a = sp.means(mm, D.neg, ['A']);
  means(a.rows, C['neg.aov.A'], 'aov A'); means(sp.means(mm, D.neg, ['A', 'B']).rows, C['neg.aov.cell'], 'aov cell');
  means(a.rows, C['neg.lmer.A'], 'lmer A', 1e-5);
  const k = refs2.get('G1.nested.mixed.kr'), e = k.expect;
  const nm = sp.means({ response: 'y', terms: ['trt'], factors: { trt: true }, error: 'animal' }, k.args[0], ['trt']);
  const d = sp.contrast(nm, 'trt.vs.ctrl').rows[0];
  same([d.estimate, d.se, d.df], [e.btrt, e['krSE.btrt'], e['trt.krDdf']], 'nested trt', 1e-6);
  same([d.t * d.t, d.p], [e['trt.krF'], e['trt.krP']], 'nested F and p', 1e-6);
  const vc = Object.fromEntries(nm.components.map(c => [c.term, c.variance]));
  same([vc.animal, vc.Residual], [e['var.animal'], e['var.resid']], 'nested var', 1e-6);
});

test('split plot means: unbalanced data and a covariate are refused (reason unbalanced, engine/mixed)', () => {
  const m = { response: 'y', terms: ['A', 'B', 'A:B'], error: 'block/A', duplicates: 'units' };
  for (const [data, model] of [[L2.splitUnbal, m], [L2.splitCov, { ...m, terms: ['x', 'A', 'B', 'A:B'] }]]) {
    assert.throws(() => sp.means(model, data, ['A']), e => e.reason === 'unbalanced' && /engine\/mixed/.test(e.message));
  }
  // unequal blocks: a block with an extra copy of one plot
  const extra = Object.fromEntries(Object.entries(D.neg).map(([k, v]) => [k, v.concat(v.slice(0, 3))]));
  extra.block = extra.block.map((b, i) => (i >= 36 ? 'k5' : b));
  assert.throws(() => sp.means(m, extra, ['A']), e => e.reason === 'unbalanced');
  // two blocks of unequal size, treatments proportional (one-dimensional block stratum): refused
  const two = { block: [1, 1, 1, 1, 2, 2, 2, 2, 2, 2, 2, 2], trt: Array.from({ length: 12 }, (_, i) => 'AB'[i % 2]), y: [10, 12, 11, 14, 15, 18, 14, 19, 16, 17, 13, 20] };
  assert.equal(sp.aov({ response: 'y', terms: ['trt'], factors: { trt: true }, error: 'block', duplicates: 'units' }, two).balanced, true);
  assert.throws(() => sp.means({ response: 'y', terms: ['trt'], factors: { trt: true }, error: 'block', duplicates: 'units' }, two, ['trt']), e => e.reason === 'unbalanced' && /unequal size/.test(e.message));
  assert.throws(() => createSplitPlot({ dist }).means(m, D.neg, ['A']), /linear algebra/);
  assert.throws(() => sp.contrast(sp.means(m, D.neg, ['A']), 'pairwise', { adjust: 'tukey' }), /none, bonferroni/);
});

test('random blocks: G1.rcbd.1, replicated blocks, Latin square rows and columns random', () => {
  const rc = refs2.get('G1.rcbd.1'), r = w.rcbd(rc.args[0], { random: true }), e = rc.expect;
  same([r.trt.F, r.trt.ddf, r.trt.p, r.variance.block, r.variance.residual],
    [e['mixed.trt.F'], e['mixed.trt.ddf'], e['mixed.trt.p'], e['mixed.var.block'], e['mixed.var.resid']], 'refs-2 rcbd mixed', 1e-8);
  same([r.trt.F, r.trt.ddf, r.trt.p], [C['rcbd.F']['F value'], C['rcbd.F'].DenDF, C['rcbd.F']['Pr(>F)']], 'lmer KR F', 1e-6);
  means(r.means, C['rcbd.aov.trt'], 'aov rcbd'); means(r.means, C['rcbd.trt'], 'lmer rcbd', 1e-5);
  ctr(r.pairs, C['rcbd.pairs'], 'lmer rcbd pairs', 1e-5);
  same([r.variance.block, r.variance.residual], [C['rcbd.vc'].block, C['rcbd.vc'].Residual], 'lmer rcbd vc', 1e-5);
  const g = w.rcbd(D.grcbd, { random: true, duplicates: 'units' });
  means(g.means, C['grcbd.trt'], 'replicated blocks', 1e-5); ctr(g.pairs, C['grcbd.pairs'], 'replicated pairs', 1e-5);
  same([g.trt.F, g.trt.ddf, g.trt.p], [C['grcbd.F']['F value'], C['grcbd.F'].DenDF, C['grcbd.F']['Pr(>F)']], 'replicated F', 1e-6);
  const ls = refs2.get('G1.latinSquare.1'), l = w.latinSquare(ls.args[0], { random: true }), le = ls.expect;
  same([l.trt.F, l.trt.ddf, l.trt.p, l.variance.row, l.variance.col, l.variance.residual],
    [le['mixed.trt.F'], le['mixed.trt.ddf'], le['mixed.trt.p'], le['mixed.var.row'], le['mixed.var.col'], le['mixed.var.resid']], 'refs-2 latin mixed', 1e-8);
  means(l.means, C['latin.trt'], 'lmer latin (KR)', 1e-5); means(l.means, C['latin.trt.sat'], 'lmer latin (Satterthwaite)', 1e-4); // lmerTest differentiates numerically
  ctr(l.pairs, C['latin.pairs'], 'lmer latin pairs', 1e-5);
  // the fixed-block results are unchanged
  assert.equal(w.rcbd(rc.args[0]).random, undefined);
});

test('random blocks: an unbalanced block design is refused with the pointer to engine/mixed', () => {
  const rc = refs2.get('G1.rcbd.1').args[0], cut = Object.fromEntries(Object.entries(rc).map(([k, v]) => [k, v.slice(1)]));
  assert.throws(() => w.rcbd(cut, { random: true }), e => e.reason === 'unbalanced' && /engine\/mixed/.test(e.message));
  const dup = Object.fromEntries(Object.entries(rc).map(([k, v]) => [k, v.concat(v.slice(0, 1))]));
  assert.throws(() => w.rcbd(dup, { random: true }), e => e.reason === 'unbalanced');
  assert.throws(() => w.rcbd(cut), /each treatment once/); // fixed blocks: the old message
});

test('Tukey wrapper: G1.tukey.1 (one-way, unequal n) and a two-way factorial against emmeans', () => {
  const c = refs2.get('G1.tukey.1'), t = w.tukey(c.args[0]);
  const key = { 'g002 - g001': 'B-A', 'g003 - g001': 'C-A', 'g003 - g002': 'C-B' };
  for (const r of t.comparisons) {
    const k = key[r.contrast];
    assert.ok(k, r.contrast);
    same([r.estimate, r.p, r.lower, r.upper], [c.expect[k + '.diff'], c.expect[k + '.p'], c.expect[k + '.lwr'], c.expect[k + '.upr']], 'G1.tukey.1 ' + k, 1e-7);
  }
  const cols = { g: c.args[0].flatMap((v, i) => v.map(() => 'ABC'[i])), y: c.args[0].flat() };
  assert.deepEqual(w.tukey(cols, { group: 'g' }).comparisons.map(r => r.contrast), ['B - A', 'C - A', 'C - B']);
  // factorial: emmeans gives earlier minus later; the wrapper later minus earlier
  const neg = rows => rows.map(r => ({ ...r, estimate: -r.estimate, lower: -r.upper, upper: -r.lower }));
  const byA = w.tukey(D.f2, { factors: ['A', 'B'], specs: 'B', by: 'A' });
  const ref = C['tukey.BbyA'];
  ctr(neg(byA.comparisons), { ...ref, lo: ref.lo, hi: ref.hi }, 'Tukey B within A', 1e-7);
  ctr(neg(w.tukey(D.f2, { factors: ['A', 'B'], specs: 'B' }).comparisons), C['tukey.B'], 'Tukey B averaged over A', 1e-7);
  assert.throws(() => createWrappers({ la, dist }).tukey(c.args[0]), /multivariate t/);
});

test('Dunnett wrapper: G1.dunnett.1 (control A; exact shared-control quadrature), control by label, one-sided', () => {
  const c = refs2.get('G1.dunnett.1'), e = c.expect;
  const d = w.dunnett([c.args[1], ...c.args[0]]);
  d.comparisons.forEach((r, i) => {
    const k = 'BC'[i];
    same([r.t, r.p, r.critical, r.lower, r.upper], [e[k + '.stat'], e[k + '.p'], e.crit, e[k + '.lwr'], e[k + '.upr']], 'G1.dunnett.1 ' + k, 1e-8);
    assert.equal(r.method, 'quadrature');
  });
  const cols = { g: [...c.args[0][0].map(() => 'B'), ...c.args[0][1].map(() => 'C'), ...c.args[1].map(() => 'ctl')], y: [...c.args[0][0], ...c.args[0][1], ...c.args[1]] };
  const byLabel = w.dunnett(cols, { group: 'g', control: 'ctl' });
  assert.deepEqual(byLabel.comparisons.map(r => r.contrast), ['B - ctl', 'C - ctl']);
  same(byLabel.comparisons.map(r => r.p), [e['B.p'], e['C.p']], 'by label', 1e-8);
  const up = w.dunnett(cols, { group: 'g', control: 'ctl', alternative: 'greater' });
  up.comparisons.forEach((r, i) => assert.ok(r.p < byLabel.comparisons[i].p && r.upper === Infinity));
});

test('crossover: missingPeriod per subject (s09 and s18 not given, s14 given and lost), as R lm', () => {
  const r = cx.fit(L3.cx, { reference: 'A', carryover: true, missingPeriod: { s09: 'not-given', s18: 'not-given', s14: 'not-measured' }, level: 0.95 });
  ctr(r.vsReference, C['cxmix.trt'], 'per subject vs A');
  same(r.carryover.rows.map(x => x.estimate), C['cxmix.carry'].est, 'carry est'); same(r.carryover.rows.map(x => x.se), C['cxmix.carry'].se, 'carry se');
  same(r.carryover.test.F, C['cxmix.carryF'], 'carry F', 1e-8);
  assert.deepEqual(r.missingPeriod, { s09: 'not-given', s18: 'not-given', s14: 'not-measured' });
  // s14 unnamed takes 'not-measured': the same fit
  same(cx.fit(L3.cx, { reference: 'A', carryover: true, missingPeriod: { s09: 'not-given', s18: 'not-given' } }).vsReference.map(x => x.estimate), C['cxmix.trt'].est, 'default per subject');
  // differs from both single rules (deliberate error)
  for (const rule of ['not-given', 'not-measured']) assert.ok(!close(cx.fit(L3.cx, { reference: 'A', carryover: true, missingPeriod: rule }).vsReference[0].estimate, C['cxmix.trt'].est[0], 1e-6));
  assert.throws(() => cx.fit(L3.cx, { reference: 'A', carryover: true, missingPeriod: { s99: 'not-given' } }), /not in the data/);
  assert.throws(() => cx.fit(L3.cx, { reference: 'A', carryover: true, missingPeriod: { s09: 'gone' } }), /s09 must be/);
  assert.throws(() => cx.fit(L3.cx, { reference: 'A', carryover: true, missingPeriod: ['not-given'] }), /missingPeriod must be/);
});

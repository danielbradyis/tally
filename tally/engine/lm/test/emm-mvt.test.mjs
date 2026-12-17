// Tukey and Dunnett adjusted p-values and simultaneous intervals through emm.mjs (tally_mvt.mjs).
// References (numbers only): G1.tukey.1 (SciPy, R TukeyHSD) and G1.dunnett.1 (NumPy and SciPy integrals,
// R mvtnorm TVPACK) from docs/research; emm-mvt-refs.json (SciPy studentized_range and multivariate_t on the
// unbalanced U1 design of emm-refs.json, made by make-emm-mvt-refs.py); the fly critical value 2.616533
// (SETTLED.md, section 2). No R emmeans or multcomp number is stored for these two adjustments (R is not
// installed where this was written); multcomp's default is randomised in the third decimal, so only
// deterministic values are used as exact references.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createLm } from '../lm.mjs';
import { createEmm } from '../emm.mjs';
import { loadDist, loadMvt } from '../boost-dist.mjs';

const here = p => new URL(p, import.meta.url);
const json = p => JSON.parse(readFileSync(here(p), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist(), mvt = await loadMvt();
const lm = createLm({ la, dist }), emm = createEmm({ la, dist, mvt });
const refs1 = json('../../../docs/research/2026-11-followup/reference-values.json').cases;
const U1 = json('./emm-refs.json').U1, S = json('./emm-mvt-refs.json');
const near = (what, got, want, rel, abs = 0) => assert.ok(Math.abs(got - want) <= abs + rel * Math.abs(want), `${what}: got ${got}, expected ${want}`);
const stack = groups => ({ g: groups.flatMap((v, i) => v.map(() => 'g' + i)), y: groups.flat() });

test('Tukey-Kramer, G1.tukey.1 (unequal n): p and simultaneous limits', () => {
  const c = refs1.find(k => k.id === 'G1.tukey.1'), f = lm.fit({ response: 'y', terms: ['g'] }, stack(c.args[0]));
  const res = emm.contrast(emm.emmeans(f, 'g'), 'pairwise', { adjust: 'tukey' });
  assert.ok(res.adjustAvailable);
  const want = { 'g0 - g1': 'B-A', 'g0 - g2': 'C-A', 'g1 - g2': 'C-B' }; // ours is earlier minus later: the reference's difference negated
  assert.equal(res.rows.length, 3);
  for (const r of res.rows) {
    const key = want[r.contrast];
    assert.ok(key, r.contrast);
    near(key + '.p', r.pAdjusted, c.expect[key + '.p'], 1e-7);
    near(key + '.diff', -r.estimate, c.expect[key + '.diff'], 1e-9);
    near(key + '.lwr', -r.upperAdjusted, c.expect[key + '.lwr'], 1e-7, 1e-9);
    near(key + '.upr', -r.lowerAdjusted, c.expect[key + '.upr'], 1e-7, 1e-9);
    assert.equal(r.pAdjustedError, 0);
  }
});

test('Dunnett, G1.dunnett.1 (control A, 8, 6 and 7 observations): exact shared-control quadrature', () => {
  const c = refs1.find(k => k.id === 'G1.dunnett.1'), e = c.expect;
  const f = lm.fit({ response: 'y', terms: ['g'] }, stack([c.args[1], c.args[0][0], c.args[0][1]]));
  const res = emm.contrast(emm.emmeans(f, 'g'), 'trt.vs.ctrl', { adjust: 'dunnett' });
  assert.deepEqual(res.rows.map(r => r.contrast), ['g1 - g0', 'g2 - g0']);
  res.rows.forEach((r, i) => {
    const k = i === 0 ? 'B' : 'C';
    near(k + '.stat', r.t, e[k + '.stat'], 1e-9);
    near(k + '.p', r.pAdjusted, e[k + '.p'], 1e-9);
    near(k + '.crit', r.critical, e.crit, 1e-9);
    near(k + '.lwr', r.lowerAdjusted, e[k + '.lwr'], 1e-8, 1e-9);
    near(k + '.upr', r.upperAdjusted, e[k + '.upr'], 1e-8, 1e-9);
    assert.equal(r.adjustMethod, 'quadrature'); assert.equal(r.pAdjustedError, 0);
  });
});

test('Dunnett, the fly example: five doses against a control, correlation 0.5 exactly, df 41: 2.616533', () => {
  // 6 groups of 8 and a covariate that is the same in every group (orthogonal to the groups): residual df 48 - 6 - 1 = 41.
  const z = [-3.5, -2.5, -1.5, -0.5, 0.5, 1.5, 2.5, 3.5], d = { g: [], y: [], z: [] };
  for (let i = 0; i < 6; i++) z.forEach((v, j) => { d.g.push('g' + i); d.z.push(v); d.y.push(Math.sin(7 * i + 3 * j) * 2 + i * 0.3 + v * 0.1); });
  const f = lm.fit({ response: 'y', terms: ['g', 'z'] }, d);
  assert.equal(f.dfResidual, 41);
  const res = emm.contrast(emm.emmeans(f, 'g'), 'trt.vs.ctrl', { adjust: 'dunnett' });
  assert.equal(res.rows.length, 5);
  res.rows.forEach(r => { assert.equal(r.critical.toFixed(6), '2.616533'); assert.equal(r.adjustMethod, 'quadrature'); });
});

test('unbalanced 3 x 2 with a covariate (R emmeans design U1): Tukey p from R\'s own t and df, critical value, SciPy', () => {
  const f = lm.fit({ response: 'y', terms: ['A', 'B', 'A:B', 'x'] }, U1.data);
  const res = emm.contrast(emm.emmeans(f, 'A'), 'pairwise', { adjust: 'tukey' });
  assert.equal(S.df, f.dfResidual);
  res.rows.forEach((r, i) => {
    near('t ' + i, r.t, U1.pairs.t[i], 1e-9); // R's t, the input of the SciPy range
    near('p ' + i, r.pAdjusted, S.tukey.p[i], 1e-5, 1e-14);
    near('crit ' + i, r.critical, S.tukey.crit, 1e-7);
  });
});

test('U1 Dunnett (control a1): exact quadrature agrees with SciPy multivariate t; unadjusted p unchanged', () => {
  const f = lm.fit({ response: 'y', terms: ['A', 'B', 'A:B', 'x'] }, U1.data);
  const res = emm.contrast(emm.emmeans(f, 'A'), 'trt.vs.ctrl', { adjust: 'dunnett' });
  res.rows.forEach((r, i) => {
    near('t ' + i, r.t, S.dunnett.t[i], 1e-9);
    near('p ' + i, r.pAdjusted, S.dunnett.p[i], 1e-6, 1e-12 + 6 * S.dunnett.pSE[i]);
    assert.ok(r.pAdjusted >= r.p && r.pAdjusted <= Math.min(1, 2 * r.p + 1e-12));
  });
  near('crit', res.rows[0].critical, S.dunnett.crit, 2e-5);
});

test('general correlation (three contrasts, no shared control): seeded quasi-Monte Carlo with its stated error', () => {
  const f = lm.fit({ response: 'y', terms: ['A', 'B', 'A:B', 'x'] }, U1.data);
  const m = emm.emmeans(f, ['A', 'B']); // A fastest
  const set = { c1: [1, -1, 0, 0, 0, 0], c2: [0, 1, -1, 0, 0, 0], c3: [0, 0, 0, 1, -1, 0] };
  const a = emm.contrast(m, set, { adjust: 'dunnett' }), b = emm.contrast(m, set, { adjust: 'dunnett' });
  a.rows.forEach((r, i) => {
    assert.equal(r.adjustMethod, 'qmc');
    assert.ok(r.pAdjustedError > 0 && r.pAdjustedError < 1e-5);
    near('t ' + i, r.t, S.maxt3.t[i], 1e-9);
    assert.ok(Math.abs(r.pAdjusted - S.maxt3.p[i]) <= r.pAdjustedError + 6 * S.maxt3.pSE[i] + 1e-9, `p ${i}: ${r.pAdjusted} vs ${S.maxt3.p[i]}`);
    assert.equal(r.pAdjusted, b.rows[i].pAdjusted); // fixed seed: the same answer every run
  });
  near('crit', a.rows[0].critical, S.maxt3.crit, 3e-5);
});

test('one-sided Dunnett: limits, mirror symmetry, and refusals', () => {
  const c = refs1.find(k => k.id === 'G1.dunnett.1'), g = [c.args[1], c.args[0][0], c.args[0][1]];
  const run = (groups, alternative) => emm.contrast(emm.emmeans(lm.fit({ response: 'y', terms: ['g'] }, stack(groups)), 'g'), 'trt.vs.ctrl', { adjust: 'dunnett', alternative });
  const two = run(g, 'two-sided'), gt = run(g, 'greater'), neg = run(g.map(v => v.map(u => -u)), 'less');
  gt.rows.forEach((r, i) => {
    assert.ok(r.pAdjusted < two.rows[i].pAdjusted && r.upperAdjusted === Infinity && r.critical < two.rows[i].critical);
    near('lower ' + i, r.lowerAdjusted, r.estimate - r.critical * r.se, 1e-12);
    near('mirror p ' + i, neg.rows[i].pAdjusted, r.pAdjusted, 1e-12);
    assert.equal(neg.rows[i].lowerAdjusted, -Infinity);
    near('mirror limit ' + i, -neg.rows[i].upperAdjusted, r.lowerAdjusted, 1e-12);
  });
  const f = lm.fit({ response: 'y', terms: ['g'] }, stack(g)), m = emm.emmeans(f, 'g');
  assert.throws(() => emm.contrast(m, 'pairwise', { adjust: 'tukey', alternative: 'greater' }), /two-sided only/);
  assert.throws(() => emm.contrast(m, 'trt.vs.ctrl', { adjust: 'holm', alternative: 'less' }), /Dunnett/);
  assert.throws(() => emm.contrast(m, { mix: [0.5, 0.5, -1] }, { adjust: 'tukey' }), /two means/);
  assert.throws(() => emm.contrast(m, 'pairwise', { adjust: 'dunnett', alternative: 'both' }), /alternative/);
});

test('review fixes: singular Dunnett sets are integrated (engine-fix-3c; were refused); Tukey counts only estimable means; one-sided on the quasi-Monte Carlo path', () => {
  const f = lm.fit({ response: 'y', terms: ['A', 'B', 'A:B', 'x'] }, U1.data), m6 = emm.emmeans(f, ['A', 'B']);
  const three = { c1: [1, -1, 0, 0, 0, 0], c2: [0, 1, -1, 0, 0, 0], c3: [0, 0, 0, 1, -1, 0] };
  // engine-fix-3c: a singular set (all pairwise differences) is now integrated (tally_mvt joins the dependent limits), as
  // emmeans adjust = "mvt"; it was refused "cannot be integrated". With equal groups it is Tukey's test.
  const sA = emm.contrast(emm.emmeans(f, 'A'), 'pairwise', { adjust: 'dunnett' });
  // Unequal groups (fix round 1): against mvtnorm pmvt on the same t ratios and correlation (emmeans contrast vcov; df 23;
  // GenzBretz(maxpts 5e6, abseps 1e-7), stated error 1.4e-7): 0.0412448, below 1e-9, 0.0000299. Both sides are quasi-Monte
  // Carlo on an integrand with a kink (the joined limits); the engine's own stated error is asserted too, and the
  // tolerance is 3e-4 absolute, the size of the gap seen against the exact Tukey integral in the equal-group case below.
  [0.0412448, 0, 0.0000299].forEach((R, i) => { const r = sA.rows[i]; assert.ok(Math.abs(r.pAdjusted - R) <= 3e-4, 'pairwise ' + i + ': got ' + r.pAdjusted + ', pmvt ' + R); assert.ok(r.pAdjusted >= r.p - 1e-9 && r.pAdjusted <= 1); });
  near('t ratio a1 - a2 (emmeans -2.589)', sA.rows[0].t ?? sA.rows[0].tRatio ?? sA.rows[0].statistic, -2.589, 0, 1e-3);
  const c = refs1.find(k => k.id === 'G1.tukey.1'), f4 = lm.fit({ response: 'y', terms: ['g'] }, stack([...c.args[0], c.args[0][0].map(v => v + 1)]));
  const s4 = emm.contrast(emm.emmeans(f4, 'g'), 'pairwise', { adjust: 'dunnett' }), t4 = emm.contrast(emm.emmeans(f4, 'g'), 'pairwise', { adjust: 'tukey' }); // six contrasts of rank 3
  s4.rows.forEach((r, i) => near('singular max-t against Tukey ' + i, r.pAdjusted, t4.rows[i].pAdjusted, 0, 1e-3)); // quasi-Monte Carlo against the exact range integral
  const gt = emm.contrast(m6, three, { adjust: 'dunnett', alternative: 'greater' }), two = emm.contrast(m6, three, { adjust: 'dunnett' });
  const neg = emm.contrast(m6, { c1: [-1, 1, 0, 0, 0, 0], c2: [0, -1, 1, 0, 0, 0], c3: [0, 0, 0, -1, 1, 0] }, { adjust: 'dunnett', alternative: 'less' });
  gt.rows.forEach((r, i) => {
    assert.equal(r.adjustMethod, 'qmc'); assert.ok(r.upperAdjusted === Infinity && r.critical < two.rows[i].critical);
    near('mirror p ' + i, neg.rows[i].pAdjusted, r.pAdjusted, 1e-12); // same seed, same points: exact mirror
    near('mirror limit ' + i, -neg.rows[i].upperAdjusted, r.lowerAdjusted, 1e-9);
  });
  // an empty cell: the h = v group has 3 estimable means, so k = 3 (not 4)
  const d = { g: [], h: [], y: [] };
  for (const [g, h] of [['g1', 'u'], ['g2', 'u'], ['g3', 'u'], ['g4', 'u'], ['g1', 'v'], ['g2', 'v'], ['g3', 'v']])
    for (let r = 0; r < 4; r++) { d.g.push(g); d.h.push(h); d.y.push(Math.sin(5 * d.y.length) + (g === 'g2' ? 1 : 0)); }
  const f2 = lm.fit({ response: 'y', terms: ['g', 'h'] }, d); // additive: every mean estimable...
  const f3 = lm.fit({ response: 'y', terms: ['g', 'h', 'g:h'] }, d); // ...with the interaction g4 v is empty
  const t3 = emm.contrast(emm.emmeans(f3, ['g', 'h']), 'pairwise', { adjust: 'tukey', by: 'h' }).rows;
  assert.ok(t3.some(r => r.by.h === 'v'));
  const rowsV = t3.filter(r => r.by.h === 'v' && r.estimable), rowsU = t3.filter(r => r.by.h === 'u');
  near('k=3 critical', rowsV[0].critical, mvt.tukey_quantile(0.95, 3, f3.dfResidual) / Math.SQRT2, 1e-12);
  near('k=4 critical', rowsU[0].critical, mvt.tukey_quantile(0.95, 4, f3.dfResidual) / Math.SQRT2, 1e-12);
  void f2;
});

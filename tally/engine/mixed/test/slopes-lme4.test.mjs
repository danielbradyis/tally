// Catalogue 7.7, the part left open on 25 Nov: the random-slopes ladder with THREE random slopes and with NESTED
// grouping factors, against R lme4 (job slopes-lme4, 26 Nov 2026). Reference numbers only: R 4.3.3, lme4 1.1.35.1,
// made by tally/docs/jobs/slopes-lme4/make-slopes-lme4-refs.R and stored beside it in slopes-lme4-refs.json
// (the data sets are in that file too). No R or lme4 source was opened.
//
// Data sets: T1 three slopes, balanced; T2 three slopes, unbalanced, covariates far from zero; T3 three slopes over two
// crossed factors; N1 mice in cages in rooms (labels reused), one slope by cage; N2 cages in rooms, three slopes by
// cage; S1 a singular fit; F1 a plan with as many random effects as rows (lme4 refuses it, the ladder moves down).
// For each, lme4 fitted the planned model and every no-correlation model on centred covariates (all subsets of the
// slopes), by REML and by ML, with lmerControl(optimizer = "bobyqa", optCtrl = list(rhobeg = 2e-3, rhoend = 1e-10,
// maxfun = 2e5), calc.derivs = FALSE) and one restart from the answer.
//
// Tolerances, and why. The criterion is flat at its minimum, so two optimisers that stop near it agree far better on
// the criterion than on the parameters: an error e in a variance parameter moves the criterion by about e squared.
//   criterion (-2 log likelihood) and log-likelihood   1e-8 absolute (seen: at most 9e-12 on values of 180 to 1,600)
//   fixed effects                                      1e-6 relative + 1e-7
//   standard errors                                    1e-5 relative
//   variances and covariances                          1e-4 of the scale sqrt(v_ii v_jj) of the pair, + 1e-6 for a
//                                                      variance at zero (seen: at most 1.2% of this limit)
// Seen = the largest difference over the 112 lme4 fits in the reference file (26 Nov 2026, REPORT.md of the job);
// standard errors differed by at most 4e-7 relative. lme4's own restart moved its criterion by less than 2e-11 in
// every fit. The limits are wider than what was seen because they must hold on other machines and browsers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createMixed } from '../mixed.mjs';
import { createSlopesLadder } from '../slopes-ladder.mjs';

const here = p => new URL(p, import.meta.url);
const R = JSON.parse(readFileSync(here('../../../docs/jobs/slopes-lme4/slopes-lme4-refs.json'), 'utf8'));
for (const c of Object.values(R.cases)) c.slopes = [].concat(c.slopes); // one slope is stored as a string
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const mixed = createMixed({ la, dist: await loadDist() });
const three = { group: 's', slopes: ['x1', 'x2', 'x3'] };
const PLAN = {
  T1: { terms: ['g', 'x1', 'x2', 'x3'], random: [three] },
  T2: { terms: ['x1', 'x2', 'x3'], random: [three] },
  T3: { terms: ['x1', 'x2', 'x3'], random: [{ group: 's', slopes: ['x1', 'x2'] }, { group: 'item', slopes: ['x3'] }] },
  N1: { terms: ['treat', 'week'], random: [{ group: 'room' }, { group: ['room', 'cage'], slopes: ['week'] }, { group: ['room', 'cage', 'mouse'] }] },
  N2: { terms: ['x1', 'x2', 'x3'], random: [{ group: 'room' }, { group: ['room', 'cage'], slopes: ['x1', 'x2', 'x3'] }] },
  S1: { terms: ['x1', 'x2', 'x3'], random: [three] },
  F1: { terms: ['x1', 'x2', 'x3'], random: [three] },
};
const modelOf = (name, method) => ({ response: 'y', ...PLAN[name], method });
const near = (got, want, rel, abs, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= abs + rel * Math.abs(want), `${what}: Tally ${got}, lme4 ${want}`);
const nSlopes = m => m.random.reduce((a, t) => a + (t.slopes || []).length, 0);
const isPlanned = m => m.random.some(t => t.covariance !== 'diagonal' && (t.slopes || []).length);
// A fitter that fails on chosen random structures (the rule of the ladder is tested by forcing the failure).
const failing = pred => ({ ...mixed, fit: (m, d) => (pred(m) ? { ok: false, reason: 'no-convergence' } : mixed.fit(m, d)) });
const subKey = (c, kept) => 'sub:' + c.slopes.filter(s => kept.includes(s)).join('+');
// lme4 names the terms of one grouping 'room.cage', 'room.cage.1' when they are written apart: compare on 'room.cage'
const grp = g => g.replace(/:/g, '.');
const strip = (c, v) => { const a = v.replace(/ \(centred\) *$/, ''); if (a !== v) return a; const b = v.replace(/c$/, ''); return v !== b && c.slopes.includes(b) ? b : v; };

// Every number lme4 gives for one fit, against the Tally fit.
function sameFit(f, ref, c, label) {
  assert.equal(ref.error, undefined, `${label}: lme4 refused this model: ${ref.error}`);
  assert.equal(f.coefficients.length, ref.fixef.length, label + ' number of coefficients');
  ref.fixef.forEach((b, j) => near(f.coefficients[j], b, 1e-6, 1e-7, `${label} coefficient ${ref.names[j]}`));
  ref.se.forEach((s, j) => near(f.se[j], s, 1e-5, 0, `${label} SE ${ref.names[j]}`));
  near(f.criterion, ref.crit, 0, 1e-8, label + ' criterion');
  near(f.logLik, ref.logLik, 0, 1e-8, label + ' log-likelihood');
  assert.equal(f.npar, ref.npar, label + ' number of parameters');
  near(f.sigma2, ref.sigma2, 1e-4, 0, label + ' residual variance');
  const got = new Map();
  for (const v of f.varcomp) v.effects.forEach((a, i) => v.effects.forEach((b, j) => got.set([grp(v.group.join(':')), strip(c, a), strip(c, b)].join('|'), v.cov[i][j])));
  const refVar = new Map(ref.varcomp.filter(v => v.var2 == null).map(v => [grp(v.grp) + '|' + strip(c, v.var1), v.vcov]));
  for (const v of ref.varcomp) {
    const a = strip(c, v.var1), b = v.var2 == null ? a : strip(c, v.var2), g = grp(v.grp), key = [g, a, b].join('|');
    assert.ok(got.has(key), `${label}: Tally has no variance component ${key}`);
    const scale = Math.sqrt(Math.max(0, refVar.get(g + '|' + a)) * Math.max(0, refVar.get(g + '|' + b)));
    near(got.get(key), v.vcov, 0, 1e-4 * scale + 1e-6, `${label} variance component ${key}`);
  }
  assert.equal(f.varcomp.reduce((s, v) => s + v.effects.length * (v.effects.length + 1) / 2, 0), ref.varcomp.length, label + ' number of variance components');
  assert.equal(f.singular, ref.singular, label + ' singular (boundary) fit, as lme4 isSingular');
  // experimental units: the levels of every grouping, as lme4 counts them
  for (const v of f.varcomp) assert.equal(v.levels, ref.ngrps[v.group.join(':')], `${label} levels of ${v.group.join(':')}`);
  assert.equal(f.n ?? c.data.y.length, ref.nobs, label + ' rows');
}
const clustersOf = ref => Object.fromEntries(Object.entries(ref.ngrps));

for (const name of ['T1', 'T2', 'T3', 'N1', 'N2', 'S1']) {
  const c = R.cases[name];
  for (const method of ['REML', 'ML']) {
    test(`${name} ${method} (${c.note}): the planned model is fitted and used; every number matches lme4`, () => {
      const ref = c[method.toLowerCase()].max;
      const r = createSlopesLadder({ mixed }).ladder(modelOf(name, method), c.data);
      assert.equal(r.ok, true, r.reason); assert.equal(r.rung, 1); assert.equal(r.structure, 'maximal');
      assert.deepEqual(r.steps, [{ rung: 1, structure: 'maximal', outcome: 'fitted' }]);
      sameFit(r.fit, ref, c, `${name} ${method} planned`);
      assert.equal(r.n, ref.nobs);
      assert.deepEqual(Object.fromEntries(r.clusters.map(k => [k.group, k.levels])), clustersOf(ref));
      assert.equal(r.boundary, ref.singular);
      assert.equal(r.warnings.includes('boundary_fit_valid_variance_estimated_as_zero'), ref.singular);
    });
    test(`${name} ${method}: when the planned model fails, the no-correlation model on centred covariates matches lme4`, () => {
      const ref = c[method.toLowerCase()][subKey(c, c.slopes)];
      const r = createSlopesLadder({ mixed: failing(isPlanned) }).ladder(modelOf(name, method), c.data);
      assert.equal(r.ok, true, r.reason); assert.equal(r.rung, 2); assert.equal(r.structure, 'no-correlations');
      for (const s of c.slopes) near(r.centred[s].mean, c.means[s], 1e-12, 1e-12, `${name} mean of ${s}`);
      sameFit(r.fit, ref, c, `${name} ${method} no correlations`);
      assert.ok(r.warnings.includes('planned_random_structure_not_fitted_simpler_one_used'));
    });
  }
  if (c.slopes.length < 2) continue;
  test(`${name} REML: slopes leave smallest first (lme4 single-slope fits give the same order); every lower rung matches lme4`, () => {
    const refs = c.reml;
    // the measure from lme4: SD of the slope in the model with that slope alone, times the SD of the covariate
    const measure = Object.fromEntries(c.slopes.map(s => [s, Math.sqrt(refs[subKey(c, [s])].varcomp.find(v => strip(c, v.var1) === s).vcov) * c.sdx[s]]));
    const order = c.slopes.slice().sort((a, b) => measure[a] - measure[b]);
    for (let fitted = c.slopes.length - 1; fitted >= 0; fitted--) {
      const r = createSlopesLadder({ mixed: failing(m => nSlopes(m) > fitted) }).ladder(modelOf(name, 'REML'), c.data);
      assert.equal(r.ok, true, r.reason);
      const gone = order.slice(0, c.slopes.length - fitted), kept = order.slice(c.slopes.length - fitted);
      if (fitted > 0) {
        assert.deepEqual(r.dropOrder.map(d => d.slope), order, `${name} drop order`);
        for (const d of r.dropOrder) { near(d.measure, measure[d.slope], 1e-4, 1e-7, `${name} size of slope ${d.slope}`); assert.equal(d.source, 'single-slope-fit'); }
        assert.equal(r.structure, 'dropped:' + gone.join(','));
        assert.equal(r.rung, 2 + gone.length);
        sameFit(r.fit, refs[subKey(c, kept)], c, `${name} REML without ${gone.join(',')}`);
      } else {
        // every model with a slope fails here, the single-slope fits too: the order falls back to the reverse of the plan
        assert.deepEqual(r.dropOrder.map(d => [d.slope, d.measure, d.source]), c.slopes.slice().reverse().map(s => [s, null, 'planned-order']));
        assert.equal(r.structure, 'intercepts-only'); assert.equal(r.rung, 2 + c.slopes.length);
        sameFit(r.fit, refs['sub:'], c, `${name} REML intercepts only`);
      }
    }
  });
}

test('N1 REML: one slope planned; below the no-correlation model come random intercepts only (lme4)', () => {
  const c = R.cases.N1;
  const r = createSlopesLadder({ mixed: failing(m => nSlopes(m) > 0) }).ladder(modelOf('N1', 'REML'), c.data);
  assert.equal(r.ok, true, r.reason); assert.equal(r.structure, 'intercepts-only');
  assert.deepEqual(r.steps.map(s => [s.structure, s.outcome]), [['maximal', 'failed'], ['no-correlations', 'failed'], ['intercepts-only', 'fitted']]);
  sameFit(r.fit, c.reml['sub:'], c, 'N1 REML intercepts only');
});

test('F1: lme4 refuses the planned model (as many random effects as rows); the ladder moves to the first model lme4 fits, the no-correlation model, and matches it', () => {
  const c = R.cases.F1;
  for (const method of ['REML', 'ML']) {
    const refs = c[method.toLowerCase()];
    assert.match(refs.max.error, /number of observations \(=48\) <= number of random effects \(=48\)/);
    assert.match(refs.maxRaw.error, /number of observations/);
    const r = createSlopesLadder({ mixed }).ladder(modelOf('F1', method), c.data);
    assert.equal(r.ok, true, r.reason);
    assert.deepEqual(r.steps, [{ rung: 1, structure: 'maximal', outcome: 'failed', reason: 'too-few-rows-per-level' }, { rung: 2, structure: 'no-correlations', outcome: 'fitted' }]);
    assert.equal(r.rung, 2); assert.equal(r.structure, 'no-correlations');
    sameFit(r.fit, refs['sub:x1+x2+x3'], c, `F1 ${method} no correlations`);
    assert.ok(r.warnings.includes('planned_random_structure_not_fitted_simpler_one_used'));
    assert.deepEqual(r.clusters, [{ group: 's', levels: 12 }]);
  }
});

test('S1: a singular fit is kept (rung 1) and flagged, exactly where lme4 says isSingular; the ladder does not move on it', () => {
  const c = R.cases.S1;
  assert.equal(c.reml.max.singular, true); assert.equal(c.ml.max.singular, true);
  const r = createSlopesLadder({ mixed }).ladder(modelOf('S1', 'REML'), c.data);
  assert.equal(r.rung, 1); assert.equal(r.boundary, true); assert.equal(r.fit.singular, true);
  // lower rungs of the same data: singular exactly where lme4 finds it (x3 has no variance between subjects)
  for (const kept of [['x1', 'x3'], ['x1', 'x2'], ['x2', 'x3']]) {
    const key = subKey(c, kept), random = [{ group: 's', covariance: 'diagonal', slopes: kept.map(s => s + 'c') }];
    const data = { ...c.data, ...Object.fromEntries(c.slopes.map(s => [s + 'c', c.data[s].map(v => v - c.means[s])])) };
    const f = mixed.fit({ response: 'y', terms: PLAN.S1.terms, random }, data);
    assert.equal(f.ok, true, f.reason);
    sameFit(f, c.reml[key], c, 'S1 REML ' + key);
  }
});

test('T2: on covariates far from zero lme4 itself stops short on the raw columns; Tally reaches the lower criterion that lme4 reaches on centred columns', () => {
  const c = R.cases.T2, r = createSlopesLadder({ mixed }).ladder(modelOf('T2', 'ML'), c.data);
  near(r.fit.criterion, c.ml.max.crit, 0, 1e-8, 'T2 ML deviance');
  assert.ok(c.ml.maxRaw.crit > c.ml.max.crit + 30, 'lme4 on the raw columns stops at a deviance 32 higher');
  assert.ok(r.fit.criterion < c.ml.maxRaw.crit - 30);
});

test('experimental units, nested data (mice in cages in rooms, labels reused): the right number of groups at every level', () => {
  const c = R.cases.N1, lad = createSlopesLadder({ mixed });
  const r = lad.ladder(modelOf('N1', 'REML'), c.data);
  assert.deepEqual(c.units, { rooms: 7, cages: 25, mice: 67, cageLabels: 4, mouseLabels: 3 });
  assert.deepEqual(r.clusters, [{ group: 'room', levels: c.units.rooms }, { group: 'room:cage', levels: c.units.cages }, { group: 'room:cage:mouse', levels: c.units.mice }]);
  assert.deepEqual(c.reml.max.ngrps, { 'room:cage:mouse': 67, 'room:cage': 25, room: 7 });
  assert.deepEqual(r.fit.varcomp.map(v => v.levels), [7, 25, 67]);
  assert.equal(r.n, 268);
  // the same animals under labels that are unique across the whole table: the same model, the same numbers
  const cageU = c.data.cage.map((v, i) => c.data.room[i] + '/' + v), mouseU = c.data.mouse.map((v, i) => cageU[i] + '/' + v);
  const u = lad.ladder({ response: 'y', terms: PLAN.N1.terms, random: [{ group: 'room' }, { group: 'cageU', slopes: ['week'] }, { group: 'mouseU' }] }, { ...c.data, cageU, mouseU });
  assert.equal(u.ok, true, u.reason);
  assert.deepEqual(u.clusters.map(k => k.levels), [7, 25, 67]);
  near(u.fit.criterion, r.fit.criterion, 0, 1e-8, 'criterion under unique labels');
  u.fit.coefficients.forEach((b, j) => near(b, r.fit.coefficients[j], 1e-7, 1e-9, 'coefficient under unique labels ' + j));
  // the mistake this guards against: the reused label alone is a different, crossed model, and the count shows it
  const wrong = lad.ladder({ response: 'y', terms: PLAN.N1.terms, random: [{ group: 'room' }, { group: 'cage', slopes: ['week'] }] }, c.data);
  assert.equal(wrong.ok, true, wrong.reason);
  assert.deepEqual(wrong.clusters, [{ group: 'room', levels: 7 }, { group: 'cage', levels: c.units.cageLabels }]);
  // N2: cages in rooms
  const c2 = R.cases.N2, r2 = lad.ladder(modelOf('N2', 'REML'), c2.data);
  assert.deepEqual(r2.clusters, [{ group: 'room', levels: c2.units.rooms }, { group: 'room:cage', levels: c2.units.cages }]);
  assert.deepEqual([c2.units.rooms, c2.units.cages, c2.units.cageLabels], [8, 26, 4]);
});

test('sensitivity selection and fixed-effect test on three slopes and nested data: chi-square = difference of the lme4 deviances', () => {
  for (const name of ['T1', 'N2']) {
    const c = R.cases[name], lad = createSlopesLadder({ mixed });
    const s = lad.sensitivity(modelOf(name), c.data);
    assert.equal(s.ok, true, s.reason);
    assert.equal(s.steps[0].from, 'maximal'); assert.equal(s.steps[0].to, 'no-correlations');
    near(s.steps[0].chi2, c.ml['sub:x1+x2+x3'].crit - c.ml.max.crit, 0, 1e-7, name + ' chi-square, no correlations against planned');
    assert.equal(s.steps[0].df, c.ml.max.npar - c.ml['sub:x1+x2+x3'].npar);
    assert.equal(s.steps[0].df, 6);
  }
});

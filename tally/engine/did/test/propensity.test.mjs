// Stand-alone propensity scores (catalogue 9.12) against statsmodels Logit and NumPy by hand
// (propensity-refs.json; made by tally/docs/jobs/partly-b4-did/make_ps_refs.py), then invariants and refusals.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { glm, close } from './ref.mjs';
import { createPropensity } from '../propensity.mjs';
import { createRng } from '../../resampling/rng.mjs';
const ALL = JSON.parse(readFileSync(new URL('./propensity-refs.json', import.meta.url), 'utf8'));
const R = ALL.propensity, ps = createPropensity({ glm });
const { treatment, ...x } = R.data;
const near = (got, want, what, rel = 1e-8) => assert.ok(close(got, want, rel, 1e-10), `${what}: got ${got}, want ${want}`);

function compare(f, E, tag) {
  assert.equal(f.ok, true, tag);
  assert.deepEqual(f.names, ['(Intercept)', 'age', 'female', 'crp']);
  E.coefficients.forEach((b, j) => { near(f.coefficients[j], b, `${tag} coefficient ${j}`); near(f.se[j], E.se[j], `${tag} se ${j}`, 1e-7); });
  E.score.forEach((v, i) => near(f.score[i], v, `${tag} score ${i}`));
  E.weights.forEach((v, i) => near(f.weights[i], v, `${tag} weight ${i}`));
  for (const b of f.balance) {
    const e = E.balance[b.name];
    assert.equal(b.binary, e.binary);
    for (const k of ['meanTreated', 'meanComparison', 'sdTreated', 'sdComparison', 'smd', 'weightedMeanTreated', 'weightedMeanComparison', 'weightedSmd', 'varianceRatio', 'weightedVarianceRatio']) {
      if (e[k] === null) assert.equal(b[k], null, `${tag} ${b.name} ${k}`); else near(b[k], e[k], `${tag} ${b.name} ${k}`);
    }
  }
  near(f.maxAbsSmd, E.maxAbsSmd, tag + ' max smd'); near(f.maxAbsWeightedSmd, E.maxAbsWeightedSmd, tag + ' max weighted smd');
  for (const [g, G] of [['treated', 'Treated'], ['comparison', 'Comparison']]) {
    const o = f.overlap[g];
    for (const k of ['min', 'q1', 'median', 'q3', 'max']) near(o.score[k], E.overlap[g][k], `${tag} ${g} score ${k}`);
    assert.equal(o.n, E['n' + G]); assert.equal(o.kept, E['kept' + G]); assert.equal(o.outsideCommonSupport, E.overlap['outside' + G]);
    near(o.effectiveSampleSize, E['ess' + G], `${tag} ess ${g}`);
  }
  near(f.overlap.commonSupport[0], E.overlap.commonSupport[0], tag + ' support'); near(f.overlap.commonSupport[1], E.overlap.commonSupport[1], tag + ' support');
  near(Math.max(f.overlap.treated.maxWeight, f.overlap.comparison.maxWeight), E.maxWeight, tag + ' max weight');
  assert.equal(f.truncatedLow, E.truncatedLow); assert.equal(f.truncatedHigh, E.truncatedHigh);
}
for (const [name, c] of Object.entries(R.cases)) {
  test(`reference ${name}: score, weights, balance, overlap match statsmodels + NumPy`, () => compare(ps.fit({ treatment, x }, c.options), c.expect, name));
}

// ---------------------------------------------------------------- invariants
test('treatment independent of the covariates: weights near their no-confounding value, weighted SMD near the raw', () => {
  const f = ps.fit({ treatment: ALL.independent.treatment, x });
  compare(f, ALL.independent.expect, 'independent');
  const share = f.overlap.treated.n / f.n;
  // With no confounding every score is near the treated share, so every stabilised weight is near 1.
  const s = ps.fit({ treatment: ALL.independent.treatment, x }, { stabilise: true });
  for (const w of s.weights) assert.ok(Math.abs(w - 1) < 0.35, 'stabilised weight ' + w);
  assert.ok(Math.abs(s.weights.reduce((a, b) => a + b, 0) / s.n - 1) < 0.01);
  for (const v of f.score) assert.ok(Math.abs(v - share) < 0.15);
  for (const b of f.balance) assert.ok(Math.abs(b.weightedSmd - b.smd) < 0.1 && Math.abs(b.smd) < 0.2, `${b.name}: raw ${b.smd}, weighted ${b.weightedSmd}`);
});
test('exactly independent treatment (each covariate pattern half treated): scores all equal, weighted SMD equals the raw exactly', () => {
  const T = [], a = [], b = [];
  for (let i = 0; i < 40; i++) for (const t of [0, 1]) { T.push(t); a.push(i % 5); b.push((i * 7) % 4 === 0 ? 1 : 0); }
  for (const estimand of ['ATE', 'ATT']) {
    const f = ps.fit({ treatment: T, x: { a, b } }, { estimand, stabilise: true });
    assert.equal(f.ok, true);
    for (const v of f.score) near(v, 0.5, 'score');
    for (const w of f.weights) near(w, 1, 'weight');
    for (const r of f.balance) { near(r.smd, 0, 'smd'); near(r.weightedSmd, r.smd, 'weighted smd'); }
    near(f.overlap.treated.effectiveSampleSize, 40, 'ess'); near(f.overlap.comparison.effectiveSampleSize, 40, 'ess');
  }
});
test('stabilising changes the weights, never the balance; ATE weights sum to about n in each group', () => {
  for (const estimand of ['ATE', 'ATT']) {
    const a = ps.fit({ treatment, x }, { estimand }), b = ps.fit({ treatment, x }, { estimand, stabilise: true });
    a.balance.forEach((r, j) => { near(b.balance[j].weightedSmd, r.weightedSmd, 'smd'); near(b.balance[j].weightedVarianceRatio ?? 0, r.weightedVarianceRatio ?? 0, 'vr'); });
    near(b.overlap.comparison.effectiveSampleSize, a.overlap.comparison.effectiveSampleSize, 'ess');
  }
  const f = ps.fit({ treatment, x });
  // Score equations of the logistic fit with an intercept: the scores sum to the number treated.
  near(f.score.reduce((s, v) => s + v, 0), f.overlap.treated.n, 'sum of scores');
  assert.ok(Math.abs(f.overlap.treated.sumOfWeights / f.n - 1) < 0.15 && Math.abs(f.overlap.comparison.sumOfWeights / f.n - 1) < 0.15);
});
test('ATT weights balance the comparison rows to the treated exactly (first moments of the fitted covariates)', () => {
  // Logistic score equations: sum (T - e) x = 0. ATE weighting does not give exact balance; this identity is the
  // exact one: sum over treated of x (1 - e) = sum over comparison of x e, for every covariate and the constant.
  const f = ps.fit({ treatment, x }, { estimand: 'ATT' });
  for (const nm of ['age', 'female', 'crp']) {
    let l = 0, r = 0;
    treatment.forEach((t, i) => { if (t) l += x[nm][i] * (1 - f.score[i]); else r += x[nm][i] * f.score[i]; });
    near(l, r, nm, 1e-7);
  }
});
test('relabelling the groups: scores become 1 - e, ATE weights and |SMD| unchanged, signs flip', () => {
  const a = ps.fit({ treatment, x }), b = ps.fit({ treatment: treatment.map((t) => 1 - t), x });
  a.score.forEach((v, i) => { near(b.score[i], 1 - v, 'score'); near(b.weights[i], a.weights[i], 'weight', 1e-7); });
  a.balance.forEach((r, j) => { near(b.balance[j].smd, -r.smd, 'smd'); near(b.balance[j].weightedSmd, -r.weightedSmd, 'weighted smd', 1e-7); });
});
test('rescaling a covariate leaves scores, weights and standardised differences unchanged; row order does not matter', () => {
  const a = ps.fit({ treatment, x }), b = ps.fit({ treatment, x: { ...x, age: x.age.map((v) => 12 * v + 3) } });
  a.score.forEach((v, i) => near(b.score[i], v, 'score', 1e-7));
  a.balance.forEach((r, j) => { near(b.balance[j].smd, r.smd, 'smd', 1e-7); near(b.balance[j].weightedSmd, r.weightedSmd, 'wsmd', 1e-6); });
  const n = treatment.length, rev = (c) => [...c].reverse();
  const c = ps.fit({ treatment: rev(treatment), x: { age: rev(x.age), female: rev(x.female), crp: rev(x.crp) } });
  a.score.forEach((v, i) => near(c.score[n - 1 - i], v, 'score', 1e-7));
  a.balance.forEach((r, j) => near(c.balance[j].weightedSmd, r.weightedSmd, 'wsmd', 1e-7));
});
test('booleans are read as 0/1; the input is not changed', () => {
  const tb = treatment.map((t) => t === 1), copy = JSON.stringify({ tb, x });
  const a = ps.fit({ treatment, x }), b = ps.fit({ treatment: tb, x });
  assert.deepEqual(b.weights, a.weights);
  assert.equal(JSON.stringify({ tb, x }), copy);
});
test('trimmed rows have weight 0 and are counted; truncated weights sit on the limits', () => {
  const f = ps.fit({ treatment, x }, { trim: [0.15, 0.85], truncate: [0.02, 0.98] });
  f.kept.forEach((k, i) => { assert.equal(k, f.score[i] >= 0.15 && f.score[i] <= 0.85); if (!k) assert.equal(f.weights[i], 0); else assert.ok(f.weights[i] >= f.truncatedAt[0] && f.weights[i] <= f.truncatedAt[1]); });
  assert.equal(f.overlap.treated.kept + f.overlap.comparison.kept, f.kept.filter(Boolean).length);
});

// ---------------------------------------------------------------- bad input
const bad = (data, opts, reason, re) => { const f = ps.fit(data, opts); assert.equal(f.ok, false); assert.equal(f.reason, reason, f.message); if (re) assert.match(f.message, re); return f; };
test('perfect separation is reported in words, not crashed', () => {
  const sep = { ...x, age: treatment.map((t, i) => (t ? 60 + (i % 7) : 40 - (i % 7))) };
  const f = bad({ treatment, x: sep }, {}, 'separation', /separate the treated rows from the comparison rows/);
  assert.match(f.message, /age/);
  for (const k of ['score', 'weights', 'balance']) assert.equal(f[k], undefined);
});
test('quasi-separation (one side of a 0/1 covariate holds only treated rows) is refused too', () => {
  const rng = createRng(5), T = [], z = [], u = [];
  for (let i = 0; i < 120; i++) { const t = rng.uniform() < 0.5 ? 1 : 0; T.push(t); z.push(t === 1 && rng.uniform() < 0.4 ? 1 : 0); u.push(rng.uniform()); }
  const f = ps.fit({ treatment: T, x: { z, u } });
  assert.equal(f.ok, false); assert.equal(f.reason, 'separation'); assert.match(f.message, /z/);
});
test('refusals: treatment not 0/1, missing values, lengths, one group, constant or collinear covariates, options', () => {
  bad({ treatment: treatment.map((t, i) => (i === 3 ? 2 : t)), x }, {}, 'bad-treatment', /Row 4/);
  bad({ treatment: treatment.map((t, i) => (i === 0 ? null : t)), x }, {}, 'bad-treatment', /Row 1/);
  bad({ treatment, x: { ...x, crp: x.crp.map((v, i) => (i === 9 ? NaN : v)) } }, {}, 'missing-covariate', /Row 10.*crp/);
  bad({ treatment, x: { ...x, crp: x.crp.map((v, i) => (i === 9 ? null : v)) } }, {}, 'missing-covariate');
  bad({ treatment, x: { ...x, crp: x.crp.map((v, i) => (i === 9 ? '1.2' : v)) } }, {}, 'missing-covariate');
  bad({ treatment, x: { age: x.age.slice(1) } }, {}, 'bad-input');
  bad({ treatment, x: {} }, {}, 'no-covariates');
  bad({ treatment: [], x }, {}, 'bad-input');
  bad(null, {}, 'bad-input'); bad({ treatment }, {}, 'bad-input'); bad({ treatment, x: [] }, {}, 'bad-input');
  bad({ treatment: treatment.map(() => 1), x }, {}, 'too-few-units');
  bad({ treatment: treatment.map((t, i) => (i === 0 ? 1 : 0)), x }, {}, 'too-few-units', /treated 1/);
  bad({ treatment, x: { ...x, k: x.age.map(() => 4) } }, {}, 'constant-covariate', /"k"/);
  bad({ treatment, x: { ...x, twice: x.age.map((v) => 2 * v + 1) } }, {}, 'collinear-covariates', /twice|age/);
  bad({ treatment, x }, { estimand: 'ATC' }, 'bad-option');
  bad({ treatment, x }, { stabilise: 'yes' }, 'bad-option');
  bad({ treatment, x }, { trim: [0.9, 0.1] }, 'bad-option'); bad({ treatment, x }, { trim: [0.1] }, 'bad-option'); bad({ treatment, x }, { trim: [-0.1, 0.9] }, 'bad-option');
  bad({ treatment, x }, { truncate: [0.01, 1.2] }, 'bad-option'); bad({ treatment, x }, { smdGuide: 0 }, 'bad-option');
  bad({ treatment, x }, { trim: [0.999, 0.9999] }, 'trimmed-away');
});
test('createPropensity needs the GLM engine', () => { assert.throws(() => createPropensity({}), /GLM/); });

// ---------------------------------------------------------------- review round 1 (REVIEW.md, findings 1 and 2)
const unit = treatment.map((_, i) => 'u' + i);
test('review 1: a unit given twice is refused; the reviewer case (every row twice) no longer shrinks the SE', () => {
  const twice = (c) => [...c, ...c];
  const f = ps.fit({ treatment: twice(treatment), x: { age: twice(x.age), female: twice(x.female), crp: twice(x.crp) }, unit: twice(unit) });
  assert.equal(f.ok, false); assert.equal(f.reason, 'repeated-unit'); assert.match(f.message, /u0.*rows 1 and 401/);
  bad({ treatment, x, unit: unit.map((u, i) => (i === 7 ? 'u3' : u)) }, {}, 'repeated-unit', /u3.*rows 4 and 8/);
  bad({ treatment, x, unit: unit.slice(1) }, {}, 'bad-input', /unit/);
  bad({ treatment, x, unit: unit.map((u, i) => (i === 2 ? null : u)) }, {}, 'bad-input', /Row 3.*unit/);
});
test('review 1: with a unit column the units are checked; without one the result says so (warning and conventions.units)', () => {
  const a = ps.fit({ treatment, x, unit }), b = ps.fit({ treatment, x });
  assert.equal(a.ok, true); assert.ok(!a.warnings.includes('units-not-checked')); assert.match(a.conventions.units, /one row per unit.*checked/i);
  assert.ok(b.warnings.includes('units-not-checked')); assert.match(b.conventions.units, /no unit column/i);
  assert.deepEqual(a.weights, b.weights);
});
test('review 2: trimming changes who the answer is about: warning, rows dropped per group, targetPopulation', () => {
  const E = R.cases.attStabilisedTrimmed.expect;
  const f = ps.fit({ treatment, x, unit }, { estimand: 'ATT', trim: [0.1, 0.9] });
  assert.ok(f.warnings.includes('trimmed-estimand-changed'));
  assert.deepEqual(f.trimmed, { treated: E.nTreated - E.keptTreated, comparison: E.nComparison - E.keptComparison });
  assert.ok(f.trimmed.treated > 0);
  assert.equal(f.estimand, 'ATT'); assert.match(f.targetPopulation, /score from 0\.1 to 0\.9/); assert.doesNotMatch(f.targetPopulation, /^the treated$/);
  const g = ps.fit({ treatment, x, unit }, { estimand: 'ATT' });
  assert.equal(g.targetPopulation, 'the treated'); assert.deepEqual(g.trimmed, { treated: 0, comparison: 0 }); assert.ok(!g.warnings.includes('trimmed-estimand-changed'));
  assert.equal(ps.fit({ treatment, x, unit }).targetPopulation, 'everyone');
  // A trim that drops nobody changes nothing.
  const h = ps.fit({ treatment, x, unit }, { trim: [1e-9, 1 - 1e-9] });
  assert.equal(h.targetPopulation, 'everyone'); assert.ok(!h.warnings.includes('trimmed-estimand-changed'));
});
test('review 2: truncated weights carry a note; untouched weights do not', () => {
  const f = ps.fit({ treatment, x, unit }, { truncate: [0.05, 0.95] });
  assert.ok(f.truncatedLow + f.truncatedHigh > 0); assert.ok(f.warnings.includes('truncated-estimand-changed'));
  assert.ok(f.notes.some((s) => /set to the limits/.test(s)));
  const g = ps.fit({ treatment, x, unit });
  assert.ok(!g.warnings.includes('truncated-estimand-changed')); assert.deepEqual(g.notes, []);
});
test('review 2: common support and the "before" SMD are those of the rows kept', () => {
  const f = ps.fit({ treatment, x, unit }, { trim: [0.15, 0.85] });
  const kt = [], kc = []; f.kept.forEach((k, i) => { if (k) (treatment[i] ? kt : kc).push(i); });
  const sc = (idx) => idx.map((i) => f.score[i]);
  near(f.overlap.commonSupport[0], Math.max(Math.min(...sc(kt)), Math.min(...sc(kc))), 'support low');
  near(f.overlap.commonSupport[1], Math.min(Math.max(...sc(kt)), Math.max(...sc(kc))), 'support high');
  assert.ok(f.overlap.commonSupport[0] >= 0.15 && f.overlap.commonSupport[1] <= 0.85);
  assert.ok(f.overlap.treated.outsideCommonSupport <= f.overlap.treated.kept);
  const mean = (idx, c) => idx.reduce((s, i) => s + c[i], 0) / idx.length;
  const age = f.balance.find((b) => b.name === 'age');
  near(age.meanTreated, mean(kt, x.age), 'raw mean of kept treated'); near(age.meanComparison, mean(kc, x.age), 'raw mean of kept comparison');
  // The same rows fitted with no dropped rows in view give a different (all-rows) raw mean.
  assert.ok(Math.abs(age.meanTreated - ps.fit({ treatment, x, unit }).balance[0].meanTreated) > 1e-6);
});

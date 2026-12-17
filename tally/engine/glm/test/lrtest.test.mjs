// Catalogue 23.10: the general likelihood-ratio test of two nested models (from their log-likelihoods and numbers of
// parameters), significance in sigma, and the observed (Fisher) information of a log-likelihood.
// Reference numbers: R 4.3.3 base (glm, lm, logLik, anova, pchisq, pnorm, qnorm, trigamma), numbers only:
// tally/docs/jobs/partly-finish/c/refs/make-lrtest-refs.R -> refs-lrtest.json.
// Tolerances: the statistic is a difference of stored log-likelihoods (1e-9 absolute); P values and sigma are
// distribution-function values (1e-10 relative, the distributions module's own accuracy); the information is a
// numerical second derivative against R's analytic one (1e-6 relative).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createLrTest } from '../lrtest.mjs';

const here = p => new URL(p, import.meta.url);
const R = JSON.parse(readFileSync(here('../../../docs/jobs/partly-finish/c/refs/refs-lrtest.json'), 'utf8'));
const dist = await loadDist();
const lr = createLrTest({ dist });
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol, `${what}: got ${got}, expected ${want}, difference ${Math.abs(got - want)} > ${tol}`);
const rel = (got, want, r, what) => near(got, want, r * Math.abs(want) + 1e-300, what);
const noNaN = (o, path = 'result') => {
  if (typeof o === 'number') assert.ok(!Number.isNaN(o), `${path} is NaN`);
  else if (Array.isArray(o)) o.forEach((v, i) => noNaN(v, `${path}[${i}]`));
  else if (o && typeof o === 'object') for (const k of Object.keys(o)) noNaN(o[k], `${path}.${k}`);
};

test('23.10 likelihood-ratio test of nested Poisson models: statistic, df and P match R anova, step by step and first against last', () => {
  const M = R.poisson.models;
  R.poisson.steps.forEach((ref, i) => {
    const t = lr.test(M[i], M[i + 1]);
    assert.equal(t.ok, true, t.reason); assert.equal(t.analysis, 'likelihood-ratio-test');
    near(t.statistic, ref.statistic, 1e-9, 'statistic ' + i); assert.equal(t.df, ref.df); rel(t.p, ref.p, 1e-9, 'p ' + i);
    noNaN(t);
  });
  const all = lr.test(M[0], M[3]), ref = R.poisson['first.vs.last'];
  near(all.statistic, ref.statistic, 1e-9, 'statistic'); assert.equal(all.df, ref.df); rel(all.p, ref.p, 1e-9, 'p');
  const seq = lr.sequence(M);
  assert.equal(seq.ok, true); assert.equal(seq.analysis, 'likelihood-ratio-sequence'); assert.equal(seq.steps.length, 3);
  seq.steps.forEach((s, i) => { near(s.statistic, R.poisson.steps[i].statistic, 1e-9, 'sequence ' + i); assert.equal(s.df, R.poisson.steps[i].df); rel(s.p, R.poisson.steps[i].p, 1e-9, 'sequence p ' + i); });
});

test('23.10 a normal linear model through its log-likelihoods (R logLik counts the variance as a parameter in both)', () => {
  const t = lr.test(R.normal.small, R.normal.big);
  near(t.statistic, R.normal.statistic, 1e-9, 'statistic'); assert.equal(t.df, R.normal.df); rel(t.p, R.normal.p, 1e-9, 'p');
});

test('23.10 a parameter on its boundary: half chi-square(df - 1), half chi-square(df) (R)', () => {
  for (const ref of R.boundary) {
    const t = lr.test({ logLik: -100 - ref.statistic / 2, npar: 2 }, { logLik: -100, npar: 2 + ref.df }, { boundary: true });
    assert.equal(t.ok, true, t.reason); assert.equal(t.boundary, true); rel(t.p, ref.p, 1e-9, `boundary ${ref.statistic}, ${ref.df}`);
  }
  // one parameter on the boundary: the significance is the square root of the statistic (Cowan et al. 2011)
  const d = lr.test({ logLik: -112.5, npar: 3 }, { logLik: -100, npar: 4 }, { boundary: true });
  near(d.sigma, 5, 1e-9, 'sqrt(25)');
});

test('23.10 far tails of the chi-square (R pchisq)', () => {
  for (const ref of R.tails) rel(lr.test({ logLik: -ref.statistic / 2, npar: 1 }, { logLik: 0, npar: 1 + ref.df }).p, ref.p, 1e-9, `tail ${ref.statistic}, ${ref.df}`);
});

test('23.10 significance in sigma: P to sigma and back, one- and two-sided (R pnorm, qnorm), to 37 sigma', () => {
  for (const ref of R.sigma) {
    const one = lr.pFromSigma(ref.z), two = lr.pFromSigma(ref.z, { sides: 2 });
    assert.equal(one.ok, true); assert.equal(one.analysis, 'significance'); rel(one.p, ref.pOne, 1e-10, 'p one-sided at ' + ref.z); rel(two.p, ref.pTwo, 1e-10, 'p two-sided at ' + ref.z);
  }
  for (const ref of R.fromP) {
    const one = lr.sigmaFromP(ref.p), two = lr.sigmaFromP(ref.p, { sides: 2 });
    near(one.sigma, ref.zOne, 1e-9 * Math.max(1, Math.abs(ref.zOne)), 'sigma one-sided at ' + ref.p); near(two.sigma, ref.zTwo, 1e-9 * Math.max(1, Math.abs(ref.zTwo)), 'sigma two-sided at ' + ref.p);
  }
  near(lr.sigmaFromP(2.866515718791933e-7).sigma, 5, 1e-9, 'five sigma'); assert.equal(lr.sigmaFromP(0.5).sigma, 0);
  // round trip
  for (const z of [0.3, 1, 2.5, 5, 12]) for (const sides of [1, 2]) near(lr.sigmaFromP(lr.pFromSigma(z, { sides }).p, { sides }).sigma, z, 1e-9 * z, `round trip ${z}, ${sides}`);
  // the test reports sigma by the one-sided convention of particle physics
  const t = lr.test(R.poisson.models[0], R.poisson.models[1]);
  near(t.sigma, lr.sigmaFromP(t.p).sigma, 1e-12, 'sigma of the test'); assert.equal(t.sigmaSides, 1);
});

test('23.10 observed information of a log-likelihood: gamma sample (R, analytic) and normal sample; covariance and SE', () => {
  const G = R.gamma, w = G.data;
  const lgamma = a => { // Lanczos, enough for a test's log-likelihood
    const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
    let x = c[0]; const t = a + 6.5; for (let i = 1; i < 9; i++) x += c[i] / (a - 1 + i); return 0.5 * Math.log(2 * Math.PI) + (a - 0.5) * Math.log(t) - t + Math.log(x);
  };
  const ll = ([a, r]) => w.reduce((s, v) => s + a * Math.log(r) - lgamma(a) + (a - 1) * Math.log(v) - r * v, 0);
  const o = lr.information(ll, G.mle, { names: ['shape', 'rate'] });
  assert.equal(o.ok, true, o.reason); assert.equal(o.analysis, 'observed-information'); assert.equal(o.positiveDefinite, true);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { rel(o.information[i][j], G.information[i][j], 1e-6, `information ${i},${j}`); rel(o.covariance[i][j], G.covariance[i][j], 1e-6, `covariance ${i},${j}`); }
  rel(o.se.shape, G.se[0], 1e-6, 'se shape'); rel(o.se.rate, G.se[1], 1e-6, 'se rate');
  near(o.logLik, G.logLik, 1e-8, 'logLik'); assert.ok(!o.warnings.includes('gradient_not_zero_not_at_a_maximum'));
  const N = R.normalInfo, z = N.data, lln = ([m, s]) => z.reduce((a, v) => a - Math.log(s) - 0.5 * ((v - m) / s) ** 2, 0);
  const on = lr.information(lln, N.mle);
  rel(on.information[0][0], N.information[0][0], 1e-6, 'n / s^2'); rel(on.information[1][1], N.information[1][1], 1e-6, '2 n / s^2'); near(on.information[0][1], 0, 1e-5, 'off-diagonal');
  // away from the maximum the gradient is not zero: said
  assert.ok(lr.information(lln, [N.mle[0] + 0.5, N.mle[1]]).warnings.includes('gradient_not_zero_not_at_a_maximum'));
  // a saddle or a minimum: no covariance, and said
  const sad = lr.information(([a, b]) => -(a * a) + b * b, [0, 0]);
  assert.equal(sad.ok, true); assert.equal(sad.positiveDefinite, false); assert.equal(sad.covariance, null); assert.ok(sad.warnings.includes('information_not_positive_definite')); noNaN(sad);
});

test('23.10 rules that always hold: the same constant added to both log-likelihoods changes nothing; a model against itself is refused', () => {
  const [a, b] = R.poisson.models, t = lr.test(a, b), s = lr.test({ ...a, logLik: a.logLik + 1234.5 }, { ...b, logLik: b.logLik + 1234.5 });
  near(s.statistic, t.statistic, 1e-9, 'statistic'); rel(s.p, t.p, 1e-7, 'p');
  assert.equal(lr.test(a, a).reason, 'not-nested');
  // rounding noise below zero is zero, not a refusal
  const eps = lr.test({ logLik: -50, npar: 2 }, { logLik: -50 - 1e-12, npar: 3 });
  assert.equal(eps.ok, true); assert.equal(eps.statistic, 0); assert.equal(eps.p, 1);
});

test('23.10 nested data: the number of values must be the same in both models; a count of units is passed through', () => {
  const [a, b] = R.poisson.models;
  const r = lr.test({ ...a, n: 80 }, { ...b, n: 76 });
  assert.equal(r.ok, false); assert.equal(r.reason, 'different-data');
  assert.equal(lr.test(a, b).n, 80);
  assert.ok(lr.test({ logLik: a.logLik, npar: a.npar }, { logLik: b.logLik, npar: b.npar }).warnings.includes('number_of_values_not_given_same_data_assumed'));
});

test('23.10 bad input: a refusal in the common shape, never a throw, never NaN', () => {
  const [a, b] = R.poisson.models, T = 'likelihood-ratio-test';
  const refused = (r, analysis, reason) => { assert.equal(r.ok, false, JSON.stringify(r).slice(0, 200)); assert.equal(r.analysis, analysis); assert.equal(r.reason, reason); noNaN(r); };
  refused(lr.test(null, b), T, 'bad-model'); refused(lr.test(a, undefined), T, 'bad-model');
  refused(lr.test({ logLik: 'low', npar: 1 }, b), T, 'bad-model'); refused(lr.test({ logLik: NaN, npar: 1 }, b), T, 'bad-model');
  refused(lr.test({ logLik: -5, npar: 1.5 }, b), T, 'bad-model'); refused(lr.test({ logLik: -5, npar: -1 }, b), T, 'bad-model'); /* engine-fix-3b: npar 0 was refused bad-model; a model with no free parameter is now accepted (R: LR 10.82934 in engine-fix-3b.test.mjs) */ refused(lr.test({ logLik: -5 }, b), T, 'bad-model');
  refused(lr.test(b, a), T, 'not-nested');
  refused(lr.test({ logLik: -10, npar: 2 }, { logLik: -30, npar: 4 }), T, 'smaller-model-fits-better');
  refused(lr.test(a, b, { boundary: 'yes' }), T, 'bad-option'); refused(lr.test(a, b, 3), T, 'bad-option');
  refused(lr.sequence([a]), 'likelihood-ratio-sequence', 'too-few-models'); refused(lr.sequence(null), 'likelihood-ratio-sequence', 'bad-model');
  refused(lr.sequence([a, b, a]), 'likelihood-ratio-sequence', 'not-nested');
  const S = 'significance';
  refused(lr.sigmaFromP(-0.1), S, 'bad-p'); refused(lr.sigmaFromP(1.2), S, 'bad-p'); refused(lr.sigmaFromP('small'), S, 'bad-p'); refused(lr.sigmaFromP(0.01, { sides: 3 }), S, 'bad-option');
  refused(lr.pFromSigma(NaN), S, 'bad-sigma'); refused(lr.pFromSigma(-1, { sides: 2 }), S, 'bad-sigma');
  const zero = lr.sigmaFromP(0); assert.equal(zero.ok, true); assert.equal(zero.sigma, null); assert.ok(zero.warnings.includes('p_below_number_range'));
  const I = 'observed-information';
  refused(lr.information(null, [1]), I, 'bad-function'); refused(lr.information(() => 1, []), I, 'bad-parameters'); refused(lr.information(() => 1, [1, 'two']), I, 'bad-parameters');
  refused(lr.information(() => NaN, [1, 2]), I, 'log-likelihood-not-finite'); refused(lr.information(() => { throw new Error('x'); }, [1]), I, 'log-likelihood-not-finite');
  refused(lr.information(th => th[0], [1], { names: ['a', 'b'] }), I, 'bad-option');
});

// ---- added after review round 1 (REVIEW-23.10.md) ----

test('23.10 review 1 to 3: information when the size of a parameter says nothing about the scale of its likelihood (analytic values, R)', () => {
  const A = R.awkward;
  // logistic regression with a covariate of size 1e5, at (logit(mean y), 0): the slope is exactly 0
  const L = A.logistic, ll = ([a, b]) => L.x.reduce((s, x, i) => { const e = a + b * x; return s + L.y[i] * e - (e > 35 ? e : Math.log1p(Math.exp(e))); }, 0);
  const o = lr.information(ll, L.theta, { names: ['intercept', 'slope'] });
  assert.equal(o.ok, true, o.reason); rel(o.information[0][0], L.information[0][0], 1e-6, 'logistic I_aa'); rel(o.information[1][1], L.information[1][1], 1e-6, 'logistic I_bb');
  near(o.information[0][1], L.information[0][1], 1e-6 * Math.sqrt(L.information[0][0] * L.information[1][1]), 'logistic I_ab'); assert.equal(o.positiveDefinite, true);
  // Cauchy location near 2020 (not at its maximum: the information at the value given, and a gradient that says so)
  const C = A.cauchy, oc = lr.information(([m]) => C.x.reduce((s, x) => s - Math.log1p((x - m) ** 2), 0), [C.theta]);
  rel(oc.information[0][0], C.information, 1e-6, 'Cauchy'); rel(oc.gradient[0], C.gradient, 1e-6, 'Cauchy gradient');
  // binomial proportion close to 1: the likelihood ends at 1, a step must not leave it
  for (const b of A.binomial) {
    const ob = lr.information(([p]) => (p > 0 && p < 1 ? b.k * Math.log(p) + (b.n - b.k) * Math.log1p(-p) : NaN), [b.theta]);
    assert.equal(ob.ok, true, `binomial ${b.theta}: ${ob.reason}`); rel(ob.information[0][0], b.information, 1e-6, 'binomial at ' + b.theta);
    assert.equal(ob.positiveDefinite, true); assert.ok(!ob.warnings.includes('gradient_not_zero_not_at_a_maximum'), 'no false gradient warning at ' + b.theta);
    rel(ob.se.theta1, 1 / Math.sqrt(b.information), 1e-6, 'binomial se');
  }
  // exponential rate of about 1e-6
  const E = A.exponential, oe = lr.information(([r]) => (r > 0 ? E.x.reduce((s, x) => s + Math.log(r) - r * x, 0) : NaN), [E.theta]);
  assert.equal(oe.ok, true, oe.reason); rel(oe.information[0][0], E.information, 1e-6, 'exponential rate');
  // the steps used are reported, and a caller may give the scale of each parameter
  assert.equal(o.steps.length, 2); assert.ok(o.steps.every(h => h > 0));
  const sc = lr.information(ll, L.theta, { scale: [0.4, 4e-7] });
  rel(sc.information[1][1], L.information[1][1], 1e-6, 'with scale given');
  assert.equal(lr.information(ll, L.theta, { scale: [1, -1] }).reason, 'bad-option');
});

test('23.10 review 4: no curvature is no information: rounding noise is never reported as a standard error', () => {
  const lin = lr.information(t => t[0], [1]);
  assert.equal(lin.ok, true); assert.equal(lin.positiveDefinite, false); assert.equal(lin.covariance, null); assert.equal(lin.se, null);
  assert.ok(lin.warnings.includes('curvature_not_distinguishable_from_rounding')); noNaN(lin);
  // one parameter the data say nothing about, beside one they do
  const part = lr.information(([a]) => -0.5 * 40 * (a - 3) ** 2, [3, 7], { names: ['a', 'unused'] });
  assert.equal(part.positiveDefinite, false); rel(part.information[0][0], 40, 1e-6, 'the determined one'); assert.ok(part.warnings.includes('curvature_not_distinguishable_from_rounding'));
  // a large constant in the log-likelihood does not spoil the curvature
  const off = lr.information(([a]) => 1e9 - 0.5 * 40 * (a - 3) ** 2, [3]);
  rel(off.information[0][0], 40, 1e-5, 'offset 1e9');
  // a likelihood that exists nowhere near the value: refused, with the step that was tried
  const none = lr.information(([a]) => (a === 2 ? -1 : NaN), [2]);
  assert.equal(none.ok, false); assert.equal(none.reason, 'log-likelihood-not-finite'); noNaN(none);
});

test('23.10 review 5 to 7: objects that throw when read are refused; the boundary option reaches every step of a sequence; sigma on the boundary is the square root', () => {
  const bad = { get logLik() { throw new Error('boom'); }, npar: 1 }, okm = { logLik: -9, npar: 2 };
  assert.equal(lr.test(bad, okm).reason, 'bad-model'); assert.equal(lr.test({ logLik: -12, npar: 1 }, okm, { get boundary() { throw new Error('boom'); } }).reason, 'bad-option');
  assert.equal(lr.test(new Proxy({}, { get() { throw new Error('boom'); } }), okm).reason, 'bad-model'); assert.equal(lr.sequence([bad, okm]).reason, 'bad-model');
  assert.equal(lr.sigmaFromP(0.01, { get sides() { throw new Error('boom'); } }).reason, 'bad-option');
  // sequence with boundary: each step is the mixture (R)
  const b = R.boundary.filter(v => v.df === 1 && v.statistic > 0), models = [{ logLik: -100, npar: 2 }];
  for (const v of b) models.push({ logLik: models.at(-1).logLik + v.statistic / 2, npar: models.at(-1).npar + 1 });
  const seq = lr.sequence(models, { boundary: true });
  assert.equal(seq.ok, true); seq.steps.forEach((s, i) => { rel(s.p, b[i].p, 1e-9, 'sequence boundary p ' + i); assert.equal(s.boundary, true); });
  // one parameter on its boundary: sigma is the square root of the statistic, at 0 and far out
  const at = q => lr.test({ logLik: -100 - q / 2, npar: 1 }, { logLik: -100, npar: 2 }, { boundary: true });
  assert.equal(at(0).sigma, 0); assert.equal(at(0).p, 1); near(at(1500).sigma, Math.sqrt(1500), 1e-9, 'sqrt(1500)'); near(at(9).sigma, 3, 1e-9, 'sqrt(9)');
  // elsewhere a P of 1 has no finite sigma, and says so
  const flat = lr.test({ logLik: -100, npar: 1 }, { logLik: -100, npar: 3 });
  assert.equal(flat.p, 1); assert.equal(flat.sigma, null); assert.ok(flat.warnings.includes('p_of_one_has_no_finite_sigma'));
  assert.equal(lr.sigmaFromP(1, { sides: 2 }).sigma, 0);
  assert.ok(lr.sigmaFromP(5e-324, { sides: 2 }).warnings.includes('p_below_number_range'));
  assert.ok(lr.test({ logLik: -100, npar: 50, n: 20 }, { logLik: -90, npar: 60, n: 20 }).warnings.includes('more_parameters_than_values'));
});

// ---- added after review round 2 (REVIEW-23.10.md) ----

test('23.10 review round 2: arrays that throw when read are refused; the accuracy warning fires; sigma on a boundary with df 2 is not the square root', () => {
  const trap = () => Object.defineProperty([1], 0, { get() { throw new Error('elem'); } });
  assert.equal(lr.information(t => -t[0] * t[0], trap()).reason, 'bad-parameters');
  assert.equal(lr.information(t => -t[0] * t[0], [1], { names: trap() }).reason, 'bad-option');
  assert.equal(lr.information(t => -t[0] * t[0], [1], { scale: trap() }).reason, 'bad-option');
  assert.equal(lr.sequence(trap()).reason, 'bad-model');
  assert.equal(lr.sequence(new Proxy([], { get() { throw new Error('boom'); } })).reason, 'bad-model');
  // a scale far too large for the likelihood: the answer is not accurate, and says so
  const C = R.awkward.cauchy, rough = lr.information(([m]) => C.x.reduce((s, x) => s - Math.log1p((x - m) ** 2), 0), [C.theta], { scale: [40] });
  assert.equal(rough.ok, true); assert.ok(rough.warnings.includes('derivatives_not_accurate'));
  // boundary with df 2, statistic 50: sigma from the mixture P (SciPy norm.isf), not sqrt(50) = 7.07
  near(lr.test({ logLik: -125, npar: 1 }, { logLik: -100, npar: 3 }, { boundary: true }).sigma, 6.743840345792, 1e-9, 'sigma, boundary, df 2');
  // nearly collinear parameters: the covariance is flagged as ill-conditioned
  const ill = lr.information(([a, b]) => -0.5 * (a * a + b * b - 2 * 0.99999999 * a * b), [0, 0]);
  assert.ok(ill.warnings.includes('information_ill_conditioned'));
  // a step is a finite number or null, never Infinity
  const big = lr.information(() => -1, [1e308]);
  assert.ok(big.ok === false || big.steps.every(h => h === null || Number.isFinite(h)));
});

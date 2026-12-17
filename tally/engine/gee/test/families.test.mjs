// Binomial with trials, probit, cloglog and gamma (log and inverse links), exchangeable and independence, against R
// (make_refs_families.R; stored output refs-families.json): a base-R solution of the estimating equation with the
// engine's moment rules, gee::gee (same estimators) and geepack::geeglm with the correlation held at base R's alpha.
// geepack divides the dispersion by N, not N - p, so only its coefficients and Liang-Zeger covariance are compared.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createGee } from '../gee.mjs';

const here = p => new URL(p, import.meta.url);
const R = JSON.parse(readFileSync(here('refs-families.json'), 'utf8')).cases;
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const gee = createGee({ la, dist: await loadDist() });
// Tolerances, relative with a 1e-12 floor: coefficients 1e-7, everything else 1e-6 (as test/gee.test.mjs).
const close = (got, want, rel, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= 1e-12 + rel * Math.abs(want), `${what}: ${got} vs ${want}`);
const closeAll = (got, want, rel, what) => (Array.isArray(want) ? want.forEach((w, i) => closeAll(got[i], w, rel, `${what}[${i}]`)) : close(got, want, rel, what));
const modelOf = (c) => ({ response: 'y', terms: [['arm'], ['x']], cluster: 'id', family: c.family, link: c.link, correlation: c.correlation, ...(c.trials ? { trials: 'n' } : {}) });

for (const c of R) {
  test(`GEE ${c.id}: against base R, gee and geepack`, () => {
    const f = gee.fit(modelOf(c), c.data);
    assert.ok(f.ok, f.reason);
    const B = c.baseR;
    closeAll(f.coefficients, B.coefficients, 1e-7, 'coefficients (base R)');
    close(f.alpha, B.alpha, 1e-6, 'alpha (base R)'); close(f.dispersion, B.dispersion, 1e-6, 'dispersion (base R)');
    closeAll(f.covNaive, B.covNaive, 1e-6, 'naive (base R)'); closeAll(f.covLZ, B.covLZ, 1e-6, 'LZ (base R)'); closeAll(f.covMD, B.covMD, 1e-6, 'MD (base R)');
    closeAll(f.se, B.se, 1e-6, 'SE'); assert.equal(f.df, B.df); closeAll(f.pValues, B.p, 1e-6, 'P'); closeAll(f.lower, B.lower, 1e-6, 'lower'); closeAll(f.upper, B.upper, 1e-6, 'upper');
    closeAll(f.coefficients, c.gee.coefficients, 1e-7, 'coefficients (gee)');
    close(f.alpha, c.gee.alpha, 1e-6, 'alpha (gee)'); close(f.dispersion, c.gee.scale, 1e-6, 'dispersion (gee)');
    closeAll(f.covLZ, c.gee.robust, 1e-6, 'LZ (gee)'); closeAll(f.covNaive, c.gee.naive, 1e-6, 'naive (gee)');
    closeAll(f.coefficients, c.geepack.coefficients, 1e-7, 'coefficients (geepack)'); closeAll(f.covLZ, c.geepack.covLZ, 1e-6, 'LZ (geepack)');
    assert.equal(f.validated, 'reference'); assert.equal(f.link, c.link); assert.equal(f.trials, c.trials);
  });
}

test('validated: the new families and links are reference only for what R checked', () => {
  const c = R.find((x) => x.id === 'trials.cloglog.exchangeable'), g = R.find((x) => x.id === 'gamma.inverse.exchangeable');
  const at = (x, extra) => { const f = gee.fit({ ...modelOf(x), ...extra }, x.data); assert.ok(f.ok, f.reason); return f; };
  assert.deepEqual(at(c, { correlation: 'ar1' }).unvalidatedBecause, ['trials-ar1', 'cloglog-ar1']);
  assert.deepEqual(at(g, { correlation: 'ar1' }).unvalidatedBecause, ['inverse-ar1', 'gamma-ar1']);
  assert.deepEqual(at(c, { alpha: 0.1 }).unvalidatedBecause, ['alpha-fixed']);
  assert.deepEqual(at(c, { correlation: 'independence', dispersion: 'fixed' }).unvalidatedBecause, ['dispersion-fixed']);
  assert.deepEqual(at(g, { variance: 'LZ' }).unvalidatedBecause, ['variance-LZ']);
});

test('trials: bad input is refused; constant proportions inside (0, 1) are not refused; logit with trials of 1 equals 0/1', () => {
  const c = R.find((x) => x.id === 'trials.logit.exchangeable'), m = modelOf(c), d = c.data;
  assert.throws(() => gee.fit(m, { ...d, n: d.n.map((v, i) => (i === 0 ? 0 : v)) }), TypeError);
  assert.throws(() => gee.fit(m, { ...d, y: d.y.map((v, i) => (i === 0 ? d.n[0] + 1 : v)) }), TypeError);
  assert.throws(() => gee.fit({ ...m, family: 'poisson', link: undefined }, d), TypeError);
  assert.throws(() => gee.fit({ ...m, trials: undefined }, d), TypeError);   // counts above 1 without trials
  assert.throws(() => gee.fit({ ...m, family: 'gamma', link: 'logit', trials: undefined }, d), TypeError);
  assert.equal(gee.fit(m, { ...d, y: d.y.map(() => 0) }).reason, 'outcome-constant');
  const bin = { ...d, y: d.y.map((v, i) => (v * 2 >= d.n[i] ? 1 : 0)), one: d.n.map(() => 1) };
  const a = gee.fit({ ...m, trials: 'one' }, bin), b = gee.fit({ ...m, trials: undefined }, bin);
  assert.ok(a.ok && b.ok); closeAll(a.coefficients, b.coefficients, 1e-12, 'coefficients'); closeAll(a.covMD, b.covMD, 1e-10, 'MD');
});

test('trials: non-integer successes are fitted with a warning', () => {
  const c = R.find((x) => x.id === 'trials.logit.exchangeable');
  const f = gee.fit(modelOf(c), { ...c.data, y: c.data.y.map((v, i) => (i === 0 ? v + 0.5 : v)) });
  assert.ok(f.ok && f.warnings.includes('non-integer-response'));
  assert.ok(!gee.fit(modelOf(c), c.data).warnings.includes('non-integer-response'));
});

test('separation is said as separation for every link, also when a mean rounds to 0 or 1', () => {
  const c = R.find((x) => x.id === 'binary.probit.exchangeable'), d = { ...c.data, y: c.data.x.map((v) => (v > 0 ? 1 : 0)) };
  for (const link of ['logit', 'probit', 'cloglog']) assert.equal(gee.fit({ ...modelOf(c), link }, d).reason, 'separation', link);
  const t = R.find((x) => x.id === 'trials.logit.exchangeable'), dt = { ...t.data, y: t.data.x.map((v, i) => (v > 0 ? t.data.n[i] : 0)) };
  for (const link of ['logit', 'probit', 'cloglog']) assert.equal(gee.fit({ ...modelOf(t), link }, dt).reason, 'separation', 'trials ' + link);
});

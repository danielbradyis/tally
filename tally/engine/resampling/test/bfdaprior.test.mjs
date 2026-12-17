// bfdaprior.mjs against SciPy (refs-bfdaprior.json, test/bfda_prior.py) and R BayesFactor (refs-bfda.json).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { load } from '../../distributions/module/tally_dist.mjs';
import { logBfPrior, regions, simulate, exactFixedN } from '../bfdaprior.mjs';
import { cutoffs } from '../bfda.mjs';

const json = p => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const refs = json('refs-bfdaprior.json'), bf = json('refs-bfda.json');
const dist = await loadDist(), B = await load();
const close = (got, want, what, tol) => assert.ok(Math.abs(got - want) <= tol, `${what}: got ${got}, expected ${want}`);
const end = v => (v === null ? null : v);
const fin = v => (Number.isFinite(v) ? v : null);

test('log BF10 at 90 points, 5 priors (one-sided, informed, normal), equal and unequal groups, against SciPy at 1e-9', () => {
  for (const p of refs.points) close(logBfPrior(p.t, p.n1, p.n2, refs.priors[p.prior]), p.logbf10, `${p.prior} t ${p.t} n ${p.n1},${p.n2}`, 1e-9);
});

test('two-sided Cauchy through the general integral against R BayesFactor (72 points, 1e-8); BF+ + BF- = 2 BF10', () => {
  for (const p of bf.grid) {
    const two = Math.exp(logBfPrior(p.t, p.n1, p.n2, { family: 'cauchy', scale: p.r }));
    close(two / p.bf10, 1, `BF10 t ${p.t} n ${p.n1},${p.n2} r ${p.r}`, 1e-8);
    const pos = Math.exp(logBfPrior(p.t, p.n1, p.n2, { scale: p.r, side: 'positive' })), neg = Math.exp(logBfPrior(p.t, p.n1, p.n2, { scale: p.r, side: 'negative' }));
    close((pos + neg) / (2 * p.bf10), 1, `BF+ + BF- at t ${p.t}`, 1e-8);
  }
});

test('regions against SciPy root finding (1e-8); default prior equals bfda.mjs cutoffs', () => {
  for (const d of refs.designs) {
    const [r] = regions({ nMin: d.n1, nMax: d.n1, ratio: d.n2 / d.n1, prior: refs.priors[d.prior] });
    assert.equal(r.n2, d.n2);
    r.h1.forEach((v, i) => (d.regions.h1[i] === null ? assert.ok(!Number.isFinite(v)) : close(v, d.regions.h1[i], d.prior + ' h1', 1e-8)));
    d.regions.h0.forEach((v, i) => (v === null ? assert.ok(!Number.isFinite(r.h0[i])) : close(r.h0[i], v, d.prior + ' h0', 1e-8)));
    if (d.regions.maxBF01) close(r.maxBF01, d.regions.maxBF01, d.prior + ' maxBF01', 1e-6 * d.regions.maxBF01); else assert.ok(r.maxBF01 > 1 && Number.isFinite(r.maxBF01), d.prior + ' maxBF01: ' + r.maxBF01); // engine-fix-2: a one-sided prior has a finite limit of BF01 (was Infinity)
  }
  const design = { nMin: 20, nMax: 40, step: 10, boundaryBF01: 3 }, old = cutoffs(design), now = regions(design);
  old.forEach((c, i) => { close(now[i].h1[1], c.tH1, 'tH1', 1e-9); close(now[i].h1[0], -c.tH1, '-tH1', 1e-9); if (c.tH0 !== null) close(now[i].h0[1], c.tH0, 'tH0', 1e-9); });
});

test('exact fixed-N rates (point and normal design prior) against SciPy at 1e-8; simulation within 4 Monte Carlo SE', () => {
  for (const d of refs.designs) {
    const design = { nMin: d.n1, nMax: d.n1, ratio: d.n2 / d.n1, prior: refs.priors[d.prior] }, reg = regions(design);
    for (const r0 of d.rates) {
      const r = typeof r0.effect === 'number' ? r0 : { ...r0, effect: { family: 'normal', ...r0.effect } };
      const ex = exactFixedN(design, r.effect, B);
      close(ex.h1Evidence, r.h1, `${d.prior} P(H1) effect ${JSON.stringify(r.effect)}`, 1e-8);
      close(ex.h0Evidence, r.h0, `${d.prior} P(H0)`, 1e-8);
      const s = simulate(design, { effect: r.effect, nsim: 10000, seed: 3, dist, regions: reg });
      for (const [got, want] of [[s.h1Evidence / 1e4, r.h1], [s.h0Evidence / 1e4, r.h0]]) close(got, want, d.prior + ' simulated rate', 4 * Math.sqrt(want * (1 - want) / 1e4) + 1e-12);
    }
  }
});

test('deliberate errors are caught: wrong side, groups taken as equal, design prior ignored', () => {
  const d = refs.designs[2], pr = refs.priors[d.prior];
  const wrongSide = regions({ nMin: d.n1, nMax: d.n1, ratio: d.n2 / d.n1, prior: { ...pr, side: 'negative' } })[0];
  assert.ok(Math.abs((fin(wrongSide.h1[1]) ?? 99) - d.regions.h1[1]) > 0.1);
  const equal = regions({ nMin: d.n1, nMax: d.n1, prior: pr })[0];
  assert.ok(Math.abs(equal.h1[1] - d.regions.h1[1]) > 1e-4);
  const r = d.rates[1], point = exactFixedN({ nMin: d.n1, nMax: d.n1, ratio: d.n2 / d.n1, prior: pr }, r.effect.mean, B);
  assert.ok(Math.abs(point.h1Evidence - r.h1) > 0.01);
  assert.throws(() => regions({ prior: { family: 'beta', scale: 1 } }));
  assert.throws(() => simulate({}, { effect: { family: 'normal', mean: 0.3, sd: 0 }, dist }));
});

// R references (test/bfdaprior.R, refs-bfdaprior-r.json): BayesFactor ttest.tstat / ttestBF with nullInterval, and R
// integrate over delta with the noncentral t density built from its definition (not Boost, not R's dt).
const rr = json('refs-bfdaprior-r.json');
test('R: log BF10 at 90 points by R integrate (1e-9); one-sided Cauchy against BayesFactor nullInterval within its own error', () => {
  for (const p of rr.points) {
    const got = logBfPrior(p.t, p.n1, p.n2, refs.priors[p.prior]), what = `${p.prior} t ${p.t} n ${p.n1},${p.n2}`;
    close(got, p.logbf10Integrate, what + ' R integrate', 1e-9);
    if (p.logbf10BayesFactor !== undefined) close(got, p.logbf10BayesFactor, what + ' BayesFactor', Math.max(p.properror, 1e-8));
  }
  assert.equal(rr.points.filter(p => p.logbf10BayesFactor !== undefined).length, 36);
});
test('R: ttestBF on two synthetic data sets, nullInterval and complement, two scales, within BayesFactor error', () => {
  const tOf = (x, y) => {
    const m = a => a.reduce((s, v) => s + v, 0) / a.length, ss = a => { const c = m(a); return a.reduce((s, v) => s + (v - c) ** 2, 0); };
    const df = x.length + y.length - 2;
    return (m(x) - m(y)) / Math.sqrt((ss(x) + ss(y)) / df * (1 / x.length + 1 / y.length));
  };
  for (const d of rr.datasets) {
    const t = tOf(d.x, d.y), other = d.side === 'positive' ? 'negative' : 'positive';
    close(t, d.t, 't from the data', 1e-12);
    const tol = Math.max(d.properror, 1e-8);
    close(logBfPrior(t, d.x.length, d.y.length, { family: 'cauchy', scale: d.scale, side: d.side }), Math.log(d.bf10), `ttestBF ${d.side} r ${d.scale}`, tol);
    close(logBfPrior(t, d.x.length, d.y.length, { family: 'cauchy', scale: d.scale, side: other }), Math.log(d.bf10Complement), `ttestBF complement r ${d.scale}`, tol);
  }
});
test('R: regions by uniroot (1e-8) and exact fixed-N rates from R pt with ncp (1e-8)', () => {
  for (const d of rr.designs) {
    const design = { nMin: d.n1, nMax: d.n1, ratio: d.n2 / d.n1, prior: refs.priors[d.prior] }, [r] = regions(design);
    r.h1.forEach((v, i) => (d.regions.h1[i] === null ? assert.ok(!Number.isFinite(v)) : close(v, d.regions.h1[i], d.prior + ' h1 (R)', 1e-8)));
    if (d.regions.h0 === null) assert.ok(!r.h0 || r.h0.every(v => !Number.isFinite(v)) || r.h0 === null, d.prior + ' no H0 region');
    else d.regions.h0.forEach((v, i) => (v === null ? assert.ok(!Number.isFinite(r.h0[i])) : close(r.h0[i], v, d.prior + ' h0 (R)', 1e-8)));
    for (const r0 of d.rates) {
      const eff = typeof r0.effect === 'number' ? r0.effect : { family: 'normal', ...r0.effect }, ex = exactFixedN(design, eff, B);
      close(ex.h1Evidence, r0.h1, `${d.prior} P(H1) (R pt)`, 1e-8); close(ex.h0Evidence, r0.h0, `${d.prior} P(H0) (R pt)`, 1e-8);
    }
  }
});

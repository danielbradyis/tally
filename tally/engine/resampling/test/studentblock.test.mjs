// studentblock.mjs against exact bootstrap laws enumerated in NumPy (refs-studentblock.json, test/studentblock.py).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createStudentisedBlock, stationaryVariance } from '../studentblock.mjs';
import { createBlockBootstrap } from '../blockbootstrap.mjs';
import { createRng } from '../rng.mjs';

const refs = JSON.parse(readFileSync(new URL('refs-studentblock.json', import.meta.url), 'utf8'));
const dist = await loadDist(), sb = createStudentisedBlock({ dist });
const R = 199999;
const varSe = a => { // n Var of a and its Monte Carlo SE (from the fourth central moment)
  const n = a.length; let m = 0; for (const v of a) m += v; m /= n;
  let m2 = 0, m4 = 0; for (const v of a) { const d = (v - m) ** 2; m2 += d; m4 += d * d; }
  m2 /= n; m4 /= n; return { v: m2, se: Math.sqrt((m4 - m2 * m2) / n) };
};

test('T* law within 4 Monte Carlo SE of the exact enumerated law at 13 points, 4 cases (moving, circular)', () => {
  for (const c of refs.cases) {
    const r = sb.run({ x: c.x, type: c.type, blockLength: c.blockLength, R, seed: 11 });
    assert.ok(Math.abs(r.center - c.Bbar) <= 1e-12, c.id + ' Bbar');
    assert.ok(Math.abs(r.se ** 2 * c.x.length - c.sigma2) <= 1e-12 * c.sigma2, c.id + ' sigma^2');
    const T = r.replicates;
    c.grid.forEach((g, i) => {
      let cnt = 0; for (const v of T) if (v <= g) cnt++;
      const F = c.cdf[i], tol = 4 * Math.sqrt(F * (1 - F) / R) + 1e-12;
      assert.ok(Math.abs(cnt / R - F) <= tol, `${c.id} CDF at ${g}: ${cnt / R} vs ${F}`);
    });
    let inf = 0; for (const v of T) if (!Number.isFinite(v)) inf++;
    assert.ok(Math.abs(inf / R - c.pInf) <= 4 * Math.sqrt(c.pInf * (1 - c.pInf) / R) + 1e-12, c.id + ' P(infinite)');
    const mv = varSe(r.means), n1 = r.n1;
    assert.ok(Math.abs(n1 * mv.v - c.sigma2) <= 4 * n1 * mv.se, c.id + ' n1 Var*(X*) = sigma^2');
    if (c.id === 'mov9') { // 2% of resamples are -Inf or +Inf: a 98% interval needs an infinite quantile
      assert.ok(Number.isFinite(r.studentised.lower));
      assert.equal(sb.run({ x: c.x, type: c.type, blockLength: c.blockLength, R: 9999, level: 0.98 }).studentised.reason, 'infinite-quantile');
    }
  }
});

test('stationary: Lemma 1 variance exact; n Var*(X*) within 4 SE; wrong block length caught', () => {
  const { x, values } = refs.stationary;
  for (const { b, sigma2 } of values) assert.ok(Math.abs(stationaryVariance(x, b) - sigma2) <= 1e-12 * sigma2, 'Lemma 1 at b ' + b);
  for (const { b, sigma2 } of values.filter(v => v.b > 1)) {
    const r = sb.run({ x, type: 'stationary', blockLength: b, R, seed: 5 });
    const mv = varSe(r.means), n = x.length;
    assert.ok(Math.abs(n * mv.v - sigma2) <= 4 * n * mv.se, `n Var*(X*) at b ${b}: ${n * mv.v} vs ${sigma2}`);
    assert.ok(Math.abs(r.se ** 2 * n - sigma2) <= 1e-12 * sigma2);
    assert.equal(r.theory, 'none');
    const wrong = sb.run({ x, type: 'stationary', blockLength: 1, R: 50000, seed: 5 }), wv = varSe(wrong.means);
    assert.ok(Math.abs(n * wv.v - sigma2) > 4 * n * wv.se, 'block length 1 (independent rows) is detected at b ' + b);
  }
});

test('equal block means give the +-Infinity atom, never a huge finite T* (review round 1 case)', () => {
  const x = [5.53, 3.16, 5.25, 1.06, 2.72, 9.82, 1.41, 7.3, 6.16, 2.75, 5.1, 0.99];
  const r = sb.run({ x, type: 'moving', blockLength: 4, R: 9999, level: 0.98 });
  assert.equal(r.studentised.reason, 'infinite-quantile');
  let inf = 0, huge = 0; for (const v of r.replicates) { if (!Number.isFinite(v)) inf++; else if (Math.abs(v) > 1e6) huge++; }
  assert.equal(huge, 0); assert.equal(inf, r.degenerate);
});

test('refusals and the interval formula', () => {
  assert.equal(sb.run({ x: [1, 2, 3, 4, 5], blockLength: 3 }).reason, 'fewer-than-2-blocks');
  assert.equal(sb.run({ x: [2, 2, 2, 2, 2, 2], blockLength: 2, type: 'circular' }).reason, 'zero-variance');
  const c = refs.cases[2], r = sb.run({ x: c.x, type: c.type, blockLength: c.blockLength, R: 9999 });
  assert.ok(Math.abs(r.studentised.lower - (r.estimate - r.se * r.quantiles[1])) < 1e-12);
  assert.throws(() => sb.run({ x: c.x, blockLength: 2.5 }));
});

test('coverage (SLOW=1): AR(1) 0.5, n 120, true mean 0, 400 series', { skip: !process.env.SLOW }, () => {
  const rng = createRng(77), nrm = () => dist.normInv(rng.uniform() || 1e-16), bb = createBlockBootstrap({ dist });
  const hit = { moving: 0, circular: 0, stationary: 0, percentile: 0 }, S = 400;
  for (let s = 0; s < S; s++) {
    const x = new Float64Array(120); let p = nrm() / Math.sqrt(0.75);
    for (let i = 0; i < 120; i++) { p = 0.5 * p + nrm(); x[i] = p; }
    for (const type of ['moving', 'circular', 'stationary']) { const r = sb.run({ x, type, blockLength: 6, R: 999, seed: s + 1 }); if (r.studentised.lower <= 0 && r.studentised.upper >= 0) hit[type]++; }
    const pb = bb.run({ x, type: 'moving', blockLength: 6, R: 999, seed: s + 1, statistic: v => v.reduce((a, b) => a + b, 0) / v.length });
    if (pb.percentile.lower <= 0 && pb.percentile.upper >= 0) hit.percentile++;
  }
  console.log('coverage of 95% intervals', Object.fromEntries(Object.entries(hit).map(([k, v]) => [k, v / S])));
  for (const type of ['moving', 'circular', 'stationary']) assert.ok(hit[type] / S > 0.88, type);
});

// R references (test/studentblock.R, refs-studentblock-r.json): boot::tsboot with R's own draws, 199,999 resamples.
const rr = JSON.parse(readFileSync(new URL('refs-studentblock-r.json', import.meta.url), 'utf8'));
const oq = (sorted, p) => { // (R + 1)p order statistic with normal interpolation (Davison and Hinkley eq. 5.8)
  const n = sorted.length, pos = (n + 1) * p, k = Math.floor(pos);
  if (Math.abs(pos - Math.round(pos)) < 1e-9) return sorted[Math.round(pos) - 1];
  const z = q => dist.normInv(q);
  const zl = z(k / (n + 1)), zu = z((k + 1) / (n + 1)), zp = z(p);
  return sorted[k - 1] + (zp - zl) / (zu - zl) * (sorted[k] - sorted[k - 1]);
};
test('R tsboot (moving and circular): centre and sigma^2 at 1e-12; T* quantiles within 4 combined Monte Carlo SE; X* mean and variance', () => {
  for (const [id, c] of Object.entries(rr.cases)) {
    const r = sb.run({ x: c.x, type: c.type, blockLength: c.blockLength, R: c.R, seed: 11 });
    assert.equal(r.k, c.k, id); assert.equal(r.n1, c.n1, id);
    assert.ok(Math.abs(r.center - c.center) <= 1e-12 * Math.max(1, Math.abs(c.center)), id + ' centre');
    assert.ok(Math.abs(r.se - c.se) <= 1e-12 * c.se, id + ' se');
    const T = Float64Array.from(r.replicates).sort();
    assert.equal(T.filter(v => !Number.isFinite(v)).length, 0, id); assert.equal(c.infinite, 0, id);
    c.probs.forEach((p, i) => {
      const got = oq(T, p), tol = 4 * Math.SQRT2 * c.quantileSe[i];
      assert.ok(Math.abs(got - c.quantiles[i]) <= tol, `${id} T* quantile ${p}: engine ${got}, tsboot ${c.quantiles[i]}, tolerance ${tol}`);
    });
    const mv = varSe(r.means); let m = 0; for (const v of r.means) m += v; m /= r.means.length;
    assert.ok(Math.abs(m - c.exactMeanX) <= 4 * Math.sqrt(c.exactVarX / c.R), id + ' engine E*X*');
    assert.ok(Math.abs(c.meanX - c.exactMeanX) <= 4 * Math.sqrt(c.exactVarX / c.R), id + ' tsboot E*X*');
    assert.ok(Math.abs(mv.v - c.exactVarX) <= 4 * mv.se, id + ' engine Var*X*');
    assert.ok(Math.abs(mv.v - c.varX) <= 4 * Math.SQRT2 * mv.se, `${id} Var*X* engine ${mv.v} vs tsboot ${c.varX}`);
  }
});
test('R tsboot (stationary, geom): Lemma 1 in R at 1e-12; engine and tsboot Var*(X*) within 4 combined SE', () => {
  const s = rr.stationary, n = s.x.length;
  assert.ok(Math.abs(stationaryVariance(s.x, s.blockLength) - s.lemma1) <= 1e-12 * s.lemma1, 'Lemma 1');
  assert.ok(Math.abs(s.varX - s.lemma1 / n) <= 4 * s.varXse, 'tsboot geom variance against Lemma 1');
  const r = sb.run({ x: s.x, type: 'stationary', blockLength: s.blockLength, R: s.R, seed: 11 }), mv = varSe(r.means);
  assert.ok(Math.abs(mv.v - s.varX) <= 4 * Math.hypot(mv.se, s.varXse), `engine ${mv.v} vs tsboot ${s.varX}`);
});

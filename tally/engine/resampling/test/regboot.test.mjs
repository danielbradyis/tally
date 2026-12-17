// regboot.mjs against NumPy / statsmodels refits on the same raw draws (refs-regboot.json, test/regboot.py)
// and exact bootstrap laws (Rademacher over all 2^10 sign vectors = statsmodels HC0 / HC2 / HC3).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createLm } from '../../lm/lm.mjs';
import { regressionBootCore, createRegressionBootstrap, prepare, refit, mammen } from '../regboot.mjs';
import { createRng } from '../rng.mjs';

const here = p => new URL(p, import.meta.url);
const json = p => JSON.parse(readFileSync(here(p), 'utf8'));
const data = json('regboot-data.json'), refs = json('refs-regboot.json');
const dist = await loadDist(), la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const lm = createLm({ la, dist }), rb = createRegressionBootstrap({ lm, dist });
const fit = lm.fit({ response: 'y', terms: ['x', 'g'] }, data);
const close = (got, want, what, tol = 1e-9) => assert.ok(Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: got ${got}, expected ${want}`);

test('4 schemes, 3 coefficients: estimate, se, bootstrap se and 3 intervals against statsmodels refits at 1e-9', () => {
  for (const c of refs.cases) {
    const r = rb.run(fit, { scheme: c.scheme, weights: c.weights, transform: c.transform, hc: c.hc, R: c.R, seed: c.seed });
    c.coefficients.forEach((w, j) => {
      const g = r.coefficients[j], id = `${c.id} ${g.name}`;
      close(g.estimate, w.estimate, id + ' estimate'); close(g.se, w.se, id + ' se'); close(g.bootSe, w.bootSe, id + ' bootstrap se');
      for (const ty of ['percentile', 'basic', 'studentised']) { close(g[ty].lower, w[ty][0], `${id} ${ty} lower`); close(g[ty].upper, w[ty][1], `${id} ${ty} upper`); }
    });
  }
});

test('exact laws: Rademacher wild Var*(b*) over all 1,024 sign vectors = statsmodels HC0, HC2, HC3; residual Var* within 4 SE', () => {
  const { x, y } = refs.exact, n = x.length;
  const f10 = lm.fit({ response: 'y', terms: ['x'] }, { x, y });
  const ctx = prepare({ X: x.map(v => [1, v]), residuals: f10.residuals, coefficients: f10.coefficients, xtxInv: f10.unscaledCov });
  for (const [tr, key] of [['none', 'HC0'], ['HC2', 'HC2'], ['HC3', 'HC3']]) {
    const f = Array.from(ctx.e, (v, i) => (tr === 'none' ? v : tr === 'HC2' ? v / Math.sqrt(1 - ctx.h[i]) : v / (1 - ctx.h[i])));
    const S = [[0, 0], [0, 0]], M = [0, 0];
    for (let m = 0; m < 1 << n; m++) {
      const { delta } = refit(ctx, f.map((v, i) => ((m >> i) & 1 ? v : -v)));
      for (let a = 0; a < 2; a++) { M[a] += delta[a]; for (let b = 0; b < 2; b++) S[a][b] += delta[a] * delta[b]; }
    }
    for (let a = 0; a < 2; a++) { close(M[a] / 1024, 0, 'E* bias', 1e-12); for (let b = 0; b < 2; b++) close(S[a][b] / 1024, refs.exact[key][a][b], `Var* ${key} [${a}][${b}]`, 1e-10); }
  }
  const r = regressionBootCore({ ...ctx, X: x.map(v => [1, v]), residuals: f10.residuals, coefficients: f10.coefficients, xtxInv: f10.unscaledCov, scheme: 'residual', R: 40000, seed: 9 }, { dist });
  for (let a = 0; a < 2; a++) {
    const t = r.replicates.t[a], m = t.reduce((s, v) => s + v, 0) / t.length;
    let m2 = 0, m4 = 0; for (const v of t) { const d = (v - m) ** 2; m2 += d; m4 += d * d; }
    m2 /= t.length; m4 /= t.length;
    close(m2, refs.exact.residualVar[a][a], 'residual Var*', 4 * Math.sqrt((m4 - m2 * m2) / t.length) / refs.exact.residualVar[a][a]);
  }
});

test('wild test with every row its own cluster: CR1 t equals statsmodels HC1 t; refusals; deliberate errors', () => {
  fit.names.forEach((nm, j) => { const w = rb.wildTest(fit, { param: j, seed: 3, draws: 999 }); close(w.cr1.t, refs.exact.HC1t[j], 'HC1 t ' + nm, 1e-10); assert.ok(w.p >= 0 && w.p <= 1); });
  const c = refs.cases[1], w = c.coefficients[1];
  const wrongHc = rb.run(fit, { scheme: 'wild', transform: 'HC2', hc: 'HC0', R: c.R, seed: c.seed }).coefficients[1];
  assert.ok(Math.abs(wrongHc.studentised.lower - w.studentised[0]) > 1e-4, 'HC type matters');
  const noTr = rb.run(fit, { scheme: 'wild', transform: 'none', hc: 'HC3', R: c.R, seed: c.seed }).coefficients[1];
  assert.ok(Math.abs(noTr.bootSe - w.bootSe) > 1e-4, 'residual transform matters');
  const lev = regressionBootCore({ X: [[1, 0], [1, 0], [1, 0], [1, 1]], residuals: [1, -1, 0, 0], coefficients: [0, 0], xtxInv: [[1 / 3, -1 / 3], [-1 / 3, 4 / 3]] }, { dist });
  assert.equal(lev.reason, 'leverage-one');
  assert.throws(() => rb.run(fit, { scheme: 'pairs' }));
});

test('Mammen weights from the engine: E v = 0, E v^2 = 1, E v^3 = 1 within 4 SE (400,000 draws)', () => {
  const rng = createRng(12), N = 400000, m = [0, 0, 0], q = [0, 0, 0];
  for (let i = 0; i < N; i++) { const v = mammen(rng); for (let k = 0; k < 3; k++) { const p = v ** (k + 1); m[k] += p; q[k] += p * p; } }
  [0, 1, 1].forEach((want, k) => { const mean = m[k] / N, se = Math.sqrt((q[k] / N - mean * mean) / N); assert.ok(Math.abs(mean - want) <= 4 * se, `moment ${k + 1}: ${mean}`); });
});

// R references (test/regboot.R, refs-regboot-r.json): fresh lm() refits of the same draws, sandwich::vcovHC,
// boot::boot.ci for the limits; exact Rademacher laws enumerated in R; lmtest::coeftest HC1 t.
const rr = json('refs-regboot-r.json');
test('R: 4 schemes, 3 coefficients against lm refits, sandwich and boot.ci at 1e-9', () => {
  assert.equal(rr.cases.length, refs.cases.length);
  rr.cases.forEach((w0, i) => {
    const c = refs.cases[i]; assert.equal(w0.id, c.id);
    const r = rb.run(fit, { scheme: c.scheme, weights: c.weights, transform: c.transform, hc: c.hc, R: c.R, seed: c.seed });
    w0.coefficients.forEach((w, j) => {
      const g = r.coefficients[j], id = `R ${c.id} ${g.name}`;
      close(g.estimate, w.estimate, id + ' estimate'); close(g.se, w.se, id + ' se'); close(g.bootSe, w.bootSe, id + ' bootstrap se');
      for (const ty of ['percentile', 'basic', 'studentised']) { close(g[ty].lower, w[ty][0], `${id} ${ty} lower`); close(g[ty].upper, w[ty][1], `${id} ${ty} upper`); }
    });
  });
});
test('R: exact Rademacher laws (1,024 sign vectors, lm.fit) equal sandwich HC0, HC2, HC3; engine HC1 t equals lmtest', () => {
  const e = rr.exact;
  for (const [law, hc] of [['lawNone', 'HC0'], ['lawHC2', 'HC2'], ['lawHC3', 'HC3']])
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) { close(e[law][a][b], e[hc][a][b], `R ${law} = ${hc}`, 1e-10); close(refs.exact[hc][a][b], e[hc][a][b], `statsmodels ${hc} = sandwich`, 1e-10); }
  fit.names.forEach((nm, j) => close(rb.wildTest(fit, { param: j, seed: 3, draws: 99 }).cr1.t, e.HC1t[j], 'lmtest HC1 t ' + nm, 1e-10));
});

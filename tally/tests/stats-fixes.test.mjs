// Fisher's exact test (speed on large counts) and Cohen's kappa (one coder using one category), against SciPy
// fisher_exact and statsmodels cohens_kappa (tests/refs-fixes.json, made by a short Python script from those two).
// Fisher two-sided rule: SciPy's, probabilities at most the observed table's, relative tolerance 1e-7.
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ctx = {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(here, '..', 'source', 'web', 'stats.js'), 'utf8'), ctx);
const S = ctx.Stats;
const refs = JSON.parse(fs.readFileSync(path.join(here, 'refs-fixes.json'), 'utf8'));
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300);

test('fisherExact p-values equal SciPy for every alternative, and large tables stay fast', () => {
  for (const f of refs.fisher) {
    const r = S.fisherExact(f.t);
    assert.ok(r.ok, JSON.stringify(f.t));
    assert.ok(rel(r.p, f.p['two-sided']) < 1e-9, `two-sided ${JSON.stringify(f.t)}: ${r.p} vs ${f.p['two-sided']}`);
    for (const alt of ['less', 'greater']) assert.ok(rel(S.fisherExact(f.t, { alternative: alt }).p, f.p[alt]) < 1e-9, `${alt} ${JSON.stringify(f.t)}`);
    const [[a, b], [c, d]] = f.t;
    if (b * c) assert.ok(rel(r.sampleOddsRatio, f.or) < 1e-12, 'sample odds ratio is the SciPy statistic');
    if (a + b + c + d >= 20000) {
      // Speed guard that does not depend on the machine: one warm-up call (JIT), then the median of
      // five runs, against 500 ms. The old engine took about 55 s on these tables, so 500 ms still
      // catches a return to that, while a loaded machine (a single run once took 58 ms) cannot fail it.
      S.fisherExact(f.t);
      const runs = [];
      for (let i = 0; i < 5; i++) { const t0 = performance.now(); S.fisherExact(f.t); runs.push(performance.now() - t0); }
      const ms = runs.sort((x, y) => x - y)[2];
      assert.ok(ms < 500, `${JSON.stringify(f.t)} median ${ms.toFixed(1)} ms`);
    }
  }
});

test('fisherExact conditional odds ratio and exact interval are consistent on large counts', () => {
  const r = S.fisherExact([[20000, 30000], [20300, 29700]]);
  const sample = (20000 * 29700) / (30000 * 20300);
  assert.ok(Math.abs(r.oddsRatio - sample) / sample < 1e-3, 'conditional MLE close to the sample odds ratio');
  assert.ok(r.ci[0] < r.oddsRatio && r.oddsRatio < r.ci[1]);
  assert.ok(Math.abs(r.ci[0] - 0.950949) < 1e-5 && Math.abs(r.ci[1] - 1.000416) < 1e-5, 'interval equals the earlier all-terms engine');
});

test('cohenKappa is defined when one coder used a single category, as statsmodels', () => {
  for (const f of refs.kappa) {
    const r = S.cohenKappa(f.t);
    assert.ok(r.ok, JSON.stringify(f.t));
    assert.ok(Math.abs(r.kappa - f.kappa) < 1e-12, `kappa ${JSON.stringify(f.t)}: ${r.kappa} vs ${f.kappa}`);
    if (f.se !== null && f.se > 1e-6) assert.ok(Math.abs(r.se - f.se) < 1e-9, `se ${JSON.stringify(f.t)}`);
  }
});

test('cohenKappa with both coders in one category gives NaN and a reason, not an error', () => {
  const r = S.cohenKappa([[10, 0], [0, 0]]);
  assert.ok(r.ok && Number.isNaN(r.kappa) && typeof r.reason === 'string' && r.reason.length > 0);
});

test('cohenKappa with one coder in one category: kappa 0, SEs exactly 0, no test and no interval (never p = 1)', () => {
  for (const [t, weights] of [[[[0, 0, 0, 0], [0, 3, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]], 'none'], [[[0, 0, 0, 0], [0, 3, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]], 'linear'],
    [[[4, 0], [6, 0]], 'none'], [[[0, 5], [0, 0]], 'none'], [[[2, 7, 1], [0, 0, 0], [0, 0, 0]], 'linear']]) {
    const r = S.cohenKappa(t, { weights });
    const msg = `${JSON.stringify(t)} ${weights}`;
    assert.ok(r.ok && r.kappa === 0 && r.se === 0 && r.se0 === 0, msg);
    assert.ok(Number.isNaN(r.z) && Number.isNaN(r.p) && Number.isNaN(r.ci[0]) && Number.isNaN(r.ci[1]), msg);
    assert.ok(typeof r.reason === 'string' && /single category/.test(r.reason), msg);
  }
  const both = S.cohenKappa([[10, 0], [0, 0]]);
  assert.ok(Number.isNaN(both.kappa) && /undefined/.test(both.reason), 'both coders in the same one category stays 0 / 0');
});

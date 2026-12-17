// engine/gee round 6: gee.wald on the SE-scaled coefficients. References: test/refs-gee6.json from
// test/make_refs_gee6.R (R 4.3.3, gee 4.13-30, geepack 1.3.13, aod 1.3.3; data of refs-gee5.json, seed 20261123),
// columns arm x 1e-6 and x x 1e10. Tolerances, relative: W against R 1e-6; W on scaled data against the unscaled
// data 1e-8; coefficients 1e-7.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createGee } from '../gee.mjs';

const here = (p) => new URL(p, import.meta.url);
const ref = JSON.parse(readFileSync(here('refs-gee6.json'), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm'))), dist = await loadDist();
const gee = createGee({ la, dist });
const close = (got, want, rel, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= rel * Math.abs(want), `${what}: ${got} vs ${want}`);
const modelOf = (c, variance) => ({ response: 'y', terms: [['arm'], ['x']], cluster: 'id', family: c.family, link: c.link, correlation: c.correlation, variance });
const rawData = (c) => ({ ...c.data, arm: c.data.arm.map((v) => v / c.k[1]), x: c.data.x.map((v) => v / c.k[2]) });
const forScaled = (rows, k) => rows.map((r) => r.map((v, j) => v * k[j]));   // rows for raw coefficients -> scaled columns
const H = ref.hypotheses.map((h) => ({ rows: h.rows.length && Array.isArray(h.rows[0]) ? h.rows : [h.rows], rhs: [h.rhs].flat() }));

test('the reference file holds 3 cases and 3 hypotheses', () => { assert.equal(ref.cases.length, 3); assert.equal(H.length, 3); });

for (const c of ref.cases) {
  test(`GEE wald ${c.id}: columns scaled 1e-6 and 1e10, W matches aod::wald.test on geepack's fit (LZ)`, () => {
    const f = gee.fit(modelOf(c, 'LZ'), c.data);
    assert.ok(f.ok, f.reason);
    f.coefficients.forEach((b, j) => close(b, c.coefficients[j], 1e-7, 'coefficient ' + j));
    const G = f.clusters; assert.equal(G, c.clusters);
    H.forEach((h, i) => {
      const w = gee.wald(f, forScaled(h.rows, c.k), h.rhs);
      assert.ok(w.ok, w.reason);
      close(w.wald * G / (G - 1), c.wald[i], 1e-6, `W ${i} (engine LZ is R's sandwich times G/(G-1))`);
      close(w.pValue, dist.fSf(c.wald[i] * (G - 1) / G / h.rows.length, h.rows.length, G - 1), 1e-6, 'P ' + i);
    });
  });
  for (const variance of ['MD', 'LZ', 'KC', 'KCMD']) {
    test(`GEE wald ${c.id} ${variance}: W on scaled columns equals W on the unscaled data`, () => {
      const f0 = gee.fit(modelOf(c, variance), rawData(c)), fs = gee.fit(modelOf(c, variance), c.data);
      assert.ok(f0.ok && fs.ok);
      H.forEach((h, i) => close(gee.wald(fs, forScaled(h.rows, c.k), h.rhs).wald, gee.wald(f0, h.rows, h.rhs).wald, 1e-8, 'W ' + i));
      // The same hypothesis written with rows nearly parallel on the scaled coefficients (angle 1e-6, above the 1e-7
      // rank rule): [0, 1, 0] and [0, 1, c] span arm and x. Before gee-6 this lost about 3e-4 (L V L' inverted in units).
      const want = gee.wald(f0, H[0].rows).wald;
      for (const angle of [1e-4, 1e-6]) {
        const cc = angle * fs.se[1] / fs.se[2], w = gee.wald(fs, [[0, 1, 0], [0, 1, cc]]);
        assert.ok(w.ok, w.reason); close(w.wald, want, 1e-8, `nearly parallel rows, angle ${angle}`);
      }
      // A row mixing the two scales beside a unit row: on SE-scaled coefficients they are far apart, so solved exactly.
      close(gee.wald(fs, [[0, 1, 1], [0, 0, 1]]).wald, want, 1e-8, 'mixed row [0, 1, 1] beside [0, 0, 1]');
      // Rows multiplied by any constant leave W unchanged, also near overflow.
      close(gee.wald(fs, H[1].rows.map((r) => r.map((v) => v * 1e300)), H[1].rhs.map((v) => v * 1e300)).wald, gee.wald(fs, H[1].rows, H[1].rhs).wald, 1e-12, 'rows times 1e300');
    });
  }
}

test('GEE wald: dependent rows on the SE-scaled coefficients are refused, not answered wrongly', () => {
  const c = ref.cases[0], f = gee.fit(modelOf(c), c.data);
  // se(arm) / se(x) is about 1e16 here, so [0, 1, 1] is [0, 1, 0] to 1e-16 on the scaled coefficients.
  assert.equal(gee.wald(f, [[0, 1, 0], [0, 1, 1]]).reason, 'rank-lost');
  assert.equal(gee.wald(f, [[0, 1, 0], [0, 2, 0]]).reason, 'rank-lost');
  assert.equal(gee.wald(f, [[0, 0, 0]]).reason, 'rank-lost');
  assert.throws(() => gee.wald(f, [[0, NaN, 1]]), TypeError);
  assert.throws(() => gee.wald(f, [[0, Infinity, 1]]), TypeError);
});

test('GEE wald: a coefficient no row uses does not matter; an overflowing W is refused', () => {
  const c = ref.cases[0], f = gee.fit(modelOf(c), c.data);
  const g = { ...f, cov: f.cov.map((r, j) => r.map((v, l) => (j === 0 || l === 0 ? 0 : v))) };   // intercept SE 0
  close(gee.wald(g, [[0, 1, 0], [0, 0, 1]]).wald, gee.wald(f, [[0, 1, 0], [0, 0, 1]]).wald, 1e-14, 'intercept unused');
  assert.equal(gee.wald(g, [[1, 1, 0]]).reason, 'rank-lost');
  assert.equal(gee.wald(f, [[0, 1e-310, 0]], [1]).reason, 'overflow');
});

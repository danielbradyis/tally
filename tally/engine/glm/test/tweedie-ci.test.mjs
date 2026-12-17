// Tweedie GLM intervals (job stats-g8-s1, 10 Dec 2026): coefficient +- t quantile x SE on the residual df, against statsmodels
// GLM Tweedie conf_int with scale='X2' and use_t=True (tweedie-ci-refs.json, made by make-tweedie-ci-refs.py; versions in the file),
// at 95% and 90% for the nine Tweedie cases of tweedie-refs.json; the level is checked. Run: node --test engine/glm/test/tweedie-ci.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../../results/index.mjs';
const json = p => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const TW = json('./tweedie-refs.json'), CI = json('./tweedie-ci-refs.json'), DS = Object.fromEntries(TW.datasets.map(d => [d.id, d]));
const A = await load();

test('the Tweedie intervals equal statsmodels conf_int (scale X2, use_t) within 1e-6 relative, at 95% and 90%', async () => {
  assert.equal(CI.cases.length, 18);
  assert.equal(CI.versions.statsmodels, '0.15.0');
  for (const c of CI.cases) {
    const d = DS[c.dataset], r = await A.tweedie({ model: { ...d.model, power: c.power, level: c.level }, data: d.data });
    assert.equal(r.ok, true, c.id); assert.equal(r.ciLevel, c.level); assert.equal(r.ciMethod, 'wald_t_residual_df');
    assert.equal(r.dfResidual, c.statsmodels.dfResidual, c.id + ' df');
    c.statsmodels.ci.forEach((w, j) => w.forEach((v, i) => {
      const g = r.ci[j][i]; assert.ok(Math.abs(g - v) <= 1e-6 * Math.abs(v) + 1e-12, `${c.id} ci[${j}][${i}]: ${g} against ${v}`);
    }));
  }
});

test('the level defaults to 0.95 and must lie strictly between 0 and 1', async () => {
  const d = DS.A, r = await A.tweedie({ model: { ...d.model, power: 1.5 }, data: d.data });
  assert.equal(r.ciLevel, 0.95);
  for (const level of [0, 1, 1.5, '0.9', NaN]) {
    const q = await A.tweedie({ model: { ...d.model, power: 1.5, level }, data: d.data });
    assert.equal(q.ok, false, String(level));
  }
});

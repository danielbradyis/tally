// Job engine-fix-3c: rows left open by engine-fix-3b (docs/jobs/engine-fix-3b/LOG.md). R 4.3.3; each test names its source.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createInterval } from '../interval.mjs';

const json = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8')), dist = await loadDist();
const near = (got, want, label, rel = 1e-6) => assert.ok(Math.abs(got - want) <= rel * Math.max(1, Math.abs(want)), `${label}: got ${got}, want ${want}`);

test('interval.mjs ph: the slope does not change when a constant is added to x (verify-out-edge2 interval-ph.R data; coxph on I(x + o) is shift-invariant too)', () => {
  const ic = createInterval({ dist }), d = json('engine-fix-3c-interval-ph.json');
  const at = (o) => ic.ph({ left: d.left, right: d.right, x: { x: d.x.map((v) => v + o) } }, {});
  const f0 = at(0); near(f0.coefficients[0].coef, 0.4948667606, 'offset 0 slope', 1e-9); near(f0.coefficients[0].se, 0.0911657411, 'offset 0 se', 1e-8);
  for (const o of [1e4, 1e5, 1e6, 2.46e6]) { // 1e5 and above were refused 'collinear'; 1e4 had the SE 1.5e-7 off
    const f = at(o); assert.equal(f.ok, true, 'offset ' + o + ' fitted');
    near(f.coefficients[0].coef, 0.4948667606, 'slope at ' + o, 1e-8); near(f.coefficients[0].se, 0.0911657411, 'se at ' + o, 1e-8); near(f.logLik, f0.logLik, 'logLik at ' + o, 1e-10);
    assert.deepEqual(f.support, f0.support);
  }
  // the baseline stays at x = 0: cumulative hazard times exp(-o b)
  const f = at(100); f.cumHazard.forEach((h, k) => near(h / f0.cumHazard[k], Math.exp(-100 * f0.coefficients[0].coef), 'cumHazard ' + k, 1e-6));
  // a constant column is still refused, wherever it sits
  for (const c of [0, 5, 1e6]) assert.equal(ic.ph({ left: d.left, right: d.right, x: { x: d.x.map(() => c) } }, {}).reason, 'collinear');
  assert.equal(ic.ph({ left: d.left, right: d.right, x: { x: d.x.map((v) => v + 1e6), x2: d.x.map((v) => 2 * v + 3e6) } }, {}).reason, 'collinear');
});

test('frailty.mjs: a factor given as two dummy columns has one term df, as R (coxph(Surv(time, ev) ~ factor(ph.ecog) + frailty(inst, theta = 0.017343)); frailty-factor.R)', async () => {
  const { loadLinalg } = await import('../../linalg/linalg.mjs'); const { createFrailty } = await import('../frailty.mjs');
  const la = await loadLinalg(readFileSync(new URL('../../linalg/pkg/tally_linalg.wasm', import.meta.url)));
  const fr = createFrailty({ la, dist }), d = json('engine-fix-3c-frailty-factor.json'), data = { time: d.time, event: d.event, cluster: d.cluster, x: { e1: d.e1, e2: d.e2 } };
  const f = fr.fit(data, { terms: { ecog: ['e1', 'e2'] } });
  near(f.df.terms[0].df, 1.9504060, 'term df', 1e-6); near(f.df.total, 4.0455555, 'total df', 1e-6); near(f.aicR, 1454.533299, 'AIC', 1e-8); // were 1.957229, 4.052379, 1454.5469
  assert.deepEqual(f.df.terms[0].columns, ['e1', 'e2']);
  const g = fr.fit(data, {}); near(g.df.total, 4.0523785, 'columns as given: total df', 1e-6); assert.equal(g.df.terms, undefined); // R with e1 + e2
  assert.throws(() => fr.fit(data, { terms: { ecog: ['e1', 'nope'] } }), /not a column/);
});

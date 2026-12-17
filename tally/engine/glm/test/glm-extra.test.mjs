// predict(), anova() and robust() against R 4.3.3 (predict.glm, car::Anova, sandwich::vcovHC): refs-r-extra.json
// is made by make-refs-extra.R on synthetic seeded data (numbers only, no code taken). Run: npm test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createGlm } from '../glm.mjs';

const here = p => new URL(p, import.meta.url);
const R = JSON.parse(readFileSync(here('refs-r-extra.json'), 'utf8'));
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const glm = createGlm({ la, dist });
const TOL = 1e-8; // relative, with an absolute floor of 1e-12 (p values: relative only above 1e-300)
const close = (got, want, rel = TOL) => Number.isFinite(got) && Math.abs(got - want) <= 1e-12 + rel * Math.abs(want);
function check(label, got, want, bad, rel) {
  assert.equal(got.length, want.length, label + ': length');
  want.forEach((w, i) => { if (!close(got[i], w, rel)) bad.push(`${label}[${i}]: got ${got[i]}, R ${w}`); });
}
const fitOf = (c, extra = {}) => { const f = glm.fit({ ...c.model, ...extra }, c.data); assert.equal(f.ok, true, c.id + ': ' + f.reason); return f; };

test('predict: link-scale eta and SE, response mean, delta SE and back-transformed interval (R predict.glm)', () => {
  let n = 0;
  for (const c of R.cases) {
    const f = fitOf(c), bad = [];
    check(c.id + ' coefficients', f.coefficients, c.coefficients, bad);
    const p = glm.predict(f, c.newdata);
    for (const k of ['eta', 'seEta', 'mu', 'seMu', 'lower', 'upper']) { check(c.id + ' ' + k, p[k], c.predict[k], bad); n += p[k].length; }
    assert.ok(p.estimable.every(Boolean));
    assert.equal(p.unvalidated, undefined, c.id + ': an R-checked configuration is labelled unvalidated');
    assert.deepEqual(bad, [], bad.join('\n'));
  }
  assert.ok(n >= 150, 'values checked: ' + n);
});

test('anova: type II and III, LR, F and Wald tables per term (car::Anova)', () => {
  let n = 0;
  for (const c of R.cases) {
    if (!c.anova || !c.anova.length) continue;
    const f2 = fitOf(c), f3 = c.anovaSum ? fitOf(c, { contrasts: 'sum' }) : f2;
    for (const a of c.anova) {
      const f = a.type === 3 ? f3 : f2, test = a.test === 'Wald' ? 'Wald' : 'LR';
      const t = glm.anova(f, { type: a.type, test });
      if (c.id === 'quasipoisson.A' && a.type === 3) continue;
      assert.equal(t.ok, true, c.id + ': ' + t.reason);
      const bad = [], label = `${c.id} type ${a.type} ${a.test}`;
      a.terms.forEach((term, i) => {
        const row = t.rows.find(r => r.term === term);
        assert.ok(row, label + ': no row ' + term);
        if (row.df !== a.df[i]) bad.push(`${label} ${term}: df ${row.df} vs ${a.df[i]}`);
        const stat = a.test === 'F' ? row.F.statistic : row.statistic, p = a.test === 'F' ? row.F.p : row.p;
        if (!close(stat, a.statistic[i])) bad.push(`${label} ${term}: statistic ${stat} vs ${a.statistic[i]}`);
        if (!close(p, a.p[i], 1e-7)) bad.push(`${label} ${term}: p ${p} vs ${a.p[i]}`);
        n += 2;
      });
      assert.equal(t.rows.length, a.terms.length, label + ': number of rows');
      assert.equal(t.unvalidated, undefined, label);
      assert.deepEqual(bad, [], bad.join('\n'));
    }
  }
  assert.ok(n >= 60, 'values checked: ' + n);
});

test('robust: HC0 to HC3 covariance and the coeftest convention (sandwich::vcovHC, lmtest::coeftest)', () => {
  let n = 0;
  for (const c of R.cases) {
    if (!c.robust) continue;
    const f = fitOf(c), bad = [];
    for (const type of ['HC0', 'HC1', 'HC2', 'HC3']) {
      const r = glm.robust(f, { type });
      assert.equal(r.ok, true);
      check(`${c.id} ${type}`, r.cov.flatMap((row, j) => row.map((_, k) => r.cov[k][j])), c.robust[type], bad); // R stores column-major
      n += r.cov.length ** 2;
      if (type === 'HC3') { check(c.id + ' HC3 statistic', r.statistic, c.robust.HC3stat, bad); check(c.id + ' HC3 p', r.pValues, c.robust.HC3p, bad, 1e-7); }
    }
    assert.deepEqual(bad, [], bad.join('\n'));
  }
  assert.ok(n >= 100, 'values checked: ' + n);
});

test('type III refuses treatment coding with a factor in an interaction; warns for a covariate in one', () => {
  const c = R.cases.find(x => x.id === 'logit.AxB'), f = fitOf(c);
  assert.deepEqual(glm.anova(f, { type: 3 }), { ok: false, reason: 'type3-needs-sum-contrasts' });
  assert.equal(glm.anova(f, { type: 2 }).ok, true);
  const p = R.cases.find(x => x.id === 'poisson.Axx'), g = fitOf(p, { contrasts: 'sum' });
  assert.deepEqual(glm.anova(g, { type: 3 }).warnings, ['type3-covariate-at-zero']);
  const q = R.cases.find(x => x.id === 'negbin.ABx'); // main effects only: type III allowed with treatment coding
  assert.equal(glm.anova(fitOf(q), { type: 3 }).ok, true);
});

test('predict: decreasing link opens the upper end; offset needed; levels checked; rank-deficient rows flagged', () => {
  const c = R.cases.find(x => x.id === 'invgauss.x'), f = fitOf(c);
  const p = glm.predict(f, { x: [0, 1] }, { level: 0.999999 });
  p.lower.forEach((v, i) => assert.ok(v < p.mu[i] && p.mu[i] < p.upper[i]));
  assert.ok(p.upperOpen.some(Boolean) && p.upper[p.upperOpen.indexOf(true)] === Infinity);
  const far = glm.predict(f, { x: [-3] });
  assert.ok(Number.isNaN(far.mu[0])); // eta below 0: no mean on the 1/mu^2 link
  const po = R.cases.find(x => x.id === 'poisson.Axx'), g = fitOf(po);
  assert.throws(() => glm.predict(g, { A: ['a1'], x: [0] }), /offset/);
  const withOff = glm.predict(g, { A: ['a1'], x: [0] }, { offset: 0 });
  assert.ok(close(withOff.eta[0], g.coefficients[0]));
  assert.throws(() => glm.predict(g, { A: ['a9'], x: [0], lt: [0] }), /not among its levels/);
  // an aliased column: x2 = 2 x
  const d = { y: [0, 1, 0, 1, 1, 0, 1, 1], x: [1, 2, 3, 4, 5, 6, 7, 8] }; d.x2 = d.x.map(v => 2 * v);
  const h = glm.fit({ response: 'y', terms: ['x', 'x2'], family: 'binomial' }, d);
  assert.equal(h.ok, true);
  const q = glm.predict(h, { x: [1, 1], x2: [2, 3] });
  assert.deepEqual(q.estimable, [true, false]);
});

test('robust: unvalidated and refused cases; Firth refused', () => {
  const c = R.cases.find(x => x.id === 'logit.AxB');
  const f = glm.fit({ ...c.model, firth: true }, c.data);
  assert.equal(f.ok, true);
  assert.deepEqual(glm.robust(f), { ok: false, reason: 'not-for-firth' });
  assert.throws(() => glm.robust(fitOf(c), { type: 'HC4' }), /HC0/);
  assert.equal(glm.anova(f, { type: 2 }).unvalidated, true);
  assert.ok(glm.predict(f, c.newdata).unvalidated.includes('mu'));
});

test('unvalidated labels follow the R cases exactly', () => {
  const c = R.cases.find(x => x.id === 'probit.A'), f = fitOf(c);
  assert.equal(glm.predict(f, c.newdata).unvalidated, undefined);
  assert.equal(glm.anova(f).unvalidated, true);
  assert.equal(glm.robust(f).unvalidated, true);
  const g = fitOf(R.cases.find(x => x.id === 'negbin.ABx')), q = R.cases.find(x => x.id === 'negbin.ABx');
  const fixed = glm.fit({ ...q.model, theta: g.theta }, q.data);
  assert.equal(glm.anova(fixed).unvalidated, true);
  assert.ok(glm.predict(fixed, q.newdata).unvalidated.includes('seEta'));
  for (const id of ['logit.AxB', 'poisson.Axx', 'quasipoisson.A', 'gamma.AxB', 'negbin.ABx']) {
    const h = fitOf(R.cases.find(x => x.id === id));
    assert.equal(glm.anova(h).unvalidated, undefined, id); assert.equal(glm.robust(h).unvalidated, undefined, id);
  }
});

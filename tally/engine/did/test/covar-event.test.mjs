// Time-varying covariates in the event-study estimators against R (numbers only; test/covar-refs.R makes
// test/covar-refs.json): fixest 0.14.2 feols(y ~ sunab(g, t) + x | id + t), didimputation 0.5.1 with
// first_stage = ~ x | id + t (and its pretrends, fixest wald on the same regression), 5 seeded panels.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { did, dist, close } from './ref.mjs';
import { createEventStudy } from '../event.mjs';
const ev = createEventStudy({ did, dist });
const R = JSON.parse(readFileSync(new URL('./covar-refs.json', import.meta.url), 'utf8'));
const REL = 1e-6;
const arr = (v) => (Array.isArray(v) ? v : [v]);
const maxGap = { sa: 0, imp: 0, pt: 0 };
const chk = (k, got, want, msg) => { maxGap[k] = Math.max(maxGap[k], Math.abs(got - want) / Math.abs(want)); assert.ok(close(got, want, REL), msg + ': ' + got + ' vs ' + want); };

for (const c of R.cases) {
  const opts = { anticipation: c.anticipation };
  test('sunab + covariates ' + c.id + ': cells, covariates, event study and overall match fixest at 1e-6', () => {
    const s = ev.sunAbraham(c.data, { ...opts, controlGroup: c.controlGroup });
    assert.equal(s.ok, true, s.message);
    const rc = c.sunab.cells;
    assert.equal(s.cells.length, rc.name.length);
    rc.name.forEach((nm, i) => {
      const [, e, g] = nm.match(/^t::(-?\d+):cohort::(\d+)$/).map(Number);
      const x = s.cells.find((q) => q.e === e && q.g === g);
      assert.ok(x, nm);
      chk('sa', x.estimate, rc.est[i], nm + ' est'); chk('sa', x.se, rc.se[i], nm + ' se');
    });
    arr(c.sunab.x.est).forEach((b, j) => { chk('sa', s.covariates[j].estimate, b, c.xs + ' coef'); chk('sa', s.covariates[j].se, arr(c.sunab.x.se)[j], 'cov se'); });
    const rp = c.sunab.byPeriod;
    assert.equal(s.byPeriod.length, rp.name.length);
    rp.name.forEach((nm, i) => {
      const x = s.byPeriod.find((q) => q.e === Number(nm.replace('t::', '')));
      chk('sa', x.estimate, rp.est[i], nm); chk('sa', x.se, rp.se[i], nm + ' se');
    });
    chk('sa', s.overall.estimate, c.sunab.overall[0], 'overall'); chk('sa', s.overall.se, c.sunab.overall[1], 'overall se');
  });

  test('imputation + covariates ' + c.id + ': first stage, overall and per period match didimputation at 1e-6', () => {
    const b = ev.imputation(c.data, opts);
    assert.equal(b.ok, true, b.message);
    arr(c.imputation.x).forEach((v, j) => chk('imp', b.covariates[j].coefficient, v, 'first-stage ' + j));
    chk('imp', b.overall.estimate, c.imputation.overall[0], 'overall'); chk('imp', b.overall.se, c.imputation.overall[1], 'overall se');
    const rp = c.imputation.byPeriod;
    assert.equal(b.byPeriod.length, arr(rp.e).length);
    arr(rp.e).forEach((e, i) => {
      const x = b.byPeriod.find((q) => q.e === e);
      chk('imp', x.estimate, arr(rp.est)[i], 'e ' + e); chk('imp', x.se, arr(rp.se)[i], 'e ' + e + ' se');
    });
  });

  for (const p of c.pretrends) test('pretrends + covariates ' + c.id + ' leads ' + p.leads + ': leads, covariates, F and p match at 1e-6', () => {
    const r = ev.pretrends(c.data, { ...opts, leads: p.leads === 'all' ? 'all' : arr(p.leads) });
    assert.equal(r.ok, true, r.message);
    const es = arr(p.e);
    assert.deepEqual(r.leads.map((l) => l.e), [...es].sort((a, b) => a - b));
    es.forEach((e, i) => {
      const l = r.leads.find((q) => q.e === e);
      chk('pt', l.estimate, arr(p.est)[i], 'lead ' + e); chk('pt', l.se, arr(p.se)[i], 'lead ' + e + ' se');
    });
    arr(p.x.est).forEach((v, j) => { chk('pt', r.covariates[j].estimate, v, 'cov'); chk('pt', r.covariates[j].se, arr(p.x.se)[j], 'cov se'); });
    chk('pt', r.wald.stat, p.waldF, 'F'); chk('pt', r.wald.p, p.p, 'p');
    assert.equal(r.wald.df1, p.df1); assert.equal(r.wald.df2, p.df2);
  });
}

test('covariates matter: leaving them out moves the estimates (deliberate error caught)', () => {
  const c = R.cases[0];
  const { x, ...nox } = c.data;
  const s = ev.sunAbraham(nox), b = ev.imputation(nox);
  assert.ok(!close(s.overall.estimate, c.sunab.overall[0], 1e-3));
  assert.ok(!close(b.overall.estimate, c.imputation.overall[0], 1e-3));
});

test('largest relative gaps to R', () => { console.log('# covariate gaps (relative):', JSON.stringify(maxGap)); });

// Refusals: covariates collinear with the fixed effects, the cells or leads, or each other.
const base = R.cases[0].data;
const withX = (x) => ({ ...base, x });
const uid = base.id.map(Number), tt = base.t;
const treat = base.g.map((g, i) => (g > 0 && tt[i] >= g ? 1 : 0));
const refusals = [
  ['constant within units', { z: uid.map((u) => u % 7) }, /z is collinear with the unit and period effects/],
  ['function of the period', { z: tt.map((t) => t * t) }, /z is collinear with the unit and period effects/],
  ['unit plus period', { z: uid.map((u, i) => Math.sin(u) + 0.5 * tt[i]) }, /z is collinear with the unit and period effects/],
  ['constant', { z: tt.map(() => 3) }, /z is collinear with the unit and period effects: it takes a single value/],
  ['copy of another', { x1: base.x.x1, z: base.x.x1.map((v, i) => 2 * v + uid[i]) }, /z is collinear with the covariates before it/],
];
for (const [nm, x, re] of refusals) test('refused, ' + nm + ': all three estimators', () => {
  for (const f of [ev.sunAbraham, ev.imputation, ev.pretrends]) {
    const r = f(withX(x));
    assert.equal(r.ok, false, nm); assert.equal(r.reason, 'collinear-covariates'); assert.match(r.message, re);
  }
});
test('refused: treatment indicator as a covariate (cells in Sun-Abraham; no variation untreated in imputation)', () => {
  const s = ev.sunAbraham(withX({ d: treat }));
  assert.equal(s.reason, 'collinear-covariates'); assert.match(s.message, /cohort-by-period/);
  const b = ev.imputation(withX({ d: treat }));
  assert.equal(b.reason, 'collinear-covariates'); assert.match(b.message, /single value on the untreated observations/);
  const z = base.y.map((v, i) => (treat[i] ? v : 0) + Math.cos(uid[i]));   // varies only in treated cells beyond unit terms
  assert.match(ev.imputation(withX({ z })).message, /unit and period effects on the untreated observations/);
});
test('Schur check names a covariate collinear with the cells together with an earlier one', () => {
  const s = ev.sunAbraham(withX({ x1: base.x.x1, d: treat.map((v, i) => v + 0.5 * base.x.x1[i]) }));
  assert.equal(s.reason, 'collinear-covariates'); assert.match(s.message, /d is collinear with the cohort-by-period effects and the covariates before it/);
});
test('refused: a lead indicator as a covariate in the pre-trend test', () => {
  const lead = base.g.map((g, i) => (g > 0 && tt[i] - g === -3 ? 1 : 0));
  const r = ev.pretrends(withX({ l3: lead }));
  assert.equal(r.reason, 'collinear-covariates'); assert.match(r.message, /leads tested/);
});
test('refused: bad covariate values', () => {
  assert.equal(ev.sunAbraham(withX({ z: base.y.slice(1) })).reason, 'bad-covariate');
  const z = base.y.slice(); z[5] = NaN;
  assert.equal(ev.imputation(withX({ z })).reason, 'bad-covariate');
  assert.equal(ev.pretrends(withX({ z: base.y.map(String) })).reason, 'bad-covariate');
  // A bad value in a row the analysis leaves out (last cohort's periods from its start, lasttreated) is ignored.
  const gmax = Math.max(...base.g), w = base.x.x1.slice(), i0 = base.t.findIndex((t) => t >= gmax);
  w[i0] = NaN;
  const ok = ev.sunAbraham(withX({ x1: w }), { controlGroup: 'lasttreated' });
  assert.equal(ok.ok, true, ok.message);
});
test('no covariates: results unchanged by an empty x', () => {
  const { x, ...nox } = base;
  assert.deepEqual(ev.sunAbraham({ ...nox, x: {} }).overall, ev.sunAbraham(nox).overall);
  assert.deepEqual(ev.imputation({ ...nox, x: {} }).overall, ev.imputation(nox).overall);
});

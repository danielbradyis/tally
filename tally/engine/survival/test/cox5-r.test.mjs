// Part Cox-5 (NOTES-COX-2.md "Part Cox-5") against R 4.3.3, survival 3.5.8: baseline cumulative
// hazard (basehaz, centred and not), predicted curves with log, log(-log) and plain limits at two
// levels (survfit.coxph, model and robust covariance), residuals collapsed by subject
// (residuals.coxph collapse =), martingale, deviance, score, dfbeta, and concordance with its SE.
// Reference numbers: test/cox5-r.json, made by test/cox5-r.R from data simulated there (stored).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createSurvival } from '../survival.mjs';

const here = (p) => new URL(p, import.meta.url);
const R = JSON.parse(readFileSync(here('cox5-r.json'), 'utf8'));
const sv = createSurvival({ la: await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm'))), dist: await loadDist() });
// every element within abs + rel |R value|; null in R (NA) must be NaN here
const near = (label, got, want, rel = 1e-8, abs = 1e-10) => {
  const g = [got].flat(3), w = [want].flat(3);
  assert.equal(g.length, w.length, `${label}: ${g.length} values, R has ${w.length}`);
  g.forEach((v, i) => {
    if (w[i] == null) return assert.ok(Number.isNaN(v), `${label}[${i}]: got ${v}, R NA`);
    assert.ok(Number.isFinite(v) && Math.abs(v - w[i]) <= abs + rel * Math.abs(w[i]), `${label}[${i}]: got ${v}, R ${w[i]}`);
  });
};
const cols = (rows, ...keys) => Object.fromEntries(keys.map((k) => [k, rows.map((r) => r[k])]));
const T = (m) => m[0].map((_, j) => m.map((row) => row[j])); // R matrices arrive as rows

const da = cols(R.a.data, 'time', 'event', 'st', 'x1', 'x2');
const dataA = { time: da.time, event: da.event, strata: da.st, x: { x1: da.x1, x2: da.x2 } };
const db = cols(R.b.data, 'id', 'start', 'stop', 'event', 'x', 'z');
const dataB = { start: db.start, stop: db.stop, event: db.event, cluster: db.id, x: { x: db.x, z: db.z } };

for (const ties of ['efron', 'breslow']) {
  test(`set a (${ties}, 3 strata): basehaz, curves with three limit types, residuals, concordance`, () => {
    const f = sv.cox(dataA, { ties }), r = R.a[ties];
    near('coef', f.coefficients, r.coef, 1e-9);
    const b0 = sv.basehaz(f);
    near('basehaz time', b0.time, r.basehaz0.time, 0, 0); near('basehaz', b0.hazard, r.basehaz0.hazard);
    assert.deepEqual(b0.stratum, r.basehaz0.strata);
    // R's fit$means (survival 3.x): column means, but 0 for a column holding only 0 and 1
    near('R means', Object.values(sv.basehaz(f, { centered: true }).at), r.means);
    const b1 = sv.basehaz(f, { centered: true });
    near('centred basehaz', b1.hazard, r.basehaz1.hazard);
    const b1x = sv.basehaz(f, { centered: true, x: { x1: r.means[0], x2: r.means[1] } });
    near('centred basehaz at R means', b1x.hazard, r.basehaz1.hazard);
    for (const [key, interval] of [['log', 'log'], ['loglog', 'log-log'], ['plain', 'plain']]) for (const lv of [95, 90]) {
      const sf = sv.survfit(f, { x: R.a.profile[0], interval, level: lv / 100 });
      assert.equal(sf.interval, interval);
      sf.curves.forEach((c, s) => {
        const w = r.curve[`${key}_${lv}`][s], L = `${key} ${lv} stratum ${c.stratum}`;
        near(`${L} time`, c.time, w.time, 0, 0); near(`${L} cumhaz`, c.cumhaz, w.cumhaz); near(`${L} surv`, c.survival, w.surv);
        near(`${L} se`, c.se, w.se); near(`${L} lower`, c.lower, w.lower); near(`${L} upper`, c.upper, w.upper);
      });
    }
    near('martingale', sv.residuals(f), r.mart);
    near('deviance', sv.residuals(f, { type: 'deviance' }), r.dev);
    near('score residuals', sv.residuals(f, { type: 'score' }), r.scoreres);
    near('dfbeta', sv.residuals(f, { type: 'dfbeta' }), r.dfbeta);
    const c = sv.concordance(f);
    near('concordance', c.concordance, r.concordance, 1e-12); near('concordance SE', c.se, r.concordance_se, 1e-9);
  });

  test(`set b (${ties}, (start, stop], recurrent events, cluster id): robust curves, collapsed residuals`, () => {
    const f = sv.cox(dataB, { ties }), r = R.b[ties];
    near('coef', f.coefficients, r.coef, 1e-9);
    near('robust covariance', f.cluster.cov, r.robust_var); near('model covariance', f.cov, r.naive_var);
    near('basehaz', sv.basehaz(f).hazard, r.basehaz0.hazard);
    for (const [key, interval] of [['log', 'log'], ['loglog', 'log-log']]) {
      const c = sv.survfit(f, { x: R.b.profile[0], interval, variance: 'robust' }).curves[0], w = r.curve[key];
      near(`${key} time`, c.time, w.time, 0, 0); near(`${key} cumhaz`, c.cumhaz, w.cumhaz);
      near(`${key} robust se`, c.se, w.se); near(`${key} lower`, c.lower, w.lower); near(`${key} upper`, c.upper, w.upper);
      // the model covariance gives a different SE: the option is not ignored
      const m = sv.survfit(f, { x: R.b.profile[0], interval }).curves[0];
      assert.ok(m.se.some((v, k) => Math.abs(v - w.se[k]) > 1e-6), 'model SE differs from robust');
    }
    const ids = [...new Set(db.id)].sort((x, y) => x - y);
    for (const [type, key] of [['martingale', 'mart_c'], ['deviance', 'dev_c'], ['score', 'score_c'], ['dfbeta', 'dfbeta_c'], ['dfbetas', 'dfbetas_c']]) {
      const got = sv.residuals(f, { type, collapse: db.id });
      assert.deepEqual(got.labels, ids);
      if (type !== 'deviance') { near(`collapsed ${type}`, got.values, r[key]); continue; }
      // a subject with d >= 2 events: R uses d log(d - m) (NaN, or a value off by 2 d log d); Tally the
      // Poisson deviance sign(m) sqrt(-2 (m + d log((d - m) / d))), here from R's own collapsed martingale
      const d = ids.map((id) => db.id.reduce((s, v, i) => s + (v === id ? db.event[i] : 0), 0));
      assert.ok(d.some((v) => v >= 2) && d.some((v) => v <= 1));
      near('collapsed deviance, d <= 1', got.values.filter((_, k) => d[k] <= 1), r[key].filter((_, k) => d[k] <= 1));
      near('collapsed deviance, d >= 2', got.values.filter((_, k) => d[k] >= 2),
        r.mart_c.map((m, k) => Math.sign(m) * Math.sqrt(-2 * (m + d[k] * Math.log((d[k] - m) / d[k])))).filter((_, k) => d[k] >= 2));
    }
    const c = sv.concordance(f);
    near('concordance', c.concordance, r.concordance, 1e-12); near('concordance SE', c.se, r.concordance_se, 1e-9);
  });
}

const dc = cols(R.c.data, 'time', 'event', 'st', 'w', 'o', 'x', 'b');
const dataC = { time: dc.time, event: dc.event, strata: dc.st, weights: dc.w, offset: dc.o, x: { x: dc.x, b: dc.b } };
for (const ties of ['efron', 'breslow']) test(`set c (${ties}, weights, offset, strata zz b a): centred basehaz, sorted strata, NA log(-log) limits`, () => {
  const f = sv.cox(dataC, { ties }), r = R.c[ties];
  near('coef', f.coefficients, r.coef, 1e-9);
  const b1 = sv.basehaz(f, { centered: true });
  near('R means (weighted; 0/1 column at 0)', Object.values(b1.at), r.means);
  for (const [b, w] of [[sv.basehaz(f), r.basehaz0], [b1, r.basehaz1]]) {
    assert.deepEqual(b.stratum, w.strata.map((k) => ['a', 'b', 'zz'][k - 1]));
    near('basehaz time', b.time, w.time, 0, 0); near('basehaz (mean offset)', b.hazard, w.hazard);
  }
  const sf = sv.survfit(f, { x: { x: R.c.profile[0].x, b: R.c.profile[0].b }, offset: R.c.profile[0].o, interval: 'log-log' });
  assert.deepEqual(sf.curves.map((c) => c.stratum), ['a', 'b', 'zz']);
  let nan = 0;
  sf.curves.forEach((c, s) => {
    const w = r.curve[s]; nan += w.lower.filter((v) => v == null).length;
    near(`${c.stratum} cumhaz`, c.cumhaz, w.cumhaz); near(`${c.stratum} se`, c.se, w.se);
    near(`${c.stratum} lower`, c.lower, w.lower); near(`${c.stratum} upper`, c.upper, w.upper);
  });
  assert.ok(nan >= 3, 'the S = 1 rows are NA in R and NaN here');
});

test('survfit and basehaz refusals', () => {
  const f = sv.cox(dataA);
  assert.throws(() => sv.survfit(f, { x: R.a.profile[0], interval: 'arcsin' }), TypeError);
  assert.throws(() => sv.survfit(f, { x: R.a.profile[0], variance: 'robust' }), /robust variance needs/);
  assert.throws(() => sv.basehaz(f, { x: { x1: 0, x2: 0 } }), /only used with centered/);
  const ff = sv.cox({ time: [1, 2, 3, 4, 5, 6], event: [1, 1, 0, 1, 1, 0], x: { g: [0, 1, 0, 1, 1, 0] } }, { firth: true });
  assert.throws(() => sv.basehaz(ff), /basehaz: not checked for Firth/);
  assert.throws(() => sv.residuals(f, { type: 'schoenfeld', collapse: da.st }), TypeError);
  assert.throws(() => sv.residuals(f, { collapse: da.st.slice(1) }), TypeError);
});

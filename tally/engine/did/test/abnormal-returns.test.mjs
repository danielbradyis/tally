// Finance event study (catalogue 9.16) against the stored cases G9.event.mm.1, G9.event.tests.1 and G9.event.edge.1
// (docs/research/2026-11-16 R reference values/refs-glmm-surv-svy-causal.json, made by make_gssc.py: statsmodels OLS
// and NumPy, checked there against base R and estudy2).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dist, close } from './ref.mjs';
import { createAbnormalReturns } from '../abnormal-returns.mjs';
const all = JSON.parse(readFileSync(new URL('../../../docs/research/2026-11-16 R reference values/refs-glmm-surv-svy-causal.json', import.meta.url), 'utf8'));
const byId = (id) => { const c = all.cases.find((x) => x.id === id); assert.ok(c && c.status === 'ok', id); return c; };
const ar = createAbnormalReturns({ dist });
const near = (got, want, what, rel) => assert.ok(close(got, want, rel, 1e-13), `${what}: got ${got}, want ${want}`);

function runPanel(c) {
  const a = c.args[0], T = a.estimationDays, pos = a.eventDay0Position, day0 = T + pos;
  return ar.study({ market: a.market, events: a.returns.map((r, i) => ({ name: a.firms[i], firm: a.firms[i], returns: r, day0 })) },
    { estimation: [-day0, -pos - 1], event: [-pos, a.eventDays - 1 - pos], windows: c.args[1].windows });
}
test('G9.event.mm.1: alpha, beta, residual SD, abnormal and cumulative abnormal returns (statsmodels OLS, 1e-10)', () => {
  const c = byId('G9.event.mm.1'), E = c.expect, f = runPanel(c);
  assert.equal(f.ok, true); assert.equal(f.n, 20);
  f.events.forEach((e, i) => {
    near(e.alpha, E[e.name + '.alpha'], e.name + ' alpha', 1e-10); near(e.beta, E[e.name + '.beta'], e.name + ' beta', 1e-10); near(e.residSd, E[e.name + '.residSd'], e.name + ' sd', 1e-10);
    assert.equal(e.df, 248);
    for (const k of ['m10p10', 'm1p1', 'day0']) near(e.car[k], E[`${e.name}.car.${k}`], e.name + ' car ' + k, 1e-10);
    e.abnormal.forEach((v, j) => near(v, E.abnormal[i][j], `${e.name} AR ${j}`, 1e-10));
  });
});
function compareTests(w, E, pre, tag, rel, corrado = true) {
  near(w.meanCar, E[pre + 'meanCar'], tag + ' meanCar', rel);
  near(w.t.stat, E[pre + 't.stat'], tag + ' t', rel); near(w.t.p, E[pre + 't.p'], tag + ' t p', rel);
  near(w.patell.z, E[pre + 'patell.z'], tag + ' patell', rel); near(w.patell.p, E[pre + 'patell.p'], tag + ' patell p', rel);
  near(w.bmp.t, E[pre + 'bmp.t'], tag + ' bmp', rel); near(w.bmp.p, E[pre + 'bmp.p'], tag + ' bmp p', rel);
  near(w.rbar, E[pre + 'rbar'], tag + ' rbar', rel);
  assert.equal(w.pairsUsed, E[pre + 'rbar.pairsUsed']); assert.equal(w.pairsLeftOut, E[pre + 'rbar.pairsLeftOut']);
  assert.equal(w.bmpAdj.notAssessable, E[pre + 'bmpAdj.notAssessable']);
  if (E[pre + 'bmpAdj.notAssessable']) { assert.equal(w.bmpAdj.t, null); assert.equal(w.bmpAdj.p, null); assert.equal(E[pre + 'bmpAdj.t'], null); }
  else { near(w.bmpAdj.t, E[pre + 'bmpAdj.t'], tag + ' bmpAdj', rel); near(w.bmpAdj.p, E[pre + 'bmpAdj.p'], tag + ' bmpAdj p', rel); }
  if (corrado) { near(w.corrado.z, E[pre + 'corrado.z'], tag + ' corrado', rel); near(w.corrado.p, E[pre + 'corrado.p'], tag + ' corrado p', rel); }
}
test('G9.event.tests.1: t, Patell, BMP, Kolari-Pynnonen adjusted BMP and Corrado rank per window and per day (1e-8)', () => {
  const c = byId('G9.event.tests.1'), E = c.expect, f = runPanel(c);
  assert.equal(f.ok, true); assert.equal(f.sameEventDay, true); assert.deepEqual(f.warnings, ['events-share-calendar-days']);
  for (const k of ['m10p10', 'm1p1', 'day0']) compareTests(f.windows[k], E, k + '.', k, 1e-8);
  assert.equal(f.byDay.length, 21);
  f.byDay.forEach((d, j) => {
    assert.equal(d.day, j - 10);
    near(d.t.stat, E['byDay.t.stat'][j], 'day t', 1e-8); near(d.patell.z, E['byDay.patell.z'][j], 'day patell', 1e-8); near(d.bmp.t, E['byDay.bmp.t'][j], 'day bmp', 1e-8);
    near(d.bmpAdj.t, E['byDay.bmpAdj.t'][j], 'day bmpAdj', 1e-8); near(d.corrado.z, E['byDay.corrado.z'][j], 'day corrado', 1e-8);
  });
});
test('G9.event.edge.1 clustered: six events on one day, mean correlation a little below zero', () => {
  const c = byId('G9.event.edge.1'), a = c.args[0].clustered, T = a.estimationDays;
  const f = ar.study({ market: a.market, events: a.returns.map((r) => ({ returns: r, day0: T })) }, { estimation: [-T, -1], event: [0, a.eventDays - 1], windows: { w: a.window } });
  assert.equal(f.ok, true);
  compareTests(f.windows.w, c.expect, 'clustered.', 'clustered', 1e-9, false);
  assert.ok(f.windows.w.rbar < 0 && Math.abs(f.windows.w.bmpAdj.t) > Math.abs(f.windows.w.bmp.t));
});
test('G9.event.edge.1 undefined: missing estimation days omitted on request; adjusted BMP not assessable is null, never NaN', () => {
  const c = byId('G9.event.edge.1'), a = c.args[0].undefined, T = a.estimationDays, data = { market: a.market, events: a.returns.map((r) => ({ returns: r, day0: T })) };
  const o = { estimation: [-T, -1], event: [0, a.eventDays - 1], windows: { w: a.window } };
  const r = ar.study(data, o);
  assert.equal(r.ok, false); assert.equal(r.reason, 'missing-return'); assert.match(r.message, /estimation-window day/);
  const f = ar.study(data, { ...o, missingEstimation: 'omit' });
  assert.equal(f.ok, true);
  for (const e of f.events) { assert.equal(e.daysUsed, 80); assert.equal(e.df, 78); }
  compareTests(f.windows.w, c.expect, 'undefined.', 'undefined', 1e-9, false);
  assert.equal(f.windows.w.corrado, null);
  assert.ok(f.notes.some((s) => /corrado not computed/.test(s)) && f.notes.some((s) => /bmpAdj not computed/.test(s)));
  assert.ok(!JSON.stringify(f).includes('NaN'));
});
test('G9.event.edge.1 thin: Dimson, one lag and one lead', () => {
  // The stored case has the event window straight after the estimation window. Dimson here needs one day between
  // them (review round 1, polish 7), so the same estimation window is fitted and event days 1 to 4 are compared.
  const c = byId('G9.event.edge.1'), a = c.args[0].thin, E = c.expect, T = a.estimationDays;
  const data = { market: a.marketWithOneDayEachSide, events: [{ name: 'thin', firm: 'thin', returns: [null, ...a.returns, null], day0: T + 1 }] };
  const adjacent = ar.study(data, { estimation: [-T, -1], event: [0, a.eventDays - 1], model: 'dimson' });
  assert.equal(adjacent.ok, false); assert.equal(adjacent.reason, 'overlapping-windows');
  const f = ar.study(data, { estimation: [-T, -1], event: [1, a.eventDays - 1], model: 'dimson' });
  assert.equal(f.ok, true);
  const e = f.events[0];
  near(e.alpha, E['thin.alpha'], 'alpha', 1e-9); near(e.betaLag, E['thin.bLag'], 'lag', 1e-10); near(e.betaCurrent, E['thin.bCurrent'], 'current', 1e-10); near(e.betaLead, E['thin.bLead'], 'lead', 1e-10);
  near(e.beta, E['thin.slope'], 'slope', 1e-10); near(e.residSd, E['thin.residSd'], 'sd', 1e-10); assert.equal(e.df, E['thin.df']);
  assert.equal(e.abnormal.length, a.eventDays - 1);
  e.abnormal.forEach((v, j) => { near(v, E['thin.abnormal'][j + 1], 'AR', 1e-10); near(e.forecastSd[j], E['thin.forecastSd'][j + 1], 'forecast sd', 1e-10); });
  // CAR and SCAR over days 1 to 4, rebuilt from the stored abnormal returns and forecast SDs.
  const ars = E['thin.abnormal'].slice(1), fs = E['thin.forecastSd'].slice(1);
  near(e.car.event, ars.reduce((s, v) => s + v, 0), 'car', 1e-10); near(e.scar.event, ars.reduce((s, v, j) => s + v / fs[j], 0) / Math.sqrt(ars.length), 'scar', 1e-10);
  assert.equal(f.windows.event.t, null); assert.ok(f.notes.some((s) => /one event/.test(s)));
});
test('G9.event.edge.1 short: market-adjusted returns', () => {
  const c = byId('G9.event.edge.1'), a = c.args[0].short, E = c.expect, T = a.estimationDays;
  const f = ar.study({ market: a.market, events: [{ returns: a.returns, day0: T }] }, { estimation: [-T, -1], event: [0, a.eventDays - 1], model: 'marketAdjusted' });
  assert.equal(f.ok, true);
  const e = f.events[0];
  near(e.residSd, E['short.sd'], 'sd', 1e-10); assert.equal(e.df, E['short.df']); assert.equal(e.alpha, null); assert.equal(e.beta, null);
  e.abnormal.forEach((v, j) => { near(v, E['short.abnormal'][j], 'AR', 1e-10); near(e.sar[j], E['short.sar'][j], 'SAR', 1e-10); });
  near(e.car.event, E['short.car'], 'car', 1e-10); near(e.scar.event, E['short.scar'], 'scar', 1e-10);
});

// Finance event study: small hand-worked cases (abnormal-refs.json; made step by step from the papers in
// tally/docs/jobs/partly-b4-did/make_event_refs.py with statsmodels OLS and its own prediction SD), then
// invariants and refusals.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dist, close } from './ref.mjs';
import { createAbnormalReturns } from '../abnormal-returns.mjs';
const R = JSON.parse(readFileSync(new URL('./abnormal-refs.json', import.meta.url), 'utf8'));
const ar = createAbnormalReturns({ dist });
const near = (got, want, what, rel = 1e-9) => assert.ok(close(got, want, rel, 1e-12), `${what}: got ${got}, want ${want}`);
const A = R.A.input, dataA = { market: A.market, events: A.returns.map((r, i) => ({ name: 'f' + (i + 1), returns: r, day0: A.day0 })) };
const optsA = { estimation: A.estimation, event: A.event, windows: A.windows, minSharedDays: A.minSharedDays };

function across(w, e, tag) {
  near(w.meanCar, e.meanCar, tag + ' meanCar'); near(w.t.stat, e.t, tag + ' t'); near(w.t.p, e['t.p'], tag + ' t p');
  near(w.patell.z, e.patell, tag + ' patell'); near(w.patell.p, e['patell.p'], tag + ' patell p');
  near(w.bmp.t, e.bmp, tag + ' bmp'); near(w.bmp.p, e['bmp.p'], tag + ' bmp p');
  near(w.corrado.z, e.corrado, tag + ' corrado'); near(w.corrado.p, e['corrado.p'], tag + ' corrado p');
}
test('hand-worked A: three firms, one event day, a gap between the windows', () => {
  const f = ar.study(dataA, optsA), E = R.A.expect;
  assert.equal(f.ok, true);
  f.events.forEach((e, i) => {
    const x = E.firms[i];
    near(e.alpha, x.alpha, 'alpha'); near(e.beta, x.beta, 'beta'); near(e.residSd, x.residSd, 'sd'); assert.equal(e.df, x.df); assert.equal(e.daysUsed, 12);
    e.abnormal.forEach((v, j) => { near(v, x.abnormal[j], 'AR'); near(e.forecastSd[j], x.forecastSd[j], 'forecast sd'); });
    for (const k of ['all', 'day0', 'm1to0']) { near(e.car[k], E[k].car[i], 'car'); near(e.scar[k], E[k].scar[i], 'scar'); }
  });
  for (const k of ['all', 'day0', 'm1to0']) {
    const w = f.windows[k];
    across(w, E[k], k);
    near(w.rbar, E.rbar, 'rbar'); assert.equal(w.pairsUsed, 3); assert.equal(w.pairsLeftOut, 0);
    near(w.bmpAdj.t, E[k].bmpAdj, k + ' bmpAdj'); near(w.bmpAdj.p, E[k]['bmpAdj.p'], k + ' bmpAdj p'); assert.equal(w.bmpAdj.df, 2);
  }
});
test('hand-worked B: events on different days, market-adjusted, tied abnormal returns get mid-ranks', () => {
  const B = R.B.input, E = R.B.expect;
  const f = ar.study({ market: B.market, events: B.returns.map((r, i) => ({ firm: 'b' + i, returns: r, day0: B.day0[i] })) }, { estimation: B.estimation, event: B.event, windows: B.windows, model: 'marketAdjusted' });
  assert.equal(f.ok, true); assert.equal(f.sameEventDay, false); assert.deepEqual(f.warnings, []);
  assert.ok(E.tiedValues > 0);
  f.events.forEach((e, i) => { near(e.residSd, E.firms[i].residSd, 'sd'); assert.equal(e.df, 9); e.abnormal.forEach((v, j) => near(v, E.firms[i].abnormal[j], 'AR')); });
  for (const k of ['all', 'day0']) {
    across(f.windows[k], E[k], k);
    assert.deepEqual({ ...f.windows[k].bmpAdj, reason: null }, { t: null, p: null, reference: 't, n - 1 df', notAssessable: true, reason: null });
    assert.equal(f.windows[k].rbar, null);
  }
  assert.ok(f.notes.some((s) => /bmpAdj not computed: the events do not share one event day/.test(s)));
});
test('hand-worked C: Dimson regression against statsmodels OLS with three market regressors', () => {
  const C = R.C.input, E = R.C.expect;
  const f = ar.study({ market: C.market, events: [{ returns: C.returns, day0: C.day0 }] }, { estimation: C.estimation, event: C.event, model: 'dimson' });
  assert.equal(f.ok, true);
  const e = f.events[0];
  for (const k of ['alpha', 'betaLag', 'betaCurrent', 'betaLead', 'beta', 'residSd']) near(e[k], E[k], k);
  assert.equal(e.df, E.df);
  e.abnormal.forEach((v, j) => { near(v, E.abnormal[j], 'AR'); near(e.forecastSd[j], E.forecastSd[j], 'forecast sd'); });
  near(e.car.event, E.car, 'car'); near(e.scar.event, E.scar, 'scar');
});

// ---------------------------------------------------------------- invariants
test('returns that follow the market model exactly: abnormal returns are zero and nothing is standardised', () => {
  const m = A.market, ev = [[0.3, 1.2], [-0.1, 0.7], [0.05, 1.6]].map(([a0, b0], i) => ({ name: 'x' + i, returns: m.map((v) => a0 + b0 * v), day0: A.day0 }));
  const f = ar.study({ market: m, events: ev }, optsA);
  assert.equal(f.ok, true);
  f.events.forEach((e, i) => {
    near(e.alpha, [0.3, -0.1, 0.05][i], 'alpha'); near(e.beta, [1.2, 0.7, 1.6][i], 'beta');
    for (const v of e.abnormal) assert.ok(Math.abs(v) < 1e-12, 'AR ' + v);
    assert.equal(e.residSd, 0); assert.equal(e.sar, null); assert.equal(e.scar.all, null);
  });
  for (const w of Object.values(f.windows)) { assert.ok(Math.abs(w.meanCar) < 1e-12); assert.equal(w.t, null); assert.equal(w.patell, null); assert.equal(w.bmp, null); assert.equal(w.bmpAdj.t, null); }
  assert.ok(f.notes.some((s) => /no-residual-variation/.test(s)));
  assert.ok(!JSON.stringify(f).includes('NaN') && !JSON.stringify(f).includes('Infinity'));
  // Market-adjusted with returns equal to the market: the same.
  const g = ar.study({ market: m, events: [{ returns: m, day0: A.day0 }, { returns: m, day0: A.day0 }] }, { ...optsA, model: 'marketAdjusted' });
  assert.equal(g.ok, true);
  for (const e of g.events) { assert.ok(e.abnormal.every((v) => v === 0)); assert.equal(e.sar, null); }
  assert.equal(g.windows.all.t, null);
});
test('an effect added on event-window days moves abnormal returns by exactly that much and nothing else', () => {
  const f = ar.study(dataA, optsA);
  const g = ar.study({ market: A.market, events: dataA.events.map((e) => ({ ...e, returns: e.returns.map((v, t) => (t === A.day0 ? v + 0.75 : v)) })) }, optsA);
  f.events.forEach((e, i) => {
    near(g.events[i].alpha, e.alpha, 'alpha'); near(g.events[i].beta, e.beta, 'beta'); near(g.events[i].residSd, e.residSd, 'sd');
    e.abnormal.forEach((v, j) => near(g.events[i].abnormal[j], v + (j === 1 ? 0.75 : 0), 'AR'));
  });
  near(g.windows.all.meanCar, f.windows.all.meanCar + 0.75, 'mean CAR'); near(g.windows.m1to0.meanCar, f.windows.m1to0.meanCar + 0.75, 'mean CAR');
  near(g.windows.all.sdCar, f.windows.all.sdCar, 'sd CAR');
});
test('units, calendar shift and event order do not change the tests', () => {
  const f = ar.study(dataA, optsA);
  const scaled = ar.study({ market: A.market.map((v) => v / 100), events: dataA.events.map((e) => ({ ...e, returns: e.returns.map((v) => v / 100) })) }, optsA);
  const shifted = ar.study({ market: [0.4, -0.2, 0.1, ...A.market], events: dataA.events.map((e) => ({ ...e, returns: [null, 9, null, ...e.returns], day0: e.day0 + 3 })) }, optsA);
  const flipped = ar.study({ market: A.market, events: [...dataA.events].reverse() }, optsA);
  for (const [g, tag] of [[scaled, 'scaled'], [shifted, 'shifted'], [flipped, 'reversed']]) {
    assert.equal(g.ok, true, tag);
    for (const k of ['all', 'day0', 'm1to0']) {
      const a = f.windows[k], b = g.windows[k];
      near(b.t.stat, a.t.stat, tag + ' t', 1e-8); near(b.patell.z, a.patell.z, tag + ' patell', 1e-8); near(b.bmp.t, a.bmp.t, tag + ' bmp', 1e-8);
      near(b.bmpAdj.t, a.bmpAdj.t, tag + ' bmpAdj', 1e-8); near(b.corrado.z, a.corrado.z, tag + ' corrado', 1e-8); near(b.rbar, a.rbar, tag + ' rbar', 1e-8);
    }
  }
  near(scaled.events[0].abnormal[1] * 100, f.events[0].abnormal[1], 'AR in other units', 1e-8); near(scaled.events[0].beta, f.events[0].beta, 'beta', 1e-8);
});
test('windows add up; one-day windows equal the by-day rows; the input is not changed', () => {
  const copy = JSON.stringify(dataA), f = ar.study(dataA, { ...optsA, windows: { all: [-1, 1], a: [-1, -1], b: [0, 0], c: [1, 1] } });
  assert.equal(JSON.stringify(dataA), copy);
  for (const e of f.events) near(e.car.all, e.car.a + e.car.b + e.car.c, 'car sum');
  near(f.windows.all.meanCar, f.windows.a.meanCar + f.windows.b.meanCar + f.windows.c.meanCar, 'mean car sum');
  near(f.byDay[2].cumulativeMeanAbnormal, f.windows.all.meanCar, 'cumulative');
  ['a', 'b', 'c'].forEach((k, j) => {
    assert.equal(f.byDay[j].day, j - 1);
    near(f.byDay[j].meanAbnormal, f.windows[k].meanCar, 'day mean'); near(f.byDay[j].t.stat, f.windows[k].t.stat, 'day t'); near(f.byDay[j].patell.z, f.windows[k].patell.z, 'day patell');
    near(f.byDay[j].bmp.t, f.windows[k].bmp.t, 'day bmp'); near(f.byDay[j].corrado.z, f.windows[k].corrado.z, 'day corrado');
  });
  const d = ar.study(dataA, { estimation: A.estimation, event: A.event, minSharedDays: 10 });
  assert.deepEqual(Object.keys(d.windows), ['event']); near(d.windows.event.meanCar, f.windows.all.meanCar, 'default window');
});
test('a per-event market series replaces the shared one for that event only', () => {
  const other = A.market.map((v, t) => v + 0.3 * Math.sin(t));
  const f = ar.study(dataA, optsA), g = ar.study({ market: A.market, events: dataA.events.map((e, i) => (i === 1 ? { ...e, market: other } : e)) }, optsA);
  const solo = ar.study({ market: other, events: [dataA.events[1]] }, optsA);
  near(g.events[0].beta, f.events[0].beta, 'unchanged'); near(g.events[1].beta, solo.events[0].beta, 'own index'); assert.notEqual(g.events[1].beta, f.events[1].beta);
});
test('pairs sharing too few estimation days are left out of the mean correlation', () => {
  const f = ar.study(dataA, { ...optsA, minSharedDays: 13 });
  assert.equal(f.windows.all.pairsUsed, 0); assert.equal(f.windows.all.pairsLeftOut, 3); assert.equal(f.windows.all.rbar, null);
  assert.equal(f.windows.all.bmpAdj.notAssessable, true); assert.equal(f.windows.all.bmpAdj.t, null);
  assert.ok(f.windows.all.bmp.t !== null);
});

// ---------------------------------------------------------------- bad input
const bad = (data, opts, reason, re) => { const f = ar.study(data, opts); assert.equal(f.ok, false, 'should refuse: ' + reason); assert.equal(f.reason, reason, f.message); if (re) assert.match(f.message, re); };
const withR = (i, t, v) => ({ market: A.market, events: dataA.events.map((e, j) => (j === i ? { ...e, returns: e.returns.map((x, s) => (s === t ? v : x)) } : e)) });
test('overlapping windows are refused', () => {
  bad(dataA, { ...optsA, estimation: [-14, -1] }, 'overlapping-windows', /overlaps the event window/);
  bad(dataA, { ...optsA, estimation: [-14, 0], windows: undefined }, 'overlapping-windows');
  bad(dataA, { estimation: [-5, 1], event: [-10, 0] }, 'overlapping-windows');
  bad(dataA, { estimation: [2, 3], event: [-1, 1] }, 'overlapping-windows', /after the event window/);
});
test('missing returns are refused; in the estimation window they may be omitted on request', () => {
  bad(withR(1, A.day0, null), optsA, 'missing-return', /Event 2 \(f2\).*event-window day 0/);
  bad(withR(1, A.day0 + 1, NaN), { ...optsA, missingEstimation: 'omit' }, 'missing-return', /event-window day 1/);
  bad(withR(0, 5, null), optsA, 'missing-return', /estimation-window day -11/);
  bad(withR(0, 5, '0.4'), optsA, 'missing-return');
  bad({ market: A.market.map((v, t) => (t === 6 ? null : v)), events: dataA.events }, optsA, 'missing-return', /estimation-window day -10/);
  bad({ market: A.market.map((v, t) => (t === A.day0 ? undefined : v)), events: dataA.events }, optsA, 'missing-return', /event-window day 0/);
  const f = ar.study(withR(0, 5, null), { ...optsA, missingEstimation: 'omit' });
  assert.equal(f.ok, true); assert.equal(f.events[0].daysUsed, 11); assert.equal(f.events[0].df, 9); assert.equal(f.events[1].daysUsed, 12);
  assert.equal(f.windows.all.corrado, null); assert.equal(f.windows.all.pairsUsed, 3);   // 11 shared days, 10 needed
  // Dimson: a missing market return also removes the day before and the day after.
  const C = R.C.input, g = ar.study({ market: C.market.map((v, t) => (t === 10 ? null : v)), events: [{ returns: C.returns, day0: C.day0 }] }, { estimation: C.estimation, event: C.event, model: 'dimson', missingEstimation: 'omit' });
  assert.equal(g.ok, true); assert.equal(g.events[0].daysUsed, 17);
});
test('refusals: windows outside the data, too few days, a constant market, bad windows, options and shapes', () => {
  bad({ market: A.market, events: [{ returns: A.returns[0], day0: 13 }] }, optsA, 'window-outside-data');
  bad({ market: A.market, events: [{ returns: A.returns[0], day0: 19 }] }, optsA, 'window-outside-data');
  bad({ market: A.market, events: [{ returns: A.returns[0], day0: 14 }] }, { ...optsA, model: 'dimson' }, 'window-outside-data');
  bad(dataA, { ...optsA, estimation: [-6, -3] }, 'too-few-estimation-days');
  bad(dataA, { ...optsA, estimation: [-8, -3], model: 'dimson' }, 'too-few-estimation-days');
  bad({ market: A.market, events: [{ returns: A.returns[0].map((v, t) => (t >= 2 && t <= 10 ? null : v)), day0: A.day0 }] }, { ...optsA, missingEstimation: 'omit' }, 'too-few-estimation-days', /only 3 estimation days/);
  bad({ market: A.market.map((v, t) => (t < 14 ? 0.2 : v)), events: dataA.events }, optsA, 'market-constant');
  bad({ market: A.market.map((v, t) => (t < 16 ? (t % 2 ? 0.2 : -0.1) : v)), events: [dataA.events[0]] }, { ...optsA, estimation: [-14, -3], model: 'dimson' }, 'market-constant', /repeat each other/);
  bad(dataA, { ...optsA, windows: { w: [-2, 1] } }, 'bad-window'); bad(dataA, { ...optsA, windows: { w: [1, 0] } }, 'bad-window'); bad(dataA, { ...optsA, windows: {} }, 'bad-window');
  bad(dataA, { ...optsA, estimation: [-14.5, -3] }, 'bad-window'); bad(dataA, { event: [-1, 1] }, 'bad-window'); bad(dataA, { ...optsA, event: [1, -1] }, 'bad-window');
  bad(dataA, { ...optsA, model: 'capm' }, 'bad-option'); bad(dataA, { ...optsA, missingEstimation: 'drop' }, 'bad-option'); bad(dataA, { ...optsA, minSharedDays: 1 }, 'bad-option');
  bad(null, optsA, 'bad-input'); bad({ market: A.market, events: [] }, optsA, 'bad-input'); bad({ events: dataA.events }, optsA, 'bad-input');
  bad({ market: A.market.slice(1), events: dataA.events }, optsA, 'bad-input', /same calendar/);
  bad({ market: A.market, events: [{ returns: A.returns[0], day0: 16.5 }] }, optsA, 'bad-input'); bad({ market: A.market, events: [{ returns: A.returns[0] }] }, optsA, 'bad-input');
});
test('one event: its abnormal returns are given, tests across events are null with the reason', () => {
  const f = ar.study({ market: A.market, events: [dataA.events[0]] }, optsA);
  assert.equal(f.ok, true); near(f.events[0].car.all, R.A.expect.all.car[0], 'car');
  const w = f.windows.all;
  assert.equal(w.t, null); assert.equal(w.patell, null); assert.equal(w.bmp, null); assert.equal(w.corrado, null); assert.equal(w.bmpAdj.notAssessable, true);
  assert.ok(f.notes.some((s) => /one event/.test(s)));
});
test('events with identical cumulative abnormal returns: the t test has no spread and is null, not infinite', () => {
  const f = ar.study({ market: A.market, events: [dataA.events[0], { ...dataA.events[0], name: 'copy' }] }, optsA);
  assert.equal(f.ok, true); assert.equal(f.windows.all.t, null); assert.equal(f.windows.all.bmp, null);
  assert.ok(!JSON.stringify(f).includes('NaN') && !JSON.stringify(f).includes('Infinity'));
});
test('createAbnormalReturns needs the distributions adapter', () => { assert.throws(() => createAbnormalReturns({}), /distributions/); });

// ---------------------------------------------------------------- review round 1 (REVIEW.md, finding 1; polish 6 and 7)
const firmA = { market: A.market, events: dataA.events.map((e) => ({ ...e, firm: e.name })) };
test('review 1: the same firm and event day twice is refused (the reviewer case: every firm twice)', () => {
  bad({ market: A.market, events: [...firmA.events, ...firmA.events] }, optsA, 'repeated-event', /f1.*events 1 and 4/);
  // The per-event market route is checked the same way.
  bad({ market: A.market, events: [firmA.events[0], { ...firmA.events[0], market: A.market.map((v) => v + 0.1) }] }, optsA, 'repeated-event');
});
test('review 1: two events of one firm whose windows overlap are refused; far enough apart they are accepted', () => {
  const B = R.B.input, o = { estimation: [-6, -3], event: [-1, 2], model: 'marketAdjusted' };
  const two = (d1, d2) => ({ market: B.market, events: [{ firm: 'x', returns: B.returns[0], day0: d1 }, { firm: 'x', returns: B.returns[0], day0: d2 }, { firm: 'y', returns: B.returns[1], day0: d1 }] });
  bad(two(14, 22), o, 'overlapping-events', /x.*events 1 and 2/);       // 8 days apart: the first event window ends inside the second's windows
  bad(two(22, 14), o, 'overlapping-events');
  const f = ar.study(two(10, 30), o);
  assert.equal(f.ok, true); assert.ok(!f.warnings.includes('units-not-checked')); assert.match(f.conventions.units, /checked/);
});
test('review 1: without firm ids the result says the units were not checked', () => {
  const f = ar.study(dataA, optsA), g = ar.study(firmA, optsA);
  assert.ok(f.warnings.includes('units-not-checked')); assert.match(f.conventions.units, /no firm/i);
  assert.deepEqual(g.warnings, ['events-share-calendar-days']);
  const some = ar.study({ market: A.market, events: firmA.events.map((e, i) => (i === 0 ? { ...e, firm: undefined } : e)) }, optsA);
  assert.ok(some.warnings.includes('units-not-checked'));
  bad({ market: A.market, events: [firmA.events[0], firmA.events[1], { ...firmA.events[1], firm: 'f2', name: 'again', day0: A.day0 }, { ...dataA.events[2] }] }, optsA, 'repeated-event');
});
test('polish 6: each test names its reference distribution', () => {
  const w = ar.study(firmA, optsA).windows.all;
  assert.equal(w.t.reference, 't, n - 1 df'); assert.equal(w.bmp.reference, 't, n - 1 df'); assert.equal(w.bmpAdj.reference, 't, n - 1 df');
  assert.equal(w.patell.reference, 'normal'); assert.equal(w.corrado.reference, 'normal');
  assert.equal(w.bmp.df, 2);
});
test('polish 7: Dimson needs one day between the estimation and event windows', () => {
  const C = R.C.input, d = { market: C.market, events: [{ firm: 'c', returns: C.returns, day0: C.day0 }] };
  bad(d, { estimation: [-22, -2], event: [-1, 1], model: 'dimson' }, 'overlapping-windows', /one day between/);
  assert.equal(ar.study(d, { estimation: [-22, -3], event: [-1, 1], model: 'dimson' }).ok, true);
  assert.equal(ar.study(d, { estimation: [-22, -2], event: [-1, 1] }).ok, true);   // the plain market model may be adjacent
});

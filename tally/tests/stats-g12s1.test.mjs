// Job stats-g12-s1 (11 Dec 2026): result screens for rows 12.6 (logrank-trend), 12.7 (weighted-logrank), 12.8 (life_table) and 12.9 (parametric-survival) of
// docs/STATS-PROGRESS.md, node part: the hand-over and the engine adapter's run of each test held against the engine called directly on the same input (the
// engine's own tests hold the numbers against R survival, survMisc and the textbook life table); the event, the order of the groups, the weighting, the width,
// the distribution and the share are the user's, never defaulted; zero or negative times, rows that share a unit, a marked group column and no events are refused
// in words; the list, the chooser, the refusal words and the picks whitelist (with the three hyphenated ids) wired. The decisions: docs/jobs/g12-s1/DECISIONS.md.
// Run from tally/: node --test tests/stats-g12s1.test.mjs (written in phase 1 and not yet run). MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
const require = createRequire(import.meta.url);
const H = require('../source/web/handover.js');
const Reg = require('../source/web/families/registry.js');
require('../source/web/families/survivaltests.js');
const E = require('../source/web/engine-adapter.js');
const L = require('../source/web/test-list.js');
const C = require('../source/web/test-chooser.js');
const A = await load();
const tr = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? String(v[k]) : m));
const plain = v => JSON.parse(JSON.stringify(v));
const IDS = ['logrank-trend', 'weighted-logrank', 'life_table', 'parametric-survival'];
const LONG = { layout: 'long', differs: 'given', together: false };
const ids = n => Array.from({ length: n }, (_, i) => 'S' + String(i + 1).padStart(3, '0'));
const build = (s, chosen = {}) => H.build({ cols: s.cols, labels: { cols: s.roles, sheet: s.sheet }, chosen: Object.assign({ id: s.id, factors: 'one', k: 0 }, s.picks || {}, chosen), options: { order: s.groups === false ? [] : G }, engine: A });
const run = async b => { assert.equal(b.ok, true, b.reason + ' ' + JSON.stringify(b.detail || '')); const r = await E.run(A, b); assert.equal(r.ok, true, r.reason); assert.equal(r.primary.result.ok, true, r.primary.result.reason); return plain(r); };
const said = (b, re) => { assert.equal(b.ok, false); const w = E.stopWords(b, tr, { one: 'subject', many: 'subjects' }); assert.ok(/^No (test|model) was run|^No (test|model) was fitted/.test(w) && !/_|undefined/.test(w), w); assert.match(w, re); };

/* ---- sheets: three dose groups of 8 units, times in days, events as yes or no ---- */
const G = ['Low', 'Mid', 'High'];
const T = [12, 15, 20, 22, 30, 31, 40, 45, 8, 10, 14, 18, 21, 25, 33, 36, 4, 6, 9, 11, 13, 17, 19, 28];
const EV = ['yes', 'no', 'yes', 'yes', 'no', 'yes', 'yes', 'no', 'yes', 'yes', 'no', 'yes', 'yes', 'yes', 'no', 'yes', 'yes', 'yes', 'yes', 'no', 'yes', 'yes', 'yes', 'yes'];
const grp = T.map((_, i) => G[Math.floor(i / 8)]);
function sheet(id, picks, { groups = true, time = T, event = EV, repeat = false, group = grp } = {}) {
  const u = ids(time.length); if (repeat) u[1] = u[0];
  const cols = [{ name: 'Animal', cells: u }].concat(groups ? [{ name: 'Dose', cells: group }] : [], [{ name: 'Time (days)', cells: time.map(String) }, { name: 'Died', cells: event }]);
  const roles = [{ role: 'id' }].concat(groups ? [{ role: 'given' }] : [], [{ role: 'measure', sort: 'time' }, { role: 'event' }]);
  return { id, cols, roles, sheet: Object.assign({}, LONG), picks };
}
const TREND = { trendOrder: G }, WEIGHT = w => ({ survWeight: w }), WIDTH = { lifeWidth: 10 }, FIT = { survFamily: 'weibull', survShare: '0.1' };

test('12.6 logrank-trend: the order is the user\'s; the page path equals the engine; n and events per group kept; the plain log-rank weights', async () => {
  const b = build(sheet('logrank-trend', TREND)), r = await run(b), q = r.primary.result;
  assert.deepEqual(q, plain(A['logrank-trend'](b.input, b.options)), 'the page path equals the engine'); assert.deepEqual(b.options.order, G); assert.equal(b.options.weights, 'logrank');
  assert.deepEqual(b.unit.design.counts.map(c => [c.group, c.n, c.events]), [['Low', 8, 5], ['Mid', 8, 6], ['High', 8, 7]]); assert.equal(b.unit.n, 24);
  assert.ok(r.primary.km === null || r.primary.km.ok, 'the curves come from the Kaplan-Meier door');
  const rev = await run(build(sheet('logrank-trend', { trendOrder: G.slice().reverse() }))); assert.ok(Math.abs(rev.primary.result.z + q.z) < 1e-9, 'the reverse order flips the sign of z');
});
test('12.6 logrank-trend: no order, an order that is not the groups, and numeric labels without an order are refused; never alphabetical', () => {
  said(build(sheet('logrank-trend', {})), /order of the groups/);
  said(build(sheet('logrank-trend', { trendOrder: ['Low', 'Mid'] })), /every group once/);
  said(build(sheet('logrank-trend', { trendOrder: ['Low', 'Low', 'High'] })), /every group once/);
  said(build(sheet('logrank-trend', { trendOrder: ['Low', '', 'High'] })), /order of the groups/);
  const nums = grp.map(g => ({ Low: '1', Mid: '2', High: '3' }[g]));
  said(build(sheet('logrank-trend', {}, { group: nums })), /order of the groups/);
});
test('12.7 weighted-logrank: each of the three weightings equals the engine and the statistic differs between them; none chosen is refused', async () => {
  const seen = new Set();
  for (const w of ['gehan-breslow', 'tarone-ware', 'peto-prentice']) {
    const b = build(sheet('weighted-logrank', WEIGHT(w))), r = await run(b);
    assert.deepEqual(r.primary.result, plain(A['weighted-logrank'](b.input, b.options)), w); assert.equal(b.options.weights, w); assert.equal(r.primary.result.weights, w); seen.add(r.primary.result.statistic.toFixed(6));
  }
  assert.equal(seen.size, 3, 'the weightings give different statistics on these data');
  said(build(sheet('weighted-logrank', {})), /choose the weighting/);
  said(build(sheet('weighted-logrank', { survWeight: 'fleming-harrington' })), /choose the weighting/);
});
test('12.8 life_table: the breaks are 0, w, 2w ... up to the longest time; the page path equals the engine; width missing or too wide or too narrow refused in words', async () => {
  const b = build(sheet('life_table', WIDTH, { groups: false })), r = await run(b), q = r.primary.result;
  assert.deepEqual(b.input.breaks, [0, 10, 20, 30, 40]); assert.deepEqual(q, plain(A.life_table(b.input, b.options))); assert.equal(q.n, 24); assert.equal(b.unit.design.events, 18);
  said(build(sheet('life_table', {}, { groups: false })), /width of each interval/);
  said(build(sheet('life_table', { lifeWidth: 100 }, { groups: false })), /only one interval/);
  said(build(sheet('life_table', { lifeWidth: 0.1 }, { groups: false })), /more than 100 intervals/);
  said(build(sheet('life_table', { lifeWidth: -5 }, { groups: false })), /width of each interval/);
});
test('12.9 parametric-survival: the distribution and the share are the user\'s; the fit equals the engine; the quantile and the curve come from the engine; no events refused', async () => {
  const b = build(sheet('parametric-survival', FIT, { groups: false })), r = await run(b), x = r.primary;
  assert.equal(b.options.share, '0.1'); const o = { time: 'time', event: 'event', terms: [], family: 'weibull' };
  assert.deepEqual(x.result, plain(A['parametric-survival'](b.input, o)), 'the fit equals the engine');
  assert.deepEqual(x.quantile, plain(A['parametric-survival-quantile'](b.input, Object.assign({ p: 0.1 }, o))), 'the quantile equals the engine'); assert.ok(x.curve.length >= 9 && x.curve.every(q => Number.isFinite(q.t)));
  assert.equal(x.positions, null, 'censored data: no plot positions');
  const all = await run(build(sheet('parametric-survival', FIT, { groups: false, event: EV.map(() => 'yes') }))); assert.equal(all.primary.positions.ok, true, 'complete data: the positions of the engine');
  said(build(sheet('parametric-survival', {}, { groups: false })), /choose the distribution/);
  said(build(sheet('parametric-survival', { survFamily: 'weibull' }, { groups: false })), /choose the share/);
  said(build(sheet('parametric-survival', { survFamily: 'gamma', survShare: '0.1' }, { groups: false })), /choose the distribution/);
  said(build(sheet('parametric-survival', FIT, { groups: false, event: EV.map(() => 'no') })), /no .* had the event/);
});
test('the four tests: a negative time, an event that is not yes or no, rows sharing a unit and a marked group column are refused in words; a time of zero is allowed except for the parametric model', async () => {
  for (const [id, pk, g] of [['logrank-trend', TREND, true], ['weighted-logrank', WEIGHT('tarone-ware'), true], ['life_table', WIDTH, false], ['parametric-survival', FIT, false]]) {
    const t0 = T.slice(), tn = T.slice(); t0[3] = 0; tn[3] = -2;
    said(build(sheet(id, pk, { groups: g, time: tn })), id === 'parametric-survival' ? /above zero/ : /zero or above/);
    if (id === 'parametric-survival') said(build(sheet(id, pk, { groups: g, time: t0 })), /above zero/);
    else { const b = build(sheet(id, pk, { groups: g, time: t0 })); await run(b); }
    said(build(sheet(id, pk, { groups: g, repeat: true })), /more than one row/);
    const ev = EV.slice(); ev[0] = 'died'; assert.equal(build(sheet(id, pk, { groups: g, event: ev })).ok, false, id + ' event not yes or no');
  }
  said(build(sheet('life_table', WIDTH)), /group column/); said(build(sheet('parametric-survival', FIT)), /group column/);
});
test('parametric-survival with censored times: the observed points come from the engine life table (no single-sample Kaplan-Meier door); the quantile below the shortest and above the longest time is kept for the caution', async () => {
  const b = build(sheet('parametric-survival', FIT, { groups: false })), r = await run(b);
  assert.ok(r.primary.actuarial && r.primary.actuarial.ok, 'actuarial points'); assert.equal(r.primary.km, undefined);
  assert.equal(b.unit.design.minTime, 4); assert.equal(b.unit.design.maxTime, 45);
});

/* ---- references written from the papers (docs/jobs/g12-s1/make_refs_g12s1.py: numpy, scipy), engine answers saved before the references were run ---- */
const json = f => JSON.parse(readFileSync(new URL('../docs/jobs/g12-s1/' + f, import.meta.url), 'utf8'));
const RF = json('refs-g12s1.json'), IN = json('inputs-g12s1.json');
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} against ${want}`);
const ref = (id, picks, data, extra = {}) => sheet(id, picks, Object.assign({ time: data.time, event: data.event.map(e => (e ? 'yes' : 'no')), group: data.group }, extra));
test('references: the trend z and P, each weighting (also for two groups) and the life table by the page path match the independent references to 1e-6', async () => {
  const d = IN.three, tt = await run(build(ref('logrank-trend', { trendOrder: IN.orders.three }, d))); near(tt.primary.result.z, RF.trend.z, 1e-6, 'z'); near(tt.primary.result.p, RF.trend.p, 1e-6, 'trend p');
  for (const w of ['gehan-breslow', 'tarone-ware', 'peto-prentice']) { const r = await run(build(ref('weighted-logrank', WEIGHT(w), d))); near(r.primary.result.statistic, RF.weighted[w].statistic, 1e-6, w); near(r.primary.result.p, RF.weighted[w].p, 1e-6, w + ' p'); }
  const idx = d.group.map((g, i) => i).filter(i => d.group[i] !== 'Mid'), two = { time: idx.map(i => d.time[i]), event: idx.map(i => d.event[i]), group: idx.map(i => d.group[i]) };
  const rr = await E.run(A, H.build({ cols: sheet('weighted-logrank', WEIGHT('peto-prentice'), { time: two.time, event: two.event.map(e => (e ? 'yes' : 'no')), group: two.group }).cols, labels: { cols: sheet('x', {}).roles, sheet: LONG }, chosen: { id: 'weighted-logrank', factors: 'one', k: 0, survWeight: 'peto-prentice' }, options: { order: ['Low', 'High'] }, engine: A }));
  near(rr.primary.result.statistic, RF.twoGroup['peto-prentice'].statistic, 1e-6, 'two groups');
  for (const w of IN.lifeWidths) { const r = await run(build(ref('life_table', { lifeWidth: w }, d, { groups: false }))), rows = RF.life[String(w)].rows; r.primary.result.intervals.forEach((x, j) => { near(x.cumulativeSurvival, rows[j].S, 1e-9, 'S ' + j); near(x.se, rows[j].se, 1e-9, 'se ' + j); }); }
});
test('references: the parametric fits, the quantiles with their likelihood-ratio limits and the plot positions match the independent references', async () => {
  const c = IN.censored;
  for (const f of IN.families) for (const p of IN.shares) {
    const r = await run(build(ref('parametric-survival', { survFamily: f, survShare: String(p) }, { time: c.time, event: c.event }, { groups: false }))), x = r.primary, q = RF.parametric[f].quantiles[String(p)];
    near(x.result.scale.value, RF.parametric[f].sigma, 1e-5, f + ' sigma'); near(x.result.logLik, RF.parametric[f].logLik, 1e-7, f + ' logLik');
    near(x.quantile.estimate, q.estimate, 1e-5, f + ' ' + p); near(x.quantile.lr.lower, q.lower, 1e-4, f + ' lower'); near(x.quantile.lr.upper, q.upper, 1e-4, f + ' upper');
  }
  const r = await run(build(ref('parametric-survival', FIT, { time: IN.complete, event: IN.complete.map(() => 1) }, { groups: false })));
  r.primary.positions.points.forEach((q, i) => near(q.position, RF.positions[i], 1e-12, 'position ' + i));
});

/* ---- wiring ---- */
test('the four tests: registered, chosen from the list only, in the chooser and the tester ids, with list words', () => {
  require('../tools/session-tester/choice.js'); const TC = globalThis.TrialChoice;
  for (const id of IDS) {
    assert.ok(Reg.of(id), id); assert.equal(Reg.of(id).listOnly, true, id + ' listOnly'); assert.ok(C.BUILT.has(id), id + ' chooser'); assert.ok(TC.BUILT.has(id), id + ' tester');
    assert.ok(L.ORDER.includes(id), id + ' order'); assert.equal(L.WORDS[id].length, 3);
  }
});
test('every new refusal code has its own words, once in REASON_WORDS', () => {
  const src = readFileSync(new URL('../source/web/engine-adapter.js', import.meta.url), 'utf8');
  const codes = ['sv_groups_marked', 'sv_rows_share_units', 'sv_no_rows', 'sv_time_not_positive', 'sv_time_negative', 'sv_no_events', 'sv_one_group', 'sv_too_many_groups', 'sv_order_missing', 'sv_order_not_the_groups', 'sv_weight_missing', 'sv_width_missing',
    'sv_width_too_wide', 'sv_too_many_intervals', 'sv_family_missing', 'sv_share_missing', 'sv_group_never_at_risk', 'sv_not_computable', 'sv_too_few_rows', 'sv_too_few_events', 'sv_times_all_equal', 'sv_not_converged'];
  for (const c of codes) {
    assert.equal((src.match(new RegExp('^\\s*' + c + ': ', 'gm')) || []).length, 1, c + ' once');
    const w = E.reasonSentence(c, tr, { one: 'subject', many: 'subjects' }); assert.match(w, /^No (test|model) was /, c); assert.doesNotMatch(w, /_|\{|undefined/, c);
  }
});
test('picks whitelist (project.js cleanPicks): the order, weighting, width, distribution and share kept; the three hyphenated ids keep picks, other hyphenated ids none', () => {
  const src = readFileSync(new URL('../source/web/project.js', import.meta.url), 'utf8'), from = src.indexOf('  const PICK_BAD'), to = src.indexOf('  function cleanFigures');
  const clean = vm.runInNewContext(`const isRec = v => v !== null && typeof v === 'object' && !Array.isArray(v);\n${src.slice(from, to)}\ncleanPicks`);
  assert.deepEqual(plain(clean({ 'logrank-trend': { trendOrder: ['Low', 'Mid', 'High'], extra: 1 } })), { 'logrank-trend': { trendOrder: ['Low', 'Mid', 'High'] } });
  assert.deepEqual(plain(clean({ 'logrank-trend': { trendOrder: ['Low', '', 'High'] } })), { 'logrank-trend': { trendOrder: ['Low', '', 'High'] } });
  assert.deepEqual(plain(clean({ 'weighted-logrank': { survWeight: 'tarone-ware' } })), { 'weighted-logrank': { survWeight: 'tarone-ware' } });
  assert.deepEqual(plain(clean({ life_table: { lifeWidth: 7 } })), { life_table: { lifeWidth: 7 } });
  assert.deepEqual(plain(clean({ 'parametric-survival': { survFamily: 'lognormal', survShare: '0.5' } })), { 'parametric-survival': { survFamily: 'lognormal', survShare: '0.5' } });
  assert.equal(clean({ 'logrank-trend-x': { trendOrder: ['a'] } }), null); assert.equal(clean({ 'paired-proportion': { trendOrder: ['a'] } }), null);
  assert.equal(clean({ 'logrank-trend': { trendOrder: 'Low' } }), null); assert.equal(clean({ 'logrank-trend': { trendOrder: Array.from({ length: 31 }, (_, i) => 'g' + i) } }), null); assert.equal(clean({ 'logrank-trend': { trendOrder: ['x'.repeat(201)] } }), null); assert.deepEqual(plain(clean({ 'logrank-trend': { trendOrder: ['x'.repeat(200)] } })), { 'logrank-trend': { trendOrder: ['x'.repeat(200)] } });
  assert.equal(clean({ 'weighted-logrank': { survWeight: 'logrank' } }), null); assert.equal(clean({ life_table: { lifeWidth: 0 } }), null); assert.equal(clean({ life_table: { lifeWidth: -1 } }), null);
  assert.equal(clean({ life_table: { lifeWidth: '7' } }), null); assert.equal(clean({ 'parametric-survival': { survFamily: 'gamma' } }), null); assert.equal(clean({ 'parametric-survival': { survShare: '0.9' } }), null);
});
test('the adapter keeps the page path: the family fits only its own input shape', () => {
  const g = { time: [1], event: [1], group: ['a'] };
  assert.equal(Reg.of('logrank-trend').fits('logrank-trend', g), null); assert.equal(Reg.of('logrank-trend').fits('logrank-trend', { time: [1], event: [1] }), 'test_not_in_adapter');
  assert.equal(Reg.of('life_table').fits('life_table', { time: [1], event: [1], breaks: [0] }), null); assert.equal(Reg.of('life_table').fits('life_table', { time: [1], event: [1] }), 'test_not_in_adapter');
  assert.equal(Reg.of('parametric-survival').fits('parametric-survival', { time: [1], event: [1] }), null); assert.equal(Reg.of('parametric-survival').fits('parametric-survival', { time: [1] }), 'test_not_in_adapter');
});

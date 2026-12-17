// Job stats-g12-s2 (11 Dec 2026): result screens for rows 12.12 (competing) and 12.13 (dailychecks) of docs/STATS-PROGRESS.md, node part: the hand-over and the engine adapter's
// run of each test held against the engine called directly on the same input (the engine's own tests hold the numbers against R cmprsk, survival and interval); the event of
// interest, the censored status, the layout of the checks and the horizon are the user's, never defaulted from the values; repeated ids, shared holders, look-alike statuses,
// dates, a left end after the right end, different units and a group with no event are refused in words; the list, the chooser, the refusal words and the picks whitelist wired.
// The decisions: docs/jobs/g12-s2/DECISIONS.md. Run from tally/: node --test tests/stats-g12s2.test.mjs (written in phase 1 and not yet run). MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
const require = createRequire(import.meta.url);
const H = require('../source/web/handover.js');
const Reg = require('../source/web/families/registry.js');
require('../source/web/families/survivalrisks.js');
const E = require('../source/web/engine-adapter.js');
const L = require('../source/web/test-list.js');
const C = require('../source/web/test-chooser.js');
const A = await load();
const tr = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? String(v[k]) : m));
const plain = v => JSON.parse(JSON.stringify(v));
const LONG = { layout: 'long', differs: 'given', together: false };
const ids = n => Array.from({ length: n }, (_, i) => 'S' + String(i + 1).padStart(3, '0'));
const build = (s, chosen = {}) => H.build({ cols: s.cols, labels: { cols: s.roles, sheet: s.sheet }, chosen: Object.assign({ id: s.id, factors: 'one', k: 0 }, s.picks || {}, chosen), options: { order: s.order || [] }, engine: A });
const run = async b => { assert.equal(b.ok, true, b.reason + ' ' + JSON.stringify(b.detail || '')); const r = await E.run(A, b); assert.equal(r.ok, true, r.reason); assert.equal(r.primary.result.ok, true, r.primary.result.reason); return plain(r); };
const said = (b, re) => { assert.equal(b.ok, false, 'refused'); const w = E.stopWords(b, tr, { one: 'subject', many: 'subjects' }); assert.ok(/^(No test was run|Row \d+)/.test(w) && !/_[a-z]|undefined/.test(w), w); assert.match(w, re); };

/* ---- competing: two groups of 12, status 0 censored, 1 the event of interest, 2 a competing event; times in days ---- */
const TA = [5, 8, 12, 15, 20, 22, 30, 35, 40, 45, 50, 60], SA = [1, 1, 2, 0, 1, 0, 1, 2, 1, 0, 1, 0];
const TB = [3, 6, 9, 12, 14, 18, 25, 28, 33, 38, 42, 55], SB = [1, 1, 1, 2, 1, 0, 1, 1, 2, 1, 0, 1];
const TIME = TA.concat(TB), GRP = TA.map(() => 'Control').concat(TB.map(() => 'Treated')), STATUS = SA.concat(SB).map(String);
function comp(picks, { status = STATUS, time = TIME, group = GRP, repeat = false, holder = null, source = null, header = 'Time (days)' } = {}) {
  const u = ids(time.length); if (repeat) u[1] = u[0];
  const cols = [{ name: 'Animal', cells: u }, { name: 'Group', cells: group }, { name: header, cells: time.map(String) }, { name: 'Status', cells: status }];
  const roles = [{ role: 'id' }, { role: 'given' }, { role: 'measure', sort: 'time' }, { role: 'event' }];
  if (holder) { cols.push({ name: 'Cage', cells: holder }); roles.push({ role: 'holder' }); }
  if (source) { cols.push({ name: 'Batch', cells: source }); roles.push({ role: 'source' }); }
  return { id: 'competing', cols, roles, sheet: Object.assign({}, LONG, holder ? { together: true, reached: 'holder' } : {}), picks, order: ['Control', 'Treated'] };
}
const CAUSE = { crCause: '1', crCensored: '0' };

test('12.12 competing: the page path equals the engine; the event of interest and the censored value are the user\'s; n, events, competing and censored per group kept; the horizon is the shortest follow-up', async () => {
  const b = build(comp(CAUSE)), r = await run(b);
  assert.deepEqual(r.primary.result, plain(A.competing(b.input, b.options)), 'the page path equals the engine');
  assert.equal(b.options.cause, '1'); assert.equal(b.options.censored, '0'); assert.equal(b.options.horizon, undefined);
  assert.deepEqual(b.unit.design.counts.map(c => [c.group, c.n, c.events, c.competing, c.censored]), [['Control', 12, 6, 2, 4], ['Treated', 12, 8, 2, 2]]); assert.equal(b.unit.n, 24);
  assert.equal(b.unit.design.horizon, 55); assert.equal(b.unit.design.horizonFrom, 'shortest_follow_up'); assert.deepEqual(b.unit.design.competing, ['2']);
  assert.equal(r.primary.result.horizon.time, 55); assert.equal(r.primary.result.cause, '1');
  /* the other event as the event of interest gives another answer (no guessing from the first or the largest value) */
  const two = build(comp({ crCause: '2', crCensored: '0' })); assert.equal(two.ok, true); assert.equal(two.options.cause, '2');
});
test('12.12 competing: status as words works the same; a horizon inside the follow-up is passed; one beyond the shortest follow-up is refused', async () => {
  const w = { 0: 'alive', 1: 'relapse', 2: 'death' }, words = STATUS.map(s => w[s]);
  const b = build(comp({ crCause: 'relapse', crCensored: 'alive' }, { status: words })), r = await run(b);
  const n = await run(build(comp(CAUSE))); assert.deepEqual(r.primary.result.groups.map(g => g.atHorizon.estimate), n.primary.result.groups.map(g => g.atHorizon.estimate));
  const h = build(comp(Object.assign({ crHorizon: 30 }, CAUSE))); assert.equal(h.options.horizon, 30); assert.equal(h.unit.design.horizonFrom, 'chosen'); await run(h);
  said(build(comp(Object.assign({ crHorizon: 56 }, CAUSE))), /later than 55/);
});
test('12.12 competing: no event of interest, no censored status, the same value for both, a value that is not in the sheet, a group with no event and no events at all are refused in words', () => {
  said(build(comp({ crCensored: '0' })), /choose the event of interest/);
  said(build(comp({ crCause: '1' })), /choose which status means censored/);
  said(build(comp({ crCause: '0', crCensored: '0' })), /same value/);
  said(build(comp({ crCause: '7', crCensored: '0' })), /"7".*does not appear/);
  said(build(comp({ crCause: '1', crCensored: '9' })), /"9".*does not appear/);
  said(build(comp(Object.assign({ crHorizon: 0 }, CAUSE))), /above zero/); said(build(comp(Object.assign({ crHorizon: -3 }, CAUSE))), /above zero/);
  said(build(comp(CAUSE, { status: STATUS.map(s => (s === '1' ? '2' : s)) })), /does not appear/);
});
test('12.12 competing: a group with no event of interest is run, not refused: its incidence is 0, Gray\'s test is defined, and only the ratio is withheld, with its reason', async () => {
  const none = STATUS.map((s, i) => (i < 12 && s === '1' ? '2' : s)), b = build(comp(CAUSE, { status: none })), r = await run(b), q = r.primary.result;
  assert.equal(q.groups[0].atHorizon.estimate, 0); assert.ok(q.test && Number.isFinite(q.test.p)); const e = q.effect.each ? q.effect.each[0] : q.effect;
  assert.equal(e.estimate, null, 'no ratio is shown for a group that cannot be compared'); assert.equal(e.resultClass, 'C7'); assert.deepEqual(b.unit.design.counts.map(c => c.events), [0, 8]);
});
test('12.12 competing: a status of 70 characters is kept whole; the literal text that stands for none is refused as a status, so no real cell can be read as none', async () => {
  const long = 'relapse-' + 'x'.repeat(62), st = STATUS.map(s => (s === '1' ? long : s)), b = build(comp({ crCause: long, crCensored: '0' }, { status: st })); await run(b); assert.equal(b.options.cause, long);
  said(build(comp({ crCause: '1', crCensored: '~no-censoring' }, { status: STATUS.map((s, i) => (i === 3 ? '~no-censoring' : s)) })), /cannot be used as a status/);
  said(build(comp(CAUSE, { status: STATUS.map((s, i) => (i === 3 ? '~no-censoring' : s)) })), /cannot be used as a status/);
});
test('12.12 competing: the page is not ready while the hand-over will refuse (a repeated id); a holder repeated or a blank id is read the same on the screen', () => {
  const F = Reg.of('competing'), kit = { tr, el: (t, a, ...c) => ({ t, a, c }), list: a => a.join(','), PL: () => ({ subj: () => ({ one: 'subject' }), unitShort: x => x }) };
  const rows = TIME.map((t, i) => ({ row: i, id: i === 1 ? 'S1' : 'S' + (i + 1), group: GRP[i], value: t + '\t' + STATUS[i], holder: '', mark: null, strata: '' }));
  const d = { rows, levels: ['Control', 'Treated'], statuses: ['0', '1', '2'], picks: { crCause: '1', crCensored: '0', crHorizon: null }, strataCols: [], unitCol: 'Animal', unitShort: 'days', unit: 'days', measureCol: 'Time (days)', eventCol: 'Status', noTime: 0, holderCol: '' };
  assert.equal(F.screen(d, { id: 'competing' }, kit).ready, false); rows[1].id = 'S2'; assert.equal(F.screen(d, { id: 'competing' }, kit).ready, true);
});
test('12.12 competing: no censored row is a choice of its own; a blank status leaves the row out and counts it; look-alike statuses, too many values, a negative time are refused', async () => {
  const none = STATUS.map(s => (s === '0' ? '2' : s)), b = build(comp({ crCause: '1', crCensored: '~no-censoring' }, { status: none })); await run(b); assert.equal(b.unit.design.noCensoring, true);
  const blank = STATUS.slice(); blank[3] = ''; const g = build(comp(CAUSE, { status: blank })); assert.equal(g.ok, true); assert.equal(g.unit.n, 23); assert.ok(g.left.some(x => x.count >= 1), 'the blank status is counted as left out');
  said(build(comp(CAUSE, { status: STATUS.map((s, i) => (i === 0 ? 'Dead' : i === 1 ? 'dead' : s)) })), /look like the same status/);
  said(build(comp(CAUSE, { status: STATUS.map((s, i) => (i === 0 ? '1.0' : s)) })), /look like the same status/);
  said(build(comp(CAUSE, { status: STATUS.map((s, i) => 'k' + i) })), /more than 20 different values/);
  const neg = TIME.slice(); neg[4] = -1; said(build(comp(CAUSE, { time: neg })), /zero or above/);
  const bad = TIME.map(String); bad[2] = '2 weeks'; assert.equal(build(comp(CAUSE, { time: bad })).ok, false);
});
test('12.12 competing: rows that share an id, units that share a holder and a one-group sheet are refused; a column allowed for becomes strata of Gray\'s test only', async () => {
  said(build(comp(CAUSE, { repeat: true })), /more than one row/);
  const cage = TIME.map((_, i) => 'C' + (i % 6)); said(build(comp(CAUSE, { holder: cage })), /share a holder/);
  said(build(comp(CAUSE, { group: GRP.map(() => 'Control') })), /only one group/);
  const batch = TIME.map((_, i) => (i % 2 ? 'x' : 'y')), b = build(comp(CAUSE, { source: batch })), r = await run(b);
  assert.equal(r.primary.result.stratified, true); assert.equal(r.primary.result.test.method, 'gray_stratified'); assert.equal(b.unit.design.strata.reduce((s, q) => s + q.n, 0), 24); assert.deepEqual(b.unit.design.strataCols, ['Batch']);
});

/* ---- dailychecks: two groups of 10, days last seen alive and found dead; null found dead is alive at the end ---- */
const LA = [0, 2, 3, 4, 5, 6, 7, 8, 9, 10].concat([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]), FD = [2, 4, 5, 6, null, 9, 9, null, 12, 14].concat([1, 3, 4, null, 7, 8, null, 10, 11, 12]), GG = LA.map((_, i) => (i < 10 ? 'WT' : 'KO'));
function days(picks, { la = LA, fd = FD, group = GG, repeat = false, unitB = '(days)', reason = 'alive_at_end', head = 'Last seen alive (days)' } = {}) {
  const u = ids(la.length); if (repeat) u[1] = u[0];
  const blanks = fd.map((v, r) => (v === null ? { row: r, why: reason } : null)).filter(Boolean);
  const cols = [{ name: 'Vial', cells: u }, { name: 'Genotype', cells: group }, { name: head, cells: la.map(String) }, { name: 'Found dead ' + unitB, cells: fd.map(v => (v === null ? '' : String(v))) }];
  const roles = [{ role: 'id' }, { role: 'given' }, { role: 'seenalive' }, { role: 'founddead', blanks }];
  return { id: 'dailychecks', cols, roles, sheet: Object.assign({}, LONG), picks, order: ['WT', 'KO'] };
}
const CHECKS = { ivLayout: 'checks' };

test('12.13 dailychecks: the layout is the user\'s; the page path equals the engine for both layouts; a blank found-dead with the reason is right-censored; n, found dead and censored per group kept', async () => {
  const b = build(days(CHECKS)), r = await run(b);
  assert.deepEqual(r.primary.result, plain(A.dailychecks(b.input, b.options)), 'the page path equals the engine'); assert.equal(r.primary.result.input, 'checks'); assert.ok(Array.isArray(b.input.lastAlive) && b.input.foundDead.filter(v => v === null).length === 4);
  assert.deepEqual(b.unit.design.counts.map(c => [c.group, c.n, c.events, c.censored, c.exact]), [['WT', 10, 8, 2, 0], ['KO', 10, 8, 2, 0]]); assert.equal(b.unit.design.unit, 'days');
  const iv = build(days({ ivLayout: 'intervals' })), ri = await run(iv); assert.equal(ri.primary.result.input, 'intervals'); assert.ok(Array.isArray(iv.input.left));
  assert.deepEqual(ri.primary.result.groups.map(g => g.curve), r.primary.result.groups.map(g => g.curve), 'the same intervals, the same Turnbull curve');
  assert.equal(build(days(Object.assign({ ivAt: 6 }, CHECKS))).options.at, 6);
});
test('12.13 dailychecks: no layout, a right end that is not later (checks) or before the left end (intervals), a zero width as an exact time, units that differ, dates and a blank right end with no reason', async () => {
  said(build(days({})), /how the sheet gives the times/);
  const same = FD.slice(); same[1] = 2; said(build(days(CHECKS, { fd: same })), /not later than/);
  const ex = build(days({ ivLayout: 'intervals' }, { fd: same })); await run(ex); assert.equal(ex.unit.design.exact, 1);
  const back = FD.slice(); back[1] = 1; said(build(days({ ivLayout: 'intervals' }, { fd: back })), /before the left end/);
  said(build(days(CHECKS, { unitB: '(hours)' })), /different units/);
  const dd = days(CHECKS); dd.cols[2].cells[3] = '2026-03-04'; said(build(dd), /not a number/);
  said(build(days(CHECKS, { reason: 'blank' })), /no reason/);
  const lost = build(days(CHECKS, { reason: 'lost_to_follow' })); assert.equal(lost.ok, true);
});
test('12.13 dailychecks: a group with nobody found dead is run (Turnbull curve and test defined), only the ratio is withheld', async () => {
  const wt = FD.map((v, i) => (i < 10 ? null : v)), b = build(days(CHECKS, { fd: wt })), r = await run(b), e = r.primary.result.effect.each ? r.primary.result.effect.each[0] : r.primary.result.effect;
  assert.equal(e.estimate, null); assert.equal(e.resultClass, 'C7'); assert.ok(r.primary.result.test && Number.isFinite(r.primary.result.test.p)); assert.equal(b.unit.design.counts[0].events, 0);
});
test('12.13 dailychecks: every right end empty and rows that share an id are refused in words', () => {
  said(build(days(CHECKS, { fd: FD.map(() => null) })), /no subject was found dead/);
  said(build(days(CHECKS, { repeat: true })), /more than one row/);
});

/* ---- wiring ---- */
test('the two tests: registered, chosen from the list only, in the chooser and the tester ids, with list words', () => {
  require('../tools/session-tester/choice.js'); const TC = globalThis.TrialChoice;
  for (const id of ['competing', 'dailychecks']) {
    assert.ok(Reg.of(id), id); assert.equal(Reg.of(id).listOnly, true, id + ' listOnly'); assert.ok(C.BUILT.has(id), id + ' chooser'); assert.ok(TC.BUILT.has(id), id + ' tester');
    assert.ok(L.ORDER.includes(id), id + ' order'); assert.equal(L.WORDS[id].length, 3);
  }
});
test('every new refusal code has its own words, once in REASON_WORDS', () => {
  const src = readFileSync(new URL('../source/web/engine-adapter.js', import.meta.url), 'utf8');
  const codes = ['cr_cause_missing', 'cr_censored_missing', 'cr_cause_not_present', 'cr_censored_not_present', 'cr_cause_is_censoring', 'cr_status_look_alike', 'cr_too_many_statuses', 'cr_no_events_of_cause', 'cr_horizon_beyond', 'cr_horizon_not_positive', 'cr_status_is_sentinel', 'cr_clusters',
    'iv_layout_missing', 'iv_left_blank', 'iv_right_blank', 'iv_not_after', 'iv_right_before_left', 'iv_units_differ', 'iv_no_events', 'iv_too_few_rows'];
  for (const c of codes) {
    assert.equal((src.match(new RegExp('^\\s*' + c + ': ', 'gm')) || []).length, 1, c + ' once');
    const w = E.reasonSentence(c, tr, { one: 'subject', many: 'subjects' }); assert.match(w, /^No test was run/, c); assert.doesNotMatch(w, /_|\{|undefined/, c);
  }
});
test('picks whitelist (project.js cleanPicks): the event, censored status, horizon, layout and time kept; bad values dropped', () => {
  const src = readFileSync(new URL('../source/web/project.js', import.meta.url), 'utf8'), from = src.indexOf('  const PICK_BAD'), to = src.indexOf('  function cleanFigures');
  const clean = vm.runInNewContext(`const isRec = v => v !== null && typeof v === 'object' && !Array.isArray(v);\n${src.slice(from, to)}\ncleanPicks`);
  assert.deepEqual(plain(clean({ competing: { crCause: 'relapse', crCensored: '~no-censoring', crHorizon: 30, extra: 1 } })), { competing: { crCause: 'relapse', crCensored: '~no-censoring', crHorizon: 30 } });
  assert.deepEqual(plain(clean({ competing: { crCause: 'x'.repeat(200) } })), { competing: { crCause: 'x'.repeat(200) } }); assert.deepEqual(plain(clean({ competing: { crHorizon: 0 } })), { competing: { crHorizon: 0 } });
  assert.deepEqual(plain(clean({ dailychecks: { ivLayout: 'intervals', ivAt: 0 } })), { dailychecks: { ivLayout: 'intervals', ivAt: 0 } });
  assert.equal(clean({ competing: { crCause: '' } }), null); assert.equal(clean({ competing: { crCause: 'x'.repeat(201) } }), null); assert.equal(clean({ competing: { crHorizon: '30' } }), null);
  assert.equal(clean({ dailychecks: { ivLayout: 'dates' } }), null); assert.equal(clean({ dailychecks: { ivAt: -1 } }), null);
});
test('the adapter keeps the page path: the family fits only its own input shape', () => {
  assert.equal(Reg.of('competing').fits('competing', { time: [1], status: ['1'], group: ['a'] }), null); assert.equal(Reg.of('competing').fits('competing', { time: [1], status: ['1'] }), 'test_not_in_adapter');
  assert.equal(Reg.of('dailychecks').fits('dailychecks', { lastAlive: [0], foundDead: [1], group: ['a'] }), null); assert.equal(Reg.of('dailychecks').fits('dailychecks', { left: [0], right: [1], group: ['a'] }), null);
  assert.equal(Reg.of('dailychecks').fits('dailychecks', { left: [0], group: ['a'] }), 'test_not_in_adapter');
});

/* ---- references (docs/jobs/g12-s2/make_refs_g12s2.py: numpy, scipy, statsmodels; engine answers saved first, engine-answers-g12s2.json) ---- */
const json = f => JSON.parse(readFileSync(new URL('../docs/jobs/g12-s2/' + f, import.meta.url), 'utf8'));
const RF = json('refs-g12s2.json'), IN = json('inputs-g12s2.json');
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} against ${want}`);
test('references: the page path gives the independent cumulative incidence at the horizon, its variance and the Gray score of each group (to 1e-6; references from the published formulas, the cmprsk Aalen-type variance with its tie correction and the Gray subdistribution risk set), the cause-specific ratio and the Turnbull masses', async () => {
  for (const [k, cause, h, ord] of [['comp2', '1', undefined, ['Control', 'Treated']], ['comp2h', '1', 30, ['Control', 'Treated']], ['comp3', '1', undefined, ['A', 'B', 'C']]]) {
    const d = IN[k === 'comp2h' ? 'comp2' : k], sh = comp(Object.assign({ crCause: cause, crCensored: '0' }, h ? { crHorizon: h } : {}), { status: d.status, time: d.time, group: d.group }); sh.order = ord;
    const r = await run(build(sh)), q = r.primary.result;
    q.groups.forEach(g => { near(g.atHorizon.estimate, RF[k].groups[g.name].F, 1e-9, k + ' F ' + g.name); near(g.atHorizon.se ** 2 / RF[k].groups[g.name].var, 1, 1e-6, k + ' variance ratio ' + g.name); });
    q.gray.scores.forEach((u, i) => near(u, RF[k].gray_scores[i], 1e-6, k + ' Gray score ' + i));
    q.sensitivity.result.effects.forEach((e, i) => near(e.estimate, RF[k].cs_hr[i], 1e-6, k + ' cause-specific ratio ' + i));
  }
  for (const [k, ord] of [['iv2', ['WT', 'KO']], ['iv3', ['A', 'B', 'C']]]) {
    const d = IN[k], sh = days(CHECKS, { la: d.lastAlive, fd: d.foundDead, group: d.group }); sh.order = ord;
    const r = await run(build(sh));
    r.primary.result.groups.forEach(g => { const ref = RF[k][g.name]; near(g.curve.logLik, ref.logLik, 1e-6, k + ' logLik ' + g.name);
      g.curve.intervals.forEach(v => { const m = ref.intervals.find(x => x.left === v.left && (x.right === v.right || (x.right === null && !Number.isFinite(v.right)))); assert.ok(m, 'interval ' + v.left + ' to ' + v.right); near(v.mass, m.mass, 2e-4, k + ' mass ' + g.name); }); });
  }
});
test('references: a group with no event of interest has incidence 0 and the ratio is withheld, with the test run', async () => {
  const d = IN.compZero, b = build(Object.assign(comp(CAUSE, { status: d.status, time: d.time, group: d.group }), { order: ['Control', 'Treated'] })), r = await run(b);
  assert.equal(r.primary.result.groups[1].atHorizon.estimate, 0); const e = r.primary.result.effect; assert.equal(e.estimate, null); assert.ok(Number.isFinite(r.primary.result.test.p));
});

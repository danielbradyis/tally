// Session fixtures that reach o_again (can the event happen again?), 19 November 2026. Wiring 4a tested the time-in-turn
// routes on the grid only; these walk the trial page from a session file (sports pack: a typed or asked measure taken as
// a time, both programmes in turn) and check the route, and for (a) the number.
//   (a) sports-again-yes.json: individuals, two conditions in turn, o_again yes -> crossovertime. The facts the walk
//       dumps are chosen again here and run on the engine's own R-checked crossover data set ('two' in
//       engine/results/test/refs-survival3.json, made by make_refs_survival3.R: R 4.3.3, survival 3.5.8,
//       coxph(Surv(time, event) ~ condition + period + strata(subject), ties = "efron")); the hazard ratio, the
//       likelihood-ratio test and the profile interval shown must equal R's.
//   (b) sports-again-no.json: the same with o_again no -> the paired_time refusal, no result.
//   (c) sports-pool-again.json: pooled readings (4 players to a pool) given in turn, o_again yes -> refused (guard 4,
//       #pooled_turn). Until guard 5 (19 November 2026) unitOf() gave no unit in turn, the facts carried no rowUnit and
//       the walk reached crossovertime; outsideUnit() now gives a pooled reading in turn rowUnit.pooled.
//   (d) sports-pool-yesno-turn.json: a pooled yes or no given in turn -> refused (guard 2, #pooled_turn), not
//       Mainland-Gart on the pooled value.
// Every walk also shows r_other_excl with an unfilled {lost_item}: the sports pack has no lost_item word (the existing
// sports-teams-turn walk shows it too). That one problem is allowed here; any other fails.
// Run from tally/: node --test tools/session-tester/test/oagain.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync, execFileSync } from 'node:child_process';
import vm from 'node:vm';
import { load, ENGINE } from './load.mjs';

const here = import.meta.dirname, root = resolve(here, '..'), tally = resolve(root, '..', '..');
const T = load(), C = T.C;
const g = globalThis; g.Stats = T.S; g.TrialAnalyse = T.A; g.TrialStrata = T.T;
vm.runInThisContext(readFileSync(resolve(root, 'results.js'), 'utf8'));
const R = g.TrialResults;
const page = join(mkdtempSync(join(tmpdir(), 'tester-oagain-')), 'trial.html');
execFileSync(process.execPath, [join(root, 'build.mjs'), page]);
const KNOWN = ['r_other_excl: unfilled slot: {lost_item}'];
const walk = file => {
  const r = spawnSync(process.execPath, [join(here, 'walk.mjs'), 'sports', join(here, file)], { env: { ...process.env, EXPECT_END: '1', TRIAL_PAGE: page, DUMP: '1' }, encoding: 'utf8', timeout: 170000 });
  const t = r.stdout || '';
  assert.ok(t.includes('{\n'), file + ': no dump\n' + t + r.stderr);
  const tail = t.slice(t.lastIndexOf('\n}') + 2), problems = tail.split('\n').filter(l => /^  \S/.test(l)).map(l => l.trim());
  assert.deepEqual(problems.filter(p => !KNOWN.includes(p)), [], file);
  assert.match(tail, / end\n/, file + ': did not reach the end');
  const d = JSON.parse(t.slice(t.indexOf('{\n'), t.lastIndexOf('\n}') + 2));
  d.screens = ((tail.match(/^sports: \d+ screens: (.*)$/m) || [])[1] || '').split(' ');
  return d;
};

const unbox = o => Array.isArray(o) ? (o.length === 1 && typeof o[0] !== 'object' ? o[0] : o.map(unbox)) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, unbox(v)])) : o;
const REF = unbox(JSON.parse(readFileSync(resolve(tally, 'engine/results/test/refs-survival3.json'), 'utf8'))).two;
const near = (label, got, want, rel) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= rel * Math.abs(want), `${label}: got ${got}, R ${want}`);

test('(a) individuals, two conditions in turn, o_again yes: crossovertime from the session, and R coxph numbers', { timeout: 180000 }, () => {
  const d = walk('sports-again-yes.json');
  assert.equal(d.facts.kind, 'time'); assert.equal(d.facts.cross, 'both'); assert.equal(d.facts.again, 'yes');
  assert.equal(d.choice.id, 'crossovertime'); assert.equal(d.choice.k, 2);
  // the same facts, chosen again outside the page, give the same route (the choice the analysis uses)
  const ch = C.choose(d.facts);
  assert.equal(ch.id, 'crossovertime'); assert.equal(ch.cluster, false); assert.equal(ch.period, true);
  assert.ok(!('died' in d.facts), 'the session collects no deaths for a time in turn (wiring 4a note)');
  // the R-checked data set: one row per subject and period, conditions A then B or B then A
  const D = REF.data, sides = ['A', 'B'], first = {};
  D.subject.forEach((s, i) => { if (D.period[i] === 1) first[s] = D.condition[i]; });
  const data = { columns: ['id', 'order', 'period', 'condition', 'time', 'event'],
    rows: D.subject.map((s, i) => [s, first[s] === 'A' ? 'A, B' : 'B, A', D.period[i], D.condition[i], D.time[i], D.event[i]]) };
  g.TallyEngineA = ENGINE;
  try {
    const r = R.shown(data, sides, ch, null), q = R.input(data, sides, ch, null);
    assert.equal(r.source, 'engine', r.engineWhy || r.message);
    assert.equal(JSON.stringify(r.engine), JSON.stringify(ENGINE[q.id](q.input, q.options)));
    const e = r.engine, ref = REF.ref;
    assert.equal(e.ok, true); assert.equal(e.test.method, 'likelihood_ratio'); assert.equal(e.counts.unit, 'subject');
    near('HR B against A', e.effect.estimate, Math.exp(ref.coef[0]), 1e-6);
    near('LR', e.test.value, ref.lr, 1e-6); near('LR P', e.test.p, ref.lrP, 1e-5);
    near('profile lower', e.effect.ci[0], ref.profLower, 1e-5); near('profile upper', e.effect.ci[1], ref.profUpper, 1e-5);
    assert.equal(e.cox.nEvents, ref.nevent);
    assert.equal(r.ok, true);
  } finally { delete g.TallyEngineA; }
});

test('(b) the same, o_again no: the paired-time refusal, no result', { timeout: 180000 }, () => {
  const d = walk('sports-again-no.json');
  assert.equal(d.facts.again, 'no');
  assert.equal(d.choice.id, null); assert.equal(d.choice.blocks.code, 'paired_time');
  assert.match(d.choice.unsupported, /No result is given\.$/);
  assert.equal(C.choose(d.facts).blockers.code, 'paired_time');
});

// the walk itself: it went through the screens the fixture answers, and the pool is in the facts the page chose from
const pooledWalk = (file, screens) => {
  const d = walk(file);
  screens.forEach(s => assert.ok(d.screens.includes(s), `${file}: the walk did not pass ${s}: ${d.screens.join(' ')}`));
  assert.equal(d.facts.cross, 'both');
  assert.equal(d.facts.rowUnit && d.facts.rowUnit.pooled, true, `rowUnit ${JSON.stringify(d.facts.rowUnit)}`);
  assert.equal(d.facts.rowUnit.m, 4);
  assert.equal(d.choice.id, null); assert.equal(d.choice.blocks && d.choice.blocks.code, 'pooled_turn', `got ${d.choice.id}`);
  assert.equal(C.choose(d.facts).blockers.code, 'pooled_turn');
  // the answers that unblock it include each pool having one thing only (not in turn)
  assert.deepEqual(d.choice.blocks.answers.map(a => a.key).sort(), ['cross', 'kind', 'pool']);
  assert.ok(d.facts.rowUnit.perSide >= 2, 'pools on each side if not in turn');
  // without the pool the same facts reach a test: the refusal is the pool's
  assert.ok(C.choose(Object.assign({}, d.facts, { rowUnit: undefined })).id, 'the same design unpooled has a route');
  return d;
};

test('(c) pools given in turn, o_again yes: refused (#pooled_turn)', { timeout: 180000 }, () => {
  const d = pooledWalk('sports-pool-again.json', ['o_cross', 'o_again', 's_pool_any', 's_pool_n']);
  assert.equal(d.facts.kind, 'time'); assert.equal(d.facts.again, 'yes');
  assert.equal(C.choose(Object.assign({}, d.facts, { rowUnit: undefined })).id, 'crossovertime');
});

test('(d) a pooled yes or no given in turn: refused (#pooled_turn), not Mainland-Gart', { timeout: 180000 }, () => {
  const d = pooledWalk('sports-pool-yesno-turn.json', ['o_cross', 's_pool_any', 's_pool_n']);
  assert.equal(d.facts.kind, 'yesno');
  assert.equal(C.choose(Object.assign({}, d.facts, { rowUnit: undefined })).id, 'mainlandgart');
});

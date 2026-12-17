// faults.md E task 2 (19 November 2026): screens whose answer is already known are skipped, for every field (L23, L24).
// Run from tally/: node --test tools/session-tester/test/known.test.mjs
// 1. The rule list (known.mjs), which every walk applies on every screen, catches each fault it names.
// 2. Daniel's trial 1 answers walk to the end with none of those screens, and the skipped answers still reach the plan.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
import { knownProblem } from './known.mjs';
const here = import.meta.dirname, root = resolve(here, '..');
const flies = JSON.parse(readFileSync(join(root, 'packs', 'flies.json'), 'utf8'));
const k = (id, answers, extra = {}) => knownProblem(id, { answers, ...extra }, flies);

test('the rule list catches each known answer, and lets the open case through', () => {
  assert.ok(k('o_org', {}));
  assert.ok(k('s_amount', { o_amounts: { id: 'one' } })); assert.equal(k('s_amount', { o_amounts: { id: 'amounts' } }), null);
  assert.ok(k('q_allow_age', { o_elig: { ids: ['age', 'healthy'] } })); assert.equal(k('q_allow_age', { o_elig: { ids: ['healthy'] } }), null);
  for (const e of ['have', 'paper', 'no', 'dk']) assert.ok(k('s_low', { o_earlier: { id: e } }), e);
  assert.equal(k('s_high', { o_earlier: { id: 'nohave' } }), null);
  assert.ok(k('s_start', { s_runs: { id: 'more' } })); assert.equal(k('s_start', { s_runs: { id: 'once' } }), null);
  assert.ok(k('s_live_new', { s_live_start: { id: 'fresh' } })); assert.equal(k('s_live_new', { s_live_start: { id: 'old' } }), null);
  assert.ok(k('s_live_same', { o_form: { id: 'live' }, o_usual: { id: 'u0' } }));
  assert.equal(k('s_live_same', { o_form: { id: 'live' }, o_usual: { id: 'u2' } }), null); // "Something else (type it)"
  const inj = { o_differs: { id: 'yes' }, o_form: { id: 'inj' } };
  assert.ok(k('o_vehicle', inj, { opts: ['food', 'saline'] })); assert.equal(k('o_vehicle', inj, { opts: ['saline', 'other'] }), null);
  assert.ok(k('s_whenday', inj, { opts: ['all', 'once'] })); assert.equal(k('s_whenday', { o_differs: { id: 'yes' }, o_form: { id: 'mixed' } }, { opts: ['all'] }), null);
  assert.ok(k('s_mday', { o_measures: { ids: ['sleep', 'surv'] } })); assert.equal(k('s_mday', { o_measures: { ids: ['climb', 'act'] } }), null);
  assert.ok(k('s_mplace', { o_measures: { ids: ['climb', 'act'] }, q_main: { id: 'act' } }));
  assert.ok(k('o_about', { o_sex: { id: 'both' } }, { fields: ['n', 'nf', 'nm'] })); assert.equal(k('o_about', { o_sex: { id: 'both' } }, { fields: ['nf', 'nm'] }), null);
});

test("Daniel's trial 1 answers: none of the known screens, the total worked out, age and repeats still in the plan", { timeout: 200000 }, () => {
  const page = join(mkdtempSync(join(tmpdir(), 'tester-known-')), 'trial.html');
  execFileSync(process.execPath, [join(root, 'build.mjs'), page]);
  const r = spawnSync(process.execPath, [join(here, 'walk.mjs'), 'flies', join(here, 'flies-5-daniel.json')], { env: { ...process.env, EXPECT_END: '1', TRIAL_PAGE: page, KNOWN_DUMP: '1' }, encoding: 'utf8', timeout: 190000 });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /no problems/);
  const v = ((r.stdout.match(/screens: (.*)/) || [])[1] || '').split(' ');
  for (const id of ['o_org', 's_amount', 'q_allow_age', 's_start', 's_low', 's_high']) assert.ok(!v.includes(id), `asked ${id}`);
  for (const id of ['o_vehicle', 's_whenday', 's_runs', 'o_earlier', 'o_about', 'o_age_set']) assert.ok(v.includes(id), `did not reach ${id}`);
  const d = JSON.parse((r.stdout.match(/KNOWN_DUMP (.*)/) || [])[1] || '{}');
  assert.equal(d.n, '1000', 'the total is females plus males');
  assert.ok(d.vehicle && !d.vehicle.includes('food') && !d.vehicle.includes('water'), 'injection: food or water offered');
  assert.ok(d.whenday && !d.whenday.includes('all'), 'injection: "All day and night" offered');
  assert.ok(/set age/.test(d.age || ''), 'the set age is said in the plan file');
});

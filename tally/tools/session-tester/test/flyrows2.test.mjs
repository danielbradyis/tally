// Checks for the second set of fly rows built for the trial on 18 November 2026 (tally/docs/2026-11-12 Waiting for
// Daniel.md, "Fly studies: proposed questions and changes", rows 12, 19, 20 and 21, and the blinding part of row 8:
// r_codes, r_carers and r_analyst asked also when groups differ by nature, and "Partly" added to r_codes).
// Run from tally/: node --test tools/session-tester/test/flyrows2.test.mjs
// The walks check the exact words ("expect" in each walk file) and the sentences on the check screens.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { load } from './load.mjs';
import { execFileSync, spawnSync } from 'node:child_process';
const here = import.meta.dirname, root = resolve(here, '..');
const page = join(mkdtempSync(join(tmpdir(), 'tester-flyrows2-')), 'trial.html');
execFileSync(process.execPath, [join(root, 'build.mjs'), page]);
const walk = name => spawnSync(process.execPath, [join(here, 'walk.mjs'), 'flies', join(here, name)], { env: { ...process.env, EXPECT_END: '1', TRIAL_PAGE: page }, encoding: 'utf8', timeout: 170000 });
const visited = out => ((out.match(/screens: (.*)/) || [])[1] || '').split(' ');

for (const [what, file, must, never] of [
  ['row 12: survival names the event; row 19 not asked for live microbes; r_codes "Partly"', 'flies-3-infection.json', ['o_event', 'r_codes'], ['o_sleep_rule', 'o_dead_rule', 's_dead_early']],
  ['rows 4, 9, 11, 16, 17, 19: an injection, two controls, the each-control rule, deaths by the stop time', 'flies-5-inject.json', ['o_controls', 's_dead_early', 's_e_dead', 'r_smallest_dead', 'q_sex'], ['q_line', 'o_backcross_1', 's_drop', 's_e_mean', 'r_smallest']],
  ['row 12 answered "something else": no deaths-soon-after screen', 'flies-faults-article.json', ['o_event'], ['s_dead_early']],
  ['rows 20 to 22: the sleep rule, the dead-fly rule, monitors and light; rows 7 and 8: a named line by nature asks who knows which', 'flies-4-sleep.json', ['o_sleep_rule', 'o_dead_rule', 'o_monitor', 'o_light', 'r_codes', 'r_analyst', 's_runs', 's_place'], ['o_event', 's_dead_early', 'q_aim', 'q_course', 's_mday']],
  ['row 8: typed groups by nature ask who knows which', 'flies-2b-rnai.json', ['r_codes', 'r_analyst'], ['o_event', 'o_sleep_rule']]]) {
  test(what, { timeout: 180000 }, () => {
    const r = walk(file);
    assert.equal(r.status, 0, `${file}:\n${r.stdout}${r.stderr}`);
    assert.match(r.stdout, /no problems/);
    const v = visited(r.stdout);
    for (const id of must) assert.ok(v.includes(id), `${file}: did not visit ${id}`);
    for (const id of never) assert.ok(!v.includes(id), `${file}: visited ${id}`);
  });
}

test('the exact words, the order and the pack flags', () => {
  const Q = JSON.parse(readFileSync(join(root, 'questions.json'), 'utf8')).screens, s = id => Q.find(q => q.id === id), at = id => Q.findIndex(q => q.id === id);
  assert.equal(s('o_event').text, 'For {event_measure}, you record when each {subject} {event}. Correct?');
  assert.deepEqual(s('o_event').options.map(o => o.label), ['Yes', 'No, something else (type it)', 'Not sure']);   // Not sure added in plan-novice L4h (10 Dec 2026)
  assert.equal(s('s_dead_early').text, 'Will you leave out {subjects} that die soon after the injection or prick?');
  assert.deepEqual(s('s_dead_early').options.map(o => o.label), ['Yes, those dead within … hours', 'No, every death counts', 'Not decided yet']);
  assert.equal(s('o_sleep_rule').text, 'After how long without moving does a {subject} count as asleep?');
  assert.deepEqual(s('o_sleep_rule').options.map(o => o.label), ['5 minutes', 'Another time (type it)', 'Not sure']);
  assert.ok(!s('o_sleep_rule').options.some(o => o.rec), 'offered, not selected');
  assert.equal(s('o_dead_rule').text, 'How will you tell a {subject} that has died from one asleep?');
  assert.deepEqual(s('o_dead_rule').options.map(o => o.label), ['No movement in the last 24 hours of recording', 'Another rule (type it)', 'Not decided yet']);
  assert.deepEqual(s('r_codes').options.map(o => o.id), ['yes', 'partly', 'codes', 'ns']);
  for (const id of ['r_codes', 'r_carers', 'r_analyst']) assert.ok(s(id).when.some(c => c.c === 'given_or_groups') && !s(id).when.some(c => c.a === 'o_differs'), id);
  assert.deepEqual(['o_event', 'o_sleep_rule', 'o_dead_rule', 'o_monitor', 'o_light'].map(at), [1, 2, 3, 4, 5].map(i => at('o_measures') + i));
  assert.equal(at('s_dead_early'), at('s_drop') + 1);
  // decided by agents 19 November 2026
  assert.deepEqual(s('r_codes').options.map(o => o.label)[1], 'Partly, some I can tell apart');
  assert.ok(s('r_carers').options.some(o => o.label === 'They will see only codes'), 'fix 17 kept');
  assert.equal(s('r_smallest').text, 'How big a change in {measure} would matter to you?');
  assert.deepEqual(s('o_mated').options.map(o => o.label), ['Mated', 'Virgin', 'Not decided yet']);
  assert.deepEqual(s('o_age_set').options.map(o => o.label), ['1 to 3 days', '3 to 5 days', '5 to 7 days', 'Another age (type it)', 'Not decided yet']);
  assert.ok(s('q_line').when.some(c => c.c === 'not_line_case') && s('q_sex').when.some(c => c.c === 'given') && s('q_sex').options.find(o => o.id === 'yes').when[0].c === 'not_line_case');
  for (const id of ['s_runs', 's_place', 'r_smallest', 'r_number']) assert.ok(s(id).when.some(c => c.c === 'given_or_groups') && !s(id).when.some(c => c.a === 'o_differs'), id);
  const f = JSON.parse(readFileSync(join(root, 'packs', 'flies.json'), 'utf8'));
  assert.equal(f.measures.find(m => m.id === 'surv').label, 'Survival');
  assert.deepEqual(f.measures.filter(m => m.event).map(m => m.id), ['life', 'surv']);
  assert.equal(f.features.sleep_rule, true);
  for (const id of ['mice', 'cells', 'silkworms', 'education', 'psychology', 'sports', 'silk-materials']) {
    const p = JSON.parse(readFileSync(join(root, 'packs', id + '.json'), 'utf8'));
    assert.ok(!(p.features || {}).sleep_rule && !(p.features || {}).monitors && !(p.measures || []).some(m => m.event), `${id}: only the fly pack asks these`);
  }
});

test('"Partly" is a blinding limit in the conduct facts and wording', () => {
  const { CD } = load(), W = { subjects: 'flies', subject: 'fly' };
  const f = CD.facts({ plan: true, codes: 'partly', pick: 'tally', words: W });
  assert.equal(f.knew.measurer, 'partly');
  const w = CD.words(f, { sides: ['side A', 'side B'] });
  assert.ok(w.formed.some(x => /person measuring knew which had what for some of them/.test(x) && /Bello/.test(x)));
  assert.ok(w.read.some(x => /No confident wording/.test(x)));
  assert.equal(CD.facts({ plan: true, codes: 'codes', pick: 'tally', words: W }).knew.measurer, 'no');
});

// Data quality (19 November 2026, faults task 3): Daniel's fly study (his answers in flies-5-daniel.json, with his
// flies kept several to a vial as he said at fault 34) counts the vial as the unit, never the fly, and the genotype
// is in the analysis.
test('Daniel\'s fly study: the vial is the unit, and the genotype is in the analysis', { timeout: 180000 }, () => {
  const r = spawnSync(process.execPath, [join(here, 'walk.mjs'), 'flies', join(here, 'flies-6-daniel-vials.json')], { env: { ...process.env, EXPECT_END: '1', TRIAL_PAGE: page, DUMP: '1' }, encoding: 'utf8', timeout: 170000 });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const t = r.stdout, d = JSON.parse(t.slice(t.indexOf('{\n'), t.lastIndexOf('\n}') + 2));
  assert.equal(d.facts.holders.shared, true, 'flies in a vial share it');
  assert.match(d.choice.name, /^One value per vial, then Two-way ANOVA/);
  assert.equal(d.choice.factors, 'two');
  assert.ok(!d.choice.cautions.some(c => /genotype\) is not tested/.test(c)), 'the genotype is tested');
});

// Science review round 2 (faults task 3, 19 November 2026): the read-back follows the chooser, Lifespan is not a share
// of deaths, the each-control caution is on the card, and the vialfrailty words are not for a crossover.
const variant = (file, edit) => { const d = JSON.parse(readFileSync(join(here, file), 'utf8')); edit(d); const out = join(mkdtempSync(join(tmpdir(), 'tester-v-')), file); writeFileSync(out, JSON.stringify(d)); return out; };
const dump = file => { const r = spawnSync(process.execPath, [join(here, 'walk.mjs'), 'flies', file], { env: { ...process.env, EXPECT_END: '1', TRIAL_PAGE: page, DUMP: '1' }, encoding: 'utf8', timeout: 170000 }); const t = r.stdout; return { r, d: t.includes('{\n') ? JSON.parse(t.slice(t.indexOf('{\n'), t.lastIndexOf('\n}') + 2)) : null }; };
const noEvent = d => { for (const k of ['o_event', 'o_when_event', 'o_length_event', 's_dead_early', 's_e_dead', 'r_smallest_dead', 'r_check', '__visit', '__never']) delete d[k]; };

test('a yes or no for a made line in shared vials: the read-back says the line question is tested, as the result does', { timeout: 180000 }, () => {
  const { r, d } = dump(variant('flies-5-inject.json', d => { noEvent(d); delete d.q_aim; d.o_measures = { tap: ['[data-opt=climb]'] }; d.q_summary = { tap: ['[data-opt=right]'] }; d.r_check = { expect: ['about four times as many flies'], tap: ['[data-opt]'] }; }));
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /no problems/);
  assert.equal(d.facts.kind, 'yesno');
  assert.match(d.choice.name, /Two-way ANOVA/);
  assert.equal(d.choice.factors, 'two');
});

test('a made line with two controls: the result card carries the each-control caution', { timeout: 180000 }, () => {
  const { r, d } = dump(join(here, 'flies-5-inject.json'));
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(d.choice.name, /Two-way ANOVA/);
  assert.ok(d.choice.cautions.some(c => /differs from each of its 2 controls/.test(c) && /not run here/.test(c)), JSON.stringify(d.choice.cautions));
});

// (this walk names a made line, so its question is the line's: coxinteraction with the vial as the cluster; Lifespan
// with no line question gives vialfrailty, checked in blockers.test.mjs)
test('Lifespan in shared vials: no share of deaths by the end; the line question run by the engine (coxinteraction)', { timeout: 180000 }, () => {
  const { r, d } = dump(variant('flies-3-infection.json', d => { for (const k of ['o_event', 'o_length_event', 'r_check', '__visit', '__never']) delete d[k]; d.o_measures = { tap: ['[data-opt=life]'] }; d.q_aim = { tap: ['[data-opt=m_life]'] }; d.o_summary = { tap: ['[data-opt]'] }; d.o_when_event = { tap: ['[data-opt=several]'] }; }));
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(d.facts.allReach, true);
  // engine wiring 2: the line question with exact times in shared vials is now run by the engine (coxinteraction, the
  // vial as the cluster), never a Welch t test on shares that are 1 in every vial
  assert.equal(d.choice.id, 'coxinteraction');
});

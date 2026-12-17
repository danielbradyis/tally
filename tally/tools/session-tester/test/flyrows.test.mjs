// Checks for the fly rows built for the trial on 18 November 2026 (tally/docs/2026-11-12 Waiting for Daniel.md,
// "Fly studies: proposed questions and changes", rows 1, 2, 3, 5, 6 and 23). Run from tally/:
//   node --test tools/session-tester/test/flyrows.test.mjs
// Each walk builds the page afresh, answers the new screens, checks their exact words ("expect" in the walk file)
// and the sentences they add to the check screen (o_summary), and must reach the end with no problems.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
const here = import.meta.dirname, root = resolve(here, '..');
const page = join(mkdtempSync(join(tmpdir(), 'tester-flyrows-')), 'trial.html');
execFileSync(process.execPath, [join(root, 'build.mjs'), page]);
const walk = name => spawnSync(process.execPath, [join(here, 'walk.mjs'), 'flies', join(here, name)], { env: { ...process.env, EXPECT_END: '1', TRIAL_PAGE: page }, encoding: 'utf8', timeout: 170000 });
const visited = out => ((out.match(/screens: (.*)/) || [])[1] || '').split(' ');

for (const [what, file, must] of [
  ['rows 1, 2, 3, 5, 6: age, mated, the line\'s name, 6 generations into w1118, no rescue (read back)', 'flies-2a-mutant.json', ['o_mated', 'o_line_name', 'o_backcross_1', 'o_line_more', 'o_age_set', 'r_codes']],
  ['row 5 "Not sure" warns of other genes; row 23 asks about groups when nothing is given; row 14 asks which days for logged sleep', 'flies-4-sleep.json', ['o_backcross_1', 'q_days', 'r_excl_link', 'r_missing']],
  ['row 5 with 10 generations gives no warning; row 6 rescue and second allele', 'flies-faults-article.json', ['o_backcross_1', 'o_line_more']],
  ['a line with no other line ticked: no generations screen', 'flies-2b-rnai.json', ['o_line_name', 'o_line_more']],
  ['rows 13 and 18: survival checks and stop time, no q_course or s_drop', 'flies-3-infection.json', ['o_when_event', 'o_length_event', 'r_excl_link']]]) {
  test(what, { timeout: 180000 }, () => {
    const r = walk(file);
    assert.equal(r.status, 0, `${file}:\n${r.stdout}${r.stderr}`);
    assert.match(r.stdout, /no problems/);
    const v = visited(r.stdout);
    for (const id of must) assert.ok(v.includes(id), `${file}: did not visit ${id}`);
    if (file === 'flies-2b-rnai.json') assert.ok(!v.includes('o_backcross_1'), 'no other line, so no generations screen');
    if (file === 'flies-faults-article.json') assert.ok(!v.includes('o_mated'), 'males only: no mated screen');
  });
}

test('only the fly pack asks mated or virgin and the line\'s name (pack flags)', () => {
  for (const id of ['mice', 'cells', 'silkworms', 'education', 'psychology', 'sports', 'silk-materials']) {
    const p = JSON.parse(readFileSync(join(root, 'packs', id + '.json'), 'utf8'));
    assert.ok(!(p.features || {}).mating, `${id}: mating flag`);
    assert.ok(!(p.line_options || []).some(o => o.made), `${id}: a made line`);
  }
  const f = JSON.parse(readFileSync(join(root, 'packs', 'flies.json'), 'utf8'));
  assert.equal(f.features.mating, true);
  assert.deepEqual(f.line_options.filter(o => o.made).map(o => o.id), ['l3']);
  const Q = JSON.parse(readFileSync(join(root, 'questions.json'), 'utf8')).screens, s = id => Q.find(q => q.id === id);
  assert.equal(s('o_age_set').text, 'How old will the {subjects} be at the start?');
  assert.equal(s('o_mated').text, 'Will the females be mated or virgin?');
  assert.deepEqual(s('o_mated').options.map(o => o.label), ['Mated', 'Virgin', 'Not decided yet']);
  assert.equal(f.words.line_name_q, 'What is the mutant or transgenic line called?');
  assert.equal(s('o_backcross_1').text, 'How many generations was {line_name} crossed into {control}?');
  assert.equal(s('o_line_more').text, 'Besides {line_name}, will you use a rescue or a second allele?');
  // the order the rows name: mated after o_sex, the line screens after o_line, the age after o_elig
  const at = id => Q.findIndex(q => q.id === id);
  assert.equal(at('o_mated'), at('o_sex') + 1);
  assert.deepEqual(['o_line_name', 'o_backcross_1', 'o_backcross_2', 'o_backcross_3', 'o_line_more'].map(at), [1, 2, 3, 4, 5].map(i => at('o_line') + i));
  assert.equal(at('o_age_set'), at('o_elig') + 1);
});

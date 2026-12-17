// Job mixed-route, steps 2 and 3 (29 Nov 2026). Step 2: the question flow's chooser (tools/session-tester/choice.js)
// sends "The whole course over time" (q_course 'course') with one thing between the sides (2 to 6) and readings over
// time on the same ones to the mixed between-within ANOVA (decide() row 40); two things within the same ones, a second
// thing between them, something allowed for, scores or counts, shared holders or pools get a worded refusal with its
// blocking answers. Step 3 (walk P8): a sheet of one row per reading labelled through the right panel took the column
// of the times ("Day 3", "Day 6", ...) for the groups, so the Result page offered Welch's ANOVA; measured over time,
// that column is now the date. Run from tally/: node --test tests/mixed-route.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { load } from '../tools/session-tester/test/load.mjs';
import { facts, G, skip, outcome, STATS_WORDS } from '../tools/session-tester/test/grid.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), web = path.join(here, '..', 'source', 'web');
const C = load().C;
const base = { kind: 'number', amounts: 'one', sexQ: undefined, second: 'no', lineQ: null, when: 'daily', course: 'course', unit: 'subject', cross: 'no', several: false, again: 'nd', recognisable: 'nd' };

test('the whole course: one thing between the sides and readings over time go to the mixed between-within ANOVA', () => {
  for (const [amounts, k] of [['one', 2], ['others', 3], ['amounts', 3]]) for (const when of ['daily', 'weekly']) {
    const ch = C.choose(facts({ ...base, amounts, when }));
    assert.equal(ch.id, 'mixedanova', amounts + ' ' + when); assert.equal(ch.row, 40); assert.equal(ch.k, k); assert.equal(ch.factors, 'one');
    assert.equal(ch.name, C.TEST_NAMES.mixedanova);
    assert.ok(!ch.start && !ch.slope && !ch.blocks.length && !ch.summary, 'run as planned: nothing added');
  }
  /* a wish for logs: the values as they are, with the caution */
  const lg = facts(base); lg.scale = 'log';
  const l = C.choose(lg); assert.equal(l.id, 'mixedanova'); assert.ok(l.cautions.some(c => /no log version/.test(c)));
  /* a start and an end only: the difference at the last reading, said */
  const se = C.choose(facts({ ...base, when: 'startend' })); assert.equal(se.id, 'ancova'); assert.ok(se.cautions.some(c => /^The whole course, with a reading at the start and one at the end only/.test(c)));
  /* the other answers are unchanged */
  assert.notEqual(C.choose(facts({ ...base, course: 'last' })).id, 'mixedanova');
  assert.notEqual(C.choose(facts({ ...base, course: 'speed' })).id, 'mixedanova');
});

test('the whole course: two things within the same ones, a second thing between them and the rest are refused in plain words', () => {
  for (const q of [{ cross: 'both' }, { sexQ: 'yes' }, { second: 'yes' }, { lineQ: 'yes' }, { sexQ: 'allow' }, { lineQ: 'allow' }, { kind: 'score' }, { kind: 'count' }, { unit: 'shared' }, { unit: 'pool' }]) {
    const ch = C.choose(facts({ ...base, ...q }));
    assert.ok(!ch.id || ch.describe, JSON.stringify(q) + ' gave ' + ch.id);
    assert.equal(ch.blockers.code, 'course_design', JSON.stringify(q));
    assert.ok(ch.blockers.answers.some(a => a.key === 'course' && a.screen === 'q_course'), JSON.stringify(q) + ': the course answer is named');
    assert.ok(!STATS_WORDS.test(ch.blockers.reason + ' ' + ch.blockers.todo));
  }
  /* every combination of the chooser grid with the new answer ends in a test or a worded blocking answer, never empty */
  const keys = Object.keys(G); let n = 0, tests = 0;
  (function walk(i, a) {
    if (i < keys.length) { for (const v of (keys[i] === 'course' ? ['course'] : G[keys[i]])) walk(i + 1, Object.assign({}, a, { [keys[i]]: v })); return; }
    if (a.when === 'end' || skip({ ...a, course: 'last' })) return;
    n++; const ch = C.choose(facts(a)), o = outcome(ch);
    assert.notEqual(o, 'empty', JSON.stringify(a) + ': ' + String(ch.unsupported).slice(0, 200));
    if (ch.id === 'mixedanova') tests++;
  })(0, {});
  assert.ok(n > 1000 && tests > 0, `${n} combinations, ${tests} to the mixed between-within ANOVA`);
});

test('nothing given, the groups as they are (Female, Male), every day, the whole course: the mixed between-within ANOVA', () => {
  const f = facts({ ...base });
  Object.assign(f, { differs: 'no', obs: { route: 'groups', kind: 'number', groups: { labels: ['Female', 'Male'], by: 'other', mixed: true }, holders: { grouped: false } } });
  const ch = C.choose(f);
  assert.equal(ch.id, 'mixedanova'); assert.equal(ch.observed, true); assert.deepEqual(ch.groupNames, ['Female', 'Male']);
  assert.match(ch.why, /measured at every time/);
});

/* the right panel's labels, without a page (as tests/right-panel-labels.test.mjs) */
const ctx = vm.createContext({ console }); ctx.globalThis = ctx; ctx.UI = { el: () => ({}) };
for (const f of ['stats.js', 'data.js', 'i18n.js', 'sheet.js', 'grid.js', 'panel.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f });
const { Grid: Gr, TallyPanel: P } = ctx, PC = P.columns;
function pasted(rows) {
  const t = { name: 't', rows: rows.length + 5, cols: Array.from({ length: rows[0].length }, (_, i) => ({ name: `Column ${i + 1}`, cells: new Array(rows.length + 5).fill('') })) };
  Gr._bind({ table: () => t, setTable: () => {}, changed: () => {}, columnsChanged: () => {}, say: () => {} }); Gr.reset();
  Gr.paste(rows.map(r => r.join('\t')).join('\n'));
  return t;
}
const roles = t => JSON.parse(JSON.stringify(PC.labelsOf(t).cols.slice(0, t.cols.filter(c => c.cells.some(v => v !== '')).length).map(c => c.role)));
const label = (t, id, meas) => { PC.setRole(t, id, 'id'); PC.setRole(t, meas, 'measure'); PC.labelsOf(t).sheet.together = false; };

test('walk P8: the days table labelled through the panel: measured at set times, its Day column is the date, never the groups', () => {
  const days = [['Worm', 'Day', 'Weight (mg)']];
  for (const d of [3, 6, 9, 12]) for (let i = 1; i <= 6; i++) days.push(['M' + i, 'Day ' + d, String(1000 + 100 * d + i)]);
  let t = pasted(days); label(t, 0, 2);
  PC.engineInto(t, { answers: { o_differs: { id: 'no' }, o_when: { id: 'set' } }, groups: true });
  assert.deepEqual(roles(t), ['id', 'date', 'measure']);
  /* before the fix (and still, measured once at the end): the leftover words were the groups */
  t = pasted(days); label(t, 0, 2);
  PC.engineInto(t, { answers: { o_differs: { id: 'no' }, o_when: { id: 'end' } }, groups: true });
  assert.deepEqual(roles(t), ['id', 'given', 'measure']);
});

test('the sex by day sheet labelled through the panel: Sex the groups, Day the date', () => {
  const rows = [['Larva', 'Sex', 'Day', 'Weight (mg)']];
  for (const s of ['Female', 'Male']) for (let i = 1; i <= 3; i++) for (let d = 1; d <= 4; d++) rows.push([s[0] + i, s, String(d), String(1000 + 300 * d + 10 * i)]);
  const t = pasted(rows); label(t, 0, 3);
  PC.engineInto(t, { answers: { o_differs: { id: 'no' }, o_when: { id: 'daily' } }, groups: true });
  assert.deepEqual(roles(t), ['id', 'given', 'date', 'measure']);
});

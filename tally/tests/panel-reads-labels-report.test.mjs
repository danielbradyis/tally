// Job panel-reads-labels, fix round 4 (28 Nov 2026): the Report page's compute path (source/web/report-page.js) on the
// silkworm diets example. The hand-over's warnings of how the study was run reach the report's inputs, each once, and
// a group with one unit only gives no report and no P value. Run from tally/: node --test tests/panel-reads-labels-report.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const web = f => path.join(here, '..', 'source', 'web', f);
for (const f of ['stats.js', 'i18n.js', 'data.js', 'sheet.js', 'arrive.js']) require(web(f));
const Adapter = require(web('engine-adapter.js'));
const H = require(web('handover.js'));
const Report = require(web('report-page.js'));
const D = globalThis.TallyData, X = globalThis.TallySheet, j = v => JSON.parse(JSON.stringify(v));
const A = await load();
const project = { id: 'p-silk', name: 'Silkworm diets', title: 'Diets and silk productivity', example: 'silkdiets', plan: { answers: {}, sealed: null } };
/* the example sheet (18 larvae, each alone, three diets), with the right panel's labels and what was said of how it was run */
function sheet(conduct, keep) {
  let text = fs.readFileSync(web('examples/silkworm-diets.csv'), 'utf8');
  if (keep) { const lines = text.trim().split(/\r?\n/); text = [lines[0], ...lines.slice(1).filter(keep)].join('\n'); }
  const t = X.exampleMeta(D.tableFromText(text, 'Silkworm diets'), 'silkdiets');
  const old = H.forSheet(j(X.metaOf(t)));
  t.meta.labels = X.cleanLabels({ sheet: Object.assign({ layout: 'long', together: false }, conduct ? { conduct } : {}), cols: old.cols.map(c => ({ role: c.role })) }, t.cols.length);
  return t;
}

test('science 5: the hand-over\'s warnings reach the report\'s inputs, each once, in the hand-over\'s order; the numbers are the same as without them', async () => {
  const plain = await Report.compute(sheet(null), project, A, Adapter, X);
  assert.equal(plain.reason, undefined, plain.reason);
  assert.deepEqual(j(plain.warnings), []);
  /* changed 4 Dec 2026 (J6 point 6, manager's yes; external-check-2026-12-04/COMPARISON.md): each group kept together in its own place is refused, no test; the warnings now come from several rooms and several start days, neither allowed for */
  const tied = await Report.compute(sheet({ start: 'several', rooms: 'one', unit: 'several', placed: 'order', together: true }), project, A, Adapter, X);
  assert.match(String(tied.reason), /^No test was run: each group was kept together in a place of its own/); assert.equal(tied.results, undefined);
  const c = await Report.compute(sheet({ start: 'several', rooms: 'several', unit: 'several' }), project, A, Adapter, X);
  assert.equal(c.reason, undefined, c.reason);
  assert.deepEqual(j(c.warnings), ['rooms_not_allowed_for', 'start_days_not_allowed_for'], 'two measures give the same warnings: said once');
  for (const k of Object.keys(plain.results)) assert.deepEqual([j(c.results[k].primary), j(c.results[k].robustness), j(c.results[k].means)], [j(plain.results[k].primary), j(plain.results[k].robustness), j(plain.results[k].means)], k);   /* every number; only the list of warnings differs */
  for (const code of c.warnings) assert.equal(typeof Adapter.warningWords[code], 'string');
});
test('science 4: one larva a diet: the Report page runs nothing and says why, with no P value', async () => {
  const seen = new Set(), t = sheet(null, line => { const g = line.split(',')[1]; if (seen.has(g)) return false; seen.add(g); return true; });
  const c = await Report.compute(t, project, A, Adapter, X);
  assert.match(String(c.reason), /^No test was run: /);
  assert.equal(c.results, undefined);
  assert.doesNotMatch(String(c.reason), /[<>]|P\s*=/);
});

const JOB_WARNINGS = ['rooms_confounded_with_groups', 'room_holds_one_group', 'rooms_not_allowed_for', 'room_conditions_differed', 'groups_kept_together_in_place', 'start_days_not_allowed_for', 'start_day_confounded_with_comparison', 'measurer_confounded_with_comparison'];
test('5.3 science 5: every warning of this job has one plain line for the pages: a sentence, no statistics word, no markup, each different', () => {
  const W = Adapter.warningWords;
  assert.ok(W && typeof W === 'object');
  for (const code of JOB_WARNINGS) {
    assert.equal(typeof W[code], 'string', code);
    assert.match(W[code], /^[A-Z][^<>{}]*\.$/, code);
    assert.equal(/\b(confound|block|replicat|nested|factor|variable|significan|unit|bias)\w*/i.test(W[code]), false, code + ': ' + W[code]);
    assert.equal(/[—–]/.test(W[code]), false);
  }
  assert.equal(new Set(JOB_WARNINGS.map(c => W[c])).size, JOB_WARNINGS.length);
  assert.equal(W.rooms_confounded_with_groups, 'Each room held one treatment group only: a difference between the treatment groups may come from the rooms.');
  /* every warning the hand-over's conduct can give is one of them */
  const src = fs.readFileSync(web('handover.js'), 'utf8'), body = src.slice(src.indexOf('function conduct('));
  const given = [...body.slice(0, body.indexOf('\n  }\n')).matchAll(/warn\((?:every \? )?'([a-z_0-9]+)'(?: : '([a-z_0-9]+)')?\)/g)].flatMap(m => [m[1], m[2]].filter(Boolean));
  /* changed 4 Dec 2026 (J6 point 6, manager's yes; external-check-2026-12-04/COMPARISON.md): three "every level one group" codes are refusals now (handover.js tieOf); their lines stay for older saved results */
  const REFUSED = ['groups_kept_together_in_place', 'start_day_confounded_with_comparison', 'measurer_confounded_with_comparison'];   /* rooms_confounded_with_groups stays: each group in two or more rooms of its own */
  assert.deepEqual([...new Set(given)].sort(), JOB_WARNINGS.filter(c => !REFUSED.includes(c)).sort());
});
test('the hand-over itself words nothing: the lines are held by the engine adapter, for both pages (SPEC rule: the hand-over gives codes only)', () => {
  assert.equal(H.warningWords, undefined); assert.equal(H.tooFewWords, undefined);
});

/* ---------------- job polish-1 (28 Nov 2026; docs/jobs/panel-reads-labels/LATER.md items b, c and f) ---------------- */
const W2 = require(web('report-writer.js'));
const docOf = c => ({ inputs: c, report: W2.report(c.plan, c.results, c.data), si: W2.si(c.plan, c.results, c.data) });
const paras = blocks => blocks.filter(b => b.kind === 'para').map(b => [].concat(b.runs).map(x => (typeof x === 'string' ? x : x.text)).join(''));
test('polish-1 (c): the warning of several rooms not allowed for says what was kept in them: no "They" with nothing before it (room_conditions_differed: its words wait for Daniel, REVIEW.md)', () => {
  const W = Adapter.warningWords;
  assert.equal(W.rooms_not_allowed_for, 'More than one room was used, and the result does not allow for the rooms.');
  for (const code of Object.keys(W)) assert.doesNotMatch(W[code], /^They\b/, code);
});
test('polish-1 (b): the copied and the Word report carry the warning lines the page shows, each once, before the report, in both documents', async () => {
  globalThis.TallyReportWriter = W2;
  const c = await Report.compute(sheet({ start: 'several', rooms: 'several', unit: 'several' }), project, A, Adapter, X);   /* changed 4 Dec 2026 (J6 point 6, manager's yes; external-check-2026-12-04/COMPARISON.md): each group kept together in its own place is refused, no test; the warnings now come from several rooms and several start days, neither allowed for */
  const lines = c.warnings.map(k => Adapter.warningWords[k]), d = docOf(c);
  assert.equal(lines.length, 2);
  for (const tab of ['report', 'si']) {
    const text = Report.copyText(d, tab).split('\n');
    for (const l of lines) assert.equal(text.filter(x => x === l).length, 1, tab + ': ' + l);
    assert.ok(text.indexOf(lines[0]) < text.findIndex(x => /^Methods$|^How the test was chosen/.test(x)), tab + ': before the report');
    const Rp = Report.raster; Report.raster = () => Promise.resolve(new Uint8Array(1));
    try { const ps = paras(await Report.wordBlocks(d, tab, project)); for (const l of lines) assert.equal(ps.filter(x => x === l).length, 1, tab + ' (Word): ' + l); } finally { Report.raster = Rp; }
  }
  /* no warning: nothing added */
  const plain = docOf(await Report.compute(sheet(null), project, A, Adapter, X));
  assert.equal(Report.copyText(plain, 'report').split('\n')[1], '');
});
test('polish-1 (f): the hand-over\'s notes (placing not known, several people measured, room conditions not known) each have one plain line, said on the Report page, in the copy and in Word', async () => {
  globalThis.TallyReportWriter = W2;
  const N = Adapter.noteWords;
  assert.ok(N && typeof N === 'object');
  for (const code of ['placing_not_known', 'several_people_measured', 'room_conditions_not_known']) {
    assert.match(N[code], /^[A-Z][^<>{}]*\.$/, code);
    assert.equal(/[—–]/.test(N[code]), false, code);
  }
  const c = await Report.compute(sheet({ start: 'one', rooms: 'one', unit: 'several', placed: 'unknown', measurers: 'several' }), project, A, Adapter, X);
  assert.deepEqual(j(c.notes), ['placing_not_known', 'several_people_measured']);
  const c2 = await Report.compute(sheet({ start: 'one', rooms: 'several', conditions: 'unknown' }), project, A, Adapter, X);
  assert.deepEqual([j(c2.warnings), j(c2.notes)], [['rooms_not_allowed_for'], ['room_conditions_not_known']]);
  const d = docOf(c), text = Report.copyText(d, 'report').split('\n');
  for (const k of c.notes) assert.equal(text.filter(x => x === N[k]).length, 1, k);
  const Rp = Report.raster; Report.raster = () => Promise.resolve(new Uint8Array(1));
  try { const ps = paras(await Report.wordBlocks(d, 'report', project)); for (const k of c.notes) assert.equal(ps.filter(x => x === N[k]).length, 1, k); } finally { Report.raster = Rp; }
});

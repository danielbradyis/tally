// Job g5-s3 (rows 5.10 and 5.18): the confirmatory family printed on the plan and the seal (plan.js family), and the disclosure written
// from the sealed plan and the analyses run (report-writer.js disclosure). No statistics here: the family size is the count the plan
// already computes (analysis().pairs). Run from tally/: node --test tests/stats-g5s3b.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), tally = path.join(here, '..');
const W = createRequire(import.meta.url)('../source/web/report-writer.js');
const tr = (s, v) => W.tr(s, v);

/* plan.js in a bare realm: only family() is used, which needs the words (i18n.js) */
const ctx = vm.createContext({ console, UI: { el: () => null }, TallyIcons: { svg: () => '' } }); ctx.globalThis = ctx;
for (const f of ['source/web/i18n.js', 'source/web/plan.js']) vm.runInContext(fs.readFileSync(path.join(tally, f), 'utf8'), ctx, { filename: f });
const fam = a => ctx.TallyPlan.family(a);

test('family: the size is the count the plan computes, with the correction named', () => {
  const one = fam({ id: 'ttest', pairs: 1, comparisons: 'One comparison' });
  assert.equal(one.n, 1); assert.match(one.text, /^One planned primary comparison, so no adjustment\. Any analysis outside it is exploratory\.$/);
  const six = fam({ id: 'anova', pairs: 6, comparisons: '6 pairs, Holm-adjusted' });
  assert.equal(six.n, 6); assert.match(six.text, /^Planned primary comparisons: 6, Holm-adjusted\. Any analysis outside it is exploratory\.$/);
  const dun = fam({ id: 'dunnett', pairs: 3, control: 'Control', comparisons: "3 comparisons against Control, Dunnett's test" });
  assert.equal(dun.n, 3); assert.match(dun.text, /Dunnett's test/);
  const own = fam({ id: 'pearson', pairs: 1, comparisons: 'One correlation' });
  assert.equal(own.n, 1);
});
test('family: none when the values are only described; several results count the main ones', () => {
  assert.equal(fam({ none: true, id: null }).n, 0);
  assert.equal(fam(null), null);
  const s = fam({ id: 'ttest', pairs: 1, several: { rule: 'holm', items: [{ role: 'main', id: 'ttest', pairs: 1 }, { role: 'main', id: 'anova', pairs: 3 }, { role: 'secondary', id: 'ttest', pairs: 1 }] } });
  assert.equal(s.n, 4); assert.match(s.text, /Holm across the main results/);
});

const base = { sealed: { at: '2026-12-01T09:00:00Z', dataEntered: 0, plannedN: '6' }, measures: ['Silk (g)', 'Weight (g)'], primary: 'Silk (g)', groups: ['Leaf', 'Blend', 'Pellet'], leftOut: [],
  planned: { id: 'welch_anova', pairs: 3, control: '', family: { n: 3, text: 'Planned primary comparisons: 3, Holm-adjusted. Any analysis outside it is exploratory.' } } };
const run = (test, o) => Object.assign({ at: '2026-12-02T10:00:00Z', test, name: test, alpha: 0.05, control: '', pairs: 3 }, o);

test('disclosure: measures, conditions, exclusions with reasons, stopping rule, family, no deviation', () => {
  const s = W.disclosure(Object.assign({}, base, { leftOut: [{ id: '7', group: 'Leaf', reason: 'died before weighing' }], runs: [run('welch_anova')] }));
  const t = W.text(s);
  assert.equal(s.id, 'disclosure');
  for (const w of ['Measures recorded: Silk (g) and Weight (g).', 'Primary measure: Silk (g).', 'Conditions: Leaf, Blend and Pellet.', 'One value was left out, with its reason: 7 (Leaf): died before weighing.',
    'Stopping rule: collect the planned 6 per group, then analyse once.', 'Confirmatory family: Planned primary comparisons: 3, Holm-adjusted.', 'Deviations from the plan: none.']) assert.ok(t.includes(w), w + ' in ' + t);
});
test('disclosure: an analysis outside the planned family, other comparisons and a plan written after data are listed as deviations', () => {
  const s = W.disclosure(Object.assign({}, base, { sealed: { dataEntered: 18, plannedN: '' }, runs: [run('welch_anova'), run('kruskal', { name: 'Kruskal-Wallis test' }), run('welch_anova', { pairs: 1, control: 'Leaf', name: 'Welch ANOVA' })] }));
  const t = W.text(s);
  assert.match(t, /Kruskal-Wallis test is not in the planned family, so it is exploratory\./);
  assert.match(t, /Welch ANOVA was run with comparisons other than those planned, so it is exploratory\./);
  assert.match(t, /The plan was written after data had been entered/);
  assert.match(t, /the plan names no sample size/);
  assert.equal(t.includes('Deviations from the plan: none'), false);
  assert.match(W.text(W.disclosure(Object.assign({}, base, { leftOut: [{ id: '1', group: '', reason: '' }, { id: '2', group: '', reason: 'x' }], runs: [] }))), /Values left out, each with its reason \(2\): 1: no reason recorded; 2: x\./);
});
test('disclosure words: no dash, no sentence opening with a numeral, never Oscail Office', () => {
  const t = W.text(W.disclosure(Object.assign({}, base, { runs: [run('kruskal')], leftOut: [{ id: '3', group: 'Leaf', reason: 'dropped' }] })));
  assert.doesNotMatch(t, /[–—]/); assert.doesNotMatch(t, /(^|\. |\n)\d/); assert.doesNotMatch(t, /Oscail Office/);
});

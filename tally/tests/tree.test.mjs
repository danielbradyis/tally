// The wizard's decision tree (tally/docs/decision-tree.md) row by row: the answers and the facts about the
// data go in, the test and its row come out. decide() is pure, so no browser is needed.
// Run from tally/:  node --test tests/tree.test.mjs   (part of npm test)
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), web = path.join(here, '..', 'source', 'web');
const ctx = { Charts: { num: String, pText: String }, UI: { el: () => null, md: () => null }, TallyData: {} };
vm.createContext(ctx);
for (const f of ['stats.js', 'test-chooser.js', 'wizard.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx);
const W = ctx.Wizard, L = JSON.parse(fs.readFileSync(path.join(web, 'lessons.json'), 'utf8'));

const M = { kind: 'continuous', growth: 'no', focus: 'means' }, P = { kind: 'continuous', growth: 'yes', focus: 'means' };
const R = { kind: 'ordinal' }, Tend = { kind: 'continuous', growth: 'no', focus: 'ranks' }, N = { kind: 'counts' };
const ind = { question: 'compare', design: 'independent' }, pai = { question: 'compare', design: 'paired' };
const pos = { positive: true };
/* [row, answers, facts, test id] */
const ROWS = [
  [1, { ...ind, ...M }, { k: 2, ...pos }, 'welch'],
  [2, { ...ind, ...P }, { k: 2, ...pos }, 'logwelch'],
  [3, { ...ind, ...R }, { k: 2 }, 'mannwhitney'],
  [3, { ...ind, ...N }, { k: 2 }, 'mannwhitney'],
  [3, { ...ind, ...Tend }, { k: 2 }, 'mannwhitney'],
  [5, { ...pai, ...M }, { k: 2, ...pos }, 'pairedt'],
  [6, { ...pai, ...P }, { k: 2, ...pos }, 'logpairedt'],
  [7, { ...pai, ...R }, { k: 2 }, 'wilcoxon'],
  [8, { ...ind, ...M }, { k: 4, ...pos }, 'welchanova'],
  [9, { ...ind, ...P }, { k: 3, ...pos }, 'logwelchanova'],
  [10, { ...ind, ...R }, { k: 3 }, 'kruskal'],
  [11, { ...ind, ...M, contrast: 'control' }, { k: 3, ...pos }, 'welchanova'],
  [12, { ...ind, ...P, contrast: 'control' }, { k: 3, ...pos }, 'logwelchanova'],
  [14, { ...pai, ...M }, { k: 3, ...pos }, 'rmanova'],
  [15, { ...pai, ...P }, { k: 3, ...pos }, 'logrmanova'],
  [16, { ...pai, ...R }, { k: 3 }, 'friedman'],
  [17, { ...ind, factors: 'two', ...M }, { k: 4, ...pos }, 'twoway'],
  [18, { ...ind, factors: 'two', ...P }, { k: 4, ...pos }, 'logtwoway'],
  [19, { ...ind, factors: 'two', ...R }, { k: 4 }, null],
  [20, { ...pai, factors: 'two', ...M }, { k: 4 }, null],
  [21, { question: 'known', ...M }, { k: 1, ...pos }, 'onesample'],
  [22, { question: 'known', ...P }, { k: 1, ...pos }, 'logonesample'],
  [23, { question: 'known', ...R }, { k: 1 }, 'wilcoxon1'],
  [24, { ...ind, kind: 'binary' }, { k: 2, outcomes: 2 }, 'fisher'],
  [24, { question: 'prop', design: 'independent', kind: 'binary' }, { k: 2, outcomes: 2 }, 'fisher'],
  [25, { question: 'prop', design: 'independent', kind: 'binary' }, { k: 3, outcomes: 2 }, 'chisq'],
  [25, { question: 'prop', design: 'independent', kind: 'categories' }, { k: 2, outcomes: 3 }, 'chisq'],
  [26, { question: 'prop', design: 'paired', kind: 'binary' }, { k: 2, outcomes: 2 }, 'mcnemar'],
  [27, { question: 'prop', design: 'paired', kind: 'binary' }, { k: 3, outcomes: 2 }, 'cochranq'],
  [28, { question: 'expected', kind: 'binary' }, { k: 1, outcomes: 2 }, 'binomial'],
  [29, { question: 'expected', kind: 'categories' }, { k: 1, outcomes: 4 }, 'chisqgof'],
  [30, { question: 'relate', ...M }, { k: 2 }, 'pearson'],
  [31, { question: 'relate', ...R }, { k: 2 }, 'spearman'],
  [31, { question: 'relate', ...Tend }, { k: 2 }, 'spearman'],
  [32, { question: 'agree', kind: 'continuous' }, { k: 2 }, 'blandaltman'],
  [33, { question: 'agree', kind: 'categories' }, { k: 2 }, 'kappa'],
  [32, { question: 'agree', kind: 'counts' }, { k: 2 }, 'blandaltman'],
  [39, { question: 'agree', kind: 'ordinal' }, { k: 2 }, 'wkappa'],
  [34, { question: 'surv', kind: 'time' }, { k: 2 }, 'kaplanmeier'],
  [35, { question: 'surv', kind: 'time', covariates: true }, { k: 2 }, null],
  [36, { question: 'dose', kind: 'continuous' }, { k: 1 }, 'fourpl'],
  [37, { question: 'predict' }, { k: 1 }, null],
  [38, { ...ind, kind: 'counts', exposure: 'yes' }, { k: 2 }, null],
];

test(`decide(): every row of the tree (${ROWS.length} cases)`, () => {
  const bad = [];
  for (const [row, ans, facts, id] of ROWS) {
    const d = W.decide(ans, facts);
    if (d.row !== row || (d.id || null) !== id) bad.push(`row ${row} ${JSON.stringify(ans)}: got row ${d.row}, ${d.id}`);
    if (id === null && !d.unsupported) bad.push(`row ${row}: should say why it is not offered`);
    if (id && !(d.why && d.why.length > 40)) bad.push(`row ${row} ${id}: no reason given`);
  }
  assert.equal(bad.length, 0, '\n' + bad.join('\n'));
});

test('decide(): the design chooses the test, never a normality p value; log only when every value is above zero', () => {
  const a = W.decide({ ...ind, ...P }, { k: 2, positive: false });
  assert.equal(a.id, 'welch', 'zeros or negatives: no log scale');
  assert.ok(a.cautions.some(c => /above zero/.test(c)));
  assert.ok(W.decide({ ...ind, ...M }, { k: 2, positive: false }).alternatives.every(x => !x.startsWith('log')), 'no log alternatives with zeros');
  assert.ok(W.decide({ ...ind, ...M }, { k: 2, ...pos }).alternatives.includes('student'), 'Student only as an alternative');
  assert.ok(W.decide({ ...ind, ...M }, { k: 3, ...pos }).alternatives.includes('anova'));
  assert.equal(W.decide({ ...ind, ...M, contrast: 'control' }, { k: 3, ...pos }).posthoc, 'control');
  assert.equal(W.decide({ ...ind, ...M }, { k: 3, ...pos }).posthoc, 'pairs');
});

test('the smallest possible p of a signed-rank test counts only the non-zero differences', () => {
  const st = W.state;
  Object.assign(st, { question: 'known', mu: 100 });
  const src = fs.readFileSync(path.join(web, 'wizard.js'), 'utf8');
  assert.ok(/filter\(v => v !== 0\)\.length/.test(src));
  assert.equal(ctx.Stats.differences([100, 100, 105, 106, 107, 108], null, 100).filter(v => v !== 0).length, 4, '2 / 2^4 = 0.125, so no data could reach 0.05');
});

test('recommend(): a test whose engine is not built yet is never run; it says so', () => {
  for (const [row, ans, facts, id] of ROWS) {
    if (!id) continue;
    const r = W.recommendFor(ans, facts);
    if (W.BUILT.has(id)) assert.ok(r.id === id && L.tests[id], `row ${row}: ${id} is built, so lessons.json explains it`);
    else assert.ok(r.unsupported && /not built yet/.test(r.unsupported), `row ${row}: ${id} is not built and must say so`);
  }
});

test('every built test is explained, with its assumptions, and each alternative is a built test', () => {
  for (const id of W.BUILT) {
    const t = L.tests[id];
    assert.ok(t && t.name && t.assumptions.length && t.methods, `${id} explained in lessons.json`);
  }
  for (const [, ans, facts] of ROWS) {
    const r = W.recommendFor(ans, facts);
    if (r.alternatives) for (const a of r.alternatives) assert.ok(W.BUILT.has(a), `${r.id}: alternative ${a} is built`);
  }
});

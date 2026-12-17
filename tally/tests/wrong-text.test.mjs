// Wrong report text, found by job walk-fix (1 Dec 2026) and fixed by job wrong-text-tests (Daniel, 1 Dec 2026: "Number two, yes."):
// (1) the species and the word for the units said twice ("mouse mice", "mice mice") in the report of two-way ANOVA, two-way ANOVA on
// log values, Pearson correlation, one-sample t test, one-sample t test on log values and Kaplan-Meier, and four-parameter logistic;
// (2) the empty "Residuals: W = , P = ." when the engine gave no Shapiro-Wilk value. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { load } from '../engine/results/index.mjs';
import { snapshot, reportContext, WEB } from './result-registry-render.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), require = createRequire(import.meta.url);
const A = await load();
const AT = '2026-12-01T10:00:00.000Z';
const X = { mark: () => null, decimals: (t, j) => Math.max(0, ...t.cols[j].cells.map(v => (String(v).split('.')[1] || '').length)) };
const CASES = JSON.parse(fs.readFileSync(path.join(here, 'fam-4-cases.json'), 'utf8'));
const OS = JSON.parse(fs.readFileSync(path.join(here, 'refs-fam-onesample.json'), 'utf8'));

/* one data set through the report: the whole text (Methods, Figure 1 caption and the rest) with the species and the unit words given */
async function text(id, org, unit, build) {
  const ctx = reportContext(WEB), b = build(id, org);
  ctx.TallyHandover = Object.assign({}, ctx.TallyHandover, { forSheet: () => b.labels });
  ctx.TallyPlan = { subj: () => unit, analysis: () => ({ id, canRun: true, control: '' }) };
  const c = await ctx.TallyReport.compute(b.t, b.p, A, ctx.TallyEngineAdapter, X);
  assert.equal(c.reason, undefined, id + ': ' + c.reason);
  const W = ctx.TallyReportWriter;
  return W.text(W.report(c.plan, c.results, c.data));
}
const proj = (id, answers) => ({ id: 'p-' + id, name: 'T', plan: { answers, sealed: null }, result: { ok: true, at: AT, planned: { id, test: id, control: '' }, primary: { test: id, result: { ok: true } } } });
const sheet = cols => ({ rows: cols[0].cells.length, cols, meta: { cols: cols.map(c => ({ unit: (/\(([^)]*)\)/.exec(c.name) || [])[1] || '' })), marks: {} } });

const twoway = (id, org) => {
  const g = ['Control', 'Control', 'Control', 'Control', 'Drug', 'Drug', 'Drug', 'Drug'].flatMap(v => [v, v]);
  const s = g.map((_, i) => (i % 2 ? 'M' : 'F')), y = g.map((v, i) => String(10 + (v === 'Drug' ? 2 : 0) + (s[i] === 'M' ? 1 : 0) + ((i * 7) % 5) * 0.3));
  const t = sheet([{ name: 'Animal', cells: g.map((_, i) => 'M' + (i + 1)) }, { name: 'Group', cells: g }, { name: 'Sex', cells: s }, { name: 'Weight (g)', cells: y }]);
  t.meta.cols[2].info = { holds: 'group' };
  return { t, labels: { cols: [{ role: 'id' }, { role: 'given' }, { role: 'none' }, { role: 'measure' }], sheet: { differs: 'given', together: false } },
    p: proj(id, { org, groups: ['Control', 'Drug'], flow: { rows: {}, choice: { id, k: 2, factors: 'two', f2: 'other' }, answers: { q_second: { id: 'yes', text: 'Sex' } } } }) };
};
const XS = ['10.44', '10.4', '10.68', '8.95', '9.36', '8.11', '10.79', '12.04', '9.9', '11.2', '10.1', '9.5'], YS = ['7.15', '8.29', '8.42', '7.81', '7.23', '6.28', '9.05', '8.99', '8.1', '', '8.6', '7.7'];
const pearson = (id, org) => ({ t: sheet([{ name: 'Animal', cells: XS.map((_, i) => 'M' + (i + 1)) }, { name: 'Length (cm)', cells: XS }, { name: 'Weight (g)', cells: YS }]),
  labels: { cols: [{ role: 'id' }, { role: 'measure' }, { role: 'measure' }], sheet: { differs: 'what', together: false } }, p: proj(id, { org }) });
const onesample = (id, org) => {
  const s = OS.sets[1], t = sheet([{ name: 'Animal', cells: s.cells.map((_, i) => 'M' + (i + 1)) }, { name: s.name, cells: s.cells.slice() }]);
  return { t, labels: { cols: [{ role: 'id' }, { role: 'measure' }], sheet: { layout: 'long' } },
    p: proj(id, { org, share: 'no', flow: { rows: {}, choice: { id, name: 'the one-sample t test against the fixed value', k: 1, factors: 'one', fixed: s.ref } } }) };
};
const fam4 = (id, org) => {
  const c = CASES[id][0], t = sheet(c.cols.map(x => ({ name: x.name, cells: x.cells.slice() })));
  return { t, labels: { cols: c.roles, sheet: { layout: 'long', differs: 'what' } }, p: proj(id, { org, groups: c.order || [] }) };
};

const TYPES = [['twoway', twoway], ['logtwoway', twoway], ['pearson', pearson], ['onesample', onesample], ['logonesample', onesample], ['kaplanmeier', fam4], ['fourpl', fam4]];

for (const [id, build] of TYPES) {
  test(id + ': a species that is the unit word is said once, never "mouse mice" or "mice mice"', async () => {
    const t = await text(id, 'mouse', { one: 'mouse', many: 'mice' }, build);
    assert.ok(!/mouse mice|mice mice|mouse mouse/i.test(t), 'doubled noun in: ' + (/.{60}(mouse mice|mice mice).{20}/i.exec(t) || [''])[0]);
    assert.match(t, /\bmice\b/);
  });
  test(id + ': a species that differs from the unit word is said before it ("zebrafish mice")', async () => {
    const t = await text(id, 'zebrafish', { one: 'mouse', many: 'mice' }, build);
    assert.match(t, /(\d+|[A-Z][a-z]+(-[a-z]+)?) zebrafish mice\b|of zebrafish mice\b/, 'species then unit word');   // the count may be a word at a sentence start (job figure-words: "don't start sentences with numbers")
    assert.ok(!/zebrafish zebrafish|mice mice/i.test(t));
  });
}

/* the Shapiro-Wilk line of All the details: with no finite W there is no line, for every test of independent.js (the registry's own snapshot of the four tests) */
test('welch and welchanova: a Shapiro-Wilk check without a finite W gives no "Residuals: W = , P = ." line', async () => {
  const snap = JSON.parse(JSON.stringify(await snapshot())), seen = new Set(), bad = [];
  const walk = (x, id) => { if (Array.isArray(x)) return x.forEach(v => walk(v, id)); if (!x || typeof x !== 'object') return; if (x.attrs && typeof x.attrs.text === 'string' && /Residuals: W = ,/.test(x.attrs.text)) bad.push(id); for (const k of x.kids || []) walk(k, id); };
  for (const e of snap) if (e.test) { seen.add(e.test); walk(e.page, e.test); }
  assert.ok(seen.has('welch') && seen.has('welchanova'));
  assert.deepEqual(bad, [], 'tests whose details say "Residuals: W = ," with no number');
});

// A plan made after the data were entered (the sealed record's dataEntered is above zero) is never described as fixed
// before the data: the report and the supplementary information (report-writer.js, fed by report-page.js), the ARRIVE
// checklist (arrive.js), the plan page (plan-seal.js) and the status word of the left list (project.js).
// Daniel, 28 Nov 2026: no special stamp, only "Plan written on [date]"; state the fact, never accuse.
// A plan sealed before any data keeps its words exactly. The browser check is seal-wording-2-page.test.mjs.
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), tally = path.join(here, '..');
const require = createRequire(import.meta.url);
const web = f => path.join(tally, 'source', 'web', f);
for (const f of ['stats.js', 'i18n.js', 'data.js', 'sheet.js', 'arrive.js']) require(web(f));
const Adapter = require(web('engine-adapter.js'));
const W = require(web('report-writer.js'));
const Report = require(web('report-page.js'));
const D = globalThis.TallyData, X = globalThis.TallySheet, T = globalThis.TallyArrive;

/* words that claim or suggest a plan fixed before the data */
const CLAIMS = /before the data|before any data|before the experiment|fixed in advance|in advance|stamped|preregist|pre-regist|sealed|chosen after/i;
const AT = '2026-11-22T12:00:00.000Z', FP = 'a3f9c2d17e8b4c0a9f1e2d3c4b5a69788776655443322110a3f9c2d17e8b4c0a';
const DAY = '2[23] Nov 2026';   /* 12:00 UTC on 22 Nov is the 22nd or the 23rd wherever the test runs */
const sealedWith = dataEntered => ({ record: { kind: 'tally-plan', version: 1, trial: true, title: 'Diets and silk productivity', plan: { Test: "Welch's ANOVA" }, sealedAt: AT, dataEntered }, sha256: FP, at: AT });

const t = X.exampleMeta(D.tableFromText(fs.readFileSync(web('examples/silkworm-diets.csv'), 'utf8'), 'Silkworm diets'), 'silkdiets');
const A = await load();
async function texts(dataEntered) {
  const project = { id: 'p-silk', name: 'Silkworm diets', title: 'Diets and silk productivity', example: 'silkdiets', plan: { answers: {}, sealed: sealedWith(dataEntered) } };
  const inp = await Report.compute(t, project, A, Adapter, X);
  assert.equal(inp.reason, undefined);
  const report = W.report(inp.plan, inp.results, inp.data), si = W.si(inp.plan, inp.results, inp.data);
  const how = si.sections.find(s => s.id === 'how').rows.find(r => r.label === 'Plan');
  return {
    inp, plan: report.sections.find(s => s.id === 'plan').paragraphs[0], how: W.text(how.value),
    robust: si.sections.find(s => s.id === 'robust').heading,
    report: W.text(report), si: W.text(si), arrive: W.arrive(inp.plan, inp.results, inp.data),
  };
}

test('report and supplementary information, plan made after the data: "Plan written on [date]"', async () => {
  const a = await texts(18);
  console.log('report, Plan           :', a.plan); console.log('SI, Plan row           :', a.how); console.log('SI, extra checks       :', a.robust);
  assert.ok(a.inp.plan.sealed.dataEntered, 'report-page.js carries dataEntered to the writer');
  assert.match(a.plan, new RegExp(`^Plan written on ${DAY}\\.$`));
  assert.match(a.how, new RegExp(`^Written on ${DAY}\\. The test is the one the plan named$`));
  assert.equal(a.robust, 'Extra checks, not planned in advance');
  /* the only "in advance" left is that heading, which says the checks were not */
  assert.doesNotMatch(a.report, CLAIMS);
  assert.doesNotMatch(a.si.replace('Extra checks, not planned in advance', ''), CLAIMS);
});

test('report and supplementary information, plan sealed before any data: the words are unchanged', async () => {
  const b = await texts(0);
  console.log('report, Plan (before)  :', b.plan); console.log('SI, Plan row (before)  :', b.how);
  assert.equal(b.plan, `Sealed on ${AT}, before the data. The plan named the measures and the test used here, so the analysis was fixed in advance.`);
  assert.equal(b.how, `Sealed on ${AT}, before the data. The test is the one the plan named, so it was not chosen after seeing the data`);
  assert.equal(b.inp.plan.sealed.fingerprint, FP);
});

test('a plan made after the data whose date cannot be read: no date is printed', () => {
  const plan = { title: 'x', unit: { one: 'larva', many: 'larvae' }, measures: [], sealed: { at: 'some day', fingerprint: FP, dataEntered: 3 } };
  const p = W.report(plan, {}, {}).sections.find(s => s.id === 'plan').paragraphs[0];
  console.log('report, Plan (no date) :', p);
  assert.equal(p, 'Plan written.');
});

test('the new sentences go through tr()', () => {
  globalThis.TALLY_STRINGS = { 'Plan written': 'X' };
  try {
    const plan = { title: 'x', unit: { one: 'larva', many: 'larvae' }, measures: [], sealed: { at: 'some day', fingerprint: FP, dataEntered: 3 } };
    assert.equal(W.report(plan, {}, {}).sections.find(s => s.id === 'plan').paragraphs[0], 'X.');
  } finally { delete globalThis.TALLY_STRINGS; }
});

test('ARRIVE from the report, plan made after the data: item 19 gives the date and no row claims a plan before the data', async () => {
  const a = await texts(18), b = await texts(0);
  const row = (rows, id) => rows.find(r => r.id === id).text;
  console.log('ARRIVE 19, after data  :', row(a.arrive, '19')); console.log('ARRIVE 19, before data :', row(b.arrive, '19'));
  console.log('ARRIVE 5, after data   :', row(a.arrive, '5'));
  assert.match(row(a.arrive, '19'), new RegExp(`^Plan written on ${DAY} \\(question, design and analysis plan\\); fingerprint ${FP.slice(0, 24)}\\.$`));
  for (const r of a.arrive) if (r.status !== 'missing') assert.doesNotMatch(r.text, CLAIMS, `ARRIVE ${r.id}: ${r.text}`);
  assert.equal(row(b.arrive, '19'), `A protocol (question, design and analysis plan) was prepared before the experiment and stamped by Tally on ${AT}; fingerprint ${FP.slice(0, 24)}.`);
});

/* arrive.js on its own, on the mouse study of arrive.test.cjs with exclusion rules, so that items 3a, 4a, 5 and 19 are all written */
const MOUSE = {
  field: 'Biology', orgs: ['animals'], species: 'mouse', strain: 'C57BL/6J', count: 24, sex: 'female',
  factor: 'fed', groups: ['regular chow', 'high-protein chow'], noControl: false, groupsDone: true,
  measure: 'muscle mass', mkind: 'amount', unit: ['mg', 'milligrams'], when: 'end', whenDetail: '', direction: 'either',
  housing: 'same', perCage: 3, stable: 'yes', placed: { '0-0': 0, '0-1': 1, '1-0': 2, '1-1': 3 }, smallest: 10,
  exclusionRules: 'a sample spilled before weighing',
  /* plan-novice L5 (10 Dec 2026): the allocation sentence is now said only when Tally made a list, so this state carries one */
  allocation: { method: 'blocked', list: [{ id: 'c1', group: 'a' }, { id: 'c2', group: 'b' }], prng: 'mulberry32', seed: 1 },
};
const MOUSE_DESIGN = { G: 2, k: 3, cages: 8, perGroup: 4, used: 24, mixed: false, unit: 'cage', tooFew: false };
const mouse = seals => { const rows = T.fill({ A: MOUSE, design: MOUSE_DESIGN, seals, stage: 'end', tense: 'past' }); return id => rows.find(r => r.id === id).text; };

test('arrive.js, plan made after the data: items 3a, 4a, 5 and 19', () => {
  const after = mouse({ plan: FP, planAt: '22 Nov 2026', planAfterData: true });
  for (const id of ['3a', '4a', '5', '19']) console.log(`ARRIVE ${id}, after data`.padEnd(23) + ':', after(id));
  assert.equal(after('19'), `Plan written on 22 Nov 2026 (question, design and analysis plan); fingerprint ${FP.slice(0, 24)}.`);
  assert.ok(after('5').includes('Analysis: run by Tally as stated in the plan written on 22 Nov 2026.'));
  assert.ok(after('4a').includes(`the allocation list is part of the plan (fingerprint ${FP.slice(0, 12)}).`));
  assert.ok(after('3a').includes('Values were excluded only for these reasons, written in the plan: a sample spilled before weighing.'));
  for (const id of ['3a', '4a', '5', '19']) assert.doesNotMatch(after(id), CLAIMS, `ARRIVE ${id}`);
  /* with no date the sentence still reads */
  assert.equal(mouse({ plan: FP, planAfterData: true })('19'), `Plan written (question, design and analysis plan); fingerprint ${FP.slice(0, 24)}.`);
});

test('arrive.js, plan stamped before the data: items 3a, 4a, 5 and 19 are unchanged', () => {
  const before = mouse({ plan: FP, planAt: '2 November 2026, 14:02' });
  assert.equal(before('19'), `A protocol (question, design and analysis plan) was prepared before the experiment and stamped by Tally on 2 November 2026, 14:02; fingerprint ${FP.slice(0, 24)}.`);
  assert.ok(before('5').includes('Analysis: run by Tally exactly as stated in the plan stamped before the data, so no analysis choice was made after seeing the groups.'));
  assert.ok(before('4a').includes(`the allocation list is part of the stamped plan (fingerprint ${FP.slice(0, 12)}).`));
  assert.ok(before('3a').includes('Values were excluded only for these reasons, set before the experiment and sealed in the plan: a sample spilled before weighing.'));
});

/* The plan page and the left list, built with a stand-in for UI.el that keeps what it is given, so the words and the
   parts are the ones the real functions write */
function pageContext() {
  const c = vm.createContext({
    console, UI: { el: (tag, attrs, ...kids) => ({ tag, attrs: attrs || {}, kids }) }, TallyIcons: { svg: () => '' },
    localStorage: { getItem: () => null, setItem: () => {} }, dispatchEvent: () => {}, addEventListener: () => {},
    document: { documentElement: { style: { setProperty: () => {} }, dataset: {} }, addEventListener: () => {} },
  });
  c.globalThis = c;
  return c;
}
const run = (c, f) => vm.runInContext(fs.readFileSync(path.join(tally, f), 'utf8'), c, { filename: f });
const nodes = n => n == null || typeof n !== 'object' ? [] : Array.isArray(n) ? n.flatMap(nodes) : [n, ...n.kids.flatMap(nodes)];
const words = n => n == null ? '' : Array.isArray(n) ? n.map(words).join(' ') : typeof n !== 'object' ? String(n) : [n.attrs.text || '', ...n.kids.map(words)].join(' ');
function planPage(dataEntered) {
  const c = pageContext(); run(c, 'source/web/i18n.js'); run(c, 'source/web/plan-seal.js');
  let page = null, saved = null;
  c.TallySeal = { canonicalText: () => '{}' };
  c.TallyPlanSeal.sealedPage({ replaceChildren: n => { page = n; } }, { A: { saveFile: name => { saved = name; } }, project: { name: 'Silk', title: 'Diets and silk productivity', plan: { sealed: sealedWith(dataEntered) } } });
  const all = nodes(page), link = all.find(n => n.tag === 'button' && n.attrs.text);   /* the (i) beside "Pre-sealed experiment design" has no text: the link is the first button with words */
  link.attrs.onclick();
  return { text: words(page).replace(/\s+/g, ' ').trim(), stamp: all.some(n => /\bstamp\b/.test(n.attrs.class || '') || /<svg/.test(n.attrs.svg || '')), link: link.attrs.text, saved };
}

test('plan page, plan made after the data: no stamp picture, "Save the plan", no seal words', () => {
  const a = planPage(18);
  console.log('plan page, after data  :', a.text, '| stamp picture:', a.stamp, '| file:', a.saved);
  assert.equal(a.stamp, false, 'no stamp picture');
  assert.equal(a.link, 'Save the plan');
  assert.equal(a.saved, 'Silk plan.json');
  assert.match(a.text, new RegExp(`Welch's ANOVA Plan written on ${DAY} Fingerprint `));
  assert.doesNotMatch(a.text, /TRIAL VERSION/);
  /* the line that says this seal is local stays: it claims no external signature or timestamp */
  assert.ok(a.text.includes('Local seal (no external time-stamp)'));
  assert.doesNotMatch(a.text.replace('Local seal (no external time-stamp)', ''), CLAIMS);
});

test('plan page, plan sealed before any data: the stamp, the words and the link are unchanged', () => {
  const b = planPage(0);
  console.log('plan page, before data :', b.text, '| stamp picture:', b.stamp, '| file:', b.saved);
  assert.equal(b.stamp, true);
  assert.equal(b.link, 'Save the sealed plan');
  assert.equal(b.saved, 'Silk sealed plan.json');
  assert.match(b.text, /Welch's ANOVA Pre-sealed experiment design \w{3}, 2[23] Nov 2026, \d\d:\d\d Fingerprint /);
});

test('left list: the status of a plan made after the data is "Plan written"; before any data it stays "Sealed"', () => {
  const c = pageContext(); run(c, 'source/web/i18n.js'); run(c, 'source/web/project.js');
  const status = dataEntered => c.TallyProjects.status({ plan: { answers: {}, sealed: dataEntered == null ? null : sealedWith(dataEntered) }, sheet: null, example: 'silkdiets', result: null }).plan;
  console.log('status, after data     :', status(18)); console.log('status, before data    :', status(0));
  assert.equal(status(18), 'Plan written');
  assert.equal(status(0), 'Sealed');
  assert.equal(status(null), 'Not yet');
});

/* Review of 28 Nov 2026: three more places in arrive.js said "in advance" or "before the data" for a plan made after
   the data: item 3a when the exclusion rules come from a Finish ARRIVE answer, item 7a for a one-sided test and item 7b
   for the log scale. The mouse study with no exclusion rules of its own, an exclusion answer and a one-sided question. */
const { exclusionRules: _none, ...MOUSE_ASKED } = MOUSE;
const asked = seals => { const rows = T.fill({ A: Object.assign({}, MOUSE_ASKED, { direction: 'up' }), design: MOUSE_DESIGN, seals, arrive: { exclusion: ['Sample damaged'] }, stage: 'end', tense: 'past' }); return id => rows.find(r => r.id === id).text; };

test('arrive.js, plan made after the data: items 3a (answered rules), 7a (one-sided) and 7b (log scale)', () => {
  const after = asked({ plan: FP, planAt: '22 Nov 2026', planAfterData: true });
  for (const id of ['3a', '7a', '7b']) console.log(`ARRIVE ${id}, after data`.padEnd(23) + ':', after(id));
  assert.ok(after('3a').startsWith('Exclusion rules: '), after('3a'));
  assert.ok(after('7a').includes('; tests one-sided, as stated in the plan. Software: Tally'), after('7a'));
  assert.ok(after('7b').includes('The log scale was used because positive measures change by proportions. '), after('7b'));
  /* every row arrive.js writes for this study, not only the three */
  const rows = T.fill({ A: Object.assign({}, MOUSE_ASKED, { direction: 'up' }), design: MOUSE_DESIGN, seals: { plan: FP, planAt: '22 Nov 2026', planAfterData: true }, arrive: { exclusion: ['Sample damaged'] }, stage: 'end', tense: 'past' });
  for (const r of rows) if (r.status !== 'missing') assert.doesNotMatch(r.text, CLAIMS, `ARRIVE ${r.id}: ${r.text}`);
});

test('arrive.js, plan stamped before the data: items 3a (answered rules), 7a (one-sided) and 7b (log scale) are unchanged', () => {
  const before = asked({ plan: FP, planAt: '2 November 2026, 14:02' });
  assert.ok(before('3a').startsWith('Exclusion rules set in advance: '), before('3a'));
  assert.ok(before('7a').includes('; tests one-sided, as declared before the data. Software: Tally'), before('7a'));
  assert.ok(before('7b').includes('The log scale was chosen in advance because positive measures change by proportions. '), before('7b'));
});

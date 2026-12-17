// Job dead-paths-3b (6 Dec 2026; Daniel 5 Dec: "the user cannot do all the work, end up there and be told 'cannot run it yet'"): the last groups
// of answer paths that ended at "cannot run this test yet" and needed engine work, each with the chooser's own name (TrialChoice.choose on the
// question flow's facts), the plan, the hand-over and engine, the report and the Result page. Numbers equal statsmodels and SciPy
// (tests/dead-paths-3b-refs.py, .json; R is not installed here, the references build R's sum-to-zero coding by hand).
// E4: a yes or no with two questions and something allowed for: logit2 with the genotype as a main effect (tally/QUESTIONS.md, 6 Dec 2026).
// Run from tally/: node --test tests/dead-paths-3b.test.mjs     MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
import { chromium, openResult } from './wire-three-page.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), tally = path.join(here, '..');
const require = createRequire(import.meta.url);
const web = f => path.join(tally, 'source', 'web', f);
const REF = JSON.parse(fs.readFileSync(path.join(here, 'dead-paths-3b-refs.json'), 'utf8'));

/* the chooser, the families and the plan as the Plan page runs them (as tests/no-dead-ends.test.mjs loads them) */
const ctx = vm.createContext({ console, UI: { el: () => null }, TallyIcons: { svg: () => '' } });
ctx.globalThis = ctx;
const FAMILIES = ['registry.js', ...fs.readdirSync(web('families')).filter(f => f.endsWith('.js') && f !== 'registry.js').sort()].map(f => 'source/web/families/' + f);
for (const f of ['source/web/i18n.js', 'tools/session-tester/choice.js', ...FAMILIES, 'source/web/plan.js']) vm.runInContext(fs.readFileSync(path.join(tally, f), 'utf8'), ctx, { filename: f });
const QF = fs.readFileSync(web('qflow.js'), 'utf8'), at = QF.indexOf('const chosen = ch => ({'), end = QF.indexOf('\n  });', at);
const chosen = vm.runInContext('(() => { const chosen = ' + QF.slice(at + 'const chosen = '.length, end + 5).replace(/;\s*$/, '') + '; return chosen; })()', ctx);
const planOf = c => ctx.TallyPlan.analysis({ groups: Array.from({ length: c.k }, (_, i) => 'g' + (i + 1)), flow: { rows: { work: [], question: [], groups: [] }, choice: c } });

for (const f of ['stats.js', 'i18n.js', 'data.js', 'sheet.js', 'arrive.js']) require(web(f));
const Adapter = require(web('engine-adapter.js')), H = require(web('handover.js')), Report = require(web('report-page.js')), W = require(web('report-writer.js'));
const A = await load();
const X = globalThis.TallySheet, D = globalThis.TallyData;
/* the sheet as the app keeps it, labelled, for the report (as tests/connected-labels.test.mjs) */
function table(o, roles) {
  const names = Object.keys(o), t = D.tableFromText([names.join(',')].concat(o[names[0]].map((_, r) => names.map(n => o[n][r]).join(','))).join('\n'), 'Flies');
  X.applyMeta(t, { cols: names.map(() => ({})), marks: {}, labels: { cols: JSON.parse(JSON.stringify(roles)), sheet: { layout: 'long', differs: 'given', together: false } } });
  return t;
}
const project = (c, groups) => ({ id: 'p', name: 'Flies', title: 'Flies', example: null, plan: { answers: { flow: { rows: { work: [], question: [], groups: [] }, choice: c }, groups }, sealed: null },
  result: { ok: true, at: '2026-12-06T10:00:00.000Z', planned: { id: c.id, control: '' }, primary: { test: c.id } } });
async function reportText(o, roles, c, groups) {
  const r = await Report.compute(table(o, roles), project(c, groups), A, Adapter, X);
  assert.equal(r.reason, undefined, String(r.reason));
  return W.text(W.report(r.plan, r.results, r.data));
}
globalThis.TallyEngineA = A;
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) < tol, `${what}: ${a} against ${b}`);
const BASE = { differs: 'yes', amounts: 'one', second: 'no', when: 'end', cross: 'no', unsure: [], positive: true, sexApart: true, blocks: [], tied: [],
  words: { measure: 'the result', subject: 'fly', subjects: 'flies', holder: 'vial', holders: 'vials', line_one: 'genotype' }, secondInfo: { name: 'diet', levels: 2, crossed: 'yes' },
  reps: null, covariates: [], covariatesNot: [], unitAssumed: [], unitCautions: [], unitNote: '', again: 'nd', recognisable: 'nd', rowUnit: null, holders: { shared: false }, several: null };
const sheetOf = (o, roles) => ({ cols: Object.keys(o).map(name => ({ name, cells: o[name] })), labels: { cols: roles, sheet: { layout: 'long', differs: 'given', together: false } } });

/* ---- E4: yes or no, what is given and sex asked about, the genotype allowed for (the same counts as tests/dead-paths-3b-refs.py) ---- */
const E4F = Object.assign({}, BASE, { kind: 'yesno', sexQ: 'yes', lines: { count: 2, q: 'allow' } });
const E4Y = { 'Control|Female|G1': 3, 'Control|Female|G2': 5, 'Control|Male|G1': 2, 'Control|Male|G2': 4, 'Drug|Female|G1': 6, 'Drug|Female|G2': 8, 'Drug|Male|G1': 5, 'Drug|Male|G2': 8 };
function e4Data(yes = E4Y) {
  const o = { Fly: [], Group: [], Sex: [], Genotype: [], Climbed: [] };
  for (const [k, n] of Object.entries(yes)) { const [g, s, b] = k.split('|'); for (let i = 0; i < 10; i++) { o.Fly.push(`F${o.Fly.length + 1}`); o.Group.push(g); o.Sex.push(s); o.Genotype.push(b); o.Climbed.push(i < n ? 'yes' : 'no'); } }
  return o;
}
const E4R = [{ role: 'id' }, { role: 'given' }, { role: 'kind' }, { role: 'kind', compare: 'allow' }, { role: 'measure' }];
test('E4 yes or no with two questions and the genotype allowed for: the chooser\'s logistic model runs; numbers equal statsmodels; the report names the genotype', async () => {
  const ch = ctx.TrialChoice.choose(E4F), c = chosen(ch);
  assert.equal(ch.id, 'logit2'); assert.equal(ch.factors, 'two'); assert.equal(ch.f2, 'sex');
  assert.match(ch.name, /, allowing for the genotype \(no interaction with it\)$/);
  assert.ok(!ch.cautions.some(x => /is not tested|ignores it/.test(x)), 'neither the second question nor the genotype is dropped');
  const pl = planOf(c); assert.equal(pl.canRun, true, pl.lines.join(' | ')); assert.doesNotMatch(pl.lines.join(' '), /cannot run/);
  const s = sheetOf(e4Data(), E4R), b = H.build(Object.assign(s, { chosen: c, options: { order: ['Control', 'Drug'] } }));
  assert.equal(b.ok, true, JSON.stringify(b).slice(0, 300));
  assert.deepEqual(b.columns.blocks, ['Genotype']);
  const x = await Adapter.run(A, b), pr = x.primary.result;
  assert.equal(pr.ok, true, JSON.stringify(pr).slice(0, 300));
  const e = REF.e4;
  near(pr.interaction.value, e.interaction.lr, 1e-6, 'interaction LR'); near(pr.interaction.p, e.interaction.p, 1e-6, 'interaction P');
  assert.equal(pr.effect.report, 'main_effect');
  /* the Type III likelihood-ratio rows of the two questions (the block is in every fit, never tested) */
  const row = t => pr.test.rows.find(q => q.term === t);
  near(row('factor').value, e.group.lr, 1e-6, 'group LR'); near(row('by').value, e.sex.lr, 1e-6, 'sex LR');
  assert.deepEqual(pr.test.rows.map(q => q.term).sort(), ['by', 'factor', 'factor:by']);
  const k = pr.effect.contrasts[0];
  near(k.estimate, e.or, 1e-5, 'odds ratio'); near(k.p, e.p, 1e-6, 'P'); near(k.ci[0], e.ci[0], 1e-4, 'CI low'); near(k.ci[1], e.ci[1], 1e-4, 'CI high');
  near(k.waldCi[0], e.wald[0], 1e-5, 'Wald low');
  assert.deepEqual(pr.model.blocks.map(q => q.levels), [['G1', 'G2']]);
  const text = await reportText(e4Data(), E4R, c, ['Control', 'Drug']);
  assert.match(text, /logistic model, allowing for genotype as a main effect only, LR/i);
  /* a combination with only yes is refused, never refitted */
  const z = H.build(Object.assign(sheetOf(e4Data(Object.assign({}, E4Y, { 'Drug|Male|G1': 10, 'Drug|Male|G2': 10 })), E4R), { chosen: c, options: { order: ['Control', 'Drug'] } }));
  const zr = (await Adapter.run(A, z)).primary.result;
  assert.equal(zr.ok, false); assert.equal(zr.reason, 'separation');
  /* a genotype that went with one group only cannot be told from the group */
  const conf = e4Data(); conf.Genotype = conf.Group.map(g => (g === 'Control' ? 'G1' : 'G2'));
  const cr = (await Adapter.run(A, H.build(Object.assign(sheetOf(conf, E4R), { chosen: c, options: { order: ['Control', 'Drug'] } })))).primary.result;
  assert.equal(cr.ok, false); assert.equal(cr.reason, 'aliased_terms');
});
test('page E4: the logistic model allowing for the genotype runs on the Result page with the chooser\'s choice', { skip: !chromium && 'no browser' }, async () => {
  const ch = ctx.TrialChoice.choose(E4F), o = e4Data();
  const c = { id: 'logit2', order: ['Control', 'Drug'], cols: Object.keys(o).map(name => ({ name, cells: o[name] })), roles: E4R, choice: chosen(ch) };
  const b = await chromium.launch();
  try {
    const r = await openResult(b, c);
    assert.deepEqual(r.errors, []); assert.equal(r.alert, ''); assert.doesNotMatch(r.pick + r.after, /cannot run/);
    assert.match(r.after, /The model allowed for genotype as a main effect \(no interaction with it was assumed\)\./);
    near(r.result.primary.result.effect.contrasts[0].p, REF.e4.p, 1e-6, 'the page\'s P');
  } finally { await b.close(); }
});

/* ---- E7, N1, N2: two-way with a start value and/or things allowed for (tally/QUESTIONS.md, 6 Dec 2026: Type III, sum-to-zero; equal slopes
   tested; a block that goes with a factor refused; the words name each block and say no block interaction is assumed). The data are the
   reference script's, so the numbers are the same ---- */
const TW = {
  e7: { facts: { kind: 'number', sexQ: 'yes', when: 'startend' }, blocks: [], start: true },
  n1: { facts: { kind: 'number', sexQ: 'yes', when: 'startend', lines: { count: 2, q: 'allow' } }, blocks: ['Genotype'], start: true },
  n2: { facts: { kind: 'number', sexQ: 'allow', second: 'yes', lines: { count: 2, q: 'allow' } }, blocks: ['Batch', 'Genotype'], start: false },
};
function twData(key) {
  const d = REF[key].data, n = d.Group.length, o = { Fly: Array.from({ length: n }, (_, i) => `F${i + 1}`), Group: d.Group, Sex: d.Sex };
  for (const b of TW[key].blocks) o[b] = d[b];
  if (TW[key].start) o['Start (g)'] = d['Start (g)'].map(String);
  o['Mass (g)'] = d['Mass (g)'].map(String);
  return o;
}
const twRoles = key => [{ role: 'id' }, { role: 'given' }, { role: 'kind' }, ...TW[key].blocks.map(() => ({ role: 'kind', compare: 'allow' })), ...(TW[key].start ? [{ role: 'covariate' }] : []), { role: 'measure' }];
for (const key of ['e7', 'n1', 'n2']) {
  test(`${key.toUpperCase()} two-way${TW[key].start ? ' with a start value' : ''}${TW[key].blocks.length ? ', allowing for ' + TW[key].blocks.join(' and ') : ''}: the chooser's choice runs; numbers equal statsmodels; the words name what is allowed for`, async () => {
    const ch = ctx.TrialChoice.choose(Object.assign({}, BASE, TW[key].facts)), c = chosen(ch);
    assert.equal(ch.id, 'twoway'); assert.equal(!!ch.start, TW[key].start); assert.equal((ch.blocks || []).length, TW[key].blocks.length);
    const pl = planOf(c); assert.equal(pl.canRun, true, pl.lines.join(' | ')); assert.doesNotMatch(pl.lines.join(' '), /cannot run/);
    const o = twData(key), b = H.build(Object.assign(sheetOf(o, twRoles(key)), { chosen: c, options: { order: ['Control', 'Drug'] } }));
    assert.equal(b.ok, true, JSON.stringify(b).slice(0, 300));
    assert.equal(b.id, TW[key].start ? 'ancova2' : 'twoway');
    if (TW[key].blocks.length) assert.deepEqual(b.columns.blocks, TW[key].blocks);
    const x = await Adapter.run(A, b), pr = x.primary.result, e = REF[key];
    assert.equal(pr.ok, true, JSON.stringify(pr).slice(0, 300));
    near(pr.interaction.F, e.interaction.F, 1e-8, 'interaction F'); near(pr.interaction.p, e.interaction.p, 1e-8, 'interaction P'); assert.deepEqual(pr.interaction.df, e.interaction.df);
    assert.equal(pr.effect.report, 'main_effect');
    const k = pr.effect.contrasts[0];
    near(k.estimate, e.diff, 1e-8, 'adjusted difference'); near(k.ci[0], e.ci[0], 1e-8, 'CI low'); near(k.ci[1], e.ci[1], 1e-8, 'CI high'); near(k.t, e.t, 1e-6, 't'); near(k.p, e.p, 1e-10, 'P');
    if (TW[key].start) for (const f of ['Group', 'Sex']) {
      const s = pr.checks.find(q => q.id === 'homogeneity_of_slopes' && q.term === (f === 'Group' ? 'group' : 'by') + ':x');
      near(s.value, e['slopes_' + f].F, 1e-8, f + ' slopes F'); near(s.p, e['slopes_' + f].p, 1e-8, f + ' slopes P');
    }
    const text = await reportText(o, twRoles(key), c, ['Control', 'Drug']);
    if (TW[key].start) assert.match(text, /adjusted mean difference, Drug minus Control, at the mean start/i);
    if (TW[key].blocks.length) assert.match(text, new RegExp(`The analysis allowed for ${TW[key].blocks.map(s => s.toLowerCase()).join(" and ")}, with no interaction assumed between ${TW[key].blocks.map(s => s.toLowerCase()).join(" and ")} and the factors\\.`));
    assert.match(text, /Drug minus Control/);
    /* a block that goes with a factor cannot be told from it: refused */
    if (TW[key].blocks.length) {
      const bad = twData(key); bad[TW[key].blocks[0]] = bad.Group.map(g => (g === 'Control' ? 'X1' : 'X2'));
      const r = (await Adapter.run(A, H.build(Object.assign(sheetOf(bad, twRoles(key)), { chosen: c, options: { order: ['Control', 'Drug'] } })))).primary.result;
      assert.equal(r.ok, false); assert.equal(r.reason, 'aliased_terms');
    }
  });
}
test('page N1: two-way ANCOVA allowing for the genotype runs on the Result page with the chooser\'s choice; the slopes check is shown', { skip: !chromium && 'no browser' }, async () => {
  const ch = ctx.TrialChoice.choose(Object.assign({}, BASE, TW.n1.facts)), o = twData('n1');
  const c = { id: 'twoway', order: ['Control', 'Drug'], cols: Object.keys(o).map(name => ({ name, cells: o[name] })), roles: twRoles('n1'), choice: chosen(ch) };
  const b = await chromium.launch();
  try {
    const r = await openResult(b, c);
    assert.deepEqual(r.errors, []); assert.equal(r.alert, ''); assert.doesNotMatch(r.pick + r.after, /cannot run/);
    assert.match(r.after, /no significant interaction between group and sex[^]*The analysis allowed for genotype[.,]/i); assert.doesNotMatch(r.after, /if (x|block1) made/);
    assert.match(r.after, /Equal slopes/);
    near(r.result.primary.result.effect.contrasts[0].estimate, REF.n1.diff, 1e-8, 'the page\'s adjusted difference');
  } finally { await b.close(); }
});

/* polish: a thing allowed for with one level allows for nothing: listed as unused and left out, the same in the three models */
test('a block with one level is listed as unused and left out, the same in two-way ANOVA, two-way ANCOVA and logit2', async () => {
  const d = REF.n2.data, one = d.Group.map(() => 'All');
  const tw = A.twoway({ y: d['Mass (g)'], factor: d.Group, by: d.Sex, k: one }, { response: 'y', factor: 'factor', by: 'by', block: 'k' });
  const tw0 = A.twoway({ y: d['Mass (g)'], factor: d.Group, by: d.Sex }, { response: 'y', factor: 'factor', by: 'by' });
  assert.equal(tw.ok, true, tw.reason); assert.deepEqual(tw.blocks.unused, ['k']); near(tw.interaction.F, tw0.interaction.F, 1e-12, 'twoway F');
  const e = REF.n1.data, one1 = e.Group.map(() => 'All');
  const an = A.ancova2({ y: e['Mass (g)'], group: e.Group, by: e.Sex, x: e['Start (g)'], k: one1 }, { response: 'y', group: 'group', by: 'by', covariate: 'x', blocks: ['k'] });
  const an0 = A.ancova2({ y: e['Mass (g)'], group: e.Group, by: e.Sex, x: e['Start (g)'] }, { response: 'y', group: 'group', by: 'by', covariate: 'x' });
  assert.equal(an.ok, true, an.reason); assert.deepEqual(an.blocks.unused, ['k']); near(an.interaction.F, an0.interaction.F, 1e-12, 'ancova2 F');
  const o = e4Data(), y = o.Climbed.map(v => (v === 'yes' ? 1 : 0)), oneL = y.map(() => 'All');
  const lg = A.logit2({ response: y, factor: o.Group, by: o.Sex, k: oneL }, { response: 'response', factor: 'factor', by: 'by', block: ['k'] });
  const lg0 = A.logit2({ response: y, factor: o.Group, by: o.Sex }, { response: 'response', factor: 'factor', by: 'by' });
  assert.equal(lg.ok, true, lg.reason); assert.deepEqual(lg.model.blocksUnused, ['k']); near(lg.interaction.value, lg0.interaction.value, 1e-9, 'logit2 LR');
});

/* polish: an interaction that is present, with a genotype of three levels: the effect of the group within each sex, at the mean start value, each
   genotype weighted equally; equals statsmodels (tests/dead-paths-3b-refs.py, n3) */
test('N3 two-way ANCOVA with a three-level genotype and a clear interaction: the effect in each sex equals statsmodels, Holm across the two', async () => {
  const ch = ctx.TrialChoice.choose(Object.assign({}, BASE, TW.n1.facts)), c = chosen(ch), d = REF.n3.data, n = d.Group.length;
  const o = { Fly: Array.from({ length: n }, (_, i) => `F${i + 1}`), Group: d.Group, Sex: d.Sex, Genotype: d.Genotype, 'Start (g)': d['Start (g)'].map(String), 'Mass (g)': d['Mass (g)'].map(String) };
  const b = H.build(Object.assign(sheetOf(o, twRoles('n1')), { chosen: c, options: { order: ['Control', 'Drug'] } }));
  assert.equal(b.ok, true, JSON.stringify(b).slice(0, 300));
  const pr = (await Adapter.run(A, b)).primary.result, e = REF.n3;
  assert.equal(pr.ok, true, pr.reason);
  assert.deepEqual(pr.blocks.used[0].levels, ['G1', 'G2', 'G3']);
  near(pr.interaction.F, e.interaction.F, 1e-8, 'interaction F'); assert.deepEqual(pr.interaction.df, e.interaction.df); assert.equal(pr.interaction.present, true);
  assert.equal(pr.effect.report, 'simple_effects');
  for (const r of e.simple) {
    const k = pr.effect.contrasts.find(q => q.at.by === r.sex);
    near(k.estimate, r.diff, 1e-8, r.sex + ' difference'); near(k.ci[0], r.ci[0], 1e-8, r.sex + ' CI low'); near(k.ci[1], r.ci[1], 1e-8, r.sex + ' CI high');
    near(k.t, r.t, 1e-6, r.sex + ' t'); near(k.p, r.p, 1e-12, r.sex + ' P'); near(k.pHolm, r.pHolm, 1e-12, r.sex + ' Holm P');
  }
  const text = await reportText(o, twRoles('n1'), c, ['Control', 'Drug']);
  assert.match(text, /The analysis allowed for genotype, with no interaction assumed between genotype and the factors\./); assert.match(text, /In the female group, /);
});

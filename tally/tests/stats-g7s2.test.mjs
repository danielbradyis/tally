// Job stats-g7-s2 (10 Dec 2026): the screens of rows 7.7 (random slopes with the simplification ladder), 7.8 and 7.18 (the mixed model for repeated
// measures with a covariance pattern chosen before the run) and 7.13 (the generalised linear mixed model), node part: the hand-over of the sheet
// (handover.js g7s2Run) and the engine adapter's run of each, held against the engine tests' stored reference values (R lme4 for the ladder,
// docs/jobs/partly-finish/c/refs/refs-ladder.json; R mmrm 0.3.19 for the MMRM, engine/mixed/test/repeated-refs.json; the exact marginal likelihood by
// SciPy quad for the GLMM, engine/results/test/refs-sb20.json), the unit stated to the engine, the refusals in one sentence, the list's words (never
// "block") and the model choices stated with the result. The page part is tests/stats-g7s2-page.test.mjs.
// Run from tally/: node --test tests/stats-g7s2.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
const require = createRequire(import.meta.url);
const H = require('../source/web/handover.js');
const Reg = require('../source/web/families/registry.js');
require('../source/web/families/mixedmore.js');
const E = require('../source/web/engine-adapter.js');
const L = require('../source/web/test-list.js');
const C = require('../source/web/test-chooser.js');
const A = await load();
const json = p => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const SLOPES = json('../docs/jobs/partly-finish/c/refs/refs-ladder.json').slopes;            /* engine/mixed/test/slopes-ladder.test.mjs */
const MMRM = json('../engine/mixed/test/repeated-refs.json').sets.A;                        /* engine/results/test/repeated.test.mjs */
const GLMM = json('../engine/results/test/refs-sb20.json').glmm;                            /* engine/results/test/sb20.test.mjs */
const GD = json('../docs/jobs/stats-batch-20-2026-12-09/data-sb20.json');
const REFS = json('../docs/jobs/stats-g7-s2-2026-12-10/refs/refs-g7s2.json');                /* NumPy and SciPy, make-refs-g7s2.py */
const EM = String.fromCharCode(0x2014);
const tr = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? String(v[k]) : m));
const near = (got, want, rel, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= 1e-12 + rel * Math.max(1, Math.abs(want)), `${what}: got ${got}, expected ${want}`);

const IDS = ['mixed-slopes-ladder', 'mmrm', 'logmmrm', 'glmm'];
/* a sheet from columns: [{ name, cells, role, sort }], one row per reading */
function sheet(cols, flags = {}) {
  return { cols: cols.map(c => ({ name: c.name, cells: c.cells.map(v => (v === null || v === undefined ? '' : String(v))) })),
    labels: { cols: cols.map(c => Object.assign(c.role ? { role: c.role } : {}, c.sort ? { sort: c.sort } : {})), sheet: Object.assign({ layout: 'long' }, flags) } };
}
const build = (id, sh, chosen = {}, options = {}) => H.build({ cols: sh.cols, labels: sh.labels, chosen: Object.assign({ id, factors: 'one', k: 0 }, chosen), options });
const run = async b => { assert.equal(b.ok, true, b.reason + ' ' + JSON.stringify(b.detail || '')); const r = await E.run(A, b); assert.equal(r.ok, true, r.reason); return r; };
const said = (b, s = { one: 'subject', many: 'subjects' }) => { const w = E.stopWords(b, tr, s); assert.ok(/^No test was run: /.test(w) && !/_|undefined/.test(w), w); assert.ok(!w.includes(EM), 'no long dash'); return w; };
/* the Result page and All the details of a family, drawn with a kit of plain objects, read back as text */
const el = (tag, attrs, ...kids) => ({ tag, attrs: attrs || {}, kids: kids.flat(Infinity) });
const flat = n => (n === null || n === undefined || n === false ? '' : typeof n === 'string' ? n : Array.isArray(n) ? n.map(flat).join(' ')
  : n.kv ? n.kv.map(r => r.join(' ')).join(' ') : [n.attrs && n.attrs.text ? n.attrs.text : ''].concat((n.kids || []).map(flat)).join(' '));
const kit = { el, tr, trn: (n, one, many, v) => tr(n === 1 ? one : many, Object.assign({ n }, v)), kv: rows => ({ kv: rows }), list: a => a.join(', '), editLink: () => null, root: {} };
function page(id, b, r, measure = 'Score', unit = '') {
  const F = Reg.of(id), p = { result: { data: { measure, unitShort: unit }, primary: r.primary, handover: b, planned: { alpha: 0.05 }, input: F.input(b) } };
  const v = F.view(p, kit), d = F.details(p, kit);
  return { words: v.words.join(' '), table: flat(v.table), details: flat(d.data) + ' ' + flat(d.test), d };
}

/* the ladder's data of lme4 (refs-ladder.json slopes): 20 subjects in 2 groups, 8 readings each, two covariates that change within a subject */
const slopes = (extra = {}) => { const d = SLOPES.data; return sheet([{ name: 'Subject', cells: d.s, role: 'id' }, { name: 'Group', cells: d.g, role: 'given' }, { name: 'Dose', cells: d.x1, role: 'covariate' },
  { name: 'Hour', cells: d.x2, role: 'covariate' }, { name: 'Response', cells: d.y, role: 'measure' }], Object.assign({ readings: 'several' }, extra)); };
/* the MMRM's data of R mmrm (repeated-refs.json set A): 60 subjects, 2 arms, 4 visits with drop-out, the start value as covariate */
const visits = () => { const d = MMRM.data; return sheet([{ name: 'Patient', cells: d.id, role: 'id' }, { name: 'Arm', cells: d.arm, role: 'given' }, { name: 'Start', cells: d.base, role: 'covariate' },
  { name: 'Visit', cells: d.visit }, { name: 'Score', cells: d.y, role: 'measure' }], { readings: 'several' }); };
/* the binomial GLMM's data (data-sb20.json binom): 12 sites, each under both treatments, successes out of trials, one covariate */
const sites = () => { const d = GD.binom; return sheet([{ name: 'Site', cells: d.groups.cluster, role: 'id' }, { name: 'Treated', cells: d.factors.treated, role: 'given' }, { name: 'Moisture', cells: d.x.x, role: 'covariate' },
  { name: 'Germinated', cells: d.y, role: 'measure' }, { name: 'Sown', cells: d.trials }], { readings: 'several' }); };

test('registry: the four screens are one listOnly family, each its engine id, on the list with three lines each, in the chooser, never "block"', () => {
  for (const id of IDS) {
    const F = Reg.of(id);
    assert.ok(F && F.id === 'mixedmore', id);
    assert.equal(F.listOnly, true, id + ': never set against Tally\'s choice');
    assert.equal(typeof A[id], 'function', id + ' is an engine id');
    assert.ok(L.ORDER.includes(id), id + ' on the list');
    assert.equal(L.WORDS[id].length, 3, id + ' has its three lines');
    for (const w of L.WORDS[id]) { assert.doesNotMatch(w, /\bblock/i, id + ': list voice rule L34'); assert.ok(!w.includes(EM), id + ': no long dash'); }
    assert.ok(C.BUILT.has(id), id + ' in the chooser');
  }
});

test('picks are strict: the covariance pattern and the distribution are one of their words, the trials a name; anything else is dropped (project.js cleanPicks)', async () => {
  const { default: vm } = await import('node:vm'), fs = await import('node:fs'), path = await import('node:path');
  const web = new URL('../source/web/', import.meta.url).pathname, mem = new Map();
  const ls = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
  mem.set('tally.projects', '{"v":1,"folders":[],"projects":[{"id":"p-1","name":"Visits","plan":{"answers":{}},"picks":{'
    + '"mmrm":{"designCovariance":"ar1","designTime":"Visit","extra":1},"logmmrm":{"designCovariance":"banded"},'
    + '"glmm":{"designFamily":"negative_binomial","designTrials":"Sown"},"glmm2":{"designFamily":"gamma"}}}]}');
  const ctx = vm.createContext({ console, localStorage: ls, crypto: globalThis.crypto }); ctx.globalThis = ctx; ctx.UI = { el: () => ({}) }; ctx.TallyIcons = { svg: () => '' };
  for (const f of ['i18n.js', 'project.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f });
  const picks = ctx.TallyProjects.load().projects[0].picks;
  assert.equal(JSON.stringify(picks), JSON.stringify({ mmrm: { designTime: 'Visit', designCovariance: 'ar1' }, glmm: { designFamily: 'negative_binomial', designTrials: 'Sown' } }));
});

test('7.7 random slopes: the planned structure (intercept and both slopes for each subject) fits at rung 1 with the coefficients and REML criterion of lme4; 20 subjects', async () => {
  const b = build('mixed-slopes-ladder', slopes(), {}, { order: ['ctl', 'trt'] });
  assert.equal(b.ok, true, b.reason);
  assert.deepEqual(b.input.model.random, [{ group: 's', slopes: ['c0', 'c1'] }], 'a slope for each covariate that changes within a subject; none for the group, which does not');
  assert.equal(b.unit.n, 20); assert.equal(b.unit.rows, 160); assert.equal(b.unit.column, 'Subject'); assert.deepEqual(b.unit.design.slopes, ['Dose', 'Hour']);
  const r = await run(b), pr = r.primary.result, ref = SLOPES.reml.max;
  assert.equal(pr.ok, true, pr.reason); assert.equal(pr.analysis, 'mixed-slopes-ladder'); assert.equal(pr.rung, 1); assert.equal(pr.structure, 'maximal');
  ref.fixef.forEach((v, j) => near(pr.fit.coefficients[j], v, 1e-6, 'coefficient ' + ref.names[j]));
  near(pr.fit.criterion, ref.crit, 1e-8, 'REML criterion');
  const q = pr.fit.tests.find(t => t.ok && t.name === 'g');
  assert.ok(q, 'the group effect is the one coefficient g'); assert.equal(q.method, 'kenward-roger');
  const w = page('mixed-slopes-ladder', b, r, 'Response');
  assert.match(w.words, /The planned random structure was fitted, across 20 subjects\./);
  assert.doesNotMatch(w.words + w.table + w.details, /\brung/i, 'no internal jargon');
  assert.match(w.words, /Response was higher in the trt group than in the ctl group \(mean difference, trt minus ctl: [\d.−]+/);
  assert.match(w.words, /Kenward-Roger t\([\d.]+\) = [\d.−]+, P\s[=<]\s[\d.]+/);
  assert.match(w.table, /Slope of Dose for each subject/); assert.match(w.details, /Used/);   /* fix round 1: the steps in the details while step 1 is used */
  assert.match(w.details, /Random structure As planned, with correlations/);
  assert.ok(!w.words.includes(EM) && !w.table.includes(EM));
});

test('7.7 refusals: 3 groups, nothing that changes within a subject, the holder the unit, each subject read once', () => {
  const d = SLOPES.data, three = d.g.map((g, i) => (g === 'trt' && i % 2 ? 'high' : g));
  const b3 = build('mixed-slopes-ladder', sheet([{ name: 'Subject', cells: d.s, role: 'id' }, { name: 'Group', cells: three, role: 'given' }, { name: 'Dose', cells: d.x1, role: 'covariate' }, { name: 'Response', cells: d.y, role: 'measure' }], { readings: 'several' }));
  assert.equal(b3.ok, false); assert.equal(b3.reason, 'g7s2_two_groups'); assert.match(said(b3), /this model compares exactly 2 groups/);
  const flatSheet = sheet([{ name: 'Subject', cells: d.s, role: 'id' }, { name: 'Group', cells: d.g, role: 'given' }, { name: 'Response', cells: d.y, role: 'measure' }], { readings: 'several' });
  const b0 = build('mixed-slopes-ladder', flatSheet); assert.equal(b0.ok, false); assert.equal(b0.reason, 'g7s2_no_slope');
  assert.match(said(b0), /neither the group nor any covariate changes within a subject, so there is no random slope to fit/);
  const cage = d.s.map(s => 'cage' + (Number(String(s).replace(/\D/g, '')) % 4));
  const held = sheet([{ name: 'Cage', cells: cage, role: 'holder' }, { name: 'Subject', cells: d.s, role: 'id' }, { name: 'Group', cells: d.g, role: 'given' }, { name: 'Dose', cells: d.x1, role: 'covariate' }, { name: 'Response', cells: d.y, role: 'measure' }],
    { together: true, reached: 'holder', readings: 'several' });
  const bh = build('mixed-slopes-ladder', held); assert.equal(bh.ok, false); assert.equal(bh.reason, 'g7s2_unit_is_holder');
  assert.match(said(bh), /the holders are the units of this design/);
  const once = sheet([{ name: 'Subject', cells: d.s.map((_, i) => 'p' + i), role: 'id' }, { name: 'Group', cells: d.g, role: 'given' }, { name: 'Dose', cells: d.x1, role: 'covariate' }, { name: 'Response', cells: d.y, role: 'measure' }]);
  const b1 = build('mixed-slopes-ladder', once); assert.equal(b1.ok, false); assert.ok(['g7s2_one_reading_each', 'g7s2_no_slope'].includes(b1.reason), b1.reason);
});

test('7.8 and 7.18 MMRM, unstructured: interaction F, ddf and P, the first-visit pair and the covariance as R mmrm (Kenward-Roger linear, 1e-6); stated on Result and details', async () => {
  const b = build('mmrm', visits(), { designTime: 'Visit' }, { order: ['A', 'B'] });
  assert.equal(b.ok, true, b.reason);
  assert.equal(b.options.structure, 'unstructured', 'unstructured unless another pattern is chosen'); assert.deepEqual(b.options.covariates, ['c0']);
  assert.equal(b.unit.n, 60); assert.equal(b.unit.column, 'Patient');
  const r = await run(b), pr = r.primary.result, c = MMRM.cases.unstructured;
  assert.equal(pr.ok, true, pr.reason); assert.equal(pr.analysis, 'mmrm'); assert.equal(pr.model.residualCovariance, 'unstructured');
  near(pr.test.value, c.kr.F, 1e-6, 'F'); near(pr.test.df[1], c.kr.ddf, 1e-6, 'ddf'); assert.equal(pr.test.df[0], c.kr.ndf); near(pr.test.p, c.kr.p, 1e-6, 'P');
  near(pr.effect.pairs[0].se, c.one[2].se, 1e-6, 'V1 SE');
  pr.covariance.matrix.forEach((row, i) => row.forEach((v, j) => near(v, c.Sigma[i][j], 1e-6, `Sigma ${i},${j}`)));
  const w = page('mmrm', b, r);
  /* the main result is the contrast at the last visit (its t); the interaction is secondary, after it (ruling of 10 Dec 2026) */
  const lv = pr.lastVisit, q = lv.pairs[0], atLast = pr.effect.pairs[pr.effect.atLastTime.pairs[0]];
  assert.equal(lv.role, 'primary'); assert.equal(lv.time, 'V4'); assert.equal(lv.test, null); assert.equal(lv.adjustment, null);
  near(q.estimate, atLast.estimate, 1e-12, 'the same contrast as the pair at V4'); near(q.p, atLast.p, 1e-12, 'its unadjusted P');
  assert.match(w.words, /^At the last visit \(V4\), in 60 patients, score was higher in the B group than in the A group \(mean difference, B minus A: [\d.−]+, 95% CI [\d.−]+ to [\d.−]+; Kenward-Roger t\([\d.]+\) = [\d.−]+, P\s[=<]\s[\d.]+\)\. In the secondary analysis, the course of score over the 4 visits did not differ significantly between the groups \(group × visit interaction: F\(3, [\d.]+\) = 0\.914, P = [\d.]+\)\./);
  assert.ok(w.words.indexOf('At the last visit') < w.words.indexOf('secondary analysis'));
  assert.match(w.table, /Covariance over the visits: Unstructured, chosen before the run\./);
  assert.match(w.details, /Covariance pattern Unstructured \(chosen before the run\)/);
  assert.match(w.details, /adjusted for Start/);
});

test('7.8 covariance patterns: the pattern chosen on "You chose" goes to the engine and gives R mmrm\'s F (AR(1), compound symmetry, Toeplitz)', async () => {
  for (const st of ['ar1', 'compound-symmetry', 'toeplitz']) {
    const b = build('mmrm', visits(), { designTime: 'Visit', designCovariance: st }, { order: ['A', 'B'] });
    assert.equal(b.options.structure, st);
    const pr = (await run(b)).primary.result;
    assert.equal(pr.model.residualCovariance, st); near(pr.test.value, MMRM.cases[st].kr.F, 1e-6, st + ' F');
  }
  const r = await run(build('mmrm', visits(), { designTime: 'Visit', designCovariance: 'ar1' }, { order: ['A', 'B'] }));
  assert.match(page('mmrm', build('mmrm', visits(), { designTime: 'Visit', designCovariance: 'ar1' }, { order: ['A', 'B'] }), r).table, /Covariance over the visits: First-order autoregressive, AR\(1\), chosen before the run\./);
});

test('7.8 and 7.18 refusals: no visit column, a pattern not in the list, the holder the unit, a value at zero on logs; the log model runs on ratios', async () => {
  const bt = build('mmrm', visits()); assert.equal(bt.ok, false); assert.equal(bt.reason, 'g7s2_time_missing'); assert.match(said(bt), /choose the column of the visits first/);
  assert.equal(Reg.of('mmrm').asks('g7s2_time_missing'), true, 'the "You chose" page shows the form');
  const bp = build('mmrm', visits(), { designTime: 'Visit', designCovariance: 'banded' }); assert.equal(bp.ok, false); assert.equal(bp.reason, 'g7s2_bad_pattern');
  const d = MMRM.data, ward = d.id.map(s => 'w' + (Number(String(s).replace(/\D/g, '')) % 5));
  const held = sheet([{ name: 'Ward', cells: ward, role: 'holder' }, { name: 'Patient', cells: d.id, role: 'id' }, { name: 'Arm', cells: d.arm, role: 'given' }, { name: 'Visit', cells: d.visit }, { name: 'Score', cells: d.y, role: 'measure' }],
    { together: true, reached: 'holder', readings: 'several' });
  const bh = build('mmrm', held, { designTime: 'Visit' }); assert.equal(bh.ok, false); assert.equal(bh.reason, 'g7s2_unit_is_holder');
  const zero = d.y.map((v, i) => (i === 3 ? 0 : v));
  const bz = build('logmmrm', sheet([{ name: 'Patient', cells: d.id, role: 'id' }, { name: 'Arm', cells: d.arm, role: 'given' }, { name: 'Visit', cells: d.visit }, { name: 'Score', cells: zero, role: 'measure' }], { readings: 'several' }), { designTime: 'Visit' });
  assert.equal(bz.ok, false); assert.equal(bz.reason, 'not_positive');
  const pr = (await run(build('logmmrm', visits(), { designTime: 'Visit' }, { order: ['A', 'B'] }))).primary.result;
  assert.equal(pr.ok, true, pr.reason); assert.equal(pr.analysis, 'mmrm'); assert.equal(pr.scale, 'log'); assert.equal(pr.effect.kind, 'ratio');
  assert.equal(Reg.of('logmmrm').plannedAs({ id: 'logmmrm' }, pr), true);
});

test('7.13 GLMM, binomial with trials: AGQ 25 equals the exact marginal likelihood (SciPy quad, refs-sb20.json); the site the unit; the distribution stated', async () => {
  const b = build('glmm', sites(), { designFamily: 'binomial', designTrials: 'Sown' }, { order: ['no', 'yes'] });
  assert.equal(b.ok, true, b.reason);
  assert.deepEqual(b.options, { family: 'binomial', nAGQ: 25, ddf: 'between-within' }); assert.equal(b.unit.n, 12); assert.equal(b.unit.column, 'Site');
  assert.deepEqual(Object.keys(b.input.data.x), ['g', 'c0']); assert.deepEqual(Object.keys(b.input.data.groups), ['u']);
  const r = await run(b), pr = r.primary.result, ref = GLMM.binom.exact;
  assert.equal(pr.ok, true, pr.reason); assert.equal(pr.analysis, 'glmm'); assert.equal(pr.family, 'binomial'); assert.equal(pr.link, 'logit'); assert.equal(pr.nAGQ, 25);
  near(pr.logLik, ref.logLik, 1e-6, 'log-likelihood');
  /* the engine's order: intercept, then the x columns; the reference's: intercept, x, treated yes */
  const by = Object.fromEntries(pr.fixed.map(f => [f.name, f]));
  near(by['(Intercept)'].estimate, ref.beta[0], 1e-4, 'intercept'); near(by.c0.estimate, ref.beta[1], 1e-4, 'moisture'); near(by.g.estimate, ref.beta[2], 1e-4, 'treated yes against no');
  near(by.g.se, ref.se[2], 1e-3, 'SE of the group'); near(pr.varcomp[0].sd, ref.sd[0], 1e-4, 'SD between sites'); assert.equal(pr.parameters, ref.k);
  const w = page('glmm', b, r, 'Germinated');
  /* the group changes within each site: t on the within degrees of freedom, rows minus sites minus the 2 columns that change within a site (refs-g7s2.json) */
  const RB = REFS.glmmBinom;
  assert.equal(by.g.df, RB.df); assert.equal(by.g.level, 'within'); near(by.g.pT, RB.p, 2e-3, 'P on t'); near(by.g.ciT[0], RB.ci[0], 2e-3, 'CI low'); near(by.g.ciT[1], RB.ci[1], 2e-3, 'CI high');
  assert.match(w.words, new RegExp(`The odds of a success in yes were [\\d.]+ times those in no, allowing for variation between the 12 sites \\(95% CI [\\d.]+ to [\\d.]+; t\\(${RB.df}\\) = [\\d.]+, P = [\\d.<]+\\)\\.`));
  assert.doesNotMatch(w.words + w.table, /\bz = |Wald/, 'never a Wald z');
  assert.match(w.table, /Generalised linear mixed model, binomial distribution, logit link, chosen before the run\./);
  assert.match(w.details, /Distribution Binomial, logit link \(chosen before the run\)/);
});

test('7.13 GLMM, Poisson: the hand-over gives the engine the counts, the group as one 0/1 column and the unit as the random intercept, exactly as a direct call', async () => {
  const d = GD.pois, grp = d.groups.cluster.map(c => (Number(String(c).replace(/\D/g, '')) % 2 ? 'A' : 'B'));
  const sh = sheet([{ name: 'Plot', cells: d.groups.cluster, role: 'holder' }, { name: 'Treatment', cells: grp, role: 'given' }, { name: 'Cover', cells: d.x.x, role: 'covariate' }, { name: 'Count', cells: d.y, role: 'measure' }],
    { together: true, reached: 'holder' });
  const b = build('glmm', sh, { designFamily: 'poisson' }, { order: ['A', 'B'] });
  assert.equal(b.ok, true, b.reason); assert.equal(b.unit.level, 'holder'); assert.equal(b.unit.n, 15);
  const r = await run(b), pr = r.primary.result;
  const direct = A.glmm({ y: d.y, x: { g: grp.map(g => (g === 'B' ? 1 : 0)), c0: d.x.x }, groups: { u: d.groups.cluster.map(String) } }, { family: 'poisson', nAGQ: 25 });
  assert.equal(pr.ok, true, pr.reason); near(pr.logLik, direct.logLik, 1e-9, 'log-likelihood'); near(pr.fixed[1].estimate, direct.fixed[1].estimate, 1e-9, 'group');
  assert.ok(pr.overdispersion && Number.isFinite(pr.overdispersion.ratio), 'the Pearson check of a Poisson model');
});

test('7.13 refusals: no distribution chosen, one row per holder, counts that are not whole, three groups, binomial with no trials column', () => {
  const d = GD.pois, grp = d.groups.cluster.map(c => (Number(String(c).replace(/\D/g, '')) % 2 ? 'A' : 'B'));
  const mk = (y, g, flags = { together: true, reached: 'holder' }, hold = d.groups.cluster) => sheet([{ name: 'Plot', cells: hold, role: 'holder' }, { name: 'Treatment', cells: g, role: 'given' }, { name: 'Count', cells: y, role: 'measure' }], flags);
  const bf = build('glmm', mk(d.y, grp)); assert.equal(bf.ok, false); assert.equal(bf.reason, 'g7s2_family_missing'); assert.match(said(bf), /choose the distribution first/);
  assert.equal(Reg.of('glmm').asks('g7s2_family_missing'), true);
  const one = build('glmm', mk(d.y, grp, { together: true, reached: 'holder' }, d.y.map((_, i) => 'p' + i)), { designFamily: 'poisson' });
  assert.equal(one.ok, false); assert.equal(one.reason, 'g7s2_no_clusters');
  const bc = build('glmm', mk(d.y.map((v, i) => (i === 0 ? v + 0.5 : v)), grp), { designFamily: 'negative_binomial' }); assert.equal(bc.ok, false); assert.equal(bc.reason, 'g7s2_not_counts');
  const b3 = build('glmm', mk(d.y, grp.map((g, i) => (i % 7 === 0 ? 'C' : g))), { designFamily: 'poisson' }); assert.equal(b3.ok, false); assert.equal(b3.reason, 'g7s2_two_groups');
  const bt = build('glmm', mk(d.y, grp), { designFamily: 'binomial' }); assert.equal(bt.ok, false); assert.equal(bt.reason, 'g7s2_trials_missing');
});

test('the list\'s reasons for these tests say what is needed in the user\'s words, never a code', () => {
  for (const id of IDS) for (const f of [{ k: 1 }, { k: 3 }, { code: 'g7s2_unit_is_holder' }, { code: 'g7s2_no_slope' }, { code: 'g7s2_no_clusters' }, { code: '' }]) {
    const w = L.reason(id, Reg.test ? Reg.test(id) : null, Object.assign({ many: 'plants', one: 'plant', measures: 1, units: 0 }, f), tr);
    assert.ok(typeof w === 'string' && /^Needs /.test(w) && !/_|\{/.test(w) && !w.includes(EM) && !/\bblock/i.test(w), id + ': ' + w);
  }
});

/* ---------------- phase 2 (11 Dec 2026): the ruling of 10 Dec 2026 (STATS-DECISIONS.md "G7-S2 MMRM, covariates and GLMM test") ---------------- */
const mmrmSheet = d => sheet([{ name: 'Subject', cells: d.id, role: 'id' }, { name: 'Group', cells: d.g, role: 'given' }, { name: 'Visit', cells: d.t }, { name: 'Score', cells: d.y, role: 'measure' }], { readings: 'several' });

test('ruling 1, 2 groups: the MMRM\'s main result is the Kenward-Roger t at the last visit, equal on complete data to the pooled t on N − 2 df (SciPy)', async () => {
  const R2 = REFS.mmrm.two, b = build('mmrm', mmrmSheet(R2.data), { designTime: 'Visit' }, { order: ['A', 'B'] });
  const r = await run(b), pr = r.primary.result, q = pr.lastVisit.pairs[0], ref = R2.last.pairs[0];
  assert.equal(pr.lastVisit.time, '4'); assert.deepEqual(q.groups, ['B', 'A']);
  near(q.estimate, ref.estimate, 1e-6, 'difference'); near(q.se, ref.se, 1e-6, 'SE'); near(q.df, ref.df, 1e-6, 'df'); near(q.t, ref.t, 1e-6, 't'); near(q.p, ref.p, 1e-6, 'P');
  near(q.ci[0], ref.ci[0], 1e-6, 'CI low'); near(q.ci[1], ref.ci[1], 1e-6, 'CI high');
  const w = page('mmrm', b, r);
  assert.match(w.words, /^At the last visit \(4\), in 20 subjects, score was higher in the B group than in the A group \(mean difference, B minus A: [\d.−]+, 95% CI/);
  assert.match(w.details, /the main result is the group contrast at the last visit/);
});

test('ruling 1, 3 groups: the joint F at the last visit (one-way F on complete data, SciPy), then every pair there, Holm-adjusted; the interaction secondary', async () => {
  const R3 = REFS.mmrm.three, b = build('mmrm', mmrmSheet(R3.data), { designTime: 'Visit' }, { order: ['A', 'B', 'C'] });
  const r = await run(b), pr = r.primary.result, lv = pr.lastVisit;
  assert.equal(lv.adjustment, 'holm'); assert.equal(lv.test.of, 'groups_at_last_visit');
  near(lv.test.value, R3.last.F.value, 1e-6, 'F'); assert.deepEqual(lv.test.df.map(v => Math.round(v * 1e6) / 1e6), R3.last.F.df); near(lv.test.p, R3.last.F.p, 1e-6, 'P of F');
  assert.equal(lv.pairs.length, 3);
  lv.pairs.forEach((q, k) => { const ref = R3.last.pairs[k]; assert.deepEqual(q.groups, ref.groups); near(q.estimate, ref.estimate, 1e-6, 'pair ' + k); near(q.p, ref.p, 1e-6, 'P ' + k); near(q.pHolm, ref.pHolm, 1e-6, 'Holm ' + k); });
  const w = page('mmrm', b, r);
  assert.match(w.words, /^At the last visit \(3\), score differed among the 3 groups, across 24 subjects \(Kenward-Roger F\(2, 21\) = [\d.]+, P\s[=<]\s[\d.]+; pairwise comparisons in the table are Holm-adjusted\)\. In the secondary analysis, /);
  assert.match(w.table, /Pair at 3/); assert.match(w.table, /P \(Holm\)/);
  assert.match(w.details, /Each group against A at each visit \(secondary\)/);
  assert.equal(Reg.of('mmrm').planCount('mmrm', { alpha: 0.05 }, tr).level, 'Significance level 0.05, the groups at the last visit');
});

test('ruling 2: the MMRM and log MMRM refuse a covariate that changes within a subject, naming it; the ladder and the GLMM keep one', () => {
  const d = MMRM.data, dose = d.y.map((_, i) => String(i % 3));
  const sh = sheet([{ name: 'Patient', cells: d.id, role: 'id' }, { name: 'Arm', cells: d.arm, role: 'given' }, { name: 'Dose', cells: dose, role: 'covariate' }, { name: 'Visit', cells: d.visit }, { name: 'Score', cells: d.y, role: 'measure' }], { readings: 'several' });
  for (const id of ['mmrm', 'logmmrm']) {
    const b = build(id, sh, { designTime: 'Visit' }); assert.equal(b.ok, false, id); assert.equal(b.reason, 'g7s2_covariate_varies'); assert.equal(b.detail.column, 'Dose');
    assert.match(said(b, { one: 'patient', many: 'patients' }), /Dose changes from visit to visit within one patient, and this model takes only covariates measured once, before the first visit/);
  }
  /* the baseline covariate (one value per patient) runs, as in the tests above; 1 and 1.0 are one value */
  const start = d.base.map((v, i) => (i % 2 ? String(v) : String(v) + (String(v).includes('.') ? '0' : '.0')));
  const ok = build('mmrm', sheet([{ name: 'Patient', cells: d.id, role: 'id' }, { name: 'Arm', cells: d.arm, role: 'given' }, { name: 'Start', cells: start, role: 'covariate' }, { name: 'Visit', cells: d.visit }, { name: 'Score', cells: d.y, role: 'measure' }], { readings: 'several' }), { designTime: 'Visit' });
  assert.equal(ok.ok, true, ok.reason);
  assert.equal(build('mixed-slopes-ladder', slopes(), {}, { order: ['ctl', 'trt'] }).ok, true, 'the ladder keeps covariates that change within a subject');
  assert.equal(build('glmm', sites(), { designFamily: 'binomial', designTrials: 'Sown' }, { order: ['no', 'yes'] }).ok, true, 'the GLMM keeps them');
  /* the "You chose" page names it before the run */
  const scr = Reg.of('mmrm').screen({ rows: [], order: ['A', 'B'], groupCol: 'Arm', measureCol: 'Score', idCol: 'Patient', holder: '', time: 'Visit', times: [], covs: ['Dose'], covVaries: ['Dose'], slopes: [], pattern: 'unstructured' },
    { id: 'mmrm' }, { tr, el, list: a => a.join(', ') });
  const bad = scr.checks.find(c => c[0] === false && /Dose changes/.test(c[1]));
  assert.ok(bad && bad[2] && bad[3] === 'alert', 'a check row with its id and role=alert'); assert.equal(scr.ready, false);
});

test('ruling 3: the GLMM group effect is a t on units − 2 df when the group belongs to each unit (exact marginal likelihood by SciPy quad, then SciPy t), never a Wald z', async () => {
  const G = REFS.glmmPois, sh = sheet([{ name: 'Plot', cells: G.data.u, role: 'holder' }, { name: 'Treatment', cells: G.data.g.map(v => (v ? 'B' : 'A')), role: 'given' }, { name: 'Count', cells: G.data.y, role: 'measure' }], { together: true, reached: 'holder' });
  const b = build('glmm', sh, { designFamily: 'poisson' }, { order: ['A', 'B'] }), r = await run(b), pr = r.primary.result, g = pr.fixed.find(f => f.name === 'g');
  assert.equal(pr.ddf.method, 'between_within'); assert.equal(pr.ddf.units, 10);
  assert.equal(g.level, 'between'); assert.equal(g.df, G.t.df); assert.equal(G.t.df, 8, 'units minus 2');
  near(pr.logLik, G.exact.logLik, 1e-6, 'log-likelihood'); near(g.estimate, G.exact.beta[1], 1e-4, 'group'); near(g.se, G.exact.seGroup, 1e-3, 'SE');
  near(g.pT, G.t.p, 2e-3, 'P on t(8)'); near(g.ratioCiT[0], G.t.ratioCi[0], 2e-3, 'CI low'); near(g.ratioCiT[1], G.t.ratioCi[1], 2e-3, 'CI high');
  assert.ok(g.pT > g.p, 'the t test is less liberal than the z it replaces');
  const w = page('glmm', b, r, 'Count');
  assert.match(w.words, / \(95% CI [\d.]+ to [\d.]+; t\(8\) = [\d.−]+, P = [\d.<]+\)\./);
  assert.match(w.table, /The group is tested by t on 8 degrees of freedom \(between-within/);
  assert.match(w.details, /t tests on between-within degrees of freedom \(Li and Redden 2015\)/);
});

test('ruling 4: a GLMM whose unit is the holder, with several rows of one subject, is refused (until row 7.15); the page says so first', () => {
  const plot = [], subj = [], grp = [], y = [];
  for (let h = 0; h < 6; h++) for (let s = 0; s < 2; s++) for (let k = 0; k < 3; k++) { plot.push('p' + h); subj.push('s' + h + s); grp.push(h % 2 ? 'B' : 'A'); y.push((h + s + k) % 5); }
  const sh = sheet([{ name: 'Plot', cells: plot, role: 'holder' }, { name: 'Plant', cells: subj, role: 'id' }, { name: 'Treatment', cells: grp, role: 'given' }, { name: 'Count', cells: y, role: 'measure' }], { together: true, reached: 'holder', readings: 'several' });
  const b = build('glmm', sh, { designFamily: 'poisson' }, { order: ['A', 'B'] });
  assert.equal(b.ok, false); assert.equal(b.reason, 'g7s2_rows_within_subject'); assert.equal(b.detail.column, 'Plot');
  assert.match(said(b, { one: 'plant', many: 'plants' }), /Plot is the unit, and one plant gives several rows; this model takes one level of grouping only/);
  const scr = Reg.of('glmm').screen({ rows: [], order: ['A', 'B'], groupCol: 'Treatment', measureCol: 'Count', idCol: 'Plant', holder: 'Plot', unitCol: 'Plot', glmmHolder: true, family: 'poisson', times: [], covs: [], slopes: [] },
    { id: 'glmm' }, { tr, el, list: a => a.join(', ') });
  assert.ok(scr.checks.some(c => c[0] === false && /several plants share a plot/.test(c[1]) && c[3] === 'alert'));
});

test('ruling 5: the screen and the run decide the ladder\'s slopes the same way (numbers as numbers): 1 and 1.0 within a subject are no slope', () => {
  const d = SLOPES.data, first = new Map(), dose = d.s.map((s, i) => { if (!first.has(s)) first.set(s, d.x1[i]); return first.get(s); });
  const text = dose.map((v, i) => (i % 2 ? Number(v).toFixed(3) : String(v)));   /* one value per subject, written two ways */
  const sh = sheet([{ name: 'Subject', cells: d.s, role: 'id' }, { name: 'Group', cells: d.g, role: 'given' }, { name: 'Dose', cells: text, role: 'covariate' }, { name: 'Hour', cells: d.x2, role: 'covariate' }, { name: 'Response', cells: d.y, role: 'measure' }], { readings: 'several' });
  const arg = { cols: sh.cols, labels: sh.labels, chosen: { id: 'mixed-slopes-ladder', factors: 'one', k: 0 }, options: { order: ['ctl', 'trt'] } };
  const b = H.build(arg), u = H.g7Units(arg);
  assert.equal(b.ok, true, b.reason); assert.deepEqual(b.unit.design.slopes, ['Hour']); assert.deepEqual(u.slopes, ['Hour'], 'the page reads the hand-over\'s own slopes');
  assert.equal(u.n, 20); assert.equal(u.per.reduce((a, q) => a + q.n, 0), 20);
});

test('ruling 6: Poisson and negative binomial GLMMs say no exposure offset is used, on Result, details and Report; binomial does not', async () => {
  const d = GD.pois, grp = d.groups.cluster.map(c => (Number(String(c).replace(/\D/g, '')) % 2 ? 'A' : 'B'));
  const sh = sheet([{ name: 'Plot', cells: d.groups.cluster, role: 'holder' }, { name: 'Treatment', cells: grp, role: 'given' }, { name: 'Count', cells: d.y, role: 'measure' }], { together: true, reached: 'holder' });
  const b = build('glmm', sh, { designFamily: 'poisson' }, { order: ['A', 'B'] }), r = await run(b), w = page('glmm', b, r, 'Count');
  for (const part of [w.table, w.details]) assert.match(part, /No exposure offset is used/);
  const F = Reg.of('glmm'), kitR = { tr, R: () => r, rich: tr, row: (a, c) => [a, c] }, c = { test: 'glmm', measures: [{ name: 'Count', key: 'k' }], alpha: 0.05 };
  assert.match(F.reportDoc.results(c, kitR).paragraphs[0].map(t => (typeof t === 'string' ? t : t.text)).join(''), /No exposure offset is used/);
  assert.match(F.reportDoc.methodName(c, kitR), /no exposure offset/);
  const wb = page('glmm', build('glmm', sites(), { designFamily: 'binomial', designTrials: 'Sown' }, { order: ['no', 'yes'] }), await run(build('glmm', sites(), { designFamily: 'binomial', designTrials: 'Sown' }, { order: ['no', 'yes'] })), 'Germinated');
  assert.doesNotMatch(wb.table + wb.details, /exposure offset/);
});

test('ruling 7: the covariance patterns of the screen, the hand-over, the picks and the engine are one list, in the engine\'s order', async () => {
  const { STRUCTURES } = await import('../engine/mixed/repeated.mjs');
  assert.deepEqual([...Reg.of('mmrm').patterns], [...STRUCTURES], 'screen');
  assert.deepEqual([...H.g7s2Patterns], [...STRUCTURES], 'hand-over');
  const vm = await import('node:vm'), src = readFileSync(new URL('../source/web/project.js', import.meta.url), 'utf8'), from = src.indexOf('  const PICK_BAD'), to = src.indexOf('  function cleanFigures');
  const clean = vm.runInNewContext(`const isRec = v => v !== null && typeof v === 'object' && !Array.isArray(v);\n${src.slice(from, to)}\ncleanPicks`);
  for (const st of STRUCTURES) assert.equal(JSON.parse(JSON.stringify(clean({ mmrm: { designCovariance: st } }))).mmrm.designCovariance, st, 'picks keep ' + st);
  assert.equal(clean({ mmrm: { designCovariance: 'banded' } }), null, 'picks drop a pattern the engine lacks');
});

test('lessons: refusal codes have their own words; the unit and n on "You chose" are the hand-over\'s; sheet plurals; no long dash or jargon', () => {
  const body = readFileSync(new URL('../source/web/engine-adapter.js', import.meta.url), 'utf8');
  for (const code of ['g7s2_covariate_varies', 'g7s2_rows_within_subject']) {
    const w = (body.match(new RegExp(`^\\s*${code}: '([^']*)'`, 'm')) || [])[1]; assert.ok(w, code);
    assert.equal(body.split(`'${w}'`).length, 2, code + ': its words are its own');
  }
  const had = globalThis.TallySheet; globalThis.TallySheet = { plural: w => (w === 'mouse' ? 'mice' : w + 's') };
  const ids = [], grp = [], t = [], y = [];
  for (let m = 0; m < 8; m++) for (let v = 1; v <= 3; v++) { ids.push('m' + m); grp.push(m < 4 ? 'A' : 'B'); t.push(String(v)); y.push(10 + m / 3 + v * (m < 4 ? 1 : 1.4) + ((m * v) % 3) / 5); }
  const sh = sheet([{ name: 'Mouse', cells: ids, role: 'id' }, { name: 'Group', cells: grp, role: 'given' }, { name: 'Day', cells: t }, { name: 'Weight', cells: y, role: 'measure' }], { readings: 'several' });
  const u = H.g7Units({ cols: sh.cols, labels: sh.labels, chosen: { id: 'mmrm', factors: 'one', k: 0, designTime: 'Day' }, options: { order: ['A', 'B'] } });
  assert.equal(u.column, 'Mouse'); assert.equal(u.n, 8); assert.deepEqual(u.per, [{ group: 'A', n: 4 }, { group: 'B', n: 4 }]);
  const scr = Reg.of('mmrm').screen({ rows: [], order: ['A', 'B'], groupCol: 'Group', measureCol: 'Weight', idCol: 'Mouse', holder: '', time: 'Day', times: [], covs: [], covVaries: [], slopes: [], pattern: 'unstructured', units: u },
    { id: 'mmrm' }, { tr, el, list: a => a.join(', ') });
  const line = scr.checks.map(c => c[1]).join(' | ');
  assert.match(line, /8 mice, 4 in A, 4 in B/); assert.match(scr.heads[2], /^Mouse:/);
  globalThis.TallySheet = had;
  const src = readFileSync(new URL('../source/web/families/mixedmore.js', import.meta.url), 'utf8');
  assert.ok(!src.includes(EM)); assert.doesNotMatch(src, /tr\('[^']*\brung\b/i, 'no "rung" in any visible word');
});

/* ---------------- fix round 1 (11 Dec 2026): the reviews of the science and the screens ---------------- */
const nodes = (n, out = []) => { if (n && typeof n === 'object' && !Array.isArray(n)) { out.push(n); (n.kids || []).forEach(k => nodes(k, out)); } else if (Array.isArray(n)) n.forEach(k => nodes(k, out)); return out; };
const kitOf = r => ({ tr, R: () => r, rich: tr, row: (a, c) => [a, c] });
const paraText = res => res.paragraphs[0].map(t => (typeof t === 'string' ? t : t.text)).join('');

test('fix 1: the Report\'s question of the MMRM and log MMRM is the group difference at the last visit (the ruling\'s main result), never the course over the visits', async () => {
  for (const id of ['mmrm', 'logmmrm']) {
    const b = build(id, visits(), { designTime: 'Visit' }, { order: ['A', 'B'] }), r = await run(b);
    const q = Reg.of(id).reportDoc.question({ test: id, measures: [{ name: 'Score', key: 'k' }], alpha: 0.05 }, kitOf(r));
    assert.equal(q, 'Whether score at the last visit differed between the groups', id);
    assert.doesNotMatch(q, /changed differently|over the visits/, id + ': the interaction is secondary');
  }
});

test('fix 3: no "holder" in the words of these four tests: the list\'s lines and reasons and the "You chose" checks use the sheet\'s own column nouns', () => {
  for (const id of IDS) {
    for (const w of L.WORDS[id]) assert.doesNotMatch(w, /holder/i, id + ': ' + w);
    for (const code of ['g7s2_rows_within_subject', 'g7s2_unit_is_holder', 'g7s2_no_clusters']) for (const ucol of ['Plot', undefined]) {
      const w = L.reason(id, null, { many: 'plants', one: 'plant', measures: 1, units: 0, code, ucol }, tr);
      assert.doesNotMatch(w, /holder|\{/i, id + ' ' + code + ': ' + w);
    }
  }
  assert.equal(L.reason('glmm', null, { many: 'plants', one: 'plant', code: 'g7s2_rows_within_subject', ucol: 'Plot' }, tr), 'Needs one row for each plant, and in your design several plants share a plot. This model takes one level of grouping.');
  const scr = d => Reg.of('glmm').screen(Object.assign({ rows: [], order: ['A', 'B'], groupCol: 'Treatment', measureCol: 'Count', idCol: 'Plant', holder: 'Plot', unitCol: 'Plot', family: 'poisson', times: [], covs: [], slopes: [] }, d),
    { id: 'glmm' }, { tr, el, list: a => a.join(', ') }).checks.map(c => c[1]).join(' | ');
  const both = scr({ glmmHolder: true }) + ' | ' + scr({ unitCol: '', holder: '', idCol: '' });
  assert.doesNotMatch(both, /holder/i, both);
  assert.match(both, /Needs one row for each plant, and in your design several plants share a plot\. This model takes one level of grouping\./);
});

test('fix 7 and 9: the GLMM lead in plain grammar (the odds of a success ... were ... those in), the test named once in Checks, "chosen before the run" once', async () => {
  const b = build('glmm', sites(), { designFamily: 'binomial', designTrials: 'Sown' }, { order: ['no', 'yes'] }), r = await run(b), w = page('glmm', b, r, 'Germinated');
  assert.match(w.words, /^The odds of a success in yes were [\d.]+ times those in no, allowing for variation between the 12 sites \(/);
  assert.doesNotMatch(w.words, /germinated|was [\d.]+ times that/i);
  assert.match(w.table, /Generalised linear mixed model, binomial distribution, logit link, chosen before the run\./);
  assert.equal(w.table.split(/chosen before the run/i).length, 2, 'once on the Result');
  assert.equal(w.details.split(/chosen before the run/i).length, 2, 'once in All the details');
  assert.equal(w.table.split('(log scale)').length, 2, '"(log scale)" once, on the table\'s heading');
  /* yes-or-no answers (no trials column): the odds of a yes */
  const by = JSON.parse(JSON.stringify(b)); by.unit.design.trials = null;
  assert.match(page('glmm', by, r, 'Germinated').words, /^The odds of a yes in yes were [\d.]+ times those in no, allowing for variation between the 12 sites \(/);
});

test('fix 5 and 6: the ladder\'s steps table only in the details while the planned structure fits; the term and each interval kept on one line', async () => {
  const b = build('mixed-slopes-ladder', slopes(), {}, { order: ['ctl', 'trt'] }), r = await run(b), w = page('mixed-slopes-ladder', b, r, 'Response');
  assert.doesNotMatch(w.table, /Random structure|Outcome/, 'not on the Result when step 1 is used');
  assert.match(w.details, /Step\s+Random structure\s+Outcome\s+1\s+As planned, with correlations\s+Used/);
  const F = Reg.of('mixed-slopes-ladder'), p = { result: { data: { measure: 'Response' }, primary: r.primary, handover: b, planned: { alpha: 0.05 }, input: F.input(b) } };
  const cells = nodes(F.view(p, kit).table).filter(n => n.tag === 'td' || n.tag === 'th');
  for (const c of cells.filter(n => / to |−/.test(n.attrs.text || ''))) assert.match(c.attrs.class || '', /\bnw\b/, 'kept on one line: ' + c.attrs.text);
  const failed = JSON.parse(JSON.stringify(r)); failed.primary.result.rung = 2; failed.primary.result.steps[0].outcome = 'not-fitted'; failed.primary.result.steps[0].reason = 'not-converged';
  assert.match(page('mixed-slopes-ladder', b, failed, 'Response').table, /Random structure/, 'on the Result when a step failed');
});

test('fix 10: the MMRM report names AR(1) as the menu does, Kenward-Roger once in the Results, one spanning heading over the correlations', async () => {
  const b = build('mmrm', visits(), { designTime: 'Visit', designCovariance: 'ar1' }, { order: ['A', 'B'] }), r = await run(b);
  const F = Reg.of('mmrm'), c = { test: 'mmrm', measures: [{ name: 'Score', key: 'k' }], alpha: 0.05 }, res = F.reportDoc.results(c, kitOf(r));
  assert.match(F.reportDoc.methodName(c, kitOf(r)), /first-order autoregressive, AR\(1\) covariance/); assert.doesNotMatch(F.reportDoc.methodName(c, kitOf(r)), /ar\(1\)/);
  assert.equal(paraText(res).split('Kenward-Roger').length, 2, 'Kenward-Roger once in the Results: ' + paraText(res));
  const cov = res.tables.find(t => t.columns.includes('SD'));
  assert.ok(cov, 'the covariance table'); assert.deepEqual(cov.columns, ['Visit', 'SD', 'V1', 'V2', 'V3', 'V4']);
  assert.deepEqual(cov.over, [['Correlation', 2, 4]], 'one heading over the correlations');
  assert.ok(!res.tables.some(t => t.columns.some(h => /Correlation with/.test(h))));
});

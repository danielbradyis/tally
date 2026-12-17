// Job dead-paths-e2 (6 Dec 2026; Daniel 5 Dec: "the user cannot do all the work, end up there and be told 'cannot run it yet'"): a yes or no
// from units that share holders (vials), which the chooser summarises as a share of yes per holder. Decided by two science checks
// (tally/QUESTIONS.md, 6 Dec 2026): B, the clustered route, where the design has one (Welch, Welch ANOVA, the additive model): the GEE
// logistic model with the holder as the cluster, exchangeable, Mancl-DeRouen, t on G - p; A, a test on the holder shares for paired and
// two-way designs (paired t, Friedman, two-way ANOVA), refused when holder sizes differ more than 2-fold, a share is 0 or 1, or a holder
// has fewer than 2 analysed. Names from TrialChoice.choose; numbers equal statsmodels and SciPy (tests/dead-paths-e2-refs.py, .json).
// Run from tally/: node --test tests/dead-paths-e2.test.mjs     MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { load } from '../engine/results/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const REF = JSON.parse(fs.readFileSync(path.join(here, 'dead-paths-e2-refs.json'), 'utf8'));
const A = await load();
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: ${a} against ${b}`);
const GROUPS = { welch: ['Control', 'Drug'], welchanova: ['Control', 'Low', 'High'], additive: ['Control', 'Drug'] }, BLOCKS = { additive: ['sex', 'genotype'] };

/* ---- the engine: GEE logistic on the rows, the vial as the cluster, blocks as main effects ---- */
for (const id of ['welch', 'welchanova', 'additive']) {
  test(`engine ${id} route B: the GEE logistic model (exchangeable, MD, t on G - p) equals statsmodels`, async () => {
    const e = REF[id], d = e.data, bl = BLOCKS[id] || [];
    const r = await A.clustered({ groups: GROUPS[id], rows: d.y.map((y, i) => ({ group: d.group[i], holder: d.vial[i], value: y })), ...(bl.length ? { blocks: bl.map(b => ({ name: b, values: d[b] })) } : {}) }, { outcome: 'binary' });
    assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300));
    assert.equal(r.validated, 'reference');
    assert.deepEqual([r.model.G, r.model.df, r.model.variance, r.model.correlation, r.effect.measure], [e.G, e.df, 'MD', 'exchangeable', 'odds_ratio']);
    near(r.model.alpha, e.alpha, 1e-8, 'alpha'); near(r.model.dispersion, e.dispersion, 1e-8, 'dispersion');
    const pairs = r.effect.pairs || [Object.assign({}, r.effect, { t: r.test.value, p: r.test.p })];
    pairs.forEach((q, j) => { near(q.estimate, e.OR[j], 1e-8, 'odds ratio'); near(q.ci[0], e.ci[j][0], 1e-8, 'CI low'); near(q.ci[1], e.ci[j][1], 1e-8, 'CI high');
      near(q.t, e.t[j], 1e-8, 't'); near(q.p, e.P[j], 1e-8, 'P'); if (e.pHolm) near(q.pHolm, e.pHolm[j], 1e-8, 'Holm P'); });
    if (e.F) { near(r.test.value, e.F, 1e-8, 'joint F'); near(r.test.p, e.Fp, 1e-8, 'joint P'); }
    if (bl.length) assert.deepEqual(r.model.blocks, bl);
    /* the model's estimated share of each group (job share-figure-build): equals statsmodels' GEE predict averaged over the rows */
    r.groups.forEach((g, j) => near(g.marginal, e.marginal[j], 1e-8, 'estimated share ' + g.name));
  });
}
test('engine route B: a block with one level or a blank block is refused, never fitted', async () => {
  const d = REF.additive.data, rows = d.y.map((y, i) => ({ group: d.group[i], holder: d.vial[i], value: y }));
  assert.equal((await A.clustered({ groups: GROUPS.additive, rows, blocks: [{ name: 'sex', values: d.y.map(() => 'F') }] }, { outcome: 'binary' })).reason, 'block_has_one_level');
  assert.equal((await A.clustered({ groups: GROUPS.additive, rows, blocks: [{ name: 'sex', values: d.sex.map((v, i) => (i ? v : '')) }] }, { outcome: 'binary' })).reason, 'missing_block');
});

/* ---- route B from the chooser's own answers: flies scored yes or no, read 10 at a time in pools (choice.js poolAsHolder: the pool is the holder) ---- */
import vm from 'node:vm';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), tally = path.join(here, '..'), web = f => path.join(tally, 'source', 'web', f);
const ctx = vm.createContext({ console, UI: { el: () => null }, TallyIcons: { svg: () => '' } });
ctx.globalThis = ctx;
const FAMILIES = ['registry.js', ...fs.readdirSync(web('families')).filter(f => f.endsWith('.js') && f !== 'registry.js').sort()].map(f => 'source/web/families/' + f);
for (const f of ['source/web/i18n.js', 'tools/session-tester/choice.js', ...FAMILIES, 'source/web/plan.js']) vm.runInContext(fs.readFileSync(path.join(tally, f), 'utf8'), ctx, { filename: f });
const QF = fs.readFileSync(web('qflow.js'), 'utf8'), qa = QF.indexOf('const chosen = ch => ({'), qe = QF.indexOf('\n  });', qa);
const chosen = vm.runInContext('(() => { const chosen = ' + QF.slice(qa + 'const chosen = '.length, qe + 5).replace(/;\s*$/, '') + '; return chosen; })()', ctx);
const planOf = c => ctx.TallyPlan.analysis({ groups: GROUPS[c.id].slice(0, c.k), flow: { rows: { work: [], question: [], groups: [] }, choice: c } });
for (const f of ['stats.js', 'i18n.js', 'data.js', 'sheet.js', 'arrive.js']) require(web(f));
const Adapter = require(web('engine-adapter.js')), H = require(web('handover.js'));
globalThis.TallyEngineA = A;

const POOLED = { differs: 'yes', kind: 'yesno', amounts: 'one', second: 'no', when: 'end', cross: 'no', unsure: [], positive: true, sexApart: true, blocks: [], tied: [], lines: null,
  words: { measure: 'the result', subject: 'fly', subjects: 'flies', holder: 'vial', holders: 'vials', line_one: 'genotype' }, secondInfo: { name: 'diet', levels: 2, crossed: 'yes' },
  reps: null, covariates: [], covariatesNot: [], unitAssumed: [], unitCautions: [], unitNote: '', again: 'nd', recognisable: 'nd', holders: { shared: false }, several: null,
  rowUnit: { kind: 'pool', one: 'pool', many: 'pools', perSide: 20, label: 'one value per pool', pooled: true, mixedSex: false, m: 10, U: 40 } };
const FACTS = { welch: POOLED, welchanova: Object.assign({}, POOLED, { amounts: 'amounts' }), welchanovaPairs: Object.assign({}, POOLED, { amounts: 'others' }),
  additive: Object.assign({}, POOLED, { sexQ: 'allow', lines: { count: 2, q: 'allow' } }) };
/* the sheet as the right panel labels it: the pool is the holder, each fly a row, the yes or no its measure, sex and the genotype allowed for */
function poolSheet(id) {
  const d = REF[id].data, bl = BLOCKS[id] || [], names = ['Pool', 'Fly', 'Group', ...bl.map(b => b === 'sex' ? 'Sex' : 'Genotype'), 'Climbed'];
  const cols = names.map(n => ({ name: n, cells: [] }));
  d.y.forEach((y, i) => { const row = [d.vial[i], d.fly[i], d.group[i], ...bl.map(b => d[b][i]), y ? 'yes' : 'no']; row.forEach((v, j) => cols[j].cells.push(String(v))); });
  const roles = [{ role: 'holder' }, { role: 'id' }, { role: 'given' }, ...bl.map(() => ({ role: 'kind', compare: 'allow' })), { role: 'measure', sort: 'yesno' }];
  return { cols, labels: { cols: roles, sheet: { layout: 'long', differs: 'given', together: true, reached: 'holder' } } };
}
async function routeB(id, facts, order) {
  const ch = ctx.TrialChoice.choose(facts), c = chosen(ch);
  assert.equal(ch.id, id); assert.equal(ch.summary, 'share');
  assert.match(ch.name, /^One value per pool, then /);
  const pl = planOf(c);
  assert.equal(pl.canRun, true, pl.lines.join(' | ')); assert.match(pl.test, /^Logistic model with the holder as the cluster \(GEE, exchangeable, Mancl-DeRouen variance/);
  const s = poolSheet(id), b = H.build({ cols: s.cols, labels: s.labels, chosen: c, options: Object.assign({ order }, pl.control ? { control: pl.control } : {}) });
  assert.equal(b.ok, true, JSON.stringify(b).slice(0, 300)); assert.equal(b.id, 'clustered');
  assert.deepEqual([b.unit.level, b.unit.n, b.unit.rows], ['holder', REF[id].G, REF[id].data.y.length]);
  const x = await Adapter.run(A, b);
  assert.equal(x.ok, true, JSON.stringify(x).slice(0, 300));
  return { ch, c, pl, b, x, pr: x.primary.result };
}
for (const id of ['welch', 'welchanova', 'additive']) {
  test(`route B ${id}: the chooser's share per pool runs as the GEE logistic model from plan to engine; numbers equal statsmodels`, async () => {
    const { pl, x, pr } = await routeB(id, FACTS[id], GROUPS[id]), e = REF[id];
    assert.equal(x.primary.test, 'clustered'); assert.equal(ctx.TallyResultFamilies.ranFor('clustered', id), true);
    const pairs = pr.effect.pairs || [Object.assign({}, pr.effect, { p: pr.test.p })];
    assert.equal(pairs.length, pl.pairs);
    pairs.forEach((q, j) => { near(q.estimate, e.OR[j], 1e-8, 'odds ratio'); near(q.ci[0], e.ci[j][0], 1e-8, 'CI low'); near(q.p, e.P[j], 1e-8, 'P'); });
    if (id === 'additive') assert.deepEqual(pr.model.blocks, ['Sex', 'Genotype']);
  });
}
test('route B Welch ANOVA with no control named: every pair from the one fit, Holm across the pairs; equal statsmodels and NumPy', async () => {
  const { pl, b, pr } = await routeB('welchanova', FACTS.welchanovaPairs, GROUPS.welchanova), e = REF.welchanova.allPairs;
  assert.equal(pl.control, ''); assert.equal(pl.pairs, 3); assert.equal(b.options.pairs, 'all');
  assert.equal(pr.effect.family.of, 'all_pairs');
  pr.effect.pairs.forEach((q, j) => { assert.deepEqual(q.of, e[j].of); near(q.estimate, e[j].OR, 1e-8, 'odds ratio'); near(q.ci[1], e[j].ci[1], 1e-8, 'CI high'); near(q.t, e[j].t, 1e-8, 't'); near(q.p, e[j].P, 1e-8, 'P'); near(q.pHolm, e[j].pHolm, 1e-8, 'Holm P'); });
});

/* ---- the Result page: the chooser's choice runs; the page names the model, G, df, the odds ratio with its CI and the caution ---- */
import { chromium, openResult } from './wire-three-page.mjs';
for (const id of ['welch', 'additive']) {
  test(`page route B ${id}: the share per pool runs on the Result page as the GEE logistic model, with G, df and the odds ratio`, { skip: !chromium && 'no browser' }, async () => {
    const ch = ctx.TrialChoice.choose(FACTS[id]), s = poolSheet(id), e = REF[id];
    const c = { id, order: GROUPS[id], cols: s.cols, roles: s.labels.cols, sheet: s.labels.sheet, choice: chosen(ch) };
    const b = await chromium.launch();
    try {
      const r = await openResult(b, c, { shot: process.env.E2_SHOTS ? path.join(process.env.E2_SHOTS, `e2-${id}.png`) : '', scale: 2, reportShot: process.env.E2_SHOTS ? path.join(process.env.E2_SHOTS, `e2${id}-report.png`) : '' });
      assert.deepEqual(r.errors, []); assert.equal(r.alert, '');
      assert.doesNotMatch(r.pick + r.after, /cannot run/);
      /* job share-figure-build: the finding first with the model's estimated shares in %, then the odds ratio; the model, t and the cautions in All the details */
      const pc = v => Math.round(100 * v) + '%', head = r.after.split('All the details')[0];
      assert.match(r.after, new RegExp(`The share of \\w+ that climbed was higher in the Drug group than in the Control group${id === 'additive' ? ', allowing for sex and genotype' : ''}: an estimated ${pc(e.marginal[1])} against ${pc(e.marginal[0])}\\. The odds were ${e.OR[0].toFixed(2)} times as high \\(95%\\sCI ${e.ci[0][0].toFixed(2)} to ${e.ci[0][1].toFixed(2)}; P\\s=\\s0\\.\\d+\\)\\.`));
      assert.doesNotMatch(head, /GEE|Mancl|t\(\d+\)|robust variance/, 'method names, t and cautions are in All the details');
      assert.match(r.details, new RegExp(`GEE logistic model with the pool as the cluster \\(exchangeable, Mancl-DeRouen variance; ${e.G} pools, t on ${e.df} degrees of freedom\\)`));
      assert.match(r.details, /can be conservative with few pools of equal size/);
      assert.match(r.details, new RegExp(`Estimated share \\(model\\)\\s+Control ${(100 * e.marginal[0]).toFixed(1)}%; Drug ${(100 * e.marginal[1]).toFixed(1)}%`));
      if (id === 'additive') { assert.match(r.details, /allowing for sex and genotype \(main effects, no interaction\)/); assert.match(r.details, /% \(averaged over the rows’ sex and genotype\)/); }
      assert.equal(r.figure && r.figure.svgs, 1); assert.match(r.figure.caption, /^Figure 1\. Share of \w+ that climbed \(%\) in each pool \(n = 10 pools a group: Control \d+ \w+, Drug \d+ \w+\); tied dots sit side by side\. Bar: estimated share \(model\)\.$/);
    } finally { await b.close(); }
  });
}

/* ---- route A: paired t, Friedman and two-way ANOVA on the holder shares, under the decided conditions ---- */
const VIALS = Object.assign({}, POOLED, { rowUnit: null, sexQ: 'yes', cross: 'both', lines: { count: 2, q: 'yes' }, holders: { shared: true, H: 20, perSide: 10, per: 4 } });
const FACTS_A = { pairedt: VIALS, friedman: Object.assign({}, VIALS, { amounts: 'amounts' }), twoway: Object.assign({}, POOLED, { sexQ: 'yes' }) };
const ORDER_A = { pairedt: ['Before', 'After'], friedman: ['Before', 'After', 'Later'], twoway: ['Control', 'Drug'] };
function sheetA(id, edit) {
  const d = REF[id].data, two = id === 'twoway', names = two ? ['Pool', 'Fly', 'Group', 'Sex', 'Climbed'] : ['Vial', 'Fly', 'Condition', 'Climbed'];
  const cols = names.map(n => ({ name: n, cells: [] }));
  d.y.forEach((y, i) => { const row = two ? [d.pool[i], d.fly[i], d.group[i], d.sex[i], y ? 'yes' : 'no'] : [d.vial[i], d.fly[i], d.condition[i], y ? 'yes' : 'no']; row.forEach((v, j) => cols[j].cells.push(String(v))); });
  if (edit) edit(cols);
  const roles = two ? [{ role: 'holder' }, { role: 'id' }, { role: 'given' }, { role: 'kind' }, { role: 'measure', sort: 'yesno' }] : [{ role: 'holder' }, { role: 'id' }, { role: 'given' }, { role: 'measure', sort: 'yesno' }];
  return { cols, labels: { cols: roles, sheet: { layout: 'long', differs: 'given', together: true, reached: 'holder' } } };
}
const choiceA = id => { const ch = ctx.TrialChoice.choose(FACTS_A[id]); assert.equal(ch.id, id); assert.equal(ch.summary, 'share'); return { ch, c: chosen(ch) }; };
const planA = c => ctx.TallyPlan.analysis({ groups: ORDER_A[c.id].slice(0, c.k), flow: { rows: { work: [], question: [], groups: [] }, choice: c } });
const buildA = (c, s) => H.build({ cols: s.cols, labels: c.factors === 'two' ? H.withSecond(s.labels, { labels: s.labels }) : s.labels, chosen: c, options: { order: ORDER_A[c.id] } });
for (const id of ['pairedt', 'friedman', 'twoway']) {
  test(`route A ${id}: the chooser's share per holder runs on the holder shares; numbers equal SciPy or statsmodels`, async () => {
    const { ch, c } = choiceA(id), pl = planA(c);
    assert.match(ch.name, id === 'twoway' ? /^One value per pool, then Two-way ANOVA$/ : /^One value per vial under each condition, then /);
    assert.equal(pl.canRun, true, pl.lines.join(' | '));
    const b = buildA(c, sheetA(id));
    assert.equal(b.ok, true, JSON.stringify(b).slice(0, 300)); assert.equal(b.id, id);
    assert.equal(b.unit.n, REF[id].G); assert.ok(b.notes.some(n => n.code === 'values_are_holder_shares'));
    const x = await Adapter.run(A, b), pr = x.primary.result, e = REF[id];
    assert.equal(pr.ok, true, JSON.stringify(pr).slice(0, 300));
    if (id === 'pairedt') { near(pr.test.value, e.t, 1e-9, 't'); near(pr.test.p, e.p, 1e-9, 'P'); near(pr.effect.estimate, e.mean, 1e-9, 'difference in shares'); near(pr.effect.ci[0], e.ci[0], 1e-9, 'CI low'); near(pr.effect.ci[1], e.ci[1], 1e-9, 'CI high'); }
    if (id === 'friedman') { near(pr.test.value, e.chisq, 1e-9, 'chi-square'); near(pr.test.pChiSquare, e.p, 1e-9, 'chi-square P'); }
    if (id === 'twoway') for (const [term, k] of [['factor', 'group'], ['by', 'sex'], ['factor:by', 'interaction']]) { const row = pr.test.rows.find(r => r.term === term);
      near(row.F, e.F[k], 1e-9, 'F ' + k); near(row.p, e.P[k], 1e-9, 'P ' + k); }
  });
}
test('route A refusals: a share of 0 or 1, a holder with fewer than 2, holders more than 2-fold apart; each refused with words naming what to change', async () => {
  const { c: cp } = choiceA('pairedt'), { c: cf } = choiceA('friedman'), { c: ct } = choiceA('twoway');
  /* every fly of vial V1 said yes before: a share of 1 */
  const allYes = buildA(cp, sheetA('pairedt', cols => cols[0].cells.forEach((v, r) => { if (v === 'V1' && cols[2].cells[r] === 'Before') cols[3].cells[r] = 'yes'; })));
  assert.equal(allYes.reason, 'holder_share_0_or_1'); assert.equal(allYes.instead, 'clustered');
  /* vial V1 keeps one fly under Later: fewer than 2 */
  const keep = cols => { const drop = new Set(cols[0].cells.map((v, r) => (v === 'V1' && cols[2].cells[r] === 'Later' && cols[1].cells[r] !== 'V1-1' ? r : -1)).filter(r => r >= 0));
    cols.forEach(q => { q.cells = q.cells.filter((x, r) => !drop.has(r)); }); };
  const few = buildA(cf, sheetA('friedman', keep));
  assert.deepEqual([few.reason, few.detail.holder, few.detail.condition, few.detail.n], ['holder_share_too_few', 'V1', 'Later', 1]);
  /* pool CF1 holds 9 more flies: more than twice the smallest pool */
  const big = cols => { const r0 = cols[0].cells.indexOf('CF1'); for (let i = 0; i < 9; i++) cols.forEach((q, j) => q.cells.push(j === 1 ? `CF1-x${i}` : q.cells[r0])); };
  const apart = buildA(ct, sheetA('twoway', big));
  assert.equal(apart.reason, 'holder_sizes_differ'); assert.ok(apart.detail.max > 2 * apart.detail.min);
  /* the words, as the Result page says them (engine-adapter.js stopWords) */
  const tr = (t, o) => String(t).replace(/\{(\w+)\}/g, (m, k) => (o && o[k] !== undefined ? o[k] : m));
  assert.match(Adapter.stopWords(allYes, tr), /^No test was run: in holder V1 \(Before\) 4 of 4 had a yes, a share of 1, .*model of every one with the holder as the cluster/);
  assert.match(Adapter.stopWords(few, tr), /^No test was run: holder V1 \(Later\) has 1 analysed, and a share per holder needs at least 2 in each\. Put at least 2 in every holder, or leave that holder out/);
  assert.match(Adapter.stopWords(apart, tr), /^No test was run: the holders hold from \d+ to \d+ analysed, more than twice as many in one as in another.*Keep holder sizes within twice each other/);
});
test('page route A: paired t on vial shares runs on the Result page with the chooser\'s name; the page says the values are holder shares', { skip: !chromium && 'no browser' }, async () => {
  const { c: cp } = choiceA('pairedt'), s = sheetA('pairedt');
  const c = { id: 'pairedt', order: ORDER_A.pairedt, cols: s.cols, roles: s.labels.cols, sheet: s.labels.sheet, choice: cp };
  const b = await chromium.launch();
  try {
    const r = await openResult(b, c, { shot: process.env.E2_SHOTS ? path.join(process.env.E2_SHOTS, 'e2-pairedt.png') : '', scale: 2 });
    assert.deepEqual(r.errors, []); assert.equal(r.alert, '');
    assert.doesNotMatch(r.pick + r.after, /cannot run/);
    /* job share-figure-build: the finding first in %, the average rise per vial in percentage points with its 95% CI and P; the test and t in All the details */
    const e = REF.pairedt, pc = v => Math.round(100 * v);
    assert.match(r.after, new RegExp(`The share of \\w+ that climbed was higher in the After readings than in the Before readings: 60% against 40%\\. The average rise per vial was ${pc(e.mean)} percentage points \\(95%\\sCI ${pc(e.ci[0])} to ${pc(e.ci[1])}; P\\s=\\s0\\.011\\)\\.`));
    assert.doesNotMatch(r.after.split('All the details')[0], /t\(9\)|Paired t-test|Hedges/, 'method names and t are in All the details');
    assert.match(r.details, /t\(9\) = 3\.21/); assert.match(r.details, /Paired t-test, two-sided/); assert.match(r.details, /Hedges’ gz/);
    /* the grey notes above the result are gone; what one value is, is said in All the details */
    assert.doesNotMatch(r.after, /Each holder counts once|its ones with a yes|readings of one unit under one condition were averaged/);
    assert.match(r.details, /One per vial: its share of \w+ that climbed, in %\./);
    assert.match(r.after, /Mean \(%\)\s+SD \(%\)\s+Before\s+40\.0/);
    /* one figure of two panels (mockup paired B), n in vials */
    assert.equal(r.figure.svgs, 1);
    assert.match(r.figure.caption, /^Figure 1\. Share of \w+ that climbed \(%\) in each vial, Before and After \(n = 10 vials\); tied dots sit side by side\. Black bars: means\. Right: difference for each vial; bar: mean, bracket: 95% CI\.$/);
    assert.doesNotMatch(r.after, /0\.0000000/);
  } finally { await b.close(); }
});
/* changed 6 Dec 2026 (job report-routes): the report is now written for route B (tests/report-routes.test.mjs checks its words and numbers) */
test('route B report: the Report page writes the GEE logistic model\'s report, never that the planned test has not been run or has no wording', async () => {
  const Report = require(web('report-page.js')), s = poolSheet('welch'), ch = ctx.TrialChoice.choose(FACTS.welch);
  const t = { name: 't', rows: s.cols[0].cells.length, cols: s.cols, meta: { marks: {}, cols: s.cols.map(() => ({})), labels: s.labels } };
  const p = { id: 'p', name: 'Pools', title: 'Pools', example: null, plan: { answers: { flow: { rows: { work: [], question: [], groups: [] }, choice: chosen(ch) }, groups: GROUPS.welch }, sealed: null },
    result: { ok: true, at: '2026-12-06T10:00:00.000Z', planned: { id: 'welch', control: '' }, primary: { test: 'clustered' } } };
  const keep = globalThis.TallyPlan; globalThis.TallyPlan = ctx.TallyPlan;   /* the plan's route (plan.js via), as on the page */
  let r; try { r = await Report.compute(t, p, A, Adapter, globalThis.TallySheet); } finally { globalThis.TallyPlan = keep; }
  assert.equal(r.reason, undefined, String(r.reason));
  assert.equal(r.results[r.plan.measures[0].key].primary.test, 'clustered');
});
test('route A two-way on pool shares allowing for the genotype: runs with the genotype as a main effect; F and P equal statsmodels (Type III, sum-to-zero)', async () => {
  const ch = ctx.TrialChoice.choose(Object.assign({}, FACTS_A.twoway, { lines: { count: 2, q: 'allow' } })), c = chosen(ch);
  assert.equal(ch.id, 'twoway'); assert.equal(ch.summary, 'share'); assert.match(ch.name, /^One value per pool, then Two-way ANOVA, allowing for the genotype/);
  assert.equal(planA(c).canRun, true);
  const s = sheetA('twoway', cols => cols.splice(4, 0, { name: 'Genotype', cells: cols[0].cells.map(p => (Number(p.slice(2)) % 2 ? 'w1118' : 'CS')) }));
  s.labels.cols.splice(4, 0, { role: 'kind', compare: 'allow' });
  const b = buildA(c, s);
  assert.equal(b.ok, true, JSON.stringify(b).slice(0, 300));
  const pr = (await Adapter.run(A, b)).primary.result, e = REF.twowayBlock;
  assert.equal(pr.ok, true, JSON.stringify(pr).slice(0, 300));
  for (const [term, k] of [['factor', 'group'], ['by', 'sex'], ['factor:by', 'interaction']]) { const row = pr.test.rows.find(r => r.term === term); near(row.F, e.F[k], 1e-9, 'F ' + k); near(row.p, e.P[k], 1e-9, 'P ' + k); }
});
/* side by side (a column per condition, review fix round 1): one row a fly, the share check and the shares as on a long sheet; one row a vial is refused */
function wideA(id, perVial) {
  const d = REF[id].data, conds = ORDER_A[id], rows = new Map();
  d.y.forEach((y, i) => { const k = d.fly[i]; if (!rows.has(k)) rows.set(k, { vial: d.vial[i], fly: k }); rows.get(k)[d.condition[i]] = y ? 'yes' : 'no'; });
  let rs = [...rows.values()];
  if (perVial) { const seen = new Set(); rs = rs.filter(r => (seen.has(r.vial) ? false : seen.add(r.vial))); }
  const cols = [{ name: 'Vial', cells: rs.map(r => r.vial) }].concat(perVial ? [] : [{ name: 'Fly', cells: rs.map(r => r.fly) }], conds.map(c => ({ name: c, cells: rs.map(r => r[c]) })));
  const roles = [{ role: 'holder' }].concat(perVial ? [] : [{ role: 'id' }], conds.map(() => ({ role: 'measure', sort: 'yesno' })));
  return { cols, labels: { cols: roles, sheet: { layout: 'wide', paired: true, differs: 'given', together: true, reached: 'holder' } } };
}
for (const id of ['pairedt', 'friedman']) {
  test(`route A ${id} side by side: one row a fly runs on the vial shares (equal SciPy); one row a vial is refused, never run on 0 and 1`, async () => {
    const { c } = choiceA(id), e = REF[id];
    const b = H.build({ cols: wideA(id).cols, labels: wideA(id).labels, chosen: c, options: { order: ORDER_A[id] } });
    assert.equal(b.ok, true, JSON.stringify(b).slice(0, 300)); assert.equal(b.unit.n, e.G); assert.ok(b.notes.some(n => n.code === 'values_are_holder_shares'));
    const pr = (await Adapter.run(A, b)).primary.result;
    if (id === 'pairedt') { near(pr.test.value, e.t, 1e-9, 't'); near(pr.test.p, e.p, 1e-9, 'P'); } else near(pr.test.value, e.chisq, 1e-9, 'chi-square');
    const one = wideA(id, true), r = H.build({ cols: one.cols, labels: one.labels, chosen: c, options: { order: ORDER_A[id] } });
    assert.deepEqual([r.ok, r.reason, r.instead, r.detail.n], [false, 'holder_share_too_few', 'clustered', 1]);
  });
}

/* ---- job share-figure-build (6 Dec 2026): the share figures' structure and the Friedman share page ---- */
const sharesOf = (d, conds) => { const vials = [...new Set(d.vial)];
  return conds.map(c => vials.map(v => { const ys = d.y.filter((y, i) => d.vial[i] === v && d.condition[i] === c); return ys.reduce((a, b) => a + b, 0) / ys.length; })); };
const verticals = svg => [...svg.matchAll(/<line x1="([^"]+)" y1="[^"]+" x2="([^"]+)"/g)].filter(m => m[1] === m[2]).length;
test('share figure, paired: every vial one line and one dot per condition, every difference a dot; no interval on a side (only the axes and the difference bracket are vertical)', () => {
  const F = ctx.TallyShareFigure, sh = sharesOf(REF.pairedt.data, ORDER_A.pairedt), e = REF.pairedt, G = e.G;
  const r = F.paired({ names: ORDER_A.pairedt, shares: sh, centre: sh.map(c => c.reduce((a, b) => a + b, 0) / c.length), yTitle: 'Share (%)', diff: { at: e.mean, lo: e.ci[0], hi: e.ci[1], title: 'After minus Before (percentage points)' } });
  assert.deepEqual([r.unitLines, r.dots, r.diffDots], [G, 2 * G, G]);
  assert.equal((r.svg.match(/data-dot="1"/g) || []).length, 2 * G); assert.equal((r.svg.match(/data-centre="1"/g) || []).length, 2);
  assert.equal(verticals(r.svg), 3, 'two y axes and the bracket of the mean difference; nothing on the sides');
  assert.equal((r.svg.match(/stroke-dasharray/g) || []).length, 1, 'the dashed line at 0');
  const f = F.paired({ names: ORDER_A.friedman, shares: sharesOf(REF.friedman.data, ORDER_A.friedman), centre: [0.5, 0.5, 0.5], yTitle: 'Share (%)', diff: null });
  assert.deepEqual([f.unitLines, f.dots, f.diffDots, verticals(f.svg)], [REF.friedman.G, 3 * REF.friedman.G, 0, 1]);
  assert.doesNotMatch(F.paired({ names: ['<b>', 'x'], shares: [[0.5], [0.25]], centre: [0.5, 0.25], yTitle: '<i>', diff: null }).svg, /<b>|<i>/, 'names reach the figure as text');
});
test('share figure, two groups: one dot per vial, the bar the engine\'s estimated share, equal to statsmodels', async () => {
  const e = REF.welch, d = e.data, r = await A.clustered({ groups: GROUPS.welch, rows: d.y.map((y, i) => ({ group: d.group[i], holder: d.vial[i], value: y })) }, { outcome: 'binary' });
  const groups = GROUPS.welch.map(g => { const vs = [...new Set(d.vial.filter((v, i) => d.group[i] === g))];
    return { name: g, holders: vs.map(v => { const ys = d.y.filter((y, i) => d.vial[i] === v); return { share: ys.reduce((a, b) => a + b, 0) / ys.length }; }) }; });
  const f = ctx.TallyShareFigure.groups({ groups, marks: r.groups.map(g => ({ at: g.marginal })), yTitle: 'Share (%)' });
  assert.deepEqual([...f.dots], [10, 10]); assert.equal(f.dots.reduce((a, b) => a + b, 0), e.G);
  f.marks.forEach((m, j) => near(m, 100 * e.marginal[j], 1e-8, 'bar ' + j));
  assert.equal((f.svg.match(/data-mark="1"/g) || []).length, 2); assert.equal(verticals(f.svg), 1, 'no interval on the bar');
  assert.equal(new Set([...f.svg.matchAll(/<circle [^>]*r="([^"]+)"/g)].map(m => m[1])).size, 1, 'dots of one size');
});
test('page route A Friedman: the share per vial figure in %, one line per vial, medians, no interval on a condition', { skip: !chromium && 'no browser' }, async () => {
  const { c: cf } = choiceA('friedman'), s = sheetA('friedman');
  const c = { id: 'friedman', order: ORDER_A.friedman, cols: s.cols, roles: s.labels.cols, sheet: s.labels.sheet, choice: cf };
  const b = await chromium.launch();
  try {
    const r = await openResult(b, c, { shot: process.env.E2_SHOTS ? path.join(process.env.E2_SHOTS, 'e2-friedman.png') : '', scale: 2 });
    assert.deepEqual(r.errors, []); assert.doesNotMatch(r.after, /Each holder counts once/);
    assert.equal(r.figure.svgs, 1);
    assert.match(r.figure.caption, /^Figure 1\. Share of \w+ that climbed \(%\) in each vial, Before, After and Later \(n = 8 vials\); tied dots sit side by side\. Black bars: medians\.$/);
    assert.match(r.details, /One per vial: its share of \w+ that climbed, in %\./);
    /* science review: the Friedman tables in % and percentage points, like the figure */
    assert.match(r.after, /Median, 25th to 75th percentile \(%\)\s+Before\s+\d+\.\d/); assert.match(r.after, /Difference(, 95% CI)? \(percentage points\)/);
    assert.doesNotMatch(r.after.split('All the details')[0], /\t0\.\d\d\n/, 'no 0 to 1 cell');
  } finally { await b.close(); }
});
/* code review round 1 (6 Dec 2026): many tied holders stay inside their column and the figure */
test('share figure, two groups: 30 vials tied at 0% and 30 at 100% stay inside their own column and the viewBox', () => {
  const many = v => Array.from({ length: 30 }, () => ({ share: v }));
  const f = ctx.TallyShareFigure.groups({ groups: [{ name: 'A', holders: many(0) }, { name: 'B', holders: many(1) }], marks: [{ at: 0.1 }, { at: 0.9 }], yTitle: 'Share (%)' });
  assert.deepEqual([...f.dots], [30, 30]);
  const [, , W, H] = /viewBox="([^"]+)"/.exec(f.svg)[1].split(' ').map(Number), L0 = 62, GW = 130;
  const cs = [...f.svg.matchAll(/<circle cx="([^"]+)" cy="([^"]+)" r="([^"]+)"/g)].map(m => m.slice(1).map(Number));
  assert.equal(cs.length, 60);
  cs.forEach(([x, y, r], i) => { const col = i < 30 ? 0 : 1;
    assert.ok(x - r >= L0 + GW * col && x + r <= L0 + GW * (col + 1), `dot ${i} at x ${x} leaves its column`);
    assert.ok(y - r >= 0 && y + r <= H && x + r <= W, `dot ${i} leaves the figure`); });
});

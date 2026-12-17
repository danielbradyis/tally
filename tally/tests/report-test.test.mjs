// The report is written from the test the Result page ran (job report-test, 29 Nov 2026). Before this job the Report
// page always ran the Welch family, whatever the plan chose and the Result page showed, so the report of a
// Kruskal-Wallis run printed Welch numbers. Here: for each test the plan can pick (plan.js RUN: welch, welchanova,
// mannwhitney, kruskal; every pair or each group against one), the report's numbers are the engine's for that test and
// those options (the Result page's own call: TallyHandover.build, then TallyEngineAdapter.run), each test has one case
// against SciPy (tests/refs-report-test.json, made by tests/refs-report-test.py), nested data never give the rows as
// n, and a test without wording is said to have none.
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
const W = require(web('report-writer.js'));
const Report = require(web('report-page.js'));
const D = globalThis.TallyData, X = globalThis.TallySheet;
const A = await load();
/* P as the Result page shows it: the engine's shown string through the shared P words (Daniel, 2 Dec 2026: the report and the Result page write P the same way) */
const shownP = t => require(web('families/registry.js')).P.text(t.p, t.shown, t.belowFloor);
const AT = '2026-11-29T10:00:00.000Z';

/* the silkworm diets example (18 larvae, each alone, three diets); keep: which data lines stay */
function sheet(keep) {
  let text = fs.readFileSync(web('examples/silkworm-diets.csv'), 'utf8');
  if (keep) { const lines = text.trim().split(/\r?\n/); text = [lines[0], ...lines.slice(1).filter(keep)].join('\n'); }
  return X.exampleMeta(D.tableFromText(text, 'Silkworm diets'), 'silkdiets');
}
const TWO = l => !/,Pellet,/.test(l);
/* a project whose shown result is a run of `id` (what result.js keeps: the test, its options, when), with its one record in p.runs */
function ran(id, control, extra) {
  const k = id === 'welch' || id === 'mannwhitney' ? 2 : 3;
  const planned = { id, test: id, alpha: 0.05, pairs: k === 2 ? 1 : control ? k - 1 : 3, control: control || '' };
  const p = Object.assign({ id: 'p-silk', name: 'Silkworm diets', title: 'Diets and silk productivity', example: 'silkdiets', plan: { answers: {}, sealed: null },
    result: { ok: true, at: AT, planned, primary: { test: id, result: { ok: true } } } }, extra || {});
  p.runs = [{ at: AT, test: id, name: id, alpha: 0.05, control: control || '', pairs: planned.pairs, p: null, shown: '', dataSha: null, planSha: null, reason: '' }];
  return p;
}
/* the Result page's own engine call for one measure column (result.js run): the hand-over, then the adapter */
async function resultPage(t, id, control, measure) {
  const sh = { cols: t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), labels: H.forSheet(t.meta) };
  const order = [...new Set(t.cols[1].cells.slice(0, t.rows).filter(Boolean))];
  const b = H.build({ cols: sh.cols, labels: sh.labels, chosen: { id, factors: 'one' }, options: { order, measure, control: control || undefined } });
  assert.equal(b.ok, true, JSON.stringify(b).slice(0, 300));
  return Adapter.run(A, b);
}
async function written(t, p) {
  const inp = await Report.compute(t, p, A, Adapter, X);
  assert.equal(inp.reason, undefined, String(inp.reason));
  const report = W.report(inp.plan, inp.results, inp.data), si = W.si(inp.plan, inp.results, inp.data);
  return { inp, report, si, R: W.text(report), S: W.text(si) };
}
const has = (txt, s) => assert.ok(txt.includes(s), `missing: "${s}"\n--- in ---\n${txt}`);
const lacks = (txt, s) => assert.ok(!txt.includes(s), `should not be there: "${s}"\n--- in ---\n${txt}`);

test('step 0 (the fault found by job run-again-b2): the report of a Kruskal-Wallis run holds the Kruskal-Wallis numbers and no Welch number', async () => {
  const t = sheet(), w = await written(t, ran('kruskal'));
  const welch = await resultPage(t, 'welchanova', '', 'Silk productivity (%)'), kw = await resultPage(t, 'kruskal', '', 'Silk productivity (%)');
  assert.equal(w.inp.results[w.inp.plan.measures[0].key].primary.test, 'kruskal', 'the engine ran the test of the shown result');
  /* the Welch family's Holm-adjusted P of each pair is not in the report; Dunn's is */
  for (const q of welch.primary.result.effect.pairs) lacks(w.R, W.fmtP(q.pHolm));
  for (const q of kw.primary.result.follow.pairs) has(w.R, W.fmtP(q.pHolm));
  assert.doesNotMatch(w.R + w.S, /Welch/, 'no word of the Welch family in the report of a Kruskal-Wallis run');
});

/* ---- every test the plan can pick: the Result page's numbers, and SciPy's (tests/refs-report-test.json) ---- */
const REFS = JSON.parse(fs.readFileSync(path.join(here, 'refs-report-test.json'), 'utf8'));
const COLS = { silk: 'Silk productivity (%)', cocoon: 'Cocoon weight (g)' };
const near = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), `${what}: engine ${a}, SciPy ${b}`);
const f3 = x => W.fixed(x, 3), ci3 = (est, ci) => `${f3(est)} (${f3(ci[0])} to ${f3(ci[1])})`;
/* the comparisons of an engine result as the Result page reads them (result.js resultPage): of, estimate, ci, P */
function shownPairs(T, pr) {
  return T === 'welchanova' ? pr.effect.pairs.map(x => ({ of: x.of, estimate: x.estimate, ci: x.ci, p: x.pHolm }))
    : T === 'kruskal' ? pr.follow.pairs.map(x => ({ of: x.of, estimate: x.effect.estimate, ci: x.effect.ci, p: x.pHolm }))
    : [{ of: pr.effect.of, estimate: pr.effect.estimate, ci: pr.effect.ci, p: pr.test.p }];
}
const CASES = [['welch', '', TWO, 'welch'], ['welchanova', '', null, 'welchanova'], ['welchanova', 'Leaf', null, 'welchanova_control'],
  ['mannwhitney', '', TWO, 'mannwhitney'], ['kruskal', '', null, 'kruskal'], ['kruskal', 'Leaf', null, 'kruskal_control']];
for (const [id, control, keep, refKey] of CASES) {
  test(`${id}${control ? ' against ' + control : ''}: every number of the report is the Result page's (the same engine call) and SciPy's`, async () => {
    const t = sheet(keep), w = await written(t, ran(id, control)), names = REFS.order.slice(0, keep ? 2 : 3), rank = id === 'kruskal' || id === 'mannwhitney';
    assert.deepEqual(w.inp.plan.measures.map(m => m.name), ['Silk productivity', 'Cocoon weight']);
    const [t1, t2, t3] = w.report.sections.find(s => s.id === 'results').tables;
    const effect = w.si.sections.find(s => s.id === 'effect').rows.map(r => W.text(r.value));
    for (const [mi, mk] of ['silk', 'cocoon'].entries()) {
      const ref = REFS.cases[mk][refKey], got = w.inp.results[w.inp.plan.measures[mi].key], page = await resultPage(t, id, control, COLS[mk]);
      /* the same engine call as the Result page: the same test, the same result, number for number */
      assert.equal(got.primary.test, id);
      assert.deepEqual(JSON.parse(JSON.stringify(got.primary)), JSON.parse(JSON.stringify(page.primary)));
      assert.deepEqual(JSON.parse(JSON.stringify(got.means)), JSON.parse(JSON.stringify(page.means)));
      const pr = page.primary.result, pairs = shownPairs(id, pr);
      assert.equal(pairs.length, ref.pairs.length, 'the comparisons made are the planned ones');
      pairs.forEach((q, n) => {
        const r = ref.pairs[n];
        assert.deepEqual(q.of, [r.j, r.i], 'the later group against the earlier one');
        near(q.estimate, rank ? r.estimate : r.diff, 'difference'); near(q.ci[0], r.ci[0], 'CI low'); near(q.ci[1], r.ci[1], 'CI high');
        near(q.p, rank && id === 'mannwhitney' ? ref.p : r.p, 'P');
        /* in the report: the P in the table of P values, the effect size with its 95% CI in the table of differences */
        /* changed 5 Dec 2026 (job report-figures) on Daniel's words "effect sizes always go in when they're there": a test on means gives each
           pair's difference with its 95% CI, Hedges' g and P in Table 2, a block of rows per measure; a rank test keeps Tables 2 and 3 */
        const block = rank ? t2.rows : t2.rows.slice(t2.groups[mi] + 1, mi + 1 < t2.groups.length ? t2.groups[mi + 1] : undefined);
        const row2 = block.find(x => x[0] === (rank ? `${names[r.i]} and ${names[r.j]}` : `${names[r.j]} minus ${names[r.i]}`));
        assert.ok(row2, 'a row for the pair in the table of P values');
        assert.equal(rank ? row2[1 + mi] : row2[3], pairs.length === 1 ? shownP(pr.test) : W.fmtP(r.p));   /* two groups: the test's own shown P; Holm-adjusted pairs keep the writer's form */
        if (rank) assert.equal(t3.rows.find(x => x[0] === `${names[r.j]} against ${names[r.i]}`)[1 + mi], ci3(r.estimate, r.ci));
        else { assert.equal(row2[1], ci3(r.diff, r.ci)); has(effect[mi], `${names[r.j]} minus ${names[r.i]}: ${f3(r.diff)}, 95% CI ${f3(r.ci[0])} to ${f3(r.ci[1])}`); }
      });
      assert.equal(t2.rows.length, rank ? ref.pairs.length : 2 * (ref.pairs.length + 1)); assert.equal(t3 ? t3.rows.length : 0, rank ? ref.pairs.length : 0);
      names.forEach((g, gi) => {
        assert.equal(t1.rows[gi][1], String(pr.groups[gi].n), 'n is the engine\'s n');
        if (rank) { near(pr.groups[gi].median, ref.medians[gi], 'median'); assert.equal(t1.rows[gi][2 + mi], f3(ref.medians[gi])); }
        else { near(pr.groups[gi].mean, ref.means[gi].mean, 'mean'); assert.equal(t1.rows[gi][2 + mi], ci3(ref.means[gi].mean, ref.means[gi].ci)); }
      });
      if (id === 'kruskal') { near(pr.test.value, ref.H, 'H'); near(pr.test.p, ref.p, 'P of H'); has(w.R, `H(${ref.df}) = ${W.fixed(ref.H, 2)}, P = ${shownP(pr.test)}`);   /* the number is SciPy's (near, above), written as shown */ }
      if (id === 'mannwhitney') { near(pr.test.value, ref.U, 'U'); has(w.R, `${W.fixed(ref.U, 1)} for ${mk === 'silk' ? 'silk productivity' : 'cocoon weight'}`); }
    }
    /* the words name the test that was run, and no other family */
    const testRow = W.text(w.si.sections.find(s => s.id === 'how').rows.find(r => r.label === 'Test').value);
    /* (the figure's caption is left out of the search for "mean": the figure draws each group's mean and its 95% CI for every test, as on the Result page) */
    const body = w.report.sections.map(W.text).join('\n') + '\n' + w.S;
    if (rank) { assert.doesNotMatch(w.R + w.S, /Welch|Hedges|Shapiro/); assert.doesNotMatch(body, /\bmean\b/); assert.match(t1.columns[2], /\nmedian$/); assert.match(testRow, id === 'kruskal' ? /^Kruskal-Wallis test, then Dunn's test/ : /^Mann-Whitney test, two-sided/); }
    else { assert.doesNotMatch(w.R, /Kruskal|Mann-Whitney|Dunn|median/); assert.match(testRow, id === 'welchanova' ? /^Welch's ANOVA.*Welch's t-test/ : /^Welch's t-test/); }
    if (control) { has(testRow, 'for each diet against Leaf (2 comparisons)'); has(w.R, 'P values are Holm-adjusted for the two comparisons against Leaf.'); lacks(W.text(w.report.sections.find(x => x.id === 'results')) + W.text(w.si.sections.find(x => x.id === 'robust')), 'Blend and Pellet'); }
    else if (!keep) has(w.R, 'P values are Holm-adjusted for the three pairs.');
    assert.equal(w.inp.test.id, id); assert.equal(w.inp.test.control, control);
  });
}

test('without a shown result and without a questions plan the report is the Welch family by the number of groups, as its Result page runs', async () => {
  const p = ran('welch'); delete p.result; delete p.runs;
  const three = await written(sheet(), p), two = await written(sheet(TWO), p);
  assert.equal(three.inp.results[three.inp.plan.measures[0].key].primary.test, 'welchanova');
  assert.equal(two.inp.results[two.inp.plan.measures[0].key].primary.test, 'welch');
});

test('never a test the plan did not choose: before any run the report runs the plan\'s own test; a plan whose test cannot be run, a plan changed since the run, and a test that no longer fits the groups, give one plain line and no report', async () => {
  const flow = { flow: { rows: {}, choice: { id: 'kruskal', factors: 'one' } } };
  const notRun = /^The planned test has not been run yet\. Run it on the Result page: the report is written from that result\.$/;
  const p = ran('kruskal'); p.plan.answers = flow; delete p.result; delete p.runs;
  /* planned (the Kruskal-Wallis test, each diet against Leaf) and not yet run: the plan's test and options, as the Result page will run them */
  globalThis.TallyPlan = { analysis: () => ({ id: 'kruskal', canRun: true, control: 'Leaf' }) };
  try {
    const w = await written(sheet(), p), page = await resultPage(sheet(), 'kruskal', 'Leaf', 'Silk productivity (%)');
    assert.deepEqual(JSON.parse(JSON.stringify(w.inp.results[w.inp.plan.measures[0].key].primary)), JSON.parse(JSON.stringify(page.primary)));
    assert.doesNotMatch(w.R + w.S, /Welch/);
  } finally { delete globalThis.TallyPlan; }
  /* the plan's test cannot be run by this version (the Result page runs nothing in its place), or no test is planned */
  for (const an of [{ id: 'paired', canRun: false }, { id: null, none: true, canRun: false }]) {
    globalThis.TallyPlan = { analysis: () => an };
    try { assert.match((await Report.compute(sheet(), p, A, Adapter, X)).reason, notRun); } finally { delete globalThis.TallyPlan; }
  }
  /* the plan now names the Kruskal-Wallis test and the shown result is Welch's ANOVA: the Result page asks for a new run */
  const old = ran('welchanova'); old.plan.answers = flow;
  globalThis.TallyPlan = { analysis: () => ({ id: 'kruskal' }) };
  try { assert.match((await Report.compute(sheet(), old, A, Adapter, X)).reason, notRun); } finally { delete globalThis.TallyPlan; }
  /* a two-group test shown, and the sheet now has three groups; a control that is no longer a group */
  assert.match((await Report.compute(sheet(), ran('mannwhitney'), A, Adapter, X)).reason, notRun);
  assert.match((await Report.compute(sheet(l => !/,Leaf,/.test(l)), ran('kruskal', 'Leaf'), A, Adapter, X)).reason, notRun);
});

test('a test without wording: the page and the writer say that the wording is missing, and print no other test in its place', async () => {
  const c = await Report.compute(sheet(), ran('permutation'), A, Adapter, X);
  assert.equal(c.reason, 'The report has no wording yet for this test (permutation), so it is not written. The Result page shows the result.');
  assert.equal(c.results, undefined);
  /* the writer itself, handed a result of a test it has no words for */
  const w = await written(sheet(), ran('kruskal')), res = JSON.parse(JSON.stringify(w.inp.results));
  for (const k of Object.keys(res)) res[k].primary.test = 'paired';
  const r = W.report(w.inp.plan, res, w.inp.data), s = W.si(w.inp.plan, res, w.inp.data), txt = W.text(r) + '\n' + W.text(s);
  has(txt, 'The report has no wording yet for this test (paired), so its result is not written here. The Result page shows it.');
  assert.doesNotMatch(txt, /Welch|Kruskal|Dunn|Mann-Whitney|P = |P \||CI \(|to \d/);
  lacks(W.text(r.figure), 'above');
  assert.deepEqual(r.sections.find(x => x.id === 'results').tables, []);
  assert.equal(W.worded('paired'), false);
  for (const id of ['welch', 'welchanova', 'mannwhitney', 'kruskal']) assert.equal(W.worded(id), true);
  assert.ok(Array.isArray(W.arrive(w.inp.plan, res, w.inp.data)));
});

test('Figure 1: the brackets above the dots are Welch\'s t-test for each pair, so they are drawn only when that is the test of the report', async () => {
  for (const f of ['font-metrics.js', 'core.js', 'presets.js', 'model.js', 'points.js', 'draw.js', 'graphs.js', 'graphs-more.js', 'graphs-extra.js', 'figure.js', 'compact-grid.js', 'panel.js']) require(web('figures/' + f));
  const F = globalThis.TallyFigures;
  F.make.preset = JSON.parse(fs.readFileSync(web('figures/presets.json'), 'utf8')).presets.find(p => p.id === 'safe-common');
  const drawn = async (id, control) => { const w = await written(sheet(), ran(id, control)), r = Report.figure1({ inputs: w.inp }, 183); assert.ok(r.ok, r.reason); return { r, cap: W.text(w.report.figure) }; };
  const welch = await drawn('welchanova'), none = [await drawn('kruskal'), await drawn('kruskal', 'Leaf'), await drawn('welchanova', 'Leaf')];
  /* a P above the dots is drawn as "P = ..." */
  const texts = svg => svg.replace(/<title>[^<]*<\/title>|<desc>[^<]*<\/desc>/g, '').replace(/<[^>]+>/g, '|'), PVAL = /P\| = /;
  assert.match(texts(welch.r.svg), PVAL, 'the Welch brackets carry their P');
  assert.ok(welch.r.placed.every(it => it.description.comparisons === undefined));
  has(welch.cap, "Brackets above: Welch's t-test for each pair of diets, Holm-adjusted P.");
  for (const x of none) {
    assert.ok(x.r.placed.every(it => it.description.comparisons === 'none'));
    assert.doesNotMatch(texts(x.r.svg), PVAL, 'no P is drawn');
    lacks(x.cap, 'above');
  }
  const g = [{ name: 'a', values: [1, 2, 3, 4] }, { name: 'b', values: [5, 6, 7, 9] }, { name: 'c', values: [5, 6, 8, 9] }];
  assert.equal((F.make({ graph: 'dots', comparisons: 'none' }, { groups: g, yTitle: 'y' }).pairs || []).length, 0);
});

test('the ARRIVE checklist names the test that was run; a rank test gives no means', async () => {
  const w = await written(sheet(), ran('kruskal')), rows = W.arrive(w.inp.plan, w.inp.results, w.inp.data), row = id => rows.find(r => r.id === id).text;
  assert.match(row('7a'), /^Kruskal-Wallis test, then Dunn's test for each of the 3 pairs of diets/);
  assert.doesNotMatch(rows.map(r => r.text).join('\n'), /Welch|mean \d|Shapiro/);
  assert.equal(W.arriveState(w.inp.plan, w.inp.results, w.inp.data).results.desc, undefined);
});

/* ---- experimental units (Checking work 4): larvae in cages ---- */
/* changed 2 Dec 2026 (job nested-report): the report is now written on the cage means, n = 8 cages. Daniel, 25 Nov 2026
   (raw/2026-11-25-daniel-q69-suggestion-cannot-check-everything-best-statistics-practice-how-many-stats-done-*):
   "we're not making choices for people, we're following the stats"; decided by best practice, JOB-LOG 2026-12-02
   decision line (scope Q191 (1), MISTAKES rule 15: n follows the design). It never counts the larvae. */
test('nested data (40 larvae, 5 to a cage, 8 cages): the run of the shown test counts the 8 cages, and the report is written on the 8 cage means, never with the larvae as n', async () => {
  const vm = await import('node:vm'), store = new Map();
  const ctx = vm.createContext({ console, localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); } } });
  ctx.globalThis = ctx; ctx.UI = { el: () => ({}) };
  for (const f of ['stats.js', 'data.js', 'i18n.js', 'sheet.js', 'grid.js', 'panel.js']) vm.runInContext(fs.readFileSync(web(f), 'utf8'), ctx, { filename: f });
  const { Grid: G, TallyPanel: P, TallySheet: XS } = ctx, C = P.columns;
  /* the larvae of tests/right-panel-fix.test.mjs (SPEC section 6, case 4), labelled as the screens label them */
  const o = { Larva: [], Diet: [], 'Mass (mg)': [] };
  ['Leaf', 'Pellet'].forEach((diet, d) => { for (let c = 0; c < 4; c++) for (let i = 0; i < 5; i++) { o.Larva.push(`${diet[0]}${c + 1}-${i + 1}`); o.Diet.push(diet); o['Mass (mg)'].push(String(100 + 12 * d + 3 * c - 2 * d * c + ((i * 7 + c * 3 + d) % 5) * 0.5)); } });
  const t = { name: 't', rows: 20, cols: Array.from({ length: 3 }, (_, i) => ({ name: `Column ${i + 1}`, cells: new Array(20).fill('') })) };
  G._bind({ table: () => t, setTable: () => {}, changed: () => {}, columnsChanged: () => {}, say: () => {} }); G.reset();
  const names = Object.keys(o);
  G.paste([names.join('\t'), ...o.Larva.map((_, r) => names.map(n => o[n][r]).join('\t'))].join('\n'));
  C.setRole(t, 2, 'measure', true); C.setRole(t, 0, 'id'); C.setRole(t, 1, 'given');
  C.makeHolders(t, Array.from({ length: 8 }, (_, c) => [0, 1, 2, 3, 4].map(i => c * 5 + i)), 'cage');
  C.engineInto(t, { answers: { o_reach: { id: 'shared' } } });
  for (const id of ['mannwhitney', 'welch']) {
    const p = { id: 'p', name: 'Larvae', title: 'Larvae', example: null, plan: { answers: {}, sealed: null }, result: { ok: true, at: AT, planned: { id, control: '' }, primary: { test: id } } };
    /* the hand-over's run of the shown test, as the Result page builds it: 8 cages from 40 rows */
    const b = H.build({ cols: t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), labels: H.forSheet(JSON.parse(JSON.stringify(XS.metaOf(t)))), chosen: { id, factors: 'one' }, options: {} });
    assert.equal(b.ok, true); assert.equal(b.id, id); assert.equal(b.unit.n, 8); assert.equal(b.unit.rows, 40);
    const c = await Report.compute(t, p, A, Adapter, X);
    assert.equal(c.reason, undefined, String(c.reason));
    assert.deepEqual(c.results.m2.input.groups.map(g => g.values.length), [4, 4], 'n = 4 cages a diet, never 20 larvae');
    assert.equal(c.data.entered, 8);
    assert.match(W.text(W.report(c.plan, c.results, c.data)), /n is the number of cages/);
  }
});

/* ---- fix round (science review of 29 Nov 2026) ---- */
/* tied values: the typical (Hodges-Lehmann) difference is 0 while the groups differ. Cocoon weight is the tied
   measure (REFS.tied); the silk shell weights only fill the example's second column. */
function tiedSheet(names) {
  const lines = ['Worm,Diet,Cocoon weight (g),Silk shell weight (g)']; let n = 0;
  for (const g of names) REFS.tied.groups[g].forEach((v, i) => { n++; lines.push(`T${String(n).padStart(2, '0')},${g},${v.toFixed(2)},${(0.2 + 0.003 * ((n * 7) % 11) + 0.001 * i).toFixed(3)}`); });
  return X.exampleMeta(D.tableFromText(lines.join('\n'), 'Silkworm diets'), 'silkdiets');
}
const cocoonOf = w => w.inp.results[w.inp.plan.measures.find(m => m.name === 'Cocoon weight').key];
const sentence = (w, re) => (W.text(w.report.sections.find(s => s.id === 'results')).match(re) || [''])[0];

test('rank tests, tied values (Leaf 12 x 1.70; Blend 7 x 1.70 and 5 x 1.80): the typical difference is 0, and the report says "higher on Blend" from the ranks, never from the sign of that difference', async () => {
  const ref = REFS.tied.mannwhitney, w = await written(tiedSheet(['Leaf', 'Blend']), ran('mannwhitney')), pr = cocoonOf(w).primary.result;
  near(pr.test.value, ref.U, 'U'); near(pr.test.p, ref.p, 'P (exact, with ties)'); near(pr.effect.estimate, ref.estimate, 'typical difference'); near(pr.superiority.estimate, ref.superiority, 'probability of superiority');
  assert.equal(pr.effect.estimate, 0); assert.ok(pr.test.p < 0.05);
  assert.equal(sentence(w, /Cocoon weight was[^.;(]*/).trim(), 'Cocoon weight was higher on Blend than on Leaf');
  const eff = W.text(w.si.sections.find(s => s.id === 'effect').rows.find(r => /^Cocoon weight/.test(r.label)).value);
  has(eff, 'Leaf is lower; Blend is higher'); has(eff, 'Blend minus Leaf 0.00 (0.00 to 0.10)');
  has(w.R, `${W.fixed(ref.U, 1)} for cocoon weight`);
});

for (const control of ['', 'Leaf']) {
  test(`Kruskal-Wallis, tied values${control ? ', each diet against Leaf' : ''}: the direction of each pair is the sign of Dunn's z`, async () => {
    const ref = REFS.tied.kruskal, pairs = control ? ref.pairs_control : ref.pairs, w = await written(tiedSheet(['Leaf', 'Blend', 'Pellet']), ran('kruskal', control)), pr = cocoonOf(w).primary.result;
    near(pr.test.value, ref.H, 'H (corrected for ties)'); near(pr.test.p, ref.p, 'P of H'); near(pr.effect.estimate, ref.epsilon2, 'epsilon squared');
    assert.equal(pr.follow.pairs.length, pairs.length);
    pr.follow.pairs.forEach((q, n) => { const r = pairs[n]; assert.deepEqual(q.of, [r.j, r.i]); near(q.z, r.z, 'z'); near(q.pHolm, r.p, 'Holm P'); near(q.effect.estimate, r.estimate, 'typical difference'); });
    assert.ok(pairs[0].p < 0.05 && pairs[0].estimate === 0 && pairs[0].z > 0, 'Blend against Leaf: clear, typical difference 0, Blend ranks higher');
    const said = sentence(w, /Cocoon weight was[^.]*/);
    has(said, 'Cocoon weight was higher on Blend than on Leaf');
    if (!control) has(said, 'higher on Blend than on Pellet');
    assert.doesNotMatch(said, /higher on Leaf|higher on Pellet|than on Blend/);
    const eff = W.text(w.si.sections.find(s => s.id === 'effect').rows.find(r => /^Cocoon weight/.test(r.label)).value);
    assert.doesNotMatch(eff, /Blend is lower|Leaf is higher|Pellet is higher/);
    if (!control) has(eff, 'Blend is higher');
  });
}

test('a P below 0.0001 is written "P < 0.0001", never "P = < 0.0001"', async () => {
  /* no shown string (the writer's own form, "< 0.0001") */
  const tiny = o => JSON.parse(JSON.stringify(o), (k, v) => ((k === 'p' || k === 'pHolm') && typeof v === 'number' ? 1e-7 : v));
  const bare = o => JSON.parse(JSON.stringify(tiny(o)), function (k, v) { if (k === 'shown' || k === 'pHolmShown' || k === 'belowFloor') return undefined; return v; });
  /* the engine's shown value below its floor (the Result page's "< 1 × 10⁻¹⁵") */
  const floor = o => JSON.parse(JSON.stringify(tiny(o)), (k, v) => (k === 'shown' || k === 'pHolmShown' ? '1e-15' : k === 'belowFloor' ? true : v));
  for (const [id, keep] of [['kruskal', null], ['mannwhitney', TWO], ['welchanova', null], ['welch', TWO]]) {
    const w = await written(sheet(keep), ran(id)), res = bare(w.inp.results);
    const rf = floor(w.inp.results), tf = W.text(W.report(w.inp.plan, rf, w.inp.data)) + '\n' + W.text(W.si(w.inp.plan, rf, w.inp.data)) + '\n' + W.arrive(w.inp.plan, rf, w.inp.data).map(r => r.text).join('\n');
    assert.doesNotMatch(tf, /=\s*<|=\s*not known/, id + ': a shown value below the floor is never "P = <"'); if (id !== 'welchanova') assert.match(tf, /P\s<\s0\.001/, id);   /* below 0.001 "< 0.001" with the bound in brackets (job figure-words, Daniel 5 Dec 2026: "you can give the < 0.001 in the main and the actual number in brackets") */   /* Holm-adjusted pairs of Welch's ANOVA keep the writer's "< 0.0001" (checked above) */
    const txt = W.text(W.report(w.inp.plan, res, w.inp.data)) + '\n' + W.text(W.si(w.inp.plan, res, w.inp.data)) + '\n' + W.arrive(w.inp.plan, res, w.inp.data).map(r => r.text).join('\n');
    has(txt, '< 0.001'); assert.doesNotMatch(txt, /=\s*<|=\s*not known/, id);
    if (id === 'kruskal') has(txt, 'H(2) = 9.56, P <\u00a00.001');
    if (id === 'mannwhitney') has(txt, 'Mann-Whitney U was 35.0 for silk productivity'); has(txt, 'P <\u00a00.001');
    // 3 diets of 6 larvae: fewer than 4 x 3 = 12 per group, so the shape check is not run and no W is written (engine-fix-3a, 29 Nov 2026; was 'W = 0.96, P < 0.0001')
    if (id === 'welchanova') has(txt, 'Normality check: not run. With 6 larvae in the smallest group, this check cannot reliably tell normal from non-normal data.');
  }
});

test('a rank test\'s figure is the box graph (median and quartiles, every value), and its caption says so; the intervals are said once to be unadjusted while P is adjusted', async () => {
  const F = globalThis.TallyFigures;
  const kw = await written(sheet(), ran('kruskal')), mw = await written(sheet(TWO), ran('mannwhitney')), wa = await written(sheet(), ran('welchanova')), wt = await written(sheet(TWO), ran('welch'));
  for (const w of [kw, mw]) {
    const r = Report.figure1({ inputs: w.inp }, 183); assert.ok(r.ok, r.reason);
    assert.ok(r.placed.every(it => it.description.graph === 'box' && it.description.comparisons === 'none'));
    has(W.text(w.report.figure), 'Line in the box: median. Box: quartiles. Whiskers: the furthest values within 1.5 times the height of the box.'); assert.ok(r.items.every(i => i.ok));
    assert.doesNotMatch(w.R + w.S, /\bmean\b/, 'no mean anywhere in a rank test\'s report');
  }
  /* the box graph is another drawing than the dots with the mean and its CI */
  const g = [{ name: 'a', values: [1, 2, 3, 20] }, { name: 'b', values: [5, 6, 7, 9] }], box = F.make({ graph: 'box', comparisons: 'none' }, { groups: g, yTitle: 'y' });
  assert.ok(box.ok, box.reason); assert.notEqual(box.svg, F.make({ graph: 'dots', comparisons: 'none' }, { groups: g, yTitle: 'y' }).svg);
  for (const w of [wa, wt]) { const r = Report.figure1({ inputs: w.inp }, 183); assert.ok(r.placed.every(it => it.description.graph === 'dots')); has(W.text(w.report.figure), 'Bracket: mean and 95% CI.'); }
  const NOT = /95% CIs? (are|is) (for each \w+ alone and )?(are )?not adjusted/g, count = t => (t.match(/(?<!an overall P is )not adjusted/g) || []).length;   /* the Holm sentence says an overall P is not adjusted (7 Dec 2026): not an interval */
  assert.equal(count(kw.R + kw.S), 1); has(kw.R, 'The 95% CIs are for each pair alone and are not adjusted; the P values are.');
  assert.equal(count(mw.R + mw.S), 0, 'one comparison: nothing to adjust'); assert.equal(count(wt.R + wt.S), 0);
  /* since 5 Dec 2026 (job report-figures, science review of Daniel's "effect sizes always go in"): the report shows each pair's CI beside its Holm P, so it says so once itself; the SI says it once too */
  assert.equal(count(wa.R), 1); has(wa.R, 'The 95% CIs are for each pair alone and are not adjusted; the P values are.'); assert.equal(count(wa.S), 1); has(W.text(wa.si.sections.find(s => s.id === 'checks')), 'The 95% CIs of the differences are for each pair alone and are not adjusted'); void NOT;
});

test('the rank tests\' own effect sizes are in the supplementary information: epsilon squared (Kruskal-Wallis), probability of superiority (Mann-Whitney)', async () => {
  const kw = await written(sheet(), ran('kruskal')), mw = await written(sheet(TWO), ran('mannwhitney'));
  const rowOf = (w, label) => { const r = w.si.sections.find(s => s.id === 'effect').rows.find(x => x.label === label); assert.ok(r, label); return W.text(r.value); };
  const e = rowOf(kw, 'Epsilon squared'), s = rowOf(mw, 'Probability of superiority');
  for (const [mi, mk] of ['silk', 'cocoon'].entries()) {
    const k = kw.inp.results[kw.inp.plan.measures[mi].key].primary.result, m = mw.inp.results[mw.inp.plan.measures[mi].key].primary.result;
    near(k.effect.estimate, REFS.cases[mk].kruskal.epsilon2, 'epsilon squared'); near(m.superiority.estimate, REFS.cases[mk].mannwhitney.superiority, 'probability of superiority');
    has(e, `${W.fixed(REFS.cases[mk].kruskal.epsilon2, 2)}`);
    has(s, `${W.fixed(REFS.cases[mk].mannwhitney.superiority, 2)} (95% CI ${W.fixed(m.superiority.ci[0], 2)} to ${W.fixed(m.superiority.ci[1], 2)}; interval checked by simulation only)`);   /* the label: review round 2, tested below */
  }
  has(e, 'Silk productivity 0.56; cocoon weight 0.00'.slice(0, 22)); has(s, 'Blend');
});

/* ---- last fix (review round 2, 29 Nov 2026) ---- */
test('Mann-Whitney: the interval of the probability of superiority is the engine\'s own combination, checked by simulation only; the engine says so and the report, its Word text included, labels it', async () => {
  const mw = await written(sheet(TWO), ran('mannwhitney')), LABEL = 'interval checked by simulation only';
  for (const m of mw.inp.plan.measures) assert.equal(mw.inp.results[m.key].primary.result.superiority.validation, 'interval_validated_by_simulation_only', 'the engine hands its validation on');
  const row = sec => W.text(sec.rows.find(x => x.label === 'Probability of superiority').value);
  const s = row(mw.si.sections.find(x => x.id === 'effect'));
  assert.match(s, /Silk productivity 0\.97 \(95% CI 0\.59 to 1\.00; interval checked by simulation only\); cocoon weight 0\.39 \(95% CI 0\.12 to 0\.75; interval checked by simulation only\)/);
  /* the label follows the engine's value, and goes through tr(): without the value there is no label; a translation is used */
  const bare = JSON.parse(JSON.stringify(mw.inp.results)); for (const k of Object.keys(bare)) { delete bare[k].primary.result.superiority.validation; const rb = bare[k].primary.rankBiserial; if (rb && rb.result && rb.result.effect) delete rb.result.effect.validation; }   /* the rank-biserial's label too (job stats-g6-s1, fix round 1) */
  lacks(W.text(W.si(mw.inp.plan, bare, mw.inp.data)), LABEL);
  globalThis.TALLY_STRINGS = { [LABEL]: 'XX-LABEL' };
  try { has(row(W.si(mw.inp.plan, mw.inp.results, mw.inp.data).sections.find(x => x.id === 'effect')), '0.59 to 1.00; XX-LABEL)'); } finally { delete globalThis.TALLY_STRINGS; }
  /* the Word file's paragraphs are made from the same writer text */
  const blocks = await Report.wordBlocks({ inputs: mw.inp, report: mw.report, si: mw.si }, 'si', ran('mannwhitney'));
  has(JSON.stringify(blocks), LABEL);
});

test('three groups where only one pair differs: the SI effect row names that pair, as the Results sentence does', async () => {
  /* Leaf and Blend apart, Pellet between them and wide: only Blend against Leaf is clear, so no group differs from all the others */
  const lines = ['Worm,Diet,Cocoon weight (g),Silk shell weight (g)']; let n = 0;
  const data = { Leaf: [1.50, 1.52, 1.54, 1.56, 1.58, 1.60], Blend: [1.90, 1.92, 1.94, 1.96, 1.98, 2.00], Pellet: [1.45, 1.59, 1.70, 1.80, 1.91, 2.05] };
  for (const g of Object.keys(data)) for (const v of data[g]) { n++; lines.push(`S${String(n).padStart(2, '0')},${g},${v.toFixed(2)},${(0.2 + 0.001 * ((n * 5) % 7)).toFixed(3)}`); }
  for (const id of ['welchanova', 'kruskal']) {
    const w = await written(X.exampleMeta(D.tableFromText(lines.join('\n'), 'Silkworm diets'), 'silkdiets'), ran(id));
    const said = sentence(w, /Cocoon weight was[^(]*/).trim(), eff = W.text(w.si.sections.find(s => s.id === 'effect').rows.find(r => /^Cocoon weight/.test(r.label)).value);
    assert.equal(said, 'Cocoon weight was higher on Blend than on Leaf; Blend and Pellet did not differ significantly', id);
    has(eff, said);
    assert.match(JSON.stringify(w), /Leaf and Pellet did not differ significantly/, id + ': the third pair is still said');
    assert.doesNotMatch(eff, /are alike/, 'never only the pairs that are alike, with the clear pair left out');
  }
});

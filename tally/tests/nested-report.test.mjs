// Nested data (larvae in cages) in the report (job nested-report, 2 Dec 2026; REMAINING row 7, scope Q191 (1)).
// Decided 2 Dec by best practice (JOB-LOG decision line; MISTAKES rule 15: n follows the design): the report is
// written on the cage means, n = number of cages, exactly as the Result page computed them (the hand-over's run:
// one value per cage, the plain mean of its larvae, every cage weighted the same, scope Q88 (a)). No new statistic.
// Checking work 4: 40 larvae in 8 cages give n = 8, never 40. Cages are of unequal size here, so a pooled larva
// mean and the mean of the cage means differ.
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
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
const X = globalThis.TallySheet;
const A = await load();
globalThis.TallyEngineA = A;
const AT = '2026-12-02T10:00:00.000Z';

/* 40 larvae in 8 cages of unequal size (3 to 7), 4 cages a diet; the masses differ by cage, so a pooled mean is not the mean of cage means */
export const SIZES = [3, 5, 6, 5, 4, 5, 7, 5];
export function larvae() {
  const o = { Larva: [], Diet: [], 'Mass (mg)': [] }, cages = [];
  let r = 0;
  SIZES.forEach((s, c) => {
    const diet = c < 4 ? 'Leaf' : 'Pellet', rows = [];
    for (let i = 0; i < s; i++) { o.Larva.push(`C${c + 1}-${i + 1}`); o.Diet.push(diet); o['Mass (mg)'].push(String(100 + (c < 4 ? 0 : 9) + 4 * (c % 4) + ((i * 7 + c * 3) % 5) * 0.5)); rows.push(r++); }
    cages.push(rows);
  });
  return { o, cages };
}
/* the sheet as the screens label it: Larva the id, Diet the given group, Mass the measure, the cages made with the right panel (panel.js makeHolders) */
export function caged() {
  const store = new Map();
  const ctx = vm.createContext({ console, localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); } } });
  ctx.globalThis = ctx; ctx.UI = { el: () => ({}) };
  for (const f of ['stats.js', 'data.js', 'i18n.js', 'sheet.js', 'grid.js', 'panel.js']) vm.runInContext(fs.readFileSync(web(f), 'utf8'), ctx, { filename: f });
  const { Grid: G, TallyPanel: P } = ctx, C = P.columns, { o, cages } = larvae(), n = o.Larva.length;
  const t = { name: 't', rows: n, cols: Array.from({ length: 3 }, (_, i) => ({ name: `Column ${i + 1}`, cells: new Array(n).fill('') })) };
  G._bind({ table: () => t, setTable: () => {}, changed: () => {}, columnsChanged: () => {}, say: () => {} }); G.reset();
  const names = Object.keys(o);
  G.paste([names.join('\t'), ...o.Larva.map((_, r) => names.map(k => o[k][r]).join('\t'))].join('\n'));
  C.setRole(t, 2, 'measure', true); C.setRole(t, 0, 'id'); C.setRole(t, 1, 'given');
  C.makeHolders(t, cages, 'cage');
  C.engineInto(t, { answers: { o_reach: { id: 'shared' } } });
  return { t, cages, o };
}
export function project(id) {
  return { id: 'p', name: 'Larvae', title: 'Larvae', example: null, plan: { answers: {}, sealed: null }, result: { ok: true, at: AT, planned: { id, control: '' }, primary: { test: id } } };
}
/* the Result page's run (result.js: TallyHandover.build with forSheet labels) */
export function resultRun(t, id) {
  return H.build({ cols: t.cols.map(c => ({ name: c.name, cells: c.cells.slice(0, t.rows) })), labels: H.forSheet(JSON.parse(JSON.stringify(X.metaOf(t)))), chosen: { id, factors: 'one' }, options: {} });
}
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
export function cageMeans(o, cages) {
  const by = { Leaf: [], Pellet: [] };
  cages.forEach(rows => by[o.Diet[rows[0]]].push(mean(rows.map(r => +o['Mass (mg)'][r]))));
  return by;
}

/* ---- step 0: what exists (Checking work 12) ---- */
test('step 0: the Result page run on 40 larvae in 8 unequal cages counts 8 cages, and the engine is given one value a cage: the plain mean of its larvae (equal weight a cage)', async () => {
  const { t, cages, o } = caged(), by = cageMeans(o, cages);
  for (const id of ['welch', 'mannwhitney']) {
    const b = resultRun(t, id);
    assert.equal(b.ok, true, JSON.stringify(b).slice(0, 300));
    assert.deepEqual([b.unit.level, b.unit.n, b.unit.rows], ['holder', 8, 40]);
    const x = await Adapter.run(A, b);
    assert.equal(x.ok, true);
    /* the engine counts the cages (its own record), and its unit means (units.mjs unitRows, what the Result page's figure and counts show, result.js) are the plain cage means */
    assert.deepEqual(x.primary.result.counts.byGroup, [4, 4], 'n = 4 cages a diet, never the larvae');
    assert.deepEqual([x.primary.result.units.n, x.primary.result.units.rows], [8, 40]);
    const g = x.input.groups;
    assert.deepEqual(g.map(q => q.name), ['Leaf', 'Pellet']);
    for (const q of g) {
      const m = A.unitRows(q.holders, 'average', [{ values: q.values, how: 'mean' }]).cols[0];
      assert.equal(m.length, 4);
      m.forEach((v, i) => assert.ok(Math.abs(v - by[q.name][i]) < 1e-9, `${q.name} cage ${i + 1}: ${v} against ${by[q.name][i]}`));
      assert.ok(Math.abs(x.primary.result.groups[g.indexOf(q)].mean - m.reduce((s2, v) => s2 + v, 0) / 4) < 1e-9, 'the group mean is the mean of the cage means (equal weight a cage)');
    }
  }
});

/* ---- step 1: the report on cage means (Checking work 4: n = 8 cages, never 40 larvae) ---- */
const W = require(web('report-writer.js'));
async function writtenNested(id, t0) {
  const t = t0 || caged().t, c = await Report.compute(t, project(id), A, Adapter, X);
  assert.equal(c.reason, undefined, String(c.reason));
  const report = W.report(c.plan, c.results, c.data), si = W.si(c.plan, c.results, c.data);
  return { t, c, report, si, R: W.text(report), S: W.text(si) };
}
for (const id of ['welch', 'mannwhitney']) {
  test(`step 1 (${id}): the report on 40 larvae in 8 cages is written on the cage means, n = 4 cages a diet (8 in all), never the larvae; its numbers are the Result page's own`, async () => {
    const w = await writtenNested(id), x = await Adapter.run(A, resultRun(w.t, id)), mine = w.c.results.m2;
    assert.deepEqual(w.c.plan.unit, { one: 'cage', many: 'cages' });
    assert.deepEqual(w.c.plan.nested, { one: 'larva', many: 'larvae', rows: 40, holders: 8 });
    assert.equal(w.c.data.entered, 8);
    /* the same engine result as the Result page: test, P, effect */
    assert.deepEqual(mine.primary.result.test, x.primary.result.test);
    assert.deepEqual(mine.primary.result.effect, x.primary.result.effect);
    assert.deepEqual(mine.primary.result.groups, x.primary.result.groups);
    /* what the report counts and draws: the cage means, the engine's own unit means */
    assert.deepEqual(mine.input.groups.map(g => g.values.length), [4, 4]);
    const by = cageMeans(caged().o, caged().cages);
    for (const g of mine.input.groups) g.values.forEach((v, i) => assert.ok(Math.abs(v - by[g.name][i]) < 1e-9));
    /* in words */
    // changed 6 Dec 2026 on Daniel's words (job figure-words): "don't start sentences with numbers"; "the methods written there is bad and not a coherent paragraph"
    assert.match(w.R, /^Eight cages \(1 to 8\) were studied, 4 in each of 2 diets: Leaf and Pellet\. The 40 larvae shared 8 cages\. Each cage gave one value, the mean of its larvae, every cage weighted the same; so the cage is the experimental unit and n is the number of cages\./m);
    assert.match(w.R, /n = 4 cages per diet/);
    assert.match(w.R, /Each dot is one cage, the mean of its larvae/);
    assert.match(w.R, /Leaf \| 4 \|/); assert.match(w.R, /Pellet \| 4 \|/);
    assert.doesNotMatch(w.R + w.S, /\b(19|21|40) (cages|values|per diet)|n = (19|20|21|40)\b|all 40\b/);
    assert.match(w.S, /Groups and unit: 2 diets, 4 cages each\. The 40 larvae shared 8 cages; the mean of each cage is one value, so each cage is the experimental unit/);
    assert.match(w.S, /Independence: The larvae in one cage are not independent of each other, so each cage was averaged and counted once: the cage is the unit/);
    assert.match(w.S, /Missing values: None: all 8 cages have a value, and all were used/);
    assert.match(w.S, /Cages: 8 entered \(1 to 8\), 4 per diet; all 8 analysed/);
    assert.match(w.S, /Larvae: 40 in the 8 cages; each cage analysed as the mean of its larvae/);
    /* Table S1: every larva, with its cage */
    assert.deepEqual(w.si.table.columns, ['Larva', 'Cage', 'Diet', 'Mass (mg)']);
    assert.equal(w.si.table.rows.length, 40);
    assert.match(W.text(w.si.table.title), /^Table S1\. The 40 larvae in the 8 cages: mass\.$/);
    /* ARRIVE: n per group is the cages */
    assert.deepEqual(W.arriveState(w.c.plan, w.c.results, w.c.data).results.n, [4, 4]);
  });
}

/* changed 6 Dec 2026 (job allow-for): Q191 option A, decided 5 Dec by two independent science checks (tally/QUESTIONS.md): the report is now
   written on the cage means of the larvae present, n = cages (the cases in tests/nested-gaps.test.mjs); it was refused here before */
test('step 1: a larva left out inside a cage: the report is written on the cage means of the larvae present, n = 8 cages, never 39', async () => {
  const { t } = caged();
  X.setMark(t, 3, 2, 'out', 'spilt');
  const c = await Report.compute(t, project('welch'), A, Adapter, X);
  assert.equal(c.reason, undefined, String(c.reason));
  assert.deepEqual(c.results.m2.primary.result.counts.byGroup, [4, 4]);
  /* a mass left empty in one larva: the same */
  const u = caged().t; u.cols[2].cells[3] = '';
  const e = await Report.compute(u, project('welch'), A, Adapter, X);
  assert.equal(e.reason, undefined); assert.deepEqual(e.results.m2.primary.result.counts.byGroup, [4, 4], 'never "9 cages" or "8 of 9 values"');
});

/* ---- step 2: the person's name in the report (REMAINING row 1, last part) ---- */
test('step 2: the name set in Tally is one line under the report title (report.author), and in the copied text; none set: nothing', async () => {
  const keep = globalThis.TallyDash;
  try {
    globalThis.TallyDash = { name: () => 'Aoife Ní Bhriain' };
    let w = await writtenNested('welch');
    assert.equal(w.c.plan.author, 'Aoife Ní Bhriain'); assert.equal(w.report.author, 'Aoife Ní Bhriain');
    assert.equal(w.si.author, undefined, 'one line, in the report only');
    globalThis.TallyDash = { name: () => '' };
    w = await writtenNested('welch');
    assert.equal(w.c.plan.author, undefined); assert.equal('author' in w.report, false);
    /* not set now, but on the sealed plan (plan-seal.js record.person): that name */
    globalThis.TallyDash = { name: () => '' };
    const p = project('welch'); p.plan.sealed = { at: AT, sha256: 'x', record: { person: 'B. Person\n' } };
    const c = await Report.compute(caged().t, p, A, Adapter, X);
    assert.equal(c.plan.author, 'B. Person');
    /* main's dashboard before name-help: prefs().name */
    globalThis.TallyDash = { prefs: () => ({ name: 'C. Person' }) };
    assert.equal((await Report.compute(caged().t, project('welch'), A, Adapter, X)).plan.author, 'C. Person');
  } finally { globalThis.TallyDash = keep; }
});
test('step 2: the Word file and the A4 page put the name under the title (report-page.js source), as a plain line', () => {
  const src = fs.readFileSync(web('report-page.js'), 'utf8');
  assert.match(src, /out\.push\(\{ kind: 'title', text: R\.title \}\);\n\s*if \(R\.author\) out\.push\(\{ kind: 'para', runs: \[R\.author\] \}\);/);
  assert.match(src, /R\.author \? el\('div', \{ class: 'p-by', text: R\.author \}\) : null/);
  assert.match(src, /if \(doc\.author\) lines\.push\(t\(doc\.author\)\);/);
});

/* ---- step 3: reference (Checking work 3 and 14): SciPy 1.18.1 on the same larvae, cage means taken by plain averaging
   (docs/jobs/nested-report/reference-scipy.py, output reference-scipy.json; the engine's answers were committed first,
   engine-answers.json). Mann-Whitney: SciPy gives U of Leaf (1); the engine gives U of Pellet, 4 x 4 - 1 = 15, same P. */
const REF = { welch: { t: 2.5107259029090208, df: 5.997941935317427, p: 0.045871599646088286, diff: 9.06547619047619, ci: [0.22967843978731217, 17.901273941165066] }, mannwhitney: { U: 16 - 1, p: 0.05714285714285714 } };
test('step 3: the report\'s numbers on the cage means match SciPy (Welch t, df, P, difference and its 95% CI; exact Mann-Whitney U and P)', async () => {
  const near = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b)), `${what}: ${a} against ${b}`);
  const w = (await writtenNested('welch')).c.results.m2.primary.result;
  near(w.test.value, REF.welch.t, 't'); near(w.test.df, REF.welch.df, 'df'); near(w.test.p, REF.welch.p, 'P');
  near(w.effect.estimate, REF.welch.diff, 'difference'); near(w.effect.ci[0], REF.welch.ci[0], 'CI low'); near(w.effect.ci[1], REF.welch.ci[1], 'CI high');
  const m = (await writtenNested('mannwhitney')).c.results.m2.primary.result;
  near(m.test.value, REF.mannwhitney.U, 'U'); near(m.test.p, REF.mannwhitney.p, 'P');
});

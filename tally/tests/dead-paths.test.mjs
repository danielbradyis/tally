// Job dead-paths (6 Dec 2026; Daniel 5 Dec: "the user cannot do all the work, end up there and be told 'cannot run it yet'"): the groups of
// answer paths tests/no-dead-ends.test.mjs found ending at "cannot run this test yet", each with the chooser's own name (TrialChoice.choose on
// the question flow's facts, never a name typed here), the plan, the hand-over and engine, the report and the Result page.
// W2: paired t, Wilcoxon and Friedman on holder means ("One value per vial under each condition, then ..."): 8 vials of 3 flies, every fly
// measured under each condition; numbers equal SciPy on the vial means (tests/dead-paths-refs.py, .json).
// Run from tally/: node --test tests/dead-paths.test.mjs     MIT License, Copyright (c) 2026 Daniel Brady.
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
const REF = JSON.parse(fs.readFileSync(path.join(here, 'dead-paths-refs.json'), 'utf8'));

/* the chooser, the families and the plan as the Plan page runs them (as tests/no-dead-ends.test.mjs loads them) */
const ctx = vm.createContext({ console, UI: { el: () => null }, TallyIcons: { svg: () => '' } });
ctx.globalThis = ctx;
const FAMILIES = ['registry.js', ...fs.readdirSync(web('families')).filter(f => f.endsWith('.js') && f !== 'registry.js').sort()].map(f => 'source/web/families/' + f);
for (const f of ['source/web/i18n.js', 'tools/session-tester/choice.js', ...FAMILIES, 'source/web/plan.js']) vm.runInContext(fs.readFileSync(path.join(tally, f), 'utf8'), ctx, { filename: f });
const QF = fs.readFileSync(web('qflow.js'), 'utf8'), at = QF.indexOf('const chosen = ch => ({'), end = QF.indexOf('\n  });', at);
const chosen = vm.runInContext('(() => { const chosen = ' + QF.slice(at + 'const chosen = '.length, end + 5).replace(/;\s*$/, '') + '; return chosen; })()', ctx);   /* named, as several results call it for each result */
const planOf = c => ctx.TallyPlan.analysis({ groups: Array.from({ length: c.k }, (_, i) => 'g' + (i + 1)), flow: { rows: { work: [], question: [], groups: [] }, choice: c } });

/* the hand-over, the engine and the report as the Result and Report pages run them */
for (const f of ['stats.js', 'i18n.js', 'data.js', 'sheet.js', 'arrive.js']) require(web(f));
const Adapter = require(web('engine-adapter.js')), H = require(web('handover.js')), Report = require(web('report-page.js')), W = require(web('report-writer.js'));
const X = globalThis.TallySheet;
const A = await load();
globalThis.TallyEngineA = A;

/* the question flow's facts that reach each test (found by the whole walk): each vial had every condition, one after the other, with every fly in it measured under each */
const VIALS = { differs: 'yes', amounts: 'one', sexQ: 'yes', second: 'no', when: 'end', cross: 'both', unsure: [], positive: true, sexApart: true, blocks: [], tied: [],
  words: { measure: 'the result', subject: 'fly', subjects: 'flies', holder: 'vial', holders: 'vials', line_one: 'genotype' }, lines: { count: 2, q: 'yes' },
  secondInfo: { name: 'diet', levels: 2, crossed: 'yes' }, reps: null, covariates: [], covariatesNot: [], unitAssumed: [], unitCautions: [], unitNote: '', again: 'nd',
  recognisable: 'nd', rowUnit: null, holders: { shared: true, H: 20, perSide: 10, per: 4 }, several: null };
const W2 = { pairedt: Object.assign({}, VIALS, { kind: 'number' }), wilcoxon: Object.assign({}, VIALS, { kind: 'score' }), friedman: Object.assign({}, VIALS, { kind: 'score', amounts: 'amounts' }) };

/* 8 vials of 3 flies, every fly under each condition (the same formula as tests/dead-paths-refs.py) */
const CONDS = ['Before', 'After', 'Later'];
const value = (v, i, c) => Math.round((100 + v * 2 + i * 0.7 + [0, 0.35, 0.3][c] + (v % 3) * 0.17 * (c > 0 ? 1 : 0) + v * v * 0.013 * c + ((v * 7 + i * i * 3 + c * 5 + v * v) % 13) * 0.29) * 1e4) / 1e4;
function vialData(k) {
  const o = { Vial: [], Fly: [], Condition: [], 'Mass (mg)': [] };
  for (let v = 0; v < 8; v++) for (let i = 0; i < 3; i++) for (let c = 0; c < k; c++) { o.Vial.push(`V${v + 1}`); o.Fly.push(`V${v + 1}-${i + 1}`); o.Condition.push(CONDS[c]); o['Mass (mg)'].push(String(value(v, i, c))); }
  return o;
}
/* the sheet labelled through the right panel (panel.js), as the screens label it: the vials made with the panel */
function vialSheet(k) {
  const store = new Map(), c2 = vm.createContext({ console, localStorage: { getItem: q => (store.has(q) ? store.get(q) : null), setItem: (q, v) => { store.set(q, String(v)); } } });
  c2.globalThis = c2; c2.UI = { el: () => ({}) };
  for (const f of ['stats.js', 'data.js', 'i18n.js', 'sheet.js', 'grid.js', 'panel.js']) vm.runInContext(fs.readFileSync(web(f), 'utf8'), c2, { filename: f });
  const { Grid: G, TallyPanel: P } = c2, C = P.columns, o = vialData(k), names = ['Fly', 'Condition', 'Mass (mg)'], n = o.Fly.length;
  const t = { name: 't', rows: n, cols: names.map((_, i) => ({ name: `Column ${i + 1}`, cells: new Array(n).fill('') })) };
  G._bind({ table: () => t, setTable: () => {}, changed: () => {}, columnsChanged: () => {}, say: () => {} }); G.reset();
  G.paste([names.join('\t'), ...o.Fly.map((_, r) => names.map(q => o[q][r]).join('\t'))].join('\n'));
  C.setRole(t, 2, 'measure', true); C.setRole(t, 0, 'id'); C.setRole(t, 1, 'given');
  C.makeHolders(t, Array.from({ length: 8 }, (_, v) => Array.from({ length: 3 * k }, (_, j) => v * 3 * k + j)), 'vial');
  C.engineInto(t, { answers: { o_reach: { id: 'shared' } } });
  t.meta = JSON.parse(JSON.stringify(X.metaOf(t)));
  return t;
}
const project = (id, c) => ({ id: 'p', name: 'Vials', title: 'Vials', example: null, plan: { answers: { flow: { rows: { work: [], question: [], groups: [] }, choice: c }, groups: CONDS.slice(0, c.k) }, sealed: null },
  result: { ok: true, at: '2026-12-06T10:00:00.000Z', planned: { id, control: '' }, primary: { test: id } } });
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) < tol, `${what}: ${a} against ${b}`);

for (const id of ['pairedt', 'wilcoxon', 'friedman']) {
  test(`W2 ${id} on holder means: the chooser's name runs; the engine on the vial means equals SciPy; the report counts vials`, async () => {
    const ch = ctx.TrialChoice.choose(W2[id]);
    assert.equal(ch.id, id); assert.equal(ch.summary, 'mean');
    assert.match(ch.name, /^One value per vial under each condition, then /);
    const c = chosen(ch), k = id === 'friedman' ? 3 : 2, pl = planOf(c);
    assert.equal(pl.canRun, true, pl.lines.join(' | ')); assert.doesNotMatch(pl.lines.join(' '), /cannot run/);
    const t = vialSheet(k);
    const b = H.build({ cols: t.cols.map(q => ({ name: q.name, cells: q.cells.slice(0, t.rows) })), labels: H.forSheet(JSON.parse(JSON.stringify(X.metaOf(t)))), chosen: c, options: { order: CONDS.slice(0, k) } });
    assert.equal(b.ok, true, JSON.stringify(b).slice(0, 300));
    assert.deepEqual([b.unit.level, b.unit.n, b.unit.rows, b.unit.averaged], ['holder', 8, 24 * k, true]);
    const x = await Adapter.run(A, b), pr = x.primary.result;
    assert.equal(x.ok, true); assert.equal(pr.ok, true, JSON.stringify(pr).slice(0, 300));
    const e = REF[id];
    if (id === 'pairedt') { near(pr.test.value, e.t, 1e-9, 't'); near(pr.test.p, e.p, 1e-9, 'P'); near(pr.effect.estimate, e.mean, 1e-9, 'mean difference'); near(pr.effect.ci[0], e.ci[0], 1e-9, 'CI low'); near(pr.effect.ci[1], e.ci[1], 1e-9, 'CI high'); }
    if (id === 'wilcoxon') { near(pr.test.value, e.V, 1e-9, 'V'); near(pr.test.p, e.p, 1e-9, 'exact P'); }
    /* Friedman: the statistic and its chi-square P equal SciPy; the engine's P is exact (permutation), which SciPy does not give */
    if (id === 'friedman') { near(pr.test.value, e.chisq, 1e-9, 'chi-square'); near(pr.test.pChiSquare, e.p, 1e-9, 'chi-square P'); }
    const r = await Report.compute(t, project(id, c), A, Adapter, X);
    assert.equal(r.reason, undefined, String(r.reason));
    const text = W.text(W.report(r.plan, r.results, r.data));
    assert.match(text, /The 24 flies shared 8 vials\. Each vial gave one value under each condition, the mean of its flies/);
    assert.match(text, /n = 8 vials/); assert.doesNotMatch(text, /several share a container/);
  });
}

import { chromium, openResult } from './wire-three-page.mjs';
test('page W2: paired t on vial means with the chooser\'s name runs on the Result page, n = 8 vials', { skip: !chromium && 'no browser' }, async () => {
  const ch = ctx.TrialChoice.choose(W2.pairedt), o = vialData(2);
  const c = { id: 'pairedt', order: ['Before', 'After'], cols: Object.keys(o).map(name => ({ name, cells: o[name] })),
    roles: [{ role: 'holder' }, { role: 'id' }, { role: 'given' }, { role: 'measure' }], sheet: { layout: 'long', differs: 'given', together: true, reached: 'holder' }, choice: chosen(ch) };
  const b = await chromium.launch();
  try {
    const r = await openResult(b, c);
    assert.deepEqual(r.errors, []); assert.equal(r.alert, '');
    assert.doesNotMatch(r.pick + r.after, /cannot run/);
    assert.match(r.details, /t\(7\)/, 'the paired t-test on 8 vials');   // in All the details since plain words (6 Dec 2026)
  } finally { await b.close(); }
});

/* ---- SEV: several results (the rule decided 11 Nov 2026; choice.js chooseCore): Mass by Welch's t-test and Climbed by Fisher's test, both
   main, one change is enough: Holm across the two; numbers equal SciPy (tests/dead-paths-refs.py) ---- */
const S = require(web('several.js'));
const SEV = { differs: 'yes', kind: 'number', amounts: 'one', second: 'no', when: 'end', cross: 'no', unsure: [], positive: true, sexApart: true, blocks: [], tied: [], lines: null,
  words: { measure: 'the result', subject: 'fly', subjects: 'flies', holder: 'vial', holders: 'vials', line_one: 'genotype' }, secondInfo: { name: 'diet', levels: 2, crossed: 'yes' },
  reps: null, covariates: [], covariatesNot: [], unitAssumed: [], unitCautions: [], unitNote: '', again: 'nd', recognisable: 'nd', rowUnit: null, holders: { shared: false },
  several: { rule: 'one', items: [{ label: 'result 1', name: 'Mass', kind: 'number', role: 'main' }, { label: 'result 2', name: 'Climbed', kind: 'yesno', role: 'main' }] } };
const MASS = { Control: [101.2, 99.8, 103.4, 100.9, 98.7, 102.2, 101.5, 99.1, 100.4, 102.8], Drug: [103.9, 102.7, 105.1, 101.8, 104.4, 103.2, 106.0, 102.1, 104.8, 103.5] };
const CLIMB = { Control: [1, 0, 0, 1, 0, 0, 1, 0, 0, 0], Drug: [1, 1, 0, 1, 1, 1, 0, 1, 1, 1] };
const LENGTH = { Control: [2.31, 2.45, 2.28, 2.52, 2.39, 2.41, 2.36, 2.48, 2.33, 2.44], Drug: [2.38, 2.51, 2.47, 2.42, 2.55, 2.40, 2.49, 2.53, 2.37, 2.46] };
function sevData(length) {
  const o = Object.assign({ Fly: [], Group: [], 'Mass (mg)': [], Climbed: [] }, length ? { 'Length (mm)': [] } : {});
  for (const g of ['Control', 'Drug']) MASS[g].forEach((v, i) => { o.Fly.push(`${g[0]}${i + 1}`); o.Group.push(g); o['Mass (mg)'].push(String(v)); o.Climbed.push(CLIMB[g][i] ? 'yes' : 'no'); if (length) o['Length (mm)'].push(String(LENGTH[g][i])); });
  return o;
}
const sevSheet = () => { const o = sevData(); return { cols: Object.keys(o).map(name => ({ name, cells: o[name] })), labels: { cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure' }, { role: 'measure' }], sheet: { layout: 'long', differs: 'given', together: false } } }; };

test('SEV several results: the chooser\'s plan runs each result by its own test; Holm across the main results; numbers equal SciPy; the report gives the table', async () => {
  const ch = ctx.TrialChoice.choose(SEV), c = chosen(ch);
  assert.equal(c.family, true); assert.deepEqual(c.several.items.map(x => [x.role, x.name, x.choice && x.choice.id]), [['main', 'Mass', 'welch'], ['main', 'Climbed', 'fisher']]);
  const pl = planOf(c);
  assert.equal(pl.canRun, true, pl.lines.join(' | ')); assert.equal(pl.id, 'welch');
  assert.match(pl.lines.join(' | '), /Mass: .*Welch.* \| Climbed: .*Fisher.* \| One change is enough: Holm across the 2 main results/);
  const sh = sevSheet(), A2 = A, it = pl.several.items;
  const b0 = H.build({ cols: sh.cols, labels: sh.labels, chosen: it[0].choice, options: { order: ['Control', 'Drug'] } });
  assert.equal(b0.ok, true, JSON.stringify(b0).slice(0, 200));
  const x0 = await Adapter.run(A2, b0);
  const rec = await S.runAll(A2, Adapter, pl.several.rule, it, x0.primary.result, q => S.buildFor(H, sh, it, it.indexOf(q), 'Mass (mg)', { order: ['Control', 'Drug'] }), 'Mass (mg)');
  const e = REF.several;
  assert.equal(rec.ok, true, JSON.stringify(rec));
  near(rec.items[0].p, e.welchP, 1e-9, 'Welch P'); near(rec.items[1].p, e.fisherP, 1e-9, 'Fisher P');
  near(rec.items[0].adj, e.holm[0], 1e-9, 'Holm Mass'); near(rec.items[1].adj, e.holm[1], 1e-9, 'Holm Climbed'); near(rec.decision, e.decision, 1e-12, 'the main question');
  assert.ok(rec.items[0].effect && rec.items[0].effect.ci.length === 2, 'Mass has its difference with a 95% CI');
  /* the report: the table and the rule, from the Result page's record */
  const w = S.words(rec, (s2, v) => globalThis.TALLY_T.tr(s2, v), String);
  assert.deepEqual(w.columns, ['Result', 'Test', 'Estimate (95% CI)', 'P', 'Adjusted P']);
  /* each estimate named, with its unit and direction (science review, 6 Dec 2026) */
  assert.match(w.rows[0][2], /^Mean difference, Drug minus Control 2\.75\u00a0mg \(\d\.\d+ to \d\.\d+\)$/);
  assert.match(w.rows[1][2], /^Odds ratio, Drug vs Control \d+\.\d+ \(\d\.\d+ to \d+\.\d+\)$/);
  assert.match(w.lines[0], /^One change is enough: P values are Holm-adjusted across the 2 main results/);
  /* the report page on the same sheet, labelled through the right panel: the main result's report, then the table of every result and the rule */
  const store = new Map(), c2 = vm.createContext({ console, localStorage: { getItem: q => (store.has(q) ? store.get(q) : null), setItem: (q, v) => { store.set(q, String(v)); } } });
  c2.globalThis = c2; c2.UI = { el: () => ({}) };
  for (const f of ['stats.js', 'data.js', 'i18n.js', 'sheet.js', 'grid.js', 'panel.js']) vm.runInContext(fs.readFileSync(web(f), 'utf8'), c2, { filename: f });
  const o = sevData(), names = Object.keys(o), n = o.Fly.length, t = { name: 't', rows: n, cols: names.map((_, i) => ({ name: `Column ${i + 1}`, cells: new Array(n).fill('') })) };
  c2.Grid._bind({ table: () => t, setTable: () => {}, changed: () => {}, columnsChanged: () => {}, say: () => {} }); c2.Grid.reset();
  c2.Grid.paste([names.join('\t'), ...o.Fly.map((_, r) => names.map(q => o[q][r]).join('\t'))].join('\n'));
  const PC = c2.TallyPanel.columns; PC.labelsOf(t).sheet.together = false;
  PC.setRole(t, 0, 'id'); PC.setRole(t, 1, 'given'); PC.setRole(t, 2, 'measure', true); PC.setRole(t, 3, 'measure', true); PC.engineInto(t, { answers: {} });
  t.meta = JSON.parse(JSON.stringify(X.metaOf(t)));
  const pj = { id: 'p', name: 'Flies', title: 'Flies', example: null, plan: { answers: { flow: { rows: { work: [], question: [], groups: [] }, choice: c }, groups: ['Control', 'Drug'] }, sealed: null },
    result: { ok: true, at: '2026-12-06T10:00:00.000Z', planned: { id: 'welch', control: '' }, primary: { test: 'welch' }, data: { measureCol: 'Mass (mg)' }, several: rec } };
  const r = await Report.compute(t, pj, A2, Adapter, X);
  assert.equal(r.reason, undefined, String(r.reason));
  const text = W.text(W.report(r.plan, r.results, r.data));
  assert.match(text, /Result \| Test \| Estimate \(95% CI\) \| P \| Adjusted P/); assert.match(text, /Climbed \| Fisher/);
  assert.match(text, /One change is enough: P values are Holm-adjusted across the 2 main results; the smallest adjusted P counts: P = 0\.001/);
});

test('page SEV: several results run on the Result page with the chooser\'s choice; each result and the rule are shown', { skip: !chromium && 'no browser' }, async () => {
  const ch = ctx.TrialChoice.choose(SEV), o = sevData();
  const c = { id: 'welch', order: ['Control', 'Drug'], cols: Object.keys(o).map(name => ({ name, cells: o[name] })),
    roles: [{ role: 'id' }, { role: 'given' }, { role: 'measure' }, { role: 'measure' }], sheet: { layout: 'long', differs: 'given', together: false }, choice: chosen(ch) };
  const b = await chromium.launch();
  try {
    const r = await openResult(b, c);
    assert.deepEqual(r.errors, []); assert.equal(r.alert, '');
    assert.doesNotMatch(r.pick + r.after, /cannot run/);
    assert.match(r.after, /Several results/); assert.match(r.after, /Climbed/); assert.match(r.after, /Holm-adjusted across the 2 main results/);
    assert.equal(r.result.several.items.length, 2); near(r.result.several.decision, REF.several.decision, 1e-9, 'the page\'s main question');
  } finally { await b.close(); }
});

/* ---- the three cases of several results (Daniel, 6 Dec 2026, raw 2026-12-06-daniel-several-results-holm-any-may-change; choice.js chooseCore),
   each with the question flow's real answers (q_main "several" or not, q_both "one" or "all"; tools/session-tester/engine.js severalInfo):
   1 one main result, the others secondary: the main at 5%, the secondary Holm among themselves; 2 all must change: intersection-union, the
   largest P; 3 any one may change: Holm across every main result. The Result page names the rule used; numbers equal SciPy ---- */
const MASS_I = { label: 'result 1', name: 'Mass', kind: 'number', role: 'main' };
const CASES = [
  { what: 'one main result, the others secondary', several: { rule: 'one', items: [MASS_I, { label: 'also 1', name: 'Climbed', kind: 'yesno', role: 'secondary' }, { label: 'also 2', name: 'Length', kind: 'number', role: 'secondary' }] },
    says: /One main result, tested at the 5% level: P\s<\s0\.001/, also: /Secondary results are supporting only; their P values are Holm-adjusted among themselves/,
    check: x => { near(x.decision, REF.cases.one_main.main, 1e-9, 'main P'); near(x.items[1].adj, REF.cases.one_main.secondary[0], 1e-9, 'Holm Climbed'); near(x.items[2].adj, REF.cases.one_main.secondary[1], 1e-9, 'Holm Length'); } },
  { what: 'all must change', several: { rule: 'all', items: [MASS_I, { label: 'result 2', name: 'Length', kind: 'number', role: 'main' }] },
    says: /All 2 main results must change: each was tested at the 5% level and the largest P counts \(intersection-union test\): P = 0\.07/,
    check: x => { near(x.decision, REF.cases.all.decision, 1e-9, 'largest P'); assert.ok(x.items.every(q => q.adj === undefined), 'no adjustment'); } },
  { what: 'any one may change', several: { rule: 'one', items: [MASS_I, { label: 'result 2', name: 'Climbed', kind: 'yesno', role: 'main' }, { label: 'result 3', name: 'Length', kind: 'number', role: 'main' }] },
    says: /One change is enough: P values are Holm-adjusted across the 3 main results; the smallest adjusted P counts: P = 0\.0015/,
    check: x => { REF.cases.any.holm.forEach((a, i) => near(x.items[i].adj, a, 1e-9, 'Holm ' + i)); near(x.decision, REF.cases.any.decision, 1e-9, 'smallest adjusted P'); } },
];
for (const K of CASES) {
  test(`page several results, ${K.what}: the chooser's answers, the Result page runs every result and names the rule; numbers equal SciPy`, { skip: !chromium && 'no browser' }, async () => {
    const ch = ctx.TrialChoice.choose(Object.assign({}, SEV, { several: K.several })), o = sevData(true), cc = chosen(ch);
    assert.equal(cc.several.rule, K.several.rule === 'all' ? 'all' : 'holm');
    const c = { id: 'welch', order: ['Control', 'Drug'], cols: Object.keys(o).map(name => ({ name, cells: o[name] })),
      roles: [{ role: 'id' }, { role: 'given' }, { role: 'measure' }, { role: 'measure' }, { role: 'measure' }], sheet: { layout: 'long', differs: 'given', together: false }, choice: cc };
    const b = await chromium.launch();
    try {
      const r = await openResult(b, c);
      assert.deepEqual(r.errors, []); assert.equal(r.alert, '');
      assert.doesNotMatch(r.pick + r.after, /cannot run/);
      assert.match(r.after, /Several results/); assert.match(r.after, K.says); if (K.also) assert.match(r.after, K.also);
      assert.equal(r.result.several.items.length, K.several.items.length); K.check(r.result.several);
    } finally { await b.close(); }
  });
}

/* the estimate's words for every case the engine gives (science review, 6 Dec 2026): a zero cell (no estimate, one limit), a ratio on log
   values, a Hodges-Lehmann shift with its unit, three or more sides, no estimate at all; never a blank cell */
test('several results: every estimate is named with its unit and direction; a limit that is not defined is said with its reason', async () => {
  const tr = (s2, v) => globalThis.TALLY_T.tr(s2, v), u = { level: 'one', n: 10, rows: 10 };
  const two = (a, b) => [{ name: 'Control', values: a }, { name: 'Drug', values: b }];
  const row = async (id, input, unit) => { const r = await Adapter.run(A, { ok: true, id, input, options: {}, unit: u });
    return S.effectWords({ ok: true, effect: S.effectOf(r.primary.result), unit }, tr, v => String(Number(v.toFixed(3)))); };
  assert.equal(await row('fisher', two(['yes', 'no', 'no', 'no', 'no'], ['yes', 'yes', 'yes', 'yes', 'yes']), ''),
    'Odds ratio, Drug vs Control: not estimated: every answer in one group was the same, so the odds ratio is infinite or zero (95% CI from 1.025 upwards)');
  assert.match(await row('mannwhitney', two([1, 2, 3, 4, 5], [2, 3, 4, 5, 9]), 'mg'), /^Hodges-Lehmann shift, Drug minus Control 1\u00a0mg \(-2 to 6\)$/);
  assert.match(await row('logwelch', two([1, 2, 3, 4, 5], [2, 3, 4, 5, 9]), 'mg'), /^Ratio of geometric means, Drug vs Control 1\.552 \(0\.645 to 3\.734\)$/);
  const three = await Adapter.run(A, { ok: true, id: 'welchanova', input: [{ name: 'a', values: [1, 2, 3, 4, 5] }, { name: 'b', values: [2, 3, 4, 5, 9] }, { name: 'c', values: [5, 6, 7, 8, 9] }], options: {}, unit: { level: 'one', n: 15, rows: 15 } });
  assert.match(S.effectWords({ ok: true, effect: S.effectOf(three.primary.result) }, tr, String), /^3 pairs compared/);
  assert.equal(S.effectWords({ ok: true, effect: { kind: 'ratio', measure: 'hazard_ratio', estimate: 2, ci: [null, null], of: ['B', 'A'], reason: '' } }, tr, String), 'Hazard ratio, B vs A 2 (no 95% CI: the data cannot pin it down)');
  assert.equal(S.effectWords({ ok: false, effect: null }, tr, String), 'not estimated: the result was not tested');
  assert.equal(S.effectWords({ ok: true, effect: { kind: 'shift', measure: '', estimate: 1, ci: [null, null], of: ['B', 'A'], reason: 'too_few_differences_for_an_interval' }, unit: 'g' }, tr, String),
    'Hodges-Lehmann shift, B minus A 1\u00a0g (no 95% CI: too few pairs differ for an interval to be worked out)');
  /* a result whose comparisons have no adjusted P is not counted, and says so */
  const q = S.pOf({ ok: true, test: { p: 0.01 }, effect: { pairs: [{ p: 0.01 }, { p: 0.2 }] } });
  assert.deepEqual(q, { p: null, missing: 'adjusted_p_missing' });
  const rec = S.combine('holm', [{ role: 'main', name: 'A', pr: { ok: true, test: { p: 0.01 }, effect: { pairs: [{ p: 0.01 }, { p: 0.2 }] } } }, { role: 'main', name: 'B', pr: { ok: true, test: { p: 0.02 } } }]);
  assert.equal(rec.ok, false); assert.match(S.words(rec, tr, String).rows[0][3], /no adjusted P/);
});

/* ---- E4 (two science checks, 6 Dec 2026): a category with two questions: the generalised CMH test of what is given, stratified by the
   second question, labelled as adjusted; the statistic equals the Landis-Heyman-Koch formula (tests/dead-paths-refs.py, numpy) ---- */
const E4F = Object.assign({}, SEV, { kind: 'category', sexQ: 'yes', several: null });
const E4C = { 'Control|Female': [6, 4, 2], 'Drug|Female': [2, 5, 5], 'Control|Male': [5, 5, 2], 'Drug|Male': [3, 3, 6] }, CATS = ['red', 'green', 'blue'];
function e4Data() {
  const o = { Fly: [], Group: [], Sex: [], Colour: [] };
  for (const sex of ['Female', 'Male']) for (const g of ['Control', 'Drug']) E4C[g + '|' + sex].forEach((n, ci) => { for (let i = 0; i < n; i++) { o.Fly.push(`${g[0]}${sex[0]}${o.Fly.length + 1}`); o.Group.push(g); o.Sex.push(sex); o.Colour.push(CATS[ci]); } });
  return o;
}
test('E4 a category with two questions: the chooser\'s generalised CMH stratified by the second question runs; the statistic equals the formula', async () => {
  const ch = ctx.TrialChoice.choose(E4F), c = chosen(ch);
  assert.equal(ch.id, 'gcmh'); assert.equal(ch.factors, 'two'); assert.match(ch.name, /, stratified by sex$/); assert.match(ch.why, /adjusted for sex/);
  assert.ok(!ch.cautions.some(x => /is not tested/.test(x)), 'the second question is not dropped');
  const pl = planOf(c); assert.equal(pl.canRun, true, pl.lines.join(' | '));
  const o = e4Data(), b = H.build({ cols: Object.keys(o).map(name => ({ name, cells: o[name] })), labels: { cols: [{ role: 'id' }, { role: 'given' }, { role: 'kind' }, { role: 'measure' }], sheet: { layout: 'long', differs: 'given', together: false } }, chosen: c, options: { order: ['Control', 'Drug'] } });
  assert.equal(b.ok, true, JSON.stringify(b).slice(0, 300)); assert.equal(b.input.length, 2, 'two strata, the sexes');
  const x = await Adapter.run(A, b), pr = x.primary.result;
  assert.equal(pr.ok, true, JSON.stringify(pr).slice(0, 300));
  near(pr.test.value, REF.e4.Q, 1e-9, 'Q'); near(pr.test.p, REF.e4.p, 1e-9, 'P'); assert.equal(pr.test.df, REF.e4.df);
});
test('page E4: the generalised CMH stratified by the second question runs on the Result page with the chooser\'s choice', { skip: !chromium && 'no browser' }, async () => {
  const ch = ctx.TrialChoice.choose(E4F), o = e4Data();
  const c = { id: 'gcmh', order: ['Control', 'Drug'], cols: Object.keys(o).map(name => ({ name, cells: o[name] })),
    roles: [{ role: 'id' }, { role: 'given' }, { role: 'kind' }, { role: 'measure' }], sheet: { layout: 'long', differs: 'given', together: false }, choice: chosen(ch) };
  const b = await chromium.launch();
  try {
    const r = await openResult(b, c);
    assert.deepEqual(r.errors, []); assert.equal(r.alert, ''); assert.doesNotMatch(r.pick + r.after, /cannot run/);
    assert.match(r.after, /in a stratified analysis with 2 strata/); assert.match(r.after, /Female \(n\s=\s24\), Male \(n\s=\s24\)/); near(r.result.primary.result.test.p, REF.e4.p, 1e-9, 'the page\'s P');
  } finally { await b.close(); }
});

// McNemar's exact test and Cochran's Q in the counts family (job fam-3, 29 Nov 2026; source/web/families/counts.js): yes/no answers of
// the same units under two, or three or more, conditions, through the hand-over, the adapter, the Result page (sentence, table, checks,
// figure, All the details) and the report (screen, A4, Word). Every number shown is checked against R (fam-counts-paired-refs.R, its
// output fam-counts-paired-refs.json beside this file) to 1e-6, on 4 data sets per test, one with a missing value each.
// Run from tally/: node --test tests/fam-counts-paired.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { load } from '../engine/results/index.mjs';
import { context, WEB } from './result-registry-render.mjs';
// changed 5 Dec 2026 on Daniel's words (job figure-words; design/raw/2026-12-05-daniel-sheet-panel-figures-report-review-stop-chat-session_01UZiJVCuHyTSv8Uu18GMX1r.txt): "you can give the < 0.001 in the main and the actual number in brackets"; "don't start sentences with numbers"

const require = createRequire(import.meta.url), H = require(path.join(WEB, 'handover.js'));
const REF = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'fam-counts-paired-refs.json'), 'utf8'));
const plain = v => JSON.parse(JSON.stringify(v));
const flat = n => (n === null || n === undefined || typeof n === 'boolean' ? '' : typeof n === 'string' ? n : [n.attrs && n.attrs.text, n.attrs && n.attrs.svg, ...(n.kids || []).map(flat)].filter(Boolean).join(' '));
const tree = n => (n && n.kids ? [n, ...n.kids.flatMap(tree)] : [n]);
const sp = s => s.replace(/\s+/g, ' ');
/* the page's own rounding: a minus sign, not a hyphen */
const N = (v, d) => (v === null ? '∞' : (v < 0 && +v.toFixed(d) !== 0 ? '−' : '') + Math.abs(v).toFixed(d));
const close = (a, b, what) => { if (b === null) assert.ok(a === null || a === Infinity, what + ': ' + a); else assert.ok(Math.abs(a - b) <= 1e-6, `${what}: ${a} against R ${b}`); };
const ANS = v => (typeof v === 'string' ? v : v === null ? '' : v ? 'yes' : 'no');

/* a sheet from R's data (units in rows, one column per condition): long (Mouse, Time, Tumour) or wide (Mouse, one column per condition) */
function sheet(set, wide) {
  const ids = set.data.map((_, i) => 'M' + (i + 1));
  if (wide) return { cols: [{ name: 'Mouse', cells: ids }, ...set.names.map((n, j) => ({ name: n, cells: set.data.map(r => ANS(r[j])) }))],
    labels: { cols: [{ role: 'id' }, ...set.names.map(() => ({ role: 'measure', sort: 'yesno' }))], sheet: { layout: 'wide', paired: true, differs: 'given', together: false } } };
  const c = [[], [], []];
  set.names.forEach((n, j) => set.data.forEach((r, i) => { c[0].push(ids[i]); c[1].push(n); c[2].push(ANS(r[j])); }));
  return { cols: [{ name: 'Mouse', cells: c[0] }, { name: 'Time', cells: c[1] }, { name: 'Tumour', cells: c[2] }],
    labels: { cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure', sort: 'yesno' }], sheet: { layout: 'long', differs: 'when', together: false } } };
}
/* the Result page for a test on a sheet: the hand-over, the adapter, the page */
async function page(id, set, wide) {
  const A = await load(), ctx = context(); ctx.TallyPlan.subj = () => ({ one: 'mouse', many: 'mice' });
  const s = sheet(set, wide), b = H.build({ cols: s.cols, labels: s.labels, chosen: { id, factors: 'one' }, options: { order: set.names, measure: wide ? undefined : 'Tumour' } });
  assert.equal(b.ok, true, JSON.stringify(b).slice(0, 300));
  const r = await ctx.TallyEngineAdapter.run(A, b);
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300));
  const result = plain({ ok: true, at: '2026-11-29T10:00:00.000Z', dataSha: 'ab'.repeat(32), planSha: null,
    data: { measure: 'Tumour', unit: '', unitShort: '', measureCol: 'Tumour', groupCol: wide ? 'Condition' : 'Time', order: set.names, decimals: 0, entered: set.data.length, out: [], died: [], groups: r.input.groups, others: [], holder: '' },
    planned: { id, test: id, alpha: 0.05, pairs: id === 'mcnemar' ? 1 : set.names.length * (set.names.length - 1) / 2, control: '' }, primary: r.primary, robustness: r.robustness, means: r.means,
    handover: { unit: r.unit, left: r.left, notes: r.notes, warnings: r.warnings } });
  const host = { replaceChildren(...n) { this.kids = n; } };
  ctx.TallyResult.render(host, { project: { id: 'p', title: 'Tumours before and after', plan: { answers: {}, sealed: null }, result, runs: [] }, save() {} });
  const all = tree({ kids: host.kids });
  return { b, r, pr: r.primary.result, text: sp(flat({ kids: host.kids })), words: flat(all.find(n => n && n.attrs && n.attrs.class === 'rtext').kids[0]), all, ctx };
}
const MC = Object.entries(REF.mcnemar), CQ = Object.entries(REF.cochranq);
const wideOf = name => /fifty|none|sixteen|four/.test(name);

test('R references: the engine gives R\'s numbers for McNemar\'s exact test on 4 data sets, one with a missing answer', async () => {
  assert.equal(MC.length, 4); assert.ok(MC.some(([, s]) => s.data.some(r => r.includes(null))));
  for (const [name, s] of MC) {
    const x = await page('mcnemar', s, wideOf(name)), pr = x.pr, t = pr.pairsTable;
    assert.deepEqual([t.bothYes, t.yesOnlyGroup2, t.yesOnlyGroup1, t.bothNo], [s.a, s.b, s.c, s.d], name);
    assert.equal(pr.counts.total, s.n, name);
    close(pr.test.p, s.p, name + ' P'); if (s.or) close(pr.test.p, s.or.e2_p, name + ' P (exact2x2)');
    close(pr.effect.estimate, s.diff, name + ' difference'); s.newcombe.forEach((v, i) => close(pr.effect.ci[i], v, name + ' Newcombe ' + i));
    pr.groups.forEach((g, i) => { assert.equal(g.yes, s.yes[i]); close(g.ci[0], s.wilson[i][0], name + ' Wilson'); close(g.ci[1], s.wilson[i][1], name + ' Wilson'); });
    const o = pr.other.matchedOddsRatio;
    if (!s.or) assert.equal(o, null, name);
    else { close(o.estimate, s.or.estimate, name + ' OR'); close(o.ci[0], s.or.ci[0], name + ' OR lo'); close(o.ci[1], s.or.ci[1], name + ' OR hi'); close(o.ci[0], s.or.e2_ci[0], name + ' OR lo (exact2x2)'); }
    /* every number the page shows is R's, rounded as shown */
    const [A, B] = s.names, pc = i => N(100 * s.yes[i] / s.n, 0);
    for (const w of [`${A} readings (${s.yes[0]}/${s.n}, ${pc(0)}%`, `${B} readings (${s.yes[1]}/${s.n}, ${pc(1)}%`, `${s.b} with a yes in ${B} only and ${s.c} in ${A} only; P = ${pr.test.shown})`,
      `difference ${N(100 * s.diff, 0)} percentage points`, `95% CI ${N(100 * s.newcombe[0], 0)} to ${N(100 * s.newcombe[1], 0)}`]) assert.ok(x.words.includes(w), name + ': ' + w + ' in ' + x.words);
    for (const w of [`${A} ${s.yes[0]} ${s.n - s.yes[0]} ${s.n} ${pc(0)} (${N(100 * s.wilson[0][0], 0)} to ${N(100 * s.wilson[0][1], 0)})`, /* the CI in the share's cell (job stats-g6-s1, fix round 1) */ `${A}: yes ${s.a} ${s.c}`, `${A}: no ${s.b} ${s.d}`,
      s.or ? `Matched odds ratio, ${B} against ${A} ${N(s.or.estimate, 2)} (95% CI ${N(s.or.ci[0], 2)} to ${N(s.or.ci[1], 2)}); conditional exact interval` : `Matched odds ratio, ${B} against ${A} not defined: no mouse gave different answers`]) assert.ok(x.text.includes(w), name + ': ' + w);
  }
});
test('R references: the engine gives R\'s numbers for Cochran\'s Q and its Holm-adjusted pairs on 4 data sets, one with a missing answer', async () => {
  assert.equal(CQ.length, 4); assert.ok(CQ.some(([, s]) => s.data.some(r => r.includes(null))));
  for (const [name, s] of CQ) {
    const x = await page('cochranq', s, wideOf(name)), pr = x.pr;
    assert.equal(pr.counts.total, s.n, name); assert.equal(pr.test.df, s.df);
    close(pr.test.value, s.Q, name + ' Q'); close(pr.test.p, s.p, name + ' P'); close(pr.test.value, s.nonpar.Q, name + ' Q (nonpar)'); close(pr.test.p, s.nonpar.p, name + ' P (nonpar)');
    pr.groups.forEach((g, i) => { assert.equal(g.yes, s.yes[i]); close(g.ci[0], s.wilson[i][0], name); close(g.ci[1], s.wilson[i][1], name); });
    assert.equal(pr.checks[0].value, s.informative);
    assert.equal(pr.follow.pairs.length, s.pairs.length);
    for (const q of s.pairs) {
      const e = pr.follow.pairs.find(z => z.of[0] === q.later && z.of[1] === q.earlier);
      close(e.estimate, q.diff, name + ' pair'); close(e.ci[0], q.newcombe[0], name + ' pair lo'); close(e.ci[1], q.newcombe[1], name + ' pair hi'); close(e.p, q.p, name + ' pair P'); close(e.pHolm, q.pHolm, name + ' pair Holm');
      assert.ok(x.text.includes(`${s.names[q.later]} minus ${s.names[q.earlier]} ${N(100 * q.diff, 0)} ${N(100 * q.newcombe[0], 0)} to ${N(100 * q.newcombe[1], 0)} ${e.pHolmShown}`), name + ' pair row');
    }
    /* plain words (job plain-words, 6 Dec 2026): the P on the page, Q in All the details */
    assert.ok(x.words.includes(` (${{ c3_four: 'P <\u00a00.001' }[name] || 'P = ' + pr.test.shown}).`), name + ': ' + x.words);
    assert.ok(x.text.includes(`Q(${s.df}) = ${N(s.Q, 2)}`), name + ' Q in All the details');
    assert.match(x.words, s.p < 0.05 ? /differed between the conditions/ : /did not differ significantly between the conditions/);
    assert.ok(x.text.includes(`${s.informative} of ${s.n} mice gave a yes in some conditions and a no in others`), name);
    s.names.forEach((n, i) => assert.ok(x.text.includes(`${n} ${s.yes[i]} ${s.n - s.yes[i]} ${N(100 * s.yes[i] / s.n, 0)}`), name + ' ' + n));
  }
});
test('a unit with a missing answer is left out whole and counted, never read as a no', async () => {
  const [, m] = MC.find(([k]) => /missing/.test(k)), x = await page('mcnemar', m, false);
  assert.equal(x.b.unit.leftMissing, 1); assert.equal(x.pr.counts.total, 11);
  assert.match(x.text, /1 mouse left out: a value is missing/);
  assert.match(x.text, /Analysed 11 mice/);
  const [, c] = CQ.find(([k]) => /missing/.test(k)), y = await page('cochranq', c, false);
  assert.equal(y.b.unit.leftMissing, 1); assert.equal(y.pr.counts.total, 9); assert.match(y.text, /1 mouse left out: a value is missing/);
});
test('the figure: each share with its Wilson interval, names escaped; the caption says the same units are in each condition', async () => {
  const s = JSON.parse(JSON.stringify(REF.mcnemar.m3_less)); s.names = ['<img src=x onerror=alert(1)>', 'Drug'];
  const x = await page('mcnemar', s, false), svg = x.all.map(n => n && n.attrs && n.attrs.svg).filter(Boolean).join('');
  assert.ok(!svg.includes('<img') && svg.includes('&lt;img'), 'escaped in the figure');
  assert.ok(x.text.includes(s.names[0]), 'text on the page');
  for (const n of x.all) if (n && n.attrs && n.attrs.text !== undefined) assert.equal(typeof n.attrs.text, 'string');
  assert.match(x.text, /Figure 1\. Share of mice with a yes for Tumour \(%\) in .* and Drug, the same 20 mice in each\. Bars are the 95% CI \(Wilson\) of each share\./);
  const y = await page('cochranq', REF.cochranq.c3_four, true);
  assert.equal((y.all.map(n => n && n.attrs && n.attrs.svg).filter(Boolean)[0].match(/<path d=/g) || []).length, 4, 'one interval per condition');
});
test('no unit changed its answer: P is 1, the check says the test has nothing to compare, the odds ratio is not defined', async () => {
  const x = await page('mcnemar', REF.mcnemar.m4_none_changed, true);
  assert.equal(x.pr.test.p, 1);
  assert.match(x.text, /Counts: no mouse gave different answers in the two conditions, so the test has nothing to compare\./);
  assert.match(x.words, /did not differ significantly/);
});
test('the hooks: names, input, plans, plan words, comparisons, plannedAs and perUnit', () => {
  const ctx = context(), R = ctx.TallyResultFamilies, F = R.of('mcnemar');
  assert.equal(F.id, 'counts'); assert.equal(R.of('cochranq'), F);
  assert.deepEqual(plain(R.test('mcnemar')), { input: { kind: 'paired' }, extra: [], report: true });
  assert.deepEqual(plain(R.test('cochranq')), { input: { kind: 'repeated' }, extra: [], report: true });
  assert.equal(R.name('mcnemar'), "McNemar's exact test"); assert.equal(R.name('cochranq'), "Cochran's Q test");
  /* the question flow's own choice (tools/session-tester/choice.js) for yes or no before and after, and under three conditions */
  const c = (id, k) => ({ id, k, factors: 'one', summary: null, start: false, blocks: [], sexWithin: false, log: false, reps: null, period: false });
  assert.equal(F.plans(c('mcnemar', 2), ['Before', 'After']), true); assert.equal(F.plans(c('mcnemar', 3), ['a', 'b', 'c']), false);
  assert.equal(F.plans(c('cochranq', 3), ['a', 'b', 'c']), true); assert.equal(F.plans(c('cochranq', 2), ['a', 'b']), false);
  assert.equal(F.plans(Object.assign(c('mcnemar', 2), { inTurn: true }), ['a', 'b']), false);
  assert.equal(F.plans(Object.assign(c('cochranq', 3), { summary: 'share' }), ['a', 'b', 'c']), false);
  assert.equal(F.planWords('mcnemar', {}, s => s), "McNemar's exact test, two-sided");
  assert.equal(F.planWords('cochranq', {}, s => s), "Cochran's Q test, then McNemar's exact tests for each pair with Holm's correction, two-sided");
  assert.deepEqual(plain(F.planCompares({ id: 'cochranq' }, ['a', 'b', 'c', 'd'], 4)), { control: '', pairs: 6 });
  assert.deepEqual(plain(F.planCompares({ id: 'mcnemar' }, ['a', 'b'], 2)), { control: '', pairs: 1 });
  assert.equal(F.perUnit('mcnemar', []), 2); assert.equal(F.perUnit('cochranq', ['a', 'b', 'c']), 3); assert.equal(F.perUnit('fisher', ['a', 'b']), 1);
  const pr = (sided, follow) => ({ test: { alpha: 0.05, sided }, follow });
  assert.equal(F.plannedAs({ id: 'mcnemar', alpha: 0.05 }, pr('two')), true); assert.equal(F.plannedAs({ id: 'mcnemar', alpha: 0.05 }, pr(null)), false);
  const fol = n => ({ adjustment: 'holm', of: 'all_pairs', pairs: Array(n).fill({}) });
  assert.equal(F.plannedAs({ id: 'cochranq', alpha: 0.05, pairs: 3 }, pr(null, fol(3))), true);
  assert.equal(F.plannedAs({ id: 'cochranq', alpha: 0.05, pairs: 3 }, pr(null, fol(6))), false);
  assert.equal(F.plannedAs({ id: 'cochranq', alpha: 0.05, pairs: 3 }, pr(null, Object.assign(fol(3), { adjustment: 'none' }))), false);
  assert.equal(F.plannedAs({ id: 'cochranq', alpha: 0.05, pairs: 3 }, pr(null)), false);
  /* fits: two conditions for McNemar, three or more for Cochran's Q, every list as long as the others */
  const g = (...ls) => ls.map((v, i) => ({ name: 'c' + i, values: v }));
  assert.equal(F.fits('mcnemar', g([1, 0], [0, 1])), null); assert.equal(F.fits('mcnemar', g([1], [0], [1])), 'test_does_not_fit_the_groups');
  assert.equal(F.fits('cochranq', g([1], [0])), 'test_does_not_fit_the_groups'); assert.equal(F.fits('cochranq', g([1, 0], [0], [1, 1])), 'unequal_lengths');
});

/* ---------------- the whole Result page flow (result.js): pick, confirm (the family's checks), run, as planned ---------------- */
async function flow(id, set, wide, plan) {
  const A = await load(), ctx = context(); for (const f of ['sheet.js', 'handover.js']) vm.runInContext(fs.readFileSync(path.join(WEB, f), 'utf8'), ctx, { filename: f });
  const s = sheet(set, wide);
  ctx.TallyApp = { table: () => ({ cols: s.cols, rows: s.cols[0].cells.length, meta: { marks: {}, cols: s.cols.map(() => ({})), labels: s.labels } }) };
  ctx.TallyEngine = { ready: Promise.resolve(A) };
  ctx.TallyPlan = { subj: () => ({ one: 'mouse', many: 'mice' }), diffUnit: u => u, unitIsHolder: () => false, unitShort: u => u, groupsOf: () => set.names, analysis: () => plan };
  const p = { id: 'f-' + id, title: 'T', plan: { answers: { measure: wide ? '' : 'Tumour', flow: { choice: { id, k: set.names.length, factors: 'one' } } }, sealed: null }, runs: [] };
  const host = { replaceChildren(...n) { this.kids = n; } }, ctx2 = { project: p, save() {} };
  ctx.TallyResult.render(host, ctx2);
  const pick = sp(flat({ kids: host.kids }));
  if (!tree({ kids: host.kids }).find(n => n && n.attrs && n.attrs.class === 'acard')) return { pick, p, items: [], text: pick, err: pick };
  tree({ kids: host.kids }).find(n => n && n.attrs && n.attrs.class === 'acard').handlers.onclick();
  const items = tree({ kids: host.kids }).filter(n => n && n.tag === 'li').map(n => sp(flat(n))), btn = tree({ kids: host.kids }).find(n => n && n.attrs && /btn primary/.test(n.attrs.class || ''));
  const disabled = btn.attrs.disabled;
  if (!disabled) await btn.handlers.onclick({ currentTarget: {} });
  return { p, pick, items, disabled, err: sp(flat({ kids: host.kids })), text: sp(flat({ kids: host.kids })) };
}
test('the Result page runs the planned McNemar test from a long sheet and Cochran\'s Q from a wide one, as planned', async () => {
  const m = await flow('mcnemar', REF.mcnemar.m2_fifty, false, { id: 'mcnemar', canRun: true, k: 2, control: '', test: "McNemar's exact test, two-sided", alpha: 0.05, pairs: 1, robustness: [] });
  assert.match(m.pick, /Columns Conditions Mice per condition Values Left out or died Time, Tumour Before, After 50, 50 Answers None/);
  assert.deepEqual(m.items.map(t => t.replace(/^icon:\w+ /, '')), ['One answer per mouse under each condition', 'Two conditions', 'Answers yes or no']);
  assert.equal(m.disabled, null, JSON.stringify(m.items));
  assert.equal(m.p.result.primary.test, 'mcnemar', m.err.slice(0, 400)); assert.equal(m.p.result.data.entered, 50);
  assert.match(m.text, /12 with a yes in After only and 4 in Before only; P = 0\.077\)\./);
  const c = await flow('cochranq', REF.cochranq.c3_four, true, { id: 'cochranq', canRun: true, k: 4, control: '', test: 'x', alpha: 0.05, pairs: 6, robustness: [] });
  assert.ok(c.p.result, c.err.slice(0, 400)); assert.equal(c.p.result.primary.test, 'cochranq');
  assert.match(c.text, /The share with a yes for Measurement differed between the conditions \(P < 0\.001\)\./); assert.match(c.text, /Q\(3\) = 16\.27/);
  /* a plan that counted other comparisons is not the engine's record: nothing is kept */
  const bad = await flow('cochranq', REF.cochranq.c3_four, true, { id: 'cochranq', canRun: true, k: 4, control: '', test: 'x', alpha: 0.05, pairs: 3, robustness: [] });
  assert.ok(!bad.p.result, 'no result kept when the engine did not run the test as planned');
  /* an answer that is not yes or no stops the run */
  const odd = JSON.parse(JSON.stringify(REF.mcnemar.m3_less)); const w = await flow('mcnemar', Object.assign(odd, { data: odd.data.map((r, i) => (i ? r : ['maybe', r[1]])) }), false, { id: 'mcnemar', canRun: true, k: 2, control: '', test: 'x', alpha: 0.05, pairs: 1, robustness: [] });
  assert.ok(w.items.some(t => /icon:close Answers yes or no/.test(t)) && w.disabled === true, JSON.stringify(w.items));
});

/* ---------------- the report: screen, A4, Word and copied text (report-writer.js, report-page.js; reportDoc) ---------------- */
function reportContext() {
  const store = new Map();
  const el = (tag, attrs, ...kids) => {
    const a = {};
    for (const [k, v] of Object.entries(attrs || {})) a[k] = typeof v === 'function' ? 'fn' : v;
    const node = { tag, attrs: a, kids: kids.flat(Infinity).filter(x => x !== null && x !== undefined && x !== false) };
    for (const [k, v] of Object.entries({ addEventListener() {}, replaceChildren(...n) { this.kids = n.flat(Infinity); } })) Object.defineProperty(node, k, { value: v });
    return node;
  };
  const ctx = vm.createContext({ console, UI: { el }, TallyIcons: { svg: n => 'icon:' + n }, localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); } },
    TallyPlan: { subj: () => ({ one: 'mouse', many: 'mice' }) },
    TallyFigures: { make: () => ({ ok: false, reason: 'not used' }), panel: () => ({ ok: false, reason: 'not used' }) } });
  ctx.globalThis = ctx;
  const fam = path.join(WEB, 'families'), families = ['registry.js', ...fs.readdirSync(fam).filter(f => f.endsWith('.js') && f !== 'registry.js').sort()].map(f => path.join('families', f));
  for (const f of ['stats.js', 'i18n.js', 'data.js', 'sheet.js', 'arrive.js', ...families, 'handover.js', 'engine-adapter.js', 'report-writer.js', 'report-page.js']) {
    let code = fs.readFileSync(path.join(WEB, f), 'utf8');
    if (f === 'report-page.js') code = code.replace('root.TallyReport = { render,', 'root.TallyReport = { reportView, siView, a4Blocks, render,');
    vm.runInContext(code, ctx, { filename: f });
  }
  ctx.TallyReport.raster = async () => 'png';
  return ctx;
}
/* the report of a long sheet (Mouse, Time, Tumour), the sheet's old record: Animal code, Group, Measurement */
async function report(id, set) {
  const A = await load(), ctx = reportContext(), X = ctx.TallySheet, R = ctx.TallyReport, W = ctx.TallyReportWriter;
  const lines = ['Mouse,Time,Tumour'];
  set.names.forEach((n, j) => set.data.forEach((r, i) => lines.push(`M${i + 1},${n},${ANS(r[j])}`)));
  const t = ctx.TallyData.tableFromText(lines.join('\n'), 'Tumours');
  X.applyMeta(t, { cols: [{ what: 'one mouse', holds: 'Animal code' }, { what: 'time', holds: 'Group' }, { what: 'tumour', holds: 'Measurement', unit: '' }], marks: {} });
  const AT = '2026-11-29T10:00:00.000Z', pairs = id === 'mcnemar' ? 1 : set.names.length * (set.names.length - 1) / 2;
  const p = { id: 'p-1', name: 'Tumours before and after', title: 'Tumours before and after', plan: { answers: { groups: set.names, org: 'mouse', measure: 'Tumour' }, sealed: null },
    result: { ok: true, at: AT, planned: { id, test: id, alpha: 0.05, pairs, control: '' }, primary: { test: id, result: { ok: true } } },
    runs: [{ at: AT, test: id, name: id, alpha: 0.05, control: '', pairs, p: null, shown: '', dataSha: null, planSha: null, reason: '' }] };
  const inp = await R.compute(t, p, A, ctx.TallyEngineAdapter, X);
  if (inp.reason) return { reason: inp.reason };
  const d = { inputs: inp, report: W.report(inp.plan, inp.results, inp.data), si: W.si(inp.plan, inp.results, inp.data) };
  const word = async tab => (await R.wordBlocks(d, tab, p)).map(b => (b.png ? Object.assign({}, b, { png: 'png' }) : b));
  return { d, W, R, p, word, text: tab => W.text(tab === 'si' ? d.si : d.report), screen: flat({ kids: [R.reportView(d), R.siView(d)] }), print: flat({ kids: [...R.a4Blocks(d, 'report', p), ...R.a4Blocks(d, 'si', p)] }) };
}
test("the report of McNemar's exact test: the Result page's sentence and R's numbers, on the screen, A4, in Word", async () => {
  for (const [name, s] of MC) {
    const r = await report('mcnemar', s), x = await page('mcnemar', s, false);
    assert.equal(r.reason, undefined, name + ': ' + r.reason);
    /* the report keeps its full sentence (plain words are the Result page's, 6 Dec 2026): the page's finding and its numbers */
    const rep = r.text('report'), S = x.words.split('; difference ')[0] + '; difference ';
    assert.ok(rep.includes(S), name + ': ' + rep);
    const [A, B] = s.names;
    for (const w of [`Tumour | ${B}: yes | ${B}: no`, `${A}: yes | ${s.a} | ${s.c}`, `${A}: no | ${s.b} | ${s.d}`, `Difference in share, ${B} minus ${A} (percentage points) | ${N(100 * s.diff, 0)} (95% CI ${N(100 * s.newcombe[0], 0)} to ${N(100 * s.newcombe[1], 0)})`]) assert.ok(rep.includes(w), name + ': ' + w);
    const si = r.text('si');
    assert.ok(si.includes("Answers were compared between the two conditions with McNemar's exact test (two-sided). Each mouse was scored under both conditions, and only the mice whose two answers differed contributed to the test"), si);
    if (s.or) assert.ok(si.includes(`Matched odds ratio, ${B} against ${A}: ${N(s.or.estimate, 2)} (95% CI ${N(s.or.ci[0], 2)} to ${N(s.or.ci[1], 2)}); conditional exact interval`), name + ': ' + si);
    assert.doesNotMatch(rep + si, /Welch|Shapiro|Hedges|no wording/);
    assert.ok(sp(r.screen).includes(sp(S)) && sp(r.print).includes(sp(S)), name + ' screen and A4');
    assert.match(r.screen, /<svg width="120mm" height="75mm" viewBox="0 0 480 300"/);
    const blocks = await r.word('report'), fig = blocks.find(b => b.kind === 'figure');
    assert.ok(fig && fig.wMm === 120 && /<path d=/.test(fig.svg), name + ' Word figure');
    assert.ok(JSON.stringify(blocks).includes(`${s.b} with a yes in ${B} only`), name + ' Word text');
    if (/missing/.test(name)) assert.match(si, /Missing values/);
  }
});
test("the report of Cochran's Q: the sentence, each pair with R's Holm P, on the screen, A4 and in Word", async () => {
  for (const [name, s] of CQ) {
    const r = await report('cochranq', s), x = await page('cochranq', s, false);
    assert.equal(r.reason, undefined, name + ': ' + r.reason);
    const rep = r.text('report'), si = r.text('si');
    assert.ok(rep.includes(x.words.replace(/ \(P [^)]*\)\.$/, '').replace(/ \(P [^\]]*\]\)\.$/, '')), name + ': ' + rep);
    for (const q of s.pairs) {
      const e = x.pr.follow.pairs.find(z => z.of[0] === q.later && z.of[1] === q.earlier), lab = `${s.names[q.later]} minus ${s.names[q.earlier]}`;
      assert.ok(rep.includes(`${lab} | ${N(100 * q.diff, 0)} | ${N(100 * q.newcombe[0], 0)} to ${N(100 * q.newcombe[1], 0)} | ${e.pHolmShown}`), name + ': ' + lab + ' in ' + rep);
      assert.ok(si.includes(`Difference in share, ${lab} (percentage points): ${N(100 * q.diff, 0)} (95% CI ${N(100 * q.newcombe[0], 0)} to ${N(100 * q.newcombe[1], 0)}; Newcombe interval for paired shares)`), name + ': ' + si);
    }
    assert.ok(si.includes("Answers were compared across conditions with Cochran's Q test (chi-square approximation), as each mouse was scored under every condition. Pairs of conditions were then compared with McNemar's exact test, with Holm adjustment"));
    const blocks = await r.word('report'); assert.ok(blocks.find(b => b.kind === 'figure'), name + ' Word figure');
  }
});

// Job stats-g5-s1 (10 Dec 2026): the screens of rows 5.1 (Holm, Bonferroni, Sidak), 5.5 (Benjamini-Hochberg, for a family sealed as screening),
// 5.6 (Hochberg, Hommel), 5.7 (fixed sequence) and 5.8 (Benjamini-Yekutieli, two-stage Benjamini-Krieger-Yekutieli, Storey q-values), node part:
// the hand-over of a column of P values (handover.js padjRun) and the engine adapter's run of each, held against the stored reference cases of
// the engine (engine/multiplicity/test/reference.json: statsmodels 0.15.0 multipletests and fdrcorrection_twostage, numpy for Storey and the
// fixed sequence; the example of Benjamini and Hochberg 1995), the plan's alpha, the screening rule, every refusal in one sentence naming the row,
// the list's words (what each method controls; never "block") and the picks whitelist. The page part is tests/stats-g5s1-page.test.mjs.
// Run from tally/: node --test tests/stats-g5s1.test.mjs. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
import { fingerprint } from '../seal/seal.mjs';
const require = createRequire(import.meta.url);
const H = require('../source/web/handover.js');
const Reg = require('../source/web/families/registry.js');
require('../source/web/families/padjust.js');
const E = require('../source/web/engine-adapter.js');
const L = require('../source/web/test-list.js');
const C = require('../source/web/test-chooser.js');
const A = await load();
globalThis.TallySeal = { fingerprint };   /* as the page has it (build.mjs): the sealed plan is checked against its fingerprint */
/* a sealed plan as plan-seal.js makes one: the record and its real SHA-256 (fix round 1: a made-up fingerprint no longer unlocks anything) */
const sealOf = async record => ({ record, sha256: (await fingerprint(record)).sha256, at: '2026-12-10T10:00:00.000Z' });
const REF = JSON.parse(readFileSync(new URL('../engine/multiplicity/test/reference.json', import.meta.url), 'utf8'));
const EM = String.fromCharCode(0x2014);   /* the long dash the project never uses */
const tr = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? String(v[k]) : m));

const FWER = ['holm', 'bonferroni', 'sidak', 'hochberg', 'hommel', 'fixed_sequence'];
const FDR = ['benjamini_hochberg', 'benjamini_yekutieli', 'benjamini_krieger_yekutieli', 'storey_q'];
const IDS = FWER.concat(FDR);
/* each screen id against its stored reference case (the 15 P values of Benjamini and Hochberg 1995) */
const CASE = { holm: 'bh1995.holm', bonferroni: 'bh1995.bonferroni', sidak: 'bh1995.sidak', hochberg: 'bh1995.simes-hochberg', hommel: 'bh1995.hommel', fixed_sequence: 'bh1995.fixed',
  benjamini_hochberg: 'bh1995.fdr_bh', benjamini_yekutieli: 'bh1995.fdr_by', benjamini_krieger_yekutieli: 'bh1995.bky0.05', storey_q: 'bh1995.storey' };
const ref = id => REF.cases.find(c => c.id === CASE[id]);
const P15 = ref('holm').p;

/* a sheet of P values: a name column (the id) and the P values (the measurement); one row per test */
function pSheet(ps, { names = true, group = false } = {}) {
  const cols = [], roles = [];
  if (names) { cols.push({ name: 'Outcome', cells: ps.map((_, i) => 'Outcome ' + (i + 1)) }); roles.push({ role: 'id' }); }
  if (group) { cols.push({ name: 'Arm', cells: ps.map((_, i) => (i % 2 ? 'A' : 'B')) }); roles.push({ role: 'given' }); }
  cols.push({ name: 'P value', cells: ps.map(String) }); roles.push({ role: 'measure' });
  return { cols, roles, sheet: { layout: 'long' } };
}
const build = (id, sh, options = {}) => H.build({ cols: sh.cols, labels: { cols: sh.roles, sheet: sh.sheet }, chosen: { id, factors: 'one', k: 0 }, options });
const SCREEN = { alpha: 0.05, sealed: true, screening: true };
const run = async b => { assert.equal(b.ok, true, b.reason); const r = await E.run(A, b); assert.equal(r.ok, true, r.reason); return r; };
const said = b => { const w = E.stopWords(b, tr, { one: 'test', many: 'tests' }); assert.ok(/^No test was run: /.test(w) && !/_|undefined/.test(w), w); return w; };

test('registry: the ten tests are one listOnly family, each its engine id, on the list with three lines each, and the chooser knows them', () => {
  for (const id of IDS) {
    assert.equal(Reg.of(id).id, 'padjust', id);
    assert.equal(Reg.of(id).listOnly, true, id + ': never set against Tally\'s choice');
    assert.equal(typeof A[id], 'function', id + ' is an engine id');
    assert.ok(L.ORDER.includes(id), id + ' on the list');
    assert.equal(L.WORDS[id].length, 3, id + ' has its three lines');
    assert.ok(C.BUILT.has(id), id + ' in the chooser');
  }
  assert.deepEqual(L.GROUPS.find(g => g[0] === 'a family of P values')[1], IDS, 'the list keeps the family-wise methods first');
});

test('each method through the hand-over and the adapter gives the stored reference numbers and decisions (1e-12)', async () => {
  for (const id of IDS) {
    const c = ref(id), r = await run(build(id, pSheet(c.p), isFdr(id) ? SCREEN : { alpha: 0.05 })), pr = r.primary.result;
    assert.equal(r.primary.test, id); assert.equal(pr.ok, true, id + ': ' + pr.reason); assert.equal(pr.analysis, id);
    const want = id === 'storey_q' ? c.q : c.adjusted;
    want.forEach((v, i) => assert.ok(Math.abs(pr.adjusted[i] - v) <= 1e-12, `${id}[${i}]: ${pr.adjusted[i]} vs ${v}`));
    assert.deepEqual(pr.reject, c.reject05 || c.reject || c.q.map(v => v <= 0.05), id + ': the decisions');   /* Storey: q at or below 0.05 */
    assert.equal(pr.controls, isFdr(id) ? 'false discovery rate' : 'family-wise error rate', id);
    assert.equal(r.unit.n, c.p.length, id + ': n counts the tests');
    assert.deepEqual(r.unit.family.names, c.p.map((_, i) => 'Outcome ' + (i + 1)), id + ': the names go with the unit');
  }
});
function isFdr(id) { return FDR.includes(id); }

test('the plan\'s alpha decides: the same P values rejected at 0.01 and at 0.1', async () => {
  for (const alpha of [0.01, 0.1]) {
    const r = await run(build('holm', pSheet(P15), { alpha })), pr = r.primary.result;
    assert.equal(pr.alpha, alpha);
    assert.deepEqual(pr.reject, pr.adjusted.map(v => v <= alpha));
  }
  const b = REF.cases.find(c => c.id === 'bh1995.bky0.1'), r = await run(build('benjamini_krieger_yekutieli', pSheet(b.p), Object.assign({}, SCREEN, { alpha: 0.1 })));
  b.adjusted.forEach((v, i) => assert.ok(Math.abs(r.primary.result.adjusted[i] - v) <= 1e-12, 'BKY at 0.1'));
});

test('the false discovery rate methods run only for a family the sealed plan marked as screening; the family-wise ones need no mark', async () => {
  for (const id of FDR) {
    const open = build(id, pSheet(P15), { alpha: 0.05 }), sealedNo = build(id, pSheet(P15), { alpha: 0.05, sealed: true, screening: false });
    assert.equal(open.reason, 'padj_not_screening', id); assert.equal(sealedNo.reason, 'padj_sealed_not_screening', id);
    assert.match(said(open), /false discovery rate/); assert.match(said(sealedNo), /sealed plan did not mark/);
    assert.equal(Reg.of(id).asks('padj_not_screening'), true, 'not sealed: the page asks for the mark');
    assert.equal(Reg.of(id).asks('padj_sealed_not_screening'), false, 'sealed without it: no form, the plan stands');
    assert.equal(Reg.of(id).asks('padj_group_column'), false, 'a group column: a reason, no form');
    assert.equal(Reg.of(id).asks('padj_outside_0_1'), true, 'a value outside 0 to 1: the page names the row in its check');
    /* the mark set on the choice after sealing is not read: only the sealed record counts */
    const p = { plan: { answers: { flow: { choice: { id, pFamily: 'screening' } } }, sealed: await sealOf({ answers: { flow: { choice: { id } } }, dataEntered: 0 }) } };
    await Reg.of(id).checkSeal(p);
    assert.deepEqual(Reg.of(id).buildOptions(p), { alpha: 0.05, sealed: true, screening: false, sealIssue: '' }, id);
    p.plan.sealed = await sealOf({ answers: { flow: { choice: { id, pFamily: 'screening' } } }, dataEntered: 0 });
    await Reg.of(id).checkSeal(p);
    assert.equal(Reg.of(id).buildOptions(p).screening, true, id);
    assert.equal(Reg.of(id).buildOptions({ plan: { answers: { flow: { choice: { id, pFamily: 'screening' } } }, sealed: null } }).screening, false, id + ': not sealed');
  }
  for (const id of FWER) assert.equal(build(id, pSheet(P15), { alpha: 0.05 }).ok, true, id);
});

test('fix round 1: a sealed plan whose record does not match its fingerprint never unlocks the false discovery rate methods', async () => {
  for (const id of FDR) {
    const record = { answers: { flow: { choice: { id, pFamily: 'screening' } } }, dataEntered: 0 };
    /* a made-up fingerprint (a file written by hand), and a real one whose record was changed afterwards */
    for (const sealed of [{ record, sha256: 'cd'.repeat(32), at: 'x' }, Object.assign(await sealOf(JSON.parse(JSON.stringify(record))), {})]) {
      if (sealed.sha256 !== 'cd'.repeat(32)) sealed.record.answers.flow.choice.extra = 'changed';
      const p = { plan: { answers: { flow: { choice: { id } } }, sealed } };
      assert.equal(Reg.of(id).buildOptions(p).screening, false, id + ': not checked yet, not unlocked');
      await Reg.of(id).checkSeal(p);
      const o = Reg.of(id).buildOptions(p);
      assert.equal(o.screening, false, id); assert.equal(o.sealIssue, 'fingerprint', id);
      const b = build(id, pSheet(P15), o);
      assert.equal(b.reason, 'padj_seal_mismatch', id);
      assert.equal(said(b), 'No test was run: the sealed plan does not match its fingerprint, so it cannot mark this family as screening.');
    }
    /* the hand-over itself asks for both: screening without sealed does not run */
    assert.equal(build(id, pSheet(P15), { alpha: 0.05, screening: true }).ok, false, id + ': screening alone is not enough');
  }
  for (const id of FWER) assert.equal(build(id, pSheet(P15), { alpha: 0.05, sealed: true, screening: false, sealIssue: 'fingerprint' }).ok, true, id + ': the family-wise methods need no seal');
});

test('fix round 1: a plan sealed after the data were entered cannot mark the family as screening', async () => {
  for (const id of FDR) {
    const p = { plan: { answers: { flow: { choice: { id } } }, sealed: await sealOf({ answers: { flow: { choice: { id, pFamily: 'screening' } } }, dataEntered: 15 }) } };
    await Reg.of(id).checkSeal(p);
    const o = Reg.of(id).buildOptions(p);
    assert.equal(o.screening, false, id); assert.equal(o.sealIssue, 'after_data', id);
    const b = build(id, pSheet(P15), o);
    assert.equal(b.reason, 'padj_sealed_after_data', id);
    assert.equal(said(b), 'No test was run: the plan was sealed after the data were entered, so it cannot mark this family as screening; use a familywise method such as Holm.');
    assert.equal(Reg.of(id).asks('padj_sealed_after_data'), false, id + ': a reason, no form');
    assert.equal(Reg.of(id).asks('padj_seal_mismatch'), false, id + ': a reason, no form');
    for (const code of ['padj_sealed_after_data', 'padj_seal_mismatch']) {
      const s = L.reason(id, Reg.test(id), { many: 'samples', one: 'sample', code }, tr);
      assert.ok(/^Needs [^.]*\.$/.test(s), code + ': ' + s);
    }
  }
});

test('fix round 1: the fixed sequence stops at the first row it cannot test; the rows after it are not tested', async () => {
  for (const ps of [[0.01, 'NA', 0.02], [0.01, '', 0.02, 0.3]]) {
    const b = build('fixed_sequence', pSheet(ps), { alpha: 0.05 });
    assert.equal(b.ok, true, b.reason);
    const r = await run(b), pr = r.primary.result;
    assert.deepEqual(r.input.groups[0].values, [0.01], 'only the first is tested');
    assert.deepEqual(pr.reject, [true]);
    const x = view(r, 'fixed_sequence'), after = ps.length - 2;
    assert.equal(x.words[0], `In the fixed sequence, the first test was significant at α = 0.05; the sequence stopped at Outcome 2, which has no P value, so the ${after} tests after it were not tested.`);
    assert.deepEqual(x.rows.map(q => q[0]), ps.map((_, i) => 'Outcome ' + (i + 1)), 'the stop row is shown in its place');
    assert.deepEqual(x.rows.map(q => q[3]), ['Significant', 'Stopped: no P value'].concat(new Array(after).fill('Not tested')));
  }
  /* a stop already reached by a test not significant: a gap after it changes nothing */
  const r = await run(build('fixed_sequence', pSheet([0.01, 0.3, '', 0.02]), { alpha: 0.05 }));
  assert.deepEqual(view(r, 'fixed_sequence').rows.map(q => q[3]), ['Significant', 'Not significant', 'Not tested', 'Not tested']);
  /* the first row has no P value: nothing in the sequence can be tested */
  const none = build('fixed_sequence', pSheet(['', 0.01, 0.02]), { alpha: 0.05 });
  assert.equal(none.reason, 'padj_sequence_no_start');
  assert.equal(said(none), 'No test was run: the fixed sequence starts at row 1 (Outcome 1), which has no P value, so no test in it can be tested.');
  /* the other methods still leave a blank out and carry on */
  assert.equal(build('holm', pSheet([0.01, '', 0.02, 0.3])).unit.n, 3);
});

test('fix round 1: the fixed sequence never claims its order was set in the plan; the figure caption keeps n and its number together', async () => {
  const r = await run(build('fixed_sequence', pSheet([0.001, 0.02, 0.2]), { alpha: 0.05 })), x = view(r, 'fixed_sequence');
  assert.ok(x.checks.some(t => /in the order of the rows, which the authors state was fixed before the data were seen/.test(t)), x.checks.join(' | '));
  assert.ok(x.checks.every(t => !/in the plan/.test(t)));
  const src = readFileSync(new URL('../source/web/families/padjust.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /order set in the plan|planned order|fixed in the plan/);
  assert.doesNotMatch(src, /\(n = \{m\} /, 'the caption uses non-breaking spaces');
  assert.match(src, /\(n\\u00a0=\\u00a0\{m\}\\u00a0\{t\}\)/, 'non-breaking spaces, written as \u00a0 escapes in the source');
  assert.match(src, /which estimate and, for many tests, control the false discovery rate/);
});

test('fix round 1: Hommel refuses more than 10000 P values in the engine too', () => {
  const big = new Array(10001).fill(0.5), r = A.hommel({ p: big }, { alpha: 0.05 });
  assert.equal(r.ok, false); assert.equal(r.reason, 'hommel_too_many');
  assert.equal(E.reasonSentence('hommel_too_many', tr), "No test was run: Hommel's method takes at most 10000 P values.");
});

test('fixed sequence: tested in the order of the rows; it stops at the first test not rejected and says so', async () => {
  const ps = [0.001, 0.02, 0.2, 0.001, 0.003], r = await run(build('fixed_sequence', pSheet(ps), { alpha: 0.05 })), pr = r.primary.result;
  assert.deepEqual(pr.reject, [true, true, false, false, false]); assert.equal(pr.stoppedAt, 2);
  const x = view(r, 'fixed_sequence');
  assert.equal(x.words[0], 'In the fixed sequence, the first 2 of 5 tests were significant at α = 0.05; the sequence stopped at Outcome 3, so the 2 tests after it were not tested.');
  assert.deepEqual(x.rows.map(q => q[3]), ['Significant', 'Significant', 'Not significant', 'Not tested', 'Not tested']);
  assert.ok(x.checks.some(t => /which the authors state was fixed before the data were seen/.test(t)));
});

test('the Result page: one sentence, the table name, P, adjusted P, decision; FDR read as leads; assumptions one sentence each', async () => {
  const h = view(await run(build('holm', pSheet(P15), { alpha: 0.05 })), 'holm');
  assert.equal(h.words[0], 'With the Holm adjustment, 3 of 15 tests were significant at a family-wise α of 0.05: Outcome 1, Outcome 2 and Outcome 3.');
  assert.deepEqual(h.head, ['Test', 'P', 'Adjusted P', 'Decision']);
  assert.equal(h.rows.length, 15); assert.deepEqual(h.checks, [], 'Holm holds under any dependence: no caution');
  const b = view(await run(build('benjamini_hochberg', pSheet(P15), SCREEN)), 'benjamini_hochberg');
  assert.match(b.words[0], /^With the Benjamini-Hochberg method, 4 of 15 tests were discoveries at a false discovery rate of 0\.05: .*; read them as leads to confirm\.$/);
  assert.equal(b.rows.filter(q => q[3] === 'Discovery').length, 4);
  const q = view(await run(build('storey_q', pSheet(P15), SCREEN)), 'storey_q');
  assert.equal(q.head[2], 'q');
  for (const [id, re] of [['sidak', /independent/], ['hochberg', /positively dependent/], ['hommel', /positively dependent/], ['benjamini_hochberg', /positively dependent/]]) {
    const x = view(await run(build(id, pSheet(P15), isFdr(id) ? SCREEN : { alpha: 0.05 })), id);
    assert.equal(x.checks.length, 1, id); assert.match(x.checks[0], re); assert.ok(/^[A-Z].*\.$/.test(x.checks[0]) && !/\.\s/.test(x.checks[0]) && !x.checks[0].includes(EM), id + ': one sentence');
  }
  /* no name column: the rows are named by number */
  const n = view(await run(build('bonferroni', pSheet([0.001, 0.5, 0.04], { names: false }), { alpha: 0.05 })), 'bonferroni');
  assert.deepEqual(n.rows.map(r => r[0]), ['Row 1', 'Row 2', 'Row 3']);
});

test('refusals in one sentence naming the row: a P value outside 0 to 1, text, a group column, too few, Storey with no P value of 0.5 or more', async () => {
  const out = build('holm', pSheet([0.01, 1.2, 0.3]));
  assert.equal(out.reason, 'padj_outside_0_1'); assert.deepEqual(out.rows, [1]);
  assert.equal(said(out), 'No test was run: row 2 (Outcome 2) holds 1.2, and a P value must be from 0 to 1.');
  const neg = build('holm', pSheet([0.01, -0.2, 0.3], { names: false }));
  assert.equal(said(neg), 'No test was run: row 2 holds -0.2, and a P value must be from 0 to 1.');
  const txt = build('holm', pSheet([0.01, '<0.001', 0.3]));
  assert.equal(txt.reason, 'padj_not_number');
  assert.equal(said(txt), 'No test was run: row 2 (Outcome 2) holds "<0.001", which is not a number; type each P value as a number from 0 to 1.');
  assert.equal(build('holm', pSheet([0.01, 0.2], { group: true })).reason, 'padj_group_column');
  assert.match(said(build('holm', pSheet([0.01, 0.2], { group: true }))), /no group column, and Arm is marked as one/);
  const one = build('holm', pSheet([0.01]));
  assert.equal(one.reason, 'padj_too_few'); assert.match(said(one), /at least 2 P values, and the column has 1/);
  /* a blank cell or NA is a row left out and counted */
  const gap = build('holm', pSheet([0.01, '', 'NA', 0.3]));
  assert.equal(gap.ok, true); assert.equal(gap.unit.n, 2); assert.equal(gap.unit.leftMissing, 2);
  /* Storey: pi0 = 0 when no P value is 0.5 or more (the engine's only minimum): no result, said in a sentence */
  const s = await E.run(A, build('storey_q', pSheet([0.01, 0.02, 0.2, 0.3]), SCREEN));
  assert.equal(s.primary.result.reason, 'pi0_zero');
  assert.equal(E.reasonSentence('pi0_zero', tr), "No test was run: Storey's method needs at least one P value of 0.5 or more to estimate the share of tests with no effect.");
  for (const code of ['padj_group_column', 'padj_not_number', 'padj_outside_0_1', 'padj_too_few', 'padj_too_many', 'padj_not_screening', 'padj_sealed_not_screening', 'fdr_needs_screening_family', 'pi0_zero']) {
    const w = E.reasonSentence(code, tr); assert.ok(/^No test was run: .*\.$/.test(w) && !/\.\s/.test(w) && !w.includes(EM), code + ': ' + w);   /* one sentence */
  }
});

test('the list: each line names what the method controls, one plain line each; no line says block; reasons are sentences', () => {
  const v = { many: 'samples', one: 'sample', k: 1 };
  for (const id of IDS) {
    const [good, not, why] = L.WORDS[id].map(s => tr(s, v));
    assert.match(good, FWER.includes(id) ? /chance of even one false positive/ : /share of false positives/, id + ': Good for names what it controls');
    for (const s of [good, not, why]) { assert.ok(/^[A-Z].*\.$/.test(s), id + ': ' + s); assert.doesNotMatch(s, /\bblock/i); assert.ok(!s.includes(EM) && !s.includes('_'), id + ': ' + s); }
    const T = Reg.test(id);
    for (const code of ['', 'padj_group_column', 'padj_not_screening', 'padj_sealed_not_screening', 'padj_too_few', 'padj_outside_0_1', 'padj_too_many']) {
      const s = L.reason(id, T, { many: 'samples', one: 'sample', code }, tr);
      assert.ok(/^Needs [^.]*\.$/.test(s) && !/\bblock/i.test(s), id + ' ' + code + ': ' + s);
    }
  }
  assert.match(L.reason('benjamini_hochberg', Reg.test('benjamini_hochberg'), { code: 'padj_sealed_not_screening' }, tr), /sealed without that mark/);
  assert.match(L.WORDS.storey_q[1], /few dozen P values or fewer/);
});

test('picks read from storage keep pFamily only as one of its two words', async () => {
  const { default: vm } = await import('node:vm'), fs = await import('node:fs'), path = await import('node:path');
  const web = new URL('../source/web/', import.meta.url).pathname, mem = new Map();
  const ls = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
  mem.set('tally.projects', '{"v":1,"folders":[],"projects":[{"id":"p-1","name":"P values","plan":{"answers":{}},"picks":{'
    + '"benjamini_hochberg":{"pFamily":"screening","evil":1},"storey_q":{"pFamily":"Screening"},"benjamini_yekutieli":{"pFamily":true},"holm":{"pFamily":"confirmatory"}}}]}');
  const ctx = vm.createContext({ console, localStorage: ls, crypto: globalThis.crypto }); ctx.globalThis = ctx; ctx.UI = { el: () => ({}) }; ctx.TallyIcons = { svg: () => '' };
  for (const f of ['i18n.js', 'project.js']) vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f });
  assert.equal(JSON.stringify(ctx.TallyProjects.load().projects[0].picks), JSON.stringify({ benjamini_hochberg: { pFamily: 'screening' }, holm: { pFamily: 'confirmatory' } }));
});

/* the Result page's words and table, through the family's own view with a bare kit (no figure code: the figure is a line) */
function view(r, id) {
  const el = (tag, attrs, ...kids) => ({ tag, attrs: attrs || {}, kids: kids.flat().filter(k => k !== null && k !== undefined) });
  const kit = { el, tr, trn: (n, one, many, v) => tr(n === 1 ? one : many, Object.assign({ n }, v)), kv: rows => el('dl', {}, rows), root: {}, editLink: () => null };
  const p = { result: { primary: r.primary, data: { groups: r.input.groups, entered: r.unit.n }, handover: { unit: r.unit } }, plan: { answers: {} } };
  const V = Reg.of(id).view(p, kit), text = n => (typeof n === 'string' ? n : n && n.attrs && n.attrs.text !== undefined ? String(n.attrs.text) : '');
  const find = (n, tag, out = []) => { if (n && typeof n === 'object') { if (n.tag === tag) out.push(n); (n.kids || []).forEach(k => find(k, tag, out)); } return out; };
  const table = find(V.table, 'table')[0], head = find(table, 'th').slice(0, 4).map(text), rows = find(find(table, 'tbody')[0], 'tr').map(tr0 => tr0.kids.map(text));
  return { words: V.words, head, rows, checks: find(V.table, 'li').map(text) };
}

/* fix round 2: the fixed-sequence sentence counts every listed row, as the table and the details row "Tests" do */
test('fix round 2: a fixed sequence stopped by a test not significant, with a row with no P value after it, counts every listed row', async () => {
  const r = await run(build('fixed_sequence', pSheet([0.03, 0.02, 0.06, '', 0.01]), { alpha: 0.05 })), x = view(r, 'fixed_sequence');
  assert.deepEqual(r.primary.result.reject, [true, true, false], 'engine decisions unchanged');
  assert.equal(x.rows.length, 5);
  assert.equal(x.words[0], 'In the fixed sequence, the first 2 of 5 tests were significant at α = 0.05; the sequence stopped at Outcome 3, so the 2 tests after it were not tested.');
  let got = null;
  const el = (tag, attrs, ...kids) => ({ tag, attrs: attrs || {}, kids });
  const kit = { el, tr, trn: (n, one, many) => tr(n === 1 ? one : many, { n }), kv: rows => { got = rows; return el('dl', {}); } };
  Reg.of('fixed_sequence').details({ result: { primary: r.primary, data: { groups: r.input.groups, entered: r.unit.n }, handover: { unit: r.unit } }, plan: { answers: {} } }, kit);
  assert.deepEqual(got.find(q => q[0] === 'Tests'), ['Tests', '5']);
});

/* fix round 2: a marked row with no P value and no name is skipped by the page as by the hand-over (handover.js padjRun) */
test('fix round 2: the page and the hand-over agree on a marked row with no P value and no name', () => {
  for (const id of ['fixed_sequence', 'holm']) {
    const meta = { marks: { '1,1': { kind: 'out', text: '' } }, labels: { cols: [{ role: 'id' }, { role: 'measure' }], sheet: { layout: 'long' } } };
    const t = { cols: [{ name: 'Outcome', cells: ['Outcome 1', '', 'Outcome 3'] }, { name: 'P value', cells: ['0.01', '', '0.02'] }], rows: 3, meta };
    const X = { mark: (tt, rr, c) => tt.meta.marks[rr + ',' + c] || null, header: (tt, y) => [tt.cols[y].name, '', '', ''] };
    const labels = H.forSheet(meta);
    const d = Reg.of(id).gather({ t, X, a: {}, labels, picks: {}, sealed: null, test: id }, { tr, root: { TallyHandover: H } });
    const b = H.build({ cols: t.cols, labels, chosen: { id, factors: 'one', k: 0 }, options: { alpha: 0.05 } });
    assert.equal(b.ok, true, b.reason);
    const after = (b.unit.family && b.unit.family.after && b.unit.family.after.rows) || [];
    assert.deepEqual(d.rows.map(q => q.row), b.unit.family.rows.concat(after), id + ': the rows the page lists are the rows the hand-over reads');
    assert.ok(d.rows.every(q => !q.unused), id + ': nothing after the row is shown as not used');
  }
});

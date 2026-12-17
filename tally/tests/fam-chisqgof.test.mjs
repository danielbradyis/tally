// The share family, stage 2b (job binomial-chisq, 30 Nov 2026; source/web/families/share.js): the chi-square goodness-of-fit test of
// one category column against the expected parts typed in the questions (n_share), each kind paired with its part on the "You chose"
// page, on the Result page, in All the details and in the report. The engine's numbers are checked against SciPy 1.18.1 (chisquare; the
// exact multinomial P by enumeration with multinomial.logpmf; Cohen's w by ncx2 inversion; docs/jobs/binomial-chisq/fam-chisqgof-refs.py
// wrote fam-chisqgof-refs.json after the engine's own answers were committed) on nine sets, through the hand-over from a datasheet.
// Also: the pairing (the typed share fills the rows in the order shown, edits, a mismatch refused, per cents that do not add up to 100
// refused, a kind with none added and counted as 0), a stray value refused, real names everywhere (never category_1), text escaped.
// Run: node --test tests/fam-chisqgof.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
import { context, reportContext, WEB } from './result-registry-render.mjs';
import { SETS, colsOf } from '../docs/jobs/binomial-chisq/fam-chisqgof-sets.mjs';
// changed 5 Dec 2026 on Daniel's words (job figure-words; design/raw/2026-12-05-daniel-sheet-panel-figures-report-review-stop-chat-session_01UZiJVCuHyTSv8Uu18GMX1r.txt): "you can give the < 0.001 in the main and the actual number in brackets"; "don't start sentences with numbers"

const require = createRequire(import.meta.url), H = require(path.join(WEB, 'handover.js')), Reg = require(path.join(WEB, 'families', 'registry.js'));
const JOB = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'docs', 'jobs', 'binomial-chisq');
const SCIPY = JSON.parse(fs.readFileSync(path.join(JOB, 'fam-chisqgof-refs.json'), 'utf8')).sets, TOL = 1e-9;
const plain = v => JSON.parse(JSON.stringify(v));
const texts = n => { const o = []; (function w(x) { if (!x) return; if (typeof x === 'string') { o.push(x); return; } if (x.attrs && x.attrs.text !== undefined) o.push(String(x.attrs.text)); for (const k of x.kids || []) w(k); })(n); return o; };
const find = (n, f, out = []) => { if (n && typeof n === 'object') { if (f(n)) out.push(n); (n.kids || []).forEach(k => find(k, f, out)); } return out; };
const near = (a, b, what) => assert.ok(Math.abs(a - b) <= TOL, what + ': ' + a + ' against SciPy ' + b);
const set = id => SETS.find(s => s.id === id), ref = id => SCIPY.find(s => s.id === id);
const LABELS = { cols: [{ role: 'id' }, { role: 'measure', sort: 'category' }], sheet: { layout: 'long' } };
const NAME = 'The chi-square goodness-of-fit test against the expected shares';
const choice = (s, match = true) => ({ id: 'chisqgof', name: NAME, k: s.parts.length, factors: 'one', expectedParts: s.parts.slice(),
  expectedMatch: match ? s.names.map((n, i) => ({ name: n, part: s.parts[i] })) : undefined });
const optsOf = s => Reg.of('chisqgof').buildOptions({ plan: { answers: { flow: { choice: choice(s) } } } });

/* the Result page of one set, as result.js run writes p.result */
async function page(s, over = {}) {
  const A = await load(), ctx = context(), cs = over.cols || colsOf(s), name = cs[1].name;
  ctx.TallyPlan.subj = () => ({ one: 'plant', many: 'plants' });
  const b = H.build({ cols: cs, labels: LABELS, chosen: choice(s), options: Object.assign({ order: [name], measure: name }, over.opts || optsOf(s)) });
  assert.equal(b.ok, true, JSON.stringify(b).slice(0, 200));
  const r = await ctx.TallyEngineAdapter.run(A, b);
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 200));
  const result = plain({ ok: true, at: '2026-11-30T10:00:00.000Z', dataSha: 'ab'.repeat(32), planSha: null,
    data: { measure: name, unit: '', unitShort: '', measureCol: name, groupCol: '', order: [name], decimals: 0, entered: cs[1].cells.length, out: [], died: [], groups: r.input.groups, others: [], holder: '' },
    planned: { id: 'chisqgof', test: 'chisqgof', alpha: 0.05, pairs: 1, control: '' }, primary: r.primary, robustness: r.robustness, means: r.means, handover: { unit: r.unit, left: r.left, notes: r.notes, warnings: r.warnings } });
  const p = { id: 'p', title: 'Seeds', plan: { answers: { share: over.share === undefined ? 'no' : over.share, flow: { rows: {}, choice: choice(s) } }, sealed: null }, result, runs: [] };
  const host = { replaceChildren(...n) { this.kids = n; } };
  ctx.TallyResult.render(host, { project: p, save() {} });
  return { b, r, pr: r.primary.result, tree: plain(host.kids), ctx, p, host };
}
const sentence = tree => texts(find({ kids: tree }, n => n.attrs && n.attrs.class === 'rtext')[0].kids[0]).join('');
const allText = tree => texts({ kids: tree }).join(' | ');

test('the chi-square goodness-of-fit test is the share family\'s, with report words; the pairing gives the hand-over the parts and the names', () => {
  assert.equal(Reg.of('chisqgof').id, 'share'); assert.deepEqual(plain(Reg.test('chisqgof')), { input: { kind: 'one' }, extra: [], report: true });
  const F = Reg.of('chisqgof'), s = set('dihybrid');
  assert.deepEqual(F.named('chisqgof'), [NAME]); assert.equal(F.plans(choice(s)), true); assert.equal(F.plans(Object.assign(choice(s), { expectedParts: null })), false);
  assert.deepEqual(plain(optsOf(s)), { expected: [9, 3, 3, 1], levels: s.names });
  /* a pairing with a kind without a part, or a kind twice, gives nothing: the hand-over then refuses (option_missing) */
  for (const m of [[{ name: 'a', part: 1 }, { name: 'b', part: null }], [{ name: 'a', part: 1 }, { name: 'a', part: 1 }], [{ name: 'a', part: 1 }]]) {
    assert.deepEqual(F.buildOptions({ plan: { answers: { flow: { choice: Object.assign(choice(s), { expectedMatch: m }) } } } }), {});
  }
  assert.equal(H.build({ cols: colsOf(s), labels: LABELS, chosen: choice(s), options: { measure: 'Seed' } }).reason, 'option_missing');
});

test('the engine against SciPy, to 1e-9, on every set, from the datasheet through the hand-over: chi-square, its P, the exact multinomial P, Cohen\'s w and its interval', async () => {
  for (const s of SETS) {
    const { pr, b } = await page(s), R0 = ref(s.id), ex = pr.test.method === 'exact_multinomial' ? pr.test : pr.sensitivity.result, chi = pr.test.method === 'chi_square' ? pr.test : pr.sensitivity.result;
    assert.deepEqual(plain(b.input), { counts: s.counts }, s.id); assert.equal(b.unit.leftMissing || 0, s.blank || 0, s.id + ' blank answers left out');
    near(chi.value, R0.chi2, s.id + ' chi-square'); assert.equal(chi.df, R0.df); near(chi.p, R0.pChi, s.id + ' chi-square P');
    if (R0.pExact === null) assert.ok(!ex || ex.method !== 'exact_multinomial', s.id + ' no exact P'); else near(ex.p, R0.pExact, s.id + ' exact P');
    near(pr.effect.estimate, R0.w, s.id + ' w'); near(pr.effect.ci[0], R0.wCi[0], s.id + ' w low'); near(pr.effect.ci[1], R0.wCi[1], s.id + ' w high');
    pr.groups.forEach((g, i) => near(g.expected, R0.expected[i], s.id + ' expected ' + i));
  }
  /* n = 12 against 9:3:3:1: expected counts under 5, so the exact P leads */
  assert.equal((await page(set('small12'))).pr.test.method, 'exact_multinomial');
});

test('the hand-over: a kind with none is counted as 0, a value without a part is refused in words, the names must be one per part', () => {
  const z = set('zero'), b = H.build({ cols: colsOf(z), labels: LABELS, chosen: choice(z), options: Object.assign({ measure: 'Seed' }, optsOf(z)) });
  assert.deepEqual(plain(b.input), { counts: [15, 15, 0] }); assert.deepEqual(plain(b.notes.find(n => n.code === 'counts_in_the_order').value), ['red', 'pink', 'white']);
  assert.deepEqual(plain(b.notes.find(n => n.code === 'expected_parts').value), [1, 1, 1]); assert.ok(b.notes.some(n => n.code === 'unit_codes_unique'));
  const cs = colsOf(set('even3')); cs[1].cells[3] = 'purple';
  const no = H.build({ cols: cs, labels: LABELS, chosen: choice(set('even3')), options: Object.assign({ measure: 'Seed' }, optsOf(set('even3'))) });
  assert.equal(no.reason, 'value_not_paired');
  const ctx = context(); assert.equal(ctx.TallyEngineAdapter.stopWords(no, s => s.replace(/\{(\w+)\}/g, (m, k) => ({ r: 4, v: 'purple' })[k])), 'Row 4: "purple" has no expected part.');
  for (const levels of [['red', 'pink'], ['red', 'red', 'pink'], 'red']) {
    assert.equal(H.build({ cols: colsOf(set('even3')), labels: LABELS, chosen: choice(set('even3')), options: { measure: 'Seed', expected: [1, 1, 1], levels } }).reason, 'levels_not_the_expected');
  }
});

test('the Result page: the sentence, the table with the real names and the checks, every number the engine\'s (SciPy\'s) at the digits shown', async () => {
  const R0 = ref('dihybrid'), { tree } = await page(set('dihybrid'));
  assert.equal(sentence(tree), `The counts of seed did not differ significantly from the expected 9 : 3 : 3 : 1 (Cohen's w = ${R0.w.toFixed(2)}, 95% CI ${R0.wCi[0].toFixed(2)} to ${R0.wCi[1].toFixed(2)}; P = 0.92).`);   /* plain words (6 Dec 2026): the test and χ² in All the details */
  assert.ok(allText(tree).includes(`χ²(3) = ${R0.chi2.toFixed(2)}`) || allText(tree).includes(R0.chi2.toFixed(2)), 'χ² in All the details');
  const all = allText(tree);
  assert.match(all, /Seed \| Count \| Expected count \| Share \(%\) \| Expected \(%\) \| round yellow \| 94 \| 90\.0 \| 58\.8 \| 56\.3 \| round green \| 29 \| 30\.0 \| 18\.1 \| 18\.8/);
  assert.match(all, /Independence: \|  each plant counted once, so each count is one independent plant\./);
  assert.match(all, /Expected counts: \|  smallest 10\.0, so the P is reliable\./);
  assert.match(all, /Figure 1\. +\| Share of plants in each kind of seed \(%; n = 160 plants\)\. The points are the observed shares and the dashes the expected shares, 9 : 3 : 3 : 1\./);
  assert.doesNotMatch(all, /category_|residual|individual|0\.1, 0\.3|Cochran|made up/i);
  const svg = find({ kids: tree }, n => n.attrs && n.attrs.svg !== undefined).map(n => n.attrs.svg).join('');
  assert.match(svg, /round yellow/); assert.doesNotMatch(svg, /category_/);
  /* below the level: the counts differed */
  const z = await page(set('zero')); assert.match(sentence(z.tree), /^The counts of seed differed from the expected 1 : 1 : 1 \(Cohen's w = 0\.71, 95% CI 0\.31 to 1\.05; P <.0\.001\)\.$/);
  assert.match(allText(z.tree), /white \| 0 \| 10\.0 \| 0\.0 \| 33\.3/);
  /* expected counts under 5: the exact multinomial P leads, the check says why */
  const sm = await page(set('small12')), R1 = ref('small12');
  assert.equal(sentence(sm.tree), `The counts of seed did not differ significantly from the expected 9 : 3 : 3 : 1 (Cohen's w = ${R1.w.toFixed(2)}, 95% CI 0.00 to ${R1.wCi[1].toFixed(2)}; P = ${R1.pExact.toFixed(2)}).`);
  assert.match(allText(sm.tree), /Expected counts: \|  smallest 0\.8, 3 of 4 under 5, so the P is from the exact multinomial test, which needs no minimum\./);
  /* per cents: said as per cents */
  const pc = await page(set('pct')); assert.match(sentence(pc.tree), /differed from the expected 50% : 25% : 25% \(Cohen's w = [^;]+; P = 0\.0067\)\./);
});

test('All the details: the counts with their expected counts, the blank answer left out, the other test\'s P named, Cohen\'s w', async () => {
  const { host } = await page(set('blank'));
  find(host.kids[0], n => n.tag === 'button' && n.handlers && /details/i.test(texts(n).join(''))).forEach(n => n.handlers.onclick && n.handlers.onclick());
  const all = texts({ kids: plain(host.kids) }).join(' | ');
  assert.match(all, /round yellow \| 94, expected 90\.0 \| round green \| 29, expected 30\.0 .*No answer \| 3 left out, not counted as a kind/);
  assert.match(all, /Chi-square \| χ²\(3\) = 0\.51 \| P value \| 0\.92 \| P value \(exact multinomial test\) \| 0\.93/);
  assert.match(all, /Cohen's w \| 0\.06, 95% CI 0\.00 to 0\.13/);
  const big = await page(set('mendel')); find(big.host.kids[0], n => n.tag === 'button' && n.handlers && /details/i.test(texts(n).join(''))).forEach(n => n.handlers.onclick && n.handlers.onclick());
  assert.match(texts({ kids: plain(big.host.kids) }).join(' | '), /P value \(exact multinomial test\) \| not computed: too many possible outcomes/);
});

/* the "You chose" page of a sheet with the kinds of s, the plan's choice ch */
function before(s, ch, cols, sealed = null) {
  const ctx = context(), cs = cols || colsOf(s), t = { rows: cs[0].cells.length, cols: cs.map(c => ({ name: c.name, cells: c.cells })), meta: {} };
  ctx.TallyPlan.subj = () => ({ one: 'plant', many: 'plants' }); ctx.TallyPlan.unitShort = () => '';
  ctx.TallyApp.table = () => t;
  ctx.TallySheet = { mark: () => null, header: (tt, j) => [tt.cols[j].name, '', '', ''], decimals: () => 0 };
  ctx.TallyHandover = Object.assign({}, H, { forSheet: () => LABELS });
  const an = { id: 'chisqgof', canRun: true, k: ch.k, test: 'Chi-square goodness-of-fit test against the expected shares', alpha: 0.05, pairs: 1, control: '', robustness: [], lines: [] };
  ctx.TallyPlan.analysis = () => an; ctx.TallyPlan.groupsOf = () => [];
  const p = { id: 'p', title: 'T', plan: { answers: { measure: 'Seed', flow: { rows: {}, choice: ch } }, sealed }, runs: [], result: null };
  const host = { replaceChildren(...n) { this.kids = n; } }, c = { project: p, saved: 0, save() { this.saved++; } };
  ctx.TallyResult.render(host, c);
  const card = find(host.kids[0], n => n.tag === 'button' && n.attrs.class === 'acard')[0]; if (card) card.handlers.onclick();
  return { host, p, c };
}
const conds = host => find(host.kids[0], n => n.tag === 'li').map(n => [n.attrs.class, texts(n).join('')]);
const rowsOf = host => find(find(host.kids[0], n => n.attrs && n.attrs.class === 'pairing')[0], n => n.tag === 'tr').slice(1).map(r => [texts(r.kids[0]).join(''), texts(r.kids[1]).join(''), find(r.kids[2], n => n.tag === 'input')[0].attrs.value]);
const runOff = host => find(host.kids[0], n => n.tag === 'button' && /Run test/.test(texts(n).join('')))[0].attrs.disabled === true;
const boxOf = host => find(host.kids[0], n => n.tag === 'input' && n.attrs['aria-label'] === 'Expected share')[0];
const errOf = host => find(host.kids[0], n => n.attrs && n.attrs.role === 'alert' && n.attrs.class === 'qerr' && n.textContent !== undefined).map(n => n.textContent).join(' ');

test('the pairing: the typed share fills the rows in the order shown and is kept; the rows can be edited; a mismatch and per cents not adding up to 100 are refused', () => {
  const s = set('dihybrid'), { host, p, c } = before(s, choice(s, false));
  assert.match(texts(host.kids[0]).join(' | '), /Compare with expected shares/);
  assert.deepEqual(rowsOf(host), [['round yellow', '94', '9'], ['round green', '29', '3'], ['wrinkled yellow', '27', '3'], ['wrinkled green', '10', '1']]);
  assert.deepEqual(plain(p.plan.answers.flow.choice.expectedMatch), s.names.map((n, i) => ({ name: n, part: s.parts[i] })), 'what is shown is kept for the run');
  assert.ok(c.saved >= 1); assert.equal(runOff(host), false);
  assert.deepEqual(conds(host).map(x => x[0]), ['', '', '', '']); assert.equal(conds(host)[2][1], 'An expected part for each kind');
  /* the box: three parts for four kinds is refused, nothing kept */
  boxOf(host).handlers.onchange({ currentTarget: { value: '9:3:4' } });
  assert.equal(errOf(host), 'The table has 4 kinds of seed; the share you typed has 3 parts.'); assert.deepEqual(plain(p.plan.answers.flow.choice.expectedMatch.map(q => q.part)), [9, 3, 3, 1]);
  boxOf(host).handlers.onchange({ currentTarget: { value: '40%, 30%, 20%, 5%' } });
  assert.equal(errOf(host), 'The per cents add up to 95, not 100.');
  /* "1, 3, 3, 9" fills them in the order shown */
  boxOf(host).handlers.onchange({ currentTarget: { value: '1, 3, 3, 9' } });
  assert.deepEqual(rowsOf(host).map(r => r[2]), ['1', '3', '3', '9']);
  /* one row edited */
  const part0 = find(host.kids[0], n => n.tag === 'input' && n.attrs['aria-label'] === 'Expected part for round yellow')[0];
  part0.handlers.onchange({ currentTarget: { value: '0' } }); assert.equal(errOf(host), 'Every part must be a number above 0.');
  part0.handlers.onchange({ currentTarget: { value: '9' } });
  assert.deepEqual(plain(p.plan.answers.flow.choice.expectedMatch.map(q => q.part)), [9, 3, 3, 9]);
  assert.deepEqual(plain(Reg.of('chisqgof').buildOptions(p)), { expected: [9, 3, 3, 9], levels: s.names });
});

test('the pairing: a share with more parts than kinds is refused until the missing kind is added with none; it is counted as 0 and can be removed', async () => {
  const z = set('zero'), cols = colsOf(z).map(c => ({ name: c.name, cells: c.cells.slice(0, 30) }));   /* no white seed in the file */
  const ch = { id: 'chisqgof', name: NAME, k: 3, factors: 'one', expectedParts: [1, 1, 1] }, { host, p } = before(z, ch, cols);
  assert.deepEqual(conds(host)[2], ['bad', 'Your datasheet has 2 kinds of seed; the share you typed has 3 parts.']); assert.equal(runOff(host), true);
  assert.deepEqual(rowsOf(host), [['red', '15', ''], ['pink', '15', '']]);
  const name = find(host.kids[0], n => n.tag === 'input' && n.attrs['aria-label'] === 'Name of the kind')[0], add = () => find(host.kids[0], n => n.tag === 'button' && texts(n).join('') === 'Add a kind with none')[0].handlers.onclick();
  name.value = ' Red '; add(); assert.equal(errOf(host), 'red is already in the table.');
  name.value = 'white'; add();
  assert.deepEqual(rowsOf(host), [['red', '15', ''], ['pink', '15', ''], ['white', '0', '']]);
  boxOf(host).handlers.onchange({ currentTarget: { value: '1 : 1 : 1' } });
  assert.deepEqual(rowsOf(host).map(r => r[2]), ['1', '1', '1']); assert.equal(runOff(host), false);
  const o = Reg.of('chisqgof').buildOptions(p); assert.deepEqual(plain(o), { expected: [1, 1, 1], levels: ['red', 'pink', 'white'] });
  const b = H.build({ cols, labels: LABELS, chosen: p.plan.answers.flow.choice, options: Object.assign({ measure: 'Seed' }, o) }); assert.deepEqual(plain(b.input), { counts: [15, 15, 0] });
  /* the added kind can be taken out again */
  find(host.kids[0], n => n.tag === 'button' && texts(n).join('') === 'Remove')[0].handlers.onclick();
  assert.deepEqual(rowsOf(host).map(r => r[0]), ['red', 'pink']);
});

test('names and file text reach the page as text, never as HTML; the figure escapes them', async () => {
  const evil = '<img src=x onerror=alert(1)>', s = Object.assign({}, set('even3'), { names: [evil, 'pink', 'white'] }), { tree } = await page(s, { cols: colsOf(s, '<b>Seed</b>') });
  assert.equal(find({ kids: tree }, n => n.attrs && (n.attrs.html !== undefined || n.attrs.innerHTML !== undefined)).length, 0);
  assert.ok(allText(tree).includes(evil), allText(tree).slice(0, 600)); assert.ok(sentence(tree).startsWith('The counts of <b>Seed</b>'));
  const svg = find({ kids: tree }, n => n.attrs && n.attrs.svg !== undefined).map(n => n.attrs.svg).join('');
  assert.ok(svg.includes('&lt;img') && !svg.includes('<img') && !svg.includes('<b>'), 'escaped in the figure');
  const src = fs.readFileSync(path.join(WEB, 'families', 'share.js'), 'utf8');
  assert.doesNotMatch(src.replace(/^\s*\/\/.*$/gm, ''), /innerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/);
});

/* ---------------- the report ---------------- */
async function report(s, over = {}) {
  const A = await load(), ctx = reportContext(WEB), cs = colsOf(s), t = { rows: cs[0].cells.length, cols: cs.map(c => ({ name: c.name, cells: c.cells })), meta: { cols: [{ holds: 'Animal code' }, { holds: 'Measurement' }], marks: {} } };
  ctx.TallyHandover = Object.assign({}, ctx.TallyHandover, { forSheet: () => LABELS });
  const p = { id: 'p', name: 'Seeds', title: 'Seeds', plan: { answers: { org: 'plants', share: over.share === undefined ? 'no' : over.share, flow: { rows: {}, choice: over.choice || choice(s) } }, sealed: over.sealed || null },
    result: { ok: true, at: '2026-11-30T10:00:00.000Z', planned: { id: 'chisqgof' }, primary: { test: 'chisqgof', result: { ok: true } } } };
  ctx.TallyPlan = { subj: () => ({ one: 'plant', many: 'plants' }) };
  const c = await ctx.TallyReport.compute(t, p, A, ctx.TallyEngineAdapter, ctx.TallySheet);
  assert.equal(c.reason, undefined, String(c.reason));
  const W = ctx.TallyReportWriter, d = { inputs: c, report: W.report(c.plan, c.results, c.data), si: W.si(c.plan, c.results, c.data) };
  return { ctx, c, W, d, p, text: W.text(d.report), si: W.text(d.si) };
}

test('the report and the supplementary information: the sentence, the table with the names, the Test row, the checks, the Word file with Figure 1', async () => {
  const R0 = ref('blank'), { text, si, ctx, d, p, W, c } = await report(set('blank'));
  assert.match(text, new RegExp(`The counts of seed did not differ significantly from the expected 9 : 3 : 3 : 1 \\(chi-square goodness-of-fit test: χ²\\(3\\) = ${R0.chi2.toFixed(2)}, P = 0\\.92; Cohen's w = 0\\.06, 95% CI 0\\.00 to 0\\.13\\)\\. In total, 160 answers were analysed; 3 plants were left out because the answer was missing\\.`));
  assert.match(text, /round yellow\W+94\W+90\.0\W+58\.8\W+56\.3/);
  /* no plan sealed: the parts are not said to be set before the data (fix round, 30 Nov 2026: was ", set before the data") */
  assert.match(text, /In total, 163 plants \(P1 to P163\) were studied\. Seed was recorded as one kind for each, and the counts of the kinds compared with the expected shares of 9 : 3 : 3 : 1\. The kinds were matched with the parts after the data were seen\./);
  assert.match(si, /Counts were compared with the expected shares of 9 : 3 : 3 : 1 \(round yellow, round green, wrinkled yellow, wrinkled green\) using a chi-square goodness-of-fit test\. The kinds were matched with the parts after the data were seen/);
  assert.doesNotMatch(text + si, /set before the data/);
  assert.match(si, /Independence\W+Each plant was kept alone and counted once, so each count is one independent plant/);
  assert.match(si, /Expected counts\W+Smallest 10\.0, so the P is reliable/);
  assert.match(si, /Cohen's w\W+0\.06, 95% CI 0\.00 to 0\.13/); assert.match(si, /P value \(exact multinomial test\)\W+0\.93/);
  assert.doesNotMatch(text + si, /undefined|NaN|\{[a-z]+\}|category_|made up/);
  assert.match(text, /Figure 1\.\s*Share of plants in each kind of seed \(%; n = 160 plants\)\. The points are the observed shares and the dashes the expected shares, 9 : 3 : 3 : 1\./);
  const fig = ctx.TallyReport.figure1(d, 183); assert.equal(fig.ok, true); assert.match(fig.svg, /wrinkled<\/text><text[^>]*>green/); assert.doesNotMatch(fig.svg, /category_/);
  const blocks = await ctx.TallyReport.wordBlocks(d, 'report', p);
  assert.ok(blocks.some(b => b.kind === 'figure') && blocks.some(b => b.kind === 'title'));
  assert.doesNotMatch(JSON.stringify(blocks), /category_/);
  const b7 = W.arrive(c.plan, c.results, c.data).find(r => r.id === '7b'); assert.match(b7.text, /Each plant was kept alone and counted once/);
  /* the exact headline in the report */
  const sm = await report(set('small12'));
  assert.match(sm.text, /exact multinomial test, P = 0\.79; Cohen's w/); assert.match(sm.si, /Counts were compared with the expected shares of 9 : 3 : 3 : 1 .* using an exact multinomial test.*as an expected count was under 5/);
  assert.match(sm.si, /P value \(chi-square test\)\W+0\.59/);
});

test('independence: claimed only when checked, else the advice; one plant: "1 plant", never "1 plants"', async () => {
  const s = set('even3'), ADVICE = /each count must be one independent plant\. Repeated counts of the same plant are not independent/i, CLAIM = /counted once, so each count is one independent plant/i;
  const no = await page(s, { share: 'unknown' }); assert.doesNotMatch(allText(no.tree), CLAIM); assert.match(allText(no.tree), ADVICE);
  const rp = await report(s, { share: 'unknown' }); assert.doesNotMatch(rp.text + rp.si, CLAIM); assert.match(rp.si, ADVICE);
  const one = { id: 'one', names: ['red', 'white'], counts: [1, 0], parts: [1, 1] }, o = await page(one);
  assert.match(allText(o.tree), /n = 1 plant\)/); assert.doesNotMatch(allText(o.tree), /\b1 plants/);
  const r1 = await report(one); assert.match(r1.text, /One answer was analysed\./); assert.match(r1.si, /each of 1 plant\./); assert.doesNotMatch(r1.text + r1.si, /\b(of|n =|with|All) 1 plants|^1 plants/m);   /* the writer's shared rows (Missing values, Table S1) are not this family's */
});

/* ---------------- fix round (30 Nov 2026, both reviewers): the parts are fixed by a sealed plan ---------------- */
/* a plan sealed with the parts ps; entered: how many values the datasheet held when it was sealed */
const sealedWith = (ps, entered = 0) => ({ record: { kind: 'tally-plan', answers: { flow: { choice: { id: 'chisqgof', expectedParts: ps } } }, dataEntered: entered, sealedAt: '2026-11-29T10:00:00.000Z' }, sha256: 'cd'.repeat(32), at: '2026-11-29T10:00:00.000Z' });
const withMatch = (s, parts) => Object.assign(choice(s), { expectedMatch: s.names.map((n, i) => ({ name: n, part: parts[i] })) });

test('sealed plan 9:3:3:1: a run at 1:1:1:1 is refused in words; the same parts in another order (the matching) runs; no seal: as before', () => {
  const s = set('dihybrid'), F = Reg.of('chisqgof'), opts = (ch, sealed) => F.buildOptions({ plan: { answers: { flow: { choice: ch } }, sealed } });
  const no = H.build({ cols: colsOf(s), labels: LABELS, chosen: choice(s), options: Object.assign({ measure: 'Seed' }, opts(withMatch(s, [1, 1, 1, 1]), sealedWith([9, 3, 3, 1]))) });
  assert.equal(no.ok, false); assert.equal(no.reason, 'parts_differ_from_sealed_plan');
  assert.equal(context().TallyEngineAdapter.stopWords(no, t => t), 'The expected parts are not those of your sealed plan, so nothing was run.');
  const ok = H.build({ cols: colsOf(s), labels: LABELS, chosen: choice(s), options: Object.assign({ measure: 'Seed' }, opts(withMatch(s, [3, 9, 1, 3]), sealedWith([9, 3, 3, 1]))) });
  assert.equal(ok.ok, true); assert.ok(ok.notes.some(n => n.code === 'parts_as_sealed'));
  /* 18:6:6:2 is the same share as 9:3:3:1 */
  assert.equal(H.build({ cols: colsOf(s), labels: LABELS, chosen: choice(s), options: Object.assign({ measure: 'Seed' }, opts(withMatch(s, [18, 6, 6, 2]), sealedWith([9, 3, 3, 1]))) }).ok, true);
  const free = H.build({ cols: colsOf(s), labels: LABELS, chosen: choice(s), options: Object.assign({ measure: 'Seed' }, opts(withMatch(s, [1, 1, 1, 1]), null)) });
  assert.equal(free.ok, true); assert.equal(free.notes.some(n => n.code === 'parts_as_sealed'), false);
});

test('sealed plan: the part boxes are locked, the share box only reorders the sealed parts, the tick follows the parts used', () => {
  const s = set('dihybrid'), ch = choice(s, false), { host, p } = before(s, ch, undefined, sealedWith([9, 3, 3, 1]));
  assert.ok(find(host.kids[0], n => n.tag === 'input' && /^Expected part for/.test(n.attrs['aria-label'] || '')).every(n => n.attrs.readonly === true), 'parts locked');
  boxOf(host).handlers.onchange({ currentTarget: { value: '1:1:1:1' } });
  assert.equal(errOf(host), 'Your sealed plan has the parts 9 : 3 : 3 : 1: type them in the order of the kinds.');
  boxOf(host).handlers.onchange({ currentTarget: { value: '1 : 9 : 3 : 3' } });
  assert.deepEqual(rowsOf(host).map(r => r[2]), ['1', '9', '3', '3']); assert.equal(conds(host)[3][1], 'Expected share set in your plan'); assert.equal(conds(host)[3][0], '');
  assert.deepEqual(plain(Reg.of('chisqgof').buildOptions(p)), { expected: [1, 9, 3, 3], levels: s.names, sealedParts: [9, 3, 3, 1] });
  /* parts kept that are not the sealed ones (a project saved before this fix): no tick, no run */
  const bad = before(s, withMatch(s, [1, 1, 1, 1]), undefined, sealedWith([9, 3, 3, 1]));
  assert.equal(conds(bad.host)[3][0], 'bad'); assert.equal(runOff(bad.host), true);
});

test('no seal: the parts can be edited and the plan\'s share follows them, so the tick stays right', () => {
  const s = set('dihybrid'), { host, p } = before(s, choice(s, false));
  boxOf(host).handlers.onchange({ currentTarget: { value: '1:1:1:1' } });
  assert.deepEqual(plain(p.plan.answers.flow.choice.expectedParts), [1, 1, 1, 1]); assert.deepEqual(conds(host)[3], ['', 'Expected share set in your plan']);
});

test('a pairing made by order of appearance, not yet touched, says so above the table; once edited the line goes', () => {
  const s = set('dihybrid'), { host, p } = before(s, choice(s, false)), LINE = 'Filled in the order the kinds first appear in your datasheet: check that each kind has its own part.';
  const line = () => find(host.kids[0], n => n.attrs && n.attrs.class === 'pairnote').map(n => texts(n).join(''));
  assert.deepEqual(line(), [LINE]); assert.equal(p.plan.answers.flow.choice.expectedMatchByOrder, true);
  boxOf(host).handlers.onchange({ currentTarget: { value: '9:3:3:1' } });
  assert.deepEqual(line(), []); assert.equal(p.plan.answers.flow.choice.expectedMatchByOrder, false);
});

test('the report says "set before the data" of the parts only when the plan was sealed before any data and the parts are the sealed ones', async () => {
  const s = set('dihybrid'), CLAIM = /set before the data/, MATCH = /The kinds were matched with the parts after the data were seen/;
  const yes = await report(s, { sealed: sealedWith([9, 3, 3, 1]) });
  assert.match(yes.text, /compared with the expected shares of 9 : 3 : 3 : 1, set before the data\. The kinds were matched with the parts after the data were seen\./);
  assert.match(yes.si, /\(round yellow, round green, wrinkled yellow, wrinkled green\), set before the data, using a chi-square goodness-of-fit test\. The kinds were matched with the parts after the data were seen/);
  for (const [what, over] of [['not sealed', {}], ['sealed after data were entered', { sealed: sealedWith([9, 3, 3, 1], 12) }]]) {
    const r = await report(s, over); assert.doesNotMatch(r.text + r.si, CLAIM, what); assert.match(r.text, MATCH, what); assert.match(r.si, MATCH, what);
  }
  /* parts that are not the sealed ones: nothing is run, so no report */
  const A = await load(), ctx = reportContext(WEB), cs = colsOf(s), t = { rows: cs[0].cells.length, cols: cs.map(c => ({ name: c.name, cells: c.cells })), meta: { cols: [{ holds: 'Animal code' }, { holds: 'Measurement' }], marks: {} } };
  ctx.TallyHandover = Object.assign({}, ctx.TallyHandover, { forSheet: () => LABELS }); ctx.TallyPlan = { subj: () => ({ one: 'plant', many: 'plants' }) };
  const p = { id: 'p', name: 'Seeds', title: 'Seeds', plan: { answers: { org: 'plants', share: 'no', flow: { rows: {}, choice: withMatch(s, [1, 1, 1, 1]) } }, sealed: sealedWith([9, 3, 3, 1]) },
    result: { ok: true, at: '2026-11-30T10:00:00.000Z', planned: { id: 'chisqgof' }, primary: { test: 'chisqgof', result: { ok: true } } } };
  const c = await ctx.TallyReport.compute(t, p, A, ctx.TallyEngineAdapter, ctx.TallySheet);
  assert.equal(c.reason, 'The expected parts are not those of your sealed plan, so nothing was run.');
});

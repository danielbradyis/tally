// The share family, stage 2a (job binomial-chisq, 30 Nov 2026; source/web/families/share.js): the exact binomial test of one yes/no
// column against the share typed in the questions (n_share), on the Result page, in All the details and in the report (screen and
// Word). The engine's numbers are checked against SciPy 1.18.1 (binomtest and proportion_ci, from its documentation;
// docs/jobs/binomial-chisq/fam-binomial-refs.py wrote fam-binomial-refs.json after the engine's own answers were committed) on nine
// sets: 3:1, zero successes, 1:1, too small to reach 0.05, the exact middle, all successes, n = 5, n = 200 and one with a blank answer,
// left out and counted, never read as a no. Also: the typed parts kept by qflow.js and used by the hand-over; a share without two parts
// refused; one animal entered twice stops the run; file text reaches the page as text.
// Run: node --test tests/fam-binomial.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
import { context, reportContext, WEB } from './result-registry-render.mjs';
import { SETS } from '../docs/jobs/binomial-chisq/fam-binomial-sets.mjs';

const require = createRequire(import.meta.url), H = require(path.join(WEB, 'handover.js')), Reg = require(path.join(WEB, 'families', 'registry.js'));
const JOB = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'docs', 'jobs', 'binomial-chisq');
const SCIPY = JSON.parse(fs.readFileSync(path.join(JOB, 'fam-binomial-refs.json'), 'utf8')).sets, TOL = 1e-9;
const plain = v => JSON.parse(JSON.stringify(v));
const texts = n => { const o = []; (function w(x) { if (!x) return; if (typeof x === 'string') { o.push(x); return; } if (x.attrs && x.attrs.text !== undefined) o.push(String(x.attrs.text)); for (const k of x.kids || []) w(k); })(n); return o; };
const find = (n, f, out = []) => { if (n && typeof n === 'object') { if (f(n)) out.push(n); (n.kids || []).forEach(k => find(k, f, out)); } return out; };
const near = (a, b, what) => assert.ok(Math.abs(a - b) <= TOL, what + ': ' + a + ' against SciPy ' + b);
const set = id => SETS.find(s => s.id === id), ref = id => SCIPY.find(s => s.id === id);
const pc = v => (v * 100).toFixed(1);
const LABELS = { cols: [{ role: 'id' }, { role: 'measure' }], sheet: { layout: 'long' } }, NO_ID = { cols: [{ role: 'measure' }], sheet: { layout: 'long' } };
/* k yes and n - k no, then the blanks: one silkworm a row */
const colsOf = (s, name = 'Cocooned') => { const cells = [...Array(s.k).fill('yes'), ...Array(s.n - s.k).fill('no'), ...Array(s.blank || 0).fill('')];
  return [{ name: 'Larva', cells: cells.map((_, i) => 'L' + (i + 1)) }, { name, cells }]; };
const choice = parts => ({ id: 'binomial', name: 'The exact binomial test against the expected share', k: 2, factors: 'one', expectedParts: parts });

/* the Result page of one set, as result.js run writes p.result */
async function page(s, over = {}) {
  const A = await load(), ctx = context(), cs0 = over.cols || colsOf(s), cs = over.noId ? cs0.slice(1) : cs0, name = cs[cs.length - 1].name;
  ctx.TallyPlan.subj = () => ({ one: 'larva', many: 'larvae' });
  const b = H.build({ cols: cs, labels: over.noId ? NO_ID : LABELS, chosen: choice(s.parts), options: { order: [name], measure: name } });
  assert.equal(b.ok, true, JSON.stringify(b).slice(0, 200));
  const r = await ctx.TallyEngineAdapter.run(A, b);
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 200));
  const result = plain({ ok: true, at: '2026-11-30T10:00:00.000Z', dataSha: 'ab'.repeat(32), planSha: null,
    data: { measure: name, unit: '', unitShort: '', measureCol: name, groupCol: '', order: [name], decimals: 0, entered: cs[cs.length - 1].cells.length, out: [], died: [], groups: r.input.groups, others: [], holder: '' },
    planned: { id: 'binomial', test: 'binomial', alpha: 0.05, pairs: 1, control: '' }, primary: r.primary, robustness: r.robustness, means: r.means, handover: { unit: r.unit, left: r.left, notes: r.notes, warnings: r.warnings } });
  const p = { id: 'p', title: 'Cocoons', plan: { answers: { share: over.share === undefined ? 'no' : over.share, flow: { rows: {}, choice: choice(s.parts) } }, sealed: null }, result, runs: [] };
  const host = { replaceChildren(...n) { this.kids = n; } };
  ctx.TallyResult.render(host, { project: p, save() {} });
  return { b, r, pr: r.primary.result, tree: plain(host.kids), ctx, p, host };
}
const sentence = tree => texts(find({ kids: tree }, n => n.attrs && n.attrs.class === 'rtext')[0].kids[0]).join('');
const allText = tree => texts({ kids: tree }).join(' | ');

test('the exact binomial test is the share family\'s, input one column, with report words; since 2b the chi-square goodness of fit is the same family', () => {
  assert.equal(Reg.of('binomial').id, 'share'); assert.deepEqual(plain(Reg.test('binomial')), { input: { kind: 'one' }, extra: [], report: true });
  assert.equal(Reg.of('chisqgof').id, 'share');   /* stage 2b registers it (job binomial-chisq; was null in 2a) */
  const F = Reg.of('binomial');
  assert.deepEqual(F.named('binomial'), ['The exact binomial test against the expected share']); assert.equal(F.perUnit('binomial'), 1);
  assert.deepEqual(F.buildOptions({ plan: { answers: { flow: { choice: choice([3, 1]) } } } }), { value: 0.75 });
  assert.deepEqual(F.buildOptions({ plan: { answers: { flow: { choice: choice([9, 3, 3]) } } } }), {});
  assert.throws(() => Reg.register({ id: 'x', tests: { xx: { input: { kind: 'one' } } }, fits() {}, runs() {}, view() {}, details() {}, buildOptions: 'no' }), /family_buildOptions_not_a_function/);
});

test('the engine against SciPy, to 1e-9, on every set, from the datasheet through the hand-over: central and minimum-likelihood P, Clopper-Pearson, Wilson, smallest P', async () => {
  for (const s of SETS) {
    const { pr, b } = await page(s), R0 = ref(s.id);
    assert.deepEqual(plain(b.input), { successes: s.k, trials: s.n }, s.id); assert.equal(b.unit.leftMissing || 0, s.blank || 0, s.id + ' blank answers left out');
    near(pr.effect.expected, R0.p0, s.id + ' p0'); near(pr.test.p, R0.pCentral, s.id + ' central P'); near(pr.test.pMinlike, R0.pMinlike, s.id + ' minimum-likelihood P');
    for (const i of [0, 1]) { near(pr.proportion.ci[i], R0.clopperPearson[i], s.id + ' Clopper-Pearson'); near(pr.proportion.wilson.ci[i], R0.wilson[i], s.id + ' Wilson'); }
    near(pr.proportion.estimate, R0.estimate, s.id + ' share'); near(pr.checks[0].value, R0.smallestP, s.id + ' smallest P');
  }
  /* the set where the two P values part (Fay 2010): the headline is the central one, which agrees with the interval */
  const z = ref('zero'); assert.ok(z.pMinlike < 0.05 && z.pCentral > 0.05 && z.clopperPearson[1] > z.p0);
});

test('the typed share: qflow keeps its parts, the plan runs the test only with two parts, the hand-over gives parts[0] / sum and the plan\'s value wins', async () => {
  const src = fs.readFileSync(path.join(WEB, 'qflow.js'), 'utf8'), m = /\r?\n {2}const chosen = ch => [\s\S]*?\r?\n {2}\}\);\r?\n/.exec(src);
  const chosen = vm.runInNewContext('(function () {' + m[0] + ' return chosen; })()', { String, Object, Array, Number });
  assert.deepEqual(plain(chosen({ id: 'binomial', parts: [3, 1] }).expectedParts), [3, 1]);
  assert.equal(chosen({ id: 'binomial' }).expectedParts, null); assert.equal(chosen({ id: 'binomial', parts: [3, 0] }).expectedParts, null); assert.equal(chosen({ id: 'binomial', parts: [3, NaN] }).expectedParts, null);
  const F = Reg.of('binomial');
  assert.equal(F.plans(choice([3, 1])), true); assert.equal(F.plans(choice([9, 3, 3, 1])), false); assert.equal(F.plans(choice(null)), false); assert.equal(F.plans(Object.assign(choice([3, 1]), { summary: 'mean' })), false);
  const cs = colsOf(set('ratio31'));
  const b = H.build({ cols: cs, labels: LABELS, chosen: choice([3, 1]), options: { measure: 'Cocooned' } });
  assert.equal(b.ok, true); assert.deepEqual(plain(b.options), { p0: 0.75 }); assert.deepEqual(plain(b.notes.find(n => n.code === 'expected_share_parts').value), [3, 1]);
  const b2 = H.build({ cols: cs, labels: LABELS, chosen: choice([3, 1]), options: { measure: 'Cocooned', value: 0.5 } });
  assert.deepEqual(plain(b2.options), { p0: 0.5 }); assert.equal(b2.notes.some(n => n.code === 'expected_share_parts'), false, 'parts that are not the engine\'s share are not named');
  /* a yes or no needs two parts: three, or none, is refused */
  for (const ps of [[9, 3, 3], null]) { const no = H.build({ cols: cs, labels: LABELS, chosen: choice(ps), options: { measure: 'Cocooned' } }); assert.equal(no.ok, false); assert.equal(no.reason, 'option_missing'); }
  /* the engine's record is the plan's (plannedAs) */
  const { pr } = await page(set('ratio31'));
  assert.equal(F.plannedAs({ alpha: 0.05 }, pr), true); assert.equal(F.plannedAs({ alpha: 0.01 }, pr), false);
  assert.equal(F.plannedAs({ alpha: 0.05 }, Object.assign({}, pr, { test: Object.assign({}, pr.test, { method: 'exact_minlike' }) })), false);
});

test('the Result page: the sentence, the table and the checks, every number the engine\'s (SciPy\'s) at the digits shown', async () => {
  const s = set('ratio31'), R0 = ref('ratio31'), { tree } = await page(s);
  assert.equal(sentence(tree), `The proportion of larvae classed as Cocooned did not differ significantly from the expected 75% (3 to 1) (58/80 larvae, ${pc(R0.estimate)}%, 95% CI ${pc(R0.clopperPearson[0])}% to ${pc(R0.clopperPearson[1])}%; P = 0.69).`);   /* plain words (6 Dec 2026): the test named in All the details */
  const all = allText(tree);
  assert.match(all, /Cocooned \| Count \| Share \(%\) \| Expected \(%\) \| Yes \| 58 \| 72\.5 \| 75\.0 \| No \| 22 \| 27\.5 \| 25\.0/);
  assert.match(all, /Independence: \|  each larva counted once, so each count is one independent larva\./);
  assert.match(all, /Counts: \|  no minimum needed for an exact test\./);
  assert.doesNotMatch(all, /Smallest possible P/);
  assert.match(all, /Figure 1\. +\| Share of larvae with a yes for cocooned \(%; n = 80 larvae\)\. The point is the share and the bars its 95% CI; the dashed line is the expected share, 75% \(3 to 1\)\./);
  /* the sentence says which way, when P is below the level */
  const e = await page(set('even')); assert.match(sentence(e.tree), /^The proportion of larvae classed as Cocooned was higher than the expected 50% \(1 to 1\) \(16\/20 larvae, 80\.0%, 95% CI 56\.3% to 94\.3%; P = 0\.012\)\.$/);
  const sm = await page(set('small')); assert.match(sentence(sm.tree), /^The proportion of larvae classed as Cocooned was lower than the expected 75% \(3 to 1\) \(1\/5 larvae, 20\.0%/);
  /* too few to reach 0.05: said, with the n */
  const c = await page(set('cannot')); assert.match(allText(c.tree), /Smallest possible P: \|  with 4 larvae, no result could reach P below 0\.05\./);
  /* the exact middle: P = 1, nothing different */
  const mt = await page(set('midtie')); assert.match(sentence(mt.tree), /did not differ significantly from the expected 50% \(1 to 1\) \(10\/20 larvae, 50\.0%, .*P = 1\.0+\)\.$/);
  const z = await page(set('zero')); assert.match(sentence(z.tree), /did not differ significantly from the expected 25% \(1 to 3\) \(0\/12 larvae, 0\.0%, 95% CI 0\.0% to 26\.5%/);
});

test('All the details: the counts, the blank answer left out and not counted as zero, both P values named, Wilson, the difference in percentage points', async () => {
  const s = set('blank'), R0 = ref('blank'), { ctx, p, host } = await page(s);
  find(host.kids[0], n => n.tag === 'button' && n.handlers && /details/i.test(texts(n).join(''))).forEach(n => n.handlers.onclick && n.handlers.onclick());
  const all = texts({ kids: plain(host.kids) }).join(' | ');
  assert.match(all, /Entered \| 81 larvae .*Analysed \| 80 larvae .*Yes \| 58 \| No \| 22 \| No answer \| 1 left out, not counted as zero/);
  assert.match(all, /P value \| 0\.69 \| P value \(minimum-likelihood method\) \| 0\.61/);
  assert.match(all, /Expected share \| yes 3, no 1 \(75%\)/);
  assert.match(all, new RegExp(`Difference from the expected share \\(percentage points\\) \\| -2\\.5, 95% CI ${pc(R0.clopperPearson[0] - 0.75).replace('-', '\\-')} to ${pc(R0.clopperPearson[1] - 0.75)}`));
  assert.match(all, new RegExp(`Wilson 95% CI of the share \\(%\\) \\| ${pc(R0.wilson[0])} to ${pc(R0.wilson[1])}`));
  assert.match(all, /Method \| Central P \(twice the smaller one-sided P\); Clopper-Pearson interval/);
  void ctx; void p;
});

test('the pages before the run: the expected share from the plan; one larva entered twice stops the run', async () => {
  const s = set('ratio31'), ctx = context();
  const setup = cs => {
    const t = { rows: cs[0].cells.length, cols: cs.map(c => ({ name: c.name, cells: c.cells })), meta: {} };
    ctx.TallyPlan.subj = () => ({ one: 'larva', many: 'larvae' }); ctx.TallyPlan.unitShort = () => '';
    ctx.TallyApp.table = () => t;
    ctx.TallySheet = { mark: () => null, header: (tt, j) => [tt.cols[j].name, '', '', ''], decimals: () => 0 };
    ctx.TallyHandover = Object.assign({}, H, { forSheet: () => LABELS });
    const an = { id: 'binomial', canRun: true, k: 2, test: 'Exact binomial test against the expected share, two-sided', alpha: 0.05, pairs: 1, control: '', robustness: [], lines: [] };
    ctx.TallyPlan.analysis = () => an; ctx.TallyPlan.groupsOf = () => [];
    const p = { id: 'p', title: 'T', plan: { answers: { measure: 'Cocooned', flow: { rows: {}, choice: choice([3, 1]) } }, sealed: null }, runs: [], result: null };
    const host = { replaceChildren(...n) { this.kids = n; } };
    ctx.TallyResult.render(host, { project: p, save() {} });
    return { host, p };
  };
  const { host } = setup(colsOf(Object.assign({}, s, { blank: 1 })));
  assert.match(texts(host.kids[0]).join(' | '), /Column \| Answers \| Expected share \| Left out or died \| Cocooned \| 80 \| yes 3, no 1 \(75%\) \| 1 without an answer \| Compare with an expected share/);
  find(host.kids[0], n => n.tag === 'button' && n.handlers && n.attrs.class === 'acard')[0].handlers.onclick();
  assert.deepEqual(find(host.kids[0], n => n.tag === 'li').map(n => [n.attrs.class, texts(n).join('')]),
    [['', 'One answer per larva'], ['', 'At least one answer'], ['', 'Answers yes or no'], ['', 'Expected share set in your plan']]);
  /* L1 twice: the check fails and Run test is not offered */
  const cs = colsOf(s); cs[0].cells[1] = 'L1';
  const twice = setup(cs).host;   /* the page stays on the chosen test: its conditions are shown at once */
  assert.equal(find(twice.kids[0], n => n.tag === 'button' && /Run test/.test(texts(n).join('')) && n.attrs.disabled === true).length, 1, 'Run test is shown, not usable');
  const li = find(twice.kids[0], n => n.tag === 'li').map(n => [n.attrs.class, texts(n).join('')]);
  assert.notEqual(li[0][0], '', 'one larva twice fails the check: ' + JSON.stringify(li[0]));
  assert.equal(find(twice.kids[0], n => n.tag === 'button' && /Run test/.test(texts(n).join('')) && !n.attrs.disabled).length, 0, 'no Run test');
});

test('names and file text reach the page as text, never as HTML; the figure escapes them', async () => {
  const evil = '<img src=x onerror=alert(1)>', { tree } = await page(set('ratio31'), { cols: colsOf(set('ratio31'), evil) });
  assert.equal(find({ kids: tree }, n => n.attrs && (n.attrs.html !== undefined || n.attrs.innerHTML !== undefined)).length, 0);
  assert.ok(sentence(tree).startsWith('The proportion of larvae classed as ' + evil + ' did not differ significantly'));
  const svg = find({ kids: tree }, n => n.attrs && n.attrs.svg !== undefined).map(n => n.attrs.svg).join('');
  assert.ok(svg.includes('&lt;img') && !svg.includes('<img'), 'escaped in the figure');
  const src = fs.readFileSync(path.join(WEB, 'families', 'share.js'), 'utf8');
  assert.doesNotMatch(src.replace(/^\s*\/\/.*$/gm, ''), /innerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/);
});

/* ---------------- the report ---------------- */
async function report(s, over = {}) {
  const A = await load(), ctx = reportContext(WEB), cs = over.noId ? colsOf(s).slice(1) : colsOf(s), t = { rows: cs[0].cells.length, cols: cs.map(c => ({ name: c.name, cells: c.cells })), meta: { cols: (over.noId ? [] : [{ holds: 'Animal code' }]).concat([{ holds: 'Measurement' }]), marks: {} } };
  ctx.TallyHandover = Object.assign({}, ctx.TallyHandover, { forSheet: () => (over.noId ? NO_ID : LABELS) });
  const p = { id: 'p', name: 'Cocoons', title: 'Cocoons', plan: { answers: { org: 'silkworm', share: over.share === undefined ? 'no' : over.share, flow: { rows: {}, choice: choice(s.parts) } }, sealed: over.sealed || null },
    result: { ok: true, at: '2026-11-30T10:00:00.000Z', planned: { id: 'binomial' }, primary: { test: 'binomial', result: { ok: true } } } };
  ctx.TallyPlan = { subj: () => ({ one: 'larva', many: 'larvae' }) };
  const c = await ctx.TallyReport.compute(t, p, A, ctx.TallyEngineAdapter, ctx.TallySheet);
  assert.equal(c.reason, undefined, String(c.reason));
  const W = ctx.TallyReportWriter, d = { inputs: c, report: W.report(c.plan, c.results, c.data), si: W.si(c.plan, c.results, c.data) };
  return { ctx, c, W, d, p, text: W.text(d.report), si: W.text(d.si) };
}

test('the report and the supplementary information: the sentence, the Test row, the checks, the blank answer counted, the Word file with Figure 1', async () => {
  const R0 = ref('blank'), { text, si, ctx, d, p, W, c } = await report(set('blank'));
  assert.match(text, new RegExp(`The proportion of larvae classed as [Cc]ocooned did not differ significantly from the expected 75% \\(3 to 1\\) \\(58/80 larvae, 72\\.5%, 95% CI ${pc(R0.clopperPearson[0])}% to ${pc(R0.clopperPearson[1])}%; exact binomial test, P = 0\\.69\\). Eighty answers were analysed; 1 larva was left out because the answer was missing\\.`));
  assert.match(text, /Cocooned \| Count \| Share \(%\) \| Expected \(%\)|Cocooned\s+Count\s+Share \(%\)\s+Expected \(%\)/);
  /* no plan sealed: the share is not said to be set before the data (fix round, 30 Nov 2026: was ", set before the data.") */
  assert.match(si, /The share with a yes was compared with the expected share of 75% \(3 to 1\) using an exact binomial test \(two-sided\)/); assert.doesNotMatch(text + si, /set before the data/);
  assert.match(si, /Independence\W+Each larva was kept alone and counted once, so each count is one independent larva/);
  assert.match(si, /No minimum count is needed for an exact test/);
  assert.match(si, /Difference from the expected share \(percentage points\)\W+-2\.5, 95% CI/);
  assert.doesNotMatch(text + si, /undefined|NaN|\{[a-z]+\}/);
  assert.match(text, /Figure 1\.\s*Share of larvae with a yes for cocooned \(%; n = 80 larvae\)\. The point is the share and the bars its 95% CI; the dashed line is the expected share, 75% \(3 to 1\)\./);
  const fig = ctx.TallyReport.figure1(d, 183); assert.equal(fig.ok, true); assert.match(fig.svg, /stroke-dasharray/);
  const blocks = await ctx.TallyReport.wordBlocks(d, 'report', p);
  assert.ok(blocks.some(b => b.kind === 'figure') && blocks.some(b => b.kind === 'title'));
  const st = W.arriveState(c.plan, c.results, c.data); assert.equal(st.A.groups, undefined);
  /* ARRIVE 7b: the checks this test has (independence, counts), never an empty Normality row */
  const b7 = W.arrive(c.plan, c.results, c.data).find(r => r.id === '7b');
  assert.match(b7.text, /^Independence: Each larva was kept alone and counted once.*\. Counts: No minimum count is needed for an exact test\.$|^Each larva was kept alone and counted once.*\. No minimum count is needed for an exact test\.$/);
});

/* Science review of 30 Nov 2026: the page claimed "each larva counted once, so each count is one independent larva" whatever the sheet
   held. The claim is made only when it was checked: the larvae kept alone (housing answer) and a unit-code column with unique codes.
   Otherwise the advisory sentence (research decision 5, Lazic 2010), the same on the page, in the checks of the report, in Methods and ARRIVE 7b. */
const CLAIM = /counted once, so (each count is one independent larva|the unit of analysis is the larva)/i, ADVICE = /each count must be one independent larva\. Repeated counts of the same larva are not independent: count each larva once, or use a method that allows for larva/i;
test('independence: claimed only when checked (kept alone and unique larva codes), else the advisory sentence everywhere', async () => {
  const s = { id: 'nine', k: 7, n: 9, parts: [1, 1] };
  for (const [what, over] of [['no unit-code column', { noId: true }], ['housing not known', { share: 'unknown' }], ['housing not entered', { share: '' }]]) {
    const { tree, r } = await page(s, over), all = allText(tree);
    if (over.noId) assert.equal(r.unit.column, null, 'no unit-code column');
    assert.doesNotMatch(all, CLAIM, what + ': no claim on the page'); assert.match(all, ADVICE, what + ': the advice on the page');
    const { text, si, W, c } = await report(s, over), b7 = W.arrive(c.plan, c.results, c.data).find(q => q.id === '7b');
    assert.doesNotMatch(text + si + b7.text, CLAIM, what + ': no claim in the report'); assert.match(si, ADVICE, what + ': checks'); assert.match(text, ADVICE, what + ': Methods'); assert.match(b7.text, ADVICE, what + ': ARRIVE 7b');
  }
  /* checked: the claim, on the page and in the report */
  const ok = await page(s); assert.match(allText(ok.tree), CLAIM); assert.doesNotMatch(allText(ok.tree), ADVICE);
  const rp = await report(s); assert.match(rp.si, CLAIM); assert.doesNotMatch(rp.text + rp.si, ADVICE);
});

test('one unit: "0 of 1 larva", never "1 larvae"', async () => {
  const s = { id: 'one', k: 0, n: 1, parts: [1, 1] }, { tree } = await page(s), all = allText(tree);
  assert.match(sentence(tree), /\(0\/1 larva, 0\.0%/); assert.doesNotMatch(all, /\b1 larvae/);
  /* the family's own words (the writer's shared "Missing values" row and Table S1 title are not this family's) */
  const { text, si } = await report(s); assert.match(text, /0\/1 larva, 0\.0%/); assert.match(si, /each of 1 larva\./);
  assert.doesNotMatch(text + si, /\b(of|n =|with|All) 1 larvae/);
});

/* fix round (30 Nov 2026, both reviewers): "set before the data" only when the plan was sealed before any data with this share */
test('the report says the share was set before the data only when the plan was sealed before any data with the same parts', async () => {
  const sealedWith = (ps, entered = 0) => ({ record: { kind: 'tally-plan', answers: { flow: { choice: { id: 'binomial', expectedParts: ps } } }, dataEntered: entered, sealedAt: '2026-11-29T10:00:00.000Z' }, sha256: 'cd'.repeat(32), at: '2026-11-29T10:00:00.000Z' });
  const yes = await report(set('ratio31'), { sealed: sealedWith([3, 1]) });
  assert.match(yes.si, /expected share of 75% \(3 to 1\), set before the data, using an exact binomial test \(two-sided\)/); assert.match(yes.text, /compared with the expected share of 75% \(3 to 1\), set before the data\./);
  for (const [what, over] of [['not sealed', {}], ['sealed after data were entered', { sealed: sealedWith([3, 1], 80) }], ['sealed with another share', { sealed: sealedWith([1, 1]) }]]) {
    const r = await report(set('ratio31'), over); assert.doesNotMatch(r.text + r.si, /set before the data/, what);
  }
});

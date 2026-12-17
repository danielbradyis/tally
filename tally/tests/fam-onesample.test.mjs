// The one-sample family (job fam-2, 29 Nov 2026; source/web/families/onesample.js): the one-sample t-test, the one-sample t-test on
// log values and the Wilcoxon signed-rank test against a value, on the Result page, in All the details and in the report (screen and
// Word), checked number by number against R on five data sets (tests/fam-onesample.R writes tests/refs-fam-onesample.json; one set has a
// missing value, left out whole and counted; one has ties and values equal to the reference value; one is too small for a 95% exact
// interval); the reference value from the questions (qflow.js chosen.fixed) through the plan and the hand-over; the pages before the run;
// file text reaching the page as text.
// Run: node --test tests/fam-onesample.test.mjs
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { load } from '../engine/results/index.mjs';
import { context, reportContext, WEB } from './result-registry-render.mjs';

const require = createRequire(import.meta.url), H = require(path.join(WEB, 'handover.js')), Reg = require(path.join(WEB, 'families', 'registry.js'));
const REF = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'refs-fam-onesample.json'), 'utf8'));
const NB = '\u00a0', IDS = ['onesample', 'logonesample', 'wilcoxon1'], TOL = 1e-6;
const plain = v => JSON.parse(JSON.stringify(v));
const texts = n => { const o = []; (function w(x) { if (!x) return; if (typeof x === 'string') { o.push(x); return; } if (x.attrs && x.attrs.text !== undefined) o.push(String(x.attrs.text)); for (const k of x.kids || []) w(k); })(n); return o; };
const find = (n, f, out = []) => { if (n && typeof n === 'object') { if (f(n)) out.push(n); (n.kids || []).forEach(k => find(k, f, out)); } return out; };
const near = (a, b, what) => assert.ok(Math.abs(a - b) <= TOL, what + ': ' + a + ' against R ' + b);
/* the page's digits: a number that is not zero is never shown as 0.0 (trial-gaps c, 5 Dec 2026): 2 significant figures then */
const f = (v, d) => v.toFixed(v !== 0 && Math.abs(v) < 0.5 * Math.pow(10, -d) ? Math.min(12, Math.max(d, 1 - Math.floor(Math.log10(Math.abs(v))))) : d);
const fw = (v, d) => f(v, d).replace('-', '−');
const decOf = cells => Math.max(0, ...cells.map(v => (/\.(\d+)$/.exec(v) || ['', ''])[1].length));
const unitOf = name => (/\(([^)]*)\)\s*$/.exec(name) || ['', ''])[1];
const bare = name => name.replace(/\s*\([^)]*\)\s*$/, '');
const LABELS = { cols: [{ role: 'id' }, { role: 'measure' }], sheet: { layout: 'long' } };
const colsOf = s => [{ name: 'Mouse', cells: s.cells.map((_, i) => 'M' + (i + 1)) }, { name: s.name, cells: s.cells.slice() }];
const choice = (id, fixed) => ({ id, name: id === 'wilcoxon1' ? 'the Wilcoxon signed-rank test against the fixed value' : 'the one-sample t test against the fixed value', k: 1, factors: 'one', fixed });

/* the Result page of one test on one set, as result.js run writes p.result */
async function page(id, s, over = {}) {
  const A = await load(), ctx = context(), cs = over.cols || colsOf(s), name = cs[1].name;
  ctx.TallyPlan.subj = () => ({ one: 'mouse', many: 'mice' });
  const b = H.build({ cols: cs, labels: LABELS, chosen: choice(id, s.ref), options: { order: [name], measure: name } });
  assert.equal(b.ok, true, JSON.stringify(b).slice(0, 200));
  const r = await ctx.TallyEngineAdapter.run(A, b);
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 200));
  const u = unitOf(name), result = plain({ ok: true, at: '2026-11-29T10:00:00.000Z', dataSha: 'ab'.repeat(32), planSha: null,
    data: { measure: bare(name), unit: u, unitShort: u, measureCol: name, groupCol: '', order: [name], decimals: decOf(s.cells), entered: s.cells.length, out: [], died: [], groups: r.input.groups, others: [], holder: '' },
    planned: { id, test: id, alpha: 0.05, pairs: 1, control: '' }, primary: r.primary, robustness: r.robustness, means: r.means, handover: { unit: r.unit, left: r.left, notes: r.notes, warnings: r.warnings } });
  const p = { id: 'p', title: 'One column', plan: { answers: {}, sealed: null }, result, runs: [] };
  const host = { replaceChildren(...n) { this.kids = n; } };
  ctx.TallyResult.render(host, { project: p, save() {} });
  return { b, r, pr: r.primary.result, tree: plain(host.kids), ctx };
}
const sentence = tree => texts(find({ kids: tree }, n => n.attrs && n.attrs.class === 'rtext')[0].kids[0]).join('');
/* the engine's shown P is a correct rounding of R's P */
const pShown = (shown, p) => { const d = (String(shown).split('.')[1] || '').length; assert.ok(Math.abs(Number(shown) - p) <= 0.5 * 10 ** -d + 1e-12, shown + ' rounds ' + p); return shown; };

test('the three tests are one family of one-sample input, with report words, the chooser names they run as chosen, one value per unit', () => {
  for (const id of IDS) { assert.equal(Reg.of(id).id, 'onesample'); assert.deepEqual(plain(Reg.test(id).input), { kind: 'one' }); assert.equal(Reg.test(id).report, true); assert.deepEqual(plain(Reg.test(id).extra), []); }
  const F = Reg.of('onesample');
  assert.deepEqual([F.named('onesample'), F.named('wilcoxon1'), F.named('logonesample')], [['the one-sample t test against the fixed value'], ['the Wilcoxon signed-rank test against the fixed value'], []]);
  assert.equal(F.perUnit('onesample'), 1);
  assert.throws(() => Reg.register({ id: 'x', tests: { xx: { input: { kind: 'one' } } }, fits() {}, runs() {}, view() {}, details() {}, named: 'no' }), /family_named_not_a_function/);
});

test('the engine against R, to 1e-6, on every set: means, SDs, differences, ratios, intervals, t, df, V, P, Hedges g, Hodges-Lehmann', async () => {
  for (const s of REF.sets) {
    for (const id of IDS) {
      const { pr, b } = await page(id, s), R0 = s[id], g = pr.groups[0];
      assert.equal(b.input.values.length, s.cells.length - s.missing, s.id); assert.equal(b.unit.leftMissing || 0, s.missing, s.id + ' units left out for a missing value');
      assert.equal(pr.effect.fixedValue, s.ref);
      if (id === 'wilcoxon1') {
        assert.equal(pr.test.n, R0.n); assert.equal(pr.test.zeros, R0.zeros); near(pr.test.value, R0.V, s.id + ' V'); near(pr.test.p, R0.p, s.id + ' P'); near(g.median, R0.median, s.id + ' median');
        near(pr.effect.estimate, R0.estimate, s.id + ' HL'); near(pr.effect.ci[0], R0.ci[0], s.id + ' HL lo'); near(pr.effect.ci[1], R0.ci[1], s.id + ' HL hi'); near(pr.effect.achievedLevel, R0.achieved, s.id + ' level');
        assert.equal(/exact$/.test(pr.effect.method), R0.method === 'exact', s.id + ' interval method');
        for (const k of [0, 1]) assert.ok(Math.abs(pr.effect.ci[k] - R0.rCi[k]) < 2e-4, s.id + ' against R wilcox.test uniroot limits');
      } else {
        const log = id === 'logonesample';
        near(pr.test.value, R0.t, s.id + ' t'); assert.equal(pr.test.df, R0.df); near(pr.test.p, R0.p, s.id + ' P');
        near(pr.effect.estimate, log ? R0.ratio : R0.estimate, s.id + ' estimate'); near(pr.effect.ci[0], log ? R0.ratioCi[0] : R0.ci[0], s.id + ' lo'); near(pr.effect.ci[1], log ? R0.ratioCi[1] : R0.ci[1], s.id + ' hi');
        near(pr.standardised.estimate, R0.g, s.id + ' g'); near(pr.standardised.ci[0], R0.gci[0], s.id + ' g lo'); near(pr.standardised.ci[1], R0.gci[1], s.id + ' g hi');
        if (log) near(g.geometricMean, R0.geometricMean, s.id + ' geometric mean'); else { near(g.mean, R0.mean, s.id + ' mean'); near(g.sd, R0.sd, s.id + ' sd'); }
      }
    }
  }
});

test('the Result page: every number in the sentence, the table and All the details is R\'s, at the digits shown', async () => {
  for (const s of REF.sets) {
    const u = unitOf(s.name), ut = u ? NB + u : '', dd = Math.min(3, Math.max(1, decOf(s.cells))), ref = String(s.ref) + ut, M = bare(s.name);
    for (const id of IDS) {
      const { pr, tree } = await page(id, s), R0 = s[id], said = sentence(tree), t = pr.test, sig = R0.p < 0.05;
      const det = texts(find({ kids: tree }, n => n.attrs && n.attrs.class === 'dgrid')[0]);
      /* below 0.001 "P < 0.001 (exact)", below 0.0001 in powers of ten (job figure-words, 6 Dec 2026; Daniel 5 Dec 2026: "you can give the < 0.001 in the main and the actual number in brackets") */
      const shownP = pShown(t.shown, R0.p), sci_ = v => v.toExponential(1).replace(/^(\d\.\d)e-(\d+)$/, (m, a, b) => a + NB + '×' + NB + '10⁻' + b.replace(/\d/g, c => '⁰¹²³⁴⁵⁶⁷⁸⁹'[c]));
      const P = R0.p < 0.001 ? 'P' + NB + '<' + NB + '0.001 (' + (Number(shownP) < 1e-4 ? sci_(Number(shownP)) : shownP) + ')' : 'P' + NB + '=' + NB + shownP, Pin = P.replace(/ \((.*)\)$/, '');
      if (id === 'onesample') {
        const lead = !sig ? M + ' did not differ significantly from the reference value of ' + ref : R0.estimate > 0 ? M + ' was higher than the reference value of ' + ref : M + ' was lower than the reference value of ' + ref;
        /* plain words (job plain-words, 6 Dec 2026): the difference, its CI and P; the mean in the table, t and Hedges' g in All the details */
        assert.equal(said, lead + ' (mean difference from ' + ref + ': ' + fw(R0.estimate, dd) + ut + ', 95% CI ' + fw(R0.ci[0], dd) + ' to ' + fw(R0.ci[1], dd) + ut + '; ' + Pin + ').', s.id);
        assert.deepEqual(find({ kids: tree }, n => n.attrs && n.attrs.class === 'rtext')[0].kids.slice(1, 2).flatMap(n => find(n, x => x.tag === 'td')).map(x => texts(x).join('')), [M, String(R0.n), f(R0.mean, dd), f(R0.sd, dd)]);
        assert.ok(det.includes(f(R0.mean + s.ref - s.ref, dd)) && det.includes(f(R0.ci[0] + s.ref, dd) + ' to ' + f(R0.ci[1] + s.ref, dd)), s.id + ' 95% CI of the mean');
        assert.ok(det.includes(f(R0.estimate, dd) + ', 95% CI ' + f(R0.ci[0], dd) + ' to ' + f(R0.ci[1], dd)) && det.includes('t(' + R0.df + ') = ' + f(R0.t, 2)) && det.includes(f(R0.g, 2) + ', 95% CI ' + f(R0.gci[0], 2) + ' to ' + f(R0.gci[1], 2)), s.id + ' details');
      } else if (id === 'logonesample') {
        const lead = !sig ? M + ' did not differ significantly from the reference value of ' + ref : R0.ratio > 1 ? M + ' was higher than the reference value of ' + ref : M + ' was lower than the reference value of ' + ref;
        assert.equal(said, lead + ' (ratio to ' + ref + ': ' + fw(R0.ratio, 2) + ', 95% CI ' + fw(R0.ratioCi[0], 2) + ' to ' + fw(R0.ratioCi[1], 2) + '; ' + Pin + ').', s.id);
        assert.ok(det.includes(f(R0.geometricMean, dd)) && det.includes('t(' + R0.df + ') = ' + f(R0.t, 2)) && det.includes(f(R0.g, 2) + ', 95% CI ' + f(R0.gci[0], 2) + ' to ' + f(R0.gci[1], 2)), s.id + ' log details');
        assert.ok(det.includes(f(R0.ratioCi[0] * s.ref, dd) + ' to ' + f(R0.ratioCi[1] * s.ref, dd)) && det.includes(f(R0.ratio, 2) + ', 95% CI ' + f(R0.ratioCi[0], 2) + ' to ' + f(R0.ratioCi[1], 2)), s.id + ' details');
      } else {
        const way = R0.V - R0.n * (R0.n + 1) / 4, lead = !sig ? M + ' did not differ significantly from the reference value of ' + ref : way > 0 ? M + ' was higher than the reference value of ' + ref : M + ' was lower than the reference value of ' + ref;
        const V = Number.isInteger(R0.V) ? String(R0.V) : R0.V.toFixed(1), short = R0.achieved < 0.95 - 1e-9;
        assert.equal(said, lead + ' (typical difference from ' + ref + ', Hodges-Lehmann estimate: ' + fw(R0.estimate, dd) + ut + (short ? '; ' : ', 95% CI ' + fw(R0.ci[0], dd) + ' to ' + fw(R0.ci[1], dd) + ut + '; ') + Pin + ').', s.id);
        assert.ok(det.includes('V = ' + V) && det.includes('Hodges-Lehmann estimate (a pseudo-median)'), s.id + ' V in the details');
        assert.ok(det.includes(short ? f(R0.estimate, dd) + ', ' + String(Math.round(R0.achieved * 10000) / 100) + '% CI ' + f(R0.ci[0], dd) + ' to ' + f(R0.ci[1], dd) + '; 95% cannot be reached with ' + R0.n + ' values' : f(R0.estimate, dd) + ', 95% CI ' + f(R0.ci[0], dd) + ' to ' + f(R0.ci[1], dd)), s.id + ' details: ' + det.join('|'));
        assert.ok(det.includes(R0.zeros ? R0.zeros + ', left out of the ranks' : 'None'), s.id + ' values equal to the reference value');
        assert.ok(det.includes(R0.method === 'exact' ? 'Exact (achieved level ' + String(Math.round(R0.achieved * 10000) / 100) + '%)' : 'Normal approximation'), s.id + ' interval method');
      }
      assert.ok(det.includes('Reference value') && det.includes(ref), s.id + ' the reference value in the details');
      assert.ok(!/confirmed/i.test(texts({ kids: tree }).join(' ')));
    }
  }
});

test('a missing value: the unit is left out whole and counted on the page', async () => {
  const s = REF.sets.find(x => x.missing), { tree, b } = await page('onesample', s);
  assert.equal(b.unit.leftMissing, 1); assert.equal(b.unit.n, s.onesample.n);
  assert.deepEqual(find({ kids: tree }, n => n.attrs && n.attrs['data-missing']).map(n => n.attrs.text), ['1 mouse left out: a value is missing']);
  assert.ok(texts(find({ kids: tree }, n => n.attrs && n.attrs.class === 'dgrid')[0]).join('|').includes('Analysed|9 values'));
});

test('the checks: normality of the values (log values), the rank test\'s smallest possible P and ties', async () => {
  const lis = async (id, s) => find({ kids: (await page(id, s)).tree }, n => n.tag === 'li').map(n => texts(n).join(''));
  const w = REF.sets.find(x => x.id === 'weight'), sc = REF.sets.find(x => x.id === 'score');
  assert.deepEqual(await lis('onesample', w), ['Normality of the values: not checked: 12 or more values are needed to judge it, and there are 9.']);
  assert.deepEqual(await lis('logonesample', w), ['Normality of the log values: not checked: 12 or more values are needed to judge it, and there are 9.']);
  assert.match((await lis('onesample', sc))[0], /^Normality of the values: (consistent|not consistent) with a normal distribution \(Shapiro-Wilk W = 0\.\d\d, P\u00a0[=<]\u00a00\.\d+\)\.$/);
  assert.deepEqual(await lis('wilcoxon1', sc), ['Smallest possible P: 0.0039 with 9 values that differ from 4, so P below 0.05 could be reached.', 'Ties or values equal to the reference value: present, so the 95% CI is approximate.']);
});

test('the figure: the dots with the mean and its 95% CI (the median and quartiles for the rank test) and a dashed line at the reference value', async () => {
  const s = REF.sets[1];
  for (const id of IDS) {
    const { tree } = await page(id, s), fig = find({ kids: tree }, n => n.tag === 'figure')[0], [o, d] = JSON.parse(find(fig, n => n.attrs && n.attrs.svg)[0].attrs.svg.replace(/^<svg>|<\/svg>$/g, ''));
    assert.equal(o.graph, 'dots'); assert.deepEqual(o.refs, { value: { on: true, at: s.ref, label: 'Reference value', style: 'dashed' } }); assert.equal(o.average, id === 'wilcoxon1' ? 'median' : undefined);
    assert.deepEqual(d.groups[0].values, s.cells.filter(Boolean).map(Number)); assert.equal(d.yTitle, 'Glucose (mmol/L)');
    assert.equal(texts(fig.kids[1]).join(''), 'Figure 1. Glucose (mmol/L) of each mouse (n = 12 mice). Each dot is one mouse. Bracket: ' + (id === 'wilcoxon1' ? 'median and quartiles' : 'mean and 95% CI') + '. Dashed line: the reference value, 5.5\u00a0mmol/L.');
  }
});

test('the reference value comes from the questions: qflow keeps it, the plan runs the test only with it, the hand-over gives it to the engine', async () => {
  const src = fs.readFileSync(path.join(WEB, 'qflow.js'), 'utf8'), m = /\r?\n {2}const chosen = ch => [\s\S]*?\r?\n {2}\}\);\r?\n/.exec(src);
  const chosen = vm.runInNewContext('(function () {' + m[0] + ' return chosen; })()', { String, Object, Array });
  assert.equal(chosen({ id: 'onesample', fixed: 25 }).fixed, 25); assert.equal(chosen({ id: 'onesample' }).fixed, null); assert.equal(chosen({ id: 'onesample', fixed: NaN }).fixed, null);
  /* the plan (plan.js analysis): the chooser's own name for the test, the value set, nothing added */
  const ctx = vm.createContext({ console, UI: { el: () => ({}) }, TALLY_T: { tr: (t, v) => String(t).replace(/\{(\w+)\}/g, (q, k) => (v && k in v ? v[k] : q)), trn: (n, a, b, v) => (n === 1 ? a : b).replace(/\{(\w+)\}/g, (q, k) => (k === 'n' ? n : v && k in v ? v[k] : q)) }, TallyIcons: { svg: () => '' } });
  ctx.globalThis = ctx;
  for (const fl of ['families/registry.js', ...fs.readdirSync(path.join(WEB, 'families')).filter(x => x !== 'registry.js').map(x => 'families/' + x), 'plan.js']) vm.runInContext(fs.readFileSync(path.join(WEB, fl), 'utf8'), ctx, { filename: fl });
  ctx.TrialChoice = { TEST_NAMES: { onesample: 'One-sample t test', logonesample: 'One-sample t test on log values', wilcoxon1: 'Wilcoxon signed-rank test against a value' } };
  const an = c => ctx.TallyPlan.analysis({ flow: { rows: {}, choice: Object.assign({ k: 1, factors: 'one', summary: null, blocks: 0 }, c) }, groups: [] });
  const ok = an(choice('onesample', 25));
  assert.equal(ok.canRun, true); assert.equal(ok.test, 'One-sample t-test against the reference value, two-sided'); assert.deepEqual(plain(ok.lines), ['One-sample t-test against the reference value, two-sided', 'Significance level 0.05, one comparison', 'A value is left out only with a recorded reason']);
  assert.equal(an(choice('wilcoxon1', 4.5)).canRun, true);
  assert.equal(an({ id: 'logonesample', name: 'One-sample t test on log values', fixed: 1 }).canRun, true);
  assert.equal(an(choice('onesample', null)).canRun, false, 'no value: not run');
  assert.equal(an({ id: 'logonesample', name: 'One-sample t test on log values', fixed: 0 }).canRun, false, 'a log scale needs a value above zero');
  assert.equal(an(Object.assign(choice('onesample', 25), { name: 'One mean per cage, then the one-sample t test against the fixed value', summary: 'mean' })).canRun, false, 'holder means: not this test');
  assert.equal(an(Object.assign(choice('onesample', 25), { name: 'something else' })).canRun, false, 'another name: not run');
  /* the hand-over: the plan's option wins, else the questions' value; neither refuses */
  const s = REF.sets[1], cs = colsOf(s);
  assert.equal(H.build({ cols: cs, labels: LABELS, chosen: choice('onesample', 5.5), options: {} }).options.value, 5.5);
  assert.equal(H.build({ cols: cs, labels: LABELS, chosen: choice('onesample', 5.5), options: { value: 7 } }).options.value, 7);
  assert.deepEqual(plain(H.build({ cols: cs, labels: LABELS, chosen: { id: 'onesample', factors: 'one' }, options: {} })).reason, 'option_missing');
  /* the engine's record is the plan's (plannedAs) */
  const F = Reg.of('onesample'), pr = (await page('onesample', s)).pr;
  assert.equal(F.plannedAs({ alpha: 0.05 }, pr), true); assert.equal(F.plannedAs({ alpha: 0.01 }, pr), false); assert.equal(F.plannedAs({ alpha: 0.05 }, Object.assign({}, pr, { test: Object.assign({}, pr.test, { sided: 'one' }) })), false);
});

test('the pages before the run: the card, the data and the conditions, from the datasheet', async () => {
  const s = REF.sets[0], cs = colsOf(s), ctx = context(), t = { rows: cs[0].cells.length, cols: cs.map(c => ({ name: c.name, cells: c.cells })), meta: {} };
  ctx.TallyPlan.subj = () => ({ one: 'mouse', many: 'mice' }); ctx.TallyPlan.unitShort = u => (/\(([^)]+)\)/.exec(u || '') || ['', u || ''])[1];
  ctx.TallyApp.table = () => t;
  ctx.TallySheet = { mark: () => null, header: (tt, j) => { const n = tt.cols[j].name; return [bare(n), '', '', unitOf(n) ? '(' + unitOf(n) + ')' : '']; }, decimals: () => 1 };
  ctx.TallyHandover = Object.assign({}, H, { forSheet: () => LABELS });
  const an = { id: 'onesample', canRun: true, k: 1, test: 'One-sample t-test against the reference value, two-sided', alpha: 0.05, pairs: 1, control: '', robustness: [], lines: [] };
  ctx.TallyPlan.analysis = () => an; ctx.TallyPlan.groupsOf = () => [];
  const p = { id: 'p', title: 'T', plan: { answers: { measure: 'Body weight', flow: { rows: {}, choice: choice('onesample', 25) } }, sealed: null }, runs: [], result: null };
  const host = { replaceChildren(...n) { this.kids = n; } }, c = { project: p, save() {} };
  ctx.TallyResult.render(host, c);
  const all = texts(host.kids[0]).join(' | ');
  assert.match(all, /Your data \| Column \| Values \| Reference value \| Left out or died \| Body weight \(g\) \| 9 \| 25\u00a0g \| None \| Compare with a reference value/);
  const d = ctx.TallyResult.gather(p);
  assert.deepEqual(plain(d.order), ['Body weight (g)']); assert.equal(d.fixed, 25); assert.equal(d.rows.length, 10); assert.equal(d.rows.filter(x => x.value === '').length, 1);
  /* the conditions of the chosen test, all met */
  find(host.kids[0], n => n.tag === 'button' && n.handlers && n.attrs.class === 'acard')[0].handlers.onclick();
  const conds = find(host.kids[0], n => n.tag === 'li').map(n => [n.attrs.class, texts(n).join('')]);
  assert.deepEqual(conds, [['', 'One value per mouse'], ['', 'At least two values'], ['', 'Numeric values'], ['', 'Reference value set in your plan']]);
});

test('names and file text reach the page as text, never as HTML', async () => {
  const evil = '<img src=x onerror=alert(1)>', s = Object.assign({}, REF.sets[1], { name: evil + ' (g)' }), { tree } = await page('wilcoxon1', s);
  assert.equal(find({ kids: tree }, n => n.attrs && (n.attrs.html !== undefined || n.attrs.innerHTML !== undefined)).length, 0);
  assert.ok(sentence(tree).startsWith(evil + ' was higher than the reference value of 5.5\u00a0g'));
  const src = fs.readFileSync(path.join(WEB, 'families', 'onesample.js'), 'utf8');
  assert.doesNotMatch(src.replace(/^\s*\/\/.*$/gm, ''), /innerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/);
});

/* ---------------- the report ---------------- */
async function report(id, s) {
  const A = await load(), ctx = reportContext(WEB), cs = colsOf(s), t = { rows: cs[0].cells.length, cols: cs.map(c => ({ name: c.name, cells: c.cells })), meta: { cols: [{ holds: 'Animal code' }, { holds: 'Measurement', unit: unitOf(s.name) ? '(' + unitOf(s.name) + ')' : '' }], marks: {} } };
  ctx.TallyHandover = Object.assign({}, ctx.TallyHandover, { forSheet: () => LABELS });
  ctx.TallyEngineA = A;
  const p = { id: 'p', name: 'One column', title: 'One column', plan: { answers: { org: 'mouse', share: 'no', flow: { rows: {}, choice: choice(id, s.ref) } }, sealed: null },
    result: { ok: true, at: '2026-11-29T10:00:00.000Z', planned: { id }, primary: { test: id, result: { ok: true } } } };
  ctx.TallyPlan = { subj: () => ({ one: 'mouse', many: 'mice' }) };
  const c = await ctx.TallyReport.compute(t, p, A, ctx.TallyEngineAdapter, ctx.TallySheet);
  assert.equal(c.reason, undefined, String(c.reason));
  const W = ctx.TallyReportWriter, d = { inputs: c, report: W.report(c.plan, c.results, c.data), si: W.si(c.plan, c.results, c.data) };
  return { ctx, c, W, d, p, text: W.text(d.report), si: W.text(d.si) };
}

test('the report and the supplementary information: R\'s numbers, the reference value, the checks, the missing value counted', async () => {
  for (const s of REF.sets) {
    const u = unitOf(s.name), ut = u ? NB + u : '', dd = Math.min(3, Math.max(1, decOf(s.cells))), ref = String(s.ref) + ut;
    for (const id of IDS) {
      const { text, si, W, c } = await report(id, s), R0 = s[id], fixed = (v, d) => W.fixed(v, d), P = 'P = ' + W.fmtR({ p: R0.p });   // the sentence form: below 0.001 "< 0.001 (exact)" (job figure-words)
      const Pw = P.replace(/= (?=[<>])/, '').replace(/ \((.*)\)$/, ' [$1]').replace(/ \[[^\]]*×[^\]]*\]$/, '');   // inside the brackets of the sentence a nested exact P is in square brackets
      assert.ok(text.includes('held against the reference value of ' + ref + '.'), s.id + ' ' + id + ' methods');
      if (id === 'onesample') assert.ok(text.includes(' (mean ' + fixed(R0.mean, dd) + ut + ', mean difference from ' + ref + ': ' + fixed(R0.estimate, dd) + ut + ', 95% CI ' + fixed(R0.ci[0], dd) + ' to ' + fixed(R0.ci[1], dd) + ut + '; t(' + R0.df + ') = ' + fixed(R0.t, 2) + ', two-sided ' + Pw + ').')
        && text.includes('Hedges’ g was ' + fixed(R0.g, 2) + ' (95% CI ' + fixed(R0.gci[0], 2) + ' to ' + fixed(R0.gci[1], 2) + ').'), s.id + ' ' + id + ': ' + text);
      if (id === 'logonesample') assert.ok(text.includes(' (geometric mean ' + fixed(R0.geometricMean, dd) + ut + ', ratio to ' + ref + ': ' + fixed(R0.ratio, 2) + ', 95% CI ' + fixed(R0.ratioCi[0], 2) + ' to ' + fixed(R0.ratioCi[1], 2) + '; t(' + R0.df + ') = ' + fixed(R0.t, 2) + ', two-sided ' + Pw + ').'), s.id + ' ' + id + ': ' + text);
      if (id === 'wilcoxon1') {
        const short = R0.achieved < 0.95 - 1e-9;
        assert.ok(text.includes(' (median shift from ' + ref + ', Hodges-Lehmann estimate: ' + fixed(R0.estimate, dd) + ut + (short ? '' : ', 95% CI ' + fixed(R0.ci[0], dd) + ' to ' + fixed(R0.ci[1], dd) + ut) + '; Wilcoxon V = ' + fixed(R0.V, Number.isInteger(R0.V) ? 0 : 1) + ', two-sided exact ' + Pw + ').'), s.id + ' ' + id + ': ' + text);
        assert.ok(si.includes(short ? String(Math.round(R0.achieved * 10000) / 100) + '% CI ' + fixed(R0.ci[0], dd) + ' to ' + fixed(R0.ci[1], dd) : '(95% CI ' + fixed(R0.ci[0], dd) + ' to ' + fixed(R0.ci[1], dd) + ')'), s.id + ' effect sizes');
      } else assert.ok(si.includes(fixed(R0.g, 2) + ' (95% CI ' + fixed(R0.gci[0], 2) + ' to ' + fixed(R0.gci[1], 2) + ')'), s.id + ' ' + id + ' Hedges g in the effect sizes');
      const nW = n => ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen', 'Twenty'][n] || String(n);   // "don't start sentences with numbers" (job figure-words)
      assert.ok(text.includes(s.missing ? nW(R0.n || s.onesample.n) + ' values were analysed; 1 mouse was left out because a value was missing.' : nW(s.onesample.n) + ' values were analysed.'), s.id + ' ' + id + ' values analysed');
      assert.ok(si.includes('Whether ' + bare(s.name).charAt(0).toLowerCase() + bare(s.name).slice(1) + ' in the mice differs from the reference value of ' + ref), s.id + ' question');
      assert.ok(si.includes(s.missing ? '1 mouse left out: a value is missing' : 'None: all ' + s.onesample.n + ' mice have a value, and all were used'), s.id + ' ' + id + ' missing values: ' + si);
      assert.ok(si.includes('Only one comparison is made, so no adjustment was needed'));
      assert.equal(c.results[Object.keys(c.results)[0]].input.groups[0].values.length, s.onesample.n);
    }
  }
});

test('the report\'s Figure 1 is the Result page\'s figure, and the Word file is made with it; ARRIVE names no groups', async () => {
  const s = REF.sets[1];
  for (const id of IDS) {
    const { ctx, c, W, d, p } = await report(id, s);
    const fig = ctx.TallyReport.figure1(d, 183);
    assert.equal(fig.ok, true);
    const [[o, data]] = JSON.parse(fig.svg.replace(/^<svg>|<\/svg>$/g, ''));
    assert.deepEqual(o.refs, { value: { on: true, at: s.ref, label: 'Reference value', style: 'dashed' } }); assert.equal(o.average, id === 'wilcoxon1' ? 'median' : undefined);
    assert.deepEqual(data.groups[0].values, s.cells.filter(Boolean).map(Number));
    /* changed 5 Dec 2026 on Daniel's words (polish raw file): "in generated reports and legends write the full italicised binomial on first mention" */
    assert.match(W.text(d.report), /Figure 1\.\s*Glucose \(mmol\/L\) of mice \(Mus musculus; n = 12 mice\)\. Each dot is one mouse\. Bracket: (mean|median)/);
    const blocks = await ctx.TallyReport.wordBlocks(d, 'report', p);
    assert.ok(blocks.some(b => b.kind === 'figure') && blocks.some(b => b.kind === 'title'));
    const st = W.arriveState(c.plan, c.results, c.data);
    assert.equal(st.A.groups, undefined); assert.equal(st.design.G, undefined); assert.equal(st.design.used, 12);
  }
});

/* fix round (30 Nov 2026): the engine drops the values equal to the reference value before the Hodges-Lehmann estimate (as R's wilcox.test does),
   so the words must say "not zero" and give the number left out, on the page and in the report */
test('Hodges-Lehmann words: the pairs of the non-zero differences, with the number left out', async () => {
  const s = { name: 'Score', ref: 10, cells: ['10', '10', '10', '11', '12', '13'] };
  const { pr, tree } = await page('wilcoxon1', s);
  assert.equal(pr.effect.zerosDropped, 3); assert.equal(pr.effect.estimate, 2);
  const det = texts(find({ kids: tree }, n => n.attrs && n.attrs.class === 'dgrid')[0]).join(' ');
  assert.doesNotMatch(det, /every pair of differences/);
  assert.match(det, /Values equal to the reference value 3, left out of the ranks/);
  const { si } = await report('wilcoxon1', s);
  assert.doesNotMatch(si, /every pair of differences/);
  assert.match(si, /pairs of the differences from the reference value that are not zero/);
  assert.match(si, /3 values equal to the reference value left out/);
});

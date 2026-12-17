// The kappa result family (job fam-4, 29 Nov 2026; source/web/families/kappa.js): Cohen's kappa and weighted kappa (linear weights) on the Result
// page, in All the details and in the report. Every number shown is compared with the engine and with R (tests/fam-4-refs.R: the Fleiss, Cohen and
// Everitt formulas, checked there against vcd's Kappa and irr's kappa2; R 4.3.3) to 1e-6, on the nine data sets of tests/fam-4-cases.json: five for
// kappa (one where a rater used a single category, one with two blank ratings) and four for weighted kappa (scores in words, a score nobody used,
// three blank scores). MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { CASES, REFS, WEB, NB, page, report, before, texts, find, flat, near, num, says, pReport, pSay, nStart, pShown, plain, A } from './fam-4-render.mjs';
// changed 6 Dec 2026 on Daniel's words (job figure-words; design/raw/2026-12-05-daniel-sheet-panel-figures-report-review-stop-chat-session_01UZiJVCuHyTSv8Uu18GMX1r.txt): "you can give the < 0.001 in the main and the actual number in brackets"

const require = createRequire(import.meta.url), R = require(path.join(WEB, 'families', 'registry.js')), F = R.of('kappa');
const cases = ['kappa', 'wkappa'].flatMap(id => CASES[id].map((c, i) => [id, c, REFS[id][i]]));
const pPage = t => R.P.text(t.p, t.shown, t.belowFloor);
const pRep = (p, inner) => 'P ' + pSay(p, inner);
const ci = c => '95%' + NB + 'CI ' + num(Math.max(-1, c[0]), 2) + ' to ' + num(Math.min(1, c[1]), 2);   /* shown cut at -1 and 1 (fix round E) */
const kWord = id => (id === 'wkappa' ? 'Linearly weighted' : "Cohen's");
const lead = ref => (ref.p >= 0.05 || ref.kappa === 0 ? 'Agreement did not differ significantly from that expected by chance' : ref.kappa > 0 ? 'Agreement exceeded that expected by chance' : 'Agreement was below that expected by chance');
const first = (id, c, ref, many) => (id === 'wkappa' ? c.cols[1].name + ' and ' + c.cols[2].name + ' gave the same score to ' + ref.same + ' of ' + ref.n + ' ' + many + ' (' + num(ref.same / ref.n * 100, 0) + '%; weighted observed agreement ' + num(ref.observed * 100, 0) + '%).'
  : c.cols[1].name + ' and ' + c.cols[2].name + ' agreed on ' + ref.same + ' of ' + ref.n + ' ' + many + ' (' + num(ref.observed * 100, 0) + '%).');

test('the family registers kappa and wkappa with their plan words, and says whether a result is the planned one', async () => {
  assert.equal(R.of('kappa').id, 'kappa'); assert.equal(R.of('wkappa').id, 'kappa');
  for (const id of ['kappa', 'wkappa']) assert.deepEqual(plain(R.test(id)), { input: { kind: 'variables' }, extra: [], report: true });
  assert.deepEqual([R.name('kappa'), R.name('wkappa')], ["Cohen's kappa", 'Weighted kappa']);
  assert.equal(F.planWords('kappa', {}, x => x), "Cohen's kappa, with a two-sided test against agreement by chance alone");
  assert.equal(F.planWords('wkappa', {}, x => x), 'Weighted kappa with linear weights, with a two-sided test against agreement by chance alone');
  assert.deepEqual(F.planCount('kappa', { alpha: 0.05 }, (s, v) => s.replace('{a}', v ? v.a : '')), { level: 'Significance level 0.05, one test of the agreement', comparisons: 'One test of the agreement' });
  assert.equal(F.perUnit, undefined); assert.equal(F.plans({ id: 'kappa' }, []), true); assert.equal(F.plans({ id: 'kappa', family: true }, []), false);
  const k = (await page('kappa', CASES.kappa[0])).pr, w = (await page('wkappa', CASES.wkappa[0])).pr, none = (await page('kappa', CASES.kappa[3])).pr;
  assert.equal(F.plannedAs({ id: 'kappa', alpha: 0.05 }, k), true); assert.equal(F.plannedAs({ id: 'wkappa', alpha: 0.05 }, w), true);
  assert.equal(F.plannedAs({ id: 'wkappa', alpha: 0.05 }, k), false, 'kappa without weights is not the planned weighted kappa');
  assert.equal(F.plannedAs({ id: 'kappa', alpha: 0.01 }, k), false); assert.equal(F.plannedAs({ id: 'kappa', alpha: 0.05 }, none), true, 'a kappa that cannot be tested is still the planned analysis');
});

test('the engine agrees with R to 1e-6 on every data set: the table, kappa, its interval, the z test and the other weights', async () => {
  for (const [id, c, ref] of cases) {
    const { pr, b } = await page(id, c), w = id + ' ' + c.name;
    assert.equal(pr.counts.pairs, ref.n, w); assert.equal(b.unit.leftMissing || 0, ref.left, w + ': units left out');
    assert.deepEqual(pr.table.counts, ref.counts, w + ' table'); assert.equal(pr.table.counts.reduce((s, r, i) => s + r[i], 0), ref.same);
    near(pr.agreement.observed, ref.observed, w + ' observed'); near(pr.agreement.expected, ref.expected, w + ' expected'); near(pr.effect.estimate, ref.kappa, w + ' kappa');
    if (!ref.computable) { assert.equal(pr.test, null); assert.equal(pr.reason, 'one_rater_used_one_category'); continue; }
    near(pr.effect.se, ref.se, w + ' SE'); near(pr.effect.ci[0], ref.ci[0], w + ' lower'); near(pr.effect.ci[1], ref.ci[1], w + ' upper'); near(pr.test.value, ref.z, w + ' z'); near(pr.test.p, ref.p, w + ' P');
    if (id === 'wkappa') { const q = pr.sensitivity.result; assert.equal(pr.weights, 'linear'); near(q.effect.estimate, ref.quadratic.kappa, w + ' quadratic'); near(q.effect.ci[0], ref.quadratic.ci[0], w + ' quadratic lower'); near(q.effect.ci[1], ref.quadratic.ci[1], w + ' quadratic upper'); near(q.test.p, ref.quadratic.p, w + ' quadratic P'); }
  }
});

test('the Result page: the sentences, the agreement table, the check and All the details show R\'s numbers', async () => {
  for (const [id, c, ref] of cases) {
    const { pr, root } = await page(id, c), a = c.cols[1].name, b = c.cols[2].name, said = texts(find(root, 'div', 'rtext')[0].kids[0]).join('');
    const second = !ref.computable ? 'Kappa is 0 and is not tested: one of the two used a single category throughout.'
      : R.P.main(lead(ref) + ' (κ' + NB + '=' + NB + num(ref.kappa, 2) + ', ' + ci(ref.ci) + ', P = ' + pPage(pr.test) + ').');   /* plain words (6 Dec 2026): the name and z in All the details */
    assert.equal(said, first(id, c, ref, 'mice') + ' ' + second, id + ' ' + c.name);
    if (ref.computable) pShown(pPage(pr.test), ref.p, c.name + ' P');
    /* the agreement table: the first rater in rows, the second in columns, the scale in its own order (words where the datasheet gives them) */
    assert.deepEqual(find(find(root, 'table', 'rtab')[0], 'tr').map(r => texts(r)), [[a + ' (rows), ' + b + ' (columns)', ...ref.levels], ...ref.levels.map((l, i) => [l, ...ref.counts[i].map(String)])], id + ' ' + c.name);
    const all = flat(root);
    if (ref.computable) says(all, 'Number of pairs:  ' + (ref.n < 30 ? ref.n + ', fewer than 30, so the interval is approximate.' : ref.n + ', enough for the interval.'), c.name); else assert.doesNotMatch(all, /Number of pairs/);
    const alld = flat(find(root, 'details', 'alld')[0]);
    if (ref.computable) assert.ok(alld.includes(num(ref.z, 2)), c.name + ' z in All the details');
    says(alld, 'Entered ' + ref.entered + ' mice'); says(alld, 'Analysed ' + ref.n + ' pairs of ratings');
    ref.levels.forEach((l, i) => says(alld, l + ' ' + ref.counts[i].reduce((s, v) => s + v, 0) + ' ' + ref.counts.reduce((s, r) => s + r[i], 0), c.name + ' totals'));
    if (ref.computable) {
      says(alld, 'Statistic z = ' + num(ref.z, 2) + ' P value ' + pPage(pr.test) + ' Significance level 0.05');
      says(alld, (id === 'wkappa' ? 'Weighted kappa (linear weights) ' : "Cohen's kappa ") + num(ref.kappa, 3) + ', ' + ci(ref.ci) + ' Standard error ' + num(ref.se, 3) + (id === 'wkappa' ? ' Weighted agreement, observed ' : ' Agreement, observed ') + num(ref.observed, 3)
        + (id === 'wkappa' ? ' Weighted agreement, expected by chance ' : ' Agreement, expected by chance ') + num(ref.expected, 3) + ' Interval method Fleiss, Cohen and Everitt (1969); shown cut at −1 and 1, the limits of kappa; the engine’s own value is not cut', c.name);
      if (id === 'wkappa') says(alld, 'With quadratic weights κ' + NB + '=' + NB + num(ref.quadratic.kappa, 2) + ', ' + ci(ref.quadratic.ci) + '; ' + R.P.bound('P = ' + pPage(pr.sensitivity.result.test)), c.name);
    }
    if (id === 'wkappa') says(alld, 'Steps between scores ' + (c.roles[1].order ? 'the scale as labelled in the datasheet' : 'every whole number from the lowest to the highest score used'));
    const miss = find(root, 'p', 'noteline').filter(x => x.attrs['data-missing']);
    if (ref.left) { assert.equal(miss.length, 1); assert.equal(miss[0].attrs.text, ref.left + ' mice left out: a value is missing'); } else assert.equal(miss.length, 0);
  }
});

test('the figure is the agreement table: a cell for each pair of ratings with its count, the cells of agreement outlined', async () => {
  for (const [id, c, ref] of cases) {
    const { root } = await page(id, c), fig = find(root, 'figure', 'rfig')[0], svg = find(fig, 'div', 'svgbox')[0].attrs.svg, k = ref.levels.length;
    assert.equal((svg.match(/<rect /g) || []).length, k * k); assert.equal((svg.match(/data-agree="1"/g) || []).length, k);
    const shown = [...svg.matchAll(/<rect [^>]*\/><text [^>]*>(\d+)<\/text>/g)].map(m => Number(m[1]));
    assert.deepEqual(shown, ref.counts.flat(), id + ' ' + c.name + ': the counts drawn are the table');
    says(flat(fig), 'Figure 1.  Agreement table of ' + c.cols[1].name + ' (rows) and ' + c.cols[2].name + ' (columns): the number of mice in each pair of ratings (n = ' + ref.n + '). Outlined cells: the two agree.');
  }
});

test('the report: Results, the checks, the effect sizes and the data hold R\'s numbers; Figure 1 is the agreement table', async () => {
  for (const [id, c, ref] of cases) {
    const r = await report(id, c), a = c.cols[1].name, b = c.cols[2].name;
    assert.equal(r.reason, undefined, String(r.reason));
    says(r.report, first(id, c, ref, 'mice') + ' ' + (!ref.computable ? 'Kappa is 0 and is not tested: one of the two used a single category throughout.'
      : lead(ref) + ' (' + kWord(id).replace('Linearly', 'linearly') + ' κ' + NB + '=' + NB + num(ref.kappa, 2) + ', ' + ci(ref.ci) + ', z = ' + num(ref.z, 2) + ', ' + pRep(ref.p, true) + ').') + (ref.left ? ' ' + nStart(ref.left) + ' mice were left out because a rating was missing.' : ''), id + ' ' + c.name);
    ref.levels.forEach((l, i) => says(r.report, [l, ...ref.counts[i]].join('\t')));
    says(r.report, ref.left ? nStart(ref.n) + ' of ' + ref.entered + ' mice had both ratings and were used' : 'All ' + ref.n + ' mice had both ratings and were used.');
    if (ref.computable) {
      says(r.si, (id === 'wkappa' ? 'Weighted kappa (linear weights): ' : "Cohen's kappa: ") + num(ref.kappa, 3) + ', ' + ci(ref.ci) + '\nStandard error: ' + num(ref.se, 3), c.name);
      says(r.si, 'Number of pairs: ' + (ref.n < 30 ? ref.n + ', fewer than 30, so the interval is approximate' : ref.n + ', enough for the interval'));
      if (id === 'wkappa') says(r.si, 'With quadratic weights: κ' + NB + '=' + NB + num(ref.quadratic.kappa, 2) + ', ' + ci(ref.quadratic.ci) + '; ' + pRep(ref.quadratic.p), c.name);
    }
    says(r.si, (id === 'wkappa' ? 'Weighted agreement, observed: ' : 'Agreement, observed: ') + num(ref.observed, 3) + '\n' + (id === 'wkappa' ? 'Weighted agreement, expected by chance: ' : 'Agreement, expected by chance: ') + num(ref.expected, 3));
    says(r.si, ref.left ? 'Missing values: ' + ref.left + ' mice were left out because a rating was missing. The analysis used the ' + ref.n + ' complete pairs of ratings; nothing was filled in or estimated' : 'Missing values: None: all ' + ref.n + ' mice have both ratings, and all were used');
    says(r.si, 'Mice: ' + ref.entered + ' entered (U01 to U' + String(ref.entered).padStart(2, '0') + '); ' + (ref.left ? ref.n : 'all ' + ref.n) + ' with both ratings analysed');
    says(r.si, id === 'wkappa' ? 'Test: Weighted kappa with linear weights, with its 95% CI and a two-sided z test' : "Test: Cohen's kappa, with its 95% CI and a two-sided z test");
    assert.equal(r.fig.ok, true); assert.match(r.fig.svg, /^<svg width="[\d.]+mm" height="[\d.]+mm" viewBox=/); assert.ok(r.fig.page.w > 0 && r.fig.page.h > 0);
    assert.equal((r.fig.svg.match(/data-agree="1"/g) || []).length, ref.levels.length);
    assert.equal(r.word[0].filter(x => x.kind === 'figure').length, 1);
    assert.doesNotMatch(r.report + r.si, /\u2014|undefined|NaN|\[object/);
  }
});

test('the pages before the run read the two columns, count a unit only with both ratings, and Run is not stopped', () => {
  for (const [id, c, ref] of cases) {
    const x = before(id, c), all = flat(x.pick);
    assert.equal(x.d.own, true); assert.equal(x.b.ok, true); assert.equal(x.used.length, ref.n, c.name); assert.equal(x.stop, null, c.name);
    says(all, 'Your data Columns Pairs Values Left out or died ' + c.cols[1].name + ', ' + c.cols[2].name + ' ' + ref.n + ' ' + (id === 'wkappa' ? 'Scores in order' : 'Categories') + ' None Compare two raters');
    says(flat(x.confirm), 'You chose: ' + (id === 'wkappa' ? 'Weighted kappa' : "Cohen's kappa"));
    assert.deepEqual(x.checks, [[true, 'Both ratings of each mouse'], [true, 'One pair of ratings per mouse'], [true, 'No more than 12 categories']]);
  }
});

test('refusals and results without a kappa: wrong columns, more than 12 categories, one category throughout', async () => {
  const v = (n, vals) => ({ name: 'v' + n, values: vals || ['a', 'b', 'a', 'b'] }), many = Array.from({ length: 13 }, (_, i) => 'c' + i);
  assert.deepEqual([F.fits('kappa', [v(1)]), F.fits('kappa', [v(1), v(2, ['a'])]), F.fits('kappa', [v(1), v(2)]), F.fits('wkappa', 'x'), F.fits('kappa', [v(1, many), v(2, many)])],
    ['test_needs_two_variables', 'unaligned_pairs', null, 'test_not_in_adapter', 'more_than_12_categories']);
  /* both used one and the same category: the engine gives no kappa, and the page says why */
  const c = plain(CASES.kappa[3]); c.cols[2].cells = c.cols[1].cells.slice();
  const { root, pr } = await page('kappa', c);
  assert.equal(pr.reason, 'expected_agreement_is_1');
  assert.equal(texts(find(root, 'div', 'rtext')[0].kids[0]).join(''), 'First count and Second count agreed on 8 of 8 mice (100%). Kappa could not be calculated, because both raters used the same single category throughout.');
  const Ad = require(path.join(WEB, 'engine-adapter.js')), one = await Ad.run(await A(), { ok: true, id: 'kappa', input: [v(1, ['a']), v(2, ['a'])], unit: { n: 1, rows: 1 } });
  assert.equal(one.primary.result.ok, false); assert.equal(one.primary.result.reason, 'fewer_than_2_pairs');
});

test('names and categories from a file reach the page as text, and are escaped in the drawn table', async () => {
  const evil = '<img src=x onerror=alert(1)>', c = plain(CASES.kappa[0]); c.cols[1].name = evil; c.cols[1].cells = c.cols[1].cells.map(x => (x === 'mild' ? '<b>m</b>' : x)); c.cols[2].cells = c.cols[2].cells.map(x => (x === 'mild' ? '<b>m</b>' : x));
  const { root } = await page('kappa', c), seen = [];
  (function w(n) { if (!n || typeof n !== 'object') return; if (n.attrs) for (const k of Object.keys(n.attrs)) if (k === 'html' || k === 'innerHTML' || (/^on/.test(k) && n.attrs[k] !== 'fn')) seen.push(k); for (const k of n.kids || []) w(k); })(root);
  assert.deepEqual(seen, []); assert.ok(flat(root).includes(evil + ' and Rater B agreed on'));
  const svg = find(find(root, 'figure', 'rfig')[0], 'div', 'svgbox')[0].attrs.svg;
  assert.doesNotMatch(svg, /<img|<b>/); assert.match(svg, /&lt;img src=x onerror=alert\(1\)&gt;/); assert.match(svg, /&lt;b&gt;m&lt;\/b&gt;/);
  assert.doesNotMatch(fs.readFileSync(path.join(WEB, 'families', 'kappa.js'), 'utf8').replace(/^\s*\/\/.*$/gm, ''), /innerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/);
});

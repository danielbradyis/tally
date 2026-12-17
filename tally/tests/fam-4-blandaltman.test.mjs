// The Bland-Altman result family (job fam-4, 29 Nov 2026; source/web/families/blandaltman.js) on the Result page, in All the details and in
// the report. Every number shown is compared with the engine and with R (tests/fam-4-refs.R: t.test, the noncentral t for the interval of
// each limit, shapiro.test, lm; R 4.3.3) to 1e-6, on the five data sets of tests/fam-4-cases.json, one of them with a blank and an "NA".
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { CASES, REFS, WEB, NB, page, report, before, texts, find, flat, near, num, says, pReport, pSay, nStart, pShown, plain, A } from './fam-4-render.mjs';
// changed 6 Dec 2026 on Daniel's words (job figure-words; design/raw/2026-12-05-daniel-sheet-panel-figures-report-review-stop-chat-session_01UZiJVCuHyTSv8Uu18GMX1r.txt): "you can give the < 0.001 in the main and the actual number in brackets"

const require = createRequire(import.meta.url), R = require(path.join(WEB, 'families', 'registry.js')), F = R.of('blandaltman');
const cases = CASES.blandaltman.map((c, i) => [c, REFS.blandaltman[i]]);
const nameOf = s => s.replace(/\s*\([^)]*\)\s*$/, ''), unitOf = s => (/\(([^)]*)\)\s*$/.exec(s) || ['', ''])[1];
const decOf = c => Math.max(...[1, 2].map(j => Math.max(0, ...c.cols[j].cells.map(v => (/\.(\d+)$/.exec(v) || ['', ''])[1].length))));
const pPage = t => R.P.text(t.p, t.shown, t.belowFloor);
const pRep = (p, inner) => 'P ' + pSay(p, inner);
const ci = (c, d) => '95%' + NB + 'CI ' + num(c[0], d) + ' to ' + num(c[1], d);

test('the family registers blandaltman with its plan words, and says whether a result is the planned one', async () => {
  assert.equal(R.of('blandaltman').id, 'blandaltman');
  assert.deepEqual(plain(R.test('blandaltman')), { input: { kind: 'variables' }, extra: [], report: true });
  assert.equal(R.name('blandaltman'), 'Bland-Altman limits of agreement');
  assert.equal(F.planWords('blandaltman', {}, x => x), 'Bland-Altman analysis: the bias and the 95% limits of agreement');
  assert.deepEqual(F.planCount('blandaltman', { alpha: 0.05 }, (s, v) => s.replace('{a}', v ? v.a : '')), { level: 'Significance level 0.05, one test of the bias', comparisons: 'One test of the bias' });
  assert.equal(F.perUnit, undefined); assert.equal(F.plans({ id: 'blandaltman' }, []), true); assert.equal(F.plans({ id: 'blandaltman', log: true }, []), false);
  const { pr } = await page('blandaltman', cases[0][0]);
  assert.equal(F.plannedAs({ id: 'blandaltman', alpha: 0.05 }, pr), true); assert.equal(F.plannedAs({ id: 'blandaltman', alpha: 0.01 }, pr), false);
});

test('the engine agrees with R to 1e-6 on every data set: the bias and its test, the limits and their intervals, the checks, the log scale', async () => {
  for (const [c, ref] of cases) {
    const { pr, b } = await page('blandaltman', c), w = c.name, L = pr.limits;
    assert.equal(pr.counts.pairs, ref.n, w); assert.equal(b.unit.leftMissing || 0, ref.left, w + ': units left out');
    near(pr.effect.estimate, ref.bias, w + ' bias'); near(pr.effect.ci[0], ref.biasCi[0], w + ' bias lower'); near(pr.effect.ci[1], ref.biasCi[1], w + ' bias upper');
    near(pr.test.value, ref.t, w + ' t'); assert.equal(pr.test.df, ref.df); near(pr.test.p, ref.p, w + ' P'); near(L.sd, ref.sd, w + ' SD');
    near(L.lower.estimate, ref.lower, w + ' lower limit'); near(L.upper.estimate, ref.upper, w + ' upper limit');
    for (const i of [0, 1]) { near(L.lower.ci[i], ref.lowerCi[i], w + ' CI of the lower limit'); near(L.upper.ci[i], ref.upperCi[i], w + ' CI of the upper limit'); near(pr.groups[i].mean, ref.means[i], w + ' mean'); near(pr.groups[i].sd, ref.sds[i], w + ' SD of a method'); }
    const pb = pr.checks.find(q => q.id === 'proportional_bias'), sw = pr.checks.find(q => q.method === 'shapiro_wilk');
    near(pb.value, ref.slope.estimate, w + ' slope'); near(pb.ci[0], ref.slope.ci[0], w + ' slope lower'); near(pb.ci[1], ref.slope.ci[1], w + ' slope upper'); near(pb.p, ref.slope.p, w + ' slope P');
    if (ref.shapiro) { near(sw.value, ref.shapiro.w, w + ' W'); near(sw.p, ref.shapiro.p, w + ' Shapiro P'); } else assert.equal(sw.outcome, 'not_run', w);
    const lg = pr.sensitivity && pr.sensitivity.result;
    if (ref.log) { near(lg.effect.estimate, ref.log.ratio, w + ' ratio'); near(lg.effect.ci[0], ref.log.ratioCi[0], w + ' ratio lower'); near(lg.effect.ci[1], ref.log.ratioCi[1], w + ' ratio upper'); near(lg.limits.lower.estimate, ref.log.lower, w + ' ratio limit'); near(lg.limits.upper.estimate, ref.log.upper, w + ' ratio limit'); }
    else assert.ok(!lg, w + ': no log scale with a value at or below zero');
  }
});

test('the Result page: the sentences, the table, the checks and All the details show R\'s numbers', async () => {
  for (const [c, ref] of cases) {
    const { pr, root } = await page('blandaltman', c), a = nameOf(c.cols[1].name), b = nameOf(c.cols[2].name), u = unitOf(c.cols[1].name), d = Math.min(4, Math.max(1, decOf(c)) + 1), sig = ref.p < 0.05;
    const lead = !sig ? b + ' and ' + a + ' did not differ significantly on average' : ref.bias > 0 ? b + ' read higher than ' + a + ' on average' : b + ' read lower than ' + a + ' on average';
    assert.equal(texts(find(root, 'div', 'rtext')[0].kids[0]).join(''), R.P.bound(lead + ' (mean difference, ' + b + ' minus ' + a + ': ' + num(ref.bias, d) + ' ' + u + ', ' + ci(ref.biasCi, d) + ', P = ' + pPage(pr.test) + '). ')
      + '95% limits of agreement: ' + num(ref.lower, d) + ' to ' + num(ref.upper, d) + ' ' + u + ' (' + ci(ref.lowerCi, d).replace(/^(95%.CI) /, '$1 of the lower limit ') + ', of the upper ' + ci(ref.upperCi, d).replace(/^95%.CI /, '') + ').', c.name);
    pShown(pPage(pr.test), ref.p, c.name + ' P of the bias');
    assert.deepEqual(find(find(root, 'table', 'rtab')[0], 'tr').map(r => texts(r)), [['Method', 'Mean', 'SD'], [c.cols[1].name, num(ref.means[0], d), num(ref.sds[0], d)], [c.cols[2].name, num(ref.means[1], d), num(ref.sds[1], d)]]);
    const all = flat(root), sw = pr.checks.find(q => q.method === 'shapiro_wilk');
    says(all, 'Shape of the differences:  ' + (!ref.shapiro ? 'not judged: with ' + ref.n + ' pairs they cannot be told from a normal distribution; at least 12 are needed'
      : (ref.shapiro.p < 0.05 ? 'evidence that they depart from a normal distribution, so the limits of agreement may not hold 95% of the differences' : 'consistent with a normal distribution') + ' (Shapiro-Wilk W' + NB + '=' + NB + num(ref.shapiro.w, 2) + ', P = ' + R.P.two(ref.shapiro.p) + ')') + '.', c.name);
    says(all, 'Difference against size:  ' + (ref.slope.p < 0.05 ? 'the difference changes with the size of the measurement, so one bias and one pair of limits do not describe every size' : 'the difference did not change significantly with the size of the measurement')
      + ' (slope ' + num(ref.slope.estimate, 3) + ', 95% CI ' + num(ref.slope.ci[0], 3) + ' to ' + num(ref.slope.ci[1], 3) + ', P = ' + R.P.two(ref.slope.p) + ').', c.name);
    const alld = flat(find(root, 'details', 'alld')[0]);
    says(alld, 'Entered ' + ref.entered + ' mice'); says(alld, 'Analysed ' + ref.n + ' pairs');
    assert.ok(alld.includes('t(' + ref.df + ')') && alld.includes(num(ref.t, 2)), c.name + ' t in All the details');   /* plain words (6 Dec 2026) */
    says(alld, c.cols[1].name + ' ' + ref.n + ' ' + num(ref.means[0], d) + ' ' + num(ref.sds[0], d));
    says(alld, 'Statistic t(' + ref.df + ') = ' + num(ref.t, 2) + ' P value ' + pPage(pr.test) + ' Significance level 0.05');
    says(alld, 'Bias, ' + b + ' minus ' + a + ' ' + num(ref.bias, d) + ' ' + u + ', ' + ci(ref.biasCi, d) + ' SD of the differences ' + num(ref.sd, d) + ' ' + u + ' Lower limit of agreement ' + num(ref.lower, d) + ' ' + u + ', ' + ci(ref.lowerCi, d)
      + ' Upper limit of agreement ' + num(ref.upper, d) + ' ' + u + ', ' + ci(ref.upperCi, d) + ' Limits of agreement bias ± 1.96 SD of the differences');
    if (ref.log) says(alld, 'On the log scale: ratio, ' + b + ' to ' + a + ' ' + num(ref.log.ratio, 3) + ' (95%' + NB + 'CI ' + num(ref.log.ratioCi[0], 3) + ' to ' + num(ref.log.ratioCi[1], 3) + ') On the log scale: limits of agreement of the ratio ' + num(ref.log.lower, 3) + ' to ' + num(ref.log.upper, 3));
    else assert.doesNotMatch(alld, /log scale/);
    const miss = find(root, 'p', 'noteline').filter(x => x.attrs['data-missing']);
    if (ref.left) { assert.equal(miss.length, 1); assert.equal(miss[0].attrs.text, "2 mice left out: a value is missing (1 empty, 1 'NA')"); } else assert.equal(miss.length, 0);
  }
});

test('the figure: each difference against its mean, with R\'s bias, limits and intervals', async () => {
  for (const [c, ref] of cases) {
    const { root } = await page('blandaltman', c), fig = find(root, 'figure', 'rfig')[0], [o, d] = JSON.parse(find(fig, 'div', 'svgbox')[0].attrs.svg.replace(/^<svg>|<\/svg>$/g, ''));
    const a = nameOf(c.cols[1].name), b = nameOf(c.cols[2].name), u = unitOf(c.cols[1].name);
    assert.equal(o.graph, 'agreement'); assert.equal(d.ba.points.length, ref.n);
    near(d.ba.meanDiff, ref.bias, 'bias'); near(d.ba.limits[0], ref.lower, 'lower'); near(d.ba.limits[1], ref.upper, 'upper');
    for (const i of [0, 1]) { near(d.ba.ciMeanDiff[i], ref.biasCi[i], 'CI'); near(d.ba.ciLowerLimit[i], ref.lowerCi[i], 'CI'); near(d.ba.ciUpperLimit[i], ref.upperCi[i], 'CI'); }
    assert.equal(d.xTitle, 'Mean of the two methods (' + u + ')'); assert.equal(d.yTitle, 'Difference (' + u + ')');
    says(flat(fig), 'Figure 1.  Difference, ' + b + ' minus ' + a + ', against the mean of the two methods (n = ' + ref.n + ' mice). Each dot is one mouse. Solid line: the bias. Dashed lines: the 95% limits of agreement. Shaded: the 95% CI of each.');
  }
});

test('the report: Results, the checks, the effect sizes and the data hold R\'s numbers; Figure 1 is the same plot', async () => {
  for (const [c, ref] of cases) {
    const r = await report('blandaltman', c), a = nameOf(c.cols[1].name), b = nameOf(c.cols[2].name), u = unitOf(c.cols[1].name), d = Math.min(4, Math.max(1, decOf(c)) + 1);
    assert.equal(r.reason, undefined, String(r.reason));
    says(r.report, ' (mean difference, ' + b + ' minus ' + a + ': ' + num(ref.bias, d) + ' ' + u + ', ' + ci(ref.biasCi, d) + ', t(' + ref.df + ') = ' + num(ref.t, 2) + ', ' + pRep(ref.p) + '). 95% limits of agreement: ' + num(ref.lower, d) + ' to ' + num(ref.upper, d) + ' ' + u
      + ' (' + ci(ref.lowerCi, d) + ' for the lower limit, ' + ci(ref.upperCi, d) + ' for the upper). ' + nStart(ref.n) + ' complete pairs were analysed' + (ref.left ? '; ' + ref.left + ' mice were left out because a value was missing.' : '.'), c.name);
    says(r.report, [c.cols[2].name, num(ref.means[1], d), num(ref.sds[1], d)].join('\t'));
    says(r.report, ref.left ? nStart(ref.n) + ' of ' + ref.entered + ' mice had both measurements and were used' : 'All ' + ref.n + ' mice had both measurements and were used.');
    says(r.si, 'Shape of the differences: ' + (!ref.shapiro ? 'Not judged: with ' + ref.n + ' pairs' : (ref.shapiro.p < 0.05 ? 'Evidence that they depart from a normal distribution, so the limits of agreement may not hold 95% of the differences' : 'Consistent with a normal distribution') + ' (Shapiro-Wilk W' + NB + '=' + NB + num(ref.shapiro.w, 2) + ', ' + pRep(ref.shapiro.p) + ')'), c.name);
    says(r.si, '(slope ' + num(ref.slope.estimate, 3) + ', 95% CI ' + num(ref.slope.ci[0], 3) + ' to ' + num(ref.slope.ci[1], 3) + ', ' + pRep(ref.slope.p) + ')', c.name);
    says(r.si, 'Bias, ' + b + ' minus ' + a + ': ' + num(ref.bias, d) + ' ' + u + ' (' + ci(ref.biasCi, d) + ')\nSD of the differences: ' + num(ref.sd, d) + ' ' + u + '\nLower limit of agreement: ' + num(ref.lower, d) + ' ' + u + ' (' + ci(ref.lowerCi, d) + ')\nUpper limit of agreement: ' + num(ref.upper, d) + ' ' + u + ' (' + ci(ref.upperCi, d) + ')', c.name);
    if (ref.log) says(r.si, 'On the log scale: ratio, ' + b + ' to ' + a + ': ' + num(ref.log.ratio, 3) + ' (95%' + NB + 'CI ' + num(ref.log.ratioCi[0], 3) + ' to ' + num(ref.log.ratioCi[1], 3) + ')\nOn the log scale: limits of agreement of the ratio: ' + num(ref.log.lower, 3) + ' to ' + num(ref.log.upper, 3));
    says(r.si, ref.left ? 'Missing values: ' + ref.left + ' mice were left out because a value was missing. The analysis used the ' + ref.n + ' complete pairs; nothing was filled in or estimated' : 'Missing values: None: all ' + ref.n + ' mice have both measurements, and all were used');
    says(r.si, 'Mice: ' + ref.entered + ' entered (U01 to U' + String(ref.entered).padStart(2, '0') + '); ' + (ref.left ? ref.n : 'all ' + ref.n) + ' with both measurements analysed');
    says(r.si, 'Test: Bland-Altman analysis: the mean difference between the two methods (the bias)');
    assert.equal(r.fig.ok, true); const [o, dd] = JSON.parse(r.fig.svg.replace(/^<svg>|<\/svg>$/g, ''))[0];
    assert.equal(o.graph, 'agreement'); near(dd.ba.meanDiff, ref.bias, 'bias in Figure 1'); assert.equal(dd.ba.points.length, ref.n);
    assert.equal(r.word[0].filter(x => x.kind === 'figure').length, 1);
    assert.doesNotMatch(r.report + r.si, /\u2014|undefined|NaN|\[object/);
  }
});

test('the pages before the run read the two columns, count a unit only with both values, and Run is not stopped', () => {
  for (const [c, ref] of cases) {
    const x = before('blandaltman', c), all = flat(x.pick);
    assert.equal(x.d.own, true); assert.equal(x.b.ok, true); assert.equal(x.b.unit.n, ref.n);
    /* an "NA" is a missing value before the run too, as the hand-over reads it: the unit is not counted and Run is not stopped */
    assert.equal(x.used.length, ref.n, c.name); assert.equal(x.stop, null, c.name);
    says(all, 'Your data Columns Pairs Values Left out or died ' + c.cols[1].name + ', ' + c.cols[2].name + ' '); says(all, 'Compare two methods'); assert.doesNotMatch(all, /Compare groups/);
    says(flat(x.confirm), 'You chose: Bland-Altman limits of agreement');
    assert.deepEqual(x.checks, [[true, 'Both methods on each mouse'], [true, 'One pair per mouse'], [true, 'Numeric values']]);
  }
});

test('refusals: a wrong number of columns, unequal columns, too few pairs and no spread are said, nothing is run in their place', async () => {
  const v = n => ({ name: 'v' + n, values: [1, 2, 3, 4] }), Ad = require(path.join(WEB, 'engine-adapter.js'));
  assert.deepEqual([F.fits('blandaltman', [v(1)]), F.fits('blandaltman', [v(1), { name: 'b', values: [1] }]), F.fits('blandaltman', [v(1), v(2)]), F.fits('blandaltman', 'x')], ['test_needs_two_variables', 'unaligned_pairs', null, 'test_not_in_adapter']);
  for (const [a, b, why] of [[[1, 2], [3, 4], 'fewer_than_3_pairs'], [[1, 2, 3, 4], [2, 3, 4, 5], 'no_spread']]) {
    const r = await Ad.run(await A(), { ok: true, id: 'blandaltman', input: [{ name: 'a', values: a }, { name: 'b', values: b }], unit: { n: a.length, rows: a.length } });
    assert.equal(r.primary.result.ok, false); assert.equal(r.primary.result.reason, why);
  }
});

test('names from a file reach the page as text, never as HTML', async () => {
  const evil = '<img src=x onerror=alert(1)>', c = plain(cases[0][0]); c.cols[1].name = evil + ' (g)'; c.cols[2].name = '<b>y</b> (g)';
  const { root } = await page('blandaltman', c), seen = [];
  (function w(n) { if (!n || typeof n !== 'object') return; if (n.attrs) for (const k of Object.keys(n.attrs)) if (k === 'html' || k === 'innerHTML' || (/^on/.test(k) && n.attrs[k] !== 'fn')) seen.push(k); for (const k of n.kids || []) w(k); })(root);
  assert.deepEqual(seen, []); assert.ok(flat(root).includes('<b>y</b> read higher than ' + evil + ' on average'));
  assert.doesNotMatch(fs.readFileSync(path.join(WEB, 'families', 'blandaltman.js'), 'utf8').replace(/^\s*\/\/.*$/gm, ''), /innerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/);
});

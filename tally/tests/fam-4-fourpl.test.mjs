// The dose-response result family (job fam-4, 29 Nov 2026; source/web/families/fourpl.js): the four-parameter logistic curve and its EC50 on the
// Result page, in All the details and in the report. Every number shown is compared with the engine and with R (tests/fam-4-refs.R: the same
// curve fitted by nls from drc's LL.4 fit, the profile-likelihood interval by its own search; R 4.3.3) to 1e-6, on the five data sets of
// tests/fam-4-cases.json, one of them with two units that lack a dose or a response. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { CASES, REFS, H, WEB, NB, page, report, before, texts, find, flat, near, num, sig3, says, pReport, pSay, nStart, pShown, plain, A } from './fam-4-render.mjs';
// changed 6 Dec 2026 on Daniel's words (job figure-words; design/raw/2026-12-05-daniel-sheet-panel-figures-report-review-stop-chat-session_01UZiJVCuHyTSv8Uu18GMX1r.txt): "you can give the < 0.001 in the main and the actual number in brackets"

const require = createRequire(import.meta.url), R = require(path.join(WEB, 'families', 'registry.js')), F = R.of('fourpl');
const cases = CASES.fourpl.map((c, i) => [c, REFS.fourpl[i]]);
const nameOf = s => s.replace(/\s*\([^)]*\)\s*$/, ''), unitOf = s => (/\(([^)]*)\)\s*$/.exec(s) || ['', ''])[1];
const decOf = c => Math.max(0, ...c.cols[2].cells.map(v => (/\.(\d+)$/.exec(v) || ['', ''])[1].length));
const pRep = (p, inner) => 'P ' + pSay(p, inner);
/* drc's LL.4: with b below zero the curve runs from c at low doses to d at high doses */
const ends = ref => (ref.b < 0 ? { low: 'c', high: 'd' } : { low: 'd', high: 'c' });
const ecCi = (ref, u) => '95%' + NB + 'CI ' + sig3(ref.ec50Ci[0]) + ' to ' + sig3(ref.ec50Ci[1]) + ' ' + u;
const ec = (c, ref, u, plain) => (plain ? ' (EC50, the ' + nameOf(c.cols[1].name).toLowerCase() + ' giving half of the full change: ' + sig3(ref.ec50) + ' ' + u + ', ' : ' (EC50 ' + sig3(ref.ec50) + ' ' + u + ', ') + ecCi(ref, u) + (plain ? ').' : '; four-parameter logistic curve).');
const lead = (c, ref) => { const e = ends(ref); return nameOf(c.cols[2].name) + (ref[e.high] > ref[e.low] ? ' rose with ' : ' fell with ') + nameOf(c.cols[1].name).toLowerCase() ; };

test('the family registers fourpl with its plan words, and says whether a result is the planned one', async () => {
  assert.equal(R.of('fourpl').id, 'fourpl');
  assert.deepEqual(plain(R.test('fourpl')), { input: { kind: 'variables' }, extra: [], report: true });
  assert.equal(R.name('fourpl'), 'Four-parameter logistic curve');
  assert.equal(F.planWords('fourpl', {}, x => x), 'Four-parameter logistic curve: the EC50 with its 95% profile-likelihood CI');
  assert.deepEqual(F.planCount('fourpl', { alpha: 0.05 }, x => x), { level: 'One EC50 with its 95% CI; no test', comparisons: 'No test: one EC50' });
  assert.equal(F.perUnit, undefined); assert.equal(F.plans({ id: 'fourpl' }, []), true); assert.equal(F.plans({ id: 'fourpl', reps: true }, []), false);
  const { pr } = await page('fourpl', cases[0][0]);
  assert.equal(F.plannedAs({ id: 'fourpl', alpha: 0.05 }, pr), true);
  assert.equal(F.plannedAs({ id: 'fourpl', alpha: 0.05 }, Object.assign({}, pr, { curve: Object.assign({}, pr.curve, { model: 'LL3' }) })), false, 'another curve is not the planned one');
});

test('the engine agrees with R to 1e-6 on every data set: the four estimates and their SE, the EC50 interval, the checks and the three-parameter curve', async () => {
  for (const [c, ref] of cases) {
    const { pr, b } = await page('fourpl', c), w = c.name, cv = pr.curve;
    assert.equal(pr.counts.total, ref.n, w); assert.equal(b.unit.leftMissing || 0, ref.left, w + ': units left out');
    for (const k of ['b', 'c', 'd']) { near(cv.estimates[k], ref[k], w + ' ' + k); near(cv.se[k], ref.se[k], w + ' SE of ' + k); }
    near(cv.estimates.e, ref.ec50, w + ' EC50'); near(cv.se.e, ref.se.e, w + ' SE of the EC50'); near(cv.sigma, ref.sigma, w + ' residual SD'); assert.equal(cv.df, ref.df);
    assert.equal(pr.effect.reported, true, w); near(pr.effect.estimate, ref.ec50, w + ' EC50'); near(pr.effect.ci[0], ref.ec50Ci[0], w + ' EC50 lower'); near(pr.effect.ci[1], ref.ec50Ci[1], w + ' EC50 upper');
    const lof = pr.checks.find(q => q.id === 'lack_of_fit'); near(lof.value, ref.lackOfFit.f, w + ' F'); assert.deepEqual(lof.df, ref.lackOfFit.df); near(lof.p, ref.lackOfFit.p, w + ' lack-of-fit P');
    const q = pr.sensitivity.result.ec50; near(q.estimate, ref.ll3.ec50, w + ' LL3 EC50'); near(q.ci[0], ref.ll3.ec50Ci[0], w + ' LL3 lower'); near(q.ci[1], ref.ll3.ec50Ci[1], w + ' LL3 upper');
    pr.doses.forEach((dd, i) => { assert.equal(dd.dose, ref.doses[i].dose); assert.equal(dd.n, ref.doses[i].n); near(dd.mean, ref.doses[i].mean, w + ' mean'); near(dd.sd, ref.doses[i].sd, w + ' SD'); });
    /* drc's own fit stops at its optimiser's default tolerance: it is within a fiftieth of a standard error of each estimate */
    ['b', 'c', 'd', 'e'].forEach((k, i) => assert.ok(Math.abs(cv.estimates[k] - ref.drc[i]) <= 0.02 * cv.se[k], w + ' drc ' + k));
  }
});

test('the Result page: the sentence, the table, the checks and All the details show R\'s numbers', async () => {
  for (const [c, ref] of cases) {
    const { pr, root } = await page('fourpl', c), u = unitOf(c.cols[1].name), yu = unitOf(c.cols[2].name), d = Math.min(4, decOf(c) + 1), e = ends(ref);
    assert.equal(texts(find(root, 'div', 'rtext')[0].kids[0]).join(''), lead(c, ref) + ec(c, ref, u, true), c.name);   /* plain words (6 Dec 2026): the curve named in All the details */
    assert.deepEqual(find(find(root, 'table', 'rtab')[0], 'tr').map(r => texts(r)), [['Curve', 'Estimate', 'SE'], ['Plateau at low doses (' + yu + ')', num(ref[e.low], d), num(ref.se[e.low], d)],
      ['Plateau at high doses (' + yu + ')', num(ref[e.high], d), num(ref.se[e.high], d)], ['Slope (b)', num(ref.b, 2), num(ref.se.b, 2)]], c.name);
    const all = flat(root), lof = pr.checks.find(q => q.id === 'lack_of_fit'), pl = R.P.text(lof.p, lof.shown, lof.belowFloor);
    says(all, 'Fit of the curve:  ' + (ref.lackOfFit.p < 0.05 ? 'the curve does not follow the mean response at each dose, so its EC50 may mislead' : 'the curve did not depart significantly from the mean response at each dose') + ' (F(' + ref.lackOfFit.df.join(', ') + ')' + NB + '=' + NB + num(ref.lackOfFit.f, 2) + ', P = ' + pl + ').', c.name);
    pShown(pl, ref.lackOfFit.p, c.name + ' lack-of-fit P');
    assert.doesNotMatch(texts(find(root, 'div', 'rbody')[0]).join(' '), /More than one fit/, 'kept for All the details');
    const alld = flat(find(root, 'details', 'alld')[0]);
    says(alld, 'Entered ' + ref.entered + ' mice'); says(alld, 'Analysed ' + ref.n + ' mice');
    ref.doses.forEach(q => says(alld, [sig3(q.dose), q.n, num(q.mean, d), num(q.sd, d)].join(' '), c.name + ' doses'));
    says(alld, 'Model Four-parameter logistic curve, fitted by least squares; no test');
    says(alld, 'EC50 ' + sig3(ref.ec50) + ' ' + u + ', 95%' + NB + 'CI ' + sig3(ref.ec50Ci[0]) + ' to ' + sig3(ref.ec50Ci[1]) + ' ' + u + ' Interval method profile likelihood Plateau at low doses ' + num(ref[e.low], d) + ' (SE ' + num(ref.se[e.low], d) + ') Plateau at high doses '
      + num(ref[e.high], d) + ' (SE ' + num(ref.se[e.high], d) + ') Slope (b) ' + num(ref.b, 2) + ' (SE ' + num(ref.se.b, 2) + ') Residual SD ' + num(ref.sigma, d) + ' (' + ref.df + ' degrees of freedom) Curve y = c + (d − c) / (1 + exp(b (ln x − ln EC50)))', c.name);
    says(alld, 'With the plateau c fixed at zero (three estimates) EC50 ' + sig3(ref.ll3.ec50) + ' ' + u + ', 95%' + NB + 'CI ' + sig3(ref.ll3.ec50Ci[0]) + ' to ' + sig3(ref.ll3.ec50Ci[1]) + ' ' + u, c.name);
    assert.doesNotMatch(all, /P value|Significance level/, 'no test, so no P for the curve');
    const miss = find(root, 'p', 'noteline').filter(x => x.attrs['data-missing']);
    if (ref.left) { assert.equal(miss.length, 1); assert.equal(miss[0].attrs.text, ref.left + ' mice left out: a value is missing'); } else assert.equal(miss.length, 0);
  }
});

test('the figure: every reading, the fitted curve through R\'s estimates, the EC50 and its interval', async () => {
  for (const [c, ref] of cases) {
    const { root } = await page('fourpl', c), fig = find(root, 'figure', 'rfig')[0], svg = find(fig, 'div', 'svgbox')[0].attrs.svg;
    assert.equal((svg.match(/<circle /g) || []).length, ref.n, c.name + ': a point for each reading');
    assert.match(svg, /data-line="curve"/); assert.match(svg, /data-line="ec50"/); assert.match(svg, /data-line="ec50-ci"/);
    /* the line is the engine's curve: where it crosses the EC50 it is half-way between the two plateaus (R's c and d) */
    const pts = [...svg.match(/<path d="([^"]+)"[^>]*data-line="curve"/)[1].matchAll(/[ML]([\d.]+) ([\d.]+)/g)].map(m => [Number(m[1]), Number(m[2])]);
    assert.equal(pts.length, 81); const ecx = Number(/<line x1="([\d.]+)"[^>]*data-line="ec50"/.exec(svg)[1]);
    const ys = [...svg.matchAll(/<text x="68\.0" y="([\d.]+)"[^>]*>([−\d.]+)<\/text>/g)].map(m => [Number(m[1]) - 5, Number(m[2].replace('−', '-'))]);
    const toY = v => ys[0][0] + (ys[ys.length - 1][0] - ys[0][0]) * (v - ys[0][1]) / (ys[ys.length - 1][1] - ys[0][1]);
    const k = pts.findIndex(q => q[0] >= ecx), yAt = pts[k - 1][1] + (pts[k][1] - pts[k - 1][1]) * (ecx - pts[k - 1][0]) / (pts[k][0] - pts[k - 1][0]);
    assert.ok(Math.abs(yAt - toY((ref.c + ref.d) / 2)) < 1.5, c.name + ': the curve at the EC50 is the mean of the plateaus (' + yAt + ', ' + toY((ref.c + ref.d) / 2) + ')');
    says(flat(fig), 'Figure 1.  ' + c.cols[2].name + ' against ' + c.cols[1].name.replace(/^./, x => x.toLowerCase()) + ', on a log scale (n = ' + ref.n + ' mice). Each dot is one mouse. Line: the fitted four-parameter logistic curve. Dashed line: the EC50; shaded: its 95% CI.');
    if (c.name === 'falling-with-a-zero-dose') assert.match(svg, /text-anchor="middle">0<\/text>/, 'a dose of zero has its own place on the log axis');
  }
});

test('the report: Results, the checks, the effect sizes and the data hold R\'s numbers; Figure 1 is the same curve', async () => {
  for (const [c, ref] of cases) {
    const r = await report('fourpl', c), u = unitOf(c.cols[1].name), d = Math.min(4, decOf(c) + 1), e = ends(ref);
    assert.equal(r.reason, undefined, String(r.reason));
    says(r.report, lead(c, ref) + ec(c, ref, u, false) + ' ' + nStart(ref.n) + ' mice were analysed' + (ref.left ? '; ' + ref.left + ' mice were left out because a dose or a response was missing.' : '.'), c.name);
    says(r.report, ['Plateau at low doses (' + unitOf(c.cols[2].name) + ')', num(ref[e.low], d), num(ref.se[e.low], d)].join('\t')); says(r.report, ['Slope (b)', num(ref.b, 2), num(ref.se.b, 2)].join('\t'));
    says(r.report, nStart(ref.entered) + ' mice (Mus musculus; W01 to W' + String(ref.entered).padStart(2, '0') + ') were studied, at ' + ref.doses.length + ' doses.');
    says(r.report, ref.left ? nStart(ref.n) + ' of ' + ref.entered + ' mice had a dose and a response and were used' : 'All ' + ref.n + ' mice had a dose and a response and were used.');
    says(r.si, 'Fit of the curve: ' + (ref.lackOfFit.p < 0.05 ? 'The curve does not follow the mean response at each dose, so its EC50 may mislead' : 'The curve did not depart significantly from the mean response at each dose') + ' (F(' + ref.lackOfFit.df.join(', ') + ')' + NB + '=' + NB + num(ref.lackOfFit.f, 2) + ', ' + pRep(ref.lackOfFit.p) + ')', c.name);
    says(r.si, 'EC50: ' + sig3(ref.ec50) + ' ' + u + ', 95%' + NB + 'CI ' + sig3(ref.ec50Ci[0]) + ' to ' + sig3(ref.ec50Ci[1]) + ' ' + u + '\nInterval method: profile likelihood\nPlateau at low doses: ' + num(ref[e.low], d) + ' (SE ' + num(ref.se[e.low], d) + ')\nPlateau at high doses: ' + num(ref[e.high], d) + ' (SE ' + num(ref.se[e.high], d)
      + ')\nSlope (b): ' + num(ref.b, 2) + ' (SE ' + num(ref.se.b, 2) + ')\nResidual SD: ' + num(ref.sigma, d) + ' (' + ref.df + ' degrees of freedom)', c.name);
    says(r.si, 'With the plateau c fixed at zero (three estimates): EC50 ' + sig3(ref.ll3.ec50) + ' ' + u + ', 95%' + NB + 'CI ' + sig3(ref.ll3.ec50Ci[0]) + ' to ' + sig3(ref.ll3.ec50Ci[1]) + ' ' + u);
    says(r.si, ref.left ? 'Missing values: ' + ref.left + ' mice were left out because a dose or a response was missing. The analysis used the ' + ref.n + ' mice that remain; nothing was filled in or estimated' : 'Missing values: None: all ' + ref.n + ' mice have a dose and a response, and all were used');
    says(r.si, 'Mice: ' + ref.entered + ' entered (W01 to W' + String(ref.entered).padStart(2, '0') + '); ' + (ref.left ? ref.n : 'all ' + ref.n) + ' with a dose and a response analysed');
    says(r.si, 'Test: A four-parameter logistic curve (two plateaus, a slope and the EC50), fitted by least squares; the EC50 has a 95% profile-likelihood CI. No test is made.');
    says(r.si, 'Doses and unit: ' + ref.doses.length + ' doses, ' + ref.n + ' mice in all');
    assert.equal(r.fig.ok, true); assert.match(r.fig.svg, /^<svg width="120mm" height="72.5mm" viewBox=/); assert.equal((r.fig.svg.match(/<circle /g) || []).length, ref.n); assert.match(r.fig.svg, /data-line="curve"/);
    assert.equal(r.word[0].filter(x => x.kind === 'figure').length, 1);
    assert.doesNotMatch(r.report + r.si, /\u2014|undefined|NaN|\[object/);
  }
});

test('the pages before the run read the dose and the response, count a unit only with both, and Run is not stopped', () => {
  for (const [c, ref] of cases) {
    const x = before('fourpl', c), all = flat(x.pick);
    assert.equal(x.d.own, true); assert.equal(x.b.ok, true); assert.equal(x.used.length, ref.n, c.name); assert.equal(x.stop, null, c.name);
    says(all, 'Your data Columns Doses Readings Values Left out or died ' + c.cols[1].name + ', ' + c.cols[2].name + ' ' + ref.doses.length + ' ' + ref.n + ' Numbers None Fit a dose-response curve');
    assert.doesNotMatch(all, /Compare groups/); says(flat(x.confirm), 'You chose: Four-parameter logistic curve');
    assert.deepEqual(x.checks, [[true, 'Five doses or more'], [true, 'Numeric values'], [true, 'No dose below zero']]);
  }
  const few = plain(cases[0][0]); few.cols[1].cells = few.cols[1].cells.map(v => (Number(v) > 3 ? '3' : v));
  assert.deepEqual(before('fourpl', few).checks[0], [false, 'Five doses or more'], 'four doses: Run test stays off');
});

/* the next three results have no R reference: the engine reports no EC50, and the page says why (the engine's own numbers) */
const sheet = (dose, y) => ({ name: 'x', cols: [{ name: 'Well', cells: dose.map((_, i) => 'W' + (i + 1)) }, { name: 'Dose (nM)', cells: dose.map(String) }, { name: 'Response (%)', cells: y.map(String) }], roles: cases[0][0].roles });
const D10 = [1, 1, 3, 3, 10, 10, 30, 30, 100, 100];
test('no EC50 is reported where the data do not pin it down, where the curve cannot be identified, or where it lies outside the doses: the page says which', async () => {
  const open = await page('fourpl', sheet(D10, [2.1, 1.8, 2.4, 2.0, 3.1, 2.9, 6.2, 5.8, 14.9, 16.1]));
  assert.equal(open.pr.effect.reported, false); assert.equal(open.pr.effect.reason, 'ec50_not_pinned');
  assert.equal(texts(find(open.root, 'div', 'rtext')[0].kids[0]).join(''), 'No EC50 is reported for Response against dose: the data do not pin it down, so its 95% CI has no end on at least one side.');
  const svg = find(find(open.root, 'figure', 'rfig')[0], 'div', 'svgbox')[0].attrs.svg;
  assert.match(svg, /data-line="curve"/); assert.doesNotMatch(svg, /data-line="ec50/);
  says(flat(find(open.root, 'details', 'alld')[0]), 'EC50, fitted but not reported ' + sig3(open.pr.effect.unreported.estimate) + ' nM'); assert.doesNotMatch(flat(open.root), /Interval method/);
  const flatLine = await page('fourpl', sheet(D10, [10.2, 9.8, 10.1, 9.9, 10.3, 9.7, 10.0, 10.2, 9.9, 10.1]));
  assert.equal(flatLine.pr.effect.reason, 'curve_not_identifiable');
  assert.equal(texts(find(flatLine.root, 'div', 'rtext')[0].kids[0]).join(''), 'No EC50 is reported for Response against dose: the data cannot tell the plateaus and the slope of the curve apart.');
  assert.equal(find(flatLine.root, 'table', 'rtab').length, 1, 'only the table of doses in All the details: no estimates are listed');
  assert.doesNotMatch(find(find(flatLine.root, 'figure', 'rfig')[0], 'div', 'svgbox')[0].attrs.svg, /data-line/);
  /* outside the doses: the engine's result for the first data set with its EC50 marked as the engine marks one that lies outside (ancova.mjs fourpl) */
  const base = await page('fourpl', cases[0][0]), pr = base.p.result.primary.result;
  pr.effect = { kind: 'ec50', reported: false, estimate: null, reason: 'ec50_outside_doses', unreported: { estimate: 250, ci: [120, 900] } }; pr.checks.find(q => q.id === 'ec50_within_doses').outcome = 'outside';
  const host = { replaceChildren(...n) { this.kids = n; } }; base.ctx.TallyResult.render(host, { project: base.p, save() {} });
  assert.equal(texts(find(host.kids[0], 'div', 'rtext')[0].kids[0]).join(''), 'No EC50 is reported for Response against dose: the fitted value, 250 nM, lies outside the doses tested (0.1 to 100 nM).');
  const r = await report('fourpl', sheet(D10, [2.1, 1.8, 2.4, 2.0, 3.1, 2.9, 6.2, 5.8, 14.9, 16.1]));
  says(r.report, 'No EC50 is reported for Response against dose: the data do not pin it down'); assert.doesNotMatch(r.fig.svg, /data-line="ec50/);
});

test('refusals: fewer than five doses, a curve that cannot be fitted and columns that are not two lists are said, nothing is run in their place', async () => {
  assert.deepEqual([F.fits('fourpl', { dose: [1], y: [1] }), F.fits('fourpl', [1]), F.fits('fourpl', { dose: [1] }), F.fits('fourpl', { dose: [1, 2], y: [1] })], [null, 'test_not_in_adapter', 'test_needs_dose_and_response', 'columns_differ_in_length']);
  const Ad = require(path.join(WEB, 'engine-adapter.js'));
  for (const [dose, y, why] of [[[1, 1, 10, 10, 100, 100], [1, 2, 5, 6, 9, 9], 'fewer_than_5_doses'], [D10, [5.2, 4.6, 9.9, 10.4, 15.3, 14.8, 19.6, 20.5, 25.1, 24.7], 'curve_not_fitted']]) {
    const r = await Ad.run(await A(), { ok: true, id: 'fourpl', input: { dose, y }, unit: { n: y.length, rows: y.length } });
    assert.equal(r.primary.result.ok, false); assert.equal(r.primary.result.reason, why);
  }
  const c = plain(cases[0][0]); c.cols[1].cells[4] = 'high';
  assert.equal(H.build({ cols: c.cols, labels: { cols: c.roles, sheet: { layout: 'long' } }, chosen: { id: 'fourpl' }, options: {} }).reason, 'values_not_numbers');
});

test('names from a file reach the page as text, and are escaped in the drawn figure', async () => {
  const evil = '<img src=x onerror=alert(1)>', c = plain(cases[0][0]); c.cols[1].name = evil + ' (nM)'; c.cols[2].name = '<b>y</b> (%)';
  const { root } = await page('fourpl', c), seen = [];
  (function w(n) { if (!n || typeof n !== 'object') return; if (n.attrs) for (const k of Object.keys(n.attrs)) if (k === 'html' || k === 'innerHTML' || (/^on/.test(k) && n.attrs[k] !== 'fn')) seen.push(k); for (const k of n.kids || []) w(k); })(root);
  assert.deepEqual(seen, []); assert.ok(flat(root).includes('<b>y</b> rose with ' + evil));
  const svg = find(find(root, 'figure', 'rfig')[0], 'div', 'svgbox')[0].attrs.svg;
  assert.doesNotMatch(svg, /<img|<b>/); assert.match(svg, /&lt;img src=x onerror=alert\(1\)&gt; \(nM\)/);
  assert.doesNotMatch(fs.readFileSync(path.join(WEB, 'families', 'fourpl.js'), 'utf8').replace(/^\s*\/\/.*$/gm, ''), /innerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/);
});

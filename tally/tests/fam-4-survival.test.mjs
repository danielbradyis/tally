// The survival result family (job fam-4, 29 Nov 2026; source/web/families/survival.js): Kaplan-Meier curves with the log-rank test on the
// Result page, in All the details and in the report. Every number shown is compared with the engine and with R (tests/fam-4-refs.R:
// survival's survfit, survdiff, coxph and cox.zph, survRM2's restricted mean time; R 4.3.3) to 1e-6, on the five data sets of
// tests/fam-4-cases.json, one of them with two units that lack an event answer. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { CASES, REFS, H, WEB, NB, page, report, before, texts, find, flat, near, num, says, pReport, pSay, pSaySI, nStart, pShown, plain, A } from './fam-4-render.mjs';
// changed 6 Dec 2026 on Daniel's words (job figure-words; design/raw/2026-12-05-daniel-sheet-panel-figures-report-review-stop-chat-session_01UZiJVCuHyTSv8Uu18GMX1r.txt): "you can give the < 0.001 in the main and the actual number in brackets"

const require = createRequire(import.meta.url), R = require(path.join(WEB, 'families', 'registry.js')), F = R.of('kaplanmeier');
const cases = CASES.kaplanmeier.map((c, i) => [c, REFS.kaplanmeier[i]]);
const list = v => [].concat(v);
/* numbers as the family writes them */
const ratio = v => (v !== 0 && Math.abs(v) < 0.1 ? String(Number(v.toPrecision(2))) : num(v, 2));
/* the paper-style sentences of the Result page and the report (2026-12-13) */
/* a significant two-group result with both medians reached: the shorter-lived group is named first, the medians in that order */
const shortOf = ref => (ref.groups.length === 2 && ref.p < 0.05 && ref.median.every(v => v !== null) && ref.median[0] !== ref.median[1] ? (ref.median[1] < ref.median[0] ? 1 : 0) : -1);
const medText = (ref, c, dec) => { const u = /\((\w+)\)$/.exec(c.cols[2].name)[1], m = ref.median.map(v => time(v, dec)), k = ref.groups.length; if (shortOf(ref) === 1) m.reverse();
  if (m.every(v => v === 'not reached')) return k === 2 ? 'median not reached in either group' : 'median not reached in any group';
  const w = v => (v === 'not reached' ? v : v + ' ' + u);
  return k === 2 ? 'median ' + w(m[0]) + ' vs ' + w(m[1]) : 'median ' + ref.groups.map((g, i) => g + ' ' + w(m[i])).join(', '); };
const leadOf = ref => { const k = ref.groups.length, sig = ref.p < 0.05, sh = shortOf(ref); if (sh >= 0) return 'Survival was shorter in the ' + ref.groups[sh] + ' group than in the ' + ref.groups[1 - sh] + ' group'; return k === 2 ? 'Survival ' + (sig ? 'differed' : 'did not differ significantly') + ' between the ' + ref.groups[0] + ' and ' + ref.groups[1] + ' groups' : 'Survival ' + (sig ? 'differed' : 'did not differ significantly') + ' among the ' + k + ' groups'; };
const hrSentence = (ref, lo, hi, h) => (lo > 1 || hi < 1 ? 'The hazard was ' + (h > 1 ? 'higher' : 'lower') + ' in the ' + ref.groups[1] + ' group than in the ' + ref.groups[0] + ' group (hazard ratio ' + ratio(h) + ', 95% CI ' + ratio(lo) + ' to ' + ratio(hi) + ').'
  : 'The hazard ratio for the ' + ref.groups[1] + ' group compared with the ' + ref.groups[0] + ' group was ' + ratio(h) + ' (95% CI ' + ratio(lo) + ' to ' + ratio(hi) + ').');
const time = (v, dec) => (v === null ? 'not reached' : String(+v.toFixed(Math.min(4, dec + 1))));
const pPage = t => R.P.text(t.p, t.shown, t.belowFloor);
const decOf = c => Math.max(0, ...c.cols[2].cells.map(v => (/\.(\d+)$/.exec(v) || ['', ''])[1].length));

test('the family registers kaplanmeier with its plan words, and says whether a result is the planned one', async () => {
  assert.equal(R.of('kaplanmeier').id, 'survival');
  assert.deepEqual(plain(R.test('kaplanmeier')), { input: { kind: 'variables' }, extra: [], report: true });
  assert.equal(R.name('kaplanmeier'), 'Kaplan-Meier curves and the log-rank test');
  assert.equal(F.planWords('kaplanmeier', {}, x => x), 'Kaplan-Meier curves with the log-rank test, two-sided');
  assert.deepEqual(F.planCount('kaplanmeier', { alpha: 0.05 }, (s, v) => s.replace('{a}', v ? v.a : '')), { level: 'Significance level 0.05, one log-rank test of all the groups', comparisons: 'One log-rank test' });
  assert.deepEqual(F.planCompares(), { control: '', pairs: 1 });
  assert.equal(F.perUnit, undefined, 'one row a unit');
  const choice = { id: 'kaplanmeier', k: 2, factors: 'one' };
  assert.equal(F.plans(choice, ['a', 'b']), true);
  assert.equal(F.plans(Object.assign({ cluster: true }, choice), ['a', 'b']), false, 'units that share a holder are not run on this page yet');
  assert.equal(F.plans(Object.assign({ blocks: ['day'] }, choice), ['a', 'b']), false);
  const { pr } = await page('kaplanmeier', cases[0][0]);
  assert.equal(F.plannedAs({ id: 'kaplanmeier', alpha: 0.05 }, pr), true);
  assert.equal(F.plannedAs({ id: 'kaplanmeier', alpha: 0.01 }, pr), false);
});

test('the engine agrees with R to 1e-6 on every data set: the log-rank test, the medians, the hazard ratios, the checks and the curves', async () => {
  for (const [c, ref] of cases) {
    const { pr, b } = await page('kaplanmeier', c), w = c.name;
    assert.equal(b.unit.n, ref.n.reduce((s, v) => s + v, 0), w); assert.equal(b.unit.leftMissing || 0, ref.left, w + ': units left out');
    assert.deepEqual(pr.groups.map(g => g.name), ref.groups); assert.deepEqual(pr.groups.map(g => g.n), ref.n); assert.deepEqual(pr.groups.map(g => g.events), ref.events);
    near(pr.test.value, ref.chisq, w + ' chi-square'); assert.equal(pr.test.df, ref.df); near(pr.test.p, ref.p, w + ' P');
    pr.test.observed.forEach((v, i) => assert.equal(v, ref.observed[i])); pr.test.expected.forEach((v, i) => near(v, ref.expected[i], w + ' expected'));
    pr.groups.forEach((g, i) => {
      for (const [got, want, what] of [[g.median, ref.median[i], 'median'], [g.medianCi[0], ref.medianLower[i], 'median lower'], [g.medianCi[1], ref.medianUpper[i], 'median upper']])
        if (want === null) assert.equal(got, null, w + ' ' + what + ' is not reached'); else near(got, want, w + ' ' + what);
    });
    const each = pr.effect.each || [pr.effect];
    assert.equal(each.length, ref.df); near(pr.effect.level, ref.level, w + ' level of the intervals');
    each.forEach((q, i) => { near(q.estimate, list(ref.hr)[i], w + ' hazard ratio'); near(q.ci[0], list(ref.hrLower)[i], w + ' HR lower'); near(q.ci[1], list(ref.hrUpper)[i], w + ' HR upper'); });
    const ph = pr.checks.find(q => q.id === 'proportional_hazards');
    near(ph.value, ref.ph.chisq, w + ' PH chi-square'); assert.equal(ph.df, ref.ph.df); near(ph.p, ref.ph.p, w + ' PH P');
    const rm = pr.sensitivity.result; near(rm.horizon, ref.horizon, w + ' horizon');
    rm.differences.forEach((q, i) => { near(q.estimate, ref.rmst[i].estimate, w + ' RMST difference'); near(q.ci[0], ref.rmst[i].ci[0], w + ' RMST lower'); near(q.ci[1], ref.rmst[i].ci[1], w + ' RMST upper'); near(q.p, ref.rmst[i].p, w + ' RMST P'); });
    /* the curves (options.curve): at each time with an event, R's survival, limits and number at risk; a censored time where R has one */
    pr.groups.forEach((g, i) => {
      const cv = g.curve, rc = ref.curve[i], at = cv.time.map((t, k) => k).filter(k => cv.events[k] > 0);
      assert.deepEqual(at.map(k => cv.time[k]), list(rc.time), w + ' event times'); assert.deepEqual(at.map(k => cv.atRisk[k]), list(rc.atRisk), w + ' at risk');
      at.forEach((k, q) => { near(cv.survival[k], list(rc.survival)[q], w + ' S(t)');
        for (const [got, want] of [[cv.lower[k], list(rc.lower)[q]], [cv.upper[k], list(rc.upper)[q]]]) if (want === null || want === 'NA') assert.ok(!Number.isFinite(got)); else near(got, want, w + ' limit of S(t)'); });
      assert.deepEqual(cv.time.filter((t, k) => cv.censored[k] > 0), list(rc.censoredAt), w + ' censored times');
    });
  }
});

test('the engine gives the curves only when asked (options.curve): without it the result is what it was, and nothing else changes with it', async () => {
  const E = await A();
  for (const [c] of cases) {
    const { b } = await page('kaplanmeier', c), plainRun = await E.kaplanmeier(b.input, b.options), withCurve = await E.kaplanmeier(b.input, Object.assign({ curve: true }, b.options));
    assert.ok(plainRun.groups.every(g => !('curve' in g)), c.name + ': no curve unless asked');
    assert.deepEqual(plain(Object.assign({}, withCurve, { groups: withCurve.groups.map(({ curve, ...g }) => g) })), plain(plainRun), c.name);
    for (const g of withCurve.groups) { const n = g.curve.time.length; assert.ok(n > 0 && ['survival', 'lower', 'upper', 'atRisk', 'events', 'censored'].every(k => g.curve[k].length === n));
      assert.equal(g.curve.events.reduce((s, v) => s + v, 0), g.events); assert.equal(g.curve.censored.reduce((s, v) => s + v, 0), g.censored); assert.equal(g.curve.atRisk[0], g.n); }
  }
});

test('the Result page: the sentences, the table, the check and All the details show R\'s numbers', async () => {
  for (const [c, ref] of cases) {
    const { pr, root } = await page('kaplanmeier', c), dec = decOf(c), k = ref.groups.length, sig = ref.p < 0.05;
    const [para] = find(root, 'div', 'rtext')[0].kids, said = texts(para).join(''), stat = 'χ²(' + ref.df + ') = ' + num(ref.chisq, 2) + ', ' + R.P.bound('P = ' + pPage(pr.test));
    const lead = leadOf(ref);
    const hrs = list(ref.hr).map((h, i) => [ratio(h), ratio(list(ref.hrLower)[i]) + ' to ' + ratio(list(ref.hrUpper)[i])]);
    const second = k === 2 ? hrSentence(ref, list(ref.hrLower)[0], list(ref.hrUpper)[0], list(ref.hr)[0])
      : 'Compared with ' + ref.groups[0] + ', the hazard ratios were ' + hrs.map((h, i) => ref.groups[i + 1] + ' ' + h[0] + ' (' + h[1] + ')').join('; ') + ' (' + String(+(ref.level * 100).toFixed(2)) + '% CI' + (k > 2 ? ', Bonferroni-adjusted for the ' + (k - 1) + ' comparisons' : '') + ').';
    /* plain words (job plain-words, 6 Dec 2026): the finding with its P; the log-rank χ² and the Bonferroni adjustment in All the details */
    assert.equal(said, R.P.main(lead + ' (' + medText(ref, c, dec) + '; P = ' + pPage(pr.test) + '). ') + second, c.name);
    const alld0 = texts(find(root, 'details', 'alld')[0]).join(' ');
    assert.ok(alld0.includes('χ²(' + ref.df + ')') && alld0.includes(num(ref.chisq, 2)), c.name + ' χ² in All the details');
    if (k > 2) assert.ok(alld0.includes('Bonferroni'), c.name);
    pShown(pPage(pr.test), ref.p, c.name + ' log-rank P');
    /* the table: n, events, censored and the median with its interval, as R's survfit gives them */
    const [tab] = find(root, 'table', 'rtab'), rows = find(tab, 'tr').map(r => texts(r));
    assert.deepEqual(rows[0], [c.cols[1].name, 'n', 'Events', 'Censored', 'Median ' + c.cols[2].name.replace(/^./, x => x.toLowerCase()).replace(/ \(/, ' (').replace(/\)$/, ')') + ', 95% CI']);
    ref.groups.forEach((g, i) => assert.deepEqual(rows[i + 1], [g, String(ref.n[i]), String(ref.events[i]), String(ref.n[i] - ref.events[i]),
      time(ref.median[i], dec) + ' (' + time(ref.medianLower[i], dec) + ' to ' + time(ref.medianUpper[i], dec) + ')'], c.name + ' ' + g));
    const all = flat(root);
    says(all, 'Proportional hazards:  ' + (ref.ph.p < 0.05 ? 'the hazard ratio changed over time, so it is an average over the follow-up' : 'the hazard ratio did not change significantly over time') + ' (χ²(' + ref.ph.df + ') = ' + num(ref.ph.chisq, 2) + ', P = ' + R.P.two(ref.ph.p) + ').', c.name);
    /* All the details */
    const alld = flat(find(root, 'details', 'alld')[0]), n = ref.n.reduce((s, v) => s + v, 0);
    says(alld, 'Entered ' + ref.entered + ' mice'); says(alld, 'Analysed ' + n + ' mice');
    ref.groups.forEach((g, i) => says(alld, g + ' ' + ref.observed[i] + ' ' + num(ref.expected[i], 2), c.name + ' observed and expected'));
    says(alld, 'Test Log-rank test, two-sided Statistic χ²(' + ref.df + ') = ' + num(ref.chisq, 2) + ' P value ' + pPage(pr.test) + ' Significance level 0.05');
    hrs.forEach((h, i) => says(alld, 'Hazard ratio, ' + ref.groups[i + 1] + ' against ' + ref.groups[0] + ' ' + h[0] + ', ' + String(+(ref.level * 100).toFixed(2)) + '% CI ' + h[1]));
    list(ref.rmst).forEach((q, i) => says(alld, R.P.bound('up to ' + time(ref.horizon, dec) + ' ' + /\((\w+)\)$/.exec(c.cols[2].name)[1] + ' (' + ref.groups[i + 1] + ' minus ' + ref.groups[0] + ') ' + num(q.estimate, dec + 1) + ' (' + String(+(ref.level * 100).toFixed(2)) + '% CI ' + num(q.ci[0], dec + 1) + ' to ' + num(q.ci[1], dec + 1) + '; P = ' + pPage(pr.sensitivity.result.differences[i]) + ')'), c.name + ' restricted mean'));
    /* units left out because a value is missing: counted, in one line */
    const miss = find(root, 'p', 'noteline').filter(x => x.attrs['data-missing']);
    if (ref.left) { assert.equal(miss.length, 1); assert.equal(miss[0].attrs.text, ref.left + ' mice left out: a value is missing'); } else assert.equal(miss.length, 0);
  }
});

test('the figure: a step at each event with R\'s survival and limits, a tick at each censored time, and the numbers at risk under the axis', async () => {
  for (const [c, ref] of cases) {
    const { root, ctx } = await page('kaplanmeier', c), fig = find(root, 'figure', 'rfig')[0], [o, d] = JSON.parse(find(fig, 'div', 'svgbox')[0].attrs.svg.replace(/^<svg>|<\/svg>$/g, ''));
    assert.equal(o.graph, 'survival'); assert.equal(o.words.atRisk, 'Number at risk');
    assert.deepEqual(d.curve.groups.map(g => g.group), ref.groups);
    d.curve.groups.forEach((g, i) => {
      const rc = ref.curve[i];
      const steps = g.steps.filter(s => !s.end), last = Math.max(...c.cols[2].cells.filter((v, r) => c.cols[1].cells[r] === g.group && v !== '' && c.cols[3].cells[r] !== '').map(Number));
      assert.deepEqual(steps.map(s => s.t), list(rc.time)); steps.forEach((s, q) => near(s.s, list(rc.survival)[q], c.name + ' step'));
      /* the curve runs level to the group's last time when that is a censored one */
      assert.equal(g.steps[g.steps.length - 1].t, last, c.name + ' the curve ends at the last time followed'); if (g.steps.length > steps.length) assert.equal(g.steps[g.steps.length - 1].s, steps.length ? steps[steps.length - 1].s : 1);
      assert.deepEqual(g.censorMarks.map(m => m.t), list(rc.censoredAt), c.name + ' censor ticks');
    });
    assert.match(d.xTitle, /\(\w+\)$/); assert.equal(d.yTitle, 'Proportion event-free');
    says(flat(fig), 'Figure 1.  Kaplan-Meier curves of the ' + ref.groups.length + ' groups (' + ref.groups.map((g, i) => g + ' n' + NB + '=' + NB + ref.n[i]).join(', ') + '). Each step down is an event; each tick is one or more mice censored at that time. Shaded: 95% CI.');
  }
  /* with the figure code's own axis times, the number still at risk at each is the count of units whose time is that or later */
  const [c] = cases[0], src = fs.readFileSync(path.join(WEB, 'families', 'survival.js'), 'utf8');
  const { ctx, p } = await page('kaplanmeier', c);
  ctx.TallyFigures.relate = { times: () => [0, 10, 20, 30, 40] };
  const host = { replaceChildren(...n) { this.kids = n; } }; ctx.TallyResult.render(host, { project: p, save() {} });
  const d = JSON.parse(find(find(host.kids[0], 'figure', 'rfig')[0], 'div', 'svgbox')[0].attrs.svg.replace(/^<svg>|<\/svg>$/g, ''))[1];
  const tm = c.cols[2].cells.map(Number), g = c.cols[1].cells;
  d.curve.groups.forEach(q => assert.deepEqual(q.atRisk, [0, 10, 20, 30, 40].map(t => ({ t, nRisk: tm.filter((v, i) => g[i] === q.group && v >= t).length })), 'at risk in ' + q.group));
  assert.doesNotMatch(src.replace(/^\s*\/\/.*$/gm, ''), /innerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/);
});

test('the report: Results, the checks, the effect sizes and the data hold R\'s numbers; Figure 1 is the curves; Table S1 has the event column', async () => {
  for (const [c, ref] of cases) {
    const r = await report('kaplanmeier', c), dec = decOf(c), k = ref.groups.length, n = ref.n.reduce((s, v) => s + v, 0), lvl = String(+(ref.level * 100).toFixed(2));
    assert.equal(r.reason, undefined, String(r.reason));
    const P = 'P ' + pSay(ref.p, true);
    says(r.report, leadOf(ref) + ' (' + medText(ref, c, dec) + '; log-rank χ²(' + ref.df + ') = ' + num(ref.chisq, 2) + ', ' + P + ').', c.name);
    list(ref.hr).forEach((h, i) => says(r.report, k === 2 ? hrSentence(ref, list(ref.hrLower)[i], list(ref.hrUpper)[i], h)
      : ref.groups[i + 1] + ' ' + ratio(h) + ' (' + ratio(list(ref.hrLower)[i]) + ' to ' + ratio(list(ref.hrUpper)[i]) + ')', c.name));
    says(r.report, ref.left ? nStart(n) + ' mice were analysed; ' + ref.left + ' mice were left out because a time or an event answer was missing.' : nStart(n) + ' mice were analysed.', c.name);
    ref.groups.forEach((g, i) => says(r.report, [g, ref.n[i], ref.events[i], ref.n[i] - ref.events[i], time(ref.median[i], dec) + ' (' + time(ref.medianLower[i], dec) + ' to ' + time(ref.medianUpper[i], dec) + ')'].join('\t'), c.name));
    says(r.report, nStart(ref.entered) + ' mice (Mus musculus; S01 to S' + String(ref.entered).padStart(2, '0') + ') were studied, in ' + k + ' groups: ');
    says(r.report, ref.left ? nStart(n) + ' of ' + ref.entered + ' mice had a time and an event answer and were used' : 'All ' + n + ' mice had a time and an event answer and were used.');
    says(r.si, 'Proportional hazards: ' + (ref.ph.p < 0.05 ? 'The hazard ratio changed over time, so it is an average over the follow-up' : 'The hazard ratio did not change significantly over time') + ' (χ²(' + ref.ph.df + ') = ' + num(ref.ph.chisq, 2) + ', P ' + (ref.ph.p < 0.0001 ? '< 0.0001' : '= ' + pReport(ref.ph.p)) + ')', c.name);
    says(r.si, 'Censoring: ' + (n - ref.events.reduce((s, v) => s + v, 0)) + ' of ' + n + ' mice were censored.');
    list(ref.hr).forEach((h, i) => says(r.si, 'Hazard ratio, ' + ref.groups[i + 1] + ' against ' + ref.groups[0] + ': ' + ratio(h) + ' (' + lvl + '% CI ' + ratio(list(ref.hrLower)[i]) + ' to ' + ratio(list(ref.hrUpper)[i]) + (k > 2 ? '; Bonferroni-adjusted for the ' + (k - 1) + ' comparisons' : '') + ')'));
    list(ref.rmst).forEach((q, i) => says(r.si, ref.groups[i + 1] + ' minus ' + ref.groups[0] + '): ' + num(q.estimate, dec + 1) + ' (' + lvl + '% CI ' + num(q.ci[0], dec + 1) + ' to ' + num(q.ci[1], dec + 1) + '; P ' + pSaySI(q.p, true) + ')', c.name));
    says(r.si, ref.left ? 'Missing values: ' + ref.left + ' mice were left out because a time or an event answer was missing. The analysis used the ' + n + ' mice that remain; nothing was filled in or estimated' : 'Missing values: None: all ' + n + ' mice have a time and an event answer, and all were used');
    says(r.si, 'Mice: ' + ref.entered + ' entered (S01 to S' + String(ref.entered).padStart(2, '0') + '); ' + (ref.left ? n : 'all ' + n) + ' with a time and an event answer analysed');
    says(r.si, 'Test: Survival was described with Kaplan-Meier curves, and the groups were compared over the whole follow-up with the log-rank test (two-sided).');
    /* Table S1: the group, the time and the event answer of every unit entered */
    says(r.si, ['Mouse', c.cols[1].name, c.cols[2].name, c.cols[3].name].join('\t'));
    says(r.si, ['S01', c.cols[1].cells[0], Number(c.cols[2].cells[0]).toFixed(dec), c.cols[3].cells[0]].join('\t'));
    /* Figure 1: the same curves, for the screen, A4 and Word */
    assert.equal(r.fig.ok, true); const [o, d] = JSON.parse(r.fig.svg.replace(/^<svg>|<\/svg>$/g, ''))[0];
    assert.equal(o.graph, 'survival'); assert.deepEqual(d.curve.groups.map(g => g.steps.filter(s => !s.end).length), ref.curve.map(q => list(q.time).length));
    assert.equal(r.word[0].filter(x => x.kind === 'figure').length, 1, 'the Word file has Figure 1');
    assert.doesNotMatch(r.report + r.si, /\u2014|undefined|NaN|\[object/);
  }
});

test('the pages before the run read the three columns, count a unit only with its time and its event answer, and Run is not stopped', () => {
  for (const [c, ref] of cases) {
    const x = before('kaplanmeier', c), n = ref.n.reduce((s, v) => s + v, 0), all = flat(x.pick);
    assert.equal(x.d.own, true); assert.deepEqual(plain(x.d.order), ref.groups); assert.equal(x.used.length, n, c.name);
    assert.equal(x.b.ok, true); assert.equal(x.stop, null, c.name + ': the rows shown are the rows read');
    says(all, 'Your data Columns Groups Per group Values Left out or died ' + [c.cols[1].name, c.cols[2].name, c.cols[3].name].join(', ') + ' ' + ref.groups.join(', '));
    says(all, 'Compare the time to an event'); assert.doesNotMatch(all, /Compare groups/);
    says(flat(x.confirm), 'You chose: Kaplan-Meier curves and the log-rank test');
    assert.deepEqual(x.checks, [[true, 'One row per mouse'], [true, k(ref) === 2 ? 'Two groups' : k(ref) + ' groups'], [true, 'Times that are numbers, none below zero'], [true, 'The event answered yes or no']]);
  }
  function k(ref) { return ref.groups.length; }
  /* a sheet without a column that says whether the event happened: said, nothing run */
  const no = before('kaplanmeier', Object.assign({}, cases[0][0], { roles: [{ role: 'id' }, { role: 'given' }, { role: 'measure' }, { role: 'none' }] }));
  assert.equal(no.reason, 'Mark a group column, a time column and a column that says whether the event happened.');
  says(flat(no.pick), no.reason);
});

test('refusals: units that share a holder, one group and columns that are not three lists are refused with a reason; nothing is run in their place', async () => {
  const ok = { time: [1, 2, 3, 4], event: [1, 0, 1, 1], group: ['a', 'a', 'b', 'b'] };
  assert.deepEqual([F.fits('kaplanmeier', ok), F.fits('kaplanmeier', Object.assign({ cluster: ['v1', 'v1', 'v2', 'v2'] }, ok)), F.fits('kaplanmeier', Object.assign({}, ok, { group: ['a', 'a', 'a', 'a'] })), F.fits('kaplanmeier', [1]), F.fits('kaplanmeier', { time: [1] }), F.fits('kaplanmeier', Object.assign({}, ok, { time: [1] }))],
    [null, 'units_sharing_a_holder_not_run_yet', 'fewer_than_2_groups', 'test_not_in_adapter', 'test_needs_time_event_and_group', 'columns_differ_in_length']);
  const Ad = require(path.join(WEB, 'engine-adapter.js'));
  assert.deepEqual(await Ad.run(await A(), { ok: true, id: 'kaplanmeier', input: Object.assign({ cluster: ['v1', 'v1', 'v2', 'v2'] }, ok) }), { ok: false, reason: 'units_sharing_a_holder_not_run_yet' });
  /* a time left blank where the event is answered is the hand-over's own refusal (tests/handover.test.mjs case 19), unchanged */
  const c = plain(cases[0][0]); c.cols[2].cells[3] = '';
  assert.equal(H.build({ cols: c.cols, labels: { cols: c.roles, sheet: { layout: 'long' } }, chosen: { id: 'kaplanmeier' }, options: {} }).reason, 'blank_time');
});

test('names from a file reach the page as text, never as HTML', async () => {
  const evil = '<img src=x onerror=alert(1)>', c = plain(cases[3][0]); c.cols[1].name = evil; c.cols[2].name = '<b>t</b> (days)'; c.cols[1].cells = c.cols[1].cells.map(g => (g === 'N2' ? evil : g)); c.order = [evil, 'Mutant'];
  const { root } = await page('kaplanmeier', c), seen = [];
  (function w(n) { if (!n || typeof n !== 'object') return; if (n.attrs) for (const k of Object.keys(n.attrs)) if (k === 'html' || k === 'innerHTML' || (/^on/.test(k) && n.attrs[k] !== 'fn')) seen.push(k); for (const k of n.kids || []) w(k); })(root);
  assert.deepEqual(seen, []); assert.ok(flat(root).includes(evil + ' and Mutant'));
});

// The report writer (source/web/report-writer.js) on the silkworm diets study: the CSV through the engine adapter and
// the writer; key sentences checked against the round 20 pictures, every number against EXAMPLE.md and check.txt.
// Then ARRIVE: every field the writer feeds to arrive.js must be read by it (removing it must change its row).
// Data: docs/design/figure-style-compare-2026-11-19/src/ (silkworm-example.csv, check.txt);
// docs/mockups/shared-example-silkworm-2026-11-22/EXAMPLE.md.
// MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { load } from '../engine/results/index.mjs';
// changed 6 Dec 2026 on Daniel's words (job figure-words; design/raw/2026-12-05-daniel-sheet-panel-figures-report-review-stop-chat-session_01UZiJVCuHyTSv8Uu18GMX1r.txt): "don't start sentences with numbers"; "the methods written there is bad and not a coherent paragraph"; tables print P below 0.001 as "< 0.001"

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const Adapter = require('../source/web/engine-adapter.js');
require('../source/web/arrive.js');
const W = require('../source/web/report-writer.js');
const ref = path.join(here, '..', 'docs', 'design', 'figure-style-compare-2026-11-19', 'src');
const example = fs.readFileSync(path.join(here, '..', 'docs', 'mockups', 'shared-example-silkworm-2026-11-22', 'EXAMPLE.md'), 'utf8');
const check = fs.readFileSync(path.join(ref, 'check.txt'), 'utf8');
const rows = fs.readFileSync(path.join(ref, 'silkworm-example.csv'), 'utf8').trim().split(/\r?\n/).slice(1).map(l => l.split(','));
const diet = rows.map(r => r[1]), order = ['Leaf', 'Blend', 'Pellet'];

const A = await load();
const results = {
  silk: await Adapter.analyse(A, { groups: diet, values: rows.map(r => +r[3] / +r[2] * 100), order }),
  cocoon: await Adapter.analyse(A, { groups: diet, values: rows.map(r => r[2]), order }),
};
const plan = {
  title: 'Silkworm diets', species: 'silkworm', latin: 'Bombyx mori', unit: { one: 'larva', many: 'larvae' },
  housing: 'alone', kept: 'reared', factor: { one: 'diet', many: 'diets', on: 'on', arrive: 'fed' }, noControl: true,
  measures: [
    { key: 'silk', name: 'Silk productivity', unit: '%', calc: 'silk shell weight divided by cocoon weight, times 100',
      formula: 'silk shell weight / cocoon weight × 100', define: 'silk shell weight as a percentage of cocoon weight' },
    { key: 'cocoon', name: 'Cocoon weight', unit: 'g', unitWord: 'gram' },
  ],
};
const data = {
  entered: 18, ids: 'W01 to W18', measuredNoun: 'weights', measured: ['Cocoon weight', 'Silk shell weight'], leftOut: [],
  software: { tally: '1.0', engine: '1.0' },
  table: { columns: [{ name: 'Larva' }, { name: 'Diet' }, { name: 'Cocoon', unit: 'g', decimals: 3 }, { name: 'Silk shell', unit: 'g', decimals: 3 }, { name: 'Silk productivity', unit: '%', decimals: 3 }],
    rows: rows.map(r => [r[0], r[1], r[2], r[3], +r[3] / +r[2] * 100]) },
};
const report = W.report(plan, results, data), si = W.si(plan, results, data);
const R = W.text(report), S = W.text(si);
const has = (t, s) => assert.ok(t.includes(s), `missing: "${s}"\n--- in ---\n${t}`);

test('the report: sections and the sentences of picture S-1', () => {
  /* Changed 5 Dec 2026 on Daniel, 5 Dec 2026 (design/raw/2026-12-05-daniel-merge-both-p-value-choice-species-italics-polish-job-...): "If no sealed plan exists, remove the Plan text completely and start directly with Methods": no Plan section without a sealed plan (was: "Not known. No plan was entered ...") */
  assert.deepEqual(report.sections.map(s => s.id), ['methods', 'results']);
  assert.ok(!R.includes('No plan was entered'));
  has(R, 'Eighteen silkworm larvae (Bombyx mori; W01 to W18) were studied, 6 on each of 3 diets: Leaf, Blend and Pellet. Each larva was reared alone, so the larva was the unit of analysis. Silk productivity (%) is silk shell weight divided by cocoon weight, times 100. All 18 values were used. Silk productivity and cocoon weight were analysed with Welch\'s ANOVA in Tally 1.0.');
  /* changed 5 Dec 2026 (job report-figures) on Daniel's words (design/raw/2026-12-05-daniel-polish-screenshots-review-*): "effect sizes always go in when
     they're there" (Hedges' g beside each difference; Table 2 gives every pair's difference and g) and "wrap the text of the headers, silk productivity,
     percent, then wrap the text, put the mean and 95% CI part underneath it" */
  has(R, "Silk productivity was higher on Blend and on Pellet than on Leaf; Blend and Pellet did not differ significantly (mean difference, Pellet minus Blend: −0.011 percentage points, 95% CI −1.566 to 1.544; Hedges' g = −0.01, 95% CI −1.05 to 1.04; t(8.61) = −0.02, P = 0.99). Cocoon weight did not differ significantly between diets (mean difference, Blend minus Leaf: −0.037 g, 95% CI −0.143 to 0.068; Hedges' g = −0.42, 95% CI −1.47 to 0.65; t(9.76) = −0.79, P = 0.89; Pellet minus Blend: 0.062 g, 95% CI −0.045 to 0.169; Hedges' g = 0.69, 95% CI −0.41 to 1.76; t(9.69) = 1.29, P = 0.68; Pellet minus Leaf: 0.025 g, 95% CI −0.090 to 0.139; Hedges' g = 0.25, 95% CI −0.80 to 1.30; t(9.99) = 0.48, P = 0.89).");
  has(R, "P values are Holm-adjusted for the three pairs. The 95% CIs are for each pair alone and are not adjusted; the P values are. The difference and Hedges' g of every pair, each with its 95% CI, are in Table 2. Hedges' g uses the pooled SD of the two groups in each pair.");
  has(R, 'Diet | Larvae | Silk productivity (%)\nmean (95% CI) | Cocoon weight (g)\nmean (95% CI)');
  has(R, "Welch's t-test,\npair of diets | Difference\n(95% CI) | Hedges' g\n(95% CI) | P");
  has(R, 'Figure 1.');
  /* Changed 5 Dec 2026 on Daniel's words (design/raw/2026-12-05-daniel-merge-both-p-value-choice-species-italics-polish-job-...): "in generated
     reports and legends write the full italicised binomial on first mention (e.g. Bombyx mori)"; a legend stands alone, so it names the species again */
  has(R, "Silk productivity (A) and cocoon weight (B) of silkworm larvae (Bombyx mori) on three diets. Silk productivity is silk shell weight as a percentage of cocoon weight. Each dot is one larva, reared alone (n = 6 larvae per diet). Bracket: mean and 95% CI. Brackets above: Welch's t-test for each pair of diets, Holm-adjusted P.");
  // the Latin name and P are italic runs
  const methods = report.sections[0].paragraphs[0];
  assert.ok(methods.some(r => r.italic && r.text === 'Bombyx mori'));
  assert.ok(report.sections[1].paragraphs[0].some(r => r.italic && r.text === 'P'));
  assert.deepEqual(report.sections[1].screenOnly, [1]);
});

test('every mean, interval and P in the report matches EXAMPLE.md and check.txt', () => {
  const t1 = report.sections[1].tables[0].rows, t2 = report.sections[1].tables[1].rows;
  for (const [key, col] of [['silk', 2], ['cocoon', 3]]) {
    const line = check.split(/\r?\n/).find(l => l.startsWith(key + ':'));
    for (const m of line.matchAll(/(\w+): mean (\S+) \[(\S+), (\S+)\]/g)) {
      const cell = `${m[2]} (${m[3]} to ${m[4]})`;
      const r = t1.find(x => x[0] === m[1]);
      assert.equal(r[col], cell, `${key} ${m[1]}`);
      assert.equal(r[1], '6');
      assert.ok(example.includes(`${m[1]} ${cell}`), `EXAMPLE.md has ${m[1]} ${cell}`);
    }
    /* Table 2 since 5 Dec 2026 (job report-figures; Daniel: "effect sizes always go in when they're there"): a block of rows per measure,
       "Blend minus Leaf" in the place of "Leaf and Blend", P in the last column */
    const block = key === 'silk' ? t2.slice(1, 4) : t2.slice(5, 8);
    for (const m of line.matchAll(/(\w+)-(\w+) (\d\.\d+)/g)) {
      const r = block.find(x => x[0] === `${m[2]} minus ${m[1]}`);
      assert.equal(r[3], m[3], `${key} ${m[1]}-${m[2]}`);
      assert.ok(example.includes(`${m[1]} and ${m[2]} ${m[3]}`));
    }
  }
  assert.deepEqual(t2.map(r => r[0]), ['Silk productivity (percentage points)', 'Blend minus Leaf', 'Pellet minus Blend', 'Pellet minus Leaf', 'Cocoon weight (g)', 'Blend minus Leaf', 'Pellet minus Blend', 'Pellet minus Leaf']);
});

test('the SI: sections of picture S-9, each line says what was found, what it means and what was done', () => {
  assert.deepEqual(si.sections.map(s => s.id), ['how', 'checks', 'robust', 'effect', 'data', 'software']);
  has(S, 'Supplementary information');
  has(S, 'Question: Whether the three diets differ in silk productivity and in cocoon weight');
  has(S, 'Groups and unit: 3 diets, 6 larvae each. Each larva was reared alone; thus, each larva is the experimental unit');
  has(S, "Test: Welch's ANOVA (F(2, 9.58) = 10.45), then Welch's t-test for each of the 3 pairs of diets, with Holm's adjustment of P. Welch's test compares groups without assuming equal spread");
  // no stamp, no Plan row (Daniel, 3 Dec 2026, raw/2026-12-03-daniel-drop-not-known-nothing-sealed-*)
  assert.ok(!S.includes('Plan:') && !S.includes('Nothing was sealed'), 'an unstamped analysis has no Plan row');
  has(S, 'Independence: Each larva was reared alone. No averaging was needed; the larva is the unit');
  // spread: the SDs are computed from the rows (allowed as data, Round 21); the model line of Round 20
  const sd = a => { const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)); };
  const by = (f) => order.map(d => rows.filter(r => r[1] === d).map(f));
  const sdS = by(r => +r[3] / +r[2] * 100).map(sd), sdC = by(r => +r[2]).map(sd);
  const ratio = a => (Math.max(...a) / Math.min(...a)).toFixed(1);
  has(S, `Spread: SD of silk productivity: Leaf ${sdS[0].toFixed(2)}, Blend ${sdS[1].toFixed(2)}, Pellet ${sdS[2].toFixed(2)} (%); largest over smallest ${ratio(sdS)}. Cocoon weight: ${sdC.map(x => x.toFixed(2)).join(', ')} (g); ratio ${ratio(sdC)}. The spread differed a little, which Welch's test allows, so it was kept`);
  // 6 larvae per diet, 3 diets: fewer than 4 x 3 = 12 per group, so the engine does not run the shape check (engine-fix-3a round 1;
  // docs/jobs/engine-review-2026-11-29/verify-out-smallnorm/REPORT.md). The line says so.
  // Before: 'silk productivity W = 0.96, P = 0.5281' and "No sign that the data depart from a normal shape, so Welch's test was kept."
  // Daniel's words (29 Nov 2026): "Normality check: not run. With {n} {units} in the smallest group, this check cannot reliably tell normal from non-normal data."
  has(S, 'Normality check: not run. With 6 larvae in the smallest group, this check cannot reliably tell normal from non-normal data');
  assert.doesNotMatch(S, /non-normal data\.\./);
  assert.equal(S.split('Normality').length - 1, 1, 'the word Normality once on the screen');   // no "Normality: Normality check"
  { const b7 = W.arrive(plan, results, data).find(r => r.id === '7b'); has(b7.text, 'Normality check: not run. With 6 larvae in the smallest group, this check cannot reliably tell normal from non-normal data.'); assert.doesNotMatch(b7.text, /undefined|\.\./); }
  assert.doesNotMatch(S, /depart from a normal shape|W = NaN|W = undefined/);
  has(S, "Several pairs: Three pairs are compared per measure, so a small P can arise by chance. Holm's adjustment was applied to the P of each pair; an overall P is not adjusted");
  has(S, 'Missing values: None: all 18 larvae have both weights, and all were used');
  has(S, 'Extra checks, not planned in advance');
  has(S, 'These repeat the comparison with methods that assume less about the shape of the data to check whether the main conclusion is sensitive to the statistical method.');
  has(S, "Both agree with Welch's t-test: the same pairs differ (Leaf and Blend; Leaf and Pellet). So the conclusion does not depend on the method; it stands as reported, and nothing was changed");
  has(S, "Both agree with Welch's t-test: no pair differed significantly.");
  has(S, 'Silk productivity (%): Leaf 12.396 (95% CI 10.972 to 13.820), Blend 15.407 (14.448 to 16.367), Pellet 15.396 (13.927 to 16.866). Leaf is lower. Blend and Pellet did not differ significantly');
  has(S, 'Cocoon weight (g): Leaf 1.760 (1.668 to 1.853), Blend 1.723 (1.644 to 1.802), Pellet 1.785 (1.690 to 1.880). No pair differed significantly, and the intervals overlap');
  has(S, "Hedges' g: Silk productivity: Blend minus Leaf: 2.40 (95% CI 0.90 to 3.84)");
  has(S, 'Larvae: 18 entered (W01 to W18), 6 per diet; all 18 analysed');
  has(S, 'Calculated: Silk productivity (%) = silk shell weight / cocoon weight × 100, by the sheet (Table S1)');
  has(S, 'Tally 1.0 (statistics engine 1.0).');
  has(S, 'Table S1. The 18 larvae: cocoon weight, silk shell weight and calculated silk productivity.');
  assert.equal(si.table.rows.length, 18);
  assert.deepEqual(si.table.rows[0], ['W01', 'Leaf', '1.721', '0.193', (0.193 / 1.721 * 100).toFixed(3)]);
  // rejected tests are never listed; no em dashes; no raw numbers with needless decimals
  for (const t of ["Student", 'one-way ANOVA', 'Games-Howell', 'Dunnett']) assert.ok(!S.includes(t) && !R.includes(t), `lists ${t}`);
  assert.ok(!(S + R).includes(String.fromCharCode(0x2014)), 'em dash');
  assert.ok(!/\d\.\d{5,}/.test(S + R), 'needless decimals');
});

test('left-out values say whether excluded entirely or from a point onward; unknowns say "not known"', async () => {
  const vals = rows.map((r, i) => (i === 4 ? '' : +r[3] / +r[2] * 100));
  const res = { silk: await Adapter.analyse(A, { groups: diet, values: vals, order }) };
  const p1 = Object.assign({}, plan, { measures: [plan.measures[0]], housing: undefined });
  const d1 = Object.assign({}, data, { leftOut: [{ id: 'W05', group: 'Leaf', entirely: true, reason: 'the cocoon was damaged' }], software: undefined });
  const t = W.text(W.si(p1, res, d1)), r = W.text(W.report(p1, res, d1));
  has(t, 'W05 (Leaf): left out entirely, because the cocoon was damaged.');
  has(t, 'The analysis used the 17 values that remain; nothing was filled in or estimated');
  has(t, 'Independence: Not known: how the larvae were housed was not entered.');
  has(t, 'Tally not known.');
  has(r, 'Seventeen of 18 values were used');
  const d2 = Object.assign({}, d1, { leftOut: [{ id: 'W05', group: 'Leaf', from: 'day 9', reason: 'it stopped feeding' }] });
  has(W.text(W.si(p1, res, d2)), 'W05 (Leaf): left out from day 9 onward; its earlier values were kept, because it stopped feeding.');
  const d3 = Object.assign({}, d1, { leftOut: [{ id: 'W05' }] });
  has(W.text(W.si(p1, res, d3)), 'W05: whether left out entirely or from a point onward is not known, because not known.');
});

test('the unit is named only when it is known: shared housing never calls the larva the experimental unit', async () => {
  const res = { silk: await Adapter.analyse(A, { groups: diet, values: rows.map(r => +r[3] / +r[2] * 100), order }) };
  for (const housing of ['shared', undefined]) {
    const p = Object.assign({}, plan, { measures: [plan.measures[0]], housing });
    const t = W.text(W.si(p, res, data));
    assert.ok(!t.includes('experimental unit'), 'no unit named for ' + housing);
    has(t, 'How the larvae were housed is not known, so whether one could affect another is not known');
  }
});

test('every word goes through tr(): a translation table changes the text', () => {
  /* Changed 5 Dec 2026 (no Plan section without a sealed plan, Daniel, 5 Dec 2026 (design/raw/2026-12-05-daniel-merge-both-p-value-choice-species-italics-polish-job-...): "If no sealed plan exists, remove the Plan text completely and start directly with Methods"): the Plan section of a sealed plan is translated */
  globalThis.TALLY_STRINGS = { 'Plan': 'Plean', 'Sealed on {at}, before the data. The plan named the measures and the test used here, so the analysis was fixed in advance.': 'X' };
  try { const r = W.report(Object.assign({}, plan, { sealed: { at: '2026-11-20' } }), results, data); assert.equal(r.sections[0].heading, 'Plean'); assert.equal(r.sections[0].paragraphs[0], 'X'); }
  finally { delete globalThis.TALLY_STRINGS; }
});

test('ARRIVE: every field the writer maps is found by arrive.js (removing it changes its row)', () => {
  const sealedPlan = Object.assign({}, plan, { strain: 'Daizo', sex: 'both', primary: 'silk', direction: 'either', smallest: 10,
    sealed: { at: '2 November 2026, 14:02', fingerprint: 'a3f9c2d17e8b4c0a9f1e2d3c4b5a69788776655443322110' } });
  const full = W.arriveState(sealedPlan, results, data);
  const T = globalThis.TallyArrive;
  const base = T.fill(full);
  const at = (o, p) => p.split('.').reduce((x, k) => (x == null ? undefined : x[k]), o);
  for (const f of W.ARRIVE_FIELDS) {
    assert.notEqual(at(full, f.path), undefined, `${f.path} is mapped (from ${f.from})`);
    const cut = structuredClone(full);
    const ks = f.path.split('.'); delete at(cut, ks.slice(0, -1).join('.'))[ks[ks.length - 1]];
    const row = T.fill(cut).find(r => r.id === f.item), was = base.find(r => r.id === f.item);
    assert.ok(row.text !== was.text || row.status !== was.status, `${f.path}: removing it does not change ARRIVE ${f.item}, so arrive.js does not read that name`);
  }
  // a misspelt name is caught: feeding A.specie instead of A.species leaves 8a unchanged from "no species"
  const wrong = structuredClone(full); wrong.A.specie = wrong.A.species; delete wrong.A.species;
  assert.notEqual(T.fill(wrong).find(r => r.id === '8a').text, base.find(r => r.id === '8a').text);
  // the rows the study can fill are filled, and the tests stated are the engine's, not the mouse trial's
  const rowsA = W.arrive(sealedPlan, results, data), get = id => rowsA.find(r => r.id === id);
  assert.equal(get('1a').status, 'partly'); // asks why there is no control group: a Finish ARRIVE question
  assert.equal(get('8a').status, 'partly'); // age not known: asked in Finish ARRIVE
  for (const id of ['1b', '2a', '3b', '3c', '6a', '6b', '7a', '7b', '10a', '10b', '13']) assert.equal(get(id).status, 'filled', `ARRIVE ${id}: ${get(id).text}`);
  has(get('7a').text, "Welch's t-test for each of the 3 pairs of diets, with Holm's adjustment of P");
  assert.ok(!get('7a').text.includes('Games-Howell'));
  has(get('3b').text, 'No animals, units or values were excluded.');
  has(get('3c').text, 'Leaf, 6; Blend, 6; Pellet, 6');
  has(get('10b').text, 'Blend vs Leaf: 3.01 %');
  has(get('19').text, '2 November 2026, 14:02');
});

// job run-again-b (28 Nov 2026), step 0: what the Methods section holds today
test('step 0: with no list of runs, Methods is one paragraph and says nothing of earlier runs', () => {
  assert.equal(report.sections[0].paragraphs.length, 1);
  assert.ok(!/The test was changed|was run \d+ times/.test(R + S));
});

// job run-again-b: every run is said in one plain line (Daniel, 28 Nov 2026: "When a result is run again or the test
// changed, the report says so in one line; the full list stays in the project"). Times are local: midday, so the day holds.
const WHEN = /\d{1,2} Nov 2026, \d\d:\d\d/.source;
const run = (at, test, more) => Object.assign({ at, test, name: { welchanova: "Welch's ANOVA, then Welch's t-test for each pair with Holm's correction, two-sided", kruskal: "Kruskal-Wallis test, then Dunn's test for each pair with Holm's correction, two-sided" }[test] || test,
  alpha: 0.05, control: '', pairs: 3, p: 0.0123, shown: '', dataSha: 'ab12cd34ef56ab12cd34ef56' }, more);
const r1 = run('2026-11-20T12:00:00.000Z', 'welchanova'), r2 = run('2026-11-21T12:00:00.000Z', 'welchanova', { p: 0.0123 }), r3 = run('2026-11-23T12:00:00.000Z', 'kruskal', { p: 0.00004, reason: 'One group is far from bell-shaped' });

test('runs: none or one says nothing; the report is as before', () => {
  for (const runs of [undefined, null, [], [r1], 'x', [null, 3, {}]]) {
    assert.equal(W.runsLine(runs), '');
    assert.equal(W.runsTable(runs), null);
    assert.deepEqual(W.report(plan, results, Object.assign({}, data, { runs })), report);
  }
});

test('runs: the same test run again is said in one line, with the count and both times', () => {
  const line = W.runsLine([r1, r2]);
  assert.match(line, new RegExp(`^Welch's ANOVA was run 2 times, first on 20 Nov 2026, \\d\\d:\\d\\d and last on 21 Nov 2026, \\d\\d:\\d\\d\\. The result reported is the last run\\.$`));
  assert.match(W.runsLine([r1, r2, run('2026-11-22T12:00:00.000Z', 'welchanova', { reason: 'A value was corrected' })]), /was run 3 times.* Reason given: A value was corrected\.$/);
});

test('runs: a change of test names the first test, the test changed to, when, and the reason if one was given', () => {
  const line = W.runsLine([r1, r2, r3]);
  assert.match(line, new RegExp(`^The test was changed after a result had been seen: first Welch's ANOVA \\(20 Nov 2026, \\d\\d:\\d\\d\\), then Kruskal-Wallis test \\(23 Nov 2026, \\d\\d:\\d\\d\\)\\. Reason given: One group is far from bell-shaped\\.$`));
  assert.ok(!/Reason given/.test(W.runsLine([r1, Object.assign({}, r3, { reason: '' })])), 'no reason given: none is written');
  // a run again after the change keeps the change in the line, with the time of the change
  assert.match(W.runsLine([r1, r3, run('2026-11-25T12:00:00.000Z', 'kruskal')]), /then Kruskal-Wallis test \(23 Nov 2026/);
  // changed and changed back: each test in turn
  assert.match(W.runsLine([r1, r3, run('2026-11-25T12:00:00.000Z', 'welchanova')]), /^The test was changed after a result had been seen: first Welch's ANOVA \(20 Nov 2026, \d\d:\d\d\), then Kruskal-Wallis test \(23 Nov 2026, \d\d:\d\d\), then Welch's ANOVA \(25 Nov 2026, \d\d:\d\d\)\.$/);
  // more than four changes: the count, the first and the last
  const many = [0, 1, 2, 3, 4, 5].map(i => run(`2026-11-1${i}T12:00:00.000Z`, i % 2 ? 'kruskal' : 'welchanova'));
  assert.match(W.runsLine(many), /^The test was changed 5 times after a result had been seen: first Welch's ANOVA \(10 Nov 2026, \d\d:\d\d\), last Kruskal-Wallis test \(15 Nov 2026, \d\d:\d\d\)\.$/);
  // the same test with another significance level is a change, and the full wording is given
  assert.match(W.runsLine([r1, run('2026-11-22T12:00:00.000Z', 'welchanova', { alpha: 0.01 })]), /^The test was changed after a result had been seen: first Welch's ANOVA, then Welch's t-test for each pair/);
});

test('runs: the report carries the line in Methods as its own paragraph, and nowhere else', () => {
  const rep = W.report(plan, results, Object.assign({}, data, { runs: [r1, r3] }));
  assert.equal(rep.sections[0].paragraphs.length, 2);   // indices: no Plan section without a sealed plan (Daniel, 5 Dec 2026)
  assert.equal(rep.sections[0].paragraphs[1], W.runsLine([r1, r3]));
  assert.deepEqual(rep.sections[0].paragraphs[0], report.sections[0].paragraphs[0]);
  assert.deepEqual([rep.sections[1], rep.figure], [report.sections[1], report.figure]);
  assert.equal(W.text(rep).split('The test was changed').length, 2, 'said once');
});

test('runs: the full list has one row per run in order, with test, level, P, data fingerprint, and reasons only when one was given', () => {
  const t = W.runsTable([r1, r2, r3]);
  assert.equal(t.heading, 'Every run');
  assert.deepEqual(t.columns, ['Run', 'When', 'Test', 'Significance level', 'P value', 'Data fingerprint', 'Reason']);
  assert.deepEqual(t.rows.map(r => r[0]), ['1', '2', '3']);
  assert.match(t.rows[0][1], new RegExp('^' + WHEN + '$'));
  assert.deepEqual(t.rows[2].slice(2), ["Kruskal-Wallis test, then Dunn's test for each pair with Holm's correction, two-sided", '0.05', '< 0.001', 'AB12 CD34 EF56', 'One group is far from bell-shaped']);
  assert.equal(t.rows[0][4], '0.0123');
  assert.deepEqual(W.runsTable([r1, r2]).columns, ['Run', 'When', 'Test', 'Significance level', 'P value', 'Data fingerprint']);
  // what a damaged record does not hold is written "not known", never invented
  assert.deepEqual(W.runsTable([r1, { test: 'welch', at: 'nonsense' }]).rows[1], ['2', 'not known', "Welch's t-test", 'not known', 'not known', 'not known']);
});

// SHOW=1 node tests/report-writer.test.mjs prints the report, the SI and ARRIVE rows for a read-through
if (process.env.SHOW) {
  console.log(R + "\n=====\n" + S);
  for (const r of W.arrive(plan, results, data)) console.log(r.id, r.status, r.text);
}

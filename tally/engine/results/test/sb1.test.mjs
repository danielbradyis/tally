// Statistics batch 1 (8 Dec 2026): ratio statistics (1.26), Moses and Wald-Wolfowitz (2.12), AUDPS (3.20), residual
// checks (8.29), E-value (9.18), plate quality (11.2), Bowker and Stuart-Maxwell (13.9). References: refs-sb1.json, made by
// make_refs_sb1.py (NumPy, SciPy 1.18.1, statsmodels 0.15.0; exact rank-test P values by enumerating every arrangement).
// Tolerances: closed-form numbers 1e-10 relative; exact P values 1e-10 absolute; chi-square and t P values 1e-9 absolute.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs-sb1.json', import.meta.url), 'utf8'));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);
const A = await load();

test('1.26 ratio statistics: COD, PRD, means and COVs equal NumPy', () => {
  for (const [k, r] of REF.ratio.entries()) {
    const g = A.ratio_statistics({ numerator: r.numerator, denominator: r.denominator });
    assert.equal(g.ok, true);
    for (const f of ['median', 'mean', 'weightedMean', 'cod', 'prd', 'covMean', 'covMedian']) near(g[f], r[f], 1e-10, `case ${k} ${f}`);
  }
  assert.equal(A.ratio_statistics({ numerator: [1, 2], denominator: [1, 0] }).reason, 'denominator_not_positive');
  assert.equal(A.ratio_statistics({ numerator: [1, 2, 3], denominator: [1, 2] }).reason, 'lengths_differ');
  assert.equal(A.ratio_statistics({ numerator: [1, 2], denominator: [1, 2], extra: 1 }).reason, 'field_not_taken');
});

test('2.12 Moses: spans and exact P values equal full enumeration', () => {
  for (const [k, r] of REF.moses.entries()) {
    const g = A.moses([{ name: 'c', values: r.control }, { name: 'e', values: r.other }]);
    assert.equal(g.ok, true);
    assert.equal(g.untrimmed.span, r.span); assert.equal(g.trimmed.span, r.spanTrimmed); assert.equal(g.trimmed.trim, r.trim);
    near(g.untrimmed.p, r.p, 1e-10, `case ${k} p`); near(g.trimmed.p, r.pTrimmed, 1e-10, `case ${k} p trimmed`);
  }
  const r = REF.moses[0], g = A.moses([{ values: r.other }, { values: r.control }], { control: 1 });
  assert.equal(g.untrimmed.span, r.span);
  assert.equal(A.moses([{ values: [1, 2, 3] }, { values: [4] }], { trim: 1 }).reason, 'trim_leaves_fewer_than_2_controls');
  assert.equal(A.moses([{ values: [1, 2, 3] }]).reason, 'two_groups_needed');
  assert.deepEqual(A.moses([{ values: [1, 2, 3, 4] }, { values: [2, 5] }]).warnings, ['ties_between_groups']);
});

test('2.12 Wald-Wolfowitz: fewest and most runs over tied orders, exact P by enumeration, z', () => {
  for (const [k, r] of REF.runs.entries()) {
    const g = A.wald_wolfowitz([{ values: r.a }, { values: r.b }]);
    assert.equal(g.ok, true);
    assert.equal(g.fewest.runs, r.fewest, `case ${k} fewest`); assert.equal(g.most.runs, r.most, `case ${k} most`);
    near(g.fewest.p, r.pFewest, 1e-10, `case ${k} p fewest`); near(g.most.p, r.pMost, 1e-10, `case ${k} p most`);
    near(g.most.z, r.zMost, 1e-10, `case ${k} z`); near(g.most.pNormal, r.pNormalMost, 1e-9, `case ${k} p normal`);
    assert.equal(g.p, g.most.p);
    if (r.statsmodelsZ !== undefined && r.zMost < 0) near(g.most.z, r.statsmodelsZ, 1e-10, `case ${k} statsmodels z`);
  }
});

test('3.20 AUDPS, AUDPC and their standardised and relative forms', () => {
  for (const [k, r] of REF.audps.entries()) {
    const g = A.audps({ times: r.times, values: r.values }, { max: r.max });
    assert.equal(g.ok, true);
    for (const f of ['audpc', 'audps', 'sAudpc', 'sAudps', 'rAudpc', 'rAudps']) near(g.units[0][f], r[f], 1e-10, `case ${k} ${f}`);
  }
  assert.equal(A.audps({ times: [7, 14, 21, 28], values: [1, 5, 20, 45] }).spacing, 'equal');
  assert.equal(A.audps({ times: [0, 3, 10, 12, 20], values: [0, 2.5, 10, 30, 60] }).spacing, 'unequal');
  assert.equal(A.audps({ times: [1, 1, 2], values: [1, 2, 3] }).reason, 'times_not_increasing');
  assert.equal(A.audps({ times: [1, 2], values: [1, 200] }, { max: 100 }).reason, 'value_above_max');
  const two = A.audps({ times: [1, 2, 3], units: [{ name: 'a', values: [1, 2, 3] }, { name: 'b', values: [0, 0, 6] }] });
  assert.equal(two.units.length, 2); assert.equal(two.units[1].name, 'b');
});

test('8.29 Durbin-Watson, Breusch-Pagan (Koenker and original) and White equal statsmodels', () => {
  for (const [k, r] of REF.lmdiag.entries()) {
    const g = A.residual_checks({ y: r.y, x: r.x });
    assert.equal(g.ok, true);
    r.coef.forEach((c, j) => near(g.coefficients[j], c, 1e-9, `case ${k} coef ${j}`));
    near(g.durbinWatson, r.dw, 1e-10, `case ${k} dw`);
    near(g.breuschPagan.statistic, r.bp, 1e-9, `case ${k} bp`); near(g.breuschPagan.p, r.bpP, 1e-9, `case ${k} bp p`);
    near(g.breuschPaganOriginal.statistic, r.bpOrig, 1e-9, `case ${k} bp orig`); near(g.breuschPaganOriginal.p, r.bpOrigP, 1e-9, `case ${k} bp orig p`);
    near(g.white.statistic, r.white, 1e-9, `case ${k} white`); near(g.white.p, r.whiteP, 1e-9, `case ${k} white p`);
    assert.equal(g.breuschPagan.df, r.dfBP); assert.equal(g.white.df, r.dfWhite);
  }
  assert.equal(A.residual_checks({ y: [1, 2, 4], x: [1, 2, 3] }).reason, 'too_few_rows');
  assert.equal(A.residual_checks({ y: [1, 2, 3, 4, 5, 6], x: [1, 2, 3] }).reason, 'lengths_differ');
});

test('9.18 E-value: the paper\'s worked example and every effect measure', () => {
  const p = A.e_value({ measure: 'rr', estimate: 3.9, lower: 1.8, upper: 8.7 });
  near(p.eValue, 7.26, 0.002, 'paper E'); near(p.eValueLimit, 3.0, 0.005, 'paper limit');
  for (const [k, r] of REF.evalue.entries()) {
    const opt = r.rare === null || r.rare === undefined ? {} : { rare: r.rare };
    const g = A.e_value({ measure: r.measure, estimate: r.estimate, lower: r.lower, upper: r.upper, se: r.se }, opt);
    assert.equal(g.ok, true, JSON.stringify(g));
    near(g.eValue, r.eValue, 1e-12, `case ${k} E`); near(g.eValueLimit, r.eValueLimit, 1e-12, `case ${k} limit`);
  }
  assert.equal(A.e_value({ measure: 'or', estimate: 2 }).reason, 'rare_needed');
  assert.equal(A.e_value({ measure: 'rr', estimate: 2, lower: 2.5, upper: 3 }).reason, 'interval_not_around_estimate');
  assert.equal(A.e_value({ measure: 'smd', estimate: 0.3 }).reason, 'se_needed');
  assert.equal(A.e_value({ measure: 'rr', estimate: 2 }, { trueValue: 2 }).eValue, 1);
});

test('11.2 plate quality: Z\', robust Z\', S/B, signal window, drift and edge equal NumPy and SciPy', () => {
  const r = REF.plate, g = A.plate_quality({ wells: r.wells });
  assert.equal(g.ok, true);
  near(g.zPrime, r.zPrime, 1e-10, 'Z\''); near(g.robustZPrime, r.robustZPrime, 1e-10, 'robust Z\'');
  near(g.signalToBackground, r.sb, 1e-10, 'S/B'); near(g.signalWindow, r.sw, 1e-10, 'SW');
  near(g.drift.positive.byRow.slope, r.posRowSlope, 1e-10, 'drift slope'); near(g.drift.positive.byRow.p, r.posRowP, 1e-9, 'drift p');
  near(g.drift.positive.byRow.percentAcross, r.posRowPercent, 1e-10, 'drift percent');
  near(g.edge.ratio, r.edgeRatio, 1e-10, 'edge ratio'); near(g.edge.welch.t, r.edgeT, 1e-10, 'edge t');
  near(g.edge.welch.df, r.edgeDf, 1e-9, 'edge df'); near(g.edge.welch.p, r.edgeP, 1e-9, 'edge p');
  assert.equal(A.plate_quality({ wells: r.wells.filter(w => w.role !== 'positive') }).reason, 'positives_needed');
  assert.equal(A.plate_quality({ wells: [{ row: 0, column: 1, value: 1, role: 'sample' }] }).reason, 'bad_well');
});

test('13.9 Bowker symmetry and Stuart-Maxwell homogeneity equal statsmodels', () => {
  for (const [k, r] of REF.symmetry.entries()) {
    const g = A.symmetry(r.table);
    assert.equal(g.ok, true);
    near(g.bowker.statistic, r.bowker, 1e-10, `case ${k} bowker`); near(g.bowker.p, r.bowkerP, 1e-9, `case ${k} bowker p`); assert.equal(g.bowker.df, r.bowkerDf);
    near(g.stuartMaxwell.statistic, r.sm, 1e-10, `case ${k} sm`); near(g.stuartMaxwell.p, r.smP, 1e-9, `case ${k} sm p`); assert.equal(g.stuartMaxwell.df, r.smDf);
  }
  assert.equal(A.symmetry([[1, 2], [3]]).reason, 'table_not_square');
  assert.equal(A.symmetry([[1, 0], [0, 4]]).reason, 'no_pairs_off_the_diagonal');
  assert.equal(A.symmetry([[1, 0.5], [2, 4]]).reason, 'counts_not_whole_numbers');
});

test('2.12 Moses: ties inside the control group leave its positions unchanged (science review, round 1)', () => {
  const g = A.moses([{ values: [1, 5, 5, 5] }, { values: [2, 3] }]);
  assert.equal(g.untrimmed.span, 6); assert.equal(g.trimmed.span, 2); assert.deepEqual(g.warnings, []);
  near(g.trimmed.p, 2 / 3, 1e-12, 'p trimmed'); near(g.untrimmed.p, 1, 1e-12, 'p');
  assert.equal(A.moses([{ values: [1, 2, 9, 9, 9, 9, 20] }, { values: [3, 4, 5, 6] }]).trimmed.span, 9);
});

test('11.2 signal window divides by the SD of the higher signal', () => {
  const w = [11, 12, 10, 13].map((v, i) => ({ row: i + 1, column: 1, value: v, role: 'positive' }))
    .concat([101, 99, 104, 96].map((v, i) => ({ row: i + 1, column: 2, value: v, role: 'negative' })));
  const g = A.plate_quality({ wells: w }), sdp = Math.sqrt(5 / 3), sdn = Math.sqrt(34 / 3);
  near(g.signalWindow, (88.5 - 3 * (sdp + sdn)) / sdn, 1e-12, 'SW');
});

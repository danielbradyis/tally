// Statistics batch 8 (8 Dec 2026): lab and plate rows. Multiple t tests (5.9), compact letter display (5.16), Tukey's
// non-additivity (3.29), plate normalisation and standard curves (11.1), B-score (11.3), curve area, smoothing and
// derivatives (10.13), drug combination synergy (10.19). References: refs-sb8.json, made by make_refs_sb8.py (NumPy 2.5,
// SciPy 1.18.1, statsmodels 0.15.0; each method written there from its paper, not from Tally's code).
// Tolerances: closed forms 1e-10 relative; P values 1e-9 relative; fitted curves 1e-5 relative (two least-squares
// fits, SciPy curve_fit and Tally's Levenberg-Marquardt, each stopping at its own tolerance).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from '../index.mjs';

const REF = JSON.parse(readFileSync(new URL('./refs-sb8.json', import.meta.url), 'utf8'));
const near = (got, want, tol, what) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= tol * Math.max(1, Math.abs(want)), `${what}: ${got} vs ${want}`);
const nearAll = (got, want, tol, what) => { assert.equal(got.length, want.length, what + ' length'); want.forEach((w, i) => near(got[i], w, tol, `${what} ${i}`)); };
const A = await load();
const timed = f => { const t = Date.now(); const r = f(); return { r, ms: Date.now() - t }; };

test('5.9 multiple t tests: Welch and Student per row, Holm and BH equal SciPy and statsmodels', () => {
  const R = REF.multit;
  const w = A.multiple_t_tests({ rows: R.rows });
  assert.equal(w.ok, true, JSON.stringify(w));
  nearAll(w.rows.map(r => r.t), R.welch.t, 1e-10, 't'); nearAll(w.rows.map(r => r.df), R.welch.df, 1e-10, 'df');
  nearAll(w.rows.map(r => r.p), R.welch.p, 1e-9, 'p'); nearAll(w.rows.map(r => r.pAdjusted), R.welch.holm, 1e-9, 'holm');
  nearAll(w.rows.map(r => r.difference), R.welch.diff, 1e-10, 'difference');
  nearAll(w.rows.map(r => r.negLog10P), R.welch.p.map(p => -Math.log10(p)), 1e-9, '-log10 p');
  const s = A.multiple_t_tests(R.rows, { test: 'student', adjust: 'bh', family: 'screening' });
  nearAll(s.rows.map(r => r.p), R.student.p, 1e-9, 'student p'); nearAll(s.rows.map(r => r.pAdjusted), R.student.bh, 1e-9, 'bh');
  assert.equal(s.controls, 'false discovery rate');
  assert.equal(A.multiple_t_tests(R.rows, { adjust: 'bh' }).reason, 'fdr_needs_screening_family');
  assert.equal(A.multiple_t_tests(R.rows, { adjust: 'bonf' }).reason, 'bad_adjust');
  assert.equal(A.multiple_t_tests(R.rows, { alpha: 2 }).reason, 'bad_alpha');
  assert.equal(A.multiple_t_tests(R.rows, { other: 1 }).reason, 'option_not_taken');
  const u = A.multiple_t_tests([{ group1: [1, 1], group2: [2, 2] }, { group1: [1], group2: [1, 2] }, R.rows[0]]);
  assert.deepEqual(u.rows.map(r => r.reason), ['no_spread', 'too_few_values', undefined]);
  assert.equal(u.counts.tested, 1);
  assert.equal(A.multiple_t_tests({ rows: [{ group1: [1, NaN], group2: [1, 2] }] }).reason, 'bad_row');
  const big = Array.from({ length: 20000 }, (_, i) => ({ group1: [i, i + 1, i + 3], group2: [i + 2, i + 1, i + 5, i] }));
  const b = timed(() => A.multiple_t_tests(big));
  assert.equal(b.r.ok, true); assert.ok(b.ms < 5000, 'time ' + b.ms);
});

test('5.16 compact letters (Piepho insert-absorb-sweep) equal the NumPy implementation and keep the defining property', () => {
  for (const c of REF.cld) {
    const groups = Array.from({ length: c.k }, (_, i) => 'G' + i), pairs = [];
    for (let i = 0; i < c.k; i++) for (let j = i + 1; j < c.k; j++) pairs.push({ a: groups[i], b: groups[j], different: c.different[i][j] });
    const r = A.compact_letters({ groups, pairs }, { test: 'Tukey', level: 0.95 });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.deepEqual(r.letters.map(x => x.letters), c.letters);
    for (let i = 0; i < c.k; i++) for (let j = i + 1; j < c.k; j++) {
      const share = [...r.letters[i].letters].some(ch => r.letters[j].letters.includes(ch));
      assert.equal(share, !c.different[i][j]);
    }
  }
  const P = [{ a: 'x', b: 'y', p: 0.01 }, { a: 'x', b: 'z', p: 0.2 }, { a: 'y', b: 'z', p: 0.3 }];
  assert.deepEqual(A.compact_letters({ groups: ['x', 'y', 'z'], pairs: P }).letters.map(x => x.letters), ['a', 'b', 'ab']);
  assert.equal(A.compact_letters({ groups: ['x', 'y', 'z'], pairs: P.slice(1) }).reason, 'pair_missing');
  assert.equal(A.compact_letters({ groups: ['x', '__proto__'], pairs: [] }).reason, 'bad_group_name');
  assert.equal(A.compact_letters({ groups: ['x', 'x'], pairs: [] }).reason, 'group_repeated');
  assert.equal(A.compact_letters({ groups: ['x', 'y'], pairs: [{ a: 'x', b: 'q', different: true }] }).reason, 'pair_unknown_group');
  // worst case: 52 groups, every second pair different
  const g = Array.from({ length: 52 }, (_, i) => 'g' + i), pp = [];
  for (let i = 0; i < 52; i++) for (let j = i + 1; j < 52; j++) pp.push({ a: g[i], b: g[j], different: j - i > 3 });
  const t = timed(() => A.compact_letters({ groups: g, pairs: pp }));
  assert.ok(t.r.ok || t.r.reason === 'too_many_letters'); assert.ok(t.ms < 5000, 'time ' + t.ms);
});

test('3.29 Tukey non-additivity equals the statsmodels F test of the squared additive fit', () => {
  for (const c of REF.tukey) {
    const r = A.tukey_nonadditivity({ table: c.table });
    assert.equal(r.ok, true, JSON.stringify(r));
    near(r.F, c.F, 1e-9, 'F'); near(r.p, c.p, 1e-8, 'p'); assert.equal(r.df[1], c.dfRem);
    near(r.slope, c.slope, 1e-10, 'slope'); near(r.suggestedPower, c.power, 1e-9, 'power');
    near(r.table[3].ss, c.ssRemainder, 1e-9, 'remainder SS');
  }
  assert.equal(A.tukey_nonadditivity([[1, 2], [3, 4]]).reason, 'table_too_small');
  assert.equal(A.tukey_nonadditivity([[1, 2, 3], [1, 2, 3], [1, 2, 3]]).reason, 'no_row_effect');
  assert.equal(A.tukey_nonadditivity([[1, 2, 3], [2, 3, 4], [5, 6, 7]]).reason, 'no_residual');
  assert.equal(A.tukey_nonadditivity({ table: [[1, 2, 3], [2, 3]] }).reason, 'bad_table');
});

test('11.1 plate normalisation: percent of control per plate (mean and median) equals NumPy', () => {
  const R = REF.pnorm;
  const m = A.plate_normalise({ wells: R.wells });
  assert.equal(m.ok, true, JSON.stringify(m)); nearAll(m.percent, R.mean, 1e-10, 'mean');
  nearAll(A.plate_normalise({ wells: R.wells }, { summary: 'median' }).percent, R.median, 1e-10, 'median');
  assert.equal(A.plate_normalise({ wells: [{ value: 1, role: 'sample' }] }).reason, 'controls_missing');
  assert.equal(A.plate_normalise({ wells: [{ value: 1, role: 'control' }, { value: 1, role: 'blank' }] }).reason, 'controls_do_not_differ');
  assert.equal(A.plate_normalise({ wells: [{ plate: '__proto__', value: 1, role: 'control' }] }).reason, 'bad_plate');
  assert.equal(A.plate_normalise({ wells: [{ value: 1, role: 'odd' }] }).reason, 'bad_well');
  assert.equal(A.plate_normalise({ wells: [{ value: 1, role: 'control', extra: 1 }] }).reason, 'field_not_taken');
});

test('11.1 standard curve: 4PL and 5PL inverse prediction, delta-method limits and LLOQ/ULOQ flags equal SciPy', () => {
  const S = REF.stdcurve;
  for (const [model, y, ref] of [['LL4', S.y, S.ll4], ['LL5', S.y5, S.ll5]]) {
    const r = A.standard_curve_interpolation({ x: S.x, y, unknowns: S.unknowns.map((v, i) => ({ name: 'u' + i, values: v })) }, { model });
    assert.equal(r.ok, true, JSON.stringify(r));
    const names = model === 'LL4' ? ['b', 'c', 'd', 'e'] : ['b', 'c', 'd', 'e', 'f'];
    names.forEach((nm, j) => near(r.curve.estimates[nm], ref.theta[j], 1e-5, model + ' ' + nm));
    ref.unknowns.forEach((u, i) => {
      const g = r.unknowns[i];
      if (u === null) { assert.equal(g.estimate, null); assert.equal(g.flag, 'outside_curve'); return; }
      near(g.estimate, u.estimate, 1e-5, model + ' x0 ' + i); near(g.seLog, u.seLog, 1e-5, model + ' se ' + i);
      nearAll(g.interval, [u.lo, u.hi], 1e-5, model + ' ci ' + i); assert.equal(g.flag, u.flag);
    });
  }
  const one = A.standard_curve_interpolation({ x: S.x, y: S.y, unknowns: [1.2] }, { lloq: 50, uloq: 500 });
  assert.equal(one.unknowns[0].flag, 'below_lloq'); assert.equal(one.limitsFrom, 'options');
  assert.equal(A.standard_curve_interpolation({ x: S.x, y: S.y, unknowns: [1] }, { model: 'LL3' }).reason, 'bad_model');
  assert.equal(A.standard_curve_interpolation({ x: [1, 2, 3], y: [1, 2, 3], unknowns: [1] }).reason, 'too_few_standards');
  assert.equal(A.standard_curve_interpolation({ x: S.x, y: S.y }).reason, 'unknowns_missing');
  assert.equal(A.standard_curve_interpolation({ x: S.x, y: S.y, unknowns: [1] }, { lloq: -1 }).reason, 'bad_limits');
  const xs = Array.from({ length: 2000 }, (_, i) => S.x[i % S.x.length]), ys = xs.map((_, i) => S.y[i % S.y.length]);
  const t = timed(() => A.standard_curve_interpolation({ x: xs, y: ys, unknowns: Array.from({ length: 10000 }, (_, i) => 0.2 + (i % 200) / 100) }, { model: 'LL5' }));
  assert.equal(t.r.ok, true); assert.ok(t.ms < 5000, 'time ' + t.ms);
});

test('10.13 curve area with its SE, z interval and peaks; moving average; derivatives equal NumPy', () => {
  for (const a of REF.area) {
    const r = A.curve_area({ x: a.x, replicates: a.replicates }, { baseline: a.baseline, minHeight: a.minHeight });
    assert.equal(r.ok, true, JSON.stringify(r));
    near(r.netArea, a.net, 1e-10, 'net'); near(r.se, a.se, 1e-10, 'se'); nearAll(r.interval, [a.lo, a.hi], 1e-9, 'ci');
    assert.equal(r.peaks.length, a.peaks.length, 'peaks');
    a.peaks.forEach((p, i) => { for (const k of ['start', 'end', 'x', 'height', 'area']) near(r.peaks[i][k], p[k], 1e-10, 'peak ' + i + ' ' + k); });
    // the same from means and SEMs
    const mean = a.replicates.map(v => v.reduce((s, t) => s + t, 0) / v.length);
    const sem = a.replicates.map((v, i) => Math.sqrt(v.reduce((s, t) => s + (t - mean[i]) ** 2, 0) / (v.length - 1) / v.length));
    near(A.curve_area({ x: a.x, y: mean, sem }, { baseline: a.baseline }).se, a.se, 1e-10, 'se from sem');
  }
  const S = REF.smooth;
  nearAll(A.curve_smooth({ x: S.x, y: S.y }).smoothed, S.s2, 1e-12, 'smooth 2');
  nearAll(A.curve_smooth({ x: S.x, y: S.y }, { neighbours: 5 }).smoothed, S.s5, 1e-12, 'smooth 5');
  nearAll(A.curve_derivative({ x: S.x, y: S.y }).derivative, S.d1, 1e-10, 'd1');
  nearAll(A.curve_derivative({ x: S.x, y: S.y }, { order: 2 }).derivative, S.d2, 1e-10, 'd2');
  assert.equal(A.curve_area({ x: [1, 1, 2], y: [1, 2, 3] }).reason, 'x_not_increasing');
  assert.equal(A.curve_area({ x: [1, 2], y: [1, 2] }).seReason, 'no_spread_given');
  assert.equal(A.curve_area({ x: [1, 2], y: [1, 2] }, { minHeight: -1 }).reason, 'bad_min_height');
  assert.equal(A.curve_smooth({ x: [1, 2], y: [1, 2] }, { neighbours: 0 }).reason, 'bad_neighbours');
  assert.equal(A.curve_derivative({ x: [1, 2], y: [1, 2] }, { order: 3 }).reason, 'bad_order');
  const n = 1e6, x = Array.from({ length: n }, (_, i) => i), y = x.map(v => Math.sin(v / 50) + 0.1);
  for (const id of ['curve_area', 'curve_smooth', 'curve_derivative']) { const t = timed(() => A[id]({ x, y }, id === 'curve_smooth' ? { neighbours: 50 } : {})); assert.equal(t.r.ok, true); assert.ok(t.ms < 5000, id + ' ' + t.ms); }
});

test('10.19 drug synergy: Bliss, HSA, Loewe and ZIP per dose pair equal the NumPy/SciPy implementation', () => {
  const S = REF.synergy, r = A.drug_synergy({ rows: S.rows });
  assert.equal(r.ok, true, JSON.stringify(r));
  ['b', 'c', 'd', 'e'].forEach((k, j) => { near(r.monotherapy.A.estimates[k], S.thetaA[j], 1e-5, 'A ' + k); near(r.monotherapy.B.estimates[k], S.thetaB[j], 1e-5, 'B ' + k); });
  assert.equal(r.cells.length, S.cells.length);
  S.cells.forEach((c, i) => {
    const g = r.cells[i];
    assert.equal(g.doseA, c.doseA); assert.equal(g.doseB, c.doseB); near(g.observed, c.observed, 1e-12, 'observed');
    near(g.bliss.score, c.bliss, 1e-10, 'bliss ' + i); near(g.hsa.score, c.hsa, 1e-10, 'hsa ' + i);
    if (c.loewe === null) assert.ok(g.loewe.reason); else near(g.loewe.score, c.loewe, 1e-6, 'loewe ' + i);
    near(g.zip.score, c.zip, 1e-6, 'zip ' + i);
  });
  near(r.summary.bliss.mean, S.cells.reduce((s, c) => s + c.bliss, 0) / S.cells.length, 1e-10, 'bliss mean');
  near(r.summary.zip.mean, S.cells.reduce((s, c) => s + c.zip, 0) / S.cells.length, 1e-6, 'zip mean');
  const v = A.drug_synergy(S.rows.map(x => ({ ...x, response: 100 - x.response })), { responseIs: 'viability' });
  near(v.summary.bliss.mean, r.summary.bliss.mean, 1e-10, 'viability');
  assert.equal(A.drug_synergy(S.rows.filter(x => x.doseA || x.doseB)).reason, 'untreated_missing');
  assert.equal(A.drug_synergy(S.rows.filter(x => x.doseB === 0 || x.doseA === 0)).reason, 'no_combinations');
  assert.equal(A.drug_synergy(S.rows, { responseIs: 'odd' }).reason, 'bad_response_is');
  assert.equal(A.drug_synergy([{ doseA: -1, doseB: 0, response: 1 }]).reason, 'bad_row');
  // worst case: 31 doses each, up to 11 replicates, at the row cap (3,000 since the code review of batch 8)
  const d = Array.from({ length: 31 }, (_, i) => (i ? 2 ** (i / 3 - 4) : 0)), rows = [];
  for (const a of d) for (const b of d) for (let k = 0; k < 11 && rows.length < 3000; k++) { const ya = a / (a + 1), yb = b / (b + 2); rows.push({ doseA: a, doseB: b, response: 100 * (ya + yb - ya * yb) + Math.sin(a * 7 + b * 3 + k) }); }
  const t = timed(() => A.drug_synergy({ rows }));
  assert.equal(t.r.ok, true, JSON.stringify(t.r).slice(0, 200)); assert.ok(t.ms < 5000, 'time ' + t.ms);
  assert.equal(A.drug_synergy({ rows: rows.concat([rows[0]]) }).reason, 'too_many_rows');
});

test('11.3 B-score: median polish residuals over the plate MAD equal NumPy (with a missing well)', () => {
  const R = REF.bscore, r = A.b_score({ wells: R.wells });
  assert.equal(r.ok, true, JSON.stringify(r)); nearAll(r.bScore, R.b, 1e-10, 'B');
  const n = A.b_score({ wells: R.wells }, { scale: 'mad_normal' });
  nearAll(n.bScore, R.b.map(v => v / 1.4826), 1e-10, 'B normal');
  assert.equal(A.b_score({ wells: [R.wells[0], R.wells[0]] }).reason, 'well_repeated');
  assert.equal(A.b_score({ wells: R.wells }, { maxIterations: 0 }).reason, 'bad_iterations');
  assert.equal(A.b_score({ wells: [{ row: 1, column: 1, value: 1 }, { row: 1, column: 2, value: 1 }] }).reason, 'no_spread');
  const big = [];
  for (let p = 0; p < 300; p++) for (let i = 1; i <= 32; i++) for (let j = 1; j <= 48; j++) big.push({ plate: p, row: i, column: j, value: (i * 7 + j * 13 + p) % 17 + i / 3 });
  const t = timed(() => A.b_score({ wells: big }));
  assert.equal(t.r.ok, true); assert.ok(t.ms < 5000, 'time ' + t.ms + ' for ' + big.length);
});

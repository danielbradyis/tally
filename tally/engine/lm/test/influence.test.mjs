// Catalogue 1.10 (25 Nov 2026): influence diagnostics of a linear model (leverage, standardised and studentised
// residuals, Cook's distance, DFFITS, COVRATIO, DFBETAS, PRESS), flags only, against R 4.3.3 (hatvalues, rstandard,
// rstudent, cooks.distance, dffits, covratio, dfbetas, influence.measures) and statsmodels 0.15.0 (OLSInfluence).
// References: docs/jobs/partly-finish/a/refs-1.10.json (make_refs_1.10.R, make_refs_1.10.py).
// Run: node --test engine/lm/test/influence.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createLm } from '../lm.mjs';
import { loadDist } from '../boost-dist.mjs';
import { createInfluence } from '../influence.mjs';

const here = p => new URL(p, import.meta.url);
const REF = JSON.parse(readFileSync(here('../../../docs/jobs/partly-finish/a/refs-1.10.json'), 'utf8')).cases;
const dist = await loadDist();
const lm = createLm({ la: await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm'))), dist });
const { influence } = createInfluence({ dist });
// These are ratios of quantities from one least-squares solve; R and statsmodels agree with each other to about 1e-12
// on these cases. 1e-8 relative (1e-10 absolute for values near 0) is far tighter than any formula slip (a factor of p, of
// 1 - h or of s against s(i) changes the second digit).
const nearTight = (got, want, what, rel = 1e-8, abs = 1e-10) => assert.ok(Number.isFinite(got) && Math.abs(got - want) <= abs + rel * Math.abs(want), `${what}: ${got} vs ${want}`);
const near = nearTight;
const sound = (r, what) => {
  const scan = (v, path) => { if (typeof v === 'number') assert.ok(Number.isFinite(v), `${what}${path} = ${v}`); else if (v && typeof v === 'object') for (const k of Object.keys(v)) scan(v[k], path + '.' + k); };
  scan(r, ''); assert.deepEqual(JSON.parse(JSON.stringify(r)), r, what + ': JSON round trip');
};
const fitOf = c => lm.fit({ response: c.response, terms: [].concat(c.terms), ...(c.factors ? { factors: c.factors } : {}), ...(c.weights ? { weights: c.weights } : {}) }, c.data);
const PER_ROW = ['leverage', 'standardised', 'studentised', 'cook', 'dffits', 'covratio'];

for (const [name, c] of Object.entries(REF)) test(`${name}: every per-row diagnostic, PRESS and the flags equal R${c.statsmodels ? ' and statsmodels' : ''}`, () => {
  const e = c.expect, r = influence(fitOf(c));
  // julian12 has a predictor on a large offset: R's own values are only good to about 1e-9 there (REVIEW-1.10.md row 2)
  const near = name === 'julian12' ? (g, w, what) => nearTight(g, w, what, 1e-6, 1e-8) : nearTight;
  assert.equal(r.ok, true, r.reason); assert.equal(r.n, e.n); assert.equal(r.p, e.p); assert.equal(r.dfResidual, e.dfResidual);
  near(r.sigma, e.sigma, 'sigma'); near(r.press, e.press, 'PRESS'); near(r.press, e.pressByRefit, 'PRESS by leaving each row out and refitting (R)'); near(r.predictedR2, e.predictedR2, 'predicted R2');
  assert.equal(r.rows.length, e.n);
  r.rows.forEach((q, i) => {
    assert.equal(q.row, i);
    for (const k of PER_ROW) { near(q[k], e[k][i], `${k}[${i}]`); if (c.statsmodels) near(q[k], c.statsmodels[k][i], `${k}[${i}] (statsmodels)`); }
    q.dfbetas.forEach((v, j) => { near(v, e.dfbetas[i][j], `dfbetas[${i}][${j}]`); if (c.statsmodels) near(v, c.statsmodels.dfbetas[i][j], `dfbetas[${i}][${j}] (statsmodels)`); });
    const want = [];
    if (e.flagLeverage[i]) want.push('leverage'); if (e.flagCook[i]) want.push('cook'); if (e.flagDffits[i]) want.push('dffits'); if (e.flagCovratio[i]) want.push('covratio');
    if (e.flagDfbetas[i].some(Boolean)) want.push('dfbetas');
    assert.deepEqual(q.flags, want, `flags of row ${i}`);
  });
  if (c.statsmodels) near(r.press, c.statsmodels.press, 'PRESS (statsmodels)');
  assert.deepEqual(r.flagged, r.rows.filter(q => q.flags.length).map(q => q.row));
  assert.equal(r.action, 'flag_only'); assert.equal(r.removed, 0); sound(r, name);
});

test('rules that always hold: leverages add up to p; each deletion formula equals actually refitting without the row', () => {
  const c = REF.two30, f = fitOf(c), r = influence(f);
  near(r.rows.reduce((a, q) => a + q.leverage, 0), r.p, 'sum of leverages', 1e-10);
  for (const i of [0, 7, 29]) {
    const data = Object.fromEntries(Object.entries(c.data).map(([k, v]) => [k, v.filter((_, j) => j !== i)]));
    const g = lm.fit({ response: c.response, terms: [].concat(c.terms) }, data), q = r.rows[i];
    const x = [1, c.data.x1[i], c.data.x2[i]], predNoI = x.reduce((a, v, j) => a + v * g.coefficients[j], 0), yi = c.data.y[i];
    near(yi - predNoI, f.residuals[i] / (1 - q.leverage), 'deleted residual');                  // the PRESS term
    near(q.studentised, f.residuals[i] / (g.sigma * Math.sqrt(1 - q.leverage)), 'studentised from the refit');
    q.dfbetas.forEach((v, j) => near(v, (f.coefficients[j] - g.coefficients[j]) / (g.sigma * Math.sqrt(f.unscaledCov[j][j])), `dfbetas ${j} from the refit`, 1e-7));
    near(q.dffits, (f.fitted[i] - predNoI) / (g.sigma * Math.sqrt(q.leverage)), 'dffits from the refit', 1e-7);
  }
  // rescaling y and x leaves the scale-free diagnostics unchanged
  const d2 = { y: c.data.y.map(v => 1000 * v + 5), x1: c.data.x1.map(v => v / 7), x2: c.data.x2 };
  const r2 = influence(lm.fit({ response: 'y', terms: [].concat(c.terms) }, d2));
  r.rows.forEach((q, i) => { for (const k of PER_ROW) near(r2.rows[i][k], q[k], `${k} after rescaling`, 1e-7); });
});

test('a row with weight 0 is left out of the fit and of the diagnostics, exactly as if it were not there', () => {
  const c = REF.simple14, w = c.data.x.map((_, i) => (i === 3 ? 0 : 1));
  const a = influence(lm.fit({ response: 'y', terms: ['x'], weights: w }, c.data));
  const data = { x: c.data.x.filter((_, i) => i !== 3), y: c.data.y.filter((_, i) => i !== 3) };
  const b = influence(lm.fit({ response: 'y', terms: ['x'] }, data));
  assert.equal(a.n, 13); assert.deepEqual(a.rows.map(q => q.row), [0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
  a.rows.forEach((q, i) => { for (const k of PER_ROW) near(q[k], b.rows[i][k], k); }); near(a.press, b.press, 'PRESS');
});

test('a row that the model fits exactly by itself (leverage 1) has no deletion diagnostics: nulls with a reason, never NaN', () => {
  const r = influence(lm.fit({ response: 'y', terms: ['g', 'x'], factors: { g: true } }, { g: ['a', 'a', 'a', 'b', 'b', 'b', 'c'], x: [1, 2, 3, 1, 2, 4, 2], y: [1, 2.1, 2.9, 4, 5.2, 7.1, 9] }));
  assert.equal(r.ok, true, r.reason); const q = r.rows[6];
  near(q.leverage, 1, 'leverage', 1e-10); assert.equal(q.cook, null); assert.equal(q.studentised, null); assert.equal(q.dffits, null); assert.equal(q.covratio, null); assert.equal(q.reason, 'leverage_one');
  assert.deepEqual(r.leverageOne, [6]); assert.equal(r.press, null); assert.equal(r.pressReason, 'a_row_has_leverage_one'); assert.deepEqual(q.flags, ['leverage_one']);   // 3 p / n is above 1 here, so the ordinary leverage flag cannot fire: the row is flagged by its own code
  assert.ok(r.rows.slice(0, 6).every(v => Number.isFinite(v.cook))); sound(r, 'leverage one');
});

test('bad input is refused with a reason: never a throw, never NaN', () => {
  for (const bad of [undefined, null, 5, 'fit', {}, { residuals: [1, 2] }, []]) assert.deepEqual(influence(bad), { ok: false, analysis: 'influence', reason: 'not_a_linear_model_fit' });
  const sat = influence(lm.fit({ response: 'y', terms: ['x'] }, { x: [1, 2], y: [3, 5] }));
  assert.deepEqual(sat, { ok: false, analysis: 'influence', reason: 'no_residual_df', n: 2, p: 2 });
  const exact = influence(lm.fit({ response: 'y', terms: ['x'] }, { x: [1, 2, 3, 4, 5], y: [3, 5, 7, 9, 11] }));
  assert.equal(exact.ok, false); assert.equal(exact.reason, 'no_residual_spread');
  const three = influence(lm.fit({ response: 'y', terms: ['x'] }, { x: [1, 2, 4], y: [3, 5, 6] }));   // 1 residual df: nothing is left after a deletion
  assert.equal(three.ok, true); assert.equal(three.rows[0].studentised, null); assert.equal(three.rows[0].reason, 'no_df_after_deletion'); assert.ok(Number.isFinite(three.rows[0].cook)); sound(three, 'three rows');
  assert.equal(influence(fitOf(REF.simple14), { holders: ['a', 'b'] }).reason, 'holders_length_differs');
  assert.equal(influence(fitOf(REF.simple14), null).ok, true);
});

test('nested data (larvae inside cages): the diagnostics are per row, so the result says its rows are not the units', () => {
  const c = REF.simple14, holders = c.data.x.map((_, i) => 'cage' + (i % 7));
  const r = influence(fitOf(c), { holders });
  assert.equal(r.ok, true, r.reason); assert.equal(r.n, 14); assert.deepEqual(r.counts, { rows: 14, holders: 7 });
  assert.deepEqual(r.warnings, ['rows_are_not_units_diagnostics_are_per_row']);
  assert.equal(influence(fitOf(c)).warnings, undefined); assert.deepEqual(influence(fitOf(c)).counts, { rows: 14 });
  assert.equal(influence(fitOf(c), { holders: c.data.x.map((_, i) => i) }).warnings, undefined);   // one row per holder: rows are the units
});

// ---- permanent tests from the review of 25 Nov 2026 (docs/jobs/partly-finish/a/REVIEW-1.10.md)
test('review row 1: with missing rows dropped, rows keep their numbers in the data, and holders of the data length are accepted', () => {
  const data = { x: [1, 2, null, 4, 5, 6, 7, 8, 9, 10], y: [2.1, 3.9, 6, 8.3, 9.7, 12.4, 13.8, 26.5, 18, 20.1] };
  const f = lm.fit({ response: 'y', terms: ['x'], missing: 'drop' }, data), r = influence(f);
  assert.equal(r.ok, true, r.reason); assert.deepEqual(r.rows.map(q => q.row), [0, 1, 3, 4, 5, 6, 7, 8, 9]);
  assert.ok(r.flagged.includes(7)); assert.ok(!r.flagged.includes(6));
  const big = r.rows.reduce((a, q) => (Math.abs(q.studentised) > Math.abs(a.studentised) ? q : a)); assert.equal(big.row, 7);
  const h = influence(f, { holders: ['a', 'a', 'b', 'b', 'c', 'c', 'd', 'd', 'e', 'e'] });
  assert.equal(h.ok, true, h.reason); assert.deepEqual(h.counts, { rows: 9, holders: 5 }); assert.deepEqual(h.warnings, ['rows_are_not_units_diagnostics_are_per_row']);
  assert.equal(influence(f, { holders: ['a', 'b', 'c'] }).reason, 'holders_length_differs');
});
test('review row 2: a predictor on a large offset (Julian days, 1e7) gives the diagnostics of the exactly shifted data', () => {
  const c = REF.julian12, base = influence(lm.fit({ response: 'y', terms: ['day'] }, { y: c.data.y, day: c.data.day.map(v => v - 2460000) }));
  for (const off of [2460000, 1e7]) {   // far beyond this lm.fit itself reports the slope as not estimable (existing behaviour, not this file's)
    const r = influence(lm.fit({ response: 'y', terms: ['day'] }, { y: c.data.y, day: c.data.day.map(v => v - 2460000 + off) }));
    assert.equal(r.ok, true, r.reason);
    near(r.rows.reduce((a, q) => a + q.leverage, 0), 2, 'sum of leverages at offset ' + off, 1e-9);
    r.rows.forEach((q, i) => { for (const k of PER_ROW) near(q[k], base.rows[i][k], `${k}[${i}] at offset ${off}`, 1e-7, 1e-9); near(q.dfbetas[1], base.rows[i].dfbetas[1], 'dfbetas of the slope', 1e-7, 1e-9); });
    near(r.press, base.press, 'PRESS at offset ' + off, 1e-7);
  }
});
test('review row 3: the one outlier is flagged when every other row lies exactly on the line; 1 residual df is said', () => {
  const r = influence(lm.fit({ response: 'y', terms: ['x'] }, { x: [1, 2, 3, 4, 5, 6, 7], y: [2, 4, 6, 8, 13, 12, 14] }));
  assert.equal(r.ok, true, r.reason); assert.equal(r.rows[4].reason, 'no_spread_after_deletion'); assert.ok(r.rows[4].flags.includes('no_spread_after_deletion')); assert.ok(r.flagged.includes(4));
  const three = influence(lm.fit({ response: 'y', terms: ['x'] }, { x: [1, 2, 4], y: [3, 5, 6] }));
  assert.deepEqual(three.notes, ['one_residual_df_no_deletion_diagnostics']); assert.equal(r.notes, undefined);
});
test('review row 4: a hand-built or damaged fit object is refused, never a throw', () => {
  const f = fitOf(REF.simple14);
  assert.equal(influence({ ...f, unscaledCov: [] }).ok, true);   // the inverse is no longer read at all
  for (const bad of [{ ...f, names: undefined }, { ...f, weights: f.residuals.map(() => -1) }, { ...f, residuals: f.residuals.map(() => NaN) },
    { ...f, usedRows: [0, 1, 99] }, { ...f, dfResidual: 1e9 }, { ...f, rank: 0 }, { ...f, data: { x: [1], y: [2] } }, { ...f, model: { response: 'nope', terms: ['x'] } }])
    assert.deepEqual(influence(bad), { ok: false, analysis: 'influence', reason: 'not_a_linear_model_fit' }, JSON.stringify(Object.keys(bad).filter(k => bad[k] !== f[k])));
});
test('review rows 5 and 6: extreme magnitudes are "not computable", not "no spread"; predicted R2 comes from the data', () => {
  const x = [1, 2, 3, 4, 5, 6, 7, 8], y = [2.1, 3.9, 6.2, 8.1, 9.7, 12.4, 13.8, 16.5];
  for (const k of [1e155, 1e-170]) { const r = influence(lm.fit({ response: 'y', terms: ['x'] }, { x, y: y.map(v => v * k) })); assert.ok(r.ok === true || r.reason === 'not_computable', String(r.reason)); sound(r, 'scale ' + k); }
  const tight = influence(lm.fit({ response: 'y', terms: ['x'] }, { x, y: x.map((v, i) => 2 * v + 1 + (i % 2 ? 1e-9 : -1e-9)) }));
  assert.equal(tight.ok, true, tight.reason); assert.ok(tight.predictedR2 > 0.999999 && tight.predictedR2 <= 1); assert.equal(tight.predictedR2Reason, undefined);
  const flat = influence(lm.fit({ response: 'y', terms: ['x'] }, { x, y }));
  near(flat.predictedR2, 1 - flat.press / y.reduce((a, v) => a + (v - y.reduce((p, q) => p + q, 0) / 8) ** 2, 0), 'predicted R2 from the total sum of squares', 1e-10);
});

test('second look, row 10: an outlier off an otherwise exact line never gets a finite studentised residual from rounding', () => {
  let finite = 0;
  for (let k = 1; k <= 200; k++) {
    const x = Array.from({ length: 9 }, (_, i) => i * 0.1 * k + 0.37), y = x.map(v => 1.3 * v + 0.7 / k); y[4] += 2.5;
    const r = influence(lm.fit({ response: 'y', terms: ['x'] }, { x, y }));
    assert.equal(r.ok, true, r.reason); assert.ok(r.flagged.includes(4)); if (r.rows[4].studentised !== null) finite++;
  }
  assert.equal(finite, 0);
});

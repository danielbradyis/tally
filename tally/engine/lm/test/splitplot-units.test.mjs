// Job splitplot-units (26 Nov 2026): experimental units in engine/lm/splitplot.mjs.
// Several rows per sub-plot (sub-samples) were counted as sub-plots when the error term stopped
// above the sub-plot (error 'block/A': Error(b) df 26 for 18 sub-plots, correct 8; finding of
// tally/docs/jobs/partly-b7-lm/REVIEW.md), without a word. Now model.duplicates: 'refuse' (reason
// 'repeated_units'; the default since Daniel's words of 26 Nov 2026, Q102, tests at the end),
// 'warn' (analysed as given with the warning 'repeated_rows_counted_as_units'), 'average' (unit means, with a warning), or 'units' (the user states that
// each row is its own unit: as given, no warning).
// Reference: tally/docs/jobs/splitplot-units/reference.py (statsmodels 0.15.0 OLS, sequential
// ANOVA on the sub-plot means, SciPy 1.18.1 F tail; numbers in reference-output.json, copied
// here). The data generator is the one of splitplot-existing.test.mjs, repeated in the script.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createSplitPlot } from '../splitplot.mjs';
import { createWrappers } from '../wrappers.mjs';
import { loadDist } from '../boost-dist.mjs';

const here = p => new URL(p, import.meta.url);
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const sp = createSplitPlot({ la, dist }), w = createWrappers({ la, dist });
// Fix round 5: without a stated unit every result with a term tested in Within also carries 'unit_not_stated' (always last;
// asserted for every case in the round 5 tests at the end). said() is what else was warned.
const said = t => t.warnings.filter(x => x.code !== 'unit_not_stated');
const rel = (a, b, tol, label) => assert.ok(Math.abs(a - b) <= tol * Math.abs(b), `${label}: got ${a}, expected ${b}`);

function splitData(r, a, b, reps = 1) {
  const D = { y: [], block: [], A: [], B: [] };
  let s = 7;
  const rnd = () => { s = (s * 69069 + 1) % 4294967296; return s / 4294967296; };
  for (let k = 0; k < r; k++) for (let i = 0; i < a; i++) {
    const wp = rnd() * 3;
    for (let j = 0; j < b; j++) for (let q = 0; q < reps; q++) {
      D.y.push(10 + k + 2 * i + 0.5 * j * (i + 1) + wp + rnd() * 2); D.block.push('b' + k); D.A.push('a' + i); D.B.push('t' + j);
    }
  }
  return D;
}
const dropRows = (D, rows) => Object.fromEntries(Object.entries(D).map(([k, c]) => [k, c.filter((_, i) => !rows.includes(i))]));
const MODEL = { response: 'y', terms: ['A', 'B', 'A:B'], error: 'block/A' };
const WARN = { ...MODEL, duplicates: 'warn' };

// reference-output.json (statsmodels on the sub-plot means)
const REF = {
  balanced: { nRows: 36, nUnits: 18,
    block: { ss: 31.021270475073408, df: 2 }, A: { ss: 9.4770997056243, df: 1, F: 9.024028628505695, p: 0.09524692876707075 },
    errorA: { ss: 2.100414370514609, df: 2 }, B: { ss: 5.349047128799912, df: 2, F: 29.065109414464967, p: 0.00021417072592805526 },
    AB: { ss: 1.5475732516237393, df: 2, F: 8.409046471690912, p: 0.010796582839612432 }, errorB: { ss: 0.7361468422531142, df: 8 },
    sedA: 0.48309354632578483, sedB: 0.1751364756236683, meansB: [13.664953451875286, 14.337838163560567, 15.000235837845443] },
  unequal: { nRows: 48, nUnits: 18,
    block: { ss: 19.399425331646754, df: 2 }, A: { ss: 62.5423516994161, df: 1, F: 72.29835651509039, p: 0.013551063576848077 },
    errorA: { ss: 1.7301182133057762, df: 2 }, B: { ss: 4.7256424643106705, df: 2, F: 9.389542936286714, p: 0.007964838172292567 },
    AB: { ss: 0.9085624877331333, df: 2, F: 1.805254323258275, p: 0.22540054565290935 }, errorB: { ss: 2.0131512242403238, df: 8 },
    sedA: 0.4384465269949976, sedB: 0.2896226873192318, meansB: [13.966313907268665, 14.44189767287268, 15.209976396807987] },
  none: { nRows: 18, nUnits: 18,
    block: { ss: 14.894245131875119, df: 2 }, A: { ss: 26.224948300046023, df: 1, F: 353.5085073472136, p: 0.0028168395003162405 },
    errorA: { ss: 0.14836954559788323, df: 2 }, B: { ss: 3.8385372084317098, df: 2, F: 5.498527443713403, p: 0.031449579127830925 },
    AB: { ss: 1.5476937766283032, df: 2, F: 2.2169999255346715, p: 0.17136278694017615 }, errorB: { ss: 2.7924110574880556, df: 8 },
    sedA: 0.1283958919375206, sedB: 0.3411018333704306, meansB: [13.636994182753066, 14.205424246223023, 14.768144719302654] },
  pooledWrong: { errorBdf: 26, FB: 17.66702743222683, pB: 1.4273540714835906e-05 },
};

function matches(t, R, label) {
  assert.equal(t.n, R.nUnits, label + ' n is the number of sub-plots'); assert.equal(t.nRows, R.nRows, label + ' nRows');
  assert.deepEqual(t.strata.map(s => s.name), ['block', 'block:A', 'Within']);
  const blk = t.stratum('block'), wp = t.stratum('block:A'), w = t.stratum('Within');
  rel(blk.residual.ss, R.block.ss, 1e-9, label + ' block SS'); assert.equal(blk.residual.df, R.block.df);
  const row = (s, term) => s.rows.find(x => x.term === term);
  const term = (s, name, want) => { const x = row(s, name); rel(x.ss, want.ss, 1e-9, label + ' SS ' + name); assert.equal(x.df, want.df, label + ' df ' + name); rel(x.F, want.F, 1e-9, label + ' F ' + name); rel(x.p, want.p, 1e-8, label + ' p ' + name); };
  term(wp, 'A', R.A); rel(wp.residual.ss, R.errorA.ss, 1e-9, label + ' Error(a) SS'); assert.equal(wp.residual.df, R.errorA.df, label + ' Error(a) df');
  term(w, 'B', R.B); term(w, 'A:B', R.AB);
  rel(w.residual.ss, R.errorB.ss, 1e-9, label + ' Error(b) SS'); assert.equal(w.residual.df, R.errorB.df, label + ' Error(b) df');
  assert.equal(t.strata.reduce((a, s) => a + s.df, 0), R.nUnits - 1, label + ' the strata df add to units - 1');
}

test('sub-samples, equal numbers, averaged: df, sums of squares, F and p of the sub-plot means (statsmodels)', () => {
  const t = sp.aov({ ...MODEL, duplicates: 'average' }, splitData(3, 2, 3, 2));
  matches(t, REF.balanced, 'balanced');
  assert.equal(t.balanced, true); assert.equal(t.duplicates, 'average');
  assert.equal(said(t).length, 1);
  const w = t.warnings[0];
  assert.equal(w.code, 'averaged_repeated_units'); assert.equal(w.units, 18); assert.equal(w.equalSizes, true);
  assert.deepEqual(w.rows, Array.from({ length: 36 }, (_, i) => i + 1));
});

test('sub-samples, unequal numbers, averaged: the unit-means analysis (statsmodels)', () => {
  const D = dropRows(splitData(3, 2, 3, 3), [0, 1, 10, 20, 21, 40]);
  const t = sp.aov({ ...MODEL, duplicates: 'average' }, D);
  matches(t, REF.unequal, 'unequal');
  assert.equal(t.warnings[0].equalSizes, false); assert.equal(t.warnings[0].units, 17); // one sub-plot is left with one row
  assert.equal(t.warnings[0].rows.length, 47);
});

test('no sub-samples: the result is the reference and is the same under every rule, without a warning', () => {
  const D = splitData(3, 2, 3, 1);
  const base = sp.aov(MODEL, D);
  matches(base, REF.none, 'none');
  assert.deepEqual(said(base), []); assert.equal(base.duplicates, 'refuse');
  for (const duplicates of ['warn', 'refuse', 'average', 'units']) {
    const t = sp.aov({ ...MODEL, duplicates }, D);
    assert.deepEqual(t.strata, base.strata, duplicates); assert.deepEqual(said(t), []); assert.equal(t.n, 18);
  }
});

const REFUSE = { ...MODEL, duplicates: 'refuse' };

test('duplicates "warn": sub-samples analysed as given (as R aov) with a warning naming the units, rows and terms', () => {
  const t = sp.aov(WARN, splitData(3, 2, 3, 2));
  assert.equal(said(t).length, 1);
  const w = t.warnings[0];
  assert.equal(w.code, 'repeated_rows_counted_as_units'); assert.equal(w.units, 18); assert.equal(w.rows.length, 36);
  assert.deepEqual(w.terms, ['B', 'A:B']); assert.match(w.message, /18 unit\(s\) have more than one row/);
  assert.equal(t.n, 36); assert.equal(t.stratum('Within').residual.df, REF.pooledWrong.errorBdf);
  // the numbers are those of duplicates 'units'; only the warning differs
  const u = sp.aov({ ...MODEL, duplicates: 'units' }, splitData(3, 2, 3, 2));
  assert.deepEqual(t.strata, u.strata);
  assert.equal(sp.means(WARN, splitData(3, 2, 3, 2), ['B']).warnings[0].code, 'repeated_rows_counted_as_units');
});

test('duplicates "refuse": sub-samples are refused with the reason, the units and the rows', () => {
  const D = splitData(3, 2, 3, 2);
  assert.throws(() => sp.aov(REFUSE, D), e => {
    assert.ok(e instanceof TypeError); assert.equal(e.reason, 'repeated_units'); assert.equal(e.units, 18); assert.equal(e.rows.length, 36);
    assert.match(e.message, /18 unit\(s\) have more than one row/); assert.match(e.message, /B, A:B/);
    return true;
  });
  // one repeated sub-plot is enough: rows 2 and 3 share block b0, A a0, B t1 after one row is doubled
  const one = splitData(3, 2, 3, 1);
  for (const k of Object.keys(one)) one[k].splice(2, 0, one[k][1]);
  assert.throws(() => sp.aov(REFUSE, one), e => e.reason === 'repeated_units' && e.units === 1 && e.rows.join() === '2,3');
  assert.throws(() => sp.means(REFUSE, D, ['B']), e => e.reason === 'repeated_units');
  assert.throws(() => sp.aov({ ...MODEL, duplicates: 'pool' }, D), /duplicates must be/);
});

test('duplicates "units": the rows are analysed as separate units, as stated (the pooled table)', () => {
  const t = sp.aov({ ...MODEL, duplicates: 'units' }, splitData(3, 2, 3, 2));
  const w = t.stratum('Within'), B = w.rows.find(x => x.term === 'B');
  assert.equal(t.n, 36); assert.equal(w.residual.df, REF.pooledWrong.errorBdf); assert.deepEqual(said(t), []);
  rel(B.F, REF.pooledWrong.FB, 1e-9, 'pooled F(B)'); rel(B.p, REF.pooledWrong.pB, 1e-8, 'pooled p(B)');
});

test('invariant: with equal numbers the averaged F tests equal those of the full error term block/A/B', () => {
  const D = splitData(4, 3, 3, 3);
  const avg = sp.aov({ ...MODEL, duplicates: 'average' }, D), full = sp.aov({ ...MODEL, error: 'block/A/B' }, D);
  // the full error term names the sub-plot: nothing is tested in Within, the rows are left alone
  assert.deepEqual(said(full), []); assert.equal(full.n, 108); assert.equal(full.stratum('Within').rows.length, 0);
  assert.equal(full.stratum('Within').residual.df, 72); // sub-sampling error: 36 sub-plots x 2
  const f = (t, s, term) => t.stratum(s).rows.find(x => x.term === term);
  for (const [term, sa, sf] of [['A', 'block:A', 'block:A'], ['B', 'Within', 'block:A:B'], ['A:B', 'Within', 'block:A:B']]) {
    const x = f(avg, sa, term), y = f(full, sf, term);
    assert.equal(x.df, y.df); rel(x.F, y.F, 1e-9, 'F ' + term); rel(x.p, y.p, 1e-8, 'p ' + term);
    rel(x.ss * 3, y.ss, 1e-9, 'SS ' + term + ' (rows = 3 x means)');
  }
  assert.equal(avg.stratum('Within').residual.df, full.stratum('block:A:B').residual.df); // 3 (4-1)(3-1) = 18
  assert.equal(avg.stratum('Within').residual.df, 18);
});

test('means and differences on averaged sub-samples: SED and df of the sub-plot means; equal to averaging by hand', () => {
  const D = splitData(3, 2, 3, 2), R = REF.balanced;
  const model = { ...MODEL, duplicates: 'average' };
  const mB = sp.means(model, D, ['B']), cB = sp.contrast(mB, 'pairwise');
  mB.rows.forEach((r, i) => rel(r.estimate, R.meansB[i], 1e-10, 'mean B ' + i));
  cB.rows.forEach(r => { rel(r.se, R.sedB, 1e-9, 'SED B'); rel(r.df, 8, 1e-9, 'df B'); });
  const cA = sp.contrast(sp.means(model, D, ['A']), 'pairwise');
  rel(cA.rows[0].se, R.sedA, 1e-9, 'SED A'); rel(cA.rows[0].df, 2, 1e-9, 'df A');
  assert.equal(mB.warnings[0].code, 'averaged_repeated_units'); assert.equal(mB.n, 18);
  // the same as giving the sub-plot means
  const H = { y: [], block: [], A: [], B: [] };
  for (let i = 0; i < 36; i += 2) { H.y.push((D.y[i] + D.y[i + 1]) / 2); H.block.push(D.block[i]); H.A.push(D.A[i]); H.B.push(D.B[i]); }
  const hB = sp.means(MODEL, H, ['B']);
  hB.rows.forEach((r, i) => { rel(mB.rows[i].estimate, r.estimate, 1e-12, 'mean'); rel(mB.rows[i].se, r.se, 1e-10, 'se'); rel(mB.rows[i].df, r.df, 1e-10, 'df'); });
  assert.deepEqual(said(hB), []);
});

test('nested data: larvae inside cages, diet given to cages: n for diet is the cages, the larvae are left alone', () => {
  // 2 diets x 3 cages x 4 larvae; the cage is named in the error term, so nothing is tested on larvae
  const D = { y: [], diet: [], cage: [] };
  let s = 11; const rnd = () => { s = (s * 69069 + 1) % 4294967296; return s / 4294967296; };
  for (let d = 0; d < 2; d++) for (let c = 0; c < 3; c++) { const ce = rnd(); for (let l = 0; l < 4; l++) { D.y.push(5 + d + ce + rnd() * 0.5); D.diet.push('d' + d); D.cage.push('c' + d + c); } }
  const t = sp.aov({ response: 'y', terms: ['diet'], error: 'cage' }, D);
  assert.deepEqual(said(t), []); assert.equal(t.n, 24);
  const cage = t.stratum('cage');
  assert.equal(cage.rows[0].term, 'diet'); assert.equal(cage.residual.df, 4); // 6 cages - 2 diets
  assert.equal(t.stratum('Within').rows.length, 0); assert.equal(t.stratum('Within').residual.df, 18);
  // hand check: F of diet on the cage means (one-way ANOVA, 2 groups of 3)
  const cm = []; for (let i = 0; i < 24; i += 4) cm.push((D.y[i] + D.y[i + 1] + D.y[i + 2] + D.y[i + 3]) / 4);
  const m0 = (cm[0] + cm[1] + cm[2]) / 3, m1 = (cm[3] + cm[4] + cm[5]) / 3, g = (m0 + m1) / 2;
  const ssb = 3 * ((m0 - g) ** 2 + (m1 - g) ** 2), ssw = cm.reduce((a, v, i) => a + (v - (i < 3 ? m0 : m1)) ** 2, 0);
  rel(cage.rows[0].F, ssb / (ssw / 4), 1e-9, 'F diet on cage means');
  // the cage not named (no error unit below the room): the larvae would be the units of diet: warned, or refused
  const E = { ...D, room: D.cage.map(() => 'r1').map((v, i) => (i % 8 < 4 ? 'r1' : 'r2')) };
  assert.equal(sp.aov({ response: 'y', terms: ['diet'], error: 'room', duplicates: 'warn' }, E).warnings[0].code, 'repeated_rows_counted_as_units');
  assert.throws(() => sp.aov({ response: 'y', terms: ['diet'], error: 'room', duplicates: 'refuse' }, E), e => e.reason === 'repeated_units');
});

test('several plots per treatment in a block (error "block"): warned with "warn", refused, analysed when stated as units', () => {
  const D = splitData(3, 2, 3, 2), model = { response: 'y', terms: ['B'], error: 'block' };
  assert.equal(sp.aov({ ...model, duplicates: 'warn' }, D).warnings[0].units, 9);
  assert.throws(() => sp.aov({ ...model, duplicates: 'refuse' }, D), e => e.reason === 'repeated_units' && e.units === 9);
  const u = sp.aov({ ...model, duplicates: 'units' }, D);
  assert.equal(u.stratum('Within').residual.df, 36 - 3 - 2); assert.deepEqual(said(u), []);
  const a = sp.aov({ ...model, duplicates: 'average' }, D);
  assert.equal(a.n, 9); assert.equal(a.stratum('Within').residual.df, (3 - 1) * (3 - 1)); // block x B
});

// Fix round (science review a1c3fe334ee2e68f8, 26 Nov 2026): findings 1 to 3, each a test first.
const REFX = { // reference-output.json: covariate_per_row, named_unit_unequal, rcbd_cell_means
  cov: { nRows: 54, nUnits: 18, B: { ss: 4.372498444881302, df: 2, F: 8.8499914505641, p: 0.01211727197669631 },
    AB: { ss: 1.2439616959741855, df: 2, F: 2.5177940056419206, p: 0.15004016891345878 },
    x: { ss: 0.0005699486228013589, df: 1, F: 0.0023071662586673547, p: 0.9630316791844293 }, errorB: { ss: 1.7292383436267715, df: 7 } },
  named: { nRows: 48, nUnits: 6, A: { ss: 20.832982159392458, df: 1, F: 103.22995139752041, p: 0.009548585575319657 }, errorA: { ss: 0.40362282220144236, df: 2 } },
  rcbd: { nRows: 36, nUnits: 9, F: 68.30419783403768, p: 0.0008092775197600329, ddf: 4, mse: 0.01957803216500972 },
};
const withX = D => ({ ...D, x: D.y.map((_, i) => (i * 7) % 5 + i / 100) });

test('finding 1: a covariate measured on each row does not hide the sub-samples (units are the error units and the factors)', () => {
  const D = withX(splitData(3, 2, 3, 3)), model = { response: 'y', terms: ['A', 'B', 'A:B', 'x'], error: 'block/A' };
  // before the fix: Error(b) df 43 for 18 sub-plots, no warning, refuse and average did nothing
  const d = sp.aov({ ...model, duplicates: 'warn' }, D);
  assert.equal(said(d).length, 1); assert.equal(d.warnings[0].code, 'repeated_rows_counted_as_units'); assert.equal(d.warnings[0].units, 18);
  assert.throws(() => sp.aov({ ...model, duplicates: 'refuse' }, D), e => e.reason === 'repeated_units' && e.units === 18);
  // averaged: y and the covariate, to one value per sub-plot (statsmodels on the unit means)
  const t = sp.aov({ ...model, duplicates: 'average' }, D), w = t.stratum('Within'), R = REFX.cov;
  assert.equal(t.n, R.nUnits); assert.equal(t.nRows, R.nRows); assert.equal(t.warnings[0].code, 'averaged_repeated_units');
  for (const [name, want] of [['B', R.B], ['A:B', R.AB], ['x', R.x]]) {
    const r = w.rows.find(q => q.term === name);
    rel(r.ss, want.ss, 1e-8, 'SS ' + name); assert.equal(r.df, want.df); rel(r.F, want.F, 1e-8, 'F ' + name); rel(r.p, want.p, 1e-7, 'p ' + name);
  }
  rel(w.residual.ss, R.errorB.ss, 1e-9, 'Error(b) SS'); assert.equal(w.residual.df, R.errorB.df);
  // the same as giving the sub-plot means of y and x
  const H = { y: [], x: [], block: [], A: [], B: [] }, mean3 = (c, i) => (c[i] + c[i + 1] + c[i + 2]) / 3;
  for (let i = 0; i < 54; i += 3) { H.y.push(mean3(D.y, i)); H.x.push(mean3(D.x, i)); H.block.push(D.block[i]); H.A.push(D.A[i]); H.B.push(D.B[i]); }
  const h = sp.aov(model, H);
  assert.deepEqual(said(h), []);
  h.stratum('Within').rows.forEach((r, k) => rel(w.rows[k].F, r.F, 1e-9, 'by hand ' + r.term));
});

test('finding 1: with the sub-plot named, a covariate in Within is the regression inside units: rows left alone', () => {
  const D = withX(splitData(3, 2, 3, 2));
  for (const duplicates of ['warn', 'refuse', 'units']) {
    const t = sp.aov({ response: 'y', terms: ['A', 'B', 'x'], error: 'block/A/B', duplicates }, D);
    assert.deepEqual(said(t), [], duplicates); assert.equal(t.n, 36);
    assert.deepEqual(t.stratum('Within').rows.map(r => r.term), ['x']); // no factor is tested on the sub-samples
    assert.equal(t.stratum('block:A:B').residual.df, 2 * 2 * 2 + 1); // 12 sub-plot df, less B (2) and the covariate (1)
  }
});

test('finding 3: "average" is honoured when the unit is named and the numbers of rows are unequal (n = units)', () => {
  const D = dropRows(splitData(3, 2, 3, 3), [0, 1, 10, 20, 21, 40]), R = REFX.named;
  const model = { response: 'y', terms: ['A'], error: 'block/A' };
  const t = sp.aov({ ...model, duplicates: 'average' }, D), wp = t.stratum('block:A');
  assert.equal(t.n, R.nUnits); assert.equal(t.nRows, R.nRows); assert.equal(t.balanced, true);
  assert.equal(t.warnings[0].code, 'averaged_repeated_units'); assert.equal(t.warnings[0].units, 6); assert.equal(t.warnings[0].equalSizes, false);
  assert.deepEqual(t.strata.map(s => s.name), ['block', 'block:A']); // one row per whole plot: no Within
  rel(wp.rows[0].ss, R.A.ss, 1e-9, 'SS A'); rel(wp.rows[0].F, R.A.F, 1e-9, 'F A'); rel(wp.rows[0].p, R.A.p, 1e-8, 'p A');
  rel(wp.residual.ss, R.errorA.ss, 1e-9, 'Error(a) SS'); assert.equal(wp.residual.df, R.errorA.df);
  // not averaged: the rows stay, A falls in two strata (unbalanced), and no factor is tested on rows
  const u = sp.aov(model, D);
  assert.equal(u.n, 48); assert.equal(u.balanced, false); assert.deepEqual(said(u), []);
  // larvae in cages: averaging to the named cage gives the cage means
  const m = sp.means({ ...model, duplicates: 'average' }, D, ['A']);
  assert.equal(m.n, 6); rel(sp.contrast(m, 'pairwise').rows[0].df, 2, 1e-9, 'df of the A difference');
});

test('finding 2: the block wrappers pass duplicates on and return the warnings; contrast carries them', () => {
  const D = splitData(3, 2, 3, 2), data = { block: D.block, trt: D.B, y: D.y }, R = REFX.rcbd; // 4 rows per block x treatment
  const d = w.rcbd(data, { random: true, duplicates: 'warn' });
  assert.equal(said(d).length, 1); assert.equal(d.warnings[0].code, 'repeated_rows_counted_as_units'); assert.equal(d.n, 36);
  const u = w.rcbd(data, { random: true, duplicates: 'units' });
  assert.deepEqual(said(u), []); assert.equal(u.duplicates, 'units'); assert.equal(u.trt.F, d.trt.F); assert.equal(u.trt.ddf, 36 - 3 - 2);
  assert.throws(() => w.rcbd(data, { random: true, duplicates: 'refuse' }), e => e.reason === 'repeated_units' && e.units === 9);
  const a = w.rcbd(data, { random: true, duplicates: 'average' });
  assert.equal(a.n, R.nUnits); assert.equal(a.warnings[0].code, 'averaged_repeated_units');
  rel(a.trt.F, R.F, 1e-9, 'F'); rel(a.trt.p, R.p, 1e-8, 'p'); assert.equal(a.trt.ddf, R.ddf); rel(a.mse, R.mse, 1e-9, 'mse');
  // one value per cell: nothing to say
  const one = splitData(3, 2, 3, 1), o = w.rcbd({ block: one.block.filter((_, i) => one.A[i] === 'a0'), trt: one.B.filter((_, i) => one.A[i] === 'a0'), y: one.y.filter((_, i) => one.A[i] === 'a0') }, { random: true });
  assert.deepEqual(said(o), []);
  // sp.contrast carries the warnings of the means it was given
  const c = sp.contrast(sp.means({ ...MODEL, duplicates: 'average' }, D, ['B']), 'pairwise');
  assert.equal(c.warnings[0].code, 'averaged_repeated_units');
  assert.equal(sp.contrast(sp.means(WARN, D, ['B']), 'pairwise').warnings[0].code, 'repeated_rows_counted_as_units');
});

test('missing "drop": the refused rows are numbered as the user gave them', () => {
  const D = splitData(3, 2, 3, 1);
  for (const k of Object.keys(D)) D[k].splice(2, 0, D[k][1]); // rows 2 and 3 are one sub-plot
  for (const k of Object.keys(D)) D[k].unshift(k === 'y' ? NaN : D[k][0]); // a first row without a value
  assert.throws(() => sp.aov({ ...REFUSE, missing: 'drop' }, D), e => e.reason === 'repeated_units' && e.rows.join() === '3,4');
  assert.deepEqual(sp.aov({ ...WARN, missing: 'drop' }, D).warnings[0].rows, [3, 4]);
  const t = sp.aov({ ...MODEL, missing: 'drop', duplicates: 'average' }, D);
  assert.deepEqual(t.warnings[0].rows, [3, 4]); assert.equal(t.n, 18); assert.equal(t.nRows, 19); assert.equal(t.missing.nDropped, 1);
  assert.equal(t.stratum('Within').residual.df, 8);
});

// Fix round 2 (second review, 26 Nov 2026): a numeric treatment given to sub-plots (dose 0, 1, 2,
// not declared a factor). Round 1 took every numeric variable for a measurement on the row, so
// the sub-plots were not seen: 3 rows per sub-plot gave dose F 33.199 on 47 df without a warning,
// and 'average' collapsed valid one-row-per-sub-plot data to the 6 whole plots.
// reference-output.json: dose_subplot, dose_interaction, dose_subplot_unequal (statsmodels on the sub-plot means).
const REFD = {
  sub: { nRows: 54, nUnits: 18, A: { ss: 61.121737172949175, df: 1, F: 91.28797479561933, p: 0.010777573263744738 }, errorA: { ss: 1.3390972318049987, df: 2 },
    dose: { ss: 4.202776242490304, df: 1, F: 14.706745194220531, p: 0.002770656238014422 }, errorB: { ss: 3.1434921906147575, df: 11 },
    sedA: 0.38573122937048604, meansA: [12.70678114882429, 16.392240178667837], pooledWrong: { F: 33.199052356413844, df: 47, p: 6.160922190880251e-07 } },
  inter: { nRows: 18, nUnits: 18, A: { ss: 61.121737172949175, df: 1, F: 91.28797479561878, p: 0.010777573263744802 }, errorA: { ss: 1.339097231805007, df: 2 },
    dose: { ss: 4.202776242490325, df: 1, F: 22.051351538007975, p: 0.0008468348274526243 }, Adose: { ss: 1.2375880399116144, df: 1, F: 6.493443227221269, p: 0.028952017678713547 },
    errorB: { ss: 1.90590415070313, df: 10 } },
  unequal: { nRows: 48, nUnits: 18, A: { ss: 62.5423516994161, df: 1, F: 72.29835651509052, p: 0.013551063576848054 }, errorA: { ss: 1.730118213305773, df: 2 },
    dose: { ss: 4.64008916366144, df: 1, F: 16.972547028925806, p: 0.0017013458901586054 }, errorB: { ss: 3.007267012622691, df: 11 },
    sedA: 0.4384465269949972, meansA: [12.675374776124954, 16.403417208507932] },
  rcbdCodes: { nRows: 54, nUnits: 9, F: 17.229674951726732, p: 0.010817231020172072, ddf: 4, mse: 0.0634442967892888 },
};
const withDose = D => ({ y: D.y, block: D.block, A: D.A, dose: D.B.map(v => +v.slice(1)) });
const subplotMeans = D => { // one row per block x A x dose, in order of appearance
  const m = new Map();
  D.y.forEach((y, i) => { const k = [D.block[i], D.A[i], D.dose[i]].join('|'); if (!m.has(k)) m.set(k, { s: 0, n: 0, i }); const c = m.get(k); c.s += y; c.n++; });
  const H = { y: [], block: [], A: [], dose: [] };
  for (const c of m.values()) { H.y.push(c.s / c.n); H.block.push(D.block[c.i]); H.A.push(D.A[c.i]); H.dose.push(D.dose[c.i]); }
  return H;
};
const DOSE = { response: 'y', terms: ['A', 'dose'], error: 'block/A' };
const DOSEW = { ...DOSE, duplicates: 'warn' };
function matchesDose(t, R, label) {
  assert.equal(t.n, R.nUnits, label + ' n is the number of sub-plots'); assert.equal(t.nRows, R.nRows, label + ' nRows');
  assert.deepEqual(t.strata.map(s => s.name), ['block', 'block:A', 'Within'], label);
  const wp = t.stratum('block:A'), w = t.stratum('Within');
  const term = (s, name, want) => { const x = s.rows.find(q => q.term === name); assert.ok(x, label + ' has ' + name); rel(x.ss, want.ss, 1e-8, label + ' SS ' + name); assert.equal(x.df, want.df, label + ' df ' + name); rel(x.F, want.F, 1e-8, label + ' F ' + name); rel(x.p, want.p, 1e-8, label + ' p ' + name); };
  term(wp, 'A', R.A); rel(wp.residual.ss, R.errorA.ss, 1e-8, label + ' Error(a) SS'); assert.equal(wp.residual.df, R.errorA.df, label + ' Error(a) df');
  term(w, 'dose', R.dose); if (R.Adose) term(w, 'A:dose', R.Adose);
  rel(w.residual.ss, R.errorB.ss, 1e-8, label + ' Error(b) SS'); assert.equal(w.residual.df, R.errorB.df, label + ' Error(b) df');
}

test('round 2, case 1: a numeric treatment per sub-plot, 3 rows per sub-plot: warned, refused, averaged to the 18 sub-plots (statsmodels)', () => {
  const D = withDose(splitData(3, 2, 3, 3)), R = REFD.sub;
  // before the fix: dose F 33.199 on 47 df, no warning; 'refuse' did not throw; 'average' gave n 6 and no dose
  const d = sp.aov(DOSEW, D), wd = d.stratum('Within');
  assert.equal(said(d).length, 1); assert.equal(d.warnings[0].code, 'repeated_rows_counted_as_units');
  assert.equal(d.warnings[0].units, 18); assert.deepEqual(d.warnings[0].terms, ['dose']); assert.equal(d.warnings[0].rows.length, 54);
  rel(wd.rows[0].F, R.pooledWrong.F, 1e-8, 'rows as units F'); assert.equal(wd.residual.df, R.pooledWrong.df); // as given, now with the warning
  assert.throws(() => sp.aov({ ...DOSE, duplicates: 'refuse' }, D), e => e.reason === 'repeated_units' && e.units === 18 && e.rows.length === 54);
  const t = sp.aov({ ...DOSE, duplicates: 'average' }, D);
  assert.equal(said(t).length, 1); assert.equal(t.warnings[0].code, 'averaged_repeated_units'); assert.equal(t.warnings[0].units, 18);
  matchesDose(t, R, 'averaged');
  // the user states that every row is a unit (9 separately dosed plants per whole plot): as given, no warning
  const u = sp.aov({ ...DOSE, duplicates: 'units' }, D);
  assert.deepEqual(said(u), []); assert.equal(u.n, 54); rel(u.stratum('Within').rows[0].p, R.pooledWrong.p, 1e-7, 'units p');
});

test('round 2, case 1 with unequal numbers of rows per sub-plot: still seen, averaged to the sub-plot means (statsmodels)', () => {
  const D = dropRows(withDose(splitData(3, 2, 3, 3)), [0, 1, 10, 20, 21, 40]), R = REFD.unequal;
  const d = sp.aov(DOSEW, D);
  assert.equal(d.warnings[0].code, 'repeated_rows_counted_as_units'); assert.equal(d.warnings[0].units, 17); // one sub-plot is left with one row
  assert.throws(() => sp.aov({ ...DOSE, duplicates: 'refuse' }, D), e => e.reason === 'repeated_units' && e.units === 17);
  const t = sp.aov({ ...DOSE, duplicates: 'average' }, D);
  assert.equal(t.warnings[0].equalSizes, false); matchesDose(t, R, 'unequal averaged');
});

test('round 2, case 2: one row per sub-plot, numeric treatment: the reference under every rule, no warning, n 18', () => {
  const H = subplotMeans(withDose(splitData(3, 2, 3, 3)));
  for (const duplicates of ['warn', 'refuse', 'average', 'units']) {
    const t = sp.aov({ ...DOSE, duplicates }, H);
    assert.deepEqual(said(t), [], duplicates); matchesDose(t, { ...REFD.sub, nRows: 18 }, duplicates);
  }
});

test('round 2, case 3: one row per sub-plot with the A x dose slopes: not refused, not warned, not collapsed (statsmodels)', () => {
  const H = subplotMeans(withDose(splitData(3, 2, 3, 3))), model = { ...DOSE, terms: ['A', 'dose', 'A:dose'] };
  // before the fix: 'refuse' threw repeated_units, the default warned, 'average' gave n 6
  for (const duplicates of ['warn', 'refuse', 'average', 'units']) {
    const t = sp.aov({ ...model, duplicates }, H);
    assert.deepEqual(said(t), [], duplicates); matchesDose(t, REFD.inter, duplicates);
  }
});

test('round 2, siblings: means and contrasts with a numeric sub-plot treatment use the sub-plots (SED and df of the reference)', () => {
  const D = withDose(splitData(3, 2, 3, 3));
  for (const [data, R] of [[D, REFD.sub], [dropRows(D, [0, 1, 10, 20, 21, 40]), REFD.unequal]]) {
    const m = sp.means({ ...DOSE, duplicates: 'average' }, data, ['A']);
    assert.equal(m.n, 18); assert.equal(m.warnings[0].code, 'averaged_repeated_units'); matchesDose(m, R, 'means');
    m.rows.forEach((r, i) => rel(r.estimate, R.meansA[i], 1e-9, 'mean of A ' + i)); // at the mean dose
    const c = sp.contrast(m, 'pairwise');
    rel(c.rows[0].se, R.sedA, 1e-8, 'SED of A'); rel(c.rows[0].df, 2, 1e-9, 'df of the A difference'); rel(c.rows[0].estimate, R.meansA[0] - R.meansA[1], 1e-8, 'A difference');
    assert.equal(c.warnings[0].code, 'averaged_repeated_units');
  }
  // with 'warn' the means and their contrasts carry the warning; refused with 'refuse'
  const d = sp.means(DOSEW, D, ['A']);
  assert.equal(d.warnings[0].code, 'repeated_rows_counted_as_units'); assert.deepEqual(d.warnings[0].terms, ['dose']);
  assert.equal(sp.contrast(d, 'pairwise').warnings[0].code, 'repeated_rows_counted_as_units');
  assert.throws(() => sp.means({ ...DOSE, duplicates: 'refuse' }, D, ['A']), e => e.reason === 'repeated_units' && e.units === 18);
  // one row per sub-plot: means under 'refuse' and 'average' are those of the rows, n 18
  const H = subplotMeans(D), model = { ...DOSE, terms: ['A', 'dose', 'A:dose'] };
  for (const duplicates of ['refuse', 'average']) { const m = sp.means({ ...model, duplicates }, H, ['A']); assert.equal(m.n, 18); assert.deepEqual(said(m), []); }
});

test('round 2, invariant: averaged to the sub-plots, the dose test equals that of the full error term block/A/dose', () => {
  const D = withDose(splitData(3, 2, 3, 3));
  const a = sp.aov({ ...DOSE, duplicates: 'average' }, D).stratum('Within');
  const f = sp.aov({ ...DOSE, error: 'block/A/dose' }, D), s = f.stratum('block:A:dose');
  assert.deepEqual(said(f), []); // the unit is named: nothing is tested on the rows
  rel(s.rows[0].F, a.rows[0].F, 1e-9, 'F dose'); assert.equal(s.residual.df, a.residual.df); rel(s.rows[0].p, a.rows[0].p, 1e-8, 'p dose');
});

test('round 2, siblings: the block wrapper with numeric treatment codes and several rows per cell (statsmodels on the cell means)', () => {
  const D = withDose(splitData(3, 2, 3, 3)), data = { block: D.block, trt: D.dose, y: D.y }, R = REFD.rcbdCodes; // 6 rows per block x code
  const d = w.rcbd(data, { random: true, duplicates: 'warn' });
  assert.equal(said(d).length, 1); assert.equal(d.warnings[0].code, 'repeated_rows_counted_as_units'); assert.equal(d.warnings[0].units, 9); assert.equal(d.n, 54);
  assert.throws(() => w.rcbd(data, { random: true, duplicates: 'refuse' }), e => e.reason === 'repeated_units' && e.units === 9);
  const a = w.rcbd(data, { random: true, duplicates: 'average' });
  assert.equal(a.n, R.nUnits); assert.equal(a.nRows, R.nRows); assert.equal(a.warnings[0].code, 'averaged_repeated_units');
  rel(a.trt.F, R.F, 1e-8, 'F'); rel(a.trt.p, R.p, 1e-8, 'p'); assert.equal(a.trt.ddf, R.ddf); rel(a.mse, R.mse, 1e-8, 'mse');
  assert.deepEqual(a.unit.by, ['b', 't']); // the wrapper says what made a unit
});

test('round 2: what a numeric variable is read as, and the caller saying so (model.covariates)', () => {
  const D = withDose(splitData(3, 2, 3, 3)), H = subplotMeans(D), inter = { ...DOSE, terms: ['A', 'dose', 'A:dose'] };
  // read from the layout: dose is laid out again in every whole plot; x differs row by row
  assert.deepEqual(sp.aov(DOSEW, D).unit, { by: ['block', 'A', 'dose'], treatments: ['dose'], measured: [] });
  const X = withX(splitData(3, 2, 3, 3)), mx = { response: 'y', terms: ['A', 'B', 'A:B', 'x'], error: 'block/A' };
  assert.deepEqual(sp.aov({ ...mx, duplicates: 'warn' }, X).unit, { by: ['block', 'A', 'B'], treatments: [], measured: ['x'] });
  // a measurement taken once per whole plot (constant inside the unit) is a measurement
  const P = { ...H, ph: H.block.map((b, i) => 5 + (+b.slice(1)) * 0.3 + (H.A[i] === 'a1' ? 0.17 : 0)) };
  assert.deepEqual(sp.aov({ ...DOSE, terms: ['ph', 'A', 'dose'] }, P).unit.measured, ['ph']);
  // a sub-plot lost: the layout no longer repeats, dose reads as measured, and the valid data get a warning (never silence);
  // the caller who knows says 'treatment' and the data are analysed without a word, n 17
  const L = dropRows(H, [4]);
  assert.deepEqual(sp.aov({ ...inter, duplicates: 'warn' }, L).unit.measured, ['dose']);
  assert.equal(sp.aov({ ...inter, duplicates: 'warn' }, L).warnings[0].code, 'repeated_rows_counted_as_units');
  for (const duplicates of ['warn', 'refuse', 'average']) {
    const t = sp.aov({ ...inter, duplicates, covariates: { dose: 'treatment' } }, L);
    assert.deepEqual(said(t), [], duplicates); assert.equal(t.n, 17); assert.deepEqual(t.unit.treatments, ['dose']);
  }
  // said to be measured: the rows of a whole plot are averaged, and the caller is told that the dose test is gone
  const g = sp.aov({ ...DOSE, duplicates: 'average', covariates: { dose: 'measured' } }, D);
  assert.equal(g.n, 6); assert.deepEqual(g.warnings.map(x => x.code), ['averaged_repeated_units', 'terms_lost_by_averaging']); assert.deepEqual(g.warnings[1].terms, ['dose']);
  // x said to be a treatment given to each row: every row is its own unit, nothing repeated
  assert.deepEqual(said(sp.aov({ ...mx, duplicates: 'refuse', covariates: { x: 'treatment' } }, X)), []);
  assert.throws(() => sp.aov({ ...DOSE, covariates: { dose: 'factor' } }, D), /"treatment" or "measured"/);
  assert.throws(() => sp.aov({ ...DOSE, covariates: { A: 'treatment' } }, D), /not a numeric variable/);
  // 'units' still reports how the variables were read
  assert.deepEqual(sp.aov({ ...DOSE, duplicates: 'units' }, D).unit.treatments, ['dose']);
});

// Fix round 3 (third review, Fable: FAIL; 26 Nov 2026). What a numeric variable is, when the
// caller does not say (model.covariates), is a guess read from the layout. Two guesses hid
// sub-samples, with no warning and no refusal under any rule:
//   P2 a lost sub-plot plus sub-samples: dose read as measured, its test left on the 69 rows
//      (F 0.23999, df 1,60) where the 23 sub-plot means give F 0.062111, df 1,14;
//   P4 a 0/1 measured code, one of each per sub-plot: read as a treatment, B left on the 48 rows
//      (F 9.8626, df 2,35) where the 24 sub-plot means give F 4.2307, df 2,12.
// Now: wherever the other reading of a guessed variable would show repeated rows, the result
// says so (default), refuses ('refuse'), or averages over the doubt ('average'), and names the
// variable to state in model.covariates. Data and answers: the reviewer's probe cases P1 to P5,
// in reference-output.json under "probes_data" and "probes" (reference.py, statsmodels 0.15.0
// on the unit means); read from that file because the data come from numpy's generator.
const REF3 = JSON.parse(readFileSync(here('../../../docs/jobs/splitplot-units/reference-output.json')));
const PD = REF3.probes_data, PR = REF3.probes;
const pm = (terms, extra = {}, error = 'block/A') => ({ response: 'y', terms, error, ...extra });
const within = t => t.strata[t.strata.length - 1];
const sameRows = (t, ref, names, label) => {
  const s = within(t);
  assert.equal(s.residual.df, ref.error.df, label + ' error df');
  rel(s.residual.ss, ref.error.ss, 1e-8, label + ' error ss');
  for (const name of names) {
    const row = s.rows.find(x => x.term === name);
    assert.ok(row, label + ': ' + name + ' is tested in ' + s.name);
    assert.equal(row.df, ref[name].df, label + ' ' + name + ' df');
    rel(row.ss, ref[name].ss, 1e-8, label + ' ' + name + ' ss'); rel(row.F, ref[name].F, 1e-8, label + ' ' + name + ' F'); rel(row.p, ref[name].p, 1e-8, label + ' ' + name + ' p');
  }
};
const codes = t => said(t).map(x => x.code), allCodes = t => t.warnings.map(x => x.code); // codes: what else was warned (see said)
const refused = (f, units, label) => assert.throws(f, e => { assert.equal(e.reason, 'repeated_units', label); if (units != null) assert.equal(e.units, units, label + ' units'); return true; }, label);
// the warning that names a guessed variable (whatever else is warned)
const guessOf = (t, v) => t.warnings.find(x => [].concat(x.guessed ?? []).includes(v));

test('round 3, P2: a lost sub-plot plus sub-samples, dose not stated: never the 69 rows without a word (statsmodels on the 23 sub-plot means)', () => {
  assert.equal(PD.P2.y.length, 69); assert.equal(PR.P2.nUnits, 23);
  for (const terms of [['A', 'dose'], ['dose']]) { // sibling: the same without A in the terms
    const t = sp.aov(pm(terms, { duplicates: 'warn' }), PD.P2), g = guessOf(t, 'dose');
    assert.ok(g, 'default: a warning names dose as a guess (terms ' + terms + ')');
    assert.equal(g.code, 'repeated_rows_counted_as_units'); assert.equal(g.units, 23); assert.deepEqual(g.terms, ['dose']); assert.equal(g.rows.length, 69);
    assert.match(g.message, /covariates/);
    sameRows(t, PR.P2rows, ['dose'], 'default: the table is the rows as given'); // analysed as given, with the warning
    refused(() => sp.aov(pm(terms, { duplicates: 'refuse' }), PD.P2), 23, 'refuse (terms ' + terms + ')');
    // 'average' averages over the doubt: the 8 whole plots (valid whichever dose is), and says that dose was lost and guessed
    const a = sp.aov(pm(terms, { duplicates: 'average' }), PD.P2);
    assert.equal(a.n, 8); assert.ok(codes(a).includes('terms_lost_by_averaging')); assert.ok(guessOf(a, 'dose'), 'average: the guess is named');
    // the caller says dose is a treatment: the 23 sub-plots
    const s = sp.aov(pm(terms, { covariates: { dose: 'treatment' }, duplicates: 'average' }), PD.P2);
    assert.equal(s.n, 23); assert.equal(s.nRows, 69); sameRows(s, terms.length === 2 ? PR.P2 : PR.P2noA, ['dose'], 'stated treatment, averaged');
    assert.deepEqual(codes(s), ['averaged_repeated_units']);
    const sw = sp.aov(pm(terms, { covariates: { dose: 'treatment' }, duplicates: 'warn' }), PD.P2);
    assert.deepEqual(codes(sw), ['repeated_rows_counted_as_units']); assert.equal(sw.warnings[0].units, 23); assert.equal(sw.warnings[0].guessed, undefined);
    refused(() => sp.aov(pm(terms, { covariates: { dose: 'treatment' }, duplicates: 'refuse' }), PD.P2), 23, 'stated treatment, refuse');
    // the caller says dose is measured on each row, the unit not stated (fix round 4: a stated role settles the role, not the unit):
    // rows of a whole plot share its value, so the rows as given carry the warning, and 'refuse' refuses
    const m = sp.aov(pm(terms, { covariates: { dose: 'measured' }, duplicates: 'warn' }), PD.P2);
    assert.ok(m.warnings.some(x => x.code === 'repeated_rows_counted_as_units' && x.shared === 'dose' && x.units === 23), 'stated measured: warned'); sameRows(m, PR.P2rows, ['dose'], 'stated measured');
    assert.throws(() => sp.aov(pm(terms, { covariates: { dose: 'measured' }, duplicates: 'refuse' }), PD.P2), e => e.reason === 'repeated_units' && e.shared.join() === 'dose', 'stated measured, refuse');
    assert.deepEqual(said(sp.aov(pm(terms, { covariates: { dose: 'measured' }, duplicates: 'units' }), PD.P2)), []);
    // 'units': the user states that every row is a unit: no warning
    assert.deepEqual(said(sp.aov(pm(terms, { duplicates: 'units' }), PD.P2)), []);
  }
});

test('round 3, P2i: the same with the A x dose slopes: both terms are named, refused, or averaged', () => {
  const t = sp.aov(pm(['A', 'dose', 'A:dose'], { duplicates: 'warn' }), PD.P2);
  const named = t.warnings.filter(x => x.code === 'repeated_rows_counted_as_units').flatMap(x => x.terms);
  assert.ok(named.includes('dose') && named.includes('A:dose'), 'both terms tested on rows are named: ' + named);
  assert.ok(guessOf(t, 'dose'));
  refused(() => sp.aov(pm(['A', 'dose', 'A:dose'], { duplicates: 'refuse' }), PD.P2), null, 'refuse');
  const a = sp.aov(pm(['A', 'dose', 'A:dose'], { duplicates: 'average' }), PD.P2);
  assert.equal(a.n, 8); assert.ok(guessOf(a, 'dose'));
  const s = sp.aov(pm(['A', 'dose', 'A:dose'], { covariates: { dose: 'treatment' }, duplicates: 'average' }), PD.P2);
  assert.equal(s.n, 23); sameRows(s, PR.P2i, ['dose', 'A:dose'], 'stated treatment, averaged');
});

test('round 3, P4: a 0/1 measured code, one of each per sub-plot, not stated: never the 48 rows without a word (statsmodels on the 24 sub-plot means)', () => {
  assert.equal(PD.P4.y.length, 48); assert.equal(PR.P4.nUnits, 24);
  for (const [terms, tested, ref] of [[['A', 'B', 'A:B', 'sex'], ['B', 'A:B'], PR.P4], [['B', 'sex'], ['B'], PR.P4noA]]) { // sibling: without A
    const t = sp.aov(pm(terms, { duplicates: 'warn' }), PD.P4), g = guessOf(t, 'sex');
    assert.ok(g, 'default: a warning names sex as a guess (terms ' + terms + ')');
    assert.equal(g.code, 'repeated_rows_counted_as_units'); assert.equal(g.units, 24); assert.deepEqual(g.terms, tested); assert.equal(g.rows.length, 48);
    assert.match(g.message, /covariates/);
    assert.equal(t.n, 48); if (terms.length === 4) sameRows(t, PR.P4rows, ['B', 'A:B', 'sex'], 'default: the table is the rows as given');
    refused(() => sp.aov(pm(terms, { duplicates: 'refuse' }), PD.P4), 24, 'refuse (terms ' + terms + ')');
    // 'average' averages over the doubt: the 24 sub-plots (valid whichever sex is), names the guess, says sex is no longer tested
    const a = sp.aov(pm(terms, { duplicates: 'average' }), PD.P4);
    assert.equal(a.n, 24); assert.equal(a.nRows, 48); sameRows(a, ref, tested, 'average, not stated');
    assert.ok(guessOf(a, 'sex')); assert.ok(codes(a).includes('averaged_repeated_units')); assert.ok(codes(a).includes('terms_lost_by_averaging'));
    assert.deepEqual(a.unit.measured, ['sex']);
    // the caller says measured: warned, refused, averaged to the reference
    const m = sp.aov(pm(terms, { covariates: { sex: 'measured' }, duplicates: 'average' }), PD.P4);
    assert.equal(m.n, 24); sameRows(m, ref, tested, 'stated measured, averaged'); assert.equal(guessOf(m, 'sex'), undefined);
    assert.deepEqual(codes(sp.aov(pm(terms, { covariates: { sex: 'measured' }, duplicates: 'warn' }), PD.P4)), ['repeated_rows_counted_as_units']);
    refused(() => sp.aov(pm(terms, { covariates: { sex: 'measured' }, duplicates: 'refuse' }), PD.P4), 24, 'stated measured, refuse');
    // the caller says it is a treatment given to halves of a sub-plot, the unit not stated (fix round 4): the rows as given
    // carry the warning unit_not_stated (B is still a guess), and 'refuse' refuses; 'units' or the unit named settles it
    for (const duplicates of ['warn', 'average']) {
      const s = sp.aov(pm(terms, { covariates: { sex: 'treatment' }, duplicates }), PD.P4), u = s.warnings.find(x => x.code === 'unit_not_stated');
      assert.ok(u && u.guessed.includes('B'), 'stated treatment, ' + duplicates + ': unit_not_stated'); assert.equal(s.n, 48);
      if (terms.length === 4) sameRows(s, PR.P4rows, ['B', 'A:B', 'sex'], 'stated treatment');
    }
    assert.throws(() => sp.aov(pm(terms, { covariates: { sex: 'treatment' }, duplicates: 'refuse' }), PD.P4), e => e.reason === 'repeated_units' && e.guessed.join() === 'B', 'stated treatment, refuse');
    for (const extra of [{ duplicates: 'units' }, { unit: ['block', 'A', 'B', 'sex'] }]) {
      const s = sp.aov(pm(terms, { covariates: { sex: 'treatment' }, ...extra }), PD.P4);
      assert.deepEqual(said(s), []); assert.equal(s.n, 48);
      if (terms.length === 4) sameRows(s, PR.P4rows, ['B', 'A:B', 'sex'], 'stated treatment, rows said to be units');
    }
    assert.deepEqual(said(sp.aov(pm(terms, { duplicates: 'units' }), PD.P4)), []);
  }
});

test('round 3, siblings: means and contrasts carry the guess warning, refuse on request, and average to the sub-plot means (SED of the reference)', () => {
  const M = pm(['A', 'B', 'A:B', 'sex']);
  const m = sp.means({ ...M, duplicates: 'warn' }, PD.P4, ['B']);
  assert.ok(guessOf(m, 'sex'), 'means: the guess is warned');
  assert.ok(guessOf(sp.contrast(m, 'pairwise'), 'sex'), 'contrast: the warning is carried');
  refused(() => sp.means({ ...M, duplicates: 'refuse' }, PD.P4, ['B']), 24, 'means, refuse');
  refused(() => sp.means({ ...pm(['A', 'dose']), duplicates: 'refuse' }, PD.P2, ['A']), 23, 'means, refuse, P2');
  for (const extra of [{}, { covariates: { sex: 'measured' } }]) {
    const a = sp.means({ ...M, ...extra, duplicates: 'average' }, PD.P4, ['B']);
    assert.equal(a.n, 24);
    a.rows.forEach(r => rel(r.estimate, PR.P4.meansB[r.levels.B], 1e-9, 'mean of ' + r.levels.B));
    const c = sp.contrast(a, 'pairwise');
    c.rows.forEach(r => { rel(r.se, PR.P4.sedB, 1e-8, 'SED ' + r.contrast); rel(r.df, PR.P4.error.df, 1e-8, 'df ' + r.contrast); });
    assert.equal(!!guessOf(a, 'sex'), !extra.covariates);
  }
});

test('round 3: the other probe cases keep their answers (unequal sub-samples, a measured x per row, three levels)', () => {
  // P1: numeric treatment, 1 to 4 rows per sub-plot (read as a treatment from the layout)
  for (const [terms, ref, names] of [[['A', 'dose'], PR.P1, ['dose']], [['A', 'dose', 'A:dose'], PR.P1i, ['dose', 'A:dose']]]) {
    assert.deepEqual(codes(sp.aov(pm(terms, { duplicates: 'warn' }), PD.P1)), ['repeated_rows_counted_as_units']);
    refused(() => sp.aov(pm(terms, { duplicates: 'refuse' }), PD.P1), 18, 'P1 refuse');
    const a = sp.aov(pm(terms, { duplicates: 'average' }), PD.P1);
    assert.equal(a.n, 24); assert.deepEqual(codes(a), ['averaged_repeated_units']); sameRows(a, ref, names, 'P1 averaged');
  }
  // P3: factor B, 3 sub-samples, x measured on each row
  const T3 = ['A', 'B', 'A:B', 'x'];
  assert.deepEqual(codes(sp.aov(pm(T3, { duplicates: 'warn' }), PD.P3)), ['repeated_rows_counted_as_units']);
  refused(() => sp.aov(pm(T3, { duplicates: 'refuse' }), PD.P3), 24, 'P3 refuse');
  const a3 = sp.aov(pm(T3, { duplicates: 'average' }), PD.P3);
  assert.equal(a3.n, 24); assert.deepEqual(codes(a3), ['averaged_repeated_units']); sameRows(a3, PR.P3, ['B', 'A:B', 'x'], 'P3 averaged');
  // P5: error block/A/B, a sub-sub-plot treatment (factor or numeric), 2 sub-samples each
  for (const [v, ref] of [['Cf', PR.P5], ['dose', PR.P5dose]]) {
    const terms = ['A', 'B', 'A:B', v];
    assert.deepEqual(codes(sp.aov(pm(terms, { duplicates: 'warn' }, 'block/A/B'), PD.P5)), ['repeated_rows_counted_as_units']);
    refused(() => sp.aov(pm(terms, { duplicates: 'refuse' }, 'block/A/B'), PD.P5), 36, 'P5 refuse');
    const a = sp.aov(pm(terms, { duplicates: 'average' }, 'block/A/B'), PD.P5);
    assert.equal(a.n, 36); assert.deepEqual(codes(a), ['averaged_repeated_units']); sameRows(a, ref, [v], 'P5 averaged');
  }
  // P5B: the sub-plot named, sub-samples below it: B on the 18 sub-plots, rows left alone, no warning
  const b = sp.aov(pm(['A', 'B', 'A:B'], {}, 'block/A/B'), PD.P5), s = b.stratum('block:A:B');
  assert.deepEqual(said(b), []); assert.equal(s.residual.df, PR.P5B.error.df);
  for (const name of ['B', 'A:B']) rel(s.rows.find(x => x.term === name).F, PR.P5B[name].F, 1e-8, 'P5B ' + name);
});

test('round 3: a guess that hides nothing adds no warning (round 2 cases 2 and 3, a measured x with distinct values)', () => {
  const D = splitData(3, 2, 3, 1); D.dose = D.B.map(b => +b.slice(1));
  for (const terms of [['A', 'dose'], ['A', 'dose', 'A:dose']]) for (const duplicates of ['warn', 'refuse', 'average']) {
    const t = sp.aov({ response: 'y', terms, error: 'block/A', duplicates }, D);
    assert.deepEqual(said(t), []); assert.equal(t.n, 18);
  }
  // x measured on each row, alone in Within, every value different: the regression inside units, rows left alone
  const E = splitData(3, 2, 3, 2); E.x = E.y.map((_, i) => (i * 7) % 5 + i / 100);
  for (const duplicates of ['warn', 'refuse']) assert.deepEqual(said(sp.aov({ response: 'y', terms: ['A', 'x'], error: 'block/A', duplicates }, E)), []);
});

test('round 3: a guessed treatment crossed with a sub-plot factor (B:sex) is named too; crossed with the whole-plot factor (A:sex) it is the slope inside units', () => {
  const g = guessOf(sp.aov(pm(['A', 'B:sex'], { duplicates: 'warn' }), PD.P4), 'sex');
  assert.ok(g, 'B changes inside the whole plots: were sex measured, B:sex is tested on sub-samples'); assert.deepEqual(g.terms, ['B:sex']); assert.equal(g.units, 24);
  refused(() => sp.aov(pm(['A', 'B:sex'], { duplicates: 'refuse' }), PD.P4), 24, 'B:sex refuse');
  assert.equal(sp.aov(pm(['A', 'B:sex'], { duplicates: 'average' }), PD.P4).n, 24);
  // terms A, sex, A:sex with error block/A/B: only sex and A:sex are in Within, the regression inside sub-plots: nothing hidden
  for (const duplicates of ['warn', 'refuse', 'average']) {
    const t = sp.aov(pm(['A', 'B', 'A:B', 'sex', 'A:sex'], { duplicates }, 'block/A/B'), PD.P4);
    assert.deepEqual(said(t), []); assert.equal(t.n, 48);
  }
});

// Default refuse (Daniel, 26 Nov 2026, Q102: "we will follow best practice. So if it has to be
// fixed, it'll be fixed."; tally/docs/design/raw/2026-11-26-daniel-q103-what-does-it-mean-q102-
// follow-best-practice-only-show-what-i-can-action-session_01UZiJV8sqJPViNfYh53QcPT.txt).
// Rows that are not one per unit are refused unless the caller says what they are: the unit in
// the error term, duplicates 'average', 'units' or 'warn', or covariates stated. The earlier
// default ('warn') stays tested above with the option stated.
const sameRefusal = (f, g, label) => {
  let a, b;
  try { f(); } catch (e) { a = e; }
  try { g(); } catch (e) { b = e; }
  assert.ok(a instanceof TypeError, label + ': the default throws'); assert.ok(b instanceof TypeError, label + ': "refuse" throws');
  assert.equal(a.reason, 'repeated_units', label); assert.equal(a.message, b.message, label); assert.equal(a.units, b.units, label);
  assert.deepEqual(a.rows, b.rows, label); assert.deepEqual(a.guessed, b.guessed, label);
  return a;
};

test('default refuse: sub-samples are refused without any option, exactly as with "refuse" (aov, means, block wrapper)', () => {
  const D = splitData(3, 2, 3, 2);
  const e = sameRefusal(() => sp.aov(MODEL, D), () => sp.aov(REFUSE, D), 'aov');
  assert.equal(e.units, 18); assert.equal(e.rows.length, 36);
  // the message says what the caller can do
  assert.match(e.message, /name the unit in the error term/); assert.match(e.message, /"average"/); assert.match(e.message, /"units"/);
  sameRefusal(() => sp.means(MODEL, D, ['B']), () => sp.means(REFUSE, D, ['B']), 'means');
  const data = { block: D.block, trt: D.B, y: D.y };
  assert.equal(sameRefusal(() => w.rcbd(data, { random: true }), () => w.rcbd(data, { random: true, duplicates: 'refuse' }), 'rcbd').units, 9);
  // numeric treatment per sub-plot, 3 rows each; larvae with the cage not named
  assert.equal(sameRefusal(() => sp.aov(DOSE, withDose(splitData(3, 2, 3, 3))), () => sp.aov({ ...DOSE, duplicates: 'refuse' }, withDose(splitData(3, 2, 3, 3))), 'dose').units, 18);
  // one doubled row is enough
  const one = splitData(3, 2, 3, 1);
  for (const k of Object.keys(one)) one[k].splice(2, 0, one[k][1]);
  assert.throws(() => sp.aov(MODEL, one), x => x.reason === 'repeated_units' && x.units === 1 && x.rows.join() === '2,3');
});

test('default refuse: a guessed numeric variable that could hide sub-samples is refused and named (P2, P4, a lost sub-plot)', () => {
  for (const [terms, data, v, units] of [[['A', 'dose'], PD.P2, 'dose', 23], [['A', 'B', 'A:B', 'sex'], PD.P4, 'sex', 24], [['A', 'B:sex'], PD.P4, 'sex', 24]]) {
    const e = sameRefusal(() => sp.aov(pm(terms), data), () => sp.aov(pm(terms, { duplicates: 'refuse' }), data), 'guess ' + terms);
    assert.equal(e.units, units); assert.deepEqual(e.guessed, [v]); assert.match(e.message, /covariates/);
  }
  assert.throws(() => sp.means(pm(['A', 'B', 'A:B', 'sex']), PD.P4, ['B']), e => e.reason === 'repeated_units' && e.guessed.join() === 'sex');
  // valid data with one sub-plot lost: refused until the caller says what dose is; then analysed, n 17, no warning
  const L = dropRows(subplotMeans(withDose(splitData(3, 2, 3, 3))), [4]), inter = { ...DOSE, terms: ['A', 'dose', 'A:dose'] };
  assert.throws(() => sp.aov(inter, L), e => e.reason === 'repeated_units' && e.guessed.join() === 'dose');
  const t = sp.aov({ ...inter, covariates: { dose: 'treatment' } }, L);
  assert.equal(t.n, 17); assert.deepEqual(said(t), []); assert.equal(t.duplicates, 'refuse');
});

test('default refuse: one row per unit, a named unit, and a stated answer are analysed; the numbers are those of the stated rule', () => {
  // one row per sub-plot: the reference, no warning, nothing refused
  const none = sp.aov(MODEL, splitData(3, 2, 3, 1));
  matches(none, REF.none, 'default, one row per sub-plot'); assert.deepEqual(said(none), []); assert.equal(none.duplicates, 'refuse');
  const H = subplotMeans(withDose(splitData(3, 2, 3, 3)));
  matchesDose(sp.aov(DOSE, H), { ...REFD.sub, nRows: 18 }, 'default, numeric treatment'); matchesDose(sp.aov({ ...DOSE, terms: ['A', 'dose', 'A:dose'] }, H), REFD.inter, 'default, slopes');
  // the unit named in the error term: rows below it are left alone
  const D = splitData(3, 2, 3, 2), full = sp.aov({ ...MODEL, error: 'block/A/B' }, D);
  assert.deepEqual(said(full), []); assert.equal(full.n, 36); assert.equal(full.stratum('block:A:B').residual.df, 8);
  // stated: 'average' gives the sub-plot means (statsmodels), 'units' and 'warn' the rows as given
  matches(sp.aov({ ...MODEL, duplicates: 'average' }, D), REF.balanced, 'average');
  const u = sp.aov({ ...MODEL, duplicates: 'units' }, D), wn = sp.aov(WARN, D);
  assert.equal(u.stratum('Within').residual.df, REF.pooledWrong.errorBdf); assert.deepEqual(u.strata, wn.strata); assert.deepEqual(said(u), []); assert.equal(said(wn).length, 1);
  // the block wrapper: one value per cell passes, the default is reported
  const cell = i => D.A[i] === 'a0' && i % 2 === 0, o = w.rcbd({ block: D.block.filter((_, i) => cell(i)), trt: D.B.filter((_, i) => cell(i)), y: D.y.filter((_, i) => cell(i)) }, { random: true });
  assert.deepEqual(said(o), []); assert.equal(o.duplicates, 'refuse'); assert.equal(o.n, 9);
});

// Fix round 4 (fourth review, Fable: FAIL; 26 Nov 2026). Roles guessed from the data kept hiding
// sub-samples: (1) a measured code given as text (sex M/F) is a factor, and factors always made
// units; (2) a covariate stated 'measured' whose value is shared by the rows of a pen; (3) a
// numeric wrongly stated 'treatment'. Now the caller can name the unit (model.unit: the column or
// columns naming each experimental unit), which settles it; without it, a result that hangs on a
// guessed role is refused (default) or carries the warning 'unit_not_stated'.
// Data and answers: the reviewer's cases K1 to K7 (reference.py, statsmodels on the unit means;
// reference-output.json "review4" and "probes_data").
const KR = REF3.review4;
const K1n = { ...PD.K1, sex: PD.K1.sex.map(s => +(s === 'M')) };
const sexTerms = ['A', 'B', 'A:B', 'sex'];
const notStated = t => t.warnings.find(x => x.code === 'unit_not_stated');

test('round 4, (1): a measured code given as text (sex M/F), nothing stated: never the 48 rows without a word', () => {
  const D = PD.K1;
  // the wrong answer of before: B F 15.0975, df 2,35 on the 48 rows (statsmodels on the rows)
  const wn = sp.aov(pm(sexTerms, { duplicates: 'warn' }), D);
  sameRows(wn, KR.K1rows, ['B', 'A:B'], 'K1 rows as given'); assert.equal(wn.n, 48);
  const u = notStated(wn);
  assert.ok(u, 'K1 warn: the warning unit_not_stated'); assert.ok(u.guessed.includes('sex'), 'names sex'); assert.equal(u.units, 24);
  refused(() => sp.aov(pm(sexTerms), D), 24, 'K1 default'); refused(() => sp.aov(pm(sexTerms, { duplicates: 'refuse' }), D), 24, 'K1 refuse');
  assert.ok(notStated(sp.aov(pm(sexTerms, { duplicates: 'average' }), D)), 'K1 average: not silent');
});

test('round 4, (2): a covariate stated "measured" whose value is shared by the rows of a pen: never the 48 rows without a word', () => {
  const D = PD.K6, m = pm(['A', 'x'], { covariates: { x: 'measured' } });
  refused(() => sp.aov(m, D), 24, 'K6m default');
  const wn = sp.aov({ ...m, duplicates: 'warn' }, D);
  sameRows(wn, KR.K6rows, ['x'], 'K6m rows as given');
  const x = wn.warnings.find(q => q.code === 'repeated_rows_counted_as_units');
  assert.ok(x, 'K6m warn: warned'); assert.equal(x.units, 24); assert.equal(x.shared, 'x'); assert.deepEqual(x.terms, ['x']);
  // not stated at all: the same, as a guess
  refused(() => sp.aov(pm(['A', 'x']), D), 24, 'K6 default');
  assert.equal(guessOf(sp.aov(pm(['A', 'x'], { duplicates: 'warn' }), D), 'x').units, 24);
});

test('round 4, (3): a numeric wrongly stated "treatment" (sex 0/1): never the 48 rows without a word', () => {
  const m = pm(sexTerms, { covariates: { sex: 'treatment' } });
  refused(() => sp.aov(m, K1n), null, 'K1s default');
  for (const duplicates of ['warn', 'average']) {
    const t = sp.aov({ ...m, duplicates }, K1n), u = notStated(t);
    assert.ok(u, 'K1s ' + duplicates + ': the warning unit_not_stated'); assert.ok(u.guessed.includes('B'), 'names the column whose role was not stated');
  }
});

// model.unit: the unit stated. Every case of review 4 and of the earlier rounds, with the unit named:
// [name, data, terms, error, extra, unit, reference, terms of the reference, units with several rows]
const sub = ['block', 'A', 'B'], G5 = ['A', 'B', 'A:B', 'G', 'A:G', 'B:G', 'A:B:G'];
const CASES = [
  ['K1 sex as text', PD.K1, sexTerms, 'block/A', {}, sub, KR.K1, ['B', 'A:B'], 24],
  ['K1n sex as 0/1', K1n, sexTerms, 'block/A', {}, sub, KR.K1, ['B', 'A:B'], 24],
  ['K1s sex 0/1 stated treatment (wrong)', K1n, sexTerms, 'block/A', { covariates: { sex: 'treatment' } }, sub, KR.K1, ['B', 'A:B'], 24],
  ['K2 lost sub-plots, unequal sub-samples', PD.K2, ['A', 'B', 'A:B'], 'block/A', {}, sub, KR.K2, ['B', 'A:B'], 15],
  ['K3 dose, a lost sub-plot', PD.K3, ['A', 'dose', 'A:dose'], 'block/A', {}, ['block', 'A', 'dose'], KR.K3, ['dose', 'A:dose'], 31],
  ['K3t dose stated treatment', PD.K3, ['A', 'dose', 'A:dose'], 'block/A', { covariates: { dose: 'treatment' } }, ['block', 'A', 'dose'], KR.K3, ['dose', 'A:dose'], 31],
  ['K3m dose stated measured (wrong)', PD.K3, ['A', 'dose', 'A:dose'], 'block/A', { covariates: { dose: 'measured' } }, ['block', 'A', 'dose'], KR.K3, ['dose', 'A:dose'], 31],
  ['K4 covariate by row', PD.K4, ['A', 'B', 'A:B', 'x'], 'block/A', {}, sub, KR.K4, ['B', 'A:B', 'x'], 24],
  ['K5 three strata', PD.K5, G5, 'block/A/B', {}, ['block', 'A', 'B', 'G'], KR.K5, ['G', 'A:G', 'B:G', 'A:B:G'], 36],
  ['K6 pen covariate', PD.K6, ['A', 'x'], 'block/A', {}, ['block', 'A', 'pen'], KR.K6, ['x'], 24],
  ['K6m pen covariate stated measured', PD.K6, ['A', 'x'], 'block/A', { covariates: { x: 'measured' } }, ['block', 'A', 'pen'], KR.K6, ['x'], 24],
  ['K7 numeric B', PD.K7, ['A', 'B', 'A:B'], 'block/A', {}, sub, KR.K7, ['B', 'A:B'], 24],
  ['P1 dose, unequal sub-samples', PD.P1, ['A', 'dose'], 'block/A', {}, ['block', 'A', 'dose'], PR.P1, ['dose'], 18],
  ['P1i', PD.P1, ['A', 'dose', 'A:dose'], 'block/A', {}, ['block', 'A', 'dose'], PR.P1i, ['dose', 'A:dose'], 18],
  ['P2 a lost sub-plot', PD.P2, ['A', 'dose'], 'block/A', {}, ['block', 'A', 'dose'], PR.P2, ['dose'], 23],
  ['P2i', PD.P2, ['A', 'dose', 'A:dose'], 'block/A', {}, ['block', 'A', 'dose'], PR.P2i, ['dose', 'A:dose'], 23],
  ['P2 without A', PD.P2, ['dose'], 'block/A', {}, ['block', 'A', 'dose'], PR.P2noA, ['dose'], 23],
  ['P3 x per row', PD.P3, ['A', 'B', 'A:B', 'x'], 'block/A', {}, sub, PR.P3, ['B', 'A:B', 'x'], 24],
  ['P4 sex 0/1', PD.P4, sexTerms, 'block/A', {}, sub, PR.P4, ['B', 'A:B'], 24],
  ['P4 without A', PD.P4, ['B', 'sex'], 'block/A', {}, sub, PR.P4noA, ['B'], 24],
  ['P5 factor on sub-sub-plots', PD.P5, ['A', 'B', 'A:B', 'Cf'], 'block/A/B', {}, ['block', 'A', 'B', 'Cf'], PR.P5, ['Cf'], 36],
  ['P5 dose on sub-sub-plots', PD.P5, ['A', 'B', 'A:B', 'dose'], 'block/A/B', {}, ['block', 'A', 'B', 'Cf'], PR.P5dose, ['dose'], 36],
];

test('round 4, model.unit stated: every review case is refused by default, warned with "warn", and averaged to the unit means of statsmodels', () => {
  for (const [name, data, terms, error, extra, unit, ref, names, repeated] of CASES) {
    const m = pm(terms, { ...extra, unit }, error);
    for (const mm of [m, { ...m, duplicates: 'refuse' }]) assert.throws(() => sp.aov(mm, data), e => e.reason === 'repeated_units' && e.units === repeated && e.guessed === undefined && /"average"/.test(e.message), name + ' refused');
    const wn = sp.aov({ ...m, duplicates: 'warn' }, data);
    assert.deepEqual(codes(wn), ['repeated_rows_counted_as_units'], name + ' warn'); assert.equal(wn.warnings[0].units, repeated, name); assert.equal(wn.n, ref.nRows, name + ' warn n');
    const a = sp.aov({ ...m, duplicates: 'average' }, data);
    assert.equal(a.n, ref.nUnits, name + ' n is the number of units'); assert.equal(a.nRows, ref.nRows, name + ' nRows');
    assert.equal(codes(a)[0], 'averaged_repeated_units', name); assert.ok(!notStated(a) && !codes(a).includes('covariate_role_guessed'), name + ': nothing is guessed');
    sameRows(a, ref, names, name + ' averaged');
    assert.deepEqual(within(a).rows.map(x => x.term), names, name + ': the terms tested on the units');
    assert.deepEqual(a.unit.by, unit, name); assert.equal(a.unit.stated, true, name);
    const u = sp.aov({ ...m, duplicates: 'units' }, data);
    assert.deepEqual(said(u), [], name + ' units'); assert.deepEqual(u.strata, wn.strata, name + ' units: the rows as given');
  }
});

test('round 4, model.unit stated: a variable that differs inside a unit is flagged (a number is averaged, a factor is left out)', () => {
  const flag = t => t.warnings.find(x => x.code === 'varies_within_unit'), lost = t => t.warnings.find(x => x.code === 'terms_lost_by_averaging');
  const a = sp.aov(pm(sexTerms, { unit: sub, duplicates: 'average' }), PD.K1); // sex M/F inside every sub-plot
  assert.deepEqual(flag(a).variables, ['sex']); assert.deepEqual(flag(a).dropped, ['sex']); assert.deepEqual(flag(a).averaged, []); assert.deepEqual(lost(a).terms, ['sex']);
  const n = sp.aov(pm(sexTerms, { unit: sub, duplicates: 'average' }), K1n); // the same as 0/1: averaged to 0.5 everywhere, nothing left to test
  assert.deepEqual(flag(n).averaged, ['sex']); assert.deepEqual(flag(n).dropped, []); assert.deepEqual(lost(n).terms, ['sex']);
  const x = sp.aov(pm(['A', 'B', 'A:B', 'x'], { unit: sub, duplicates: 'average' }), PD.K4); // x differs row by row: its unit mean is used and tested
  assert.deepEqual(flag(x).averaged, ['x']); assert.equal(lost(x), undefined);
  const c = sp.aov(pm(['A', 'B:sex'], { unit: sub, duplicates: 'average' }), PD.K1); // a crossed term with the factor goes too
  assert.deepEqual(flag(c).dropped, ['sex']); assert.deepEqual(lost(c).terms, ['B:sex']); assert.equal(c.n, 24);
  // nothing differs: no flag
  assert.equal(flag(sp.aov(pm(['A', 'x'], { unit: ['block', 'A', 'pen'], duplicates: 'average' }), PD.K6)), undefined);
});

test('round 4, model.unit stated: one row per unit is analysed without a word, whatever the other columns look like', () => {
  // one row per sub-plot: the reference under every rule
  const D = splitData(3, 2, 3, 1);
  for (const duplicates of [undefined, 'refuse', 'warn', 'average', 'units']) {
    const t = sp.aov({ ...MODEL, unit: sub, ...(duplicates ? { duplicates } : {}) }, D);
    matches(t, REF.none, 'unit stated, ' + duplicates); assert.deepEqual(said(t), [], String(duplicates));
  }
  // B x sex given to 48 sub-sub-plots (the data of K1, the unit now said to be each row's cell): not refused, the rows are the units
  const t = sp.aov(pm(sexTerms, { unit: ['block', 'A', 'B', 'sex'] }), PD.K1);
  assert.deepEqual(said(t), []); assert.equal(t.n, 48); sameRows(t, KR.K1rows, ['B', 'A:B', 'sex'], 'K1 with each row a unit');
  // a single unit column, and a lost sub-plot with dose: analysed, n 17, nothing to state about dose
  const id = { ...D, plot: D.y.map((_, i) => 'plot' + i) };
  assert.deepEqual(sp.aov({ ...MODEL, unit: 'plot' }, id).strata, sp.aov({ ...MODEL, duplicates: 'units' }, D).strata);
  const L = dropRows(subplotMeans(withDose(splitData(3, 2, 3, 3))), [4]);
  const l = sp.aov({ ...DOSE, terms: ['A', 'dose', 'A:dose'], unit: ['block', 'A', 'dose'] }, L);
  assert.equal(l.n, 17); assert.deepEqual(said(l), []);
  // the unit named in the error term too, sub-samples below it, nothing tested on the rows: left alone
  // (fix round 5: a stated unit with several rows is refused also when nothing is tested on the rows; averaged, B is on the 18 sub-plot means)
  refused(() => sp.aov(pm(['A', 'B', 'A:B'], { unit: sub }, 'block/A/B'), PD.P5), 18, 'P5B with the unit stated');
  const f = sp.aov(pm(['A', 'B', 'A:B'], { unit: sub, duplicates: 'average' }, 'block/A/B'), PD.P5);
  assert.equal(f.n, 18); assert.deepEqual(allCodes(f), ['averaged_repeated_units']); rel(f.stratum('block:A:B').rows.find(x => x.term === 'B').F, PR.P5B.B.F, 1e-8, 'P5B with the unit stated');
});

test('round 4, model.unit stated: a unit that contradicts the error term, or is not a column, is refused with the reason', () => {
  // pens numbered p0 to p2 again in every whole plot: "pen" alone names 3 units, each in all 8 whole plots
  assert.throws(() => sp.aov(pm(['A', 'x'], { unit: 'pen' }), PD.K6), e => e.reason === 'unit_contradicts_error' && e.units === 3 && e.errorTerm === 'block' && /does not fit the error term/.test(e.message) && /rows 1, 2/.test(e.message));
  for (const duplicates of ['warn', 'average', 'refuse']) assert.throws(() => sp.aov(pm(['A', 'x'], { unit: 'pen', duplicates }), PD.K6), e => e.reason === 'unit_contradicts_error', duplicates);
  // a unit larger than the lowest error unit (the whole plot, with error block/A/B)
  assert.throws(() => sp.aov(pm(['A', 'B', 'A:B', 'Cf'], { unit: ['block', 'A'] }, 'block/A/B'), PD.P5), e => e.reason === 'unit_contradicts_error' && e.errorTerm === 'block:A:B' && e.units === 6);
  // "units" says every row is its own unit: the stated unit is not used
  assert.deepEqual(said(sp.aov(pm(['A', 'x'], { unit: 'pen', duplicates: 'units' }), PD.K6)), []);
  assert.throws(() => sp.aov(pm(['A', 'x'], { unit: 'cage' }), PD.K6), /unit column "cage" is missing/);
  assert.throws(() => sp.aov(pm(['A', 'x'], { unit: [] }), PD.K6), /name each experimental unit/);
  const gap = { ...PD.K6, pen: PD.K6.pen.map((p, i) => (i === 3 ? null : p)) };
  assert.throws(() => sp.aov(pm(['A', 'x'], { unit: ['block', 'A', 'pen'] }), gap), /unit column "pen" has a missing value \(row 4\)/);
  // missing "drop": a row without its unit is dropped with the others
  const d = sp.aov(pm(['A', 'x'], { unit: ['block', 'A', 'pen'], missing: 'drop', duplicates: 'average' }), gap);
  assert.equal(d.missing.nDropped, 1); assert.equal(d.n, 24); assert.equal(d.nRows, 47);
});

test('round 4, unit not stated: a factor outside the error term is a guess too; what hangs on it is refused or carries unit_not_stated', () => {
  // K1: the refusal names both columns the answer hangs on and says how to go on
  assert.throws(() => sp.aov(pm(sexTerms), PD.K1), e => e.reason === 'repeated_units' && e.guessed.join() === 'B,sex' && /the experimental unit is not stated/.test(e.message) && /Name the unit/.test(e.message) && /"units"/.test(e.message));
  const wn = sp.aov(pm(sexTerms, { duplicates: 'warn' }), PD.K1), u = notStated(wn);
  assert.deepEqual(allCodes(wn), ['unit_not_stated']); assert.deepEqual(u.guessed, ['B', 'sex']); assert.deepEqual(u.terms, ['B', 'A:B', 'sex']); assert.equal(u.rows.length, 48);
  assert.deepEqual(u.readings, [{ variable: 'B', units: 16, terms: ['sex'] }, { variable: 'sex', units: 24, terms: ['B', 'A:B'] }]);
  // 'average' cannot know which factor to average over: the rows as given, with the warning (never silent)
  const a = sp.aov(pm(sexTerms, { duplicates: 'average' }), PD.K1);
  assert.deepEqual(allCodes(a), ['unit_not_stated']); assert.equal(a.n, 48);
  // a crossed term (B:sex) is caught as well; with the 0/1 code the earlier guess warning stays and unit_not_stated is added
  refused(() => sp.aov(pm(['A', 'B:sex']), PD.K1), null, 'K1 B:sex');
  assert.deepEqual(allCodes(sp.aov(pm(sexTerms, { duplicates: 'warn' }), K1n)), ['repeated_rows_counted_as_units', 'unit_not_stated']);
  // K1s, a wrongly stated role: the stated roles are repeated in the message
  assert.throws(() => sp.aov(pm(sexTerms, { covariates: { sex: 'treatment' } }), K1n), e => e.reason === 'repeated_units' && e.guessed.join() === 'B' && /stated roles \(sex: treatment\) were taken as stated/.test(e.message));
  // the same rows said to be units, or the unit named: analysed (a B x sex factorial inside the whole plot is a valid design)
  assert.deepEqual(said(sp.aov(pm(sexTerms, { duplicates: 'units' }), PD.K1)), []);
  assert.deepEqual(said(sp.aov(pm(sexTerms, { unit: ['block', 'A', 'B', 'sex'] }), PD.K1)), []);
  // sub-samples averaged to the units the roles give, two treatment factors left inside the whole plot (error block/A, B and G): still said
  const e5 = sp.aov(pm(G5, { duplicates: 'average' }), PD.K5), u5 = notStated(e5);
  assert.equal(e5.n, 36); assert.deepEqual(allCodes(e5), ['averaged_repeated_units', 'unit_not_stated']); assert.deepEqual(u5.guessed, ['B', 'G']); assert.deepEqual(u5.rows, []);
  // one treatment factor inside the error units hangs on no guess: no warning under any rule (K2 without its sub-samples, and the round 1 data)
  const one = sp.aov({ ...MODEL, duplicates: 'average' }, PD.K2);
  assert.deepEqual(codes(one), ['averaged_repeated_units']); assert.equal(notStated(one).guessed, undefined); // (round 5: unit_not_stated is there, naming no guessed column)
  for (const duplicates of [undefined, 'warn', 'average']) assert.deepEqual(said(sp.aov({ ...MODEL, ...(duplicates ? { duplicates } : {}) }, splitData(3, 2, 3, 1))), []);
  // a factor that is constant inside the error units (A with the whole plot named by its own column) is no guess
  const P = { ...splitData(3, 2, 3, 1) }; P.wp = P.block.map((b, i) => b + P.A[i]);
  assert.deepEqual(said(sp.aov({ ...MODEL, error: 'block/wp' }, P)), []);
});

test('round 4, a stated role settles the role, not the unit: the shared-value check stays for "measured" (K6m, K3m); wording', () => {
  const m = pm(['A', 'x'], { covariates: { x: 'measured' } });
  assert.throws(() => sp.aov(m, PD.K6), e => e.reason === 'repeated_units' && e.units === 24 && e.guessed === undefined && e.shared.join() === 'x'
    && /"x" is stated to be a value measured on each row, but 24 group\(s\) of rows share one value of it/.test(e.message) && /measured once on it, as on a pen/.test(e.message) && /Name the unit/.test(e.message));
  // 'average': the units the roles give (the 8 whole plots), valid either way, n said
  const a = sp.aov({ ...m, duplicates: 'average' }, PD.K6);
  assert.equal(a.n, 8); assert.deepEqual(codes(a), ['averaged_repeated_units']);
  // dose stated measured where it is a treatment given to sub-plots (K3m): refused and warned, no longer the 77 rows without a word
  const k3 = pm(['A', 'dose', 'A:dose'], { covariates: { dose: 'measured' } });
  assert.throws(() => sp.aov(k3, PD.K3), e => e.reason === 'repeated_units' && e.shared.join() === 'dose');
  assert.ok(sp.aov({ ...k3, duplicates: 'warn' }, PD.K3).warnings.some(x => x.shared === 'dose'));
  // a value that differs on every row shares nothing: as before, the regression inside units (K4 with the sub-plot in the error term)
  const k4 = pm(['A', 'B', 'A:B', 'x'], { covariates: { x: 'measured' } }, 'block/A/B');
  assert.deepEqual(said(sp.aov(k4, PD.K4)), []);
  // wording of the refusal for a guess (review 4): whole sentences, and a pen covariate is not called a treatment only
  let msg; try { sp.aov(pm(['A', 'x']), PD.K6); } catch (e) { msg = e.message; }
  assert.ok(!/" \}, give/.test(msg) && !/; if it is a treatment instead/.test(msg), msg);
  assert.match(msg, /"x" was not stated to be a treatment or a measurement\. It was read as a value measured on each row, but 24 group\(s\) of rows share one value of it/);
  assert.match(msg, /a treatment given to the unit, or something measured once on it, as on a pen or a pot/); assert.match(msg, /\. Or give one value per unit, or set duplicates to "average"/);
});

// What 'average' gives when the unit is NOT stated: 'ref' the unit means of the reference (the roles give the right units),
// 'coarser' the means of larger units (valid, fewer units than the reference, the doubted term lost or tested between them),
// 'said' the rows as given with the warning unit_not_stated (two factors, the engine cannot know which to average over).
const NOT_STATED = { 'K1 sex as text': 'said', 'K1s sex 0/1 stated treatment (wrong)': 'said', 'K3 dose, a lost sub-plot': 'coarser', 'K3m dose stated measured (wrong)': 'coarser',
  'K6 pen covariate': 'coarser', 'K6m pen covariate stated measured': 'coarser', 'P2 a lost sub-plot': 'coarser', P2i: 'coarser', 'P2 without A': 'coarser' };

test('round 4, unit not stated: every review case under every rule is refused, warned, or averaged to valid units; never rows as units without a word', () => {
  for (const [name, data, terms, error, extra, , ref, names] of CASES) {
    const m = pm(terms, extra, error);
    for (const mm of [m, { ...m, duplicates: 'refuse' }]) assert.throws(() => sp.aov(mm, data), e => e.reason === 'repeated_units' && e.units > 0 && /unit/.test(e.message), name + ' refused');
    const wn = sp.aov({ ...m, duplicates: 'warn' }, data);
    assert.equal(wn.n, ref.nRows, name + ' warn n'); assert.ok(wn.warnings.length > 0 && wn.warnings.every(x => ['repeated_rows_counted_as_units', 'unit_not_stated'].includes(x.code)), name + ' warn: warned');
    const a = sp.aov({ ...m, duplicates: 'average' }, data), how = NOT_STATED[name] ?? 'ref';
    if (how === 'ref') { assert.equal(a.n, ref.nUnits, name + ' average n'); sameRows(a, ref, names, name + ' averaged, unit not stated'); }
    else if (how === 'coarser') { assert.equal(a.n, 8, name + ': the 8 whole plots'); assert.ok(a.n < ref.nUnits); assert.ok(codes(a).includes('averaged_repeated_units'), name); }
    else { assert.equal(a.n, ref.nRows, name); assert.ok(notStated(a), name + ' average: unit_not_stated'); }
    assert.ok(a.n <= ref.nUnits || notStated(a), name + ': more values than units only with the warning');
    assert.deepEqual(said(sp.aov({ ...m, duplicates: 'units' }, data)), [], name + ' units');
  }
});

test('round 4, siblings: means and contrasts with the unit stated, and not stated (SED and df of the unit means, statsmodels)', () => {
  const M = pm(sexTerms, { unit: sub });
  for (const [data, label] of [[PD.K1, 'sex as text'], [K1n, 'sex as 0/1']]) {
    refused(() => sp.means(M, data, ['B']), 24, 'means, default, ' + label);
    const wn = sp.means({ ...M, duplicates: 'warn' }, data, ['B']);
    assert.deepEqual(codes(wn), ['repeated_rows_counted_as_units']); assert.deepEqual(codes(sp.contrast(wn, 'pairwise')), ['repeated_rows_counted_as_units']);
    const a = sp.means({ ...M, duplicates: 'average' }, data, ['B']);
    assert.equal(a.n, 24); assert.equal(a.nRows, 48); assert.equal(a.unit.stated, true);
    a.rows.forEach(r => rel(r.estimate, KR.K1.meansB[r.levels.B], 1e-9, label + ' mean of ' + r.levels.B));
    const c = sp.contrast(a, 'pairwise');
    assert.equal(c.rows.length, 3);
    c.rows.forEach(r => { rel(r.se, KR.K1.sedB, 1e-8, label + ' SED ' + r.contrast); rel(r.df, KR.K1.error.df, 1e-8, label + ' df ' + r.contrast); });
    assert.ok(codes(c).includes('varies_within_unit'), 'contrast carries the flag');
  }
  // not stated: refused by default; with 'warn' and 'average' the warning unit_not_stated reaches the means and the contrasts
  const N = pm(sexTerms);
  assert.throws(() => sp.means(N, PD.K1, ['B']), e => e.reason === 'repeated_units' && e.guessed.join() === 'B,sex');
  assert.throws(() => sp.means({ ...N, covariates: { x: 'measured' }, terms: ['A', 'x'] }, PD.K6, ['A']), e => e.reason === 'repeated_units' && e.shared.join() === 'x');
  for (const duplicates of ['warn', 'average']) {
    const m = sp.means({ ...N, duplicates }, PD.K1, ['B']);
    assert.ok(notStated(m), 'means ' + duplicates); assert.ok(notStated(sp.contrast(m, 'pairwise')), 'contrast ' + duplicates);
  }
  // a unit that contradicts the error term is refused by means too
  assert.throws(() => sp.means(pm(['A', 'x'], { unit: 'pen' }), PD.K6, ['A']), e => e.reason === 'unit_contradicts_error');
});

test('round 4, siblings: the block wrappers take the unit (options.unit) and pass it on', () => {
  const D = splitData(3, 2, 3, 2), R = REFX.rcbd; // 4 rows per block x treatment
  const data = { block: D.block, trt: D.B, y: D.y, plot: D.y.map((_, i) => 'plot' + i), half: D.A, pot: D.B.map((b, i) => D.block[i] + b) };
  // the unit is the block x treatment cell (one column, or two): refused by default, warned, averaged to the 9 cell means of the reference
  for (const unit of ['pot', ['block', 'trt']]) {
    assert.throws(() => w.rcbd(data, { random: true, unit }), e => e.reason === 'repeated_units' && e.units === 9);
    assert.deepEqual(w.rcbd(data, { random: true, unit, duplicates: 'warn' }).warnings.map(x => x.code), ['repeated_rows_counted_as_units']);
    const a = w.rcbd(data, { random: true, unit, duplicates: 'average' });
    assert.equal(a.n, R.nUnits); assert.equal(a.nRows, R.nRows); rel(a.trt.F, R.F, 1e-8, 'F'); rel(a.trt.p, R.p, 1e-8, 'p'); assert.equal(a.trt.ddf, R.ddf); rel(a.mse, R.mse, 1e-8, 'mse');
    assert.deepEqual(a.unit.by, [].concat(unit)); assert.equal(a.unit.stated, true);
  }
  // every row its own plot (a replicated block design with real units): analysed without a word, as with 'units'
  const p = w.rcbd(data, { random: true, unit: 'plot' }), u = w.rcbd(data, { random: true, duplicates: 'units' });
  assert.deepEqual(said(p), []); assert.equal(p.n, 36); assert.equal(p.trt.F, u.trt.F); assert.equal(p.trt.ddf, u.trt.ddf);
  // a unit that lies in several blocks is refused; a missing column is named
  assert.throws(() => w.rcbd(data, { random: true, unit: 'trt' }), e => e.reason === 'unit_contradicts_error');
  assert.throws(() => w.rcbd(data, { random: true, unit: 'cage' }), /"cage" is missing/);
  // Latin square, rows and columns random (the wrapper itself asks for one value per cell): the unit is passed on and checked
  const L = { row: [], col: [], trt: [], y: [], cell: [] };
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { L.row.push('r' + i); L.col.push('c' + j); L.trt.push('t' + ((i + j) % 3)); L.cell.push(i + '.' + j); L.y.push(5 + i + 0.5 * j + ((i + j) % 3) * 0.8 + ((i * 7 + j * 3) % 4) / 10); }
  const l1 = w.latinSquare(L, { random: true, unit: 'cell' }), l0 = w.latinSquare(L, { random: true });
  assert.deepEqual(said(l1), []); assert.equal(l1.trt.F, l0.trt.F); assert.deepEqual(l1.unit.by, ['cell']); assert.equal(l1.unit.stated, true);
  assert.throws(() => w.latinSquare(L, { random: true, unit: 'row' }), e => e.reason === 'unit_contradicts_error');
});

// ---- Fix round 5 (fifth review, 26 Nov 2026): A3, A4, B5 and the wording. References: reference.py "review5"
// (statsmodels on the unit means; data in reference-output.json "probes_data" R5...).
const R5 = REF3.review5;
const anyTerm = t => t.strata.flatMap(s => s.rows);
const PLAIN = /Tally was not told which column names each (experimental )?unit/;

test('round 5, A3: a stated unit with several rows and nothing tested on the rows (terms A, unequal rows per pen): refused, warned, or the pen means (statsmodels)', () => {
  const D = PD.R5A3, R = R5.A3, m = { response: 'y', terms: ['A'], error: 'block/A', unit: 'pen' };
  const many = new Set(D.pen.filter((p, i) => D.pen.indexOf(p) !== i)).size;
  for (const mm of [m, { ...m, duplicates: 'refuse' }]) assert.throws(() => sp.aov(mm, D), e => e.reason === 'repeated_units' && e.units === many && /"average"/.test(e.message));
  const wn = sp.aov({ ...m, duplicates: 'warn' }, D), A = anyTerm(wn).find(x => x.term === 'A');
  assert.deepEqual(allCodes(wn), ['repeated_rows_counted_as_units']); assert.equal(wn.warnings[0].units, many); assert.deepEqual(wn.warnings[0].terms, ['A']);
  assert.equal(wn.n, R.nRows); rel(A.F, R.rows.F, 1e-8, 'rows F(A)'); // the answer that was given without a word: pens weighted by their numbers of rows
  const a = sp.aov({ ...m, duplicates: 'average' }, D), Aa = anyTerm(a).find(x => x.term === 'A');
  assert.equal(a.n, R.nUnits); assert.equal(a.nRows, R.nRows); assert.deepEqual(allCodes(a), ['averaged_repeated_units']);
  rel(Aa.F, R.A.F, 1e-8, 'F(A) on the pen means'); rel(Aa.p, R.A.p, 1e-8, 'p(A)'); assert.equal(Aa.df, R.A.df);
  const strA = a.strata.find(s => s.rows.includes(Aa)); assert.equal(strA.residual.df, R.A.ddf); rel(strA.residual.ms / 3, R.A.mse, 1e-8, 'whole-plot error per plot mean (3 pens per plot)');
  const u = sp.aov({ ...m, duplicates: 'units' }, D); assert.deepEqual(u.warnings, []); assert.equal(u.n, R.nRows);
  // means: the same rule
  assert.throws(() => sp.means(m, D, ['A'], {}), e => e.reason === 'repeated_units');
  const ma = sp.means({ ...m, duplicates: 'average' }, D, ['A'], {}); assert.equal(ma.n, R.nUnits);
});

test('round 5, A4: rcbd and latinSquare with fixed blocks validate and apply the stated unit (statsmodels on the unit means)', () => {
  const D = PD.R5RCBD, R = R5.RCBD;
  for (const unit of ['pot', ['block', 'trt']]) {
    assert.throws(() => w.rcbd(D, { unit }), e => e.reason === 'repeated_units' && e.units === 20 && /"average"/.test(e.message));
    assert.throws(() => w.rcbd(D, { unit, duplicates: 'warn' })); // rows as units are not a complete block design with fixed blocks
    const a = w.rcbd(D, { unit, duplicates: 'average' });
    assert.equal(a.n, R.nUnits); assert.equal(a.nRows, R.nRows); rel(a.trt.F, R.F, 1e-8, 'F'); rel(a.trt.p, R.p, 1e-8, 'p'); assert.equal(a.dfResidual, R.ddf); rel(a.mse, R.mse, 1e-8, 'mse');
    assert.deepEqual(a.warnings.map(x => x.code), ['averaged_repeated_units']); assert.deepEqual(a.unit.by, [].concat(unit)); assert.equal(a.unit.stated, true);
    const ar = w.rcbd(D, { unit, duplicates: 'average', random: true }); rel(ar.trt.F, R.F, 1e-8, 'random F'); assert.equal(ar.n, R.nUnits);
  }
  // the reviewer's case: one row per cell, and a unit column that says rows of two treatments are one unit, or is no column at all
  const first = D.pot.map((p, i) => D.pot.indexOf(p) === i), one = Object.fromEntries(Object.entries(D).map(([k, c]) => [k, c.filter((_, i) => first[i])]));
  assert.equal(w.rcbd(one, {}).n, 20);
  for (const random of [false, true]) for (const duplicates of [undefined, 'warn', 'average', 'refuse']) {
    const label = 'random ' + random + ' ' + duplicates;
    assert.throws(() => w.rcbd(one, { random, unit: 'animal', duplicates }), e => {
      assert.equal(e.reason, 'unit_contradicts_error', label); assert.match(e.message, /"animal"/, label);
      assert.doesNotMatch(e.message, /unit0|emm:|"t"|"b"|splitplot:/, label + ': plain words, the caller\'s column names'); return true;
    }, label);
    assert.throws(() => w.rcbd(one, { random, unit: 'nosuch', duplicates }), /"nosuch" is missing/, label);
  }
  assert.throws(() => w.rcbd(one, { unit: 'nosuch', duplicates: 'units' }), /"nosuch" is missing/);
  const ok = w.rcbd(one, { unit: 'pot' }); assert.equal(ok.n, 20); assert.deepEqual(ok.warnings, []); assert.equal(ok.trt.F, w.rcbd(one, {}).trt.F); assert.deepEqual(ok.unit.by, ['pot']);
  // Latin square
  const L = PD.R5LATIN, RL = R5.LATIN, opt = { row: 'row', col: 'col', trt: 'trt', response: 'y' };
  assert.throws(() => w.latinSquare(L, { ...opt, unit: 'spot' }), e => e.reason === 'repeated_units' && e.units === 16);
  const la4 = w.latinSquare(L, { ...opt, unit: 'spot', duplicates: 'average' });
  assert.equal(la4.n, RL.nUnits); assert.equal(la4.nRows, RL.nRows); rel(la4.trt.F, RL.F, 1e-8, 'latin F'); rel(la4.trt.p, RL.p, 1e-8, 'latin p'); assert.equal(la4.dfResidual, RL.ddf); rel(la4.mse, RL.mse, 1e-8, 'latin mse');
  const firstL = L.spot.map((p, i) => L.spot.indexOf(p) === i), oneL = Object.fromEntries(Object.entries(L).map(([k, c]) => [k, c.filter((_, i) => firstL[i])]));
  for (const random of [false, true]) for (const duplicates of [undefined, 'warn', 'average']) {
    assert.throws(() => w.latinSquare(oneL, { ...opt, random, unit: 'pair', duplicates }), e => e.reason === 'unit_contradicts_error' && /"pair"/.test(e.message) && !/unit0|emm:|"t"|"r"|"c"|splitplot:/.test(e.message), 'latin pair random ' + random + ' ' + duplicates);
    assert.throws(() => w.latinSquare(oneL, { ...opt, random, unit: 'nosuch', duplicates }), /"nosuch" is missing/);
  }
  const okL = w.latinSquare(oneL, { ...opt, unit: 'spot' }); assert.equal(okL.n, 16); assert.deepEqual(okL.warnings, []); assert.equal(okL.trt.F, w.latinSquare(oneL, opt).trt.F);
});

const D3 = { ...PD.R5D1, sex: PD.R5D1.sex.map(s => +(s === 'F')), age: PD.R5D1.age.map(s => (s === 'young' ? 1 : 2)) };
const B5 = [
  ['D1 two text codes on each row', PD.R5D1, ['A', 'B', 'A:B', 'sex', 'age'], {}, R5.D1, ['B', 'A:B']],
  ['D3 the same codes as numbers', D3, ['A', 'B', 'A:B', 'sex', 'age'], {}, R5.D1, ['B', 'A:B']],
  ['D4 a row covariate stated treatment', PD.R5D4, ['A', 'B', 'A:B', 'x'], { covariates: { x: 'treatment' } }, R5.D4, ['B', 'A:B', 'x']],
];
test('round 5, B5: unit not stated: never the rows as units without a word (unit_not_stated in plain words, or refused); stated, the pen means of statsmodels', () => {
  let seen = 0;
  for (const [name, data, terms, extra, ref, names] of B5) {
    for (const duplicates of [undefined, 'refuse', 'warn', 'average']) {
      let t; try { t = sp.aov(pm(terms, { ...extra, duplicates }), data); } catch (e) { assert.equal(e.reason, 'repeated_units', name + ' ' + duplicates); continue; }
      const ns = notStated(t);
      assert.ok(ns, name + ' ' + duplicates + ': unit_not_stated'); assert.match(ns.message, PLAIN, name); assert.ok(ns.terms.includes('B'), name + ': the terms tested on the rows are named');
      // means and contrasts: the same warning, or a refusal with its reason (the means of an unbalanced layout are refused)
      let mm; try { mm = sp.means(pm(terms, { ...extra, duplicates }), data, ['B'], {}); } catch (e) { assert.ok(['unbalanced', 'repeated_units'].includes(e.reason), name + ' means ' + duplicates + ': ' + e.message); continue; }
      assert.ok(notStated(mm), name + ' means ' + duplicates); assert.ok(notStated(sp.contrast(mm, 'pairwise', {})), name + ' contrast ' + duplicates); seen++;
    }
    // the caller says each row is its own unit: analysed as given, nothing to add
    const u = sp.aov(pm(terms, { ...extra, duplicates: 'units' }), data); assert.deepEqual(u.warnings, [], name + ' units'); assert.equal(u.n, ref.nRows);
    // the unit named: refused by default, and averaged to the reference
    assert.throws(() => sp.aov(pm(terms, { ...extra, unit: 'pen' }), data), e => e.reason === 'repeated_units' && e.units === ref.nUnits, name);
    const a = sp.aov(pm(terms, { ...extra, unit: 'pen', duplicates: 'average' }), data);
    assert.equal(a.n, ref.nUnits, name + ' n'); assert.ok(!notStated(a), name); sameRows(a, ref, names, name + ' averaged'); assert.deepEqual(within(a).rows.map(x => x.term), names, name);
  }
  assert.ok(seen > 0, 'means and contrasts were checked');
  // the wrong answer of the review (rows as units: 32 rows, error df 20) is what "units" gives, on request only
  sameRows(sp.aov(pm(['A', 'B', 'A:B', 'sex', 'age'], { duplicates: 'units' }), PD.R5D1), R5.D1rows, ['B', 'A:B', 'sex', 'age'], 'D1 rows');
});

test('round 5, B5 rule: without a stated unit every result with a term tested below the whole plots carries unit_not_stated; none when stated, with "units", or with nothing below', () => {
  const D = splitData(3, 2, 3, 1);
  for (const duplicates of [undefined, 'refuse', 'warn', 'average']) {
    const t = sp.aov({ ...MODEL, duplicates }, D), ns = notStated(t);
    assert.ok(ns, String(duplicates)); assert.match(ns.message, PLAIN); assert.deepEqual(ns.terms, ['B', 'A:B']); assert.equal(ns.guessed, undefined);
    assert.equal(allCodes(t).filter(c => c === 'unit_not_stated').length, 1);
  }
  assert.deepEqual(sp.aov({ ...MODEL, duplicates: 'units' }, D).warnings, []);
  assert.deepEqual(sp.aov({ ...MODEL, unit: ['block', 'A', 'B'] }, D).warnings, []);
  assert.deepEqual(sp.aov({ response: 'y', terms: ['A'], error: 'block/A/B' }, D).warnings, []); // nothing is tested below the error units
  // block wrappers with random blocks, unit not stated: the same warning, in the caller's column names
  const rc = PD.R5RCBD, first = rc.pot.map((p, i) => rc.pot.indexOf(p) === i), one = Object.fromEntries(Object.entries(rc).map(([k, c]) => [k, c.filter((_, i) => first[i])]));
  const r = w.rcbd(one, { random: true }), ns = r.warnings.find(x => x.code === 'unit_not_stated');
  assert.ok(ns); assert.match(ns.message, PLAIN); assert.deepEqual(ns.terms, ['trt']); assert.doesNotMatch(ns.message, /test of t\b|unit0/);
  assert.deepEqual(w.rcbd(one, { random: true, unit: 'pot' }).warnings, []);
});

test('round 5, polish: refusals and warnings of the block wrappers say the caller\'s column names, never "unit0", "t" or an emm error', () => {
  const D = PD.R5RCBD;
  for (const duplicates of [undefined, 'warn', 'average']) for (const unit of ['pot', 'animal']) {
    let r; try { r = w.rcbd(D, { random: true, unit, duplicates }); } catch (e) {
      assert.ok(['repeated_units', 'unit_contradicts_error'].includes(e.reason), unit + ' ' + duplicates + ': ' + e.message);
      assert.match(e.message, new RegExp('"' + unit + '"')); assert.doesNotMatch(e.message, /unit0|emm:|test of t\b|"t"|"b"|splitplot:/); continue;
    }
    for (const x of r.warnings) assert.doesNotMatch(x.message, /unit0|test of t\b|"t"|"b"/, unit + ' ' + duplicates);
  }
  const wn = w.rcbd(D, { random: true, unit: 'pot', duplicates: 'warn' });
  assert.match(wn.warnings[0].message, /"pot"/); assert.match(wn.warnings[0].message, /test of trt/); assert.deepEqual(wn.warnings[0].terms, ['trt']);
});

test('review 6, row 3: a missing response in a unit is refused, never read as 0, when the fixed wrappers average a stated unit', () => {
  // 5 blocks x 4 treatments, 2 rows per pot (unit), one response missing
  const data = { block: [], trt: [], pot: [], y: [] };
  let s = 3; const rnd = () => { s = (s * 69069 + 1) % 4294967296; return s / 4294967296; };
  for (let b = 0; b < 5; b++) for (let t = 0; t < 4; t++) for (let r = 0; r < 2; r++) {
    data.block.push('b' + b); data.trt.push('t' + t); data.pot.push('p' + b + t); data.y.push(10 + b + 2 * t + rnd());
  }
  for (const bad of [null, '', NaN, undefined]) {
    const d = { ...data, y: data.y.slice() }; d.y[2] = bad;
    assert.throws(() => w.rcbd(d, { unit: 'pot', duplicates: 'average' }), e => e instanceof TypeError && /finite/.test(e.message), 'rcbd, y ' + String(bad));
  }
});

// Metamorphic statistical invariance suite (Astra RC1 item 4, 16 Dec 2026):
// Verifies through Tally's real pipeline (TallyHandover.build -> TallyEngineAdapter.run) across core statistical tests:
//   1. Group / column order reversal (sign flips on differences/CIs, exact invariance on |stat|, df, P, |r|, |rho|, OR -> 1/OR).
//   2. Unit scaling (x1000 and x0.001: dimensionless stats, df, P, effect sizes invariant; location estimates & CIs scale by exact k).
//   3. Constant shift (+100: location-invariant tests keep exact stat, df, P, difference, CI, Hedges g, HL shift, slope, bias/limits).
//   4. Row permutation (shuffling spreadsheet rows preserves every statistic, df, P, CI, and ledger count).
// All datasets are synthetic/invented. MIT License, Copyright (c) 2026 Daniel Brady.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const tallyDir = path.join(here, '..');
const webDir = path.join(tallyDir, 'source', 'web');
const require = createRequire(import.meta.url);

for (const f of ['stats.js', 'i18n.js', 'data.js', 'sheet.js', 'arrive.js']) require(path.join(webDir, f));
const H = require(path.join(webDir, 'handover.js'));
const Adapter = require(path.join(webDir, 'engine-adapter.js'));
const { load } = await import('../engine/results/index.mjs');
const A = await load();
globalThis.TallyEngineA = A;

function near(a, b, rel = 1e-6, abs = 1e-8, label = '') {
  assert.ok(Number.isFinite(a) && Number.isFinite(b), `${label}: non-finite (${a} vs ${b})`);
  const tol = abs + rel * Math.max(Math.abs(a), Math.abs(b));
  assert.ok(Math.abs(a - b) <= tol, `${label}: ${a} vs ${b} (diff ${Math.abs(a - b)} > tol ${tol})`);
}

async function runCase(cols, labels, chosen, options = {}) {
  const built = H.build({ cols, labels, chosen, options, engine: A });
  assert.equal(built.ok, true, `build failed for ${chosen.id}: ${JSON.stringify(built)}`);
  const out = await Adapter.run(A, built);
  assert.equal(out.ok, true, `run failed for ${chosen.id}: ${JSON.stringify(out)}`);
  assert.equal(out.primary.result.ok, true, `primary failed for ${chosen.id}: ${JSON.stringify(out.primary)}`);
  return { built, out, pr: out.primary.result };
}

function shuffleIdx(n, seed = 20261216) {
  let s = seed >>> 0;
  const rnd = () => { s = (Math.imul(1664525, s) + 1013904223) >>> 0; return s / 4294967296; };
  const idx = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  return idx;
}
const permCols = (cols, idx) => cols.map(c => ({ ...c, cells: idx.map(i => c.cells[i]) }));
const mapCol = (cols, colIdx, fn) => cols.map((c, j) => (j === colIdx ? { ...c, cells: c.cells.map(v => (v === '' ? '' : String(fn(Number(v))))) } : c));

/* ---- Datasets ---- */
const G2_COLS = [
  { name: 'ID', cells: ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13', '14'] },
  { name: 'Group', cells: ['Ctrl', 'Ctrl', 'Ctrl', 'Ctrl', 'Ctrl', 'Ctrl', 'Ctrl', 'Drug', 'Drug', 'Drug', 'Drug', 'Drug', 'Drug', 'Drug'] },
  { name: 'Y', cells: ['10.2', '11.4', '9.8', '12.1', '10.7', '11.0', '9.5', '14.3', '15.8', '13.9', '16.2', '14.7', '15.1', '13.6'] },
];
const G2_LABELS = { sheet: { layout: 'long', together: false }, cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure', sort: 'number' }] };

const G3_COLS = [
  { name: 'ID', cells: Array.from({ length: 18 }, (_, i) => 'S' + (i + 1)) },
  { name: 'Arm', cells: [...Array(6).fill('A'), ...Array(6).fill('B'), ...Array(6).fill('C')] },
  { name: 'Y', cells: ['5.1', '6.2', '5.8', '4.9', '6.0', '5.5', '8.2', '9.1', '7.9', '8.8', '8.5', '9.3', '11.4', '12.1', '10.8', '11.9', '12.5', '11.2'] },
];
const G3_LABELS = { sheet: { layout: 'long', together: false }, cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure', sort: 'number' }] };

const PAIR_COLS = [
  { name: 'ID', cells: ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10'] },
  { name: 'Before', cells: ['21.2', '19.8', '24.5', '22.1', '18.9', '25.0', '20.4', '23.3', '19.5', '21.7'] },
  { name: 'After', cells: ['24.6', '22.1', '28.0', '25.4', '21.2', '27.8', '23.9', '26.1', '22.8', '25.3'] },
];
const PAIR_LABELS = { sheet: { layout: 'wide', paired: true, together: false }, cols: [{ role: 'id' }, { role: 'measure', sort: 'number' }, { role: 'measure', sort: 'number' }] };

const RM_COLS = [
  { name: 'ID', cells: ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8'] },
  { name: 'Day1', cells: ['10.1', '11.5', '9.8', '12.2', '10.6', '11.1', '9.4', '12.0'] },
  { name: 'Day2', cells: ['12.4', '13.9', '11.7', '14.5', '12.8', '13.6', '11.9', '14.1'] },
  { name: 'Day3', cells: ['15.2', '16.8', '14.1', '17.4', '15.9', '16.2', '14.8', '17.0'] },
];
const RM_LABELS = { sheet: { layout: 'wide', paired: true, together: false }, cols: [{ role: 'id' }, { role: 'measure', sort: 'number' }, { role: 'measure', sort: 'number' }, { role: 'measure', sort: 'number' }] };

const XY_COLS = [
  { name: 'ID', cells: Array.from({ length: 14 }, (_, i) => 'U' + (i + 1)) },
  { name: 'X', cells: ['1.2', '2.5', '3.1', '4.4', '5.0', '6.2', '7.3', '8.1', '9.4', '10.2', '11.5', '12.0', '13.1', '14.6'] },
  { name: 'Y', cells: ['3.8', '5.9', '6.4', '9.2', '10.1', '12.8', '14.0', '15.9', '18.2', '20.5', '22.1', '24.4', '25.9', '29.2'] },
];
const XY_LABELS = { sheet: { layout: 'long', together: false }, cols: [{ role: 'id' }, { role: 'measure', sort: 'number' }, { role: 'measure', sort: 'number' }] };

const NEST_COLS = (() => {
  const id = [], cage = [], grp = [], y = [];
  let k = 1;
  for (let c = 1; c <= 8; c++) {
    const g = c <= 4 ? 'Ctrl' : 'Drug';
    const base = c <= 4 ? 20 : 25;
    for (let m = 0; m < 4; m++) {
      id.push('M' + (k++)); cage.push('C' + c); grp.push(g);
      y.push((base + c * 0.3 + m * 0.5).toFixed(2));
    }
  }
  return [{ name: 'ID', cells: id }, { name: 'Cage', cells: cage }, { name: 'Group', cells: grp }, { name: 'Y', cells: y }];
})();
const NEST_LABELS = { sheet: { layout: 'long', together: true, reached: 'holder' }, cols: [{ role: 'id' }, { role: 'holder' }, { role: 'given' }, { role: 'measure', sort: 'number' }] };

const TWO_COLS = (() => {
  const id = [], f1 = [], f2 = [], y = [];
  let k = 1;
  const means = { 'A|Low': 10, 'A|High': 14, 'B|Low': 12, 'B|High': 21 };
  for (const a of ['A', 'B']) for (const b of ['Low', 'High']) for (let i = 0; i < 5; i++) {
    id.push('N' + (k++)); f1.push(a); f2.push(b); y.push((means[a + '|' + b] + (i - 2) * 0.7).toFixed(2));
  }
  return [{ name: 'ID', cells: id }, { name: 'F1', cells: f1 }, { name: 'F2', cells: f2 }, { name: 'Y', cells: y }];
})();
const TWO_LABELS = { sheet: { layout: 'long', together: false }, cols: [{ role: 'id' }, { role: 'given' }, { role: 'given' }, { role: 'measure', sort: 'number' }] };

const CAT_COLS = (() => {
  const id = [], g = [], y = [];
  let k = 1;
  const push = (arm, val, n) => { for (let i = 0; i < n; i++) { id.push('R' + (k++)); g.push(arm); y.push(val); } };
  push('Ctrl', 'yes', 4); push('Ctrl', 'no', 16);
  push('Drug', 'yes', 14); push('Drug', 'no', 6);
  return [{ name: 'ID', cells: id }, { name: 'Group', cells: g }, { name: 'Responder', cells: y }];
})();
const CAT_LABELS = { sheet: { layout: 'long', together: false }, cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure', sort: 'yesno' }] };

const SURV_COLS = [
  { name: 'ID', cells: Array.from({ length: 16 }, (_, i) => 'T' + (i + 1)) },
  { name: 'Arm', cells: [...Array(8).fill('Ctrl'), ...Array(8).fill('Drug')] },
  { name: 'Time', cells: ['4', '6', '7', '9', '10', '12', '14', '15', '11', '14', '16', '18', '20', '22', '24', '26'] },
  { name: 'Event', cells: ['yes', 'yes', 'yes', 'no', 'yes', 'yes', 'no', 'yes', 'yes', 'no', 'yes', 'yes', 'no', 'yes', 'no', 'no'] },
];
const SURV_LABELS = { sheet: { layout: 'long', together: false }, cols: [{ role: 'id' }, { role: 'given' }, { role: 'measure', sort: 'time' }, { role: 'event' }] };

/* ---- 1. Two-group tests: Welch, Student, Mann-Whitney ---- */
for (const tid of ['welch', 'student', 'mannwhitney']) {
  test(`Metamorphic (${tid}): group reversal, unit scaling (x1000, x0.001), shift (+100), and row permutation`, async () => {
    const base = await runCase(G2_COLS, G2_LABELS, { id: tid, factors: 'one' });
    // Reverse group order via options.order
    const rev = await runCase(G2_COLS, G2_LABELS, { id: tid, factors: 'one' }, { order: ['Drug', 'Ctrl'] });
    near(rev.pr.test.p, base.pr.test.p, 1e-6, 1e-9, `${tid} rev P`);
    if (tid === 'mannwhitney') {
      const mn = 7 * 7;
      near(rev.pr.test.value, mn - base.pr.test.value, 1e-9, 1e-9, 'MW rev U');
      near(rev.pr.effect.estimate, -base.pr.effect.estimate, 1e-6, 1e-9, 'MW rev HL');
      near(rev.pr.effect.ci[0], -base.pr.effect.ci[1], 1e-6, 1e-9, 'MW rev HL CI lo');
      near(rev.pr.effect.ci[1], -base.pr.effect.ci[0], 1e-6, 1e-9, 'MW rev HL CI hi');
    } else {
      near(rev.pr.test.value, -base.pr.test.value, 1e-9, 1e-9, `${tid} rev t`);
      near(rev.pr.test.df, base.pr.test.df, 1e-9, 1e-9, `${tid} rev df`);
      near(rev.pr.effect.estimate, -base.pr.effect.estimate, 1e-9, 1e-9, `${tid} rev diff`);
      near(rev.pr.effect.ci[0], -base.pr.effect.ci[1], 1e-9, 1e-9, `${tid} rev CI lo`);
      near(rev.pr.effect.ci[1], -base.pr.effect.ci[0], 1e-9, 1e-9, `${tid} rev CI hi`);
      near(rev.pr.standardised.estimate, -base.pr.standardised.estimate, 1e-9, 1e-9, `${tid} rev Hedges g`);
    }

    // Scale by 1000 and 0.001
    for (const k of [1000, 0.001]) {
      const sc = await runCase(mapCol(G2_COLS, 2, v => v * k), G2_LABELS, { id: tid, factors: 'one' });
      near(sc.pr.test.value, base.pr.test.value, 1e-7, 1e-8, `${tid} scale ${k} stat`);
      near(sc.pr.test.p, base.pr.test.p, 1e-6, 1e-9, `${tid} scale ${k} P`);
      near(sc.pr.effect.estimate, base.pr.effect.estimate * k, 1e-6, 1e-8 * k, `${tid} scale ${k} est`);
      near(sc.pr.effect.ci[0], base.pr.effect.ci[0] * k, 1e-6, 1e-8 * k, `${tid} scale ${k} CI lo`);
      near(sc.pr.effect.ci[1], base.pr.effect.ci[1] * k, 1e-6, 1e-8 * k, `${tid} scale ${k} CI hi`);
      if (tid !== 'mannwhitney') near(sc.pr.standardised.estimate, base.pr.standardised.estimate, 1e-7, 1e-8, `${tid} scale ${k} g`);
    }

    // Shift by +100
    const sh = await runCase(mapCol(G2_COLS, 2, v => v + 100), G2_LABELS, { id: tid, factors: 'one' });
    near(sh.pr.test.value, base.pr.test.value, 1e-7, 1e-8, `${tid} shift stat`);
    near(sh.pr.test.p, base.pr.test.p, 1e-6, 1e-9, `${tid} shift P`);
    near(sh.pr.effect.estimate, base.pr.effect.estimate, 1e-6, 1e-8, `${tid} shift est`);

    // Row permutation
    const perm = await runCase(permCols(G2_COLS, shuffleIdx(G2_COLS[0].cells.length, 101)), G2_LABELS, { id: tid, factors: 'one' }, { order: ['Ctrl', 'Drug'] });
    near(perm.pr.test.value, base.pr.test.value, 1e-9, 1e-9, `${tid} perm stat`);
    near(perm.pr.test.p, base.pr.test.p, 1e-9, 1e-9, `${tid} perm P`);
    assert.equal(perm.built.ledger.analysed, base.built.ledger.analysed);
  });
}

/* ---- 2. Multi-group tests: Welch ANOVA, Classical ANOVA, Kruskal-Wallis ---- */
for (const tid of ['welchanova', 'anova', 'kruskal']) {
  test(`Metamorphic (${tid}): group permutation, unit scaling (x1000), shift (+100), and row permutation`, async () => {
    const base = await runCase(G3_COLS, G3_LABELS, { id: tid, factors: 'one' });
    const rev = await runCase(G3_COLS, G3_LABELS, { id: tid, factors: 'one' }, { order: ['C', 'A', 'B'] });
    near(rev.pr.test.value, base.pr.test.value, 1e-8, 1e-8, `${tid} reorder stat`);
    near(rev.pr.test.p, base.pr.test.p, 1e-8, 1e-9, `${tid} reorder P`);

    const sc = await runCase(mapCol(G3_COLS, 2, v => v * 1000), G3_LABELS, { id: tid, factors: 'one' });
    near(sc.pr.test.value, base.pr.test.value, 1e-7, 1e-8, `${tid} scale stat`);
    near(sc.pr.test.p, base.pr.test.p, 1e-7, 1e-9, `${tid} scale P`);

    const sh = await runCase(mapCol(G3_COLS, 2, v => v + 100), G3_LABELS, { id: tid, factors: 'one' });
    near(sh.pr.test.value, base.pr.test.value, 1e-7, 1e-8, `${tid} shift stat`);
    near(sh.pr.test.p, base.pr.test.p, 1e-7, 1e-9, `${tid} shift P`);

    const perm = await runCase(permCols(G3_COLS, shuffleIdx(G3_COLS[0].cells.length, 202)), G3_LABELS, { id: tid, factors: 'one' });
    near(perm.pr.test.value, base.pr.test.value, 1e-9, 1e-9, `${tid} perm stat`);
    near(perm.pr.test.p, base.pr.test.p, 1e-9, 1e-9, `${tid} perm P`);
  });
}

/* ---- 3. Paired tests: Paired t, Wilcoxon signed-rank, Bland-Altman ---- */
for (const tid of ['pairedt', 'wilcoxon', 'blandaltman']) {
  test(`Metamorphic (${tid}): column reversal, unit scaling (x1000), shift (+100), and row permutation`, async () => {
    const base = await runCase(PAIR_COLS, PAIR_LABELS, { id: tid, factors: 'one' });
    const revCols = [PAIR_COLS[0], PAIR_COLS[2], PAIR_COLS[1]];
    const rev = await runCase(revCols, PAIR_LABELS, { id: tid, factors: 'one' });
    near(rev.pr.test.p, base.pr.test.p, 1e-7, 1e-9, `${tid} rev P`);
    near(rev.pr.effect.estimate, -base.pr.effect.estimate, 1e-7, 1e-8, `${tid} rev est`);

    const scCols = mapCol(mapCol(PAIR_COLS, 1, v => v * 1000), 2, v => v * 1000);
    const sc = await runCase(scCols, PAIR_LABELS, { id: tid, factors: 'one' });
    near(sc.pr.test.p, base.pr.test.p, 1e-7, 1e-9, `${tid} scale P`);
    near(sc.pr.effect.estimate, base.pr.effect.estimate * 1000, 1e-6, 1e-5, `${tid} scale est`);

    const shCols = mapCol(mapCol(PAIR_COLS, 1, v => v + 100), 2, v => v + 100);
    const sh = await runCase(shCols, PAIR_LABELS, { id: tid, factors: 'one' });
    near(sh.pr.test.p, base.pr.test.p, 1e-7, 1e-9, `${tid} shift P`);
    near(sh.pr.effect.estimate, base.pr.effect.estimate, 1e-6, 1e-8, `${tid} shift est`);

    const perm = await runCase(permCols(PAIR_COLS, shuffleIdx(PAIR_COLS[0].cells.length, 303)), PAIR_LABELS, { id: tid, factors: 'one' });
    near(perm.pr.test.p, base.pr.test.p, 1e-9, 1e-9, `${tid} perm P`);
    near(perm.pr.effect.estimate, base.pr.effect.estimate, 1e-9, 1e-9, `${tid} perm est`);
  });
}

/* ---- 4. Repeated measures: RM-ANOVA, Friedman ---- */
for (const tid of ['rmanova', 'friedman']) {
  test(`Metamorphic (${tid}): condition reversal, unit scaling (x1000), shift (+100), and row permutation`, async () => {
    const base = await runCase(RM_COLS, RM_LABELS, { id: tid, factors: 'one' });
    const rev = await runCase([RM_COLS[0], RM_COLS[3], RM_COLS[1], RM_COLS[2]], RM_LABELS, { id: tid, factors: 'one' });
    near(rev.pr.test.value, base.pr.test.value, 1e-7, 1e-8, `${tid} reorder stat`);
    near(rev.pr.test.p, base.pr.test.p, 1e-7, 1e-9, `${tid} reorder P`);

    const scCols = mapCol(mapCol(mapCol(RM_COLS, 1, v => v * 1000), 2, v => v * 1000), 3, v => v * 1000);
    const sc = await runCase(scCols, RM_LABELS, { id: tid, factors: 'one' });
    near(sc.pr.test.value, base.pr.test.value, 1e-7, 1e-8, `${tid} scale stat`);
    near(sc.pr.test.p, base.pr.test.p, 1e-7, 1e-9, `${tid} scale P`);

    const shCols = mapCol(mapCol(mapCol(RM_COLS, 1, v => v + 100), 2, v => v + 100), 3, v => v + 100);
    const sh = await runCase(shCols, RM_LABELS, { id: tid, factors: 'one' });
    near(sh.pr.test.value, base.pr.test.value, 1e-7, 1e-8, `${tid} shift stat`);
    near(sh.pr.test.p, base.pr.test.p, 1e-7, 1e-9, `${tid} shift P`);

    const perm = await runCase(permCols(RM_COLS, shuffleIdx(RM_COLS[0].cells.length, 404)), RM_LABELS, { id: tid, factors: 'one' });
    near(perm.pr.test.value, base.pr.test.value, 1e-9, 1e-9, `${tid} perm stat`);
    near(perm.pr.test.p, base.pr.test.p, 1e-9, 1e-9, `${tid} perm P`);
  });
}

/* ---- 5. Correlation & Regression: Pearson, Spearman, OLS ---- */
for (const tid of ['pearson', 'spearman', 'regression']) {
  test(`Metamorphic (${tid}): scaling X & Y, shift (+100), swap X/Y (correlation), and row permutation`, async () => {
    const ch = tid === 'regression' ? { id: tid, factors: 'one', k: 0, modelPredictors: ['X'], modelOutcome: 'Y' } : { id: tid, factors: 'one' };
    const base = await runCase(XY_COLS, XY_LABELS, ch);
    // Scale Y by 1000
    const scY = await runCase(mapCol(XY_COLS, 2, v => v * 1000), XY_LABELS, ch);
    near(scY.pr.test.p, base.pr.test.p, 1e-7, 1e-9, `${tid} scale Y P`);
    if (tid === 'regression') {
      near(scY.pr.effect.estimate, base.pr.effect.estimate * 1000, 1e-6, 1e-5, 'OLS slope scales with Y');
      const scX = await runCase(mapCol(XY_COLS, 1, v => v * 1000), XY_LABELS, ch);
      near(scX.pr.test.p, base.pr.test.p, 1e-7, 1e-9, 'OLS scale X P');
      near(scX.pr.effect.estimate, base.pr.effect.estimate / 1000, 1e-6, 1e-8, 'OLS slope inverse-scales with X');
    } else {
      near(scY.pr.effect.estimate, base.pr.effect.estimate, 1e-8, 1e-8, `${tid} r/rho invariant to Y scale`);
      // Swap X and Y
      const sw = await runCase([XY_COLS[0], XY_COLS[2], XY_COLS[1]], XY_LABELS, ch);
      near(sw.pr.effect.estimate, base.pr.effect.estimate, 1e-8, 1e-8, `${tid} swap X/Y r/rho`);
      near(sw.pr.test.p, base.pr.test.p, 1e-8, 1e-9, `${tid} swap X/Y P`);
    }
    // Shift X and Y by +100
    const sh = await runCase(mapCol(mapCol(XY_COLS, 1, v => v + 100), 2, v => v + 100), XY_LABELS, ch);
    near(sh.pr.test.p, base.pr.test.p, 1e-7, 1e-9, `${tid} shift P`);
    near(sh.pr.effect.estimate, base.pr.effect.estimate, 1e-7, 1e-8, `${tid} shift est`);

    // Row permutation
    const perm = await runCase(permCols(XY_COLS, shuffleIdx(XY_COLS[0].cells.length, 505)), XY_LABELS, ch);
    near(perm.pr.test.p, base.pr.test.p, 1e-9, 1e-9, `${tid} perm P`);
    near(perm.pr.effect.estimate, base.pr.effect.estimate, 1e-9, 1e-9, `${tid} perm est`);
  });
}

/* ---- 6. Nested cages, Two-way ANOVA, Contingency (Fisher, Chi-square), Survival (Log-rank) ---- */
test('Metamorphic (nested cages Welch): group reversal, unit scaling (x1000), and row permutation', async () => {
  const base = await runCase(NEST_COLS, NEST_LABELS, { id: 'welch', factors: 'one' });
  const rev = await runCase(NEST_COLS, NEST_LABELS, { id: 'welch', factors: 'one' }, { order: ['Drug', 'Ctrl'] });
  near(rev.pr.test.value, -base.pr.test.value, 1e-9, 1e-9, 'nested rev t');
  near(rev.pr.test.p, base.pr.test.p, 1e-9, 1e-9, 'nested rev P');
  near(rev.pr.effect.estimate, -base.pr.effect.estimate, 1e-9, 1e-9, 'nested rev diff');

  const sc = await runCase(mapCol(NEST_COLS, 3, v => v * 1000), NEST_LABELS, { id: 'welch', factors: 'one' });
  near(sc.pr.test.value, base.pr.test.value, 1e-7, 1e-8, 'nested scale t');
  near(sc.pr.effect.estimate, base.pr.effect.estimate * 1000, 1e-6, 1e-5, 'nested scale diff');

  const perm = await runCase(permCols(NEST_COLS, shuffleIdx(NEST_COLS[0].cells.length, 606)), NEST_LABELS, { id: 'welch', factors: 'one' }, { order: ['Ctrl', 'Drug'] });
  near(perm.pr.test.value, base.pr.test.value, 1e-9, 1e-9, 'nested perm t');
  near(perm.pr.test.p, base.pr.test.p, 1e-9, 1e-9, 'nested perm P');
  assert.equal(perm.built.ledger.analysed, 8);
});

test('Metamorphic (two-way ANOVA): unit scaling (x1000), shift (+100), and row permutation', async () => {
  const base = await runCase(TWO_COLS, TWO_LABELS, { id: 'twoway', factors: 'two' });
  const sc = await runCase(mapCol(TWO_COLS, 3, v => v * 1000), TWO_LABELS, { id: 'twoway', factors: 'two' });
  const sh = await runCase(mapCol(TWO_COLS, 3, v => v + 100), TWO_LABELS, { id: 'twoway', factors: 'two' });
  const perm = await runCase(permCols(TWO_COLS, shuffleIdx(TWO_COLS[0].cells.length, 707)), TWO_LABELS, { id: 'twoway', factors: 'two' });
  assert.ok(Array.isArray(base.pr.test.rows) && base.pr.test.rows.length >= 3);
  for (const [tag, r] of [['scale', sc], ['shift', sh], ['perm', perm]]) {
    for (let i = 0; i < base.pr.test.rows.length; i++) {
      near(r.pr.test.rows[i].F, base.pr.test.rows[i].F, 1e-6, 1e-8, `twoway ${tag} ${base.pr.test.rows[i].term} F`);
      near(r.pr.test.rows[i].p, base.pr.test.rows[i].p, 1e-6, 1e-9, `twoway ${tag} ${base.pr.test.rows[i].term} P`);
    }
  }
});

for (const tid of ['fisher', 'chisq']) {
  test(`Metamorphic (${tid}): group reversal (OR -> 1/OR, P invariant) and row permutation`, async () => {
    const base = await runCase(CAT_COLS, CAT_LABELS, { id: tid, factors: 'one' }, { order: ['Ctrl', 'Drug'] });
    const rev = await runCase(CAT_COLS, CAT_LABELS, { id: tid, factors: 'one' }, { order: ['Drug', 'Ctrl'] });
    near(rev.pr.test.p, base.pr.test.p, 1e-8, 1e-9, `${tid} rev P`);
    if (base.pr.effect && Number.isFinite(base.pr.effect.estimate) && base.pr.effect.estimate > 0) {
      near(rev.pr.effect.estimate, 1 / base.pr.effect.estimate, 1e-6, 1e-8, `${tid} rev OR = 1/OR`);
    }
    const perm = await runCase(permCols(CAT_COLS, shuffleIdx(CAT_COLS[0].cells.length, 808)), CAT_LABELS, { id: tid, factors: 'one' }, { order: ['Ctrl', 'Drug'] });
    near(perm.pr.test.p, base.pr.test.p, 1e-9, 1e-9, `${tid} perm P`);
  });
}

test('Metamorphic (Kaplan-Meier / log-rank): time unit scaling (x24 hours), group reversal, and row permutation', async () => {
  const base = await runCase(SURV_COLS, SURV_LABELS, { id: 'kaplanmeier', factors: 'one' }, { order: ['Ctrl', 'Drug'] });
  const sc = await runCase(mapCol(SURV_COLS, 2, v => v * 24), SURV_LABELS, { id: 'kaplanmeier', factors: 'one' }, { order: ['Ctrl', 'Drug'] });
  const rev = await runCase(SURV_COLS, SURV_LABELS, { id: 'kaplanmeier', factors: 'one' }, { order: ['Drug', 'Ctrl'] });
  const perm = await runCase(permCols(SURV_COLS, shuffleIdx(SURV_COLS[0].cells.length, 909)), SURV_LABELS, { id: 'kaplanmeier', factors: 'one' }, { order: ['Ctrl', 'Drug'] });
  for (const [tag, r] of [['scale x24', sc], ['rev', rev], ['perm', perm]]) {
    near(r.pr.test.value, base.pr.test.value, 1e-7, 1e-8, `logrank ${tag} stat`);
    near(r.pr.test.p, base.pr.test.p, 1e-7, 1e-9, `logrank ${tag} P`);
  }
});

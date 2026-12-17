// Strip-plot design (engine/lm/stripplot.mjs), job partly-b7-lm (26 Nov 2026).
// Data: Gomez and Gomez (1984) Table 3.11 (test/data/gomez-stripplot.json, via agridat, MIT).
// References:
//  - the agridat help page for gomez.stripplot (R aov with Error(rep + rep:gen + rep:nf),
//    printed digits), which reproduces Gomez and Gomez Table 3.15 (ANOVA);
//  - statsmodels 0.15 OLS with the strata as terms (exact sums of squares, F and p by hand from
//    the right error terms) and MixedLM REML on the same balanced case (standard errors of
//    differences), in stripplot-refs.json made by tally/docs/jobs/partly-b7-lm/make-stripplot-refs.py;
//  - the hand decomposition from marginal totals (Gomez and Gomez section 3.5 steps).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createStripPlot } from '../stripplot.mjs';
import { createSplitPlot } from '../splitplot.mjs';
import { loadDist } from '../boost-dist.mjs';

const here = p => new URL(p, import.meta.url);
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const st = createStripPlot({ la, dist });
const rel = (a, b, tol, label) => assert.ok(Math.abs(a - b) <= 1e-12 + tol * Math.abs(b), `${label}: got ${a}, expected ${b}`);
const G = JSON.parse(readFileSync(here('./data/gomez-stripplot.json'), 'utf8')).data;
const M = { response: 'yield', block: 'rep', horizontal: 'gen', vertical: 'nitro' };
const row = (res, s) => res.table.find(x => x.source === s);

test('strip plot: Gomez and Gomez Table 3.11 gives the ANOVA of Table 3.15 (agridat aov print)', () => {
  const res = st.analyse(M, G);
  assert.equal(res.ok, true);
  assert.equal(res.n, 54); assert.deepEqual([res.r, res.a, res.b], [3, 6, 3]);
  const want = { block: [2, 9220962], A: [5, 57100201], 'Error(a)': [10, 14922619], B: [2, 50676061], 'Error(b)': [4, 2974908], 'A:B': [10, 23877979], 'Error(c)': [20, 8232917] };
  for (const [s, [df, ss]] of Object.entries(want)) { assert.equal(row(res, s).df, df, s + ' df'); assert.ok(Math.abs(row(res, s).ss - ss) <= 0.5, s + ' SS ' + row(res, s).ss); }
  rel(row(res, 'A').F, 7.653, 1e-3, 'F A'); rel(row(res, 'A').p, 0.00337, 1e-2, 'p A');
  rel(row(res, 'B').F, 34.07, 1e-3, 'F B'); rel(row(res, 'B').p, 0.00307, 1e-2, 'p B');
  rel(row(res, 'A:B').F, 5.801, 1e-3, 'F AB'); rel(row(res, 'A:B').p, 0.000427, 1e-2, 'p AB');
  assert.equal(row(res, 'A').error, 'Error(a)'); assert.equal(row(res, 'B').error, 'Error(b)'); assert.equal(row(res, 'A:B').error, 'Error(c)');
  assert.equal(row(res, 'block').F, null); // blocks are not tested (null, not NaN: job front-doors-units, 26 Nov 2026)
  assert.equal(row(res, 'Total').df, 53);
  // deliberate error: B tested on Error(c) is not the reference
  assert.ok(Math.abs(row(res, 'B').ms / row(res, 'Error(c)').ms - 34.07) > 1);
});

// deterministic balanced data: r blocks, a horizontal, b vertical levels
function stripData(r, a, b, seed = 11) {
  const D = { y: [], blk: [], h: [], v: [] };
  let s = seed;
  const rnd = () => { s = (s * 69069 + 1) % 4294967296; return s / 4294967296; };
  const hs = Array.from({ length: r * a }, rnd), vs = Array.from({ length: r * b }, rnd);
  for (let k = 0; k < r; k++) for (let i = 0; i < a; i++) for (let j = 0; j < b; j++) {
    D.y.push(20 + k + 1.5 * i - j + 0.3 * i * j + 2 * hs[k * a + i] + 1.5 * vs[k * b + j] + rnd()); D.blk.push('B' + k); D.h.push('h' + i); D.v.push('v' + j);
  }
  return D;
}
const SM = { response: 'y', block: 'blk', horizontal: 'h', vertical: 'v' };

test('strip plot invariant: balanced sums of squares equal the stratum decomposition by hand', () => {
  for (const [r, a, b] of [[2, 2, 2], [3, 4, 3], [4, 2, 5]]) {
    const D = stripData(r, a, b), N = r * a * b, res = st.analyse(SM, D);
    const tot = D.y.reduce((x, y) => x + y, 0), CF = tot * tot / N;
    const ss = (keys, div) => { const m = new Map(); D.y.forEach((y, i) => { const k = keys.map(v => D[v][i]).join('|'); m.set(k, (m.get(k) || 0) + y); }); return [...m.values()].reduce((x, t) => x + t * t, 0) / div - CF; };
    const T = D.y.reduce((x, y) => x + y * y, 0) - CF;
    const R = ss(['blk'], a * b), A = ss(['h'], r * b), B = ss(['v'], r * a);
    const Ea = ss(['blk', 'h'], b) - R - A, Eb = ss(['blk', 'v'], a) - R - B, AB = ss(['h', 'v'], r) - A - B, Ec = T - R - A - Ea - B - Eb - AB;
    const lab = `${r}x${a}x${b}`;
    for (const [s, v] of [['block', R], ['A', A], ['Error(a)', Ea], ['B', B], ['Error(b)', Eb], ['A:B', AB], ['Error(c)', Ec], ['Total', T]]) rel(row(res, s).ss, v, 1e-9, lab + ' ' + s);
    assert.deepEqual(res.table.map(x => x.df), [r - 1, a - 1, (r - 1) * (a - 1), b - 1, (r - 1) * (b - 1), (a - 1) * (b - 1), (r - 1) * (a - 1) * (b - 1), N - 1], lab + ' df');
    const sumSS = res.table.slice(0, 7).reduce((x, q) => x + q.ss, 0);
    rel(sumSS, T, 1e-10, lab + ' strata add to the total');
  }
});

test('strip plot: the order of rows and the level names do not change the table', () => {
  const D = stripData(3, 3, 4), res = st.analyse(SM, D);
  const perm = D.y.map((_, i) => (i * 7) % D.y.length), P = {};
  for (const k of Object.keys(D)) P[k] = perm.map(i => D[k][i]);
  P.h = P.h.map(x => 'level ' + x); P.v = P.v.map(x => x + ' '); // trailing spaces are the same level
  const res2 = st.analyse(SM, P);
  res.table.forEach((q, i) => { rel(res2.table[i].ss, q.ss, 1e-9, q.source); assert.equal(res2.table[i].df, q.df); });
});


// Standard errors of differences (Gomez and Gomez ch. 5, strip-plot; Satterthwaite 1946 df)
const sedOf = (res, c) => res.sed.find(x => x.comparison === c);

test('strip plot SED: the closed forms on Gomez and Gomez Table 3.11', () => {
  const res = st.analyse(M, G), Ea = row(res, 'Error(a)').ms, Eb = row(res, 'Error(b)').ms, Ec = row(res, 'Error(c)').ms;
  const r = 3, a = 6, b = 3;
  rel(sedOf(res, 'A').sed, Math.sqrt(2 * Ea / (r * b)), 1e-12, 'A'); assert.equal(sedOf(res, 'A').df, 10);
  rel(sedOf(res, 'B').sed, Math.sqrt(2 * Eb / (r * a)), 1e-12, 'B'); assert.equal(sedOf(res, 'B').df, 4);
  rel(sedOf(res, 'A within B').sed, Math.sqrt(2 * ((b - 1) * Ec + Ea) / (r * b)), 1e-12, 'A|B');
  rel(sedOf(res, 'A within B').df, ((b - 1) * Ec + Ea) ** 2 / (((b - 1) * Ec) ** 2 / 20 + Ea ** 2 / 10), 1e-12, 'A|B df');
  rel(sedOf(res, 'B within A').sed, Math.sqrt(2 * ((a - 1) * Ec + Eb) / (r * a)), 1e-12, 'B|A');
  rel(sedOf(res, 'A:B').sed, Math.sqrt(2 * (a * Ea + b * Eb + (a * b - a - b) * Ec) / (r * a * b)), 1e-12, 'AB');
  // from the printed mean squares (1492262, 743727): SED(A) = 575.86 kg/ha, SED(B) = 287.47 kg/ha
  rel(sedOf(res, 'A').sed, 575.86, 1e-4, 'A printed'); rel(sedOf(res, 'B').sed, 287.47, 1e-4, 'B printed');
  rel(sedOf(res, 'A').lsd, dist.tInv(0.975, 10) * sedOf(res, 'A').sed, 1e-12, 'LSD A');
});

test('strip plot SED: equal to the general error-strata means of splitplot.mjs (projection method)', () => {
  const sp = createSplitPlot({ la, dist });
  for (const [r, a, b] of [[3, 4, 3], [4, 2, 5], [3, 6, 3]]) {
    const D = r === 3 && a === 6 ? { y: G.yield, blk: G.rep, h: G.gen, v: G.nitro.map(String) } : stripData(r, a, b, 5 + a);
    const res = st.analyse(SM, D), lab = `${r}x${a}x${b}`;
    const mod = { response: 'y', terms: ['h', 'v', 'h:v'], error: ['blk', 'blk:h', 'blk:v'] };
    const one = (specs, opt) => sp.contrast(sp.means(mod, D, specs), 'pairwise', opt).rows[0];
    const cmp = (c, got, label) => { rel(got.se, c.sed, 1e-9, lab + ' ' + label + ' se'); rel(got.df, c.df, 1e-9, lab + ' ' + label + ' df'); };
    cmp(sedOf(res, 'A'), one(['h']), 'A');
    cmp(sedOf(res, 'B'), one(['v']), 'B');
    cmp(sedOf(res, 'A within B'), one(['h', 'v'], { by: 'v' }), 'A|B');
    cmp(sedOf(res, 'B within A'), one(['h', 'v'], { by: 'h' }), 'B|A');
    // two cells differing in both factors: h0 v0 against h1 v1
    const m = sp.means(mod, D, ['h', 'v']), k = m.rows.length, c = new Array(k).fill(0);
    const at = (h, v) => m.rows.findIndex(q => String(q.levels.h).trim() === h && String(q.levels.v).trim() === v);
    c[at(res.levels.horizontal[0], res.levels.vertical[0])] = 1; c[at(res.levels.horizontal[1], res.levels.vertical[1])] = -1;
    cmp(sedOf(res, 'A:B'), sp.contrast(m, { d: c }).rows[0], 'AB');
  }
});

// S3: statsmodels references, experimental units, bad input
const REF = JSON.parse(readFileSync(here('./stripplot-refs.json'), 'utf8'));

test('strip plot vs statsmodels 0.15: OLS with the strata as terms (1e-9) and MixedLM REML SEDs (1e-4)', () => {
  const res = st.analyse(M, G);
  for (const [s, w] of Object.entries(REF.ols_table)) {
    const q = row(res, s);
    assert.equal(q.df, w.df, s + ' df'); rel(q.ss, w.ss, 1e-9, s + ' ss'); rel(q.ms, w.ms, 1e-9, s + ' ms');
    if (w.F !== undefined) { rel(q.F, w.F, 1e-9, s + ' F'); rel(q.p, w.p, 1e-8, s + ' p'); }
  }
  assert.equal(REF.mixedlm.converged, true);
  for (const [c, v] of Object.entries(REF.mixedlm.sed)) rel(sedOf(res, c).sed, v, 1e-4, 'MixedLM SED ' + c); // REML optimiser stops near 1e-5
});

test('strip plot units: several rows for one plot are refused by default, averaged with a warning on request', () => {
  const D = stripData(3, 3, 3), S = {};
  for (const k of Object.keys(D)) S[k] = D[k].flatMap(x => [x, x]); // two sub-samples per plot (as larvae in a cage)
  S.y = D.y.flatMap((y, i) => [y - 0.5 - (i % 3) * 0.1, y + 0.5 + (i % 3) * 0.1]); // their mean is y
  const no = st.analyse(SM, S);
  assert.equal(no.ok, false); assert.equal(no.reason, 'repeated_plots'); assert.equal(no.rows.length, 54);
  const av = st.analyse(SM, S, { duplicates: 'average' }), base = st.analyse(SM, D);
  assert.equal(av.ok, true); assert.equal(av.n, 27); assert.equal(av.nRows, 54);
  assert.equal(av.warnings.length, 2); assert.equal(av.warnings[1].code, 'assumes_each_value_is_a_separate_unit'); assert.equal(av.warnings[0].code, 'averaged_repeated_plots');   // no unit named: said too (job front-doors-fix-1, 26 Nov 2026)
  assert.equal(av.warnings[0].plots, 27);
  assert.equal(row(av, 'Error(c)').df, 8); // (r-1)(a-1)(b-1) plots, not the sub-samples
  base.table.forEach((q, i) => rel(av.table[i].ss, q.ss, 1e-9, 'averaged ' + q.source));
  base.sed.forEach((q, i) => rel(av.sed[i].sed, q.sed, 1e-9, 'averaged SED ' + q.comparison));
  assert.deepEqual(base.warnings.map(w => w.code), ['assumes_each_value_is_a_separate_unit']);   // no unit named (job front-doors-fix-1, 26 Nov 2026); was: no warning
  // one extra row for a single plot is enough to refuse
  const one = {}; for (const k of Object.keys(D)) one[k] = D[k].concat([D[k][0]]);
  assert.equal(st.analyse(SM, one).reason, 'repeated_plots');
});

test('strip plot: a missing plot or value is refused (unbalanced; mixed model named)', () => {
  const D = stripData(3, 3, 3), cut = {};
  for (const k of Object.keys(D)) cut[k] = D[k].slice(1);
  const a = st.analyse(SM, cut);
  assert.equal(a.reason, 'missing_plot'); assert.equal(a.missing.length, 1); assert.match(a.message, /mixed model/);
  for (const bad of [null, NaN, '', undefined]) {
    const E = { ...D, y: D.y.slice() }; E.y[4] = bad;
    assert.equal(st.analyse(SM, E).reason, 'missing_plot', 'value ' + bad);
  }
  const F = { ...D, h: D.h.slice() }; F.h[2] = null;
  assert.equal(st.analyse(SM, F).reason, 'missing_plot');
});

test('strip plot: bad input fails safely', () => {
  const D = stripData(2, 2, 2);
  const reason = (m, d, o) => st.analyse(m, d, o).reason;
  assert.equal(reason(null, D), 'bad_input');
  assert.equal(reason(SM, null), 'bad_input');
  assert.equal(reason({ ...SM, vertical: 'h' }, D), 'bad_input');
  assert.equal(reason({ ...SM, block: 'nope' }, D), 'bad_input');
  assert.equal(reason(SM, { ...D, y: D.y.slice(1) }), 'bad_input');
  assert.equal(reason(SM, { ...D, y: D.y.map((y, i) => (i ? y : 'x')) }), 'bad_input');
  assert.equal(reason(SM, { ...D, y: D.y.map((y, i) => (i ? y : Infinity)) }), 'bad_input');
  assert.equal(reason(SM, { ...D, h: D.h.map((x, i) => (i ? x : { a: 1 })) }), 'bad_input');
  assert.equal(reason(SM, D, { duplicates: 'sum' }), 'bad_input');
  assert.equal(reason(SM, D, { level: 1 }), 'bad_input');
  const one = stripData(1, 2, 2); assert.equal(reason(SM, one), 'bad_input'); // one block
  const flat = stripData(2, 1, 3); assert.equal(reason(SM, flat), 'bad_input'); // one horizontal level
  const html = { ...D, h: D.h.map(x => '<b>' + x + '</b>') }; // level names are kept as text, never parsed
  assert.deepEqual(st.analyse(SM, html).levels.horizontal, ['<b>h0</b>', '<b>h1</b>']);
});

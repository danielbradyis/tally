// Step 0 of job partly-b7-lm (26 Nov 2026): tests of the existing split-plot engine
// (engine/lm/splitplot.mjs) before the strip-plot is built on it.
// 1. Balanced split-plot: the strata sums of squares equal the hand decomposition from
//    marginal totals (Gomez and Gomez 1984, ch. 3 section 3.4, steps 1 to 7).
// 2. The same engine with the strip-plot error list (block, block:A, block:B) on the Gomez and
//    Gomez strip-plot data (Table 3.11) gives the ANOVA printed in the agridat help page for
//    gomez.stripplot (R aov with Error(rep + rep:gen + rep:nf)), to its printed digits.
// 3. Experimental units: several rows per sub-plot (sub-samples). With the full error term
//    (block/A/B) the sub-samples go to the Within stratum and B is tested against block:A:B.
//    With error 'block/A' alone, the engine treated each sub-sample as a sub-plot (wrong n),
//    silently: the finding, kept here as a todo until job splitplot-units (26 Nov 2026) made
//    the engine warn, refuse or average (model.duplicates; more in splitplot-units.test.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { createSplitPlot } from '../splitplot.mjs';
import { loadDist } from '../boost-dist.mjs';

const here = p => new URL(p, import.meta.url);
const la = await loadLinalg(readFileSync(here('../../linalg/pkg/tally_linalg.wasm')));
const dist = await loadDist();
const sp = createSplitPlot({ la, dist });
const rel = (a, b, tol, label) => assert.ok(Math.abs(a - b) <= 1e-9 + tol * Math.abs(b), `${label}: got ${a}, expected ${b}`);

// a deterministic balanced split-plot: r blocks, a whole-plot levels, b sub-plot levels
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
const sumBy = (D, keys) => { const m = new Map(); D.y.forEach((y, i) => { const k = keys.map(v => D[v][i]).join('|'); m.set(k, (m.get(k) || 0) + y); }); return [...m.values()]; };

test('S0 split plot: balanced strata sums of squares equal the hand decomposition', () => {
  const r = 3, a = 3, b = 4, D = splitData(r, a, b), N = r * a * b;
  const G = D.y.reduce((x, y) => x + y, 0), CF = G * G / N;
  const ss = (keys, div) => sumBy(D, keys).reduce((x, t) => x + t * t, 0) / div - CF;
  const total = D.y.reduce((x, y) => x + y * y, 0) - CF;
  const ssR = ss(['block'], a * b), ssA = ss(['A'], r * b), ssRA = ss(['block', 'A'], b) - ssR - ssA;
  const ssB = ss(['B'], r * a), ssAB = ss(['A', 'B'], r) - ssA - ssB, ssE = total - ssR - ssA - ssRA - ssB - ssAB;
  const t = sp.aov({ response: 'y', terms: ['A', 'B', 'A:B'], error: 'block/A' }, D);
  assert.equal(t.balanced, true);
  rel(t.stratum('block').residual.ss, ssR, 1e-10, 'block');
  const w = t.stratum('block:A'), s = t.stratum('Within');
  rel(w.rows[0].ss, ssA, 1e-10, 'A'); rel(w.residual.ss, ssRA, 1e-10, 'Error(a)');
  assert.equal(w.residual.df, (r - 1) * (a - 1));
  rel(s.rows.find(x => x.term === 'B').ss, ssB, 1e-10, 'B'); rel(s.rows.find(x => x.term === 'A:B').ss, ssAB, 1e-10, 'A:B');
  rel(s.residual.ss, ssE, 1e-10, 'Error(b)'); assert.equal(s.residual.df, a * (r - 1) * (b - 1));
  rel(w.rows[0].F, (ssA / (a - 1)) / (ssRA / ((r - 1) * (a - 1))), 1e-10, 'F(A)');
});

const G = JSON.parse(readFileSync(here('./data/gomez-stripplot.json'), 'utf8')).data;
const GD = { y: G.yield, rep: G.rep, gen: G.gen, nf: G.nitro.map(String) };

test('S0 existing engine with strip-plot strata: Gomez and Gomez Table 3.11 gives the agridat aov table', () => {
  const t = sp.aov({ response: 'y', terms: ['gen', 'nf', 'gen:nf'], error: ['rep', 'rep:gen', 'rep:nf'] }, GD);
  assert.equal(t.balanced, true);
  assert.deepEqual(t.strata.map(s => s.name), ['rep', 'rep:gen', 'rep:nf', 'Within']);
  // printed to the unit (sums of squares) and 4 significant digits (F)
  const near = (got, want, label) => assert.ok(Math.abs(got - want) <= 0.5, `${label}: ${got} vs ${want}`);
  near(t.stratum('rep').residual.ss, 9220962, 'rep SS');
  near(t.stratum('rep:gen').rows[0].ss, 57100201, 'gen SS'); near(t.stratum('rep:gen').residual.ss, 14922619, 'Ea SS');
  near(t.stratum('rep:nf').rows[0].ss, 50676061, 'nf SS'); near(t.stratum('rep:nf').residual.ss, 2974908, 'Eb SS');
  near(t.stratum('Within').rows[0].ss, 23877979, 'gen:nf SS'); near(t.stratum('Within').residual.ss, 8232917, 'Ec SS');
  rel(t.stratum('rep:gen').rows[0].F, 7.653, 1e-3, 'F gen'); rel(t.stratum('rep:nf').rows[0].F, 34.07, 1e-3, 'F nf');
  rel(t.stratum('Within').rows[0].F, 5.801, 1e-3, 'F gen:nf');
  assert.deepEqual(t.strata.map(s => s.residual.df), [2, 10, 4, 20]);
});

test('S0 sub-samples: with the full error term they go to Within and B is tested on block:A:B', () => {
  const r = 3, a = 2, b = 3, D = splitData(r, a, b, 2);
  const t = sp.aov({ response: 'y', terms: ['A', 'B', 'A:B'], error: 'block/A/B' }, D);
  const s = t.stratum('block:A:B');
  assert.equal(s.rows.find(x => x.term === 'B').df, b - 1);
  assert.equal(s.residual.df, a * (r - 1) * (b - 1)); // the sub-plots, not the sub-samples
  assert.equal(t.stratum('Within').residual.df, r * a * b); // sub-sampling error only
});

test('S0 sub-samples with error "block/A" only: several rows per sub-plot should be refused or warned', () => {
  // Job splitplot-units (26 Nov 2026): the wanted behaviour, as real assertions. By default a
  // warning (the rows are counted as units, as R's aov); refused with duplicates 'refuse'
  // (reason 'repeated_units'); with duplicates 'average' the sub-plot means are analysed with a
  // warning: 18 sub-plots, Error(b) df a (r-1)(b-1) = 8, not the 26 of 36 pooled rows.
  const D = splitData(3, 2, 3, 2), model = { response: 'y', terms: ['A', 'B', 'A:B'], error: 'block/A' };
  // default (Daniel, 26 Nov 2026, Q102: best practice): refused; the warning is on request ('warn')
  assert.throws(() => sp.aov(model, D), e => e instanceof TypeError && e.reason === 'repeated_units');
  const d = sp.aov({ ...model, duplicates: 'warn' }, D);
  assert.ok(d.warnings && d.warnings.length > 0, 'no warning: Within df ' + d.stratum('Within').residual.df + ' counts sub-samples as units');
  assert.equal(d.warnings[0].code, 'repeated_rows_counted_as_units');
  assert.throws(() => sp.aov({ ...model, duplicates: 'refuse' }, D), e => e instanceof TypeError && e.reason === 'repeated_units');
  const t = sp.aov({ ...model, duplicates: 'average' }, D);
  assert.ok(t.warnings && t.warnings.length > 0, 'no warning: Within df ' + t.stratum('Within').residual.df + ' counts sub-samples as units');
  assert.equal(t.warnings[0].code, 'averaged_repeated_units');
  assert.equal(t.n, 18);
  assert.equal(t.stratum('Within').residual.df, 8);
});

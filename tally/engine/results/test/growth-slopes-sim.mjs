// Seeded simulation behind the growth rule "a slope per subject by default" (not part of `npm test`).
// QUESTIONS.md 19 November 2026, "growth: subject slopes by default". Size and power of the group x time test of
// growth (mixed.mjs) under five rules, each data set fitted once with a random intercept and once with a random
// intercept and slope (REML, Kenward-Roger F), plus a cluster-robust test on the intercept model:
//   int     the intercept model (the rule before this change)
//   slope   the slope model whenever it fits and its Kenward-Roger test is computed, else int (the rule that was built;
//           in the first run a Satterthwaite fallback was still used: 0.060 at two subjects a group and three times)
//   slopeNS the slope model unless it is singular (a slope variance at zero or a correlation at +-1), else int
//   slopeNZ the slope model unless its slope SD is at zero (below 1e-4 residual SDs), else int
//   pre05   the slope model when a REML likelihood-ratio pre-test of the slope terms gives P < 0.05, else int
//   pre20   the same at P < 0.20 (pre-test P: half chi-square 1 df, half chi-square 2 df)
//   slopeIdx as slope, the slope taken over the order of the times (0, 1, 2, ...) and not their values (differs in the
//           `unequal` cells only: what a table with time labels that are not numbers would get)
//   cr2     CR2 covariance of the intercept model's GLS coefficients with the Hotelling T-squared df of
//           Pustejovsky and Tipton (2018), worked here in plain arrays (the candidate that was not built)
// Data: y = 0.5 v + sqrt(icc) z_i + b_i v + sqrt(1 - icc) e, v = 0..T-1, b_i ~ N(0, slopeSd^2); `drop`: after the
// second time a subject leaves for good with chance 0.12 a time (no reading after). Power cells add
// delta v / (T - 1) to every group but the first, delta = 2.5 sqrt(2 (1 - icc + slopeSd^2 (T - 1)^2) / n).
//   node test/growth-slopes-sim.mjs run <seed> <sets> <shard> <of> > part.jsonl      one line a cell
//   node test/growth-slopes-sim.mjs run <seed> <sets> 0 1 4,36,45 > rerun.jsonl        only those cells
//   node test/growth-slopes-sim.mjs merge part0.jsonl ... > growth-slopes-sim.json
import { readFileSync } from 'node:fs';
import { loadLinalg } from '../../linalg/linalg.mjs';
import { loadDist } from '../../lm/boost-dist.mjs';
import { createMixed } from '../../mixed/mixed.mjs';

const [MODE, ...ARG] = process.argv.slice(2);
const ALPHA = 0.05, RULES = ['int', 'slope', 'slopeNS', 'slopeNZ', 'pre05', 'pre20', 'cr2', 'slopeIdx'];
if (MODE === 'merge') {   // merge part.jsonl ... [--rerun rerun.jsonl ...]: a rerun is attached to its cell with the lower 95% limit of each rate
  const cut = ARG.indexOf('--rerun'), lines = fs => fs.flatMap(f => readFileSync(f, 'utf8').trim().split('\n').map(l => JSON.parse(l)));
  const cells = lines(cut < 0 ? ARG : ARG.slice(0, cut)).sort((a, b) => a.cell - b.cell), rules = RULES.filter(r => r in cells[0].reject);
  for (const r of cut < 0 ? [] : lines(ARG.slice(cut + 1))) { const c = cells.find(x => x.cell === r.cell);
    c.rerun = { seed: r.seed, sets: r.sets, reject: r.reject, lower: Object.fromEntries(rules.map(k => [k, +(r.reject[k] - 1.96 * Math.sqrt(r.reject[k] * (1 - r.reject[k]) / r.sets)).toFixed(4)])) }; }
  const nul = cells.filter(c => !c.power), judged = (c, r) => (c.rerun ? c.rerun.reject[r] : c.reject[r]);
  console.log(JSON.stringify({ made: 'growth-slopes-sim.mjs', date: '2026-11-19', seed: cells[0].seed, alpha: ALPHA, sets: Math.min(...cells.map(c => c.sets)) >= 1950 ? 2000 : Math.min(...cells.map(c => c.sets)), rules,
    nullCells: nul.length, powerCells: cells.length - nul.length, worstNull: Object.fromEntries(rules.map(r => [r, Math.max(...nul.map(c => c.reject[r]))])),
    nullAtOrAbove0055: Object.fromEntries(rules.map(r => [r, nul.filter(c => c.reject[r] >= 0.055).length])),
    worstNullJudgedOnRerun: Object.fromEntries(rules.map(r => [r, Math.max(...nul.map(c => judged(c, r)))])) }, null, 1).slice(0, -2)
    + ',\n "cells": [\n' + cells.map(c => '  ' + JSON.stringify(c)).join(',\n') + '\n ]\n}');
  process.exit(0);
}
const SEED = Number(ARG[0]), SETS = Number(ARG[1]) || 2000, SHARD = Number(ARG[2]) || 0, OF = Number(ARG[3]) || 1;
const PICK = ARG[4] ? ARG[4].split(',').map(Number) : null;   // a fifth argument: only these cells (the reruns of cells at or above 0.055)
const la = await loadLinalg(readFileSync(new URL('../../linalg/pkg/tally_linalg.wasm', import.meta.url))), dist = await loadDist();
const mixed = createMixed({ la, dist });

function rng(key) {   // sfc32 from a hash of the key, as cluster-audit.mjs: one independent stream a cell
  let h = 1779033703 ^ key.length;
  for (let i = 0; i < key.length; i++) { h = Math.imul(h ^ key.charCodeAt(i), 3432918353); h = h << 13 | h >>> 19; }
  const next = () => { h = Math.imul(h ^ h >>> 16, 2246822507); h = Math.imul(h ^ h >>> 13, 3266489909); return (h ^= h >>> 16) >>> 0; };
  let a = next(), b = next(), c = next(), d = next();
  const r = () => { a |= 0; b |= 0; c |= 0; d |= 0; const t = (a + b | 0) + d | 0; d = d + 1 | 0; a = b ^ b >>> 9; b = c + (c << 3) | 0; c = c << 21 | c >>> 11; c = c + t | 0; return (t >>> 0) / 4294967296; };
  for (let i = 0; i < 20; i++) r();
  return r;
}
const norm = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

// ---- cells ------------------------------------------------------------------------------------------------------
const CELLS = [];
const add = (extra, Ts, ns, sds, iccs) => { for (const T of Ts) for (const n of ns) for (const slopeSd of sds) for (const icc of iccs) CELLS.push({ T, n, k: 2, slopeSd, icc, drop: false, power: false, ...extra }); };
const TS = [3, 4, 6], NS = [5, 10], SDS = [0, 0.1, 0.3];
add({}, TS, NS, SDS, [0, 0.3]);                       // 36 null: two groups, complete
add({}, [3, 6], [30], SDS, [0, 0.3]);                 // 12 null: 30 subjects a group
add({ k: 3 }, TS, [5, 10, 20], SDS, [0.3]);           // 27 null: three groups
add({ drop: true }, TS, [5, 10, 20], SDS, [0.3]);     // 27 null: dropout
add({ unequal: true }, [4, 6], NS, SDS, [0.3]);       // 12 null: n and 2n subjects, uneven times 0, 1, 2, 4(, 8, 12)
add({ power: true }, TS, NS, SDS, [0.3]);             // 18 power: two groups, complete
add({ power: true }, [6], [30], SDS, [0.3]);          // 3 power: 30 subjects a group
add({ power: true, drop: true }, [4, 6], [5, 10, 20], SDS, [0.3]);   // 18 power: dropout
add({ power: true, k: 3 }, [4], [5, 10, 20], SDS, [0.3]);   // 9 power: three groups
add({}, TS, [2, 3], [0, 0.3], [0.3]);                 // 12 null: two and three subjects a group (cells 162 to 173, added after the first run)
add({ power: true }, [4], [3], [0, 0.3], [0.3]);      // 2 power: three subjects a group
CELLS.forEach((c, i) => { c.cell = i; });

function gen(r, sc) {
  const { T, n, k, slopeSd, icc } = sc, y = [], g = [], t = [], s = [], tn = [];
  const times = sc.unequal ? [0, 1, 2, 4, 8, 12].slice(0, T) : [...Array(T).keys()], span = times[T - 1];
  const delta = sc.power ? 2.5 * Math.sqrt(2 * (1 - icc + slopeSd * slopeSd * span * span) / n) : 0;
  for (let j = 0; j < k; j++) for (let i = 0; i < (sc.unequal && j === 1 ? 2 * n : n); i++) {
    const z = norm(r), b = slopeSd * norm(r);
    let last = T; if (sc.drop) for (let v = 2; v < T; v++) if (r() < 0.12) { last = v; break; }
    for (let v = 0; v < T; v++) {
      const val = 0.5 * times[v] + Math.sqrt(icc) * z + b * times[v] + Math.sqrt(1 - icc) * norm(r) + (j > 0 ? delta * times[v] / span : 0);
      if (v < last) { y.push(val); g.push('g' + j); t.push(String(times[v])); tn.push(times[v]); s.push('s' + j + '_' + i); }
    }
  }
  return { y, g, t, s, tn, times };
}

// ---- CR2 with the Hotelling T-squared df (Pustejovsky and Tipton 2018) on the intercept model ---------------------
const mm = (A, B) => A.map(r => B[0].map((_, j) => r.reduce((s, v, i) => s + v * B[i][j], 0)));
const tr = A => A[0].map((_, j) => A.map(r => r[j]));
function eig(S) {   // Jacobi, symmetric
  const n = S.length, A = S.map(r => [...r]), V = A.map((_, i) => A.map((_, j) => +(i === j)));
  for (let sweep = 0; sweep < 60; sweep++) {
    let off = 0; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += A[i][j] * A[i][j];
    if (off < 1e-22) break;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      if (Math.abs(A[p][q]) < 1e-300) continue;
      const th = (A[q][q] - A[p][p]) / (2 * A[p][q]), tt = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(tt * tt + 1), sn = tt * c;
      for (let i = 0; i < n; i++) { const a = A[i][p], b = A[i][q]; A[i][p] = c * a - sn * b; A[i][q] = sn * a + c * b; }
      for (let i = 0; i < n; i++) { const a = A[p][i], b = A[q][i]; A[p][i] = c * a - sn * b; A[q][i] = sn * a + c * b; }
      for (let i = 0; i < n; i++) { const a = V[i][p], b = V[i][q]; V[i][p] = c * a - sn * b; V[i][q] = sn * a + c * b; }
    }
  }
  return { values: A.map((r, i) => r[i]), V };
}
const fnSym = (S, f) => { const { values, V } = eig(S), mx = Math.max(...values.map(Math.abs)); return V.map((r, i) => V.map((_, j) => r.reduce((s, v, k) => s + v * (Math.abs(values[k]) > 1e-10 * mx ? f(values[k]) : 0) * V[j][k], 0))); };
function inv(S) { return fnSym(S, v => 1 / v); }
function cr2(d, sc, s2, tau2) {
  const tl = d.times.map(String), k = sc.k, p = k * tl.length, N = d.y.length;
  const row = r => { const x = Array(p).fill(0), gi = Number(d.g[r].slice(1)), ti = tl.indexOf(d.t[r]); x[0] = 1; if (gi) x[gi] = 1; if (ti) x[k - 1 + ti] = 1; if (gi && ti) x[k + tl.length - 2 + (gi - 1) * (tl.length - 1) + ti] = 1; return x; };
  const by = new Map(); for (let r = 0; r < N; r++) { if (!by.has(d.s[r])) by.set(d.s[r], []); by.get(d.s[r]).push(r); }
  const cl = [...by.values()].map(idx => { const n = idx.length, X = idx.map(row), y = idx.map(r => d.y[r]);
    const Phi = X.map((_, i) => X.map((_, j) => tau2 + (i === j ? s2 : 0))), c = tau2 / (s2 * (s2 + n * tau2)), W = X.map((_, i) => X.map((_, j) => (i === j ? 1 / s2 : 0) - c));
    return { n, X, y, Phi, W, XtW: mm(tr(X), W) }; });
  let XtWX = Array.from({ length: p }, () => Array(p).fill(0)), XtWy = Array(p).fill(0);
  for (const c of cl) { const a = mm(c.XtW, c.X); for (let i = 0; i < p; i++) { for (let j = 0; j < p; j++) XtWX[i][j] += a[i][j]; XtWy[i] += c.XtW[i].reduce((s, v, r) => s + v * c.y[r], 0); } }
  const M = inv(XtWX), beta = M.map(r => r.reduce((s, v, j) => s + v * XtWy[j], 0));
  const q = (k - 1) * (tl.length - 1), C = Array.from({ length: q }, (_, a) => { const x = Array(p).fill(0); x[k + tl.length - 1 + a] = 1; return x; });
  const CM = mm(C, M), OmIS = fnSym(mm(CM, tr(C)), v => 1 / Math.sqrt(v));
  let meat = Array.from({ length: q }, () => Array(q).fill(0));
  for (const c of cl) {
    const e = c.y.map((v, r) => v - c.X[r].reduce((s, x, j) => s + x * beta[j], 0));
    const R = c.Phi.map((r, i) => r.map((v, j) => v - c.X[i].reduce((s, x, a) => s + x * M[a].reduce((u, m, b) => u + m * c.X[j][b], 0), 0)));
    // A = Phi^(1/2) (Phi^(1/2) R Phi^(1/2))^(-1/2) Phi^(1/2), the symmetric-root form of the CR2 adjustment: A R A' = Phi
    const Ph = fnSym(c.Phi, Math.sqrt), A = mm(mm(Ph, fnSym(mm(mm(Ph, R), Ph), v => 1 / Math.sqrt(v))), Ph);
    c.B = mm(mm(mm(OmIS, CM), c.XtW), A);                       // q x n
    const u = c.B.map(r => r.reduce((s, v, i) => s + v * e[i], 0));
    for (let a = 0; a < q; a++) for (let b = 0; b < q; b++) meat[a][b] += u[a] * u[b];
    c.BX = mm(c.B, c.X); c.BPB = mm(mm(c.B, c.Phi), tr(c.B));
  }
  const zb = mm(OmIS, C).map(r => r.reduce((s, v, j) => s + v * beta[j], 0)), Di = inv(meat);
  const Q = zb.reduce((s, v, a) => s + v * Di[a].reduce((u, m, b) => u + m * zb[b], 0), 0);
  let tot = 0;
  for (let i = 0; i < cl.length; i++) { const L = mm(cl[i].BX, M); for (let j = 0; j < cl.length; j++) {
    const P = mm(L, tr(cl[j].BX)).map((r, a) => r.map((v, b) => (i === j ? cl[i].BPB[a][b] : 0) - v));
    let t1 = 0, t2 = 0; for (let a = 0; a < q; a++) { t2 += P[a][a]; for (let b = 0; b < q; b++) t1 += P[a][b] * P[b][a]; }
    tot += t1 + t2 * t2; } }
  const eta = q * (q + 1) / tot, ddf = eta - q + 1;
  if (!(ddf > 0) || !Number.isFinite(Q)) return null;
  return dist.fSf(ddf / (eta * q) * Q, q, ddf);
}

// ---- one cell -----------------------------------------------------------------------------------------------------
function run(sc) {
  const r = rng([SEED, 'growth-slopes', sc.cell].join('|')), rej = Object.fromEntries(RULES.map(k => [k, 0]));
  const note = { slopeNotFitted: 0, slopeSingular: 0, slopeAtZero: 0, slopeTestFailed: 0, slopeSatterthwaite: 0, intFailed: 0, cr2Failed: 0, preP05: 0, preP20: 0 }, t0 = Date.now();
  let done = 0;
  for (let it = 0; it < SETS; it++) {
    const d = gen(r, sc), tl = d.times.map(String);
    const base = { response: 'y', terms: ['g', 't', 'g:t'], factors: { g: [...Array(sc.k).keys()].map(j => 'g' + j), t: tl } };
    const fi = mixed.fit({ ...base, random: [{ group: 's' }] }, d);
    if (!fi.ok) { note.intFailed++; continue; }
    const W = fi.names.map((nm, j) => (nm.includes(':') ? fi.names.map((_, i) => +(i === j)) : null)).filter(Boolean);
    const ti = mixed.test(fi, W, {}); if (!ti.ok) { note.intFailed++; continue; }
    done++;
    let fs = null, ts = null; try { fs = mixed.fit({ ...base, random: [{ group: 's', slopes: ['tn'] }] }, d); } catch { fs = null; }
    if (fs && fs.ok) { ts = mixed.test(fs, W, {}); if (!ts.ok) { ts = null; note.slopeTestFailed++; } else if (ts.method !== 'kenward-roger') note.slopeSatterthwaite++; } else note.slopeNotFitted++;
    const sing = !!(fs && fs.ok && fs.singular); if (sing) note.slopeSingular++;
    const lr = fs && fs.ok ? Math.max(0, fi.criterion - fs.criterion) : 0, pPre = lr > 0 ? 0.5 * dist.chi2Sf(lr, 1) + 0.5 * dist.chi2Sf(lr, 2) : 1;
    if (pPre < 0.05) note.preP05++; if (pPre < 0.2) note.preP20++;
    const pS = ts && ts.method === 'kenward-roger' ? ts.p : ti.p;   // as built: a slope test that Kenward-Roger cannot give is not used
    let pX = pS; if (sc.unequal) { let fx = null, tx = null; try { fx = mixed.fit({ ...base, random: [{ group: 's', slopes: ['ix'] }] }, { ...d, ix: d.t.map(v => tl.indexOf(v)) }); } catch { fx = null; } if (fx && fx.ok) tx = mixed.test(fx, W, {}); pX = tx && tx.ok ? tx.p : ti.p; }
    let pC = null; try { pC = cr2(d, sc, fi.sigma2, fi.varcomp[0].cov[0][0]); } catch { pC = null; }
    if (pC === null) note.cr2Failed++;
    const sv = fs && fs.ok ? fs.varcomp[0].sd[1] / fs.sigma : 0, zero = !(sv >= 1e-4); if (zero && fs && fs.ok) note.slopeAtZero++;
    const P = { int: ti.p, slope: pS, slopeNS: sing ? ti.p : pS, slopeNZ: zero ? ti.p : pS, pre05: pPre < 0.05 ? pS : ti.p, pre20: pPre < 0.2 ? pS : ti.p, cr2: pC === null ? 1 : pC, slopeIdx: pX };
    for (const k of RULES) if (P[k] < ALPHA) rej[k]++;
  }
  const { cell, ...design } = sc;
  return { cell, ...design, seed: SEED, sets: done, reject: Object.fromEntries(RULES.map(k => [k, +(rej[k] / done).toFixed(4)])), ...note, seconds: Math.round((Date.now() - t0) / 1000) };
}
for (const sc of CELLS) if (sc.cell % OF === SHARD && (!PICK || PICK.includes(sc.cell))) console.log(JSON.stringify(run(sc)));

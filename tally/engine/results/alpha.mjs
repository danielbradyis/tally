// Tally engine, results: alpha (resolvable incomplete-block) designs and augmented designs, with their analyses
// (catalogue row 3.15 a and b).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the definitions only: Patterson and Williams (1976) Biometrika
// 63:83-92 (alpha arrays: a k x r generating array over the integers mod s, v = k s; concurrences from differences of its
// rows); John and Williams (1995) Cyclic and Computer Generated Designs, ch. 4 (efficiency factor, the harmonic mean of
// the canonical efficiency factors of C = r I - N N' / k); Federer (1956) and Federer and Raghavarao (1975) (augmented
// designs; the four standard errors of a difference). No code from agricolae, augmentedRCBD or any package.
//
// alpha_design(input): { v (treatments), k (block size; v = k s, 2 <= k <= s), r (replicates, 2 to 10), seed (default 1),
//   randomise (default true), searches (array evaluations, 1 to 200000, default 20000) }.
//   Generating array a (k x r, first row and column 0). Treatment (i, x) (i < k, x mod s) is plot i of block l of
//   replicate j when x = a[i][j] + l mod s. When s is prime and r <= s the array a[i][j] = i j mod s (an alpha(0,1)
//   design: every pair meets at most once) is used. Otherwise a seeded search (random arrays, then single-entry changes)
//   minimises the largest concurrence, then the sum of squared concurrences, within `searches` evaluations.
//   -> plots [{ replicate, block, plot, treatment }], generatingArray, concurrences { 0: pairs, 1: pairs, ... },
//      efficiencyFactor (needs v <= 600), s, blocksPerReplicate.
// augmented_design(input): { checks (names or a count, 1 to 50), entries (names or a count, 1 to 5000), blocks (2 to 200),
//   seed (default 1) }: every block holds every check once and the new entries are spread as evenly as the counts allow
//   (block sizes differ by at most one); orders within blocks shuffled.
// incomplete_block_analysis(input, options): { y, treatment, block, replicate (optional) }; options blocks 'random'
//   (default; REML through ../mixed/mixed.mjs, Kenward-Roger df) | 'fixed', level. Blocks are nested in replicates (a block
//   label is read within its replicate). Model: treatment + replicate (sum-coded) + block within replicate. Adjusted
//   means are the treatment coefficients of the model without intercept (blocks or replicates averaged with equal
//   weights), with SEs, and the mean, smallest and largest SED; the treatment F test.
// augmented_analysis(input, options): { y, treatment, block }; options checks (names of the repeated checks; default the
//   treatments in more than one block), level. Fixed blocks. Adjusted means and the four SEDs: two checks, two new entries
//   in the same block, two new entries in different blocks, a new entry and a check (each the root mean of the
//   variances of the differences of that kind).
import { refuse, plain, isList, fin } from './sbkit.mjs';
import { rssIsZero, sumSquares } from './zerotest.mjs';
import { ols, intIn, shuffle } from './doekit.mjs';

const isPrime = n => { if (n < 2) return false; for (let d = 2; d * d <= n; d++) if (n % d === 0) return false; return true; };

// concurrence profile of a generating array: counts[c] = treatment pairs meeting c times, max, sum of squares
function profile(a, k, r, s) {
  const counts = new Array(r + 1).fill(0), cnt = new Int32Array(s);
  let ss = 0;
  for (let i = 0; i < k; i++) for (let i2 = i + 1; i2 < k; i2++) {
    cnt.fill(0);
    for (let j = 0; j < r; j++) cnt[((a[i][j] - a[i2][j]) % s + s) % s]++;
    for (let d = 0; d < s; d++) { counts[cnt[d]] += s; ss += s * cnt[d] * cnt[d]; }
  }
  counts[0] += k * s * (s - 1) / 2;   // pairs in the same row of the array never meet
  let max = 0; for (let c = 0; c <= r; c++) if (counts[c]) max = c;
  return { counts, max, ss };
}
const better = (p, q) => p.max < q.max || (p.max === q.max && p.ss < q.ss);

export function createAlpha({ la, dist, mixed, makeRng }) {
  function alphaDesign(input) {
    const ID = 'alpha_design', q0 = plain(input) ? input : {};
    const v = intIn(q0.v, 4, 5000, undefined), k = intIn(q0.k, 2, 100, undefined), r = intIn(q0.r, 2, 10, 2);
    if (v === undefined || k === undefined) return refuse(ID, 'v_and_k_needed');
    if (v === null) return refuse(ID, 'bad_v');
    if (k === null) return refuse(ID, 'bad_k');
    if (r === null) return refuse(ID, 'bad_r');
    if (v % k) return refuse(ID, 'v_not_a_multiple_of_k');
    const s = v / k;
    if (k > s) return refuse(ID, 'block_size_over_blocks_per_replicate');
    const seed = q0.seed === undefined ? 1 : q0.seed;
    if (!(Number.isInteger(seed) && seed >= 0 && seed <= 4294967295)) return refuse(ID, 'bad_seed');
    const searches = intIn(q0.searches, 1, 200000, 20000);
    if (searches === null) return refuse(ID, 'bad_searches');
    if (q0.randomise !== undefined && typeof q0.randomise !== 'boolean') return refuse(ID, 'bad_randomise');
    const rng = makeRng(seed);
    let a, method;
    if (isPrime(s) && r <= s) { a = Array.from({ length: k }, (_, i) => Array.from({ length: r }, (_, j) => (i * j) % s)); method = 'alpha_0_1'; }
    else {
      method = 'search';
      const rand = () => Array.from({ length: k }, (_, i) => Array.from({ length: r }, (_, j) => (i && j ? rng.below(s) : 0)));
      // work cap: each evaluation costs k^2 (r + s) / 2; at most 3e8 operations in all
      const cost = k * k * (r + s) / 2, budget = Math.max(1, Math.min(searches, Math.floor(3e8 / cost)));
      let best = null, bp = null, used = 0;
      while (used < budget) {
        let cur = rand(), cp = profile(cur, k, r, s); used++;
        // single-entry changes while they improve (first improvement), within the budget
        let improved = true;
        while (improved && used < budget) {
          improved = false;
          for (let i = 1; i < k && used < budget; i++) for (let j = 1; j < r && used < budget; j++) {
            const old = cur[i][j], x = rng.below(s);
            if (x === old) continue;
            cur[i][j] = x; const np = profile(cur, k, r, s); used++;
            if (better(np, cp)) { cp = np; improved = true; } else cur[i][j] = old;
          }
        }
        if (!bp || better(cp, bp)) { best = cur.map(row => row.slice()); bp = cp; }
        if (bp.max <= 1) break;   // cannot do better than pairs meeting at most once (when r(k-1) <= v-1)
      }
      a = best;
    }
    const prof = profile(a, k, r, s);
    // plots: treatment id = i s + x + 1
    const randomise = q0.randomise !== false;
    const tLabel = Array.from({ length: v }, (_, i) => i + 1);
    if (randomise) shuffle(tLabel, rng);
    const plots = [];
    for (let j = 0; j < r; j++) {
      const bOrder = Array.from({ length: s }, (_, l) => l); if (randomise) shuffle(bOrder, rng);
      bOrder.forEach((l, bi) => {
        const inBlock = Array.from({ length: k }, (_, i) => tLabel[i * s + (a[i][j] + l) % s]); if (randomise) shuffle(inBlock, rng);
        inBlock.forEach((t, pi) => plots.push({ replicate: j + 1, block: bi + 1, plot: pi + 1, treatment: t }));
      });
    }
    let efficiencyFactor = null;
    if (v <= 600) {
      // C / r = I - N N' / (r k); canonical efficiency factors are its nonzero eigenvalues
      const NN = Array.from({ length: v }, () => new Float64Array(v)), blocks = new Map();
      for (const p of plots) { const key = p.replicate + ':' + p.block; if (!blocks.has(key)) blocks.set(key, []); blocks.get(key).push(p.treatment - 1); }
      for (const b of blocks.values()) for (const x of b) for (const y of b) NN[x][y] += 1;
      const M = Array.from({ length: v }, (_, i) => Array.from({ length: v }, (_, j) => (i === j ? 1 : 0) - NN[i][j] / (r * k)));
      const ev = la.eigSym(M).values.slice().sort((x, y) => x - y);
      let h = 0; for (let i = 1; i < v; i++) h += 1 / ev[i];
      efficiencyFactor = ev[1] > 1e-9 ? (v - 1) / h : 0;
    }
    const conc = {}; prof.counts.forEach((c, i) => { if (c) conc[i] = c; });
    return { ok: true, analysis: ID, v, k, r, s, blocksPerReplicate: s, method, seed, randomised: randomise, generatingArray: a,
      concurrences: conc, maxConcurrence: prof.max, efficiencyFactor, plots };
  }

  function namesOrCount(v, max, prefix) {
    if (Number.isInteger(v)) return v >= 1 && v <= max ? Array.from({ length: v }, (_, i) => prefix + (i + 1)) : null;
    if (!isList(v) || v.length < 1 || v.length > max) return null;
    const a = Array.from(v);
    if (a.some(x => typeof x !== 'string' || x === '' || x.length > 100) || new Set(a).size !== a.length) return null;
    return a;
  }
  function augmentedDesign(input) {
    const ID = 'augmented_design', q0 = plain(input) ? input : {};
    const checks = namesOrCount(q0.checks, 50, 'check'), entries = namesOrCount(q0.entries, 5000, 'entry');
    if (!checks) return refuse(ID, 'bad_checks');
    if (!entries) return refuse(ID, 'bad_entries');
    if (checks.some(c => entries.includes(c))) return refuse(ID, 'check_and_entry_share_a_name');
    const b = intIn(q0.blocks, 2, 200, undefined);
    if (b === undefined) return refuse(ID, 'blocks_needed');
    if (b === null) return refuse(ID, 'bad_blocks');
    const seed = q0.seed === undefined ? 1 : q0.seed;
    if (!(Number.isInteger(seed) && seed >= 0 && seed <= 4294967295)) return refuse(ID, 'bad_seed');
    const rng = makeRng(seed), e = shuffle(entries.slice(), rng), plots = [], sizes = [];
    for (let l = 0; l < b; l++) {
      const mine = e.filter((_, i) => i % b === l), all = shuffle([...checks.map(c => ({ name: c, check: true })), ...mine.map(c => ({ name: c, check: false }))], rng);
      sizes.push(all.length);
      all.forEach((x, pi) => plots.push({ block: l + 1, plot: pi + 1, treatment: x.name, check: x.check }));
    }
    return { ok: true, analysis: ID, checks, entries: entries.length, blocks: b, blockSizes: sizes, seed, plots,
      errorDf: (checks.length - 1) * (b - 1) };
  }

  // shared reading of { y, treatment, block, replicate }
  function readPlots(ID, q0, needRep) {
    if (!isList(q0.y)) return { bad: refuse(ID, 'y_missing') };
    const y = Array.from(q0.y), n = y.length;
    if (y.some(v => !fin(v) || Math.abs(v) > 1e75)) return { bad: refuse(ID, 'values_not_numbers', { column: 'y' }) };
    if (n > 20000) return { bad: refuse(ID, 'too_many_rows', { max: 20000 }) };
    const lab = (f, opt) => { const v = q0[f]; if (v === undefined && opt) return null; if (!isList(v) || v.length !== n) return undefined;
      const a = Array.from(v); return a.every(x => (typeof x === 'string' && x !== '' && x.length <= 100) || (typeof x === 'number' && Number.isFinite(x))) ? a.map(String) : undefined; };
    const t = lab('treatment'), b = lab('block'), rp = lab('replicate', !needRep);
    if (t === undefined) return { bad: refuse(ID, 'bad_treatment') };
    if (b === undefined) return { bad: refuse(ID, 'bad_block') };
    if (rp === undefined) return { bad: refuse(ID, 'bad_replicate') };
    return { y, n, t, b: rp ? b.map((x, i) => rp[i] + '\u0001' + x) : b, rp };
  }
  // distinct labels, in numeric order when every label is a number, else in text order
  const levels = a => { const u = [...new Set(a)], num = u.every(x => x.trim() !== '' && Number.isFinite(Number(x)));
    return num ? u.sort((x, y) => Number(x) - Number(y)) : u.sort((x, y) => (x < y ? -1 : x > y ? 1 : 0)); };
  // fixed blocks: X = [treatment indicators | block sum contrasts]
  function fixedFit(y, t, b, level) {
    const T = levels(t), B = levels(b), ti = new Map(T.map((x, i) => [x, i])), bi = new Map(B.map((x, i) => [x, i]));
    const nb = B.length, X = y.map((_, i) => { const row = new Array(T.length + nb - 1).fill(0); row[ti.get(t[i])] = 1;
      const l = bi.get(b[i]); if (l < nb - 1) row[T.length + l] = 1; else for (let c = 0; c < nb - 1; c++) row[T.length + c] = -1; return row; });
    const names = [...T, ...B.slice(0, -1).map(x => 'block ' + x)];
    const f = ols(X, y, names, dist, level);
    if (!f) return null;
    // relative test (zerotest.mjs rssIsZero): a fit that leaves only rounding has no residual variation
    let ym = 0; for (const v of y) ym += v / y.length;
    let tss = 0; for (const v of y) tss += (v - ym) ** 2;
    if (rssIsZero(f.rss, tss, sumSquares(y))) return { noResidual: true };   // with the magnitude floor (large mean, small spread)
    // treatments adjusted for blocks: RSS of blocks only
    const Xb = y.map((_, i) => { const row = new Array(nb).fill(0); row[bi.get(b[i])] = 1; return row; });
    const fb = ols(Xb, y, B, dist, level);
    const ss = (fb ? fb.rss : NaN) - f.rss, dfT = T.length - 1, F = ss / dfT / f.sigma2;
    return { T, B, f, test: { F, df1: dfT, df2: f.df, p: dist.fSf(F, dfT, f.df) } };
  }
  const sedStats = (V, idx) => { let s = 0, c = 0, mn = Infinity, mx = 0;
    for (let a = 0; a < idx.length; a++) for (let b2 = a + 1; b2 < idx.length; b2++) { const i = idx[a], j = idx[b2], v2 = V[i][i] + V[j][j] - 2 * V[i][j]; const sd = Math.sqrt(Math.max(0, v2)); s += sd; c++; if (sd < mn) mn = sd; if (sd > mx) mx = sd; }
    return { mean: s / c, min: mn, max: mx }; };

  function incompleteBlockAnalysis(input, options = {}) {
    const ID = 'incomplete_block_analysis', q0 = plain(input) ? input : {}, o = plain(options) ? options : {};
    const level = o.level === undefined ? 0.95 : o.level, mode = o.blocks === undefined ? 'random' : o.blocks;
    if (!(typeof level === 'number' && level > 0.5 && level < 1)) return refuse(ID, 'bad_level');
    if (mode !== 'random' && mode !== 'fixed') return refuse(ID, 'bad_blocks');
    const P = readPlots(ID, q0, false);
    if (P.bad) return P.bad;
    const { y, n, t, b, rp } = P, T = levels(t);
    if (T.length < 2) return refuse(ID, 'too_few_treatments');
    if (T.length > 400) return refuse(ID, 'too_many_treatments', { max: 400 });
    if (levels(b).length < 2) return refuse(ID, 'too_few_blocks');
    if (mode === 'fixed') {
      const F = fixedFit(y, t, b, level);
      if (F && F.noResidual) return refuse(ID, 'no_residual_variation');
      if (!F || !(F.f.df > 0)) return refuse(ID, 'design_not_connected_or_no_residual_df');
      const V = F.f.vcov, idx = T.map((_, i) => i);
      return { ok: true, analysis: ID, blocks: 'fixed', n, treatments: T.length, blockCount: F.B.length,
        adjustedMeans: T.map((x, i) => ({ treatment: x, mean: F.f.coef[i], se: Math.sqrt(V[i][i]) })), sed: sedStats(V, idx),
        treatmentTest: F.test, residualVariance: F.f.sigma2, residualDf: F.f.df };
    }
    // random blocks: REML
    const data = { y, entry: t.map(x => 't' + x), blk: b.map(x => 'b' + x) };
    const terms = ['entry'];
    if (rp && levels(rp).length > 1) { data.rep = rp.map(x => 'r' + x); terms.push('rep'); }
    let fit;
    try { fit = mixed.fit({ response: 'y', intercept: false, terms, contrasts: 'sum', random: [{ group: 'blk' }] }, data); }
    catch (e) { return refuse(ID, 'fit_failed', { detail: String(e && e.message || e).slice(0, 200) }); }
    if (!fit.ok) return refuse(ID, 'fit_failed', { detail: String(fit.reason).slice(0, 200) });
    const v = T.length, V = fit.vcov, idx = T.map(x => fit.names.indexOf('entryt' + x));
    if (idx.some(i => i < 0)) return refuse(ID, 'fit_failed', { detail: 'treatment_aliased' });
    const L = []; for (let i = 0; i < v - 1; i++) { const row = new Array(fit.names.length).fill(0); row[idx[i]] = 1; row[idx[v - 1]] = -1; L.push(row); }
    const tt = mixed.test(fit, L);
    const Vs = idx.map(i => idx.map(j => V[i][j]));
    return { ok: true, analysis: ID, blocks: 'random', n, treatments: v, blockCount: levels(b).length,
      adjustedMeans: T.map((x, i) => ({ treatment: x, mean: fit.coefficients[idx[i]], se: Math.sqrt(V[idx[i]][idx[i]]) })), sed: sedStats(Vs, Vs.map((_, i) => i)),
      treatmentTest: tt.ok ? { F: tt.F, df1: v - 1, df2: tt.ddf, p: tt.p, method: tt.method } : { reason: tt.reason },
      blockVariance: fit.varcomp[0].cov[0][0], residualVariance: fit.sigma2, singular: fit.singular };
  }

  function augmentedAnalysis(input, options = {}) {
    const ID = 'augmented_analysis', q0 = plain(input) ? input : {}, o = plain(options) ? options : {};
    const level = o.level === undefined ? 0.95 : o.level;
    if (!(typeof level === 'number' && level > 0.5 && level < 1)) return refuse(ID, 'bad_level');
    const P = readPlots(ID, q0, false);
    if (P.bad) return P.bad;
    if (P.rp) return refuse(ID, 'replicate_not_taken');
    const { y, n, t, b } = P, T = levels(t);
    if (T.length > 2000) return refuse(ID, 'too_many_treatments', { max: 2000 });
    const blocksOf = new Map(); t.forEach((x, i) => { if (!blocksOf.has(x)) blocksOf.set(x, new Set()); blocksOf.get(x).add(b[i]); });
    let checks;
    if (o.checks !== undefined) {
      if (!isList(o.checks) || !o.checks.length) return refuse(ID, 'bad_checks');
      checks = Array.from(o.checks, String);
      if (checks.some(c => !blocksOf.has(c))) return refuse(ID, 'check_not_in_data');
    } else checks = T.filter(x => blocksOf.get(x).size > 1);
    if (checks.length < 1) return refuse(ID, 'no_checks');
    const isCheck = new Set(checks), news = T.filter(x => !isCheck.has(x));
    if (news.some(x => t.filter(z => z === x).length > 1)) return refuse(ID, 'new_entry_repeated');
    if (levels(b).length < 2) return refuse(ID, 'too_few_blocks');
    const F = fixedFit(y, t, b, level);
    if (F && F.noResidual) return refuse(ID, 'no_residual_variation');
    if (!F || !(F.f.df > 0)) return refuse(ID, 'design_not_connected_or_no_residual_df');
    const V = F.f.vcov, at = new Map(T.map((x, i) => [x, i])), blockOf = new Map(news.map(x => [x, [...blocksOf.get(x)][0]]));
    const kind = { checks: [0, 0], sameBlock: [0, 0], differentBlocks: [0, 0], newVsCheck: [0, 0] };
    const vd = (i, j) => V[i][i] + V[j][j] - 2 * V[i][j];
    for (let a = 0; a < T.length; a++) for (let c = a + 1; c < T.length; c++) {
      const x = T[a], z = T[c], cx = isCheck.has(x), cz = isCheck.has(z);
      const key = cx && cz ? 'checks' : cx || cz ? 'newVsCheck' : blockOf.get(x) === blockOf.get(z) ? 'sameBlock' : 'differentBlocks';
      kind[key][0] += vd(a, c); kind[key][1]++;
    }
    const sed = {}; for (const [kk, [s2, c]] of Object.entries(kind)) sed[kk] = c ? Math.sqrt(s2 / c) : null;
    return { ok: true, analysis: ID, n, checks, newEntries: news.length, blockCount: F.B.length,
      adjustedMeans: T.map(x => ({ treatment: x, check: isCheck.has(x), mean: F.f.coef[at.get(x)], se: Math.sqrt(V[at.get(x)][at.get(x)]) })),
      sed, treatmentTest: F.test, residualVariance: F.f.sigma2, residualDf: F.f.df };
  }
  return { alphaDesign, augmentedDesign, incompleteBlockAnalysis, augmentedAnalysis };
}

// Designed-experiment analyses on the linear-model core (catalogue rows 3.11 to 3.13, 3.21,
// 3.23; TA-G1-8): 2^k effects with the half-normal scores and Lenth's pseudo standard error,
// the centre-point curvature check, fractional factorials (defining relation, resolution,
// alias chains, alias matrix), Plackett-Burman, lack of fit against pure error, first- and
// second-order response surfaces with the canonical analysis, and the D, A, I and G criteria
// of a given design. Plain result objects: numbers, arrays and keys only, no visible words.
// Clean-room, from Montgomery, Design and Analysis of Experiments; Box, Hunter and Hunter,
// Statistics for Experimenters; Lenth (1989) Technometrics 31; Box and Draper (1987); Atkinson
// and Donev (1992). No code taken from FrF2, rsm, DoE.base or any other package.
//
//   const doe = createDoe({ la, dist });   // dist needs tInv(p, df) (also with df = Infinity) and fSf(F, d1, d2)
// Designs are arrays of rows (coded levels, -1 and +1 for two-level designs); y is a list.
import { createLm } from './lm.mjs';

const bad = message => { throw new TypeError('doe: ' + message); };
const sum = a => a.reduce((s, v) => s + v, 0);
const median = a => {
  if (!a.length) return NaN;
  const s = a.slice().sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

function checkDesign(design, y, what) {
  if (!Array.isArray(design) || !design.length || !Array.isArray(design[0]) || !design[0].length) bad(what + ': design must be a list of rows');
  const k = design[0].length;
  for (const r of design) {
    if (!Array.isArray(r) || r.length !== k) bad(what + ': rows of the design differ in length');
    for (const v of r) if (typeof v !== 'number' || !Number.isFinite(v)) bad(what + ': the design must hold finite numbers');
  }
  if (y !== undefined) {
    if (!Array.isArray(y) || y.length !== design.length) bad(what + ': y must have one value per run');
    for (const v of y) if (typeof v !== 'number' || !Number.isFinite(v)) bad(what + ': y must hold finite numbers');
  }
  return k;
}
function namesFor(k, factors, prefix) {
  if (factors === undefined) return Array.from({ length: k }, (_, i) => (prefix ? prefix + (i + 1) : String.fromCharCode(65 + i)));
  if (!Array.isArray(factors) || factors.length !== k) bad('factors must name every column');
  for (const f of factors) if (typeof f !== 'string' || f === '' || /[:*=\-\s()]/.test(f) || f === 'y' || f === 'cp') bad('a factor name must be text without : * = - ( ) or spaces, and not y or cp');
  if (new Set(factors).size !== k) bad('factor names must differ');
  return factors;
}
// Index subsets of 0..k-1 with 1..maxOrder members, by order then position.
function subsets(k, maxOrder) {
  const out = [];
  const rec = (start, cur) => {
    if (cur.length) out.push(cur.slice());
    if (cur.length === maxOrder) return;
    for (let i = start; i < k; i++) { cur.push(i); rec(i + 1, cur); cur.pop(); }
  };
  rec(0, []);
  return out.sort((a, b) => a.length - b.length || cmp(a, b));
}
const cmp = (a, b) => { for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] - b[i]; return a.length - b.length; };
const labelOf = (idx, names) => !idx.length ? 'I' : idx.map(i => names[i]).join(names.every(n => n.length === 1) ? '' : ':');
const termOf = (idx, names) => idx.map(i => names[i]).join(':');
const column = (design, idx) => design.map(r => idx.reduce((p, i) => p * r[i], 1));

export function createDoe({ la, dist } = {}) {
  const lm = createLm({ la, dist });
  const qT = (p, df) => (dist && dist.tInv && df > 0 ? dist.tInv(p, df) : NaN);
  const sfF = (f, d1, d2) => (dist && dist.fSf && d1 > 0 && d2 > 0 && f >= 0 ? dist.fSf(f, d1, d2) : NaN);
  const colsOf = (design, names) => Object.fromEntries(names.map((n, j) => [n, design.map(r => r[j])]));

  // ---- Lenth and half-normal (no model needed: effects in, scores out) -----------------------
  /** Half-normal scores (Daniel 1959): rank i of m on |effect| ascending, q = z(0.5 + 0.5 (i - 0.5) / m). Ties keep input order. */
  function halfNormal(effects) {
    const m = effects.length;
    return effects.map((e, i) => ({ i, abs: Math.abs(e.effect ?? e) , term: e.term }))
      .sort((a, b) => a.abs - b.abs || a.i - b.i)
      .map((r, j) => ({ term: r.term, rank: j + 1, abs: r.abs, q: qT(0.5 + 0.5 * (j + 0.5) / m, Infinity) }));
  }
  /** Lenth (1989): s0 = 1.5 median|e|; PSE = 1.5 median(|e| < 2.5 s0); df = m / 3; ME = t(1 - a/2, df) PSE; SME = t((1 + (1 - a)^(1/m)) / 2, df) PSE. */
  function lenth(effects, { level = 0.95 } = {}) {
    if (!(level > 0 && level < 1)) bad('a confidence level must be between 0 and 1');
    const v = effects.map(e => Math.abs(typeof e === 'number' ? e : e.effect));
    if (v.length < 3 || v.some(x => !Number.isFinite(x))) bad('Lenth needs at least 3 finite effects');
    const m = v.length, s0 = 1.5 * median(v), pse = 1.5 * median(v.filter(x => x < 2.5 * s0)), df = m / 3;
    return { reason: s0 === 0 ? 'zero-median' : undefined, s0, pse, df, me: qT(1 - (1 - level) / 2, df) * pse, sme: qT((1 + Math.pow(level, 1 / m)) / 2, df) * pse, m, level };
  }

  // ---- 2^k factorial effects -----------------------------------------------------------------
  /**
   * Effects of a two-level factorial (coded -1/+1; effect = twice the coefficient, which is
   * (mean at +1) - (mean at -1) when balanced). options: factors, maxOrder (default k: every
   * interaction; with fewer, the higher ones go to the residual), level (Lenth).
   * Returns { effects: [{term, effect, se, t, p}], dfResidual, sigma, halfNormal, lenth }.
   * se, t, p only with residual df (replicates or a reduced model); Lenth only for 3 or more effects.
   */
  function factorialEffects({ design, y, factors, maxOrder, level = 0.95 }) {
    const k = checkDesign(design, y, 'factorialEffects');
    for (const r of design) for (const v of r) if (v !== -1 && v !== 1 && v !== 0) bad('factorialEffects: levels must be coded -1 and +1 (0 for centre points)');
    if (design.some(r => r.every(v => v === 0))) bad('factorialEffects: centre points belong in curvatureCheck, not here');
    const names = namesFor(k, factors), subs = subsets(k, maxOrder ?? k);
    const terms = subs.map(s => termOf(s, names));
    const fit = lm.fit({ response: 'y', terms }, { ...colsOf(design, names), y });
    const hasDf = fit.dfResidual > 0;
    const effects = subs.map((s, i) => {
      const j = fit.names.indexOf(terms[i]);
      if (fit.aliased.some(a => a.term === terms[i])) return { term: labelOf(s, names), effect: NaN, se: NaN, t: NaN, p: NaN, aliased: true };
      return { term: labelOf(s, names), effect: 2 * fit.coefficients[j], se: hasDf ? 2 * fit.se[j] : NaN, t: hasDf ? fit.t[j] : NaN, p: hasDf ? fit.pValues[j] : NaN };
    });
    const good = effects.filter(e => Number.isFinite(e.effect));
    return { effects, dfResidual: fit.dfResidual, sigma: hasDf ? fit.sigma : NaN, halfNormal: halfNormal(good), lenth: good.length >= 3 ? lenth(good, { level }) : null };
  }

  /**
   * Curvature check from centre points (rows of zeros): the factorial model of all interactions
   * plus a centre-point indicator. curvature = mean(centre) - mean(factorial); ssCurvature = nf nc
   * (difference)^2 / (nf + nc); the error is the pure error of the fit (replicated centre points
   * and any replicated factorial runs); F = t^2 of the indicator.
   */
  function curvatureCheck({ design, y, factors }) {
    const k = checkDesign(design, y, 'curvatureCheck');
    const names = namesFor(k, factors);
    const cp = design.map(r => (r.every(v => v === 0) ? 1 : 0)), nc = sum(cp), nf = design.length - nc;
    if (nc < 2) bad('curvatureCheck: needs at least 2 centre points');
    if (nf < 2 * k) bad('curvatureCheck: needs the factorial runs too');
    const subs = subsets(k, k), terms = subs.map(s => termOf(s, names));
    const fit = lm.fit({ response: 'y', terms: [...terms, 'cp'] }, { ...colsOf(design, names), cp, y });
    const j = fit.names.indexOf('cp');
    const meanF = sum(y.filter((_, i) => !cp[i])) / nf, meanC = sum(y.filter((_, i) => cp[i])) / nc;
    const t = fit.dfResidual > 0 ? fit.t[j] : NaN;
    return { meanFactorial: meanF, meanCentre: meanC, curvature: fit.coefficients[j],
      // the indicator's sum of squares after the factorial terms: t^2 x MSE (with unequal replication of the factorial
      // runs it is not nf nc (difference)^2 / (nf + nc), which is kept only when there is no residual df)
      ssCurvature: fit.dfResidual > 0 ? t * t * fit.sigma ** 2 : nf * nc * (meanC - meanF) ** 2 / (nf + nc),
      msPureError: fit.dfResidual > 0 ? fit.sigma ** 2 : NaN, dfPureError: fit.dfResidual, F: t * t, p: fit.dfResidual > 0 ? fit.pValues[j] : NaN };
  }

  // ---- Fractional factorials -------------------------------------------------------------------
  /**
   * Defining relation from generators such as ['D=AB', 'E=-ACD']. Words are index lists with a sign.
   * Returns { words: [{word, indices, sign, length}] (every word of the defining contrast subgroup, shortest first), resolution, wordsOfLength }.
   */
  function definingRelation(generators, factors) {
    if (!Array.isArray(generators) || !generators.length) bad('definingRelation: give the generators, for example ["D=AB"]');
    const names = factors, k = names.length;
    const base = generators.map(g => {
      const m = /^\s*([^=\s]+)\s*=\s*(-?)\s*(.+?)\s*$/.exec(String(g));
      if (!m) bad('generator "' + g + '" is not of the form D=AB');
      const lhs = names.indexOf(m[1]);
      if (lhs < 0) bad('generator "' + g + '": unknown factor ' + m[1]);
      const rhs = /[*:]/.test(m[3]) ? m[3].split(/[*:]/).map(s => s.trim()) : (names.every(n => n.length === 1) ? [...m[3]] : bad('generator "' + g + '": separate the factors with *'));
      const idx = rhs.map(n => { const i = names.indexOf(n); if (i < 0) bad('generator "' + g + '": unknown factor ' + n); return i; });
      if (new Set([lhs, ...idx]).size !== idx.length + 1) bad('generator "' + g + '" repeats a factor');
      return { set: [lhs, ...idx], sign: m[2] ? -1 : 1 };
    });
    const mul = (a, b) => ({ set: [...new Set([...a.set, ...b.set])].filter(i => a.set.includes(i) !== b.set.includes(i)), sign: a.sign * b.sign });
    const words = [];
    for (let mask = 1; mask < 1 << base.length; mask++) {
      let w = { set: [], sign: 1 };
      base.forEach((g, i) => { if (mask >> i & 1) w = mul(w, g); });
      if (!w.set.length) bad('the generators are dependent (a word is the identity)');
      words.push({ indices: w.set.sort((a, b) => a - b), sign: w.sign });
    }
    words.sort((a, b) => a.indices.length - b.indices.length || cmp(a.indices, b.indices));
    const out = words.map(w => ({ word: labelOf(w.indices, names), indices: w.indices, sign: w.sign, length: w.indices.length }));
    const wordsOfLength = Array.from({ length: k }, (_, i) => out.filter(w => w.length === i + 1).length);
    return { words: out, resolution: out[0].length, wordsOfLength };
  }

  // Alias chains for terms up to maxOrder: each chain lists the terms sharing one estimable
  // contrast, with the sign relative to the first term (+1 added, -1 subtracted).
  function aliasChains(words, names, maxOrder) {
    const k = names.length, seen = new Set(), chains = [];
    const key = s => s.join(',');
    for (const t of subsets(k, maxOrder)) {
      if (seen.has(key(t))) continue;
      const chain = [{ indices: t, sign: 1 }];
      for (const w of words) {
        const sym = [...new Set([...t, ...w.indices])].filter(i => t.includes(i) !== w.indices.includes(i)).sort((a, b) => a - b);
        chain.push({ indices: sym, sign: w.sign });
      }
      chain.sort((a, b) => a.indices.length - b.indices.length || cmp(a.indices, b.indices));
      const lead = chain.find(c => c.indices.join() === t.join()).sign; // sign relative to t
      for (const c of chain) seen.add(key(c.indices));
      chains.push(chain.map(c => ({ term: labelOf(c.indices, names), order: c.indices.length, sign: c.sign * lead })));
    }
    return chains;
  }

  // Alias matrix (X1'X1)^-1 X1'X2 of the main-effects model (with the intercept row I when asked)
  // against the two-factor interactions; keys "<row>.<pair>". Rounded to 12 digits, as the references.
  function aliasMatrix(design, names, withIntercept) {
    const X1 = design.map(r => [1, ...r]), rows = ['I', ...names], pairs = subsets(names.length, 2).filter(s => s.length === 2), out = {};
    for (const p of pairs) {
      const a = la.lstsq(X1, column(design, p)).coefficients;
      rows.forEach((rn, r) => { if (r > 0 || withIntercept) out[rn + '.' + labelOf(p, names)] = Math.round(a[r] * 1e12) / 1e12 + 0; });
    }
    return out;
  }
  // Number of column subsets (of each size) whose product is constant: the words of the design itself.
  function wordsFromDesign(design) {
    const k = design[0].length, n = design.length, cnt = new Array(k).fill(0);
    if (k > 16) return null;
    for (let mask = 1; mask < 1 << k; mask++) {
      const idx = []; for (let i = 0; i < k; i++) if (mask >> i & 1) idx.push(i);
      if (Math.abs(sum(column(design, idx))) === n) cnt[idx.length - 1]++;
    }
    return cnt;
  }
  function mainEffects(design, y, names) {
    const fit = lm.fit({ response: 'y', terms: names }, { ...colsOf(design, names), y });
    const rows = names.map(n => { const j = fit.names.indexOf(n); if (j < 0 || fit.aliased.some(a => a.term === n)) return { term: n, effect: NaN, se: NaN, t: NaN, p: NaN, aliased: true }; return { term: n, effect: 2 * fit.coefficients[j], se: 2 * fit.se[j], t: fit.t[j], p: fit.pValues[j] }; });
    return { effects: rows, dfResidual: fit.dfResidual, sigma: fit.dfResidual > 0 ? fit.sigma : NaN };   // the residual SD, NaN with no runs left over (as factorialEffects)
  }

  /**
   * Fractional factorial. design (rows of -1/+1) and factors; generators such as ['D=AB', 'E=AC']
   * are optional but, when given, must reproduce the design's columns (refused otherwise).
   * Returns { effects (main-effects model: effect, se, t, p), dfResidual, sigma, wordsOfLength (counted on the design),
   *   resolution, definingRelation (words, from generators), aliasChains (to two-factor interactions),
   *   aliasMatrix (main effects against two-factor interactions, rows I and the factors), partialAliasing }.
   * y is optional: without it only the structure is returned.
   */
  function fractionalFactorial({ design, y, factors, generators, aliasOrder = 2 }) {
    const k = checkDesign(design, y, 'fractionalFactorial'), names = namesFor(k, factors);
    for (const r of design) for (const v of r) if (v !== -1 && v !== 1) bad('fractionalFactorial: levels must be coded -1 and +1');
    const counted = wordsFromDesign(design);
    const out = { aliasMatrix: aliasMatrix(design, names, true), wordsOfLength: counted };
    out.resolution = counted ? counted.findIndex(c => c > 0) + 1 || null : null;
    if (generators) {
      const rel = definingRelation(generators, names);
      for (const g of generators) { // the design must follow its generators
        const [lhs, rest] = String(g).split('='), neg = /^\s*-/.test(rest), r = rest.replace(/^\s*-/, '');
        const idx = (/[*:]/.test(r) ? r.split(/[*:]/) : [...r]).map(s => names.indexOf(s.trim()));
        const li = names.indexOf(lhs.trim()), col = column(design, idx);
        if (design.some((row, i) => row[li] !== (neg ? -col[i] : col[i]))) bad('fractionalFactorial: the design does not follow generator "' + g + '"');
      }
      if (counted && rel.resolution !== out.resolution) bad('fractionalFactorial: generators and design disagree on the resolution');
      out.definingRelation = rel.words;
      out.aliasChains = aliasChains(rel.words, names, aliasOrder);
    }
    out.partialAliasing = Object.values(out.aliasMatrix).some(v => Math.abs(v) > 1e-9 && Math.abs(Math.abs(v) - 1) > 1e-9);
    if (y) Object.assign(out, mainEffects(design, y, names));
    return out;
  }
  /**
   * Plackett-Burman (or any screening design given as columns): main-effects fit and the alias matrix of
   * the main effects against the two-factor interactions (no intercept row). Partial aliasing (entries
   * strictly between -1 and 1, typically +-1/3) is flagged, not hidden.
   */
  function plackettBurman({ design, y, factors }) {
    const k = checkDesign(design, y, 'plackettBurman'), names = namesFor(k, factors);
    const out = { aliasMatrix: aliasMatrix(design, names, false), ...mainEffects(design, y, names) };
    out.partialAliasing = Object.values(out.aliasMatrix).some(v => Math.abs(v) > 1e-9 && Math.abs(Math.abs(v) - 1) > 1e-9);
    return out;
  }

  // ---- Lack of fit and response surfaces ---------------------------------------------------------
  const modelTerms = (names, model) => {
    const k = names.length, t = [...names];
    if (model === 'linear') return t;
    if (model === 'interaction' || model === 'quadratic') for (const s of subsets(k, 2)) if (s.length === 2) t.push(termOf(s, names));
    if (model === 'quadratic') for (const n of names) t.push(n + ':' + n);
    if (!['linear', 'interaction', 'quadratic'].includes(model)) bad('model must be linear, interaction or quadratic');
    return t;
  };
  function pureErrorOf(design, y) {
    const groups = new Map();
    design.forEach((r, i) => { const key = r.join('\u0001'); (groups.get(key) ?? groups.set(key, []).get(key)).push(y[i]); });
    let ss = 0, df = 0;
    // exact replicates give exactly 0; otherwise deviations from the group's first value keep small spreads under large offsets
    for (const g of groups.values()) if (g.length > 1) { df += g.length - 1; if (g.every(v => v === g[0])) continue; const d = g.map(v => v - g[0]), m = sum(d) / d.length; ss += sum(d.map(v => (v - m) ** 2)); }
    return { ss, df, distinct: groups.size };
  }
  // The model has an intercept, so it is refitted on y - y[0] (one rounding): the rounding of the residual SS then
  // follows the spread of y, not its offset (round 2 review: a 1e-14 relative lack of fit was hidden).
  // Before the shift y is divided by c, the power of two at or below max |y| (exact, so F and p are those of the
  // rescaled data): the shift and the sums of squares can then neither overflow (y near 1e308) nor underflow (1e-300).
  // The SS are reported in the units of y (c^2 times), so beyond about 1e154 they overflow to Infinity and below
  // about 1e-162 they round to 0 or subnormals, while F, p and the reason come from the scaled sums.
  function lackOf(terms, cols, design, y0) {
    const top = y0.reduce((m, v) => Math.max(m, Math.abs(v)), 0), c = top > 0 ? 2 ** Math.floor(Math.log2(top)) : 1;
    const ys = y0.map(v => v / c), y = ys.map(v => v - ys[0]), fit = lm.fit({ response: 'y', terms }, { ...cols, y });
    const pe = pureErrorOf(design, y), dfLof = fit.dfResidual - pe.df, unscale = v => v * c * c;
    const base = { pureError: { ss: unscale(pe.ss), df: pe.df }, distinctRuns: pe.distinct };
    if (pe.df < 1 || dfLof < 1) return { ...base, ss: NaN, df: Math.max(dfLof, 0), F: NaN, p: NaN, reason: pe.df < 1 ? 'no-replicates' : 'no-lack-of-fit-df' };
    // rounding of the residual SS on raw y: residual error delta = 8 sqrt(n) eps ||y||, so rss is uncertain by delta^2 + 2 delta sqrt(rss)
    const delta = 8 * Math.sqrt(y.length) * 2 ** -52 * Math.sqrt(sum(y.map(v => v * v))), tol = delta * delta + 2 * delta * Math.sqrt(fit.rss);
    let ss = Math.max(0, fit.rss - pe.ss);
    if (ss <= tol) ss = 0;
    if (pe.ss === 0) return { ...base, ss: unscale(ss), df: dfLof, F: ss > 0 ? Infinity : NaN, p: ss > 0 ? 0 : NaN, reason: 'zero-pure-error' };
    // a pure error in the underflow zone of the scaled sums (spread about 1e-160 of max |y|) can make F overflow to
    // Infinity with no reason code; sfF then gives p = 0, the correct limit (review lm-8)
    const F = (ss / dfLof) / (pe.ss / pe.df);
    return { ...base, ss: unscale(ss), df: dfLof, F, p: sfF(F, dfLof, pe.df) };
  }
  /**
   * Lack of fit of a polynomial model against pure error from replicated settings (identical rows).
   * model: 'linear' | 'interaction' | 'quadratic' (default quadratic). Returns { ss, df, F, p, pureError: {ss, df}, distinctRuns }
   * or the same with NaN and a reason code (no-replicates, no-lack-of-fit-df). Zero pure error (exact replicates) with a
   * lack of fit gives F = Infinity, p = 0 and reason zero-pure-error (no lack of fit then: F and p NaN, same reason).
   */
  function lackOfFit({ design, y, factors, model = 'quadratic' }) {
    const k = checkDesign(design, y, 'lackOfFit'), names = namesFor(k, factors, 'x');
    return lackOf(modelTerms(names, model), colsOf(design, names), design, y);
  }

  /**
   * Response surface by least squares. order 1: first-order model (steepest-ascent direction b/|b|);
   * order 2: full second-order model with the canonical analysis (Box and Draper): B has b_ii on the
   * diagonal and b_ij / 2 off it; stationary point xs = -B^-1 b / 2 (null when B is singular: a ridge);
   * predicted value b0 + b'xs / 2; eigenvalues of B largest first with eigenvectors in columns;
   * nature = maximum | minimum | saddle | ridge; insideDesign says whether xs lies within the runs' range.
   * Coefficient labels: b0, b1, b11, b12 (the factor positions).
   */
  function responseSurface({ design, y, factors, order = 2 }) {
    const k = checkDesign(design, y, 'responseSurface'), names = namesFor(k, factors, 'x');
    if (order !== 1 && order !== 2) bad('responseSurface: order is 1 or 2');
    if (k > 9) bad('responseSurface: at most 9 factors (labels b11 would collide)');
    const terms = modelTerms(names, order === 1 ? 'linear' : 'quadratic'), data = { ...colsOf(design, names), y };
    const fit = lm.fit({ response: 'y', terms }, data);
    const lab = t => 'b' + t.split(':').map(n => names.indexOf(n) + 1).join('');
    const coef = [{ label: 'b0', term: '(Intercept)', j: fit.names.indexOf('(Intercept)') }, ...terms.map(t => ({ label: lab(t), term: t, j: fit.names.indexOf(t) }))]
      .map(c => ({ label: c.label, term: c.term, estimate: fit.coefficients[c.j], se: fit.se[c.j], t: fit.t[c.j], p: fit.pValues[c.j] }));
    const b0 = coef[0].estimate, b = coef.slice(1, k + 1).map(c => c.estimate);
    const out = { coefficients: coef, r2: fit.r2, sigma: fit.sigma, dfResidual: fit.dfResidual, rank: fit.rank, lackOfFit: lackOf(terms, colsOf(design, names), design, y) };
    if (order === 1) {
      const norm = Math.hypot(...b);
      out.steepestAscent = norm > 0 ? b.map(v => v / norm) : null;
      return out;
    }
    const B = Array.from({ length: k }, () => new Array(k).fill(0));
    for (let i = 0; i < k; i++) B[i][i] = coef.find(c => c.label === 'b' + (i + 1) + (i + 1)).estimate;
    for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) B[i][j] = B[j][i] = coef.find(c => c.label === 'b' + (i + 1) + (j + 1)).estimate / 2;
    if (fit.aliased.length) { out.canonical = null; out.reason = 'aliased-terms'; return out; }
    const eg = la.eigSym(B), order2 = [...eg.values.keys()].reverse();
    const values = order2.map(i => eg.values[i]), vectors = Array.from({ length: k }, (_, r) => order2.map(i => eg.vectors[r][i]));
    const big = Math.max(...values.map(Math.abs)), singular = !(big > 0) || values.some(v => Math.abs(v) <= 1e-10 * big);
    let xs = null, ys = NaN, inside = null;
    if (!singular) {
      xs = new Array(k).fill(0);
      for (let c = 0; c < k; c++) { let vb = 0; for (let r = 0; r < k; r++) vb += vectors[r][c] * b[r]; for (let r = 0; r < k; r++) xs[r] -= 0.5 * vb / values[c] * vectors[r][c]; }
      ys = b0 + 0.5 * sum(b.map((v, i) => v * xs[i]));
      inside = xs.every((v, i) => v >= Math.min(...design.map(r => r[i])) && v <= Math.max(...design.map(r => r[i])));
    }
    const nature = singular ? 'ridge' : values.every(v => v < 0) ? 'maximum' : values.every(v => v > 0) ? 'minimum' : 'saddle';
    out.canonical = { B, eigenvalues: values, eigenvectors: vectors, stationary: xs, stationaryValue: ys, nature, insideDesign: inside };
    return out;
  }

  // ---- Optimality criteria of a given design (no search) -----------------------------------------------
  const rowOf = (x, terms, names) => [1, ...terms.map(t => t.split(':').reduce((p, n) => p * x[names.indexOf(n)], 1))];
  const logDetOf = ev => sum(ev.map(Math.log));
  function information(design, terms, names) {
    const X = design.map(r => rowOf(r, terms, names)), p = X[0].length;
    const M = Array.from({ length: p }, (_, i) => Array.from({ length: p }, (_, j) => sum(X.map(r => r[i] * r[j]))));
    const eg = la.eigSym(M), big = Math.max(...eg.values), singular = eg.values.some(v => !(v > 1e-12 * big));
    return { X, p, M, eg, singular };
  }
  /**
   * Criteria of a given design for a polynomial model (model as in lackOfFit, or terms: ['x1', 'x1:x2', ...]).
   * With M = X'X / n and p parameters: logDetXtX, detXtX, dValue = det(M)^(1/p), aValue = trace(M^-1) / p,
   * iValue = mean over the candidate points of n x'(X'X)^-1 x, gEfficiency = p / max of that quantity.
   * candidates default to the design's own distinct points. A singular X'X gives dValue 0 and the
   * others Infinity, with singular: true.
   */
  function designCriteria({ design, candidates, factors, model = 'quadratic', terms }) {
    const k = checkDesign(design, undefined, 'designCriteria'), names = namesFor(k, factors, 'x');
    const cand = candidates ?? [...new Map(design.map(r => [r.join('\u0001'), r])).values()];
    if (!Array.isArray(cand) || !cand.length) bad('designCriteria: candidates are empty');
    checkDesign(cand, undefined, 'designCriteria');
    if (cand[0].length !== k) bad('designCriteria: candidates need the same columns');
    const tl = terms ?? modelTerms(names, model), n = design.length;
    for (const t of tl) for (const v of t.split(':')) if (!names.includes(v)) bad('designCriteria: unknown factor "' + v + '" in term "' + t + '"');
    if (n < tl.length + 1) return { n, p: tl.length + 1, singular: true, logDetXtX: -Infinity, detXtX: 0, dValue: 0, aValue: Infinity, iValue: Infinity, gEfficiency: 0 };
    const { p, eg, singular } = information(design, tl, names);
    const logDet = logDetOf(eg.values.map(v => (v > 0 ? v : Number.MIN_VALUE)));
    if (singular) return { n, p, singular: true, logDetXtX: -Infinity, detXtX: 0, dValue: 0, aValue: Infinity, iValue: Infinity, gEfficiency: 0 };
    const inv = Array.from({ length: p }, (_, i) => Array.from({ length: p }, (_, j) => sum(eg.values.map((v, c) => eg.vectors[i][c] * eg.vectors[j][c] / v))));
    const sv = cand.map(x => { const r = rowOf(x, tl, names); let s = 0; for (let i = 0; i < p; i++) for (let j = 0; j < p; j++) s += r[i] * inv[i][j] * r[j]; return n * s; });
    return { n, p, singular: false, logDetXtX: logDet, detXtX: Math.exp(logDet), dValue: Math.exp(logDet / p) / n,
      aValue: n * sum(inv.map((r, i) => r[i])) / p, iValue: sum(sv) / sv.length, gEfficiency: p / Math.max(...sv) };
  }
  /** Relative D-efficiency of design A against design B for the same model, per run: (det(M_A) / det(M_B))^(1/p) with M = X'X / n (equal to the plain determinant ratio when the run counts are equal). */
  function compareD(a, b) {
    if (a.p !== b.p) bad('compareD: the two designs must use the same model');
    if (a.singular || b.singular) return NaN;
    return Math.exp(((a.logDetXtX - a.p * Math.log(a.n)) - (b.logDetXtX - b.p * Math.log(b.n))) / a.p); // per run: (|M_A| / |M_B|)^(1/p), M = X'X / n
  }

  return { factorialEffects, halfNormal, lenth, curvatureCheck, definingRelation, fractionalFactorial, plackettBurman, lackOfFit, responseSurface, designCriteria, compareD };
}

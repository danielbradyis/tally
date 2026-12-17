// Tally engine, results: rating-based conjoint analysis, part-worths by least squares with effects coding and relative
// importance (catalogue row 3.29, beside Tukey's non-additivity test in multit.mjs).
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the definitions only: Green and Srinivasan (1978) J Consumer Res
// 5:103 and (1990) J Marketing 54:3 (part-worth model fitted by OLS to ratings; relative importance as the range of an
// attribute's part-worths over the sum of ranges); Hair, Black, Babin and Anderson, Multivariate Data Analysis, ch. on
// conjoint (effects coding: part-worths of an attribute sum to zero); Orme (2010) Getting Started with Conjoint Analysis,
// ch. 9 (importances are computed per respondent and then averaged). No code from any package.
//
// conjoint(input, options): input { ratings (one number per profile rating), attributes: { name: level of each rating }
//   (levels are strings or numbers; 2 to 20 levels per attribute, at most 20 attributes), respondent (optional: who gave
//   each rating) }; options level (default 0.95).
//   Levels: numbers in ascending order, otherwise in order of first appearance; the last level of each attribute is coded
//   -1 in every column of that attribute (effects coding), so its part-worth is minus the sum of the others.
//   Pooled model: ratings = intercept (one per respondent when respondent is given) + effects columns; OLS. Part-worths with
//   standard errors (the last level's from 1' V 1 of the attribute's block), t and P on the residual df; importance per
//   attribute = 100 range / sum of ranges of the pooled part-worths.
//   With respondent: also each respondent's own least-squares part-worths and importances (at least as many ratings as
//   parameters; an exact fit is allowed and has no standard errors), and meanImportance, the mean over respondents
//   (Orme 2010); a respondent whose ratings do not vary has importances null (reason ratings_constant) and is left out of
//   the mean.
//   Ratings that do not vary (zerotest.mjs isConstant or ssIsZero) are refused; a pooled residual that is only rounding
//   (rssIsZero) or no residual df gives standard errors, t and P null (seReason). Numeric level codes that differ only by
//   rounding (nearTies) are refused. Work caps: at most 500 respondents (and n / 2); n p^2 at most 2e8 (too_much_work).
import { refuse, plain, isList, fin, sum } from './sbkit.mjs';
import { invert } from './regkit.mjs';
import { isConstant, ssIsZero, rssIsZero, nearTies } from './zerotest.mjs';

const ID = 'conjoint', MAX_N = 100000, MAX_ATTR = 20, MAX_LEVELS = 20, MAX_RESP = 500, MAX_WORK = 2e8;

export function createConjoint({ dist }) {
  function conjoint(input, options = {}) {
    const q0 = plain(input) ? input : {}, o = plain(options) ? options : {};
    const level = o.level === undefined ? 0.95 : o.level;
    if (!(typeof level === 'number' && level > 0.5 && level < 1)) return refuse(ID, 'bad_level');
    if (!isList(q0.ratings)) return refuse(ID, 'ratings_missing');
    const y = Array.from(q0.ratings), n = y.length;
    if (y.some(v => !fin(v) || Math.abs(v) > 1e75)) return refuse(ID, 'values_not_numbers', { column: 'ratings' });
    if (n > MAX_N) return refuse(ID, 'too_many_rows', { max: MAX_N });
    if (!plain(q0.attributes)) return refuse(ID, 'attributes_missing');
    const anames = Object.keys(q0.attributes);
    if (!anames.length) return refuse(ID, 'attributes_missing');
    if (anames.length > MAX_ATTR) return refuse(ID, 'too_many_attributes', { max: MAX_ATTR });
    const attrs = [];
    for (const a of anames) {
      if (a === '__proto__' || a === '' || a.length > 100) return refuse(ID, 'bad_name', { column: 'attributes' });
      const v = q0.attributes[a];
      if (!isList(v)) return refuse(ID, 'values_missing', { column: a });
      const col = Array.from(v);
      if (col.length !== n) return refuse(ID, 'lengths_differ', { column: a });
      const nums = col.every(x => fin(x)), strs = col.every(x => typeof x === 'string' && x.length <= 200);
      if (!nums && !strs) return refuse(ID, 'bad_levels', { column: a });
      if (nums && nearTies(col)) return refuse(ID, 'levels_differ_only_by_rounding', { column: a });
      const levels = nums ? [...new Set(col)].sort((s, t) => s - t) : [...new Set(col)];
      if (levels.length < 2) return refuse(ID, 'attribute_has_one_level', { column: a });
      if (levels.length > MAX_LEVELS) return refuse(ID, 'too_many_levels', { column: a, max: MAX_LEVELS });
      const at = new Map(levels.map((l, i) => [l, i]));
      attrs.push({ name: a, levels, idx: col.map(x => at.get(x)) });
    }
    let resp = null, rlevels = null;
    if (q0.respondent !== undefined) {
      if (!isList(q0.respondent) || q0.respondent.length !== n) return refuse(ID, 'bad_respondent');
      const r = Array.from(q0.respondent);
      if (r.some(x => !(typeof x === 'string' && x.length <= 200) && !(Number.isInteger(x)))) return refuse(ID, 'bad_respondent');
      rlevels = [...new Set(r)];
      const at = new Map(rlevels.map((l, i) => [l, i]));
      resp = r.map(x => at.get(x));
    }
    if (isConstant(y)) return refuse(ID, 'ratings_constant');
    const ym = sum(y) / n; let sst = 0; for (const v of y) sst += (v - ym) ** 2;
    if (ssIsZero(sst, y)) return refuse(ID, 'ratings_constant');
    const k = attrs.reduce((s, a) => s + a.levels.length - 1, 0), R = rlevels ? rlevels.length : 1, p = R + k;
    // work caps (code review, fix round 1): at most 500 respondents and n / 2; n p^2 (forming X'X) at most 2e8
    if (rlevels && (R > MAX_RESP || R > n / 2)) return refuse(ID, 'too_many_respondents', { max: Math.min(MAX_RESP, Math.floor(n / 2)) });
    if (n * p * p > MAX_WORK) return refuse(ID, 'too_much_work', { rows: n, parameters: p });
    // design rows: respondent intercepts (or one intercept), then the effects columns
    const coded = i => { const r = []; for (const a of attrs) { const L = a.levels.length - 1; for (let l = 0; l < L; l++) r.push(a.idx[i] === l ? 1 : a.idx[i] === L ? -1 : 0); } return r; };
    const X = y.map((_, i) => { const r = new Array(R).fill(0); r[resp ? resp[i] : 0] = 1; return [...r, ...coded(i)]; });
    const fit = lsq(X, y);
    if (!fit) return refuse(ID, 'attributes_confounded');
    const df = n - p, resid = y.map((v, i) => v - X[i].reduce((s, x, j) => s + x * fit.coef[j], 0));
    let rss = 0; for (const e of resid) rss += e * e;
    const noSe = df <= 0 ? 'no_residual_df' : rssIsZero(rss, sst) ? 'no_residual_variation' : null;
    const s2 = noSe ? null : rss / df, tq = noSe ? null : dist.tInv(1 - (1 - level) / 2, df);
    const pooled = partWorths(attrs, fit.coef.slice(R), fit.inv, R, s2, tq, df, dist);
    const out = { ok: true, analysis: ID, n, parameters: p, residualDf: df, attributes: attrs.map(a => a.name),
      intercepts: rlevels ? rlevels.map((r, i) => ({ respondent: r, estimate: fit.coef[i] })) : [{ respondent: null, estimate: fit.coef[0] }],
      partWorths: pooled.table, importance: pooled.importance, rSquared: 1 - rss / sst, sigma: s2 === null ? null : Math.sqrt(s2), seReason: noSe };
    if (rlevels) {
      const per = [], kept = [], byResp = Array.from({ length: R }, () => []);
      for (let i = 0; i < n; i++) byResp[resp[i]].push(i);   // rows grouped once
      for (let r = 0; r < R; r++) {
        const rows = byResp[r];
        const yr = rows.map(i => y[i]);
        const base = { respondent: rlevels[r], n: rows.length };
        const mr = sum(yr) / yr.length; let ssr = 0; for (const v of yr) ssr += (v - mr) ** 2;
        if (isConstant(yr) || ssIsZero(ssr, yr)) { per.push({ ...base, partWorths: null, importance: null, reason: 'ratings_constant' }); continue; }
        if (rows.length < k + 1) { per.push({ ...base, partWorths: null, importance: null, reason: 'too_few_ratings' }); continue; }
        const fr = lsq(rows.map(i => [1, ...coded(i)]), yr);
        if (!fr) { per.push({ ...base, partWorths: null, importance: null, reason: 'attributes_confounded' }); continue; }
        const pw = partWorths(attrs, fr.coef.slice(1), null, 1, null, null, 0, dist);
        per.push({ ...base, intercept: fr.coef[0], partWorths: pw.table.map(t => ({ attribute: t.attribute, level: t.level, estimate: t.estimate })), importance: pw.importance });
        kept.push(pw.importance);
      }
      out.respondents = per;
      out.meanImportance = kept.length ? attrs.map((a, j) => ({ attribute: a.name, importance: sum(kept.map(im => im[j].importance)) / kept.length })) : null;
      out.respondentsInMean = kept.length;
    }
    return out;
  }
  return { conjoint };
}

// part-worths of every level from the effects coefficients b (attribute blocks in order); V = s2 x inv when given
function partWorths(attrs, b, inv, off, s2, tq, df, dist) {
  const table = [], ranges = [];
  let at = 0;
  for (const a of attrs) {
    const L = a.levels.length - 1, blk = b.slice(at, at + L), w = [...blk, -sum(blk)];
    w.forEach((est, l) => {
      let se = null;
      if (inv && s2 !== null) {
        // var of a single coefficient, or of minus the sum of the block (1' V 1)
        let v = 0;
        if (l < L) v = inv[off + at + l][off + at + l];
        else for (let r = 0; r < L; r++) for (let c = 0; c < L; c++) v += inv[off + at + r][off + at + c];
        se = Math.sqrt(Math.max(0, v * s2));
      }
      const t = se !== null && se > 0 ? est / se : null;
      table.push({ attribute: a.name, level: a.levels[l], estimate: est, se, t, p: t === null ? null : dist.tTwoSided(t, df),
        interval: se === null ? null : [est - tq * se, est + tq * se] });
    });
    ranges.push(Math.max(...w) - Math.min(...w));
    at += L;
  }
  const tot = sum(ranges);
  return { table, importance: attrs.map((a, j) => ({ attribute: a.name, range: ranges[j], importance: tot > 0 ? 100 * ranges[j] / tot : null })) };
}
// least squares by the normal equations with one refinement step -> { coef, inv } or null when X'X is singular
function lsq(X, y) {
  const n = X.length, p = X[0].length;
  if (n < p) return null;
  const A = Array.from({ length: p }, () => new Array(p).fill(0)), b = new Array(p).fill(0);
  for (let i = 0; i < n; i++) { const r = X[i]; for (let a = 0; a < p; a++) { b[a] += r[a] * y[i]; for (let c = 0; c < p; c++) A[a][c] += r[a] * r[c]; } }
  const inv = invert(A, 1e-11);
  if (!inv) return null;
  const coef = inv.map(r => r.reduce((s, v, j) => s + v * b[j], 0));
  const res0 = A.map((r, a) => b[a] - r.reduce((s, v, j) => s + v * coef[j], 0));
  for (let a = 0; a < p; a++) coef[a] += inv[a].reduce((s, v, j) => s + v * res0[j], 0);
  return { coef, inv };
}

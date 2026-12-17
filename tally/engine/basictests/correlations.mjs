// Tally engine, basictests: 8.34 comparing two Pearson correlations. MIT, Copyright (c) 2026 Daniel Brady.
// Sources and choices: tally/docs/jobs/block-basictests/NOTES.md.
//   independent groups:           { r1, n1, r2, n2 }  or raw  { x1, y1, x2, y2 } (holders1, holders2 optional)
//   dependent, overlapping (one variable shared, same subjects): r12 = r(j,k) against r13 = r(j,h), with r23 = r(k,h):
//                                 { r12, r13, r23, n } or raw { j, k, h } (holders optional)
//   dependent, nonoverlapping (no variable shared, same subjects): r12 = r(j,k) against r34 = r(h,m), with the cross
//   correlations r13 = r(j,h), r14 = r(j,m), r23 = r(k,h), r24 = r(k,m):
//                                 { r12, r34, r13, r14, r23, r24, n } or raw { j, k, h, m } (holders optional)
//   An input holding r34, r14, r24 or m is always the nonoverlapping case (it also holds r12, r13, r23, n or j, k, h).
// Raw data: rows with a blank in any column of the pair (or triple) are dropped and counted (nMissing).
import { nonOverlapping, positiveDefinite } from './nonoverlapping.mjs';
import { TOO_SMALL, subnormal, sizeReason, resultOk, optionsOf, TOO_LARGE, fin, refuse, readOptions, pOf, mean, allEqual } from './core.mjs';

const isList = a => Array.isArray(a) || ArrayBuffer.isView(a);
const blank = v => v === null || v === undefined || v === '';
const has = (o, k) => o[k] !== undefined;

function pearson(a, b) {
  // deviations divided by the largest of each column first (r has no scale): no underflow near 1e-160, no overflow
  const ma = mean(a), mb = mean(b);
  if (!fin(ma) || !fin(mb)) return TOO_LARGE;
  let Ma = 0, Mb = 0;
  for (let i = 0; i < a.length; i++) { Ma = Math.max(Ma, Math.abs(a[i] - ma)); Mb = Math.max(Mb, Math.abs(b[i] - mb)); }
  // kept from review round 1: refused when the unscaled squares overflow (values near 1e154 and above)
  if (!fin(Ma * Ma) || !fin(Mb * Mb)) return TOO_LARGE;
  // a constant column has no correlation (R: NA, the standard deviation is zero); its rounded mean can differ from it
  if (Ma === 0 || Mb === 0 || allEqual(a) || allEqual(b)) return NaN;
  let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < a.length; i++) { const da = (a[i] - ma) / Ma, db = (b[i] - mb) / Mb; sab += da * db; saa += da * da; sbb += db * db; }
  return sab / Math.sqrt(saa * sbb);
}
// columns of equal length -> { cols, nMissing, holders } or { reason }; listwise deletion of blank rows
function readColumns(cols, holders) {
  if (!cols.every(isList)) return { reason: 'not_a_list' };
  const len = cols[0].length;
  if (cols.some(c => c.length !== len)) return { reason: 'columns_differ_in_length' };
  if (holders !== undefined && holders !== null && (!isList(holders) || holders.length !== len)) return { reason: 'holders_length_differs' };
  const out = cols.map(() => []), h = [];
  let nMissing = 0;
  for (let i = 0; i < len; i++) {
    const row = cols.map(c => c[i]);
    if (row.some(blank)) { nMissing++; continue; }
    if (!row.every(fin)) return { reason: 'not_a_number' };
    if (row.some(subnormal)) return { reason: TOO_SMALL };
    row.forEach((v, k) => out[k].push(v));
    if (holders) h.push(holders[i]);
  }
  if (holders && new Set(h).size !== h.length) return { reason: 'repeated_units' };
  return { cols: out, nMissing, holders: holders ? h : null };
}
const nOk = n => Number.isInteger(n) && n >= 4;
const rOk = r => fin(r) && Math.abs(r) < 1;

export function createCorrelations(B) {
  // Fisher interval for one correlation at two-sided level lev
  const fisherCI = (r, n, zc) => [Math.tanh(Math.atanh(r) - zc / Math.sqrt(n - 3)), Math.tanh(Math.atanh(r) + zc / Math.sqrt(n - 3))];

  function compareCorrelations(input, options = {}) {
    const test = 'compare_correlations';
    options = optionsOf(options);
    const o = readOptions(options); if (o.reason) return refuse(test, o.reason);
    if (!input || typeof input !== 'object') return refuse(test, 'no_input');
    const { alternative, level } = o, alpha = 1 - level;
    // z for the interval: two-sided level, or 1 - 2 alpha for a one-sided bound (the other end is the -2 or 2 limit)
    const zc = B.norm_quantile(1 - (alternative === 'two-sided' ? alpha / 2 : alpha));
    // a one-sided level below 0.5 gives a negative z: the bound then lies on the other side of the estimate (Zou 2007)
    const sg = zc < 0 ? -1 : 1;
    const bound = (lo, hi) => [alternative === 'less' ? -2 : lo, alternative === 'greater' ? 2 : hi];
    const finish = (z, extra) => {
      const out = { ok: true, test, alternative, level, ...extra, statistic: z, p: pOf(alternative, B.norm_cdf(z), B.norm_sf(z)) };
      return resultOk([z, out.p, out.difference], out.ci, alternative, -2, 2) ? out : refuse(test, TOO_LARGE);
    };

    let r1, n1, r2, n2, r12, r13, r23, r34, r14, r24, n, nMissing;
    const nonKeys = ['r12', 'r34', 'r13', 'r14', 'r23', 'r24', 'n'];
    const kind = ['m', 'r34', 'r14', 'r24'].some(k => has(input, k))
      ? (['j', 'k', 'h', 'm'].every(k => has(input, k)) || nonKeys.every(k => has(input, k)) ? 'dependent_nonoverlapping' : null)
      : ['x1', 'y1', 'x2', 'y2'].every(k => has(input, k)) || ['r1', 'n1', 'r2', 'n2'].every(k => has(input, k)) ? 'independent'
      : ['j', 'k', 'h'].every(k => has(input, k)) || ['r12', 'r13', 'r23', 'n'].every(k => has(input, k)) ? 'dependent_overlapping' : null;
    if (!kind) return refuse(test, 'input_not_recognised');
    if (kind === 'independent' && has(input, 'x1')) {
      const g1 = readColumns([input.x1, input.y1], input.holders1); if (g1.reason) return refuse(test, g1.reason, { group: 1 });
      const g2 = readColumns([input.x2, input.y2], input.holders2); if (g2.reason) return refuse(test, g2.reason, { group: 2 });
      if (g1.holders && g2.holders && g2.holders.some(id => new Set(g1.holders).has(id))) return refuse(test, 'same_unit_in_both_groups');
      n1 = g1.cols[0].length; n2 = g2.cols[0].length; nMissing = [g1.nMissing, g2.nMissing];
      if (!nOk(n1) || !nOk(n2)) return refuse(test, 'too_few_pairs', { n1, n2, needs: 4 });
      r1 = pearson(...g1.cols); r2 = pearson(...g2.cols);
      if (r1 === TOO_LARGE || r2 === TOO_LARGE) return refuse(test, TOO_LARGE);
      if (!fin(r1) || !fin(r2)) return refuse(test, 'no_spread');
    } else if (kind === 'independent') {
      ({ r1, n1, r2, n2 } = input);
      if (![n1, n2].every(v => typeof v === 'number' && Number.isFinite(v))) return refuse(test, 'bad_n');
      if (!nOk(n1) || !nOk(n2)) return refuse(test, 'too_few_pairs', { n1, n2, needs: 4 });
      if (![r1, r2].every(fin)) return refuse(test, 'not_a_number');
    } else if (kind === 'dependent_nonoverlapping' && has(input, 'j')) {
      const g = readColumns([input.j, input.k, input.h, input.m], input.holders); if (g.reason) return refuse(test, g.reason);
      n = g.cols[0].length; nMissing = g.nMissing;
      if (!nOk(n)) return refuse(test, 'too_few_pairs', { n, needs: 4 });
      const [j, k, h, m] = g.cols;
      [r12, r34, r13, r14, r23, r24] = [[j, k], [h, m], [j, h], [j, m], [k, h], [k, m]].map(([a, b]) => pearson(a, b));
      if ([r12, r34, r13, r14, r23, r24].includes(TOO_LARGE)) return refuse(test, TOO_LARGE);
      if (![r12, r34, r13, r14, r23, r24].every(fin)) return refuse(test, 'no_spread');
    } else if (kind === 'dependent_nonoverlapping') {
      ({ r12, r34, r13, r14, r23, r24, n } = input);
      if (!(typeof n === 'number' && Number.isFinite(n))) return refuse(test, 'bad_n');
      if (!nOk(n)) return refuse(test, 'too_few_pairs', { n, needs: 4 });
      if (![r12, r34, r13, r14, r23, r24].every(fin)) return refuse(test, 'not_a_number');
    } else if (has(input, 'j')) {
      const g = readColumns([input.j, input.k, input.h], input.holders); if (g.reason) return refuse(test, g.reason);
      n = g.cols[0].length; nMissing = g.nMissing;
      if (!nOk(n)) return refuse(test, 'too_few_pairs', { n, needs: 4 });
      const [j, k, h] = g.cols;
      r12 = pearson(j, k); r13 = pearson(j, h); r23 = pearson(k, h);
      if ([r12, r13, r23].includes(TOO_LARGE)) return refuse(test, TOO_LARGE);
      if (![r12, r13, r23].every(fin)) return refuse(test, 'no_spread');
    } else {
      ({ r12, r13, r23, n } = input);
      if (!(typeof n === 'number' && Number.isFinite(n))) return refuse(test, 'bad_n');
      if (!nOk(n)) return refuse(test, 'too_few_pairs', { n, needs: 4 });
      if (![r12, r13, r23].every(fin)) return refuse(test, 'not_a_number');
    }

    if (kind === 'independent') {
      if (!rOk(r1) || !rOk(r2)) return refuse(test, 'correlation_not_inside_minus_1_to_1');
      const z = (Math.atanh(r1) - Math.atanh(r2)) / Math.sqrt(1 / (n1 - 3) + 1 / (n2 - 3));
      const [l1, u1] = fisherCI(r1, n1, zc), [l2, u2] = fisherCI(r2, n2, zc), d = r1 - r2;
      const ci = bound(d - sg * Math.sqrt((r1 - l1) ** 2 + (u2 - r2) ** 2), d + sg * Math.sqrt((u1 - r1) ** 2 + (r2 - l2) ** 2));
      return finish(z, { kind, method: 'fisher_z', ciMethod: 'zou_2007', r1, n1, r2, n2, ...(nMissing ? { nMissing } : {}), difference: d, ci,
        warnings: ['fisher_z_assumes_bivariate_normal_data'] });
    }
    if (kind === 'dependent_nonoverlapping') {
      const rs = { r12, r34, r13, r14, r23, r24 };
      if (!Object.values(rs).every(rOk)) return refuse(test, 'correlation_not_inside_minus_1_to_1');
      const M = [[1, r12, r13, r14], [r12, 1, r23, r24], [r13, r23, 1, r34], [r14, r24, r34, 1]];
      if (!positiveDefinite(M)) return refuse(test, 'correlations_impossible_together');
      const pz = z => pOf(alternative, B.norm_cdf(z), B.norm_sf(z));
      const q = nonOverlapping(rs, n, zc, pz, fisherCI, bound);
      if (![...Object.values(q.tests).flatMap(t => [t.statistic, t.p]), q.covarianceZ, q.correlationR].every(fin)) return refuse(test, TOO_LARGE);
      return finish(q.z, { kind, method: 'steiger_1980_pooled', ciMethod: 'zou_2007', ...rs, n, ...(nMissing ? { nMissing } : {}),
        difference: q.difference, ci: q.ci, covarianceZ: q.covarianceZ, correlationR: q.correlationR, tests: q.tests,
        warnings: ['fisher_z_assumes_multivariate_normal_data'] });
    }
    if (!rOk(r12) || !rOk(r13) || !rOk(r23)) return refuse(test, 'correlation_not_inside_minus_1_to_1');
    const det = 1 - r12 * r12 - r13 * r13 - r23 * r23 + 2 * r12 * r13 * r23;
    if (!(det > 0)) return refuse(test, 'correlations_impossible_together', { determinant: det });
    // Steiger (1980) eq. 14: pooled rbar in the covariance of the two Fisher z values
    const rb = (r12 + r13) / 2, rb2 = rb * rb;
    const psi = r23 * (1 - 2 * rb2) - 0.5 * rb2 * (1 - 2 * rb2 - r23 * r23), cbar = psi / ((1 - rb2) * (1 - rb2));
    const z = (Math.atanh(r12) - Math.atanh(r13)) * Math.sqrt(n - 3) / Math.sqrt(2 - 2 * cbar);
    // Zou (2007): correlation between r12 and r13, unpooled
    const c = ((r23 - 0.5 * r12 * r13) * (1 - r12 * r12 - r13 * r13 - r23 * r23) + r23 ** 3) / ((1 - r12 * r12) * (1 - r13 * r13));
    const [l1, u1] = fisherCI(r12, n, zc), [l2, u2] = fisherCI(r13, n, zc), d = r12 - r13;
    const ci = bound(d - sg * Math.sqrt(Math.max(0, (r12 - l1) ** 2 + (u2 - r13) ** 2 - 2 * c * (r12 - l1) * (u2 - r13))),
      d + sg * Math.sqrt(Math.max(0, (u1 - r12) ** 2 + (r13 - l2) ** 2 - 2 * c * (u1 - r12) * (r13 - l2))));
    return finish(z, { kind, method: 'steiger_1980_pooled', ciMethod: 'zou_2007', r12, r13, r23, n, ...(nMissing ? { nMissing } : {}),
      difference: d, ci, covarianceZ: cbar, correlationR: c, warnings: ['fisher_z_assumes_multivariate_normal_data'] });
  }
  return { compareCorrelations };
}

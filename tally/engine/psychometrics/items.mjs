// Item analysis, catalogue 15.9. MIT, Copyright (c) 2026 Daniel Brady.
// Written from the published mathematics (Crocker and Algina 1986, Introduction to Classical and Modern Test Theory,
// chapter 14; Henrysson 1963, Psychometrika 28:211; Kelley 1939, J Educ Psychol 30:17), on the rows with every item
// answered, after reverse keying:
//   item-total:        Pearson r of the item with the total of all items
//   item-rest:         Pearson r of the item with the total of the other items (the corrected item-total
//                      correlation; for a right-or-wrong item the point-biserial). This is the discrimination to read.
//   alpha if deleted:  Cronbach's alpha of the other items
//   difficulty:        (item mean - scale minimum)/(scale maximum - scale minimum); for 0/1 items the share right
//   discrimination index D: (item mean in the upper group - item mean in the lower group)/(scale maximum - minimum);
//                      groups are the top and bottom share (27% by default, Kelley 1939) by total score. Tie rule:
//                      round(share * n) respondents (never more than half of them) are wanted in each group, and
//                      everyone tied with the last one in is included (totals within a billionth of the largest
//                      count as tied), so the result does not depend on the order of the rows nor of the items.
// Refusals { ok: false, analysis, reason }: those of common.mjs readTable, and bad_group_share,
// too_few_complete_rows, no_variation, numbers_out_of_range. Nothing here throws or returns NaN or Infinity.
import { refuse, readTable, completeRows, covariance, allFinite } from './common.mjs';

const CONVENTIONS = Object.freeze({
  discrimination: 'read the item-rest correlation: the item-total correlation is inflated because the total contains the item',
  difficulty: 'share of the answer scale reached on average: 0 nobody scores, 1 everybody scores the maximum; for right-or-wrong items the share answering right',
  groups: 'upper and lower groups by total score; round(share x n) wanted in each (at most half the respondents), everyone tied with the last one in is included',
  scale: 'when no answer scale is stated and every answer is 0 or 1, the scale 0 to 1 is assumed and marked as assumed',
  missing: 'complete rows only: a respondent with any unanswered item is left out and counted in rowsDropped',
  units: 'one row per respondent; several rows for one respondent are refused',
});

export function createItems() {
  function analyse(rows, options = {}) {
    const A = 'item_analysis';
    const t = readTable(rows, options);
    if (t.error) return refuse(A, t.error, t.extra);
    const share = options.groupShare === undefined ? 0.27 : options.groupShare;
    if (!(typeof share === 'number' && share > 0 && share <= 0.5)) return refuse(A, 'bad_group_share');
    const k = t.k, c = completeRows(t.x), n = c.length;
    if (n < 3) return refuse(A, 'too_few_complete_rows', { rowsGiven: t.x.length, complete: n });
    const { S, mean, unit, constant, dev } = covariance(c);
    const trace = S.reduce((s, row, i) => s + row[i], 0);
    // deviations from the item means, in the common unit: every total below is a total of deviations, so a large
    // constant in one item cannot wear away the digits of the others
    const centred = dev.map(row => row.reduce((s, v) => s + v, 0));
    const total = centred.reduce((s, v) => s + v * v, 0) / (n - 1);
    if (!Number.isFinite(total) || !Number.isFinite(trace)) return refuse(A, 'numbers_out_of_range');
    if (!(total > 1e-14 * trace)) return refuse(A, 'no_variation');
    const warnings = [];
    // the answer scale: as stated, or 0 to 1 when every answer is 0 or 1
    let lo = null, hi = null, assumed = false;
    if (options.scaleMin !== undefined) { lo = options.scaleMin; hi = options.scaleMax; }
    else if (c.every(row => row.every(v => v === 0 || v === 1))) { lo = 0; hi = 1; assumed = true; }
    else warnings.push('difficulty_needs_the_answer_scale');
    // upper and lower groups by total score; totals closer than a billionth of the largest are tied, so totals that
    // differ only by the rounding of their additions (0.1 + 0.2 + 0.3 against 0.3 + 0.2 + 0.1) stay together
    const rawTotals = c.map(row => row.reduce((s, v) => s + v, 0));
    if (!rawTotals.every(Number.isFinite)) return refuse(A, 'numbers_out_of_range');
    const wanted = Math.max(1, Math.min(Math.floor(share * n + 0.5), Math.floor(n / 2)));
    const order = centred.map((_, i) => i).sort((a, b) => centred[a] - centred[b]);
    const lowerAt = order[wanted - 1], upperAt = order[n - wanted];
    const tol = 1e-9 * centred.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    const overlap = !(centred[upperAt] - centred[lowerAt] > tol);
    if (overlap) warnings.push('upper_and_lower_groups_overlap');
    let upperN = 0, lowerN = 0;
    const up = new Array(k).fill(0), low = new Array(k).fill(0);
    c.forEach((row, i) => {
      if (centred[i] >= centred[upperAt] - tol) { upperN++; for (let j = 0; j < k; j++) up[j] += row[j] / n; }
      if (centred[i] <= centred[lowerAt] + tol) { lowerN++; for (let j = 0; j < k; j++) low[j] += row[j] / n; }
    });
    if (upperN > 2 * wanted || lowerN > 2 * wanted) warnings.push('group_much_larger_than_wanted_because_of_ties');
    const sdSum = S.reduce((s, row, i) => s + Math.sqrt(row[i]), 0);
    const items = S.map((row, j) => {
      // the item against the total of the other items, straight from the deviations
      let v = 0, restVar = 0, withRest = 0, withTotal = 0;
      for (let i = 0; i < n; i++) {
        const d = dev[i][j];
        let rest = 0; // added up item by item: taking d from the total would lose the small items beside a large one
        for (let l = 0; l < k; l++) if (l !== j) rest += dev[i][l];
        v += d * d; restVar += rest * rest; withRest += d * rest; withTotal += d * (rest + d);
      }
      v /= n - 1; restVar /= n - 1; withRest /= n - 1; withTotal /= n - 1;
      const othersSd = sdSum - Math.sqrt(S[j][j]);
      const restVaries = restVar > 1e-20 * othersSd * othersSd; // the other items do not cancel each other out exactly
      const upperMean = constant[j] ? mean[j] : up[j] * (n / upperN), lowerMean = constant[j] ? mean[j] : low[j] * (n / lowerN);
      return {
        index: j, mean: mean[j], sd: constant[j] ? 0 : Math.sqrt(v) * unit,
        itemTotal: constant[j] ? null : withTotal / Math.sqrt(v * total),
        itemRest: !constant[j] && restVaries ? withRest / Math.sqrt(v * restVar) : null,
        alphaIfDeleted: k > 2 && restVaries ? (k - 1) / (k - 2) * (1 - (trace - S[j][j]) / restVar) : null,
        difficulty: lo === null ? null : (mean[j] - lo) / (hi - lo),
        discriminationIndex: lo === null || overlap ? null : (upperMean - lowerMean) / (hi - lo),
        upperMean, lowerMean,
      };
    });
    if (items.some(it => it.itemTotal === null)) warnings.push('item_without_variation');
    const negativeItems = items.filter(it => it.itemRest !== null && it.itemRest < -1e-12).map(it => it.index);
    if (negativeItems.length > 0) warnings.push('negative_item_rest_correlation_check_reverse_keys');
    const out = { ok: true, analysis: A, n, k, units: t.units === null ? null : n, rowsGiven: t.x.length, rowsDropped: t.x.length - n, reversed: t.reversed,
      alpha: k / (k - 1) * (1 - trace / total), scale: lo === null ? null : { min: lo, max: hi, assumed },
      groups: { share, wanted, upperN, lowerN, upperCut: rawTotals[upperAt], lowerCut: rawTotals[lowerAt] }, items, negativeItems, conventions: CONVENTIONS, warnings };
    return allFinite(out) ? out : refuse(A, 'numbers_out_of_range');
  }
  return Object.freeze({ analyse });
}

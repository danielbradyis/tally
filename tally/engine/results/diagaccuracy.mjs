// Tally engine, results: diagnostic accuracy from a 2 x 2 table and the inconclusive range of a score (catalogue row
// 13.12; statistics batch 23, 9 Dec 2026). The ROC curve, AUC with DeLong's SE and the cut-off table are engine id roc
// (assoc.mjs); two correlated or independent AUCs by DeLong, partial AUC and precision-recall are roccompare.mjs.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, formulas only, from Wilson (1927) JASA 22:209 (score interval),
// Clopper and Pearson (1934) Biometrika 26:404 (exact interval), Simel, Samsa and Matchar (1991) J Clin Epidemiol 44:763
// (likelihood ratios, log method), Woolf (1955) / Glas et al. (2003) J Clin Epidemiol 56:1129 (diagnostic odds ratio),
// Mercaldo, Lau and Zhou (2007) Stat Med 26:2170 (predictive values at a stated prevalence, logit interval) and Greiner,
// Sohr and Gobel (1995) J Immunol Methods 185:123 (two-graph ROC: the intermediate range).
//
// diagnosticAccuracy({ tp, fp, fn, tn }, { interval, level, prevalence })
//   Counts are whole numbers >= 0 (at least one with and one without the condition). interval 'wilson' (default) or
//   'exact' (Clopper-Pearson) for sensitivity tp / (tp + fn), specificity tn / (tn + fp), PPV tp / (tp + fp), NPV
//   tn / (tn + fn) and accuracy; Youden's J = Se + Sp - 1 (no interval). LR+ = Se / (1 - Sp), LR- = (1 - Se) / Sp with the
//   log-method interval (SE of log LR+ = sqrt(1/tp - 1/(tp + fn) + 1/fp - 1/(fp + tn))); diagnostic odds ratio tp tn /
//   (fp fn) with Woolf's interval (SE sqrt(1/tp + 1/fp + 1/fn + 1/tn)). A ratio with a zero cell has no interval
//   (reason zero_cell; its estimate null when it is not finite). PPV and NPV above are at the table's own prevalence
//   (right only when the table is a random sample of the population, not a case-control sample). prevalence (0 < p < 1):
//   predictive values at that prevalence by Bayes' theorem, PPV = Se p / (Se p + (1 - Sp)(1 - p)), with the logit
//   interval of Mercaldo et al.: logit PPV = logit p + log Se - log(1 - Sp), var = (1 - Se) / (Se n1) + Sp / ((1 - Sp)
//   n0); NPV likewise (var = (1 - Sp) / (Sp n0) + Se / ((1 - Se) n1)); n1 = tp + fn, n0 = tn + fp; a zero in Se, 1 - Se,
//   Sp or 1 - Sp: no interval for PPV or NPV (reason zero_cell), at any level and either interval choice; a predictive
//   value whose Bayes denominator is zero (PPV when Se = 0 and Sp = 1, NPV when Sp = 0 and Se = 1) is null (not_defined).
//   Refusals { ok: false, analysis: 'diagnostic_accuracy', reason }: counts_missing, bad_count (cell), no_condition (tp +
//   fn = 0), no_non_condition (tn + fp = 0), bad_interval, bad_level, bad_prevalence, too_large (a count above 1e12).
//
// inconclusiveRange({ score, outcome }, { positive, direction, validity })
//   Two-graph ROC: a unit tests positive when score >= t ('lower': score <= t). Se(t) and Sp(t) over every threshold t in
//   the observed scores (and beyond them). Lower limit L = the largest threshold with Se(t) >= validity (default 0.95);
//   upper limit U = the smallest with Sp(t) >= validity. When L < U the scores from L up to (not including) U are
//   inconclusive: below L the test rules the condition out with Se >= validity, from U up it rules it in with Sp >=
//   validity ('lower': mirrored). Returned: L, U, the counts with and without the condition below, inside and above, the
//   share inconclusive, and Se and Sp among the units outside the range. When L >= U one threshold reaches both:
//   inconclusive is empty (overlap false). Both limits are chosen from the data: information, not a validated cut-off.
//   Refusals { ok: false, analysis: 'inconclusive_range', reason }: input_missing, lengths_differ, missing_values (row),
//   values_not_numbers (row), positive_needed, outcome_not_two_levels, one_outcome_only, bad_direction, bad_validity
//   (0.5 < v < 1), too_large (more than 1e6 rows), values_too_large.
// Bad input gives { ok: false, analysis, reason }; nothing here throws.

const DA = 'diagnostic_accuracy', IR = 'inconclusive_range';
const refuse = (analysis, reason, extra = {}) => ({ ok: false, analysis, reason, ...extra });
const plain = v => v !== null && typeof v === 'object' && !Array.isArray(v) && !ArrayBuffer.isView(v);
const isList = v => Array.isArray(v) || ArrayBuffer.isView(v);
const fin = v => typeof v === 'number' && Number.isFinite(v);

export function createDiagAccuracy({ dist, boost }) {
  function diagnosticAccuracy(input, options = {}) {
    const q = plain(input) ? input : null, o = plain(options) ? options : {};
    if (!q) return refuse(DA, 'counts_missing');
    const cell = {};
    for (const k of ['tp', 'fp', 'fn', 'tn']) {
      const v = q[k];
      if (v === undefined || v === null) return refuse(DA, 'counts_missing', { cell: k });
      if (!(Number.isInteger(v) && v >= 0)) return refuse(DA, 'bad_count', { cell: k });
      if (v > 1e12) return refuse(DA, 'too_large', { cell: k });
      cell[k] = v;
    }
    const interval = o.interval ?? 'wilson';
    if (interval !== 'wilson' && interval !== 'exact') return refuse(DA, 'bad_interval');
    const level = o.level ?? 0.95;
    if (!(fin(level) && level > 0.5 && level < 1)) return refuse(DA, 'bad_level');
    const prev = o.prevalence;
    if (prev !== undefined && !(fin(prev) && prev > 0 && prev < 1)) return refuse(DA, 'bad_prevalence');
    const { tp, fp, fn, tn } = cell, n1 = tp + fn, n0 = tn + fp, N = n1 + n0;
    if (n1 === 0) return refuse(DA, 'no_condition');
    if (n0 === 0) return refuse(DA, 'no_non_condition');
    const z = -dist.normInv((1 - level) / 2), a = (1 - level) / 2;
    const share = (k, n) => {
      if (n === 0) return { estimate: null, interval: null, count: k, of: n, reason: 'no_units' };
      const p = k / n;
      let ci;
      if (interval === 'wilson') { const d = 1 + z * z / n, c = (p + z * z / (2 * n)) / d, h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d; ci = [Math.max(0, c - h), Math.min(1, c + h)]; }
      else ci = [k === 0 ? 0 : boost.beta_quantile(a, k, n - k + 1), k === n ? 1 : boost.beta_quantile(1 - a, k + 1, n - k)];
      return { estimate: p, interval: ci, count: k, of: n };
    };
    const logRatio = (est, se2, zero) => (zero ? { estimate: Number.isFinite(est) ? est : null, interval: null, reason: 'zero_cell' }
      : { estimate: est, interval: [Math.exp(Math.log(est) - z * Math.sqrt(se2)), Math.exp(Math.log(est) + z * Math.sqrt(se2))], seLog: Math.sqrt(se2) });
    const se = tp / n1, sp = tn / n0;
    const out = { ok: true, analysis: DA, table: { tp, fp, fn, tn }, n: N, level, interval,
      sensitivity: share(tp, n1), specificity: share(tn, n0), ppv: share(tp, tp + fp), npv: share(tn, tn + fn), accuracy: share(tp + tn, N),
      prevalenceInTable: n1 / N, youdenJ: se + sp - 1,
      lrPositive: logRatio(se / (1 - sp), 1 / tp - 1 / n1 + 1 / fp - 1 / n0, tp === 0 || fp === 0),
      lrNegative: logRatio((1 - se) / sp, 1 / fn - 1 / n1 + 1 / tn - 1 / n0, fn === 0 || tn === 0),
      diagnosticOddsRatio: logRatio(tp * tn / (fp * fn), 1 / tp + 1 / fp + 1 / fn + 1 / tn, tp === 0 || fp === 0 || fn === 0 || tn === 0),
      warnings: [] };
    if (prev !== undefined) {
      const lg = p => Math.log(p / (1 - p)), ex = x => 1 / (1 + Math.exp(-x));
      // An interval only when Se, 1 - Se, Sp and 1 - Sp are all above zero (a zero leaves a source of uncertainty out of
      // the logit variance or makes it infinite). Estimate by Bayes; null when both denominator terms are zero.
      const full = se > 0 && se < 1 && sp > 0 && sp < 1;
      const pv = (a1, a0, lgt, v) => {
        if (a1 === 0 && a0 === 0) return { estimate: null, interval: null, reason: 'not_defined' };
        if (!full) return { estimate: a1 === 0 ? 0 : a0 === 0 ? 1 : a1 / (a1 + a0), interval: null, reason: 'zero_cell' };
        return { estimate: ex(lgt), interval: [ex(lgt - z * Math.sqrt(v)), ex(lgt + z * Math.sqrt(v))] };
      };
      out.atPrevalence = { prevalence: prev,
        ppv: pv(se * prev, (1 - sp) * (1 - prev), full ? lg(prev) + Math.log(se) - Math.log(1 - sp) : 0, full ? (1 - se) / (se * n1) + sp / ((1 - sp) * n0) : 0),
        npv: pv(sp * (1 - prev), (1 - se) * prev, full ? -lg(prev) + Math.log(sp) - Math.log(1 - se) : 0, full ? (1 - sp) / (sp * n0) + se / ((1 - se) * n1) : 0),
        method: 'Mercaldo, Lau and Zhou (2007) logit interval' };
    } else out.warnings.push('predictive_values_at_table_prevalence');
    return out;
  }

  function inconclusiveRange(input, options = {}) {
    const q = plain(input) ? input : null, o = plain(options) ? options : {};
    if (!q || !isList(q.score) || !isList(q.outcome)) return refuse(IR, 'input_missing');
    const n = q.score.length;
    if (q.outcome.length !== n) return refuse(IR, 'lengths_differ');
    if (n > 1e6) return refuse(IR, 'too_large');
    const direction = o.direction ?? 'higher';
    if (direction !== 'higher' && direction !== 'lower') return refuse(IR, 'bad_direction');
    const validity = o.validity ?? 0.95;
    if (!(fin(validity) && validity > 0.5 && validity < 1)) return refuse(IR, 'bad_validity');
    if (o.positive === undefined || o.positive === null) return refuse(IR, 'positive_needed');
    const lost = v => v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v)) || (typeof v === 'string' && v.trim() === '');
    const s = new Float64Array(n), pos = new Uint8Array(n), levels = new Set();
    for (let i = 0; i < n; i++) {
      const v = q.score[i], y = q.outcome[i];
      if (lost(v) || lost(y)) return refuse(IR, 'missing_values', { row: i });
      if (!fin(v)) return refuse(IR, 'values_not_numbers', { row: i });
      if (Math.abs(v) > 1e300) return refuse(IR, 'values_too_large', { row: i });
      if (!(typeof y === 'string' || fin(y) || typeof y === 'boolean')) return refuse(IR, 'values_not_numbers', { row: i });
      levels.add(String(y)); if (levels.size > 2) return refuse(IR, 'outcome_not_two_levels');
      s[i] = direction === 'higher' ? v : -v; pos[i] = String(y) === String(o.positive) ? 1 : 0;
    }
    let m = 0; for (const v of pos) m += v;
    const k0 = n - m;
    if (m === 0 || k0 === 0) return refuse(IR, 'one_outcome_only');
    // distinct scores ascending; Se(t) = share of positives with s >= t, Sp(t) = share of negatives with s < t
    const order = Array.from(s.keys()).sort((i, j) => s[i] - s[j]), th = [], geP = [], ltN = [];
    let below1 = 0, below0 = 0;
    for (let a = 0; a < n;) {
      let b = a; while (b + 1 < n && s[order[b + 1]] === s[order[a]]) b++;
      th.push(s[order[a]]); geP.push(m - below1); ltN.push(below0);
      for (let c = a; c <= b; c++) { if (pos[order[c]]) below1++; else below0++; }
      a = b + 1;
    }
    th.push(Infinity); geP.push(0); ltN.push(k0);   // beyond the largest score: everyone negative
    let iL = -1; for (let t = 0; t < th.length; t++) if (geP[t] / m >= validity) iL = t;
    let iU = -1; for (let t = th.length - 1; t >= 0; t--) if (ltN[t] / k0 >= validity) iU = t;
    // iL >= 0 always (t = smallest score gives Se = 1); iU >= 0 always (beyond the largest gives Sp = 1)
    const overlap = iL < iU;
    const L = th[iL], U = th[iU];
    const zone = v => (!overlap ? (v >= U ? 2 : 0) : v < L ? 0 : v < U ? 1 : 2);
    const cnt = [[0, 0], [0, 0], [0, 0]];   // [zone][negative, positive]
    for (let i = 0; i < n; i++) cnt[zone(s[i])][pos[i]]++;
    const back = v => (v === Infinity ? null : direction === 'higher' ? v : -v);
    const outP = cnt[0][1] + cnt[2][1], outN = cnt[0][0] + cnt[2][0];
    return { ok: true, analysis: IR, n, withCondition: m, withoutCondition: k0, validity, direction,
      lower: back(L), upper: back(U), overlap,
      sensitivityAtLower: geP[iL] / m, specificityAtUpper: ltN[iU] / k0,
      counts: { below: { withCondition: cnt[0][1], withoutCondition: cnt[0][0] }, inconclusive: { withCondition: cnt[1][1], withoutCondition: cnt[1][0] },
        above: { withCondition: cnt[2][1], withoutCondition: cnt[2][0] } },
      shareInconclusive: (cnt[1][0] + cnt[1][1]) / n,
      outside: { sensitivity: outP ? cnt[2][1] / outP : null, specificity: outN ? cnt[0][0] / outN : null },
      chosenFromData: true, use: 'information_only',
      ...(direction === 'lower' ? { note: 'lower scores point to the condition: inconclusive from upper up to (not including) lower in the score units mirrored; a unit is positive when score <= threshold' } : {}),
      warnings: [] };
  }
  return { diagnosticAccuracy, inconclusiveRange };
}

// Tally engine, results: quality of one assay plate (catalogue row 11.2): Z', robust Z', signal to background, signal
// window, drift of the controls across the plate and edge effect.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the formulas only: Zhang, Chung and Oldenburg (1999) J Biomol
// Screen 4:67-73 (Z'); Birmingham et al. (2009) Nat Methods 6:569-575 (robust Z', median and 1.4826 MAD); Iversen et al.
// (2006) J Biomol Screen 11:247-252 and the NCATS Assay Guidance Manual (signal window). p = positive controls,
// n = negative controls, SD with n - 1:
//   Z' = 1 - 3 (SD_p + SD_n) / |mean_p - mean_n|
//   robust Z' = 1 - 3 (1.4826 MAD_p + 1.4826 MAD_n) / |median_p - median_n|
//   S/B = mean_p / mean_n (null when mean_n is 0)
//   signal window = (|mean_p - mean_n| - 3 (SD_p + SD_n)) / SD of the control kind with the higher mean (Assay Guidance
//     Manual: SD of the maximum signal)
//   drift: for each control kind, the straight line of value on column number and on row number (least squares; slope,
//     its two-sided t test, and the change across the plate as a percentage of the mean: 100 slope (span - 1) / mean)
//   edge effect: the sample wells (the negative controls when there are none) on the outer rows and columns against the
//     inner ones: ratio of means and Welch's t test.
// Reference: test/refs-sb1.json (NumPy and SciPy 1.18).
//   createPlateQuality({ dist }).plateQuality({ wells: [{ row, column, value, role }] })   role 'positive' | 'negative' |
//   'sample'; row and column whole numbers from 1; rows and columns of the plate = the largest given (or options rows, columns).
// Refusals { ok: false, analysis: 'plate_quality', reason }: wells_missing, bad_well (with index), positives_needed,
// negatives_needed (2 or more of each), controls_do_not_differ, bad_plate_size.
import { refuse, plain, isList, fin, mean, sd, median, sum, maxOf } from './sbkit.mjs';

const ID = 'plate_quality';
const madN = a => { const m = median(a); return 1.4826 * median(a.map(v => Math.abs(v - m))); };
export function createPlateQuality({ dist }) {
  const line = (x, y) => {
    const n = x.length, mx = mean(x), my = mean(y), sxx = sum(x.map(v => (v - mx) ** 2));
    if (n < 3 || sxx === 0) return null;
    const b = sum(x.map((v, i) => (v - mx) * (y[i] - my))) / sxx, a = my - b * mx;
    const rss = sum(y.map((v, i) => (v - a - b * x[i]) ** 2)), se = Math.sqrt(rss / (n - 2) / sxx);
    const t = se > 0 ? b / se : null;
    return { slope: b, intercept: a, se, t, df: n - 2, p: t === null ? null : dist.tTwoSided(t, n - 2) };
  };
  const welch = (a, b) => {
    if (a.length < 2 || b.length < 2) return null;
    const va = sd(a) ** 2 / a.length, vb = sd(b) ** 2 / b.length, se = Math.sqrt(va + vb);
    if (!(se > 0)) return null;
    const t = (mean(a) - mean(b)) / se, df = (va + vb) ** 2 / (va * va / (a.length - 1) + vb * vb / (b.length - 1));
    return { t, df, p: dist.tTwoSided(t, df) };
  };
  function plateQuality(input, options = {}) {
    const q = plain(input) ? input : {}, o = plain(options) ? options : {};
    if (!isList(q.wells) || !q.wells.length) return refuse(ID, 'wells_missing');
    const W = [];
    for (const [i, w] of Array.from(q.wells).entries()) {
      if (!plain(w) || !Number.isInteger(w.row) || !Number.isInteger(w.column) || w.row < 1 || w.column < 1 || !fin(w.value)
        || !['positive', 'negative', 'sample'].includes(w.role) || Math.abs(w.value) > 1e75) return refuse(ID, 'bad_well', { index: i });
      W.push(w);
    }
    const rows = o.rows === undefined ? maxOf(W.map(w => w.row)) : o.rows, cols = o.columns === undefined ? maxOf(W.map(w => w.column)) : o.columns;
    if (!Number.isInteger(rows) || !Number.isInteger(cols) || rows < 1 || cols < 1 || W.some(w => w.row > rows || w.column > cols)) return refuse(ID, 'bad_plate_size');
    const P = W.filter(w => w.role === 'positive'), N = W.filter(w => w.role === 'negative'), S = W.filter(w => w.role === 'sample');
    if (P.length < 2) return refuse(ID, 'positives_needed');
    if (N.length < 2) return refuse(ID, 'negatives_needed');
    const p = P.map(w => w.value), n = N.map(w => w.value);
    const gap = Math.abs(mean(p) - mean(n)), rgap = Math.abs(median(p) - median(n));
    if (!(gap > 0)) return refuse(ID, 'controls_do_not_differ');
    const drift = set => ({ byColumn: line(set.map(w => w.column), set.map(w => w.value)), byRow: line(set.map(w => w.row), set.map(w => w.value)) });
    const pct = (d, span, m) => (d && m !== 0 ? 100 * d.slope * (span - 1) / m : null);
    const driftOf = (set, vals) => { const d = drift(set), m = mean(vals);
      return { byColumn: d.byColumn && { ...d.byColumn, percentAcross: pct(d.byColumn, cols, m) }, byRow: d.byRow && { ...d.byRow, percentAcross: pct(d.byRow, rows, m) } }; };
    const edgeSet = S.length ? S : N, isEdge = w => w.row === 1 || w.row === rows || w.column === 1 || w.column === cols;
    const ed = edgeSet.filter(isEdge).map(w => w.value), inn = edgeSet.filter(w => !isEdge(w)).map(w => w.value);
    return { ok: true, analysis: ID, rows, columns: cols, counts: { positive: p.length, negative: n.length, sample: S.length },
      positive: { mean: mean(p), sd: sd(p), median: median(p), madScaled: madN(p) }, negative: { mean: mean(n), sd: sd(n), median: median(n), madScaled: madN(n) },
      zPrime: 1 - 3 * (sd(p) + sd(n)) / gap, robustZPrime: rgap > 0 ? 1 - 3 * (madN(p) + madN(n)) / rgap : null,
      signalToBackground: mean(n) !== 0 ? mean(p) / mean(n) : null, signalWindow: (mean(p) >= mean(n) ? sd(p) : sd(n)) > 0 ? (gap - 3 * (sd(p) + sd(n))) / (mean(p) >= mean(n) ? sd(p) : sd(n)) : null,
      drift: { positive: driftOf(P, p), negative: driftOf(N, n) },
      edge: { wells: S.length ? 'sample' : 'negative', nEdge: ed.length, nInner: inn.length, meanEdge: ed.length ? mean(ed) : null, meanInner: inn.length ? mean(inn) : null,
        ratio: ed.length && inn.length && mean(inn) !== 0 ? mean(ed) / mean(inn) : null, welch: welch(ed, inn) } };
  }
  return { plateQuality };
}

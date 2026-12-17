// Tally engine, results: decision-curve analysis (catalogue row 13.14): net benefit of a risk model across threshold
// probabilities, beside treating everyone and treating no one.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Vickers and Elkin (2006) Med Decis Making 26:565-574 (formulas):
//   at threshold pt, treat when risk >= pt; TP, FP counted; n cases
//   net benefit NB = TP / n - FP / n * pt / (1 - pt)
//   treat all: prevalence - (1 - prevalence) * pt / (1 - pt); treat none: 0
//   standardised net benefit sNB = NB / prevalence (Kerr et al. 2016)
// Reference: test/refs-sb2.json (NumPy).
//   decisionCurve({ outcome, risk }, { thresholds })   outcome 0/1, risk in [0, 1]; thresholds default 0.01 to 0.99 by 0.01
// Refusals { ok: false, analysis: 'decision_curve', reason }: outcome_missing, risk_missing (or numbers() reasons),
// lengths_differ, outcome_not_0_or_1, risk_outside_0_to_1, no_events, bad_thresholds (each in (0, 1), at most 999).
import { refuse, numbers, plain } from './sbkit.mjs';

const ID = 'decision_curve';
export function decisionCurve(input, options = {}) {
  const q = plain(input) ? input : {}, o = plain(options) ? options : {};
  const y = numbers(q.outcome), r = numbers(q.risk);
  if (y.reason) return refuse(ID, y.reason === 'values_missing' ? 'outcome_missing' : y.reason, { column: 'outcome' });
  if (r.reason) return refuse(ID, r.reason === 'values_missing' ? 'risk_missing' : r.reason, { column: 'risk' });
  const Y = y.values, R = r.values, n = Y.length;
  if (R.length !== n) return refuse(ID, 'lengths_differ');
  if (Y.some(v => v !== 0 && v !== 1)) return refuse(ID, 'outcome_not_0_or_1');
  if (R.some(v => v < 0 || v > 1)) return refuse(ID, 'risk_outside_0_to_1');
  const ev = Y.reduce((s, v) => s + v, 0);
  if (!ev) return refuse(ID, 'no_events');
  let th = o.thresholds;
  if (th === undefined) th = Array.from({ length: 99 }, (_, i) => (i + 1) / 100);
  const T = numbers(th);
  if (T.reason || T.values.length > 999 || T.values.some(v => !(v > 0 && v < 1))) return refuse(ID, 'bad_thresholds');
  const prev = ev / n;
  // risks sorted once; at each threshold the cases with risk >= pt are a suffix of that order (binary search, cumulative counts)
  const ord = R.map((_, i) => i).sort((i, j) => R[i] - R[j]), rs = ord.map(i => R[i]), evAbove = new Array(n + 1).fill(0);
  for (let k = n - 1; k >= 0; k--) evAbove[k] = evAbove[k + 1] + Y[ord[k]];
  const rows = T.values.map(pt => {
    let lo = 0, hi = n;
    while (lo < hi) { const m = (lo + hi) >> 1; if (rs[m] >= pt) hi = m; else lo = m + 1; }
    const tp = evAbove[lo], fp = n - lo - tp;
    const w = pt / (1 - pt), nb = tp / n - fp / n * w;
    return { threshold: pt, truePositives: tp, falsePositives: fp, netBenefit: nb, standardisedNetBenefit: nb / prev, treatAll: prev - (1 - prev) * w, treatNone: 0 };
  });
  return { ok: true, analysis: ID, n, events: ev, prevalence: prev, curve: rows };
}

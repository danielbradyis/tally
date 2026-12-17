// Tally engine, results: the actuarial (Cutler-Ederer) life table (catalogue row 12.8), as SPSS SURVIVAL gives it.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Cutler and Ederer (1958) J Chronic Dis 8:699-712 and Lee and Wang
// (2003) Statistical Methods for Survival Data Analysis, chapter 4 (formulas only). Intervals [t_j, t_j+1) of width b_j
// (the last open-ended, width null):
//   n_j entering; d_j events; w_j withdrawn (censored) in the interval; effective number exposed n'_j = n_j - w_j / 2
//   q_j = d_j / n'_j, p_j = 1 - q_j; S_j (at the end of interval j) = prod_{i<=j} p_i
//   Greenwood SE of S_j = S_j sqrt(sum_{i<=j} q_i / (n'_i p_i))
//   density f_j = S_{j-1} q_j / b_j; hazard h_j = 2 q_j / (b_j (1 + p_j)) = d_j / (b_j (n'_j - d_j / 2))
//   median survival: the time where S crosses 0.5, by straight-line interpolation within the interval
// Input: one row per subject { time, event } (event 1 or 0) with breaks (interval starts, first 0 or more), or a summary
// table { breaks, events, withdrawn } (entering numbers derived). A subject whose time equals a break falls into the
// interval starting there.
// Reference: test/refs-sb3.json (NumPy, from the same definitions written independently; a textbook check of q and S).
//   lifeTable({ time, event, breaks } | { breaks, entering?, events, withdrawn })
// Refusals { ok: false, analysis: 'life_table', reason }: breaks_missing, breaks_not_increasing, bad_rows, time_before_first_break,
// lengths_differ, (numbers() reasons), counts_not_whole_numbers, more_leaving_than_entering, too_many_intervals (above 1000).
import { refuse, numbers, plain, isList } from './sbkit.mjs';

const ID = 'life_table';
export function lifeTable(input) {
  const q = plain(input) ? input : {};
  const B = numbers(q.breaks);
  if (B.reason) return refuse(ID, 'breaks_missing');
  const br = B.values, J = br.length;
  if (J > 1000) return refuse(ID, 'too_many_intervals');
  for (let j = 1; j < J; j++) if (!(br[j] > br[j - 1])) return refuse(ID, 'breaks_not_increasing');
  let d, w, N0;
  if (q.time !== undefined) {
    const t = numbers(q.time), e = numbers(q.event);
    if (t.reason || e.reason) return refuse(ID, 'bad_rows');
    if (t.values.length !== e.values.length) return refuse(ID, 'lengths_differ');
    if (e.values.some(v => v !== 0 && v !== 1)) return refuse(ID, 'bad_rows');
    d = new Array(J).fill(0); w = new Array(J).fill(0);
    for (let i = 0; i < t.values.length; i++) {
      const x = t.values[i];
      if (x < br[0]) return refuse(ID, 'time_before_first_break');
      let lo = 0, hi = J - 1;
      while (lo < hi) { const m = (lo + hi + 1) >> 1; if (br[m] <= x) lo = m; else hi = m - 1; }
      if (e.values[i]) d[lo]++; else w[lo]++;
    }
    N0 = t.values.length;
  } else {
    const E = numbers(q.events), W = numbers(q.withdrawn);
    if (E.reason || W.reason) return refuse(ID, 'bad_rows');
    if (E.values.length !== J || W.values.length !== J) return refuse(ID, 'lengths_differ');
    d = E.values; w = W.values;
    if ([...d, ...w].some(v => !Number.isInteger(v) || v < 0)) return refuse(ID, 'counts_not_whole_numbers');
    N0 = d.reduce((a, b) => a + b, 0) + w.reduce((a, b) => a + b, 0);
    if (q.entering !== undefined) { if (!Number.isInteger(q.entering) || q.entering < N0) return refuse(ID, 'more_leaving_than_entering'); N0 = q.entering; }
  }
  const rows = [];
  let n = N0, S = 1, gw = 0, median = null;
  for (let j = 0; j < J; j++) {
    const width = j < J - 1 ? br[j + 1] - br[j] : null, ne = n - w[j] / 2;
    const qj = ne > 0 ? d[j] / ne : 0, pj = 1 - qj, Sprev = S;
    S = Sprev * pj;
    if (ne > 0 && pj > 0) gw += qj / (ne * pj);
    const se = S > 0 ? S * Math.sqrt(gw) : 0;
    if (median === null && S <= 0.5 && Sprev > 0.5) median = width === null ? null : br[j] + width * (Sprev - 0.5) / (Sprev - S);
    rows.push({ start: br[j], width, entering: n, withdrawn: w[j], exposed: ne, events: d[j], proportionTerminating: qj, proportionSurviving: pj,
      cumulativeSurvival: S, se, density: width ? Sprev * qj / width : null, hazard: width && ne - d[j] / 2 > 0 ? d[j] / (width * (ne - d[j] / 2)) : null });
    n -= d[j] + w[j];
    if (n < 0) return refuse(ID, 'more_leaving_than_entering');
  }
  return { ok: true, analysis: ID, n: N0, intervals: rows, medianSurvival: median, ...(median === null ? { medianReason: 'survival_not_below_half_in_a_closed_interval' } : {}) };
}

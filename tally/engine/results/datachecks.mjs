// Tally engine, results: data checks (catalogue row 1.15), information and flags only, never removal: Benford's law on
// first digits, uniformity of last digits (rounding or invented numbers), repeated values, and copied columns.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from the formulas only: Benford (1938); Nigrini (2012) Benford's Law,
// chapters 4 and 7 (first-digit test, mean absolute deviation and its conformity ranges); Pearson's chi-square.
//   first digits (values with |x| >= 1e-300, first significant digit 1..9): expected share log10(1 + 1/d)
//     chi-square on 8 df; MAD = mean |observed share - expected share|; Nigrini's first-digit ranges: below 0.006 close
//     conformity, 0.006 to 0.012 acceptable, 0.012 to 0.015 marginal, above 0.015 nonconformity
//   last digits (option decimals: the number of decimal places recorded, default 0): the digit at that place, chi-square
//     against 10 equal shares on 9 df
//   repeated values: each value seen more than once, with its count; the share of values that repeat
//   copied columns (with columns): pairs of columns equal in every row, or differing by a constant, or in a constant ratio
//     other than 0; constant columns are left out
//   Benford warnings: fewer_than_100_values, spans_under_2_orders_of_magnitude (Nigrini: the test is weak there)
// Reference: test/refs-sb3.json (NumPy, SciPy 1.18 chisquare).
//   createDataChecks({ dist }).dataChecks({ values } | { columns: { name: list } }, { decimals })
// Refusals { ok: false, analysis: 'data_checks', reason }: values_missing, (numbers() reasons), bad_decimals, too_many_columns (above 200),
// bad_column_name ('__proto__'). Copied pairs are listed up to 1000. too_many_values: above 1e6 values in all
// (keeps a call to a few seconds).
import { refuse, numbers, plain, isList } from './sbkit.mjs';

const ID = 'data_checks';
const firstDigit = x => { const a = Math.abs(x); return a >= 1e-300 ? Number(a.toExponential()[0]) : 0; };   // the first significant digit, 0 for 0
export function createDataChecks({ dist }) {
  function dataChecks(input, options = {}) {
    const q = plain(input) ? input : {}, o = plain(options) ? options : {};
    const dec = o.decimals === undefined ? 0 : o.decimals;
    if (!Number.isInteger(dec) || dec < 0 || dec > 10) return refuse(ID, 'bad_decimals');
    let all = [], columns = null;
    if (q.columns !== undefined) {
      if (!plain(q.columns) || !Object.keys(q.columns).length) return refuse(ID, 'values_missing');
      if (Object.keys(q.columns).length > 200) return refuse(ID, 'too_many_columns');
      columns = Object.create(null);
      for (const k of Object.keys(q.columns)) { if (k === '__proto__') return refuse(ID, 'bad_column_name'); const v = numbers(q.columns[k]); if (v.reason) return refuse(ID, v.reason, { column: k }); columns[k] = v.values; all = all.concat(v.values); }
    } else {
      const v = numbers(isList(input) ? input : q.values);
      if (v.reason) return refuse(ID, v.reason);
      all = v.values;
    }
    if (all.length > 1e6) return refuse(ID, 'too_many_values');
    // Benford
    const cnt = new Array(10).fill(0);
    for (const x of all) cnt[firstDigit(x)]++;
    const nB = cnt.slice(1).reduce((a, b) => a + b, 0);
    let benford = null;
    if (nB > 0) {
      let chi = 0, mad = 0;
      const digits = [];
      for (let d = 1; d <= 9; d++) { const e = Math.log10(1 + 1 / d), obs = cnt[d] / nB; chi += (cnt[d] - nB * e) ** 2 / (nB * e); mad += Math.abs(obs - e) / 9; digits.push({ digit: d, count: cnt[d], share: obs, expected: e }); }
      const lo = all.filter(x => Math.abs(x) >= 1e-300).reduce((m, x) => Math.min(m, Math.abs(x)), Infinity), hi = all.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
      const warn = [...(nB < 100 ? ['fewer_than_100_values'] : []), ...(hi / lo < 100 ? ['spans_under_2_orders_of_magnitude'] : [])];
      benford = { n: nB, warnings: warn, digits, chiSquare: chi, df: 8, p: dist.chi2Sf(chi, 8), mad, conformity: mad < 0.006 ? 'close' : mad < 0.012 ? 'acceptable' : mad <= 0.015 ? 'marginal' : 'nonconformity' };
    }
    // last digits at the recorded place
    const lc = new Array(10).fill(0);
    for (const x of all) { const r = Math.round(Math.abs(x) * 10 ** dec); if (Number.isFinite(r) && r < 2 ** 53) lc[r % 10]++; }
    const nL = lc.reduce((a, b) => a + b, 0);
    let chiL = 0;
    for (let d = 0; d < 10; d++) chiL += (lc[d] - nL / 10) ** 2 / (nL / 10);
    const lastDigits = nL ? { n: nL, decimals: dec, counts: lc, chiSquare: chiL, df: 9, p: dist.chi2Sf(chiL, 9) } : null;
    // repeated values
    const seen = new Map();
    for (const x of all) seen.set(x, (seen.get(x) || 0) + 1);
    const rep = [...seen.entries()].filter(([, c]) => c > 1).sort((a, b) => b[1] - a[1] || a[0] - b[0]);
    const repeated = { distinct: seen.size, repeatedValues: rep.slice(0, 100).map(([value, count]) => ({ value, count })), listed: Math.min(100, rep.length), totalRepeated: rep.length,
      shareInRepeats: all.length ? rep.reduce((s, [, c]) => s + c, 0) / all.length : 0 };
    // copied columns
    let copied = null;
    if (columns) {
      // each column keyed three ways (its values; minus its first value; over its first value), rounded to 12 significant
      // digits, and grouped with a Map: work in proportion to the cells, not to the pairs of columns times the rows
      copied = [];
      const names = Object.keys(columns).filter(k => { const a = columns[k]; return a.length >= 2 && !a.every(v => v === a[0]); });
      const r12 = v => (v === 0 ? '0' : v.toPrecision(12));
      const groups = { identical: new Map(), constant_difference: new Map(), constant_ratio: new Map() };
      const put = (m, key, name) => { if (!m.has(key)) m.set(key, []); m.get(key).push(name); };
      for (const k of names) {
        const a = columns[k], len = a.length + ':';
        put(groups.identical, len + a.join(','), k);
        put(groups.constant_difference, len + a.map(v => r12(v - a[0])).join(','), k);
        if (a.every(v => v !== 0)) put(groups.constant_ratio, len + a.map(v => r12(v / a[0])).join(','), k);
      }
      const seen = new Set(), order = new Map(names.map((k, i) => [k, i]));
      for (const rel of ['identical', 'constant_difference', 'constant_ratio']) for (const list of groups[rel].values()) {
        for (let x = 0; x < list.length; x++) for (let y = x + 1; y < list.length; y++) {
          const [p, q2] = order.get(list[x]) < order.get(list[y]) ? [list[x], list[y]] : [list[y], list[x]], id = p + '\u0000' + q2;
          if (seen.has(id) || copied.length >= 1000) continue;
          seen.add(id);
          const a = columns[p], b = columns[q2];
          copied.push({ columns: [p, q2], relation: rel, ...(rel === 'constant_difference' ? { difference: b[0] - a[0] } : rel === 'constant_ratio' ? { ratio: b[0] / a[0] } : {}) });
        }
      }
      copied.sort((u, v) => order.get(u.columns[0]) - order.get(v.columns[0]) || order.get(u.columns[1]) - order.get(v.columns[1]));
    }
    return { ok: true, analysis: ID, n: all.length, benford, lastDigits, repeated, copiedColumns: copied, flagsOnly: true };
  }
  return { dataChecks };
}

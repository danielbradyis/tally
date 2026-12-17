// Tally engine, results: area under the disease progress stairs and curve (catalogue row 3.20), per plot or plant.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Simko and Piepho (2012) Phytopathology 102:381-389 (formulas
// only). Readings y_1..y_n at times t_1 < ... < t_n, D = t_n - t_1:
//   AUDPC  = sum_{i<n} (y_i + y_{i+1}) / 2 * (t_{i+1} - t_i)                 (trapezoids; underweights y_1 and y_n)
//   AUDPS  = AUDPC + (y_1 + y_n) / 2 * D / (n - 1)                          (the default)
//   sAUDPS = AUDPS / (D n / (n - 1))   (standardised: divided by the duration of the stairs; on the scale of y)
//   rAUDPS = sAUDPS / max              (relative: needs the largest possible reading, option max, e.g. 100 for percent)
//   sAUDPC = AUDPC / D,  rAUDPC = sAUDPC / max
// With equally spaced readings AUDPS equals R agricolae::audps; with unequal spacing agricolae widens the end
// steps by half the first and last intervals instead of D / (n - 1) (noted in the result as spacing 'unequal').
// Reference: test/refs-sb1.json (NumPy).
//   audps({ times, values } or { times, units: [{ name, values }] }, { max })
// Refusals { ok: false, analysis: 'audps', reason }: times_missing, fewer_than_2_times, times_not_increasing,
// values_length_differs, (list reasons of sbkit numbers()), bad_max, value_above_max.
import { refuse, numbers, plain, isList } from './sbkit.mjs';

const ID = 'audps';
export function audps(input, options = {}) {
  const q = plain(input) ? input : {}, o = plain(options) ? options : {};
  const t = numbers(q.times, { min: 2 });
  if (t.reason) return refuse(ID, t.reason === 'values_missing' ? 'times_missing' : t.reason === 'too_few_values' ? 'fewer_than_2_times' : t.reason, { column: 'times' });
  const T = t.values, n = T.length;
  for (let i = 1; i < n; i++) if (!(T[i] > T[i - 1])) return refuse(ID, 'times_not_increasing');
  const max = o.max;
  if (max !== undefined && max !== null && !(typeof max === 'number' && Number.isFinite(max) && max > 0)) return refuse(ID, 'bad_max');
  const units = isList(q.units) ? q.units : [{ name: null, values: q.values }];
  const D = T[n - 1] - T[0], gaps = T.slice(1).map((v, i) => v - T[i]);
  const unequal = gaps.some(g => Math.abs(g - gaps[0]) > 1e-9 * Math.max(1, Math.abs(D)));
  const out = [];
  for (const [k, u] of units.entries()) {
    const v = numbers(plain(u) ? u.values : undefined);
    if (v.reason) return refuse(ID, v.reason, { unit: k });
    const y = v.values;
    if (y.length !== n) return refuse(ID, 'values_length_differs', { unit: k });
    if (max && y.some(x => x > max)) return refuse(ID, 'value_above_max', { unit: k });
    let c = 0;
    for (let i = 0; i < n - 1; i++) c += (y[i] + y[i + 1]) / 2 * gaps[i];
    const s = c + (y[0] + y[n - 1]) / 2 * D / (n - 1), dur = D * n / (n - 1);
    out.push({ name: plain(u) && u.name !== undefined ? u.name : null, audpc: c, audps: s, sAudpc: c / D, sAudps: s / dur,
      rAudpc: max ? c / D / max : null, rAudps: max ? s / dur / max : null });
  }
  return { ok: true, analysis: ID, times: T, duration: D, spacing: unequal ? 'unequal' : 'equal', max: max || null, units: out };
}

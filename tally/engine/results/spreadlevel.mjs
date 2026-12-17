// Tally engine, results: spread-versus-level plot with the suggested power transformation (catalogue row 1.25),
// information only: the scale chosen in the plan is not changed.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Tukey (1977) Exploratory Data Analysis ch. 3 and Hoaglin,
// Mosteller and Tukey (1983) Understanding Robust and Exploratory Data Analysis ch. 8 (the slope b of log spread on
// log level suggests the power p = 1 - b); the plot as SPSS EXAMINE describes it (natural log of the interquartile range
// against the natural log of the median).
//
// spreadVersusLevel({ groups: [{ name, values }] } or the list, { spread, quartiles })
//   Per group: level = median; spread = interquartile range (spread 'iqr', default) or SD (n - 1; spread 'sd').
//   Quartiles: 'weighted' (default; the value at rank (n + 1) p, interpolated, kept within the data: Hyndman and Fan
//   type 6, SPSS's HAVERAGE) or 'hinges' (Tukey's hinges: the medians of the lower and upper halves, each half holding
//   the median when n is odd).
//   Points (ln level, ln spread); slope and intercept by least squares; power = 1 - slope, and nearestPower the closest
//   of -2, -1, -0.5, 0 (log), 0.5, 1 (none), 2, 3.
//   Groups need at least 2 values, a level above 0 and a spread above 0 (else the call is refused naming the group);
//   at least 2 groups, and the levels must not all be equal (no_level_spread).
// Work: up to 10,000 groups and 1,000,000 values in all (too_large).
// Reference: test/refs-sb12.json (NumPy percentile, method 'weibull' = type 6; SciPy linregress).
// Refusals { ok: false, analysis: 'spread_versus_level', reason }: groups_missing, too_few_groups, bad_group (index),
// bad_name (index), name_repeated (index), too_large, too_few_values (group), level_not_positive (group),
// no_spread (group), no_level_spread, bad_spread, bad_quartiles.
import { refuse, numbers, plain, isList, median, sd } from './sbkit.mjs';

const ID = 'spread_versus_level';
const LADDER = [-2, -1, -0.5, 0, 0.5, 1, 2, 3];

function type6(s, p) {
  const n = s.length, h = (n + 1) * p;
  if (h <= 1) return s[0];
  if (h >= n) return s[n - 1];
  const i = Math.floor(h);
  return s[i - 1] + (h - i) * (s[i] - s[i - 1]);
}
function hinges(s) {
  const n = s.length, m = Math.floor((n + 1) / 2);   // each half holds ceil(n / 2) values
  return [median(s.slice(0, m)), median(s.slice(n - m))];
}

export function spreadVersusLevel(input, options = {}) {
  const o = plain(options) ? options : {};
  const spreadBy = o.spread === undefined ? 'iqr' : o.spread, qBy = o.quartiles === undefined ? 'weighted' : o.quartiles;
  if (spreadBy !== 'iqr' && spreadBy !== 'sd') return refuse(ID, 'bad_spread');
  if (qBy !== 'weighted' && qBy !== 'hinges') return refuse(ID, 'bad_quartiles');
  const G = isList(input) ? input : plain(input) ? input.groups : undefined;
  if (!isList(G) || !G.length) return refuse(ID, 'groups_missing');
  if (G.length < 2) return refuse(ID, 'too_few_groups');
  if (G.length > 1e4) return refuse(ID, 'too_large');
  const seen = new Set(), rows = [];
  let total = 0;
  for (const [i, g] of Array.from(G).entries()) {
    if (!plain(g) || !isList(g.values)) return refuse(ID, 'bad_group', { index: i });
    const name = g.name === undefined ? String(i + 1) : g.name;
    if (!((typeof name === 'string' && name.length) || Number.isFinite(name)) || name === '__proto__') return refuse(ID, 'bad_name', { index: i });
    if (seen.has(String(name))) return refuse(ID, 'name_repeated', { index: i });
    seen.add(String(name));
    total += g.values.length;
    if (total > 1e6) return refuse(ID, 'too_large');
    const N = numbers(g.values, { min: 2 });
    if (N.reason) return refuse(ID, N.reason === 'too_few_values' ? 'too_few_values' : 'bad_group', { group: name, index: i });
    const s = N.values.slice().sort((a, b) => a - b), level = median(s);
    let spread, q = null;
    if (spreadBy === 'sd') spread = sd(s);
    else { q = qBy === 'weighted' ? [type6(s, 0.25), type6(s, 0.75)] : hinges(s); spread = q[1] - q[0]; }
    if (!(level > 0)) return refuse(ID, 'level_not_positive', { group: name });
    if (!(spread > 0)) return refuse(ID, 'no_spread', { group: name });
    rows.push({ name, n: s.length, level, spread, ...(q ? { quartiles: q } : {}), logLevel: Math.log(level), logSpread: Math.log(spread) });
  }
  const k = rows.length;
  let mx = 0, my = 0; for (const r of rows) { mx += r.logLevel; my += r.logSpread; } mx /= k; my /= k;
  let sxx = 0, sxy = 0; for (const r of rows) { sxx += (r.logLevel - mx) ** 2; sxy += (r.logLevel - mx) * (r.logSpread - my); }
  if (!(sxx > 1e-24 * Math.max(1, mx * mx))) return refuse(ID, 'no_level_spread');
  const slope = sxy / sxx, power = 1 - slope;
  const nearestPower = LADDER.reduce((a, b) => (Math.abs(b - power) < Math.abs(a - power) ? b : a));
  return { ok: true, analysis: ID, spread: spreadBy, quartiles: spreadBy === 'iqr' ? qBy : null, groups: rows, slope, intercept: my - slope * mx, power, nearestPower, warnings: [] };
}

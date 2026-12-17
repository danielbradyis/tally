// Tally engine, results: most probable number (catalogue row 11.9) from a dilution series of tubes, with an interval.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Blodgett, FDA Bacteriological Analytical Manual, Appendix 2
// (2010 and later revisions) and Jarvis, Wilrich and Wilrich (2010) J Appl Microbiol 109:1660-1667 (formulas only).
// Level i: n_i tubes, p_i positive, inoculum v_i (g or mL of the original sample per tube). Organisms per unit lambda:
//   log-likelihood sum p_i ln(1 - exp(-lambda v_i)) - (n_i - p_i) lambda v_i; the MPN maximises it (the score equation
//   sum p_i v_i / (1 - exp(-lambda v_i)) = sum n_i v_i solved by bisection on ln lambda)
//   standard error of ln MPN: 1 / (lambda sqrt(I)), I = sum n_i v_i^2 exp(-lambda v_i) / (1 - exp(-lambda v_i));
//   interval exp(ln MPN -/+ z se) (Jarvis et al.'s Wald interval on the log scale; the BAM tables use another
//   method, so their limits differ)
//   rarity index (Jarvis et al.): the probability of the observed pattern divided by that of the most probable pattern
//   at the MPN; below 1e-4 the result is flagged improbable_pattern
// All tubes negative: MPN 0 with the one-sided upper limit -ln(1 - level) / sum n_i v_i... reported as upper only.
// All tubes positive: no finite MPN (refused, all_positive).
// Reference: test/refs-sb2.json (SciPy 1.18 brentq) and the BAM 3-tube table (0.1, 0.01, 0.001 g): 3-1-0 = 43 MPN/g.
//   createMpn({ dist }).mpn({ levels: [{ tubes, positive, volume }] }, { level })
// Refusals { ok: false, analysis: 'mpn', reason }: levels_missing, bad_level_row (with index), all_positive, bad_level,
// too_many_tubes (above 1e5 in all).
import { refuse, plain, isList, fin, lchoose } from './sbkit.mjs';

const ID = 'mpn';
export function createMpn({ dist }) {
  function mpn(input, options = {}) {
    const q = plain(input) ? input : {}, o = plain(options) ? options : {};
    const level = o.level === undefined ? 0.95 : o.level;
    if (!(typeof level === 'number' && level > 0.5 && level < 1)) return refuse(ID, 'bad_level');
    const L = isList(input) ? input : q.levels;
    if (!isList(L) || !L.length || L.length > 100) return refuse(ID, 'levels_missing');
    const rows = [];
    for (const [i, r] of Array.from(L).entries()) {
      if (!plain(r) || !Number.isInteger(r.tubes) || !Number.isInteger(r.positive) || r.tubes < 1 || r.tubes > 1e6 || r.positive < 0 || r.positive > r.tubes
        || !fin(r.volume) || !(r.volume > 1e-30) || r.volume > 1e30) return refuse(ID, 'bad_level_row', { index: i });
      rows.push({ n: r.tubes, p: r.positive, v: r.volume });
    }
    if (rows.reduce((s, r) => s + r.n, 0) > 1e5) return refuse(ID, 'too_many_tubes');
    const P = rows.reduce((s, r) => s + r.p, 0), NV = rows.reduce((s, r) => s + r.n * r.v, 0);
    if (rows.every(r => r.p === r.n)) return refuse(ID, 'all_positive');
    if (P === 0) return { ok: true, analysis: ID, mpn: 0, interval: [0, -Math.log(1 - level) / NV], level, method: 'all_negative_upper_limit', rarityIndex: 1, warnings: [] };
    const score = ll => { const lam = Math.exp(ll); let s = 0; for (const r of rows) if (r.p) s += r.p * r.v / -Math.expm1(-lam * r.v); return s - NV; };
    const vmin = Math.min(...rows.map(r => r.v)), vmax = Math.max(...rows.map(r => r.v));
    let lo = Math.log(1e-12 / vmax), hi = Math.log(1e3 / vmin);
    while (score(hi) > 0 && hi < 700) hi += 10;
    for (let k = 0; k < 300 && hi - lo > 1e-14; k++) { const m = (lo + hi) / 2; if (score(m) > 0) lo = m; else hi = m; }
    const lam = Math.exp((lo + hi) / 2);
    let I = 0;
    for (const r of rows) { const e = Math.exp(-lam * r.v); I += r.n * r.v * r.v * e / -Math.expm1(-lam * r.v); }
    const se = 1 / (lam * Math.sqrt(I)), z = -dist.normInv((1 - level) / 2);
    // rarity index: likelihood of the pattern over the largest likelihood of any pattern at this lambda
    const lp = (p, r) => lchoose(r.n, p) + (p ? p * Math.log(-Math.expm1(-lam * r.v)) : 0) - (r.n - p) * lam * r.v;
    let obs = 0, mx = 0;
    for (const r of rows) { obs += lp(r.p, r); let b = -Infinity; for (let p = 0; p <= r.n; p++) b = Math.max(b, lp(p, r)); mx += b; }
    const ri = Math.exp(obs - mx);
    return { ok: true, analysis: ID, mpn: lam, seLog: se, interval: [lam * Math.exp(-z * se), lam * Math.exp(z * se)], level, method: 'wald_log_scale',
      rarityIndex: ri, warnings: ri < 1e-4 ? ['improbable_pattern'] : [] };
  }
  return { mpn };
}

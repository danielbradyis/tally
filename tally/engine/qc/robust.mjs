// Robust assigned values for proficiency testing, catalogue 22.18. ISO 13528:2022 Annex C.3 (algorithm A) and
// section 7.7.3 (standard uncertainty of a robust assigned value), cited by number; no text copied.
// Algorithm A on results x_1..x_p:
//   start  x* = median(x), s* = 1.483 median|x_i - x*|
//   repeat d = 1.5 s*; x_i' = x_i clamped to [x* - d, x* + d]; x* = mean(x'); s* = 1.134 sd(x') (divisor p - 1)
//   stop   'converged' (default): change in x* and s* both <= tol * s* (the fixed point the iteration tends to);
//          'iso': no change in the third significant figure of s* nor in the same decimal place of x*.
//   u(x_pt) = 1.25 s* / sqrt(p).
// constants 'iso' (default) uses the printed 1.483 and 1.134; 'exact' uses 1/qnorm(0.75) and the Huber proposal 2
// consistency factor for k = 1.5 (1.13339...), as R metRology::algA, against which 'exact' is tested.
// robustProficiency: x_pt = x*, u_pt as above, U_pt = k u_pt (k = 2), s_pt = s* unless given, then the four scores.
// Not built: the Q method and Hampel estimator (Annex C.5), algorithm S. Bad input gives { error: code }.
import { proficiencyScores } from './proficiency.mjs';

const CONST = { iso: [1.483, 1.134], exact: [1.482602218505602, 1.1333926554624869] };
const median = a => { const s = [...a].sort((u, v) => u - v), n = s.length, h = n >> 1; return n % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };

export function algorithmA(x, options = {}) {
  const { stop = 'converged', tol = 1e-12, maxIter = 1000, constants = 'iso' } = options;
  if (!Array.isArray(x) || x.length < 3 || !x.every(Number.isFinite)) return { error: 'input_invalid' };
  if ((stop !== 'converged' && stop !== 'iso') || !Object.hasOwn(CONST, constants)) return { error: 'option_invalid' };
  const [cMad, cSd] = CONST[constants];
  if (!(Number.isFinite(tol) && tol > 0) || !(Number.isInteger(maxIter) && maxIter > 0)) return { error: 'option_invalid' };
  const p = x.length;
  let xs = median(x), ss = cMad * median(x.map(v => Math.abs(v - xs)));
  if (!(ss > 0)) return { error: 'scale_zero' }; // more than half the results equal: algorithm A cannot start
  const start = { x: xs, s: ss };
  let iterations = 0, converged = false;
  while (iterations < maxIter) {
    const d = 1.5 * ss, lo = xs - d, hi = xs + d;
    const c = x.map(v => (v < lo ? lo : v > hi ? hi : v));
    const xn = c.reduce((a, v) => a + v, 0) / p;
    const sn = cSd * Math.sqrt(c.reduce((a, v) => a + (v - xn) ** 2, 0) / (p - 1));
    iterations++;
    if (!Number.isFinite(xn) || !Number.isFinite(sn)) return { error: 'overflow' };
    let done;
    if (stop === 'iso') {
      const q = 10 ** (Math.floor(Math.log10(sn)) - 2);
      done = Math.round(sn / q) === Math.round(ss / q) && Math.round(xn / q) === Math.round(xs / q);
    } else done = Math.abs(xn - xs) <= tol * sn && Math.abs(sn - ss) <= tol * sn;
    xs = xn; ss = sn;
    if (!(ss > 0)) return { error: 'scale_zero' };
    if (done) { converged = true; break; }
  }
  const warnings = [];
  if (!converged) warnings.push('not_converged');
  if (p < 12) warnings.push('few_participants'); // the 1.25 factor and the robustness assume a moderate p
  return { method: 'algorithmA', stop, constants, p, xRobust: xs, sRobust: ss, uXpt: 1.25 * ss / Math.sqrt(p), start, iterations, converged, warnings };
}

export function robustProficiency(participants, options = {}) {
  const { spt, k = 2, ...algo } = options;
  if (!Array.isArray(participants) || participants.length === 0 || !participants.every(q => q && Number.isFinite(q.x))) return { error: 'participant_invalid' };
  if (!(Number.isFinite(k) && k > 0) || (spt !== undefined && !(Number.isFinite(spt) && spt > 0))) return { error: 'option_invalid' };
  const a = algorithmA(participants.map(q => q.x), algo);
  if (a.error) return a;
  if (!a.converged) return { error: 'not_converged' }; // never score against an assigned value that did not settle
  const sPt = spt ?? a.sRobust;
  const res = proficiencyScores(a.xRobust, sPt, participants, { uPt: a.uXpt, UPt: k * a.uXpt });
  if (res.error) return res;
  return { ...res, assigned: { ...a, sptSource: spt === undefined ? 'robust' : 'given', k } };
}

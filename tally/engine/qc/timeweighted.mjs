// Time-weighted control charts, catalogue 22.3: tabular CUSUM and EWMA. Clean-room from Montgomery, Introduction to
// Statistical Quality Control (tabular CUSUM; EWMA with exact limits), Lucas and Crosier 1982 (headstart),
// Lucas and Saccucci 1990 (EWMA). qcc and spc (GPL) are used only as stored numbers in the tests.
// Input: individuals (array of numbers) or subgroups (array of arrays, sizes may differ). Each point i is the subgroup
// mean with standard deviation s_i = sigma / sqrt(n_i). `target` defaults to the grand mean of all readings and
// `sigma` to the within sigma of the existing charts (MR-bar/d2, R-bar/d2, s-bar/c4 or MVLUE-SD); both should be given
// from Phase I data when the chart is used for monitoring.
//   CUSUM (standardised, so subgroups of any size): z_i = (xbar_i - target)/s_i,
//     upper C+_i = max(0, z_i - k + C+_{i-1}), lower C-_i = max(0, -z_i - k + C-_{i-1}), C+_0 = C-_0 = headstart.
//     Signal when C > h (strictly); 0 <= headstart < h. No reset after a signal (as Montgomery's table). N+ and N- count
//     consecutive periods with a non-zero sum; at a signal the new mean is estimated, assuming a sustained step shift, as
//     target + s (k + (C+_i - c0)/N+_i) (or target - ... below), c0 being the headstart while the run began at it (no
//     return to 0 since) and 0 otherwise. The estimate is null when subgroup sizes differ (no single s).
//     `upperData` and `lowerData` are the sums in data units (C times sigma/sqrt(n)) when all sizes are equal.
//   EWMA: w_0 = start (default target), w_i = lambda xbar_i + (1 - lambda) w_{i-1}; exact limits
//     target +/- L sigma sqrt( lambda^2 sum_{j<=i} (1 - lambda)^(2(i-j)) / n_j ), which for equal n is
//     target +/- L (sigma/sqrt n) sqrt( lambda/(2 - lambda) (1 - (1 - lambda)^(2i)) ). Asymptotic limits for equal n.
//   One-sided EWMA (`sided: 'upper' | 'lower'`): only the limit on that side signals. With `reflect` (a number, in units of
//     the point sd from the target; equal subgroup sizes only) the statistic is held at the barrier, upper
//     w_i = max(target + reflect s, lambda xbar_i + (1 - lambda) w_{i-1}) (lower: min, at target - reflect s), as Crowder
//     and Hamilton 1992; the limit is then the fixed one, target +/- L s sqrt(lambda/(2 - lambda)) (the exact time-varying
//     variance does not hold for the reflected statistic). Without `reflect` the limit is the exact time-varying one.
//   Phase II (`cusumPhase2`, `ewmaPhase2`): target and sigma are estimated from the Phase I set (or given) and the chart is
//     run on the new data only, starting afresh (C+ = C- = headstart, w_0 = target, limits time-varying from the first new
//     point), as Montgomery's Phase II use. `carry: true` instead runs the chart through Phase I and the new data and
//     returns the new part (sums, EWMA value and limit sequence continue), as qcc's `newdata`.
// Results are plain objects; bad input gives { error: code }; no visible words.
export const CUSUM_DEFAULTS = Object.freeze({ k: 0.5, h: 5, headstart: 0 });
export const EWMA_DEFAULTS = Object.freeze({ lambda: 0.2, L: 3 });

export function createTimeWeighted({ sigmaWithin }) {
  const err = code => ({ error: code });
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const prep = (data, options, min = 2) => {
    if (!Array.isArray(data) || data.length < min) return err('input_invalid');
    const groups = data.map(d => (Array.isArray(d) ? d : [d]));
    if (!groups.every(g => g.length >= 1 && g.every(fin))) return err('input_invalid');
    const sizes = groups.map(g => g.length), means = groups.map(g => g.reduce((s, v) => s + v, 0) / g.length);
    const all = groups.flat(), equal = sizes.every(n => n === sizes[0]);
    let { target, sigma } = options, sigmaSource = 'given', targetSource = 'given';
    if (target === undefined || target === null) { target = all.reduce((s, v) => s + v, 0) / all.length; targetSource = 'grand mean'; }
    if (!fin(target)) return err('target_invalid');
    if (sigma === undefined || sigma === null) {
      const w = sigmaWithin(data.map(d => (Array.isArray(d) ? d : [d])));
      if (!w || !(w.sigma > 0)) return err('sigma_not_estimable');
      sigma = w.sigma; sigmaSource = w.method;
    }
    if (!fin(sigma) || sigma <= 0) return err('sigma_invalid');
    return { sizes, means, equal, target, sigma, sigmaSource, targetSource, sd: sizes.map(n => sigma / Math.sqrt(n)) };
  };

  function cusumCore(data, options = {}, min = 2) {
    const p = prep(data, options, min);
    if (p.error) return p;
    const { k, h, headstart } = { ...CUSUM_DEFAULTS, ...options };
    if (!fin(k) || k < 0 || !fin(h) || h <= 0 || !fin(headstart) || headstart < 0 || headstart >= h) return err('parameter_invalid');
    const z = p.means.map((m, i) => (m - p.target) / p.sd[i]);
    const upper = [], lower = [], nUpper = [], nLower = [], c0Upper = [], c0Lower = [];
    let cu = headstart, cl = headstart, nu = 0, nl = 0, hu = headstart, hl = headstart; // hu, hl: headstart still in the run
    for (const zi of z) {
      cu = Math.max(0, zi - k + cu); cl = Math.max(0, -zi - k + cl);
      if (cu > 0) nu++; else { nu = 0; hu = 0; }
      if (cl > 0) nl++; else { nl = 0; hl = 0; }
      upper.push(cu); lower.push(cl); nUpper.push(nu); nLower.push(nl); c0Upper.push(hu); c0Lower.push(hl);
    }
    const est = (c, n, c0, sign, i) => (p.equal ? p.target + sign * p.sd[i] * (k + (c - c0) / n) : null);
    const signalsUpper = [], signalsLower = [];
    upper.forEach((c, i) => { if (c > h) signalsUpper.push({ index: i, n: nUpper[i], meanEstimate: est(c, nUpper[i], c0Upper[i], 1, i) }); });
    lower.forEach((c, i) => { if (c > h) signalsLower.push({ index: i, n: nLower[i], meanEstimate: est(c, nLower[i], c0Lower[i], -1, i) }); });
    const scale = p.equal ? p.sd[0] : null;
    return {
      phase: 'I', target: p.target, targetSource: p.targetSource, sigma: p.sigma, sigmaSource: p.sigmaSource, sizes: p.sizes,
      k, h, headstart, K: scale === null ? null : k * scale, H: scale === null ? null : h * scale,
      values: p.means, z, upper, lower, nUpper, nLower,
      upperData: scale === null ? null : upper.map(c => c * scale), lowerData: scale === null ? null : lower.map(c => c * scale),
      signalsUpper, signalsLower, firstSignal: Math.min(signalsUpper[0]?.index ?? Infinity, signalsLower[0]?.index ?? Infinity),
    };
  }

  function ewmaCore(data, options = {}, min = 2) {
    const p = prep(data, options, min);
    if (p.error) return p;
    const { lambda, L, sided = 'two', reflect = null } = { ...EWMA_DEFAULTS, ...options };
    const start = options.start ?? p.target;
    if (!fin(lambda) || lambda <= 0 || lambda > 1 || !fin(L) || L <= 0 || !fin(start)) return err('parameter_invalid');
    if (!['two', 'upper', 'lower'].includes(sided) || (reflect !== null && (sided === 'two' || !fin(reflect)))) return err('parameter_invalid');
    if (reflect !== null && !p.equal) return err('unequal_sizes');
    const sign = sided === 'lower' ? -1 : 1, barrier = reflect === null ? null : p.target + sign * reflect * p.sd[0];
    if (barrier !== null && sign * (start - barrier) < 0) return err('parameter_invalid');
    const values = [], lcl = [], ucl = [], sdPoint = [], signals = [];
    let w = start, v = 0; const a = (1 - lambda) ** 2, fixedSd = p.equal ? p.sd[0] * Math.sqrt(lambda / (2 - lambda)) : null;
    p.means.forEach((m, i) => {
      w = lambda * m + (1 - lambda) * w;
      if (barrier !== null) w = sign > 0 ? Math.max(barrier, w) : Math.min(barrier, w);
      values.push(w);
      v = a * v + lambda * lambda / p.sizes[i]; // v_i = lambda^2 sum (1-lambda)^(2(i-j)) / n_j
      const s = barrier === null ? p.sigma * Math.sqrt(v) : fixedSd; sdPoint.push(s);
      lcl.push(sided === 'upper' ? null : p.target - L * s); ucl.push(sided === 'lower' ? null : p.target + L * s);
      if ((ucl[i] !== null && w > ucl[i]) || (lcl[i] !== null && w < lcl[i])) signals.push(i);
    });
    const asym = p.equal ? L * fixedSd : null;
    return {
      phase: 'I', target: p.target, targetSource: p.targetSource, sigma: p.sigma, sigmaSource: p.sigmaSource, sizes: p.sizes,
      lambda, L, sided, reflect, barrier, limits: barrier === null ? 'exact' : 'fixed', start, means: p.means, values, sd: sdPoint, lcl, ucl,
      asymptotic: asym === null ? null : { lcl: sided === 'upper' ? null : p.target - asym, ucl: sided === 'lower' ? null : p.target + asym }, signals,
    };
  }

  // Phase II: target and sigma from the Phase I set unless given; the chart runs on the new data (afresh, or carried on).
  function phase2(chart, phase1, newData, options = {}) {
    if (!Array.isArray(phase1) || phase1.length < 2 || !Array.isArray(newData) || newData.length < 1) return err('input_invalid');
    const base = prep(phase1, options);
    if (base.error) return base;
    const { carry, ...rest } = options, opts = { ...rest, target: base.target, sigma: base.sigma };
    const m = phase1.length;
    let r;
    if (carry) {
      r = chart([...phase1, ...newData], opts);
      if (r.error) return r;
      const cut = a => (Array.isArray(a) ? a.slice(m) : a);
      const keys = ['values', 'z', 'upper', 'lower', 'nUpper', 'nLower', 'upperData', 'lowerData', 'means', 'sd', 'lcl', 'ucl', 'sizes'];
      const out = { ...r };
      for (const key of keys) if (key in r) out[key] = cut(r[key]);
      const shift = list => list.filter(s => (s.index ?? s) >= m).map(s => (typeof s === 'number' ? s - m : { ...s, index: s.index - m }));
      if ('signals' in r) out.signals = shift(r.signals);
      if ('signalsUpper' in r) {
        out.signalsUpper = shift(r.signalsUpper); out.signalsLower = shift(r.signalsLower);
        out.firstSignal = Math.min(out.signalsUpper[0]?.index ?? Infinity, out.signalsLower[0]?.index ?? Infinity);
      }
      if ('start' in r) out.start = r.values[m - 1] ?? r.start;
      r = out;
    } else {
      r = chart(newData, opts, 1);
      if (r.error) return r;
    }
    return { ...r, phase: 'II', carry: !!carry, phase1: { points: m, target: base.target, targetSource: base.targetSource, sigma: base.sigma, sigmaSource: base.sigmaSource } };
  }
  const cusum = (data, options) => cusumCore(data, options);
  const ewma = (data, options) => ewmaCore(data, options);
  const cusumPhase2 = (phase1, newData, options) => phase2(cusumCore, phase1, newData, options);
  const ewmaPhase2 = (phase1, newData, options) => phase2(ewmaCore, phase1, newData, options);
  return { cusum, ewma, cusumPhase2, ewmaPhase2 };
}

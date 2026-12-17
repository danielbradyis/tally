// Tally engine, results: model II regression for allometry (catalogue row 18.16): standardised major axis (SMA; called
// reduced major axis, RMA, in older papers: the same line) and major axis (MA), with slope and elevation intervals, a test
// of the slope against a stated value (1 for isometry, 0.75 for example) and of the elevation against a stated value.
// MIT, Copyright (c) 2026 Daniel Brady. Clean-room, from Warton, Wright, Falster and Westoby (2006) Biol Rev 81:259-291
// (section on one-sample methods); formulas only.
// With sample variances sx2, sy2, covariance sxy (n - 1 divisor), r the correlation, t = t(n - 2, 1 - alpha/2):
//   SMA slope b = sign(r) sy / sx; interval b (sqrt(B + 1) -/+ sqrt(B)), B = t^2 (1 - r^2) / (n - 2)
//   MA slope b = (sy2 - sx2 + sqrt((sy2 - sx2)^2 + 4 sxy^2)) / (2 sxy); interval tan(atan b -/+ asin(2 sqrt(H)) / 2),
//     H = F(1, n - 2, 1 - alpha) / ((l1 / l2 + l2 / l1 - 2)(n - 2)), l1, l2 the eigenvalues of the covariance matrix: the
//     exact inversion of the MA slope test below around the major axis (derived here by rotating to the principal axes;
//     the Jolicoeur and Mosimann form tan(atan b -/+ atan sqrt(H / (1 - H))) agrees to first order in H only);
//     when 4H >= 1 or the angle passes the vertical, the interval is not bounded (null, reason interval_not_bounded)
//   slope test of b = b0: the correlation of (y - b0 x) with (y + b0 x) (SMA) or (x + b0 y) (MA) is 0, by t on n - 2 df
//     (Pitman 1939; Warton et al. 2006); SMA needs b0 not 0
//   elevation a = mean y - b mean x; Var(a) = s_res^2 / n + mean(x)^2 Var(b), s_res^2 = var(y - b x) (n - 1 divisor),
//     Var(b) = b^2 (1 - r^2) / (n - 2) (SMA) or (1 + b^2)^2 / ((l1 / l2 + l2 / l1 - 2)(n - 2)) (MA, the variance the MA
//     interval implies); interval and test of a = a0 by t on n - 2 df
//   createModelII({ dist }).modelII({ x, y }, { method, slope, elevation, level, log })
// method 'sma' (default), 'ma' or 'both'; log 'none' (default) or 'log10' (both columns; every value must be above 0).
// Between groups: smaGroups below (batch 13). Not built: the measurement-error adjustment (catalogue row 18.16).
// Refusals { ok: false, analysis: 'model_ii_regression', reason }: values_missing, missing_values, values_not_numbers,
// values_too_large, lengths_differ, too_few_values (fewer than 3 pairs), too_large (more than 1e6 pairs), no_spread, no_correlation,
// values_not_positive (log10), bad_method, bad_log, bad_level, bad_slope_value, bad_elevation_value.
import { refuse, numbers, plain, fin } from './sbkit.mjs';
import { gridBrent, brentMin } from './sb10kit.mjs';

const ID = 'model_ii_regression';
export function createModelII({ dist }) {
  function modelII(input, options = {}) {
    const q = plain(input) ? input : {}, o = plain(options) ? options : {};
    const method = o.method === undefined ? 'sma' : o.method;
    if (!['sma', 'ma', 'both'].includes(method)) return refuse(ID, 'bad_method');
    const lg = o.log === undefined ? 'none' : o.log;
    if (!['none', 'log10'].includes(lg)) return refuse(ID, 'bad_log');
    const level = o.level === undefined ? 0.95 : o.level;
    if (!(typeof level === 'number' && level > 0.5 && level < 1)) return refuse(ID, 'bad_level');
    if (o.slope !== undefined && !(fin(o.slope) && Math.abs(o.slope) < 1e12)) return refuse(ID, 'bad_slope_value');
    if (o.elevation !== undefined && !(fin(o.elevation) && Math.abs(o.elevation) < 1e12)) return refuse(ID, 'bad_elevation_value');
    const X = numbers(q.x), Y = numbers(q.y);
    if (X.reason) return refuse(ID, X.reason, { column: 'x' });
    if (Y.reason) return refuse(ID, Y.reason, { column: 'y' });
    let x = X.values, y = Y.values;
    if (x.length !== y.length) return refuse(ID, 'lengths_differ');
    const n = x.length;
    if (n < 3) return refuse(ID, 'too_few_values', { min: 3 });
    if (n > 1e6) return refuse(ID, 'too_large');
    if (lg === 'log10') {
      if (x.some(v => !(v > 0)) || y.some(v => !(v > 0))) return refuse(ID, 'values_not_positive');
      x = x.map(Math.log10); y = y.map(Math.log10);
    }
    let mx = 0, my = 0; for (let i = 0; i < n; i++) { mx += x[i]; my += y[i]; } mx /= n; my /= n;
    let sxx = 0, syy = 0, sxy = 0;
    for (let i = 0; i < n; i++) { const dx = x[i] - mx, dy = y[i] - my; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
    sxx /= n - 1; syy /= n - 1; sxy /= n - 1;
    if (!(sxx > 0 && syy > 0)) return refuse(ID, 'no_spread');
    const r = sxy / Math.sqrt(sxx * syy);
    if (!(Math.abs(r) > 1e-12)) return refuse(ID, 'no_correlation');
    const df = n - 2, t = dist.tInv(1 - (1 - level) / 2, df), r2 = Math.min(r * r, 1);
    const disc = Math.sqrt((sxx - syy) ** 2 + 4 * sxy * sxy), l1 = (sxx + syy + disc) / 2, l2 = Math.max((sxx + syy - disc) / 2, 0);
    const corrTest = (u, v) => {   // t test that the correlation of u and v is 0
      let mu = 0, mv = 0; for (let i = 0; i < n; i++) { mu += u[i]; mv += v[i]; } mu /= n; mv /= n;
      let a = 0, b = 0, c = 0; for (let i = 0; i < n; i++) { const du = u[i] - mu, dv = v[i] - mv; a += du * dv; b += du * du; c += dv * dv; }
      const rr = b > 0 && c > 0 ? a / Math.sqrt(b * c) : 0, tt = rr * Math.sqrt(df / Math.max(1e-300, 1 - rr * rr));
      return { r: rr, t: tt, df, p: Math.abs(rr) >= 1 ? 0 : dist.tTwoSided(tt, df) };
    };
    const fit = kind => {
      let b, lo, hi, varB, reason;
      if (kind === 'sma') {
        b = Math.sign(r) * Math.sqrt(syy / sxx);
        const B = t * t * (1 - r2) / df, e1 = Math.sqrt(B + 1) - Math.sqrt(B), e2 = Math.sqrt(B + 1) + Math.sqrt(B);
        [lo, hi] = b > 0 ? [b * e1, b * e2] : [b * e2, b * e1];
        varB = b * b * (1 - r2) / df;
      } else {
        b = (syy - sxx + disc) / (2 * sxy);
        const ratio = l2 > 0 ? l1 / l2 + l2 / l1 - 2 : Infinity, F = t * t;   // F(1, df, 1 - alpha) = t(df, 1 - alpha/2)^2
        const H = F / (ratio * df), th = Math.atan(b);
        if (4 * H < 1) {
          const ph = Math.asin(2 * Math.sqrt(H)) / 2;
          if (th - ph > -Math.PI / 2 && th + ph < Math.PI / 2) { lo = Math.tan(th - ph); hi = Math.tan(th + ph); } else reason = 'interval_not_bounded';
        } else reason = 'interval_not_bounded';
        varB = ratio === Infinity ? 0 : (1 + b * b) ** 2 / (ratio * df);
      }
      const a = my - b * mx;
      let sr = 0; for (let i = 0; i < n; i++) { const d = y[i] - b * x[i] - a; sr += d * d; } sr /= n - 1;
      const seA = Math.sqrt(sr / n + mx * mx * varB);
      const out = { method: kind, slope: b, slopeInterval: lo === undefined ? null : [lo, hi], ...(reason ? { slopeIntervalReason: reason } : {}),
        elevation: a, elevationSe: seA, elevationInterval: [a - t * seA, a + t * seA] };
      if (o.slope !== undefined) {
        if (kind === 'sma' && o.slope === 0) out.slopeTest = { value: 0, reason: 'sma_slope_test_needs_a_value_not_0' };
        else {
          const b0 = o.slope, u = y.map((v, i) => v - b0 * x[i]), w = kind === 'sma' ? y.map((v, i) => v + b0 * x[i]) : x.map((v, i) => v + b0 * y[i]);
          out.slopeTest = { value: b0, ...corrTest(u, w) };
        }
      }
      if (o.elevation !== undefined) {
        if (!(seA > 0)) out.elevationTest = { value: o.elevation, t: null, df, p: null, reason: 'points_on_one_line' };
        else { const tt = (a - o.elevation) / seA; out.elevationTest = { value: o.elevation, t: tt, df, p: dist.tTwoSided(tt, df) }; }
      }
      return out;
    };
    const fits = method === 'both' ? [fit('sma'), fit('ma')] : [fit(method)];
    return { ok: true, analysis: ID, n, level, log: lg, r, fits, names: { sma: 'standardised_major_axis_also_called_reduced_major_axis' },
      notGiven: ['measurement_error_adjustment'], groupsComparison: 'sma_groups' };
  }
  // SMA between groups (statistics batch 13, 8 Dec 2026): smaGroups({ x, y, group }, { log }).
  // Common slope (Warton and Weber 2002, Biom J 44: 161-174; Warton et al. 2006): with u = y - b x and v = y + b x, an SMA
  // slope b in group g means cor(u, v) = 0 there; for a fixed b the constrained maximum likelihood of each group's
  // bivariate normal is the diagonal covariance in (u, v), so the likelihood-ratio statistic is
  // LR(b) = sum_g -n_g log(1 - r_g(b)^2), r_g(b) = (syy - b^2 sxx) / sqrt((syy + b^2 sxx)^2 - 4 b^2 sxy^2) (moments of group g).
  // The common slope b_hat minimises LR (grid of 40 and Brent's method on log |b| between the smallest and largest group
  // slope, widened by a factor 2; the sign is that of the pooled within-group covariance); LR(b_hat) is referred to
  // chi-square on G - 1 df. Elevation and shift (Warton et al. 2006, section on several samples): one-way ANOVA F tests
  // across groups of the residual scores y - b_hat x (equal elevation) and of the axis scores y + b_hat x (no shift along
  // the common axis), with b_hat treated as known (the approximation Warton et al. describe); both are given only after
  // the common slope is accepted at options.alpha (default 0.05), else null with reason slopes_differ.
  // Refusals: as modelII, plus group_missing, bad_group, too_few_groups (2), too_few_in_group (3), slope_signs_differ,
  // bad_alpha, too_large (more than 1000 groups).
  function smaGroups(input, options = {}) {
    const id = 'sma_groups', q = plain(input) ? input : {}, o = plain(options) ? options : {};
    const lg = o.log === undefined ? 'none' : o.log;
    if (!['none', 'log10'].includes(lg)) return refuse(id, 'bad_log');
    const alpha = o.alpha === undefined ? 0.05 : o.alpha;
    if (!(fin(alpha) && alpha > 0 && alpha < 0.5)) return refuse(id, 'bad_alpha');
    const X = numbers(q.x), Y = numbers(q.y);
    if (X.reason) return refuse(id, X.reason, { column: 'x' });
    if (Y.reason) return refuse(id, Y.reason, { column: 'y' });
    let x = X.values, y = Y.values;
    if (x.length !== y.length) return refuse(id, 'lengths_differ');
    const n = x.length;
    if (n > 1e6) return refuse(id, 'too_large');
    if (!Array.isArray(q.group) && !ArrayBuffer.isView(q.group)) return refuse(id, 'group_missing');
    if (q.group.length !== n) return refuse(id, 'lengths_differ');
    if (lg === 'log10') {
      for (let i = 0; i < n; i++) if (!(x[i] > 0 && y[i] > 0)) return refuse(id, 'values_not_positive');
      x = x.map(Math.log10); y = y.map(Math.log10);
    }
    const index = new Map(), names = [], rows = [];
    for (let i = 0; i < n; i++) {
      const g = q.group[i];
      if (!((typeof g === 'string' && g.length > 0 && g.length <= 200 && g !== '__proto__') || Number.isInteger(g))) return refuse(id, 'bad_group', { row: i + 1 });
      const k = typeof g + ':' + g;
      if (!index.has(k)) { if (index.size >= 1000) return refuse(id, 'too_large', { groups: '> 1000' }); index.set(k, names.length); names.push(g); rows.push([]); }
      rows[index.get(k)].push(i);
    }
    const G = names.length;
    if (G < 2) return refuse(id, 'too_few_groups', { min: 2 });
    const mom = rows.map((ix, gi) => {
      const m = ix.length; let mx = 0, my = 0; for (const i of ix) { mx += x[i]; my += y[i]; } mx /= m; my /= m;
      let sxx = 0, syy = 0, sxy = 0; for (const i of ix) { const dx = x[i] - mx, dy = y[i] - my; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
      return { name: names[gi], n: m, mx, my, sxx: sxx / (m - 1), syy: syy / (m - 1), sxy: sxy / (m - 1) };
    });
    for (const g of mom) {
      if (g.n < 3) return refuse(id, 'too_few_in_group', { group: g.name, min: 3 });
      if (!(g.sxx > 0 && g.syy > 0)) return refuse(id, 'no_spread', { group: g.name });
      if (!(Math.abs(g.sxy) > 1e-12 * Math.sqrt(g.sxx * g.syy))) return refuse(id, 'no_correlation', { group: g.name });
    }
    let pooled = 0; for (const g of mom) pooled += (g.n - 1) * g.sxy;
    const sign = pooled > 0 ? 1 : -1;
    if (mom.some(g => Math.sign(g.sxy) !== sign)) return refuse(id, 'slope_signs_differ');
    const slopes = mom.map(g => sign * Math.sqrt(g.syy / g.sxx));
    const rOf = (g, b) => { const b2 = b * b, den = (g.syy + b2 * g.sxx) ** 2 - 4 * b2 * g.sxy * g.sxy; return den > 0 ? (g.syy - b2 * g.sxx) / Math.sqrt(den) : 1; };
    const LR = lb => { const b = sign * Math.exp(lb); let s = 0; for (const g of mom) { const r = rOf(g, b); s += -g.n * Math.log(Math.max(1 - r * r, 1e-300)); } return s; };
    let lo = Infinity, hi = -Infinity; for (const b of slopes) { const v = Math.log(Math.abs(b)); if (v < lo) lo = v; if (v > hi) hi = v; }
    const best = gridBrent(LR, lo - Math.LN2, hi + Math.LN2, 40);
    // convergence check: a second search on a narrower bracket must agree
    const again = brentMin(LR, best.x - 0.05, best.x + 0.05, 1e-12);
    if (!(Math.abs(again.x - best.x) < 1e-6 && Number.isFinite(best.f))) return refuse(id, 'slope_search_failed');
    const b = sign * Math.exp(Math.min(best.f, again.f) === again.f ? again.x : best.x), lr = Math.min(best.f, again.f);
    // the test statistic uses Warton et al. (2006)'s Bartlett weights n_g - 2.5 at the common slope (smatr's slope.com form):
    // the plain n-weighted likelihood ratio rejects far too often in small groups (science review of batch 13)
    let lrB = 0; for (const g of mom) { const r = rOf(g, b); lrB += -(g.n - 2.5) * Math.log(Math.max(1 - r * r, 1e-300)); }
    const p = dist.chi2Sf(lrB, G - 1);
    const anova = score => {
      let tot = 0; for (let i = 0; i < n; i++) tot += score(i); const gm = tot / n;
      let ssb = 0, ssw = 0;
      for (const ix of rows) { let m = 0; for (const i of ix) m += score(i); m /= ix.length; ssb += ix.length * (m - gm) ** 2; for (const i of ix) ssw += (score(i) - m) ** 2; }
      const d1 = G - 1, d2 = n - G;
      if (!(ssw > 0)) return { f: null, df: [d1, d2], p: null, reason: 'no_spread_within_groups' };
      const f = (ssb / d1) / (ssw / d2); return { f, df: [d1, d2], p: dist.fSf(f, d1, d2) };
    };
    const common = p >= alpha;
    return {
      method: 'sma_common_slope_likelihood_ratio', log: lg, groups: mom.map((g, i) => ({ name: g.name, n: g.n, slope: slopes[i], elevation: g.my - slopes[i] * g.mx })),
      commonSlope: b, slopeTest: { lr: lrB, df: G - 1, p, weights: 'n_minus_2.5_bartlett' }, alpha,
      elevationTest: common ? { ...anova(i => y[i] - b * x[i]), elevations: rows.map(ix => { let m = 0; for (const i of ix) m += y[i] - b * x[i]; return m / ix.length; }) } : null,
      shiftTest: common ? anova(i => y[i] + b * x[i]) : null,
      ...(common ? {} : { reason: 'slopes_differ' }), slopeTreatedAsKnownInElevationAndShift: true,
    };
  }
  return { modelII, smaGroups };
}

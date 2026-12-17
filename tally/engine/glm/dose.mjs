// Tally quantal dose-response: the dose giving p percent response (LDp, EDp) from a binomial GLM,
// as R's MASS::dose.p, with three intervals. Clean-room from the formulas (Finney 1971, Probit
// Analysis, ch. 4; Collett 2003, Modelling Binary Data, 4.2; Venables and Ripley 2002, 7.2).
// Usage: const dose = createDose({ glm, dist }); glm from ./glm.mjs (createGlm), dist from ../lm/boost-dist.mjs.
//
// Model: eta = alpha_g + beta x, x the dose column on the scale given (usually log dose), one
// intercept per group (common slope) or one intercept with no groups. Fitted by glm.fit only.
// LDp_g = (link(p/100) - alpha_g) / beta.
//   se (delta, as dose.p): se^2 = (v_aa + 2 LD v_ab + LD^2 v_bb) / beta^2, v the coefficient covariance.
//   wald: LD -/+ z se (information line).
//   fieller: the theta with (alpha - eta0 + beta theta)^2 = z^2 (v_aa + 2 theta v_ab + theta^2 v_bb);
//     a bounded interval only when beta^2 > z^2 v_bb (the slope differs from 0 at the level), otherwise
//     both sides 'open'.
//   profile (the reported interval): refit with LDp_g held at v, i.e. alpha_g = eta0 - beta v (x shifted
//     by v and eta0 on the offset for group g), and find where the deviance rises by chi2(1; level)
//     = z^2, by Brent. 'open' when no crossing within 1000 x max(|LD|, se) of the estimate;
//     'notComputed' when a refit fails or finds a lower deviance than the fit.
// Fixed dispersion only (binomial); z = normal quantile. p is a percentage, as nls.ed.

const STATE = { VALUE: 'value', OPEN: 'open', NOT_COMPUTED: 'notComputed' };
export { STATE };

function brent(f, a, b, fa, fb, tol) {
  let c = a, fc = fa, d = b - a, e = d;
  for (let k = 0; k < 200; k++) {
    if (fb * fc > 0) { c = a; fc = fa; d = e = b - a; }
    if (Math.abs(fc) < Math.abs(fb)) { a = b; b = c; c = a; fa = fb; fb = fc; fc = fa; }
    const m = 0.5 * (c - b);
    if (Math.abs(m) <= tol || fb === 0) return b;
    if (Math.abs(e) >= tol && Math.abs(fa) > Math.abs(fb)) {
      const s = fb / fa;
      let p, q;
      if (a === c) { p = 2 * m * s; q = 1 - s; } else {
        const r = fb / fc, t = fa / fc;
        p = s * (2 * m * t * (t - r) - (b - a) * (r - 1)); q = (t - 1) * (r - 1) * (s - 1);
      }
      if (p > 0) q = -q; else p = -p;
      if (2 * p < Math.min(3 * m * q - Math.abs(tol * q), Math.abs(e * q))) { e = d; d = p / q; } else { d = m; e = d; }
    } else { d = m; e = d; }
    a = b; fa = fb;
    b += Math.abs(d) > tol ? d : (m > 0 ? tol : -tol);
    fb = f(b);
    if (!Number.isFinite(fb)) return NaN;
  }
  return b;
}

export function createDose({ glm, dist }) {
  if (!glm || typeof glm.fit !== 'function' || !dist || typeof dist.normInv !== 'function') throw new TypeError('createDose: needs { glm, dist }');
  const LINKS = { logit: p => Math.log(p / (1 - p)), probit: p => dist.normInv(p), cloglog: p => Math.log(-Math.log1p(-p)) };
  const fin = v => typeof v === 'number' && Number.isFinite(v);

  /**
   * ld({ x, dead, n, group, link, p, level, logBase }) ->
   *   { ok: true, slope: { estimate, se }, deviance, groups: [{ group, estimate, se, wald, fieller, profile, dose }] }
   *   or { ok: false, reason }.
   * x: dose (on the scale the model is linear in, e.g. log2 dose); dead, n: responders and trials per
   * row; group (optional): a label per row (common slope, one intercept each); link: logit (default),
   * probit or cloglog; p: percentage (0, 100), default 50; level default 0.95. logBase (optional):
   * when x = log_base(dose), dose: the estimate and every limit as base^value. p not a number: TypeError.
   */
  function ld(spec) {
    if (spec === null || typeof spec !== 'object') throw new TypeError('ld: needs a specification object');
    const p = spec.p ?? 50;
    if (typeof p !== 'number') throw new TypeError('ld: p must be a number');
    const link = spec.link ?? 'logit', level = spec.level ?? 0.95;
    if (!Object.hasOwn(LINKS, link)) return { ok: false, reason: 'unknown-link' };
    if (!(p > 0 && p < 100)) return { ok: false, reason: 'bad-p' };
    if (!(fin(level) && level > 0 && level < 1)) return { ok: false, reason: 'bad-level' };
    if (spec.logBase != null && !(fin(spec.logBase) && spec.logBase > 0 && spec.logBase !== 1)) return { ok: false, reason: 'bad-log-base' };
    const { x, dead, n } = spec, m = Array.isArray(x) ? x.length : -1;
    const okCol = a => Array.isArray(a) && a.length === m && a.every(fin);
    if (m < 2 || !okCol(x) || !okCol(dead) || !okCol(n) || n.some((v, i) => !(v > 0) || dead[i] < 0 || dead[i] > v)) return { ok: false, reason: 'bad-data' };
    const grp = spec.group == null ? null : spec.group;
    if (grp !== null && !(Array.isArray(grp) && grp.length === m && (grp.every(g => typeof g === 'string') || grp.every(fin)))) return { ok: false, reason: 'bad-data' };   // one label type: 1 and '1' are never merged
    const labels = grp ? [...new Set(grp.map(String))] : [null];
    const eta0 = LINKS[link](p / 100), z = dist.normInv(1 - (1 - level) / 2), cut = z * z;

    // indicator columns g0, g1, ... (no intercept) or one intercept; dose column 'x'
    const ind = labels.map(l => (grp ? grp.map(g => (String(g) === l ? 1 : 0)) : null));
    const gname = k => 'g' + k;
    function fitWith(xcol, offset, dropGroup) {
      const data = { y: dead, n, x: xcol };
      const terms = ['x'];
      if (grp) labels.forEach((_, k) => { if (k !== dropGroup) { data[gname(k)] = ind[k]; terms.push(gname(k)); } });
      const model = { response: 'y', trials: 'n', terms, intercept: !grp && dropGroup !== 0, family: 'binomial', link };
      if (offset) model.offset = offset;
      try { return glm.fit(model, data); } catch { return { ok: false, reason: 'fit-error' }; }
    }
    const f = fitWith(x, null, -1);
    if (!f.ok) return { ok: false, reason: f.reason || 'not-converged' };
    const ib = f.names.indexOf('x');
    const ia = labels.map((_, k) => f.names.indexOf(grp ? gname(k) : '(Intercept)'));
    if (ib < 0 || ia.some(j => j < 0) || (f.aliased && f.aliased.length)) return { ok: false, reason: 'rank-lost' };
    const beta = f.coefficients[ib], vbb = f.cov[ib][ib];
    if (!(beta !== 0 && Number.isFinite(beta))) return { ok: false, reason: 'no-slope' };
    const toDose = v => (spec.logBase == null || v == null ? null : spec.logBase ** v);
    const val = v => ({ state: STATE.VALUE, value: v }), open = { state: STATE.OPEN, value: null }, nc = { state: STATE.NOT_COMPUTED, value: null };

    const groups = labels.map((label, k) => {
      const a = f.coefficients[ia[k]], vaa = f.cov[ia[k]][ia[k]], vab = f.cov[ia[k]][ib];
      const est = (eta0 - a) / beta;
      const se = Math.sqrt(vaa + 2 * est * vab + est * est * vbb) / Math.abs(beta);
      const wald = { lo: est - z * se, hi: est + z * se };
      // Fieller
      const u = a - eta0, A = beta * beta - cut * vbb, B = u * beta - cut * vab, C = u * u - cut * vaa;
      let fieller;
      if (A > 0) {
        const disc = B * B - A * C, r = Math.sqrt(Math.max(disc, 0));
        const t1 = (-B - r) / A, t2 = (-B + r) / A;
        fieller = { lo: val(Math.min(t1, t2)), hi: val(Math.max(t1, t2)) };
      } else fieller = { lo: open, hi: open };
      // profile: deviance with LDp of this group held at v, minus the fit's deviance, minus the cutoff
      const g = v => {
        const xs = x.map((xi, i) => (grp ? (ind[k][i] ? xi - v : xi) : xi - v));
        const off = x.map((_, i) => (grp ? (ind[k][i] ? eta0 : 0) : eta0));
        const r = fitWith(xs, off, grp ? k : 0);
        if (!r.ok) return NaN;
        const dd = r.deviance - f.deviance;
        if (dd < -1e-9 * Math.max(1, f.deviance)) return NaN;
        return dd - cut;
      };
      const span = 1000 * Math.max(Math.abs(est), se);
      const side = dir => {
        let aV = est, fa = -cut, h = Number.isFinite(se) && se > 0 ? se : 0.1 * Math.max(1, Math.abs(est)), retries = 0;
        for (let it = 0; it < 200; it++) {
          let bV = aV + dir * h, last = false;
          if (Math.abs(bV - est) >= span) { bV = est + dir * span; last = true; }
          const fb = g(bV);
          if (!Number.isFinite(fb)) { if (++retries > 12) return nc; h /= 2; continue; }
          if (fb > 0) {
            const root = brent(g, aV, bV, fa, fb, 1e-13 * Math.max(1, Math.abs(bV)));
            return Number.isFinite(root) ? val(root) : nc;
          }
          if (last) return open;
          aV = bV; fa = fb; h *= 2;
        }
        return nc;
      };
      const profile = { lo: side(-1), hi: side(1) };
      const out = { group: label, estimate: est, se, wald, fieller, profile };
      if (spec.logBase != null) {
        // base < 1 reverses the order: the dose-scale lo is base^(upper limit)
        const lim = s => ({ state: s.state, value: toDose(s.value) }), dn = spec.logBase < 1;
        const pair = (lo, hi) => (dn ? { lo: lim(hi), hi: lim(lo) } : { lo: lim(lo), hi: lim(hi) });
        out.dose = { estimate: toDose(est), wald: dn ? { lo: toDose(wald.hi), hi: toDose(wald.lo) } : { lo: toDose(wald.lo), hi: toDose(wald.hi) }, fieller: pair(fieller.lo, fieller.hi), profile: pair(profile.lo, profile.hi) };
      }
      return out;
    });
    return { ok: true, p, link, level, warnings: (f.warnings || []).slice(), slope: { estimate: beta, se: Math.sqrt(vbb) }, deviance: f.deviance, logLik: f.logLik, groups };
  }

  return { ld };
}

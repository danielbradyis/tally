# Dev only: writes reference_variances.json for variances.test.mjs (1.18, 1.19). Needs SciPy, NumPy (BSD; numbers only).
# F test and one-variance chi-square: SciPy's F and chi-square distributions (the formulas of R var.test and
# EnvStats varTest). Bonett (2006): written here from the published formula (Minitab white paper "Bonett's method"),
# with SciPy trim_mean and brentq; no library offers it, so this is an independent transcription, not third-party output.
# Also prints a Monte Carlo coverage check of the Bonett interval (evidence for NOTES.md). Run: python3 test/make_reference_variances.py
import json, math, os, sys
import numpy as np, scipy, scipy.stats as st
from scipy.optimize import brentq

rng = np.random.default_rng(20261126)
def r(a): return [float(round(v, 6)) for v in a]
samples = {
  "normal_12_15": (r(rng.normal(10, 2, 12)), r(rng.normal(10, 3, 15))),
  "unequal_7_23": (r(rng.normal(0, 1, 7)), r(rng.normal(5, 1.5, 23))),
  "heavy_t3_30_25": (r(rng.standard_t(3, 30)), r(2 * rng.standard_t(3, 25))),
  "small_5_6": (r(rng.normal(0, 1, 5)), r(rng.normal(0, 1, 6))),
  "skewed_40_40": (r(rng.lognormal(0, 0.8, 40)), r(rng.lognormal(0, 0.5, 40))),
}

def ftest(x, y, alt, level, ratio0):
    v1, v2 = np.var(x, ddof=1), np.var(y, ddof=1); d1, d2 = len(x) - 1, len(y) - 1
    est = v1 / v2; F = est / ratio0; a = 1 - level
    lo_t, up_t = st.f.cdf(F, d1, d2), st.f.sf(F, d1, d2)
    p = {"less": lo_t, "greater": up_t}.get(alt, min(1, 2 * min(lo_t, up_t)))
    t = a / 2 if alt == "two-sided" else a
    lo = 0.0 if alt == "less" else est / st.f.ppf(1 - t, d1, d2)
    hi = math.inf if alt == "greater" else est / st.f.ppf(t, d1, d2)
    return est, F, p, lo, hi

def bonett(x, y, alt, level, ratio0):
    x, y = np.asarray(x), np.asarray(y); n1, n2 = len(x), len(y)
    v1, v2 = np.var(x, ddof=1), np.var(y, ddof=1); est = v1 / v2
    m1 = st.trim_mean(x, 1 / (2 * math.sqrt(n1 - 4))); m2 = st.trim_mean(y, 1 / (2 * math.sqrt(n2 - 4)))
    g = (n1 + n2) * (np.sum((x - m1) ** 4) + np.sum((y - m2) ** 4)) / ((n1 - 1) * v1 + (n2 - 1) * v2) ** 2
    se = math.sqrt((g - (n1 - 3) / n1) / (n1 - 1) + (g - (n2 - 3) / n2) / (n2 - 1))
    c = lambda z: (n1 / (n1 - z)) / (n2 / (n2 - z))
    a = 1 - level
    if alt == "two-sided":
        z = st.norm.ppf(1 - a / 2); lo, hi = math.exp(math.log(c(z) * est) - z * se), math.exp(math.log(c(z) * est) + z * se)
    elif alt == "greater":
        z = st.norm.ppf(1 - a); lo, hi = math.exp(math.log(c(z) * est) - z * se), math.inf
    else:
        z = st.norm.ppf(1 - a); lo, hi = 0.0, math.exp(math.log(c(z) * est) + z * se)
    zm = min(38, min(n1, n2) * (1 - 1e-9))
    def root(h):  # the root nearest 0 (c(z) grows without bound as z nears n, so a far root is not the P value)
        d = 1 if h(0) > 0 else -1; z = 0.0
        while abs(z + d * 0.05) < zm and h(z + d * 0.05) * h(0) > 0: z += d * 0.05
        b = z + d * 0.05
        return brentq(h, min(z, b), max(z, b), xtol=1e-14)
    zu = root(lambda z: math.log(c(z) * est / ratio0) - z * se)
    zl = root(lambda z: -math.log(c(z) * est / ratio0) - z * se)
    pu, pl = st.norm.sf(zu), st.norm.sf(zl)
    p = {"less": pl, "greater": pu}.get(alt, min(1, 2 * min(pl, pu)))
    return lo, hi, p, se, g

cases = []
for name, (x, y) in samples.items():
    for alt, level, ratio0 in [("two-sided", 0.95, 1), ("greater", 0.9, 1), ("less", 0.95, 2.5), ("two-sided", 0.99, 0.4)]:
        est, F, p, lo, hi = ftest(x, y, alt, level, ratio0)
        e = {"ratio": est, "f.statistic": F, "f.p": p, "f.ci.0": lo, "f.ci.1": hi}
        bl, bh, bp, bse, g = bonett(x, y, alt, level, ratio0)
        e.update({"bonett.ci.0": bl, "bonett.ci.1": bh, "bonett.p": bp, "bonett.se": bse, "bonett.pooledKurtosis": g})
        cases.append({"id": f"two.{name}.{alt}.{level}.{ratio0}", "fn": "twoVariances", "args": [x, y],
                      "options": {"alternative": alt, "level": level, "ratio": ratio0},
                      "expect": {k: float(v) for k, v in e.items() if math.isfinite(v)}})
for name, (x, _) in samples.items():
    for alt, level, v0 in [("two-sided", 0.95, 4.0), ("greater", 0.9, 1.0), ("less", 0.99, 9.0)]:
        n = len(x); v = np.var(x, ddof=1); chi = (n - 1) * v / v0; a = 1 - level
        lt, ut = st.chi2.cdf(chi, n - 1), st.chi2.sf(chi, n - 1)
        p = {"less": lt, "greater": ut}.get(alt, min(1, 2 * min(lt, ut)))
        t = a / 2 if alt == "two-sided" else a
        lo = 0.0 if alt == "less" else (n - 1) * v / st.chi2.ppf(1 - t, n - 1)
        hi = math.inf if alt == "greater" else (n - 1) * v / st.chi2.ppf(t, n - 1)
        e = {"variance": v, "statistic": chi, "p": p, "ci.0": lo, "ci.1": hi}
        cases.append({"id": f"one.{name}.{alt}.{level}.{v0}", "fn": "oneVariance", "args": [x],
                      "options": {"alternative": alt, "level": level, "variance": v0},
                      "expect": {k: float(v) for k, v in e.items() if math.isfinite(v)}})
json.dump({"made_by": f"SciPy {scipy.__version__}, NumPy {np.__version__}", "cases": cases},
          open(os.path.join(os.path.dirname(__file__), "reference_variances.json"), "w"), indent=1)

if "--coverage" in sys.argv:  # Monte Carlo coverage of the 95% intervals, true ratio 1
    for label, gen in [("normal", lambda n: rng.normal(0, 1, n)), ("t5", lambda n: rng.standard_t(5, n)),
                       ("lognormal0.5", lambda n: rng.lognormal(0, 0.5, n))]:
        for n1, n2 in [(15, 15), (10, 30)]:
            hb = hf = 0; R = 4000
            for _ in range(R):
                x, y = gen(n1), gen(n2)
                lo, hi, *_ = bonett(x, y, "two-sided", 0.95, 1); hb += lo <= 1 <= hi
                _, _, _, lo, hi = ftest(x, y, "two-sided", 0.95, 1); hf += lo <= 1 <= hi
            print(f"{label} n=({n1},{n2}) coverage Bonett {hb / R:.3f}  F {hf / R:.3f}  (R={R})")

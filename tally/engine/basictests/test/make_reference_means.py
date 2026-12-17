# Dev only: writes reference_means.json for means.test.mjs (2.13 Yuen, 2.14 Z). Needs SciPy, NumPy, statsmodels (BSD; numbers only).
# Yuen: SciPy ttest_ind(trim=..., equal_var=False) and its confidence_interval(); trim 0 is Welch (also checked against
# statsmodels CompareMeans). Z with known sigma: SciPy normal distribution (statsmodels ztest estimates sigma, so it is
# not the same test). Run: python3 test/make_reference_means.py
import json, math, os
import numpy as np, scipy, scipy.stats as st, statsmodels
from statsmodels.stats.weightstats import DescrStatsW, CompareMeans

rng = np.random.default_rng(20261127)
def r(a): return [float(round(v, 6)) for v in a]
samples = {
  "normal_10_11": (r(rng.normal(5, 1, 10)), r(rng.normal(6, 2, 11))),
  "outliers_20_17": (r(np.r_[rng.normal(0, 1, 18), [9.5, 14.0]]), r(np.r_[rng.normal(1, 1, 16), [-8.0]])),
  "skewed_33_8": (r(rng.lognormal(0, 1, 33)), r(rng.lognormal(0.7, 1, 8))),
  "fractional_g_7_13": (r(rng.normal(0, 1, 7)), r(rng.normal(0, 1, 13))),
}
cases = []
for name, (x, y) in samples.items():
    for trim, alt, level, delta in [(0.2, "two-sided", 0.95, 0), (0.1, "greater", 0.9, 0), (0.25, "less", 0.99, 0.5), (0.0, "two-sided", 0.95, 0)]:
        yy = [v + delta for v in y]  # SciPy has no null difference: shift y so that x - (y + delta) is tested against 0
        res = st.ttest_ind(x, yy, trim=trim, equal_var=False, alternative=alt)
        ci = res.confidence_interval(confidence_level=level)
        e = {"statistic": res.statistic, "p": res.pvalue, "df": res.df, "ci.0": ci.low + delta, "ci.1": ci.high + delta,
             "difference": st.trim_mean(x, trim) - st.trim_mean(y, trim)}
        if trim == 0:
            cm = CompareMeans(DescrStatsW(x), DescrStatsW(yy))
            tt = cm.ttest_ind(usevar="unequal", alternative={"two-sided": "two-sided", "less": "smaller", "greater": "larger"}[alt])
            assert abs(tt[0] - res.statistic) < 1e-10 and abs(tt[1] - res.pvalue) < 1e-12
        cases.append({"id": f"yuen.{name}.{trim}.{alt}.{level}.{delta}", "fn": "yuen", "args": [x, y],
                      "options": {"trim": trim, "alternative": alt, "level": level, "delta": delta},
                      "expect": {k: float(v) for k, v in e.items() if math.isfinite(v)}})
for name, (x, _) in samples.items():
    for sigma, mu, alt, level in [(1.0, 5.0, "two-sided", 0.95), (2.5, 0.0, "greater", 0.9), (0.7, 1.0, "less", 0.99)]:
        n = len(x); m = float(np.mean(x)); se = sigma / math.sqrt(n); z = (m - mu) / se; a = 1 - level
        p = {"less": st.norm.cdf(z), "greater": st.norm.sf(z)}.get(alt, 2 * st.norm.sf(abs(z)))
        zc = st.norm.ppf(1 - (a / 2 if alt == "two-sided" else a))
        lo = -math.inf if alt == "less" else m - zc * se; hi = math.inf if alt == "greater" else m + zc * se
        e = {"mean": m, "statistic": z, "p": p, "ci.0": lo, "ci.1": hi}
        cases.append({"id": f"z.{name}.{sigma}.{mu}.{alt}.{level}", "fn": "zTest", "args": [x],
                      "options": {"sigma": sigma, "mu": mu, "alternative": alt, "level": level},
                      "expect": {k: float(v) for k, v in e.items() if math.isfinite(v)}})
json.dump({"made_by": f"SciPy {scipy.__version__}, statsmodels {statsmodels.__version__}", "cases": cases},
          open(os.path.join(os.path.dirname(__file__), "reference_means.json"), "w"), indent=1)

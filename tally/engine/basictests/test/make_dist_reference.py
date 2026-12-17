# Dev only: writes dist_reference.json for dist.test.mjs (S0: the distribution functions basictests uses).
# Needs SciPy (BSD; numbers only). Run: python3 test/make_dist_reference.py
import json, os, scipy, scipy.stats as st
cases = []
def add(fn, args, want): cases.append({"fn": fn, "args": list(args), "want": float(want)})
for x in [-3.5, -1.96, 0.3, 2.5758]:
    add("norm_cdf", [x], st.norm.cdf(x)); add("norm_sf", [x], st.norm.sf(x))
for p in [0.001, 0.025, 0.5, 0.975, 0.9995]: add("norm_quantile", [p], st.norm.ppf(p))
for x, df in [(2.1, 3), (-0.7, 9.4), (4.2, 57.25), (1.5, 1)]:
    add("t_cdf", [x, df], st.t.cdf(x, df)); add("t_sf", [x, df], st.t.sf(x, df))
for p, df in [(0.975, 3), (0.995, 11.7), (0.025, 40)]: add("t_quantile", [p, df], st.t.ppf(p, df))
for x, a, b in [(2.3, 9, 14), (0.4, 4, 25.5), (7.1, 1, 3)]:
    add("f_cdf", [x, a, b], st.f.cdf(x, a, b)); add("f_sf", [x, a, b], st.f.sf(x, a, b))
for p, a, b in [(0.025, 9, 14), (0.975, 9, 14), (0.5, 3, 7)]: add("f_quantile", [p, a, b], st.f.ppf(p, a, b))
for x, df in [(3.2, 4), (25.0, 11), (0.05, 1), (140.0, 120)]:
    add("chi2_cdf", [x, df], st.chi2.cdf(x, df)); add("chi2_sf", [x, df], st.chi2.sf(x, df))
for p, df in [(0.025, 9), (0.975, 9), (0.001, 2), (0.999, 60)]: add("chi2_quantile", [p, df], st.chi2.ppf(p, df))
json.dump({"made_by": f"SciPy {scipy.__version__}", "cases": cases},
          open(os.path.join(os.path.dirname(__file__), "dist_reference.json"), "w"), indent=1)

# Dev only: writes reference_correlations.json for correlations.test.mjs (8.34). Needs SciPy, NumPy (BSD; numbers only).
# Fisher intervals of each correlation: SciPy pearsonr(...).confidence_interval() (raw-data cases) or arctanh/tanh with
# the SciPy normal quantile (summary cases). Steiger (1980) eq. 14 and Zou (2007) are written here from the papers
# (no SciPy or statsmodels function; R cocor is not available), so those parts are an independent transcription.
# --check adds Monte Carlo evidence: variance of z12 - z13 against Steiger's formula, the type I error of the
# Steiger test and the coverage of the Zou intervals. Run: python3 test/make_reference_correlations.py [--check]
import json, math, os, sys
import numpy as np, scipy, scipy.stats as st

rng = np.random.default_rng(20261128)
def r6(a): return [float(round(v, 6)) for v in a]
def pv(alt, z): return {"less": st.norm.cdf(z), "greater": st.norm.sf(z)}.get(alt, 2 * st.norm.sf(abs(z)))

def indep(r1, n1, r2, n2, alt, level, cis=None):
    a = 1 - level; zc = st.norm.ppf(1 - (a / 2 if alt == "two-sided" else a))
    z = (np.arctanh(r1) - np.arctanh(r2)) / math.sqrt(1 / (n1 - 3) + 1 / (n2 - 3))
    (l1, u1), (l2, u2) = cis or [(math.tanh(np.arctanh(r) - zc / math.sqrt(n - 3)), math.tanh(np.arctanh(r) + zc / math.sqrt(n - 3))) for r, n in [(r1, n1), (r2, n2)]]
    d = r1 - r2
    lo = d - math.sqrt((r1 - l1) ** 2 + (u2 - r2) ** 2); hi = d + math.sqrt((u1 - r1) ** 2 + (r2 - l2) ** 2)
    if alt == "less": lo = -2
    if alt == "greater": hi = 2
    return {"statistic": z, "p": pv(alt, z), "difference": d, "ci.0": lo, "ci.1": hi}

def dep(r12, r13, r23, n, alt, level, cis=None):
    a = 1 - level; zc = st.norm.ppf(1 - (a / 2 if alt == "two-sided" else a))
    rb = (r12 + r13) / 2
    psi = r23 * (1 - 2 * rb ** 2) - 0.5 * rb ** 2 * (1 - 2 * rb ** 2 - r23 ** 2)
    cb = psi / (1 - rb ** 2) ** 2
    z = (np.arctanh(r12) - np.arctanh(r13)) * math.sqrt(n - 3) / math.sqrt(2 - 2 * cb)
    c = ((r23 - 0.5 * r12 * r13) * (1 - r12 ** 2 - r13 ** 2 - r23 ** 2) + r23 ** 3) / ((1 - r12 ** 2) * (1 - r13 ** 2))
    (l1, u1), (l2, u2) = cis or [(math.tanh(np.arctanh(r) - zc / math.sqrt(n - 3)), math.tanh(np.arctanh(r) + zc / math.sqrt(n - 3))) for r in (r12, r13)]
    d = r12 - r13
    lo = d - math.sqrt((r12 - l1) ** 2 + (u2 - r13) ** 2 - 2 * c * (r12 - l1) * (u2 - r13))
    hi = d + math.sqrt((u1 - r12) ** 2 + (r13 - l2) ** 2 - 2 * c * (u1 - r12) * (r13 - l2))
    if alt == "less": lo = -2
    if alt == "greater": hi = 2
    return {"statistic": z, "p": pv(alt, z), "difference": d, "ci.0": lo, "ci.1": hi, "covarianceZ": cb, "correlationR": c}

cases = []
def add(id, inp, opts, e): cases.append({"id": id, "fn": "compareCorrelations", "args": [inp], "options": opts, "expect": {k: float(v) for k, v in e.items()}})
settings = [("two-sided", 0.95), ("greater", 0.9), ("less", 0.99)]
for r1, n1, r2, n2 in [(0.7, 305, 0.5, 210), (-0.31, 12, 0.42, 9), (0.05, 1000, 0.08, 40), (0.95, 25, 0.6, 25)]:
    for alt, lev in settings:
        add(f"indep.sum.{r1}.{n1}.{r2}.{n2}.{alt}.{lev}", {"r1": r1, "n1": n1, "r2": r2, "n2": n2}, {"alternative": alt, "level": lev}, indep(r1, n1, r2, n2, alt, lev))
for r12, r13, r23, n in [(0.6, 0.3, 0.4, 100), (0.2, -0.45, 0.1, 18), (0.85, 0.8, 0.9, 50), (-0.5, -0.1, -0.6, 300)]:
    for alt, lev in settings:
        add(f"dep.sum.{r12}.{r13}.{r23}.{n}.{alt}.{lev}", {"r12": r12, "r13": r13, "r23": r23, "n": n}, {"alternative": alt, "level": lev}, dep(r12, r13, r23, n, alt, lev))
# raw data: correlations and Fisher intervals from SciPy pearsonr
for k, (n1, n2) in enumerate([(30, 22), (8, 15)]):
    C = [[1, 0.6], [0.6, 1]]
    a = rng.multivariate_normal([0, 0], C, n1); b = rng.multivariate_normal([0, 0], [[1, 0.2], [0.2, 1]], n2)
    x1, y1, x2, y2 = r6(a[:, 0]), r6(a[:, 1]), r6(b[:, 0]), r6(b[:, 1])
    for alt, lev in settings:
        ts = lev if alt == "two-sided" else 1 - 2 * (1 - lev)
        p1, p2 = st.pearsonr(x1, y1), st.pearsonr(x2, y2)
        cis = [tuple(p.confidence_interval(confidence_level=ts)) for p in (p1, p2)]
        add(f"indep.raw.{k}.{alt}.{lev}", {"x1": x1, "y1": y1, "x2": x2, "y2": y2}, {"alternative": alt, "level": lev},
            {**indep(float(p1.statistic), n1, float(p2.statistic), n2, alt, lev, cis), "r1": p1.statistic, "r2": p2.statistic})
for k, n in enumerate([40, 11]):
    C = [[1, 0.5, 0.2], [0.5, 1, 0.3], [0.2, 0.3, 1]]
    d3 = rng.multivariate_normal([0, 0, 0], C, n); j, kk, h = r6(d3[:, 0]), r6(d3[:, 1]), r6(d3[:, 2])
    for alt, lev in settings:
        ts = lev if alt == "two-sided" else 1 - 2 * (1 - lev)
        p12, p13, p23 = st.pearsonr(j, kk), st.pearsonr(j, h), st.pearsonr(kk, h)
        cis = [tuple(p.confidence_interval(confidence_level=ts)) for p in (p12, p13)]
        add(f"dep.raw.{k}.{alt}.{lev}", {"j": j, "k": kk, "h": h}, {"alternative": alt, "level": lev},
            {**dep(float(p12.statistic), float(p13.statistic), float(p23.statistic), n, alt, lev, cis), "r12": p12.statistic, "r23": p23.statistic})
json.dump({"made_by": f"SciPy {scipy.__version__}, NumPy {np.__version__}", "cases": cases},
          open(os.path.join(os.path.dirname(__file__), "reference_correlations.json"), "w"), indent=1)

if "--check" in sys.argv:
    R = 20000
    for rho, r23, n in [(0.5, 0.4, 30), (0.3, 0.8, 60), (0.7, 0.1, 20)]:
        C = np.array([[1, rho, rho], [rho, 1, r23], [rho, r23, 1]])
        diff, rej, cov = [], 0, 0
        for _ in range(R):
            d3 = rng.multivariate_normal([0, 0, 0], C, n); m = np.corrcoef(d3.T)
            diff.append(np.arctanh(m[0, 1]) - np.arctanh(m[0, 2]))
            o = dep(m[0, 1], m[0, 2], m[1, 2], n, "two-sided", 0.95); rej += o["p"] < 0.05; cov += o["ci.0"] <= 0 <= o["ci.1"]
        rb = rho; psi = r23 * (1 - 2 * rb ** 2) - 0.5 * rb ** 2 * (1 - 2 * rb ** 2 - r23 ** 2); cb = psi / (1 - rb ** 2) ** 2
        print(f"dep rho={rho} r23={r23} n={n}: var(z12-z13)(n-3) sim {np.var(diff) * (n - 3):.3f} formula {2 - 2 * cb:.3f}; "
              f"Steiger type I {rej / R:.4f}; Zou coverage {cov / R:.4f} (R={R})")
    for r1, r2, n1, n2 in [(0.6, 0.2, 25, 40), (0.8, 0.8, 15, 15)]:
        cov = 0; dtrue = r1 - r2
        for _ in range(R):
            a = np.corrcoef(rng.multivariate_normal([0, 0], [[1, r1], [r1, 1]], n1).T)[0, 1]
            b = np.corrcoef(rng.multivariate_normal([0, 0], [[1, r2], [r2, 1]], n2).T)[0, 1]
            o = indep(a, n1, b, n2, "two-sided", 0.95); cov += o["ci.0"] <= dtrue <= o["ci.1"]
        print(f"indep r1={r1} r2={r2} n=({n1},{n2}): Zou coverage {cov / R:.4f} (R={R})")

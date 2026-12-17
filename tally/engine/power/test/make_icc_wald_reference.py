# Wald (1940) exact interval for the ICC with unequal group sizes, with the Searle n0 and Thomas-Hultquist (1978) intervals for
# comparison: an independent implementation (numpy, scipy brentq) and a seeded coverage grid; also the empirical SD of the ANOVA
# estimate against Smith's (1956) SE and Smith's SE times sqrt(N / (N - 1)) (Fisher's at equal sizes). MIT, Copyright (c) 2026 Daniel Brady.
# Run: python3 test/make_icc_wald_reference.py > test/icc_wald_reference.json   (a few minutes)
# Wald 1940 (Ann Math Stat 11:96); Burdick and Graybill 1992, Confidence Intervals on Variance Components, section 6.2:
# with theta = s_a^2 / s_e^2 and w_i = n_i / (1 + n_i theta), H(theta) = sum w_i (ybar_i - ybar_w)^2 / ((k - 1) MSW) ~ F(k - 1, N - k)
# exactly at the true theta, and H decreases in theta. In rho = theta / (1 + theta): w_i = n_i (1 - rho) / (1 + (n_i - 1) rho).
import json, sys
import numpy as np
from scipy.stats import f as fdist
from scipy.optimize import brentq

def stats(groups):
    k = len(groups); ns = np.array([len(g) for g in groups], float); N = ns.sum()
    means = np.array([np.mean(g) for g in groups]); grand = np.concatenate(groups).mean()
    msb = np.sum(ns * (means - grand) ** 2) / (k - 1)
    msw = sum(np.sum((np.asarray(g) - m) ** 2) for g, m in zip(groups, means)) / (N - k)
    return k, ns, N, means, msb, msw

def H(rho, ns, means, k, msw):
    w = ns * (1 - rho) / (1 + (ns - 1) * rho); yw = np.sum(w * means) / np.sum(w)
    return np.sum(w * (means - yw) ** 2) / ((k - 1) * msw)

def wald(groups, conf=0.95):
    k, ns, N, means, msb, msw = stats(groups); a = (1 - conf) / 2
    hi, lo = fdist.isf(a, k - 1, N - k), fdist.ppf(a, k - 1, N - k)
    floor = -1 / (ns.max() - 1); start = floor + 1e-9 * (1 - floor); top = 1 - 1e-12
    def root(c):
        if H(start, ns, means, k, msw) <= c: return floor
        return brentq(lambda r: H(r, ns, means, k, msw) - c, start, top, xtol=1e-15, rtol=1e-15, maxiter=500)
    return [root(hi), root(lo)]

def searle_th(groups, conf=0.95):
    k, ns, N, means, msb, msw = stats(groups); a = (1 - conf) / 2; d1, d2 = k - 1, N - k
    n0 = (N - np.sum(ns ** 2) / N) / (k - 1); F = msb / msw; hi = fdist.isf(a, d1, d2); lo = fdist.ppf(a, d1, d2)
    floor = -1 / (ns.max() - 1); cl = lambda v: min(max(v, floor), 1.0)
    lim = lambda Fs, s: [cl((Fs / hi - 1) / (Fs / hi + s - 1)), cl((Fs / lo - 1) / (Fs / lo + s - 1))]
    nh = k / np.sum(1 / ns); Fth = nh * np.sum((means - means.mean()) ** 2) / (k - 1) / msw
    return (msb - msw) / (msb + (n0 - 1) * msw), lim(F, n0), lim(Fth, nh)

def smith_se(r, ns):
    k = len(ns); N = ns.sum(); s2 = np.sum(ns ** 2); s3 = np.sum(ns ** 3); n0 = (N - s2 / N) / (k - 1)
    v = 2 * (1 - r) ** 2 / n0 ** 2 * ((1 + r * (n0 - 1)) ** 2 / (N - k)
        + ((k - 1) * (1 - r) * (1 + r * (2 * n0 - 1)) + r * r * (s2 - 2 * s3 / N + s2 * s2 / N ** 2)) / (k - 1) ** 2)
    return np.sqrt(v)

def sim(rng, sizes, rho):
    return [rng.normal(0, np.sqrt(rho)) + rng.normal(0, np.sqrt(1 - rho), n) for n in sizes]

designs = {
    "k10_skew": [2, 2, 2, 3, 3, 4, 5, 8, 10, 15],
    "k5_extreme": [2, 3, 5, 10, 30],
    "k20_with_ones": [1, 1, 1, 2, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 10, 12, 15, 20, 25],
    "k30_mild": [4, 5, 6, 7, 8] * 6,
    "k8_one_big": [3, 3, 3, 3, 3, 3, 3, 40],
    "k6_equal4": [4] * 6,
}
rhos = [0.0, 0.01, 0.05, 0.2, 0.5, 0.8]
reps = int(sys.argv[1]) if len(sys.argv) > 1 else 20000
rng = np.random.default_rng(20261120)
cov = []
for name, sizes in designs.items():
    ns = np.array(sizes, float); N = ns.sum()
    for rho in rhos:
        miss = {m: [0, 0] for m in ("wald", "searle", "th")}; width = {m: 0.0 for m in miss}; est = []
        for _ in range(reps):
            g = sim(rng, sizes, rho); icc, s, t = searle_th(g); w = wald(g); est.append(icc)
            for m, (L, U) in (("wald", w), ("searle", s), ("th", t)):
                if rho < L: miss[m][0] += 1
                if rho > U: miss[m][1] += 1
                width[m] += (U - L) / reps
        row = {"design": name, "sizes": sizes, "rho": rho, "reps": reps}
        for m in miss:
            row[m] = {"coverage": 1 - sum(miss[m]) / reps, "missLow": miss[m][0] / reps, "missHigh": miss[m][1] / reps, "meanWidth": width[m]}
        se = smith_se(rho, ns)
        row["se"] = {"empiricalSd": float(np.std(est, ddof=1)), "smith": float(se), "smithScaled": float(se * np.sqrt(N / (N - 1)))}
        cov.append(row)
        print(name, rho, *(round(row[m]["coverage"], 4) for m in miss), round(row["se"]["empiricalSd"], 4), round(se, 4), file=sys.stderr)

rng2 = np.random.default_rng(11)
cases = []
for cid, sizes, rho, conf in [("a", [2, 3, 5, 10, 30], 0.3, 0.95), ("b", designs["k20_with_ones"], 0.02, 0.9),
                              ("c", [3, 3, 3, 3, 3, 3, 3, 40], 0.6, 0.95), ("e", [2, 2, 2, 3, 3, 4, 5, 8, 10, 15], 0.0, 0.99),
                              ("f", [5, 5, 6, 6, 7, 30, 30], 0.9, 0.95)]:
    y = [list(map(float, np.round(g, 6))) for g in sim(rng2, sizes, rho)]
    w = wald([np.array(v) for v in y], conf)
    cases.append({"id": cid, "conf": conf, "y": y, "wald": w})
# Clamp: no group effect, one large group; H at the floor falls below the upper F point.
y = [[0.0, 1.0], [0.1, 0.9], [0.0, 1.1], [0.2, 0.8], [0.05, 0.95], [0.5, 0.4, 0.6, 0.45, 0.55, 0.5, 0.52, 0.48, 0.5, 0.51, 0.49, 0.5, 0.5, 0.47, 0.53, 0.5, 0.5, 0.5, 0.5, 0.5]]
cases.append({"id": "clamp", "conf": 0.95, "y": y, "wald": wald([np.array(v) for v in y])})
json.dump({"seed": 20261120, "reps": reps, "mcSe": float(np.sqrt(0.95 * 0.05 / reps)), "coverage": cov, "cases": cases}, sys.stdout, indent=1)

# Thomas-Hultquist (1978) and Searle n0 intervals for the ICC with unequal group sizes: an independent
# implementation (numpy, scipy) from the formulas, and a seeded coverage simulation. MIT, Copyright (c) 2026 Daniel Brady.
# Run: python3 test/make_icc_th_reference.py > test/icc_th_reference.json   (about 1 minute)
import json, sys
import numpy as np
from scipy.stats import f as fdist

def intervals(groups, conf=0.95):
    k = len(groups); ns = np.array([len(g) for g in groups], float); N = ns.sum()
    means = np.array([np.mean(g) for g in groups]); grand = np.concatenate(groups).mean()
    msb = np.sum(ns * (means - grand) ** 2) / (k - 1)
    msw = sum(np.sum((np.asarray(g) - m) ** 2) for g, m in zip(groups, means)) / (N - k)
    n0 = (N - np.sum(ns ** 2) / N) / (k - 1); a = (1 - conf) / 2; d1, d2 = k - 1, N - k
    F = msb / msw; hi = fdist.ppf(1 - a, d1, d2); lo = fdist.ppf(a, d1, d2)
    floor = -1 / (ns.max() - 1)
    def lim(Fs, size):
        L = (Fs / hi - 1) / (Fs / hi + size - 1); U = (Fs / lo - 1) / (Fs / lo + size - 1)
        cl = lambda v: min(max(v, floor), 1.0)
        return [cl(L), cl(U)]
    nh = k / np.sum(1 / ns); su2 = np.sum((means - means.mean()) ** 2) / (k - 1); Fth = nh * su2 / msw
    return {"icc": (msb - msw) / (msb + (n0 - 1) * msw), "searle": lim(F, n0), "th": lim(Fth, nh), "n0": n0, "nh": nh, "Fth": Fth}

def sim_group(rng, sizes, rho):
    return [rng.normal(0, np.sqrt(rho)) + rng.normal(0, np.sqrt(1 - rho), n) for n in sizes]

designs = {
    "k10_skew": [2, 2, 2, 3, 3, 4, 5, 8, 10, 15],
    "k5_extreme": [2, 3, 5, 10, 30],
    "k20_with_ones": [1, 1, 1, 2, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 10, 12, 15, 20, 25],
    "k30_mild": [4, 5, 6, 7, 8] * 6,
    "k8_one_big": [3, 3, 3, 3, 3, 3, 3, 40],
}
rhos = [0.0, 0.01, 0.05, 0.2, 0.5, 0.8]
reps = 20000
rng = np.random.default_rng(20261119)
cov = []
for name, sizes in designs.items():
    for rho in rhos:
        miss = {"searle": [0, 0], "th": [0, 0]}; width = {"searle": 0.0, "th": 0.0}
        for _ in range(reps):
            r = intervals(sim_group(rng, sizes, rho))
            for m in ("searle", "th"):
                L, U = r[m]
                if rho < L: miss[m][0] += 1
                if rho > U: miss[m][1] += 1
                width[m] += (U - L) / reps
        row = {"design": name, "sizes": sizes, "rho": rho, "reps": reps}
        for m in ("searle", "th"):
            row[m] = {"coverage": 1 - sum(miss[m]) / reps, "missLow": miss[m][0] / reps, "missHigh": miss[m][1] / reps, "meanWidth": width[m]}
        cov.append(row)
        print(name, rho, row["searle"]["coverage"], row["th"]["coverage"], file=sys.stderr)

# Fixed data sets (seeded, synthetic) with both intervals, for the JavaScript check at 1e-12.
rng2 = np.random.default_rng(7)
cases = []
for name, sizes, rho, conf in [("a", [2, 3, 5, 10, 30], 0.3, 0.95), ("b", designs["k20_with_ones"], 0.1, 0.9), ("c", [3, 3, 3, 3, 3, 3, 3, 40], 0.6, 0.95), ("d", [4, 4, 4, 4], 0.4, 0.95)]:
    y = [list(map(float, np.round(g, 6))) for g in sim_group(rng2, sizes, rho)]
    r = intervals([np.array(g) for g in y], conf)
    cases.append({"id": name, "conf": conf, "y": y, "icc": r["icc"], "searle": r["searle"], "th": r["th"], "nh": r["nh"]})
# A case where the unclamped Searle lower limit falls below -1/(n_max - 1): one large and many tiny groups, no group effect.
y = [[0.0, 1.0], [0.1, 0.9], [0.0, 1.1], [0.2, 0.8], [0.05, 0.95], [0.5] * 1 + [0.4, 0.6, 0.45, 0.55, 0.5, 0.52, 0.48, 0.5, 0.51, 0.49, 0.5, 0.5, 0.47, 0.53, 0.5, 0.5, 0.5, 0.5, 0.5]]
r = intervals([np.array(g) for g in y]); cases.append({"id": "clamp", "conf": 0.95, "y": y, "icc": r["icc"], "searle": r["searle"], "th": r["th"], "nh": r["nh"]})
json.dump({"seed": 20261119, "reps": reps, "coverage": cov, "cases": cases}, sys.stdout, indent=1)

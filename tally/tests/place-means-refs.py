# Job place-means-check (4 Dec 2026): the reference answers of tests/place-means.test.mjs.
# Written from the published method and SciPy's documentation (scipy.stats.ttest_ind, f_oneway), never from Tally's
# code, and run only after Tally's own answers were saved and pushed (docs/jobs/place-means-check/engine-answers.json).
# The place is the unit: each place gives one value, the mean of its animals; the tests are run on those values.
# The same tests on the animals (the pseudoreplicated reading) are written too, to show they differ.
# Run from tally/tests/: python3 place-means-refs.py > place-means-refs.json    (SciPy 1.18.1, NumPy 2.5.5)
# MIT License, Copyright (c) 2026 Daniel Brady.
import csv, json, sys
import numpy as np
import scipy
from scipy import stats


def read(file):
    groups = {}                                   # group -> place -> values, in order of first appearance
    with open(file, newline='') as f:
        for row in list(csv.reader(f))[1:]:
            _, place, g, v = row
            groups.setdefault(g, {}).setdefault(place, []).append(float(v))
    return groups


def two(a, b, equal_var):
    """second group minus first: t, df, P, difference and its 95% interval (scipy.stats.ttest_ind)"""
    r = stats.ttest_ind(b, a, equal_var=equal_var)
    ci = r.confidence_interval(0.95)
    return {"n": [len(a), len(b)], "t": float(r.statistic), "df": float(r.df), "p": float(r.pvalue), "difference": float(np.mean(b) - np.mean(a)),
            "ci": [float(ci.low), float(ci.high)], "means": [float(np.mean(a)), float(np.mean(b))], "sds": [float(np.std(a, ddof=1)), float(np.std(b, ddof=1))]}


def many(gs, equal_var):
    """one-way ANOVA (equal_var True) or Welch's ANOVA (False), scipy.stats.f_oneway; eta squared = SS between / SS total"""
    r = stats.f_oneway(*gs, equal_var=equal_var)
    k, N = len(gs), sum(len(g) for g in gs)
    allv = np.concatenate(gs)
    ssb = sum(len(g) * (np.mean(g) - allv.mean()) ** 2 for g in gs)
    sst = ((allv - allv.mean()) ** 2).sum()
    out = {"n": [len(g) for g in gs], "F": float(r.statistic), "p": float(r.pvalue), "means": [float(np.mean(g)) for g in gs]}
    if equal_var:
        out.update({"df": [k - 1, N - k], "mse": float((sst - ssb) / (N - k)), "etaSquared": float(ssb / sst)})
    else:
        # Welch (1951): df2 = (k^2 - 1) / (3 * sum((1 - w_i/W)^2 / (n_i - 1))), w_i = n_i / s_i^2
        w = np.array([len(g) / np.var(g, ddof=1) for g in gs]); W = w.sum()
        out["df"] = [k - 1, float((k * k - 1) / (3 * sum((1 - wi / W) ** 2 / (len(g) - 1) for wi, g in zip(w, gs))))]
    return out


ref = {"made_with": "SciPy " + scipy.__version__ + ", NumPy " + np.__version__ + ", Python " + sys.version.split()[0]}
g = read("place-means-two.csv")
names = list(g)
place = [np.array([np.mean(v) for v in g[n].values()]) for n in names]
animal = [np.concatenate(list(g[n].values())) for n in names]
ref["two"] = {"groups": names, "placeMeans": [p.tolist() for p in place],
              "student": two(*place, True), "welch": two(*place, False),
              "animal": {"student": two(*animal, True), "welch": two(*animal, False)}}
g = read("place-means-three.csv")
names = list(g)
place = [np.array([np.mean(v) for v in g[n].values()]) for n in names]
animal = [np.concatenate(list(g[n].values())) for n in names]
ref["three"] = {"groups": names, "placeMeans": [p.tolist() for p in place],
                "anova": many(place, True), "welchanova": many(place, False),
                "animal": {"anova": many(animal, True), "welchanova": many(animal, False)}}
print(json.dumps(ref, indent=1))

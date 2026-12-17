# Reference numbers for the two-sample Kolmogorov-Smirnov test (results.mjs ksTwo), written independently of the
# module. Run: python3 -I make_refs_kstwo.py > refs-kstwo.json   (needs SciPy; made with the versions in "tool")
# exact:  scipy.stats.ks_2samp(a, b, method="exact")  -> D and the exact p (it assumes no value shared between groups)
# limit:  scipy.stats.kstwobign.sf(D sqrt(n1 n2 / (n1 + n2))), Kolmogorov's limit (as R ks.test(exact = FALSE));
#         this is the engine's asymptotic p
# asymp:  scipy.stats.ks_2samp(a, b, method="asymp") p, which is kstwo.sf(D, round(n1 n2 / (n1 + n2))): another
#         approximation, stored to show how far the two lie apart (not what the engine computes)
# brute:  small cases only, every way of dealing the pooled values into the two groups, counted here without SciPy:
#         D >= observed. Without shared values it must equal `exact` (asserted); with them it is the true
#         permutation p, which `exact` may only exceed (asserted).
import json, sys, itertools, math
import numpy as np, scipy
from scipy import stats

# Example data, invented for the tests (not measured): one value per experimental unit.
DATA = {
    "small_no_ties": {"control": [4.1, 5.0, 4.6, 5.3, 4.8, 3.9, 5.6, 4.4], "treated": [5.9, 6.4, 5.1, 7.2, 6.0, 5.5, 6.8, 4.7]},
    "unequal_n": {"saline": [62.0, 55.5, 70.1, 58.3, 66.0, 60.2, 57.4], "B. subtilis": [48.2, 51.7, 44.9, 57.3, 40.1, 50.6, 39.4, 61.8, 46.6, 53.0, 42.5, 59.9]},
    "ties_between_groups": {"a": [1, 2, 2, 3, 3, 3, 4, 5, 5, 6], "b": [3, 4, 4, 5, 5, 6, 6, 6, 7, 8, 8, 9]},
    "ties_within_one_group_only": {"a": [1.0, 1.0, 2.5, 2.5, 2.5, 4.0, 6.5], "b": [3.0, 3.0, 5.0, 7.0, 7.0, 8.0]},
    "identical_samples": {"a": [2.0, 3.5, 5.0, 7.5, 9.0, 11.0], "b": [2.0, 3.5, 5.0, 7.5, 9.0, 11.0]},
    "separated_small_p": {"low": [float(i) + 0.25 for i in range(30)], "high": [float(i) + 40.5 for i in range(40)]},
    "one_unit_against_five": {"one": [3.3], "five": [1.2, 2.4, 4.8, 5.1, 6.0]},
    "all_values_equal": {"a": [5.0, 5.0, 5.0, 5.0], "b": [5.0, 5.0, 5.0]},
}
# Generated data (the same whole-number formulas run in the test): value i of group 1 is (a1 i + c1) mod m,
# of group 2 ((a2 j + c2) mod m) * scale + shift.
GEN = {
    "large_n": {"n": [300, 450], "a": [7919, 104729], "c": [13, 7], "m": 100003, "scale": 0.9, "shift": 0.5},
    "above_10000_units": {"n": [10001, 12000], "a": [7919, 104729], "c": [13, 7], "m": 100003, "scale": 0.975, "shift": 0.5},
}

def gen(g):
    m = g["m"]
    return ([float((g["a"][0] * i + g["c"][0]) % m) for i in range(g["n"][0])],
            [((g["a"][1] * j + g["c"][1]) % m) * g["scale"] + g["shift"] for j in range(g["n"][1])])

def dint(x, y):
    # D as a whole number of 1 / (n1 n2), from the pooled distinct values
    n1, n2 = len(x), len(y)
    return max(abs(sum(v <= t for v in x) * n2 - sum(v <= t for v in y) * n1) for t in set(x) | set(y))

def brute(a, b):
    pool = a + b; n1 = len(a); k = dint(a, b); hit = tot = 0
    for idx in itertools.combinations(range(len(pool)), n1):
        s = set(idx)
        hit += dint([pool[i] for i in idx], [pool[i] for i in range(len(pool)) if i not in s]) >= k
        tot += 1
    return hit / tot

def case(a, b, small):
    n1, n2 = len(a), len(b)
    e = stats.ks_2samp(a, b, method="exact"); s = stats.ks_2samp(a, b, method="asymp"); auto = stats.ks_2samp(a, b)
    D = float(e.statistic); en = n1 * n2 / (n1 + n2)
    ties = len(set(a) & set(b)) > 0
    out = {"n": [n1, n2], "D": D, "ties_between_groups": ties, "exact": {"p": float(e.pvalue)},
           "limit": {"p": float(stats.kstwobign.sf(D * math.sqrt(en)))}, "asymp": {"p": float(s.pvalue)},
           "auto": {"p": float(auto.pvalue), "is": "exact" if max(n1, n2) <= 10000 else "asymp"}}
    assert float(s.statistic) == D and float(auto.statistic) == D
    assert auto.pvalue == (e.pvalue if max(n1, n2) <= 10000 else s.pvalue)
    if small:
        assert abs(dint(a, b) / (n1 * n2) - D) < 1e-15
        bp = brute(a, b); out["brute"] = {"p": bp}
        if ties: assert bp <= out["exact"]["p"] + 1e-15
        else: assert abs(bp - out["exact"]["p"]) <= 1e-12 * bp
    return out

res = {"tool": "SciPy %s ks_2samp (method exact, asymp), kstwobign.sf; NumPy %s; Python %s" % (scipy.__version__, np.__version__, sys.version.split()[0]), "cases": {}, "generated": {}}
for name, d in DATA.items():
    a, b = [list(map(float, v)) for v in d.values()]
    res["cases"][name] = {"data": d, **case(a, b, math.comb(len(a) + len(b), len(a)) <= 700000)}
for name, g in GEN.items():
    a, b = gen(g)
    res["generated"][name] = {"gen": g, "first": [a[:3], b[:3]], **case(a, b, False)}
print(json.dumps(res, indent=1))

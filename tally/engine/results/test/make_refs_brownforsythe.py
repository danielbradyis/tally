# Reference numbers for the Brown and Forsythe (1974) test of equal means (results.mjs brownForsythe), written
# independently of the module. Run: python3 -I make_refs_brownforsythe.py > refs-brownforsythe.json
# statsmodels (BSD) anova_oneway(use_var="bf"): `statistic` is F*; `df2` = (k - 1, Satterthwaite denominator df) and
# `pvalue2` are the 1974 test (as SPSS, Prism and R onewaytests::bf.test report it). Its `pvalue` and `df` use the
# Mehrotra (1997) numerator df instead and are stored only for information (`mehrotra`).
# Two groups: also SciPy's Welch t (F* = t^2 on Welch's df).
import json, sys
import numpy as np, scipy, statsmodels
from scipy import stats
from statsmodels.stats.oneway import anova_oneway

# Example data, invented for the tests (not measured): one value per experimental unit.
DATA = {
    "unequal_n_and_spread": {"control": [4.1, 5.0, 4.6, 5.3, 4.8], "low dose": [6.2, 9.9, 3.1, 12.4, 7.7, 1.8, 10.6, 5.5], "high dose": [8.0, 21.5, 2.2, 30.1, 14.9, 11.3, 25.7, 5.4, 17.8, 9.6, 27.2, 13.0]},
    "two_groups": {"saline": [62.0, 55.5, 70.1, 58.3, 66.0, 60.2], "B. subtilis": [48.2, 51.7, 44.9, 57.3, 40.1, 50.6, 39.4, 61.8, 46.6]},
    "five_groups_small_p": {"g1": [10.2, 11.5, 9.8, 10.9], "g2": [14.1, 15.8, 13.2, 16.4, 14.9, 15.1], "g3": [20.3, 18.7, 22.9, 19.5, 21.2], "g4": [9.1, 30.4, 17.6, 25.0, 12.3, 21.8, 28.7], "g5": [31.0, 33.4, 29.8, 32.2, 30.5, 34.1, 31.7, 32.9]},
    "fly_fat_equal_n": {"Canton-S": [0.142, 0.131, 0.155, 0.149, 0.138], "GAL4>UAS-lipX": [0.171, 0.188, 0.164, 0.179, 0.193], "Mutant line": [0.121, 0.109, 0.133, 0.102, 0.140]},
    "four_groups_null_like": {"a": [5.1, 4.8, 5.6, 5.0, 4.4, 5.3], "b": [5.2, 4.1, 6.3, 4.9, 5.8], "c": [4.7, 5.5, 5.0, 4.9, 5.2, 5.1, 4.6], "d": [3.9, 6.8, 5.4, 4.2, 6.1, 5.0, 4.5, 5.7, 6.4]},
}

def bf(lists):
    r = anova_oneway(lists, use_var="bf")
    out = {"F": float(r.statistic), "df": [float(r.df2[0]), float(r.df2[1])], "p": float(r.pvalue2),
           "mehrotra": {"df": [float(r.df[0]), float(r.df[1])], "p": float(r.pvalue)}}
    # the same numbers from the formula of the 1974 paper and SciPy's F distribution
    n = np.array([len(v) for v in lists]); N = n.sum(); m = np.array([np.mean(v) for v in lists]); s2 = np.array([np.var(v, ddof=1) for v in lists])
    w = (1 - n / N) * s2; F = (n * (m - np.concatenate(lists).mean()) ** 2).sum() / w.sum(); df2 = 1 / ((w / w.sum()) ** 2 / (n - 1)).sum()
    assert abs(F - out["F"]) <= 1e-12 * F and abs(df2 - out["df"][1]) <= 1e-12 * df2 and out["df"][0] == len(lists) - 1
    assert abs(stats.f.sf(F, len(lists) - 1, df2) - out["p"]) <= 1e-12 * out["p"]
    if len(lists) == 2:
        t = stats.ttest_ind(lists[1], lists[0], equal_var=False)
        out["welch_t"] = {"t": float(t.statistic), "df": float(t.df), "p": float(t.pvalue)}
    return out

res = {"tool": "statsmodels %s anova_oneway(use_var='bf') statistic, df2, pvalue2; SciPy %s; NumPy %s; Python %s" % (statsmodels.__version__, scipy.__version__, np.__version__, sys.version.split()[0]), "cases": {}}
for name, d in DATA.items():
    lists = [np.array(v) for v in d.values()]
    res["cases"][name] = {"data": d, "raw": bf(lists), "log": bf([np.log(v) for v in lists])}
print(json.dumps(res, indent=1))

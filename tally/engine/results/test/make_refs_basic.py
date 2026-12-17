# Reference numbers for tally/engine/results/basic.mjs, from SciPy and statsmodels (BSD), written independently
# of the module. Run: python3 -I make_refs_basic.py > refs-basic.json
# Example data, invented for the tests (not measured); the 9:3:3:1 counts are a seeded multinomial draw (numpy
# default_rng(20261119), n 556), replacing Mendel's 1866 counts (licence decision: pipeline/tally-v1/QUESTIONS.md).
import json, math, itertools
import numpy as np, scipy, statsmodels
from scipy import stats, optimize
from statsmodels.stats.multicomp import pairwise_tukeyhsd
from statsmodels.stats.oneway import anova_oneway

two = {"a": [62.0, 55.5, 70.1, 58.3, 66.0, 60.2], "b": [48.2, 51.7, 44.9, 57.3, 40.1, 50.6, 53.0]}
three = {"A": [4.1, 5.2, 3.9, 4.8, 5.0], "B": [5.9, 6.4, 5.1, 6.8, 6.0, 5.7], "C": [4.4, 4.0, 5.1, 4.6]}
one = [104.2, 98.7, 110.3, 101.9, 107.5, 95.8, 112.0, 103.4]
onelog = [1.8, 2.6, 1.4, 3.9, 2.2, 2.9, 1.7]
w1 = [6.3, 4.1, 7.8, 5.5, 3.2, 8.4, 6.9, 5.0, 7.1]
w1ties = [3, 5, 4, 6, 4, 2, 7, 5, 4, 6, 8, 3]

def nct_ci(t, df, scale):
    f = lambda q: optimize.brentq(lambda nc: stats.nct.cdf(t, df, nc) - q, t - 6, t + 6, xtol=1e-13)
    return [f(0.975) * scale, f(0.025) * scale]
J = lambda df: math.exp(math.lgamma(df / 2) - math.log(math.sqrt(df / 2)) - math.lgamma((df - 1) / 2))
out = {"versions": {"scipy": scipy.__version__, "statsmodels": statsmodels.__version__}, "data": {"two": two, "three": three, "one": one, "onelog": onelog, "w1": w1, "w1ties": w1ties}}

a, b = np.array(two["a"]), np.array(two["b"])
r = stats.ttest_ind(b, a, equal_var=True); ci = r.confidence_interval(0.95)
n1, n2 = len(a), len(b); df = n1 + n2 - 2; sp = math.sqrt(((n1 - 1) * a.var(ddof=1) + (n2 - 1) * b.var(ddof=1)) / df); k = math.sqrt(1 / n1 + 1 / n2)
g = nct_ci(r.statistic, df, k * J(df))
rw = stats.ttest_ind(b, a, equal_var=False); cw = rw.confidence_interval(0.95)
out["student"] = {"diff": b.mean() - a.mean(), "t": r.statistic, "df": df, "p": r.pvalue, "ci": [ci.low, ci.high], "g": (b.mean() - a.mean()) / sp * J(df), "gci": g,
                  "welch": {"t": rw.statistic, "p": rw.pvalue, "ci": [cw.low, cw.high]}}

L = [np.array(three[x]) for x in "ABC"]
f = stats.f_oneway(*L)
tk = stats.tukey_hsd(*L); tci = tk.confidence_interval(0.95)
pairs = []
for i, j in [(0, 1), (0, 2), (1, 2)]:  # effect j minus i; scipy's statistic[i, j] is mean_i - mean_j
    pairs.append({"of": [j, i], "diff": -tk.statistic[i, j], "p": tk.pvalue[i, j], "ci": [-tci.high[i, j], -tci.low[i, j]]})
vals = np.concatenate(L); labs = sum([[x] * len(three[x]) for x in "ABC"], [])
sm = pairwise_tukeyhsd(vals, labs)
grand = vals.mean(); ssb = sum(len(x) * (x.mean() - grand) ** 2 for x in L); ssw = sum(((x - x.mean()) ** 2).sum() for x in L)
wa = anova_oneway(L, use_var="unequal")
out["anova"] = {"F": f.statistic, "p": f.pvalue, "df": [2, len(vals) - 3], "pairs": pairs, "statsmodels_p": [float(v) for v in sm.pvalues], "statsmodels_ci": [[float(u) for u in c] for c in sm.confint],
                "eta2": ssb / (ssb + ssw), "omega2": (ssb - 2 * ssw / (len(vals) - 3)) / (ssb + ssw + ssw / (len(vals) - 3)), "welchF": wa.statistic, "welchP": wa.pvalue}

x = np.array(one); r = stats.ttest_1samp(x, 100); ci = r.confidence_interval(0.95); n = len(x)
out["onesample"] = {"value": 100, "diff": x.mean() - 100, "t": r.statistic, "df": n - 1, "p": r.pvalue, "ci": [ci.low, ci.high], "d": (x.mean() - 100) / x.std(ddof=1) * J(n - 1), "dci": nct_ci(r.statistic, n - 1, J(n - 1) / math.sqrt(n))}
y = np.log(onelog); r = stats.ttest_1samp(y, math.log(2)); ci = r.confidence_interval(0.95)
rr = stats.ttest_1samp(np.array(onelog), 2); cr = rr.confidence_interval(0.95)
out["logonesample"] = {"value": 2, "ratio": math.exp(y.mean() - math.log(2)), "p": r.pvalue, "ci": [math.exp(ci.low - math.log(2)), math.exp(ci.high - math.log(2))], "raw": {"diff": np.mean(onelog) - 2, "p": rr.pvalue, "ci": [cr.low, cr.high]}}

def hl_exact(d, conf=0.95):  # independent: Walsh averages and the exact signed-rank distribution by enumeration (no ties)
    n = len(d); walsh = sorted((d[i] + d[j]) / 2 for i in range(n) for j in range(i, n)); M = len(walsh)
    counts = np.zeros(M + 1)
    for s in itertools.product([0, 1], repeat=n): counts[sum(r + 1 for r, v in enumerate(s) if v)] += 1
    cdf = np.cumsum(counts) / 2 ** n; alpha = (1 - conf) / 2
    kk = 0
    while kk < M and cdf[kk] < alpha: kk += 1
    kk = max(kk, 1)
    return {"estimate": float(np.median(walsh)), "ci": [walsh[kk - 1], walsh[M - kk]], "achieved": 1 - 2 * cdf[kk - 1]}
d = [v - 5 for v in w1]
dn = [v for v in d if v != 0]  # zeros dropped (Wilcoxon's rule, as R and SciPy zero_method="wilcox")
sw = stats.wilcoxon(d, method="exact")
out["wilcoxon1"] = {"value": 5, "V": float(sum(r for r, v in zip(stats.rankdata(np.abs(dn)), dn) if v > 0)), "p": sw.pvalue, "hl": hl_exact(dn)}
d2 = [v - 4 for v in w1ties]
s2 = stats.wilcoxon(d2, zero_method="wilcox", correction=True, method="approx")
d2n = [v for v in d2 if v != 0]; r2 = stats.rankdata(np.abs(d2n)); V2 = sum(r for r, v in zip(r2, d2n) if v > 0)
cnt = {}  # independent: exact conditional distribution over all 2^n sign patterns on the midranks
for s in itertools.product([0, 1], repeat=len(d2n)):
    v = round(sum(r for r, b in zip(r2, s) if b) * 2); cnt[v] = cnt.get(v, 0) + 1
tot = 2 ** len(d2n); lo = sum(c for v, c in cnt.items() if v <= round(V2 * 2)) / tot; hi = sum(c for v, c in cnt.items() if v >= round(V2 * 2)) / tot
out["wilcoxon1ties"] = {"value": 4, "pApprox": s2.pvalue, "V": float(V2), "pExact": min(1.0, 2 * min(lo, hi))}

bt = stats.binomtest(7, 30, 0.5); be = bt.proportion_ci(0.95, method="exact"); bw = bt.proportion_ci(0.95, method="wilson")
bt2 = stats.binomtest(22, 40, 0.75); be2 = bt2.proportion_ci(0.95, method="exact")
bt3 = stats.binomtest(0, 12, 0.1); be3 = bt3.proportion_ci(0.95, method="exact")
central = lambda k, n, p0: min(1.0, 2 * min(stats.binomtest(k, n, p0, alternative="less").pvalue, stats.binomtest(k, n, p0, alternative="greater").pvalue))
out["binomial"] = [{"k": 4, "n": 30, "p0": 0.3, "p": stats.binomtest(4, 30, 0.3).pvalue, "pCentral": central(4, 30, 0.3), "cp": [v for v in stats.binomtest(4, 30, 0.3).proportion_ci(0.95, method="exact")]},
                   {"k": 7, "n": 30, "p0": 0.5, "p": bt.pvalue, "pCentral": central(7, 30, 0.5), "cp": [be.low, be.high], "wilson": [bw.low, bw.high]},
                   {"k": 22, "n": 40, "p0": 0.75, "p": bt2.pvalue, "pCentral": central(22, 40, 0.75), "cp": [be2.low, be2.high]},
                   {"k": 0, "n": 12, "p0": 0.1, "p": bt3.pvalue, "pCentral": central(0, 12, 0.1), "cp": [be3.low, be3.high]}]

def exact_multinomial(obs, probs):  # independent: every composition, SciPy's multinomial pmf
    n = sum(obs); po = stats.multinomial.pmf(obs, n, probs); tot = 0.0
    for c in itertools.product(range(n + 1), repeat=len(obs) - 1):
        if sum(c) <= n:
            q = stats.multinomial.pmf(list(c) + [n - sum(c)], n, probs)
            if q <= po * (1 + 1e-7): tot += q
    return min(1.0, tot)
def w_ci(chi2, df, n):
    def lam(t):
        if stats.chi2.cdf(chi2, df) <= t: return 0.0
        return optimize.brentq(lambda l: stats.ncx2.cdf(chi2, df, l) - t, 1e-10, 10 * chi2 + 100, xtol=1e-12)
    return [math.sqrt(lam(0.975) / n), math.sqrt(lam(0.025) / n)]
gof = []
dihybrid = np.random.default_rng(20261119).multinomial(556, np.array([9, 3, 3, 1]) / 16).tolist()
for obs, sh in [(dihybrid, [9, 3, 3, 1]), ([7, 1, 2, 0], [9, 3, 3, 1]), ([12, 3, 1], [2, 1, 1])]:
    pr = np.array(sh) / sum(sh); cs = stats.chisquare(obs, np.array(pr) * sum(obs)); n = sum(obs)
    gof.append({"obs": obs, "shares": sh, "chi2": cs.statistic, "p": cs.pvalue, "exact": exact_multinomial(obs, pr) if n <= 40 else None, "w": math.sqrt(cs.statistic / n), "wci": w_ci(cs.statistic, len(obs) - 1, n)})
out["chisqgof"] = gof

def clean(o):
    if isinstance(o, dict): return {k: clean(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)): return [clean(v) for v in o]
    if isinstance(o, (np.floating, np.integer)): return o.item()
    return o
print(json.dumps(clean(out)))

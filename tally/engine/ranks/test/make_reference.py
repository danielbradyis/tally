# Dev only: writes reference.json for ranks.test.mjs. Needs SciPy, NumPy and statsmodels (BSD; numbers only).
# Two kinds of reference: a library that has its own implementation (SciPy, statsmodels), and brute force:
# every arrangement listed and counted with exact fractions, which shares no method with the engine.
# Run: python3 test/make_reference.py
import itertools, json, math, os
from fractions import Fraction as F
import numpy as np
import scipy, scipy.stats as st, statsmodels
from scipy.stats.contingency import odds_ratio
from scipy.optimize import brentq
from statsmodels.stats.contingency_tables import StratifiedTable

rng = np.random.default_rng(20261118)
cases = []
def add(id, fn, args, expect, source, tol=1e-12, options=None):
    cases.append({"id": id, "fn": fn, "args": args, "options": options or {}, "expect": {k: float(v) for k, v in expect.items()}, "tol": tol, "source": source})

def midranks(v):
    return [float(r) for r in st.rankdata(v)]
def two(lo, hi):
    return min(F(1), 2 * min(lo, hi))
def tails(values, obs):  # values: list of exact statistics over equally likely arrangements
    n = len(values)
    lo, hi = F(sum(1 for v in values if v <= obs), n), F(sum(1 for v in values if v >= obs), n)
    return {"pLess": lo, "pGreater": hi, "p": two(lo, hi)}

# ---- Mann-Whitney ----
def mw_brute(x, y):
    r = [F(t).limit_denominator(2) for t in midranks(x + y)]
    m = len(x)
    w = sum(r[:m])
    e = tails([sum(c) for c in itertools.combinations(r, m)], w)
    e["statistic"] = w - F(m * (m + 1), 2)
    return e
for i, (m, n, hi) in enumerate([(5, 6, 6), (4, 9, 4), (7, 7, 8), (3, 10, 5), (8, 6, 3), (6, 9, 30)]):
    x, y = [float(v) for v in rng.integers(1, hi + 1, m)], [float(v) for v in rng.integers(2, hi + 2, n)]
    add(f"mw.brute.{i+1}", "mannWhitney", [x, y], mw_brute(x, y), "brute force, all subsets, exact fractions")
for i, (m, n) in enumerate([(8, 7), (12, 15), (5, 20)]):
    x, y = [round(float(v), 3) for v in rng.normal(0.6, 1, m)], [round(float(v), 3) for v in rng.normal(0, 1, n)]
    r = {a: st.mannwhitneyu(x, y, alternative=a, method="exact") for a in ("two-sided", "less", "greater")}
    add(f"mw.scipy.{i+1}", "mannWhitney", [x, y], {"statistic": r["less"].statistic, "pLess": r["less"].pvalue, "pGreater": r["greater"].pvalue, "p": r["two-sided"].pvalue},
        f"SciPy {scipy.__version__} mannwhitneyu(method='exact')", 1e-10)

# ---- signed rank ----
def sr_brute(d):
    d = [v for v in d if v != 0]
    r = [F(t).limit_denominator(2) for t in midranks([abs(v) for v in d])]
    v = sum(ri for ri, di in zip(r, d) if di > 0)
    e = tails([sum(ri for ri, s in zip(r, signs) if s) for signs in itertools.product((0, 1), repeat=len(d))], v)
    e["statistic"] = v
    return e
for i, (n, hi) in enumerate([(9, 4), (12, 6), (10, 3), (14, 40)]):
    d = [float(v) for v in rng.integers(-hi + 1, hi + 2, n)]
    add(f"sr.brute.{i+1}", "signedRank", [d], sr_brute(d), "brute force, all sign patterns, exact fractions")
for i, n in enumerate([10, 18, 25]):
    d = [round(float(v), 3) for v in rng.normal(0.4, 1, n)]
    if len(set(abs(v) for v in d)) < len(d):  # SciPy's exact P uses the untied distribution even when |d| has ties: not a reference there
        add(f"sr.brute.tied.{i+1}", "signedRank", [d], sr_brute(d), "brute force, all sign patterns, exact fractions (SciPy's exact P ignores the tie in this sample)")
        continue
    r = {a: st.wilcoxon(d, alternative=a, method="exact") for a in ("two-sided", "less", "greater")}
    add(f"sr.scipy.{i+1}", "signedRank", [d], {"statistic": r["greater"].statistic, "pLess": r["less"].pvalue, "pGreater": r["greater"].pvalue, "p": r["two-sided"].pvalue},
        f"SciPy {scipy.__version__} wilcoxon(method='exact')", 1e-10)

# ---- r x c ----
def tables(rows, cols):
    if len(rows) == 1:
        yield [list(cols)]
        return
    def firsts(left, cs):
        if not cs:
            if left == 0: yield []
            return
        for v in range(min(left, cs[0]) + 1):
            for rest in firsts(left - v, cs[1:]): yield [v] + rest
    for first in firsts(rows[0], list(cols)):
        for rest in tables(rows[1:], [c - f for c, f in zip(cols, first)]): yield [first] + rest
def table_prob(t):
    rows, cols = [sum(r) for r in t], [sum(c) for c in zip(*t)]
    num = math.prod(math.factorial(v) for v in rows + cols)
    return F(num, math.factorial(sum(rows)) * math.prod(math.factorial(v) for r in t for v in r))
def ffh_brute(t):
    po = table_prob(t)
    return {"p": sum(q for q in (table_prob(u) for u in tables([sum(r) for r in t], [sum(c) for c in zip(*t)])) if q <= po), "pObserved": po}
for i, t in enumerate([[[3, 1, 2], [0, 4, 1], [2, 2, 5]], [[5, 0, 2, 1], [1, 4, 3, 6]], [[2, 3], [4, 1], [0, 5], [3, 3]],
                       [[4, 2, 0, 3], [1, 5, 2, 1], [0, 2, 6, 3]], [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[6, 1, 1], [1, 5, 2], [0, 2, 7], [2, 2, 2]],
                       [[2, 2, 2], [2, 2, 2]], [[7, 3, 2, 1, 0], [1, 2, 3, 5, 6]]]):
    add(f"ffh.brute.{i+1}", "fisherFreemanHalton", [t], ffh_brute(t), "brute force, every table with the same margins, exact fractions", 1e-11)
for i, t in enumerate([[[8, 2], [1, 5]], [[12, 5], [7, 14]], [[3, 0], [0, 4]]]):
    add(f"ffh.scipy.{i+1}", "fisherFreemanHalton", [t], {"p": st.fisher_exact(t)[1]}, f"SciPy {scipy.__version__} fisher_exact", 1e-10)

# ---- 2 x 2 x K ----
def cmh_exact(strata, conf=0.95):
    d, lo = np.array([1.0]), 0
    for (a, b), (c, e) in strata:
        n, m1, c1 = a + b + c + e, a + b, a + c
        l, h = max(0, m1 + c1 - n), min(m1, c1)
        d = np.convolve(d, st.hypergeom.pmf(np.arange(l, h + 1), n, c1, m1)); lo += l
    s = sum(t[0][0] for t in strata); k = s - lo; idx = np.arange(len(d))
    out = {"exact.pLess": d[: k + 1].sum(), "exact.pGreater": d[k:].sum(), "exact.p": d[d <= d[k] * (1 + 1e-7)].sum()}
    out["exact.pDoubled"] = min(1, 2 * min(out["exact.pLess"], out["exact.pGreater"]))
    def at(lp):
        w = np.log(d) + idx * lp; w = np.exp(w - w.max()); return w / w.sum()
    a2 = (1 - conf) / 2
    if 0 < k < len(d) - 1:
        out["exact.oddsRatio"] = math.exp(brentq(lambda lp: (at(lp) * idx).sum() - k, -40, 40, xtol=1e-14))
        out["exact.ci.0"] = math.exp(brentq(lambda lp: at(lp)[k:].sum() - a2, -40, 40, xtol=1e-14))
        out["exact.ci.1"] = math.exp(brentq(lambda lp: at(lp)[: k + 1].sum() - a2, -40, 40, xtol=1e-14))
    return out
for i, s in enumerate([[[[10, 5], [3, 12]], [[8, 6], [4, 9]], [[2, 7], [1, 6]]], [[[3, 4], [5, 2]], [[6, 1], [2, 7]]],
                       [[[15, 10], [9, 21]], [[4, 8], [6, 5]], [[11, 3], [7, 9]], [[2, 2], [1, 5]]], [[[0, 5], [6, 3]], [[1, 4], [7, 2]]]]):
    stt = StratifiedTable([np.array(t) for t in s])
    r = stt.test_null_odds(correction=True)
    e = {"chi2": r.statistic, "p": r.pvalue, "oddsRatio": stt.oddsratio_pooled, "ci.0": stt.oddsratio_pooled_confint()[0], "ci.1": stt.oddsratio_pooled_confint()[1]}
    e.update(cmh_exact(s))
    add(f"cmh.{i+1}", "mantelHaenszel", [s], e, f"statsmodels {statsmodels.__version__} StratifiedTable (chi2, pooled odds ratio, interval); exact part: SciPy hypergeom convolved, brentq", 1e-8)
    add(f"cmh.uncorrected.{i+1}", "mantelHaenszel", [s], {"chi2": stt.test_null_odds(correction=False).statistic, "p": stt.test_null_odds(correction=False).pvalue},
        f"statsmodels {statsmodels.__version__} test_null_odds(correction=False)", 1e-9, {"correct": False})
for i, t in enumerate([[[8, 2], [1, 5]], [[12, 5], [7, 14]]]):
    o = odds_ratio(np.array(t), kind="conditional"); ci = o.confidence_interval(0.95)
    add(f"cmh.single.{i+1}", "mantelHaenszel", [[t]], {"exact.p": st.fisher_exact(t)[1], "exact.pGreater": st.fisher_exact(t, alternative="greater")[1], "exact.pLess": st.fisher_exact(t, alternative="less")[1],
        "exact.oddsRatio": o.statistic, "exact.ci.0": ci.low, "exact.ci.1": ci.high}, f"SciPy {scipy.__version__} fisher_exact and contingency.odds_ratio(kind='conditional')", 1e-7)

# ---- Hardy-Weinberg ----
def hwe(aa, ab, bb):
    n, na = aa + ab + bb, 2 * aa + ab; nb = 2 * n - na
    def pr(h):
        return F(2 ** h * math.factorial(n) * math.factorial(na) * math.factorial(nb), math.factorial((na - h) // 2) * math.factorial(h) * math.factorial((nb - h) // 2) * math.factorial(2 * n))
    ps = {h: pr(h) for h in range(min(na, nb) % 2, min(na, nb) + 1, 2)}
    assert sum(ps.values()) == 1
    return {"p": sum(q for q in ps.values() if q <= ps[ab]), "pPoint": ps[ab], "pFewerHeterozygotes": sum(q for h, q in ps.items() if h <= ab),
            "pMoreHeterozygotes": sum(q for h, q in ps.items() if h >= ab), "expectedHeterozygotes": sum(h * q for h, q in ps.items())}
for i, g in enumerate([(57, 14, 50), (1, 19, 80), (30, 40, 30), (0, 6, 94), (5, 3, 2), (21, 180, 199), (0, 0, 10)]):
    add(f"hwe.{i+1}", "hardyWeinberg", list(g), hwe(*g), "direct formula (Wigginton and others 2005, equation 1), exact fractions", 1e-11)

# ---- Hodges-Lehmann (the two stored cases are read by the test from refs-2.json; these are further ones) ----
def hl(x, y=None, conf=0.95):
    if y is None:
        n = len(x); v = sorted((x[i] + x[j]) / 2 for i in range(n) for j in range(i, n))
        stat = [sum(r for r, s in zip(range(1, n + 1), sg) if s) for sg in itertools.product((0, 1), repeat=n)]
    else:
        n, m = len(x), len(y); v = sorted(a - b for a in x for b in y)
        stat = [sum(c) - n * (n + 1) // 2 for c in itertools.combinations(range(1, n + m + 1), n)]
    M, tot = len(v), len(stat); cnt = np.bincount(stat, minlength=M + 1); cum = np.cumsum(cnt)
    k = next(q for q in range(M + 1) if F(int(cum[q]), tot) >= F(1 - conf).limit_denominator(1000) / 2)
    k = max(k, 1)
    return {"estimate": float(np.median(v)), "ci.0": v[k - 1], "ci.1": v[M - k], "achievedConf": 1 - 2 * F(int(cum[k - 1]), tot)}
xs = [round(float(v), 2) for v in rng.normal(10, 2, 9)]; ys = [round(float(v), 2) for v in rng.normal(8.5, 2, 6)]
add("hl.two.90", "hodgesLehmann", [xs, ys], hl(xs, ys, 0.90), "brute force distribution, order statistics of the differences", 1e-12, {"conf": 0.90})
add("hl.two.small", "hodgesLehmann", [xs[:3], ys[:2]], hl(xs[:3], ys[:2]), "brute force (index clamps at 1)", 1e-12)
add("hl.one.99", "hodgesLehmann", [xs], hl(xs, None, 0.99), "brute force distribution, order statistics of the Walsh averages", 1e-12, {"conf": 0.99})

# ---- Jonckheere-Terpstra ----
def jt_stat(groups):
    return sum(F(1) if a < b else F(1, 2) if a == b else F(0) for i in range(len(groups)) for j in range(i + 1, len(groups)) for a in groups[i] for b in groups[j])
def jt_brute(groups):
    sizes, pool = [len(g) for g in groups], [v for g in groups for v in g]
    obs, vals, seen = jt_stat(groups), [], {}
    def split(rest, k):
        if k == len(sizes) - 1: yield [rest]; return
        for c in itertools.combinations(range(len(rest)), sizes[k]):
            cs = set(c)
            for tail in split([v for i, v in enumerate(rest) if i not in cs], k + 1): yield [[rest[i] for i in c]] + tail
    for g in split(pool, 0): vals.append(jt_stat(g))
    e = tails(vals, obs); mean = sum(vals) / len(vals)
    e.update({"statistic": obs, "mean": mean, "variance": sum((v - mean) ** 2 for v in vals) / len(vals)})
    return e
for i, g in enumerate([[[1.0, 2.5, 3.0], [2.0, 4.0, 5.5], [5.0, 6.0, 7.0, 8.0]], [[3.1, 4.2], [1.5, 5.0, 6.1], [2.2, 7.0, 8.5], [6.6, 9.0]], [[5.0, 9.0, 7.0, 3.0], [4.0, 1.0, 6.0], [2.0, 8.0]]]):
    add(f"jt.brute.{i+1}", "jonckheere", [g], jt_brute(g), "brute force, every allocation to the groups, exact fractions")
for i, g in enumerate([[[1.0, 2.0, 2.0], [2.0, 3.0, 4.0], [3.0, 4.0, 4.0, 5.0]], [[1.0, 1.0], [1.0, 2.0, 2.0], [2.0, 2.0, 3.0], [1.0, 3.0]]]):
    e = jt_brute(g)
    add(f"jt.ties.moments.{i+1}", "jonckheere", [g], {k: e[k] for k in ("statistic", "mean", "variance")}, "brute force permutation mean and variance with ties (checks the tie-corrected variance formula)")
    add(f"jt.ties.mc.{i+1}", "jonckheere", [g], {k: e[k] for k in ("pLess", "pGreater", "p")}, "brute force, exact fractions; the engine's Monte Carlo interval must cover it", "mc", {"method": "montecarlo"})

# ---- Cochran-Armitage ----
def ca(events, totals, scores=None):
    k = len(events); scores = scores or list(range(k))
    items = [s for s, t in zip(scores, totals) for _ in range(t)]
    yv = [1] * 0
    xs_, ys_ = [], []
    for s, e, t in zip(scores, events, totals): xs_ += [s] * t; ys_ += [1] * e + [0] * (t - e)
    r = st.pearsonr(xs_, ys_)[0]
    out = {"chi2": len(xs_) * r * r, "z": math.copysign(math.sqrt(len(xs_)) * abs(r), r), "normal.p": st.chi2.sf(len(xs_) * r * r, 1)}
    # exact: every split of the events over the groups, weighted by its multivariate hypergeometric probability
    E, obs, lo, hi, tot = sum(events), sum(s * e for s, e in zip(scores, events)), F(0), F(0), F(0)
    def walk(i, left, w, s):
        nonlocal lo, hi, tot
        if i == k:
            if left == 0:
                tot += w
                if s <= obs: lo += w
                if s >= obs: hi += w
            return
        for x in range(min(left, totals[i]) + 1): walk(i + 1, left - x, w * math.comb(totals[i], x), s + scores[i] * x)
    walk(0, E, F(1), 0)
    out.update({"pLess": lo / tot, "pGreater": hi / tot, "p": two(lo / tot, hi / tot), "statistic": obs})
    return out
for i, (e, t, s) in enumerate([([2, 5, 9], [20, 20, 20], None), ([1, 3, 3, 8], [12, 15, 10, 14], [0, 1, 3, 10]), ([7, 4, 2, 1, 0], [9, 9, 8, 9, 7], None), ([0, 1, 5], [6, 30, 12], [1, 2, 4])]):
    add(f"ca.{i+1}", "cochranArmitage", [e, t], ca(e, t, s), "chi2 = N r^2 from SciPy pearsonr on the unit records; exact part brute force over the multivariate hypergeometric", 1e-10, {"scores": s} if s else {})

# ---- Page ----
def page_brute(data):
    k = len(data[0]); ranks = [[F(v).limit_denominator(2) for v in midranks(row)] for row in data]
    obs = sum((j + 1) * r[j] for r in ranks for j in range(k))
    per = [[sum((j + 1) * p[j] for j in range(k)) for p in itertools.permutations(r)] for r in ranks]
    e = tails([sum(c) for c in itertools.product(*per)], obs); e["statistic"] = obs
    return e
for i, d in enumerate([[[1.0, 2.0, 2.0, 4.0], [2.0, 1.0, 3.0, 3.0], [1.0, 1.0, 2.0, 5.0]], [[3.0, 1.0, 2.0], [1.0, 2.0, 3.0], [1.0, 3.0, 3.0], [2.0, 2.0, 5.0], [1.0, 2.0, 4.0]]]):
    add(f"page.brute.{i+1}", "page", [d], page_brute(d), "brute force with ties, every permutation in every block, exact fractions")
for i, (n, k) in enumerate([(6, 4), (10, 5), (4, 7)]):
    d = [[round(float(v) + 0.35 * j, 3) for j, v in enumerate(rng.normal(0, 1, k))] for _ in range(n)]
    r = st.page_trend_test(d, method="exact")
    add(f"page.scipy.{i+1}", "page", [d], {"statistic": r.statistic, "pGreater": r.pvalue}, f"SciPy {scipy.__version__} page_trend_test(method='exact')", 1e-9)
d = [[round(float(v) + 0.2 * j, 3) for j, v in enumerate(rng.normal(0, 1, 6))] for _ in range(30)]
r = st.page_trend_test(d, method="asymptotic")
add("page.scipy.normal", "page", [d], {"statistic": r.statistic, "normal.pGreater": r.pvalue}, f"SciPy {scipy.__version__} page_trend_test(method='asymptotic')", 1e-9)

# ---- Kendall's W ----
for i, (n, k, hi) in enumerate([(6, 4, 0), (8, 5, 4), (5, 7, 3)]):
    d = [[float(v) for v in (rng.integers(1, hi + 1, k) if hi else rng.permutation(k) + 1)] for _ in range(n)]
    r = st.friedmanchisquare(*[list(c) for c in zip(*d)])
    add(f"kendallW.{i+1}", "kendallW", [d], {"chi2": r.statistic, "p": r.pvalue, "W": r.statistic / (n * (k - 1))}, f"SciPy {scipy.__version__} friedmanchisquare (tie-corrected); W = chi2 / (n (k - 1))", 1e-10)

out = {"made_by": "test/make_reference.py", "versions": {"scipy": scipy.__version__, "numpy": np.__version__, "statsmodels": statsmodels.__version__}, "cases": cases}
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "reference.json"), "w") as f:
    json.dump(out, f, indent=0)
print(len(cases), "cases")

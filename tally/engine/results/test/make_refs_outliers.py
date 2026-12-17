# Reference numbers for the outlier flags (basic.mjs outliers: hampel, grubbs, grubbs_iterative, dixon), written
# independently of the module. Run: python3 -I make_refs_outliers.py > refs-outliers.json   (needs SciPy and NumPy;
# made with the versions in "tool"; about a minute, most of it the Dixon integrals)
# hampel:  numpy.median and the median absolute deviation scaled by 1.4826; flagged when |x - median| > 3 * 1.4826 * MAD
#          (Hampel 1974; the scale factor is 1 / qnorm(0.75), as R mad()).
# grubbs:  Grubbs (1969) two-sided: G = max |x - mean| / s; critical value
#          (n - 1) / sqrt(n) * sqrt(t^2 / (n - 2 + t^2)), t = scipy.stats.t.isf(alpha / (2 n), n - 2);
#          p = min(1, 2 n P(T > sqrt(n (n - 2) G^2 / ((n - 1)^2 - n G^2)))), the bound the R package outliers reports
#          (grubbs.test(two.sided = TRUE)); R is not installed here, so its numbers are not stored.
#          Published worked example, asserted below: NIST/SEMATECH e-Handbook of Statistical Methods, section 1.3.5.17
#          (https://www.itl.nist.gov/div898/handbook/eda/section3/eda35h1.htm, read 23 Nov 2026), the Tietjen and Moore
#          (1972) uranium isotope data, n = 8: G = 2.4687 (2.468765 here), critical value for an upper one-tailed test at 0.05 = 2.032.
# grubbs_iterative: the same test again on the values left after setting the flagged one aside, until one is not flagged.
# dixon:   Dixon's Q = r10 = gap / range at each end, each against the two-sided critical value (each end at alpha / 2) computed
#          here from Dixon's (1951) distribution of r10 for normal samples,
#          P(r10 > q) = n (n - 1) Int Int f(u) f(u + d) [F(u + d (1 - q)) - F(u)]^(n - 2) du dd  (d = range > 0),
#          by 400 x 400 Gauss-Legendre points, solved for P = alpha / 2 (`exact`; `critical` = the same to 5 places, what the
#          engine stores). Confirmed in the review of 23 Nov 2026 on another grid and by Monte Carlo (10^7 samples per n).
#          ROR below is NOT the source: it is the transcription of Rorabacher, D. B. (1991) Anal. Chem. 63 (2), 139-146, Table I
#          in S. Raschka (2014), "Dixon's Q test for outlier identification"
#          (https://sebastianraschka.com/Articles/2014_dixon_test.html; the paper itself was not read; n = 30 at 95 per cent
#          is 0.290 there and 0.298 here). It differs from the integrated values by up to 0.0053 (99 per cent, n = 4: 0.926
#          against 0.92066) and is kept only as a rough cross-check: every entry within 0.006 (asserted).
#          Published worked example, asserted below: Wikipedia "Dixon's Q test", n = 10, Q = 0.455, flagged at 90 per cent
#          and not at 95 per cent (the same call with these critical values, 0.41186 and 0.46559).
import json, sys, math
import numpy as np, scipy
from scipy import stats, optimize

K, MADSCALE = 3.0, 1.4826
ROR = {"0.1": [0.941, 0.765, 0.642, 0.560, 0.507, 0.468, 0.437, 0.412, 0.392, 0.376, 0.361, 0.349, 0.338, 0.329, 0.320, 0.313, 0.306, 0.300, 0.295, 0.290, 0.285, 0.281, 0.277, 0.273, 0.269, 0.266, 0.263, 0.260],
       "0.05": [0.970, 0.829, 0.710, 0.625, 0.568, 0.526, 0.493, 0.466, 0.444, 0.426, 0.410, 0.396, 0.384, 0.374, 0.365, 0.356, 0.349, 0.342, 0.337, 0.331, 0.326, 0.321, 0.317, 0.312, 0.308, 0.305, 0.301, 0.298],
       "0.01": [0.994, 0.926, 0.821, 0.740, 0.680, 0.634, 0.598, 0.568, 0.542, 0.522, 0.503, 0.488, 0.475, 0.463, 0.452, 0.442, 0.433, 0.425, 0.418, 0.411, 0.404, 0.399, 0.393, 0.388, 0.384, 0.380, 0.376, 0.372]}

_g, _w = np.polynomial.legendre.leggauss(400)
_uu, _dd = np.meshgrid(9 * _g, 7 * (_g + 1), indexing="ij"); _ww = np.outer(9 * _w, 7 * _w)
_f = stats.norm.pdf(_uu) * stats.norm.pdf(_uu + _dd); _Fu = stats.norm.cdf(_uu)
def r10_sf(q, n):
    return n * (n - 1) * float(np.sum(_ww * _f * np.clip(stats.norm.cdf(_uu + _dd * (1 - q)) - _Fu, 0, None) ** (n - 2)))
def r10_crit(n, alpha):
    return optimize.brentq(lambda q: r10_sf(q, n) - alpha / 2, 1e-6, 1 - 1e-9, xtol=1e-13)
assert abs(r10_sf(0.0, 5) - 1) < 1e-10 and abs(r10_sf(0.0, 30) - 1) < 1e-10
EXACT = {a: [r10_crit(n, float(a)) for n in range(3, 31)] for a in ROR}
for a in ROR:
    for i, t in enumerate(ROR[a]): assert abs(t - EXACT[a][i]) < 0.006, (a, i + 3, t, EXACT[a][i])

def hampel(x):
    x = np.asarray(x, float); med = float(np.median(x)); mad = float(np.median(np.abs(x - med)))
    out = {"n": len(x), "median": med, "mad": mad, "scaledMad": MADSCALE * mad}
    if mad == 0: return {**out, "flags": []}
    z = np.abs(x - med) / (MADSCALE * mad)
    return {**out, "lower": med - K * MADSCALE * mad, "upper": med + K * MADSCALE * mad,
            "flags": [{"index": int(i), "value": float(x[i]), "statistic": float(z[i])} for i in range(len(x)) if z[i] > K]}

def grubbs(x, alpha=0.05):
    x = np.asarray(x, float); n = len(x); m = x.mean(); s = x.std(ddof=1)
    dev = np.abs(x - m); i = int(np.flatnonzero(dev >= dev.max() * (1 - 1e-12))[0]); G = float(dev[i] / s)   # equally far (to 1e-12): the first
    t = stats.t.isf(alpha / (2 * n), n - 2)
    crit = (n - 1) / math.sqrt(n) * math.sqrt(t * t / (n - 2 + t * t))
    den = (n - 1) ** 2 - n * G * G
    p = 0.0 if den <= 0 else min(1.0, 2 * n * float(stats.t.sf(math.sqrt(n * (n - 2) * G * G / den), n - 2)))
    return {"n": n, "mean": float(m), "sd": float(s), "index": i, "value": float(x[i]), "G": G, "critical": crit, "p": p, "flagged": bool(G > crit)}

def grubbs_iter(x, alpha=0.05):
    left = list(range(len(x))); steps = []
    while len(left) >= 3 and max(x[i] for i in left) > min(x[i] for i in left):
        g = grubbs([x[i] for i in left], alpha); g["index"] = left[g["index"]]; steps.append(g)
        if not g["flagged"]: break
        left.remove(g["index"])
    return steps

def dixon(x, alpha="0.05"):
    x = np.asarray(x, float); n = len(x); o = np.argsort(x, kind="stable"); s = x[o]; rng = s[-1] - s[0]
    ql = float((s[1] - s[0]) / rng); qh = float((s[-1] - s[-2]) / rng); crit = round(EXACT[alpha][n - 3], 5)
    return {"n": n, "qLow": ql, "qHigh": qh, "Q": max(ql, qh), "critical": crit, "exact": EXACT[alpha][n - 3],
            "lowIndex": int(o[0]), "highIndex": int(np.flatnonzero(x == s[-1])[0]), "flagLow": bool(ql > crit), "flagHigh": bool(qh > crit)}

NIST = [199.31, 199.53, 200.19, 200.82, 201.92, 201.95, 202.18, 245.57]
g = grubbs(NIST); assert abs(g["G"] - 2.4687) < 1e-4 and g["value"] == 245.57   # 2.468765; the handbook prints it cut to 2.4687
t1 = stats.t.isf(0.05 / 8, 6); assert "%.3f" % (7 / math.sqrt(8) * math.sqrt(t1 * t1 / (6 + t1 * t1))) == "2.032"
WIKI = [0.189, 0.167, 0.187, 0.183, 0.186, 0.182, 0.181, 0.184, 0.181, 0.177]
d = dixon(WIKI, "0.1"); assert "%.3f" % d["Q"] == "0.455" and d["flagLow"] and not dixon(WIKI)["flagLow"]

rng = np.random.default_rng(20261123)
r = lambda v: [float(round(a, 4)) for a in v]
DATA = {
    "nist_uranium": NIST,
    "wiki_dixon": WIKI,
    "n3_far": [10.1, 10.2, 14.9],
    "n3_near": [1.0, 2.0, 3.5],
    "clean12": r(rng.normal(50, 5, 12)),
    "clean30": r(rng.normal(0, 1, 30)),
    "one_low": r(np.concatenate([rng.normal(20, 1, 9), [11.3]])),
    "one_high_negative": r(np.concatenate([rng.normal(-300, 20, 14), [-120.0]])),
    # two far values close together: each hides the other from a single Grubbs test and from Q (masking)
    "masked_pair": [9.8, 10.1, 10.0, 9.9, 10.2, 10.05, 9.95, 10.15, 14.0, 14.1],
    # iterative Grubbs flags three in a row
    "three_steps": [5.1, 4.9, 5.0, 5.2, 4.8, 5.05, 4.95, 5.15, 4.85, 5.0, 5.1, 4.9, 9.0, 12.0, 20.0],
    "both_ends": [-8.0, 4.9, 5.0, 5.1, 5.2, 4.8, 5.05, 4.95, 5.15, 4.85, 5.0, 18.0],
    "ties": [3.0, 3.0, 3.0, 4.0, 4.0, 5.0, 5.0, 5.0, 12.0, 12.0],
    "mad_zero": [7.0, 7.0, 7.0, 7.0, 7.0, 7.5, 9.0],
    "skewed25": r(rng.lognormal(1, 0.9, 25)),
    "large200": r(np.concatenate([rng.normal(100, 15, 197), [190.0, 12.0, 260.0]])),
    "tiny_scale": [1.2e-9, 1.3e-9, 1.25e-9, 1.28e-9, 1.22e-9, 3.9e-9],
}
res = {"tool": "SciPy %s (stats.t), NumPy %s (median), Python %s" % (scipy.__version__, np.__version__, sys.version.split()[0]),
       "rule": {"k": K, "madScale": MADSCALE},
       "dixon": {"source": "numerical integration of Dixon's (1951) r10 distribution, two-sided (each end at alpha / 2)", "n": [3, 30],
                 "critical": {a: [round(v, 5) for v in EXACT[a]] for a in EXACT}, "exact": EXACT,
                 "rorabacher_transcription_not_used": ROR},
       "cases": {}}
for name, x in DATA.items():
    c = {"data": x, "hampel": hampel(x), "grubbs": {a: grubbs(x, float(a)) for a in ("0.05", "0.01")}, "grubbs_iterative": grubbs_iter(x)}
    if 3 <= len(x) <= 30: c["dixon"] = {a: dixon(x, a) for a in ROR}
    res["cases"][name] = c
print(json.dumps(res, indent=1))

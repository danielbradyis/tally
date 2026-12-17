# Reference values from mpmath (50 digits or more) for test/dist.test.mjs. Development only.
# Run: python3 test/make_reference.py   (writes reference.json and cases.tsv beside this file; about
# 15 minutes. With family names, for example `make_reference.py nct`, only those are recomputed.)
# Every argument is a double and the reference is computed for that exact double.
# Each point x gives: cdf(x), sf(x), and where the probability is not near 1 a round trip
# quantile(cdf(x)) = x and isf(sf(x)) = x (discrete: the probability is taken mid-step).
import json, os, sys
from mpmath import (mp, mpf, erfc, sqrt, betainc, gammainc, binomial, log, exp, loggamma, inf,
                    quad, gamma as G, factorial, floor, nstr)
mp.dps = 60
M = lambda v: mpf(float(v))
ncdf = lambda x: erfc(-x / sqrt(2)) / 2
def pois_w(j, m): return exp(-m + j * log(m) - loggamma(j + 1)) if m > 0 else mpf(j == 0)
def mix_terms(lam):
    m = lam / 2
    if m == 0: return [(0, mpf(1))]
    # Past the mode, stop once a Poisson weight is below 1e-110 (every reference is above 1e-290
    # only by the skip rule, but no noncentral case here is below 1e-40).
    out, j = [], 0
    while True:
        w = pois_w(j, m)
        if j > m and w < mpf(10) ** -110: return out
        out.append((j, w)); j += 1

# ---- continuous families: (cdf, sf), each computed directly, without 1 - x ----
def c_norm(x): return ncdf(x), ncdf(-x)
def c_t(x, v):
    tail = betainc(v / 2, mpf(1) / 2, 0, v / (v + x * x), regularized=True) / 2
    return (tail, 1 - tail) if x < 0 else (1 - tail, tail)
def c_f(x, a, b):
    return (betainc(a / 2, b / 2, 0, a * x / (b + a * x), regularized=True),
            betainc(b / 2, a / 2, 0, b / (b + a * x), regularized=True))
def c_chi2(x, k):
    return gammainc(k / 2, 0, x / 2, regularized=True), gammainc(k / 2, x / 2, inf, regularized=True)
def c_beta(x, a, b):
    return betainc(a, b, 0, x, regularized=True), betainc(a, b, x, 1, regularized=True)
def c_gamma(x, k, s):
    return gammainc(k, 0, x / s, regularized=True), gammainc(k, x / s, inf, regularized=True)
def c_ncchi2(x, k, lam):
    lo = up = mpf(0)
    for j, w in mix_terms(lam):
        lo += w * gammainc(k / 2 + j, 0, x / 2, regularized=True)
        up += w * gammainc(k / 2 + j, x / 2, inf, regularized=True)
    return lo, up
def c_ncf(x, a, b, lam):
    y, lo, up = a * x / (b + a * x), mpf(0), mpf(0)
    for j, w in mix_terms(lam):
        lo += w * betainc(a / 2 + j, b / 2, 0, y, regularized=True)
        up += w * betainc(b / 2, a / 2 + j, 0, 1 - y, regularized=True)
    return lo, up
# Noncentral t, method 1: T = (Z + d) / S with S = sqrt(chi2_v / v); integrate over S.
def nct_quad(t, v, d):
    lg = log(2) + (v / 2) * log(v / 2) - loggamma(v / 2)
    if v < 2:   # substitute w = s^v: the density's s^(v-1) at 0 goes, the integrand is smooth
        def f(w, sign):   # exp(-v w^(2/v) / 2) is below 1e-1000 once w^(2/v) > e^50
            if w > 1 and log(w) * 2 / v > 50: return mpf(0)
            return ncdf(sign * (t * w ** (1 / v) - d)) * exp(lg - v * w ** (2 / v) / 2) / v
        pts = [0, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 5, 10, inf]
        return quad(lambda w: f(w, 1), pts, maxdegree=12), quad(lambda w: f(w, -1), pts, maxdegree=12)
    g = lambda s: exp(lg + (v - 1) * log(s) - v * s * s / 2)
    sm, sd = sqrt(max(v - 1, mpf(0)) / v), 1 / sqrt(2 * v)
    pts = {mpf(0)}
    for c in [sm] + ([d / t] if t != 0 and d / t > 0 else []):
        for k in (-50, -20, -8, -3, -1, 0, 1, 3, 8, 20, 50):
            if c + k * sd > 0: pts.add(c + k * sd)
    pts = sorted(pts) + [inf]
    lo = quad(lambda s: ncdf(t * s - d) * g(s) if s > 0 else mpf(0), pts, maxdegree=12)
    up = quad(lambda s: ncdf(d - t * s) * g(s) if s > 0 else mpf(0), pts, maxdegree=12)
    return lo, up
# Noncentral t, method 2: the series of Lenth (1989), at 120 digits so that 1 - cdf is safe.
def nct_series(t, v, d):
    old = mp.dps; mp.dps = 120
    try:
        neg = t < 0
        if neg: t, d = -t, -d
        x, h = t * t / (t * t + v), d * d / 2
        s = mpf(0)
        if h == 0:
            s = betainc(mpf(1) / 2, v / 2, 0, x, regularized=True)
        else:
            for j in range(int(h + 45 * sqrt(h) + 150) + 1):
                p = exp(-h + j * log(h) - loggamma(j + 1))
                q = d * exp(-h + j * log(h) - loggamma(j + mpf(3) / 2)) / sqrt(2)
                s += p * betainc(j + mpf(1) / 2, v / 2, 0, x, regularized=True) \
                   + q * betainc(j + 1, v / 2, 0, x, regularized=True)
        c = ncdf(-d) + s / 2
        return (1 - c, c) if neg else (c, 1 - c)
    finally:
        mp.dps = old
nct_worst = [mpf(0)]
def c_nct(x, v, d):
    a = nct_quad(x, v, d)
    assert abs(a[0] + a[1] - 1) < mpf(10) ** -40, ("nct integral: tails do not sum to 1", x, v, d)
    if v >= 1000 and abs(d) >= 50: return a   # the series needs hours there; integral only
    b = nct_series(x, v, d)
    for u, w in zip(a, b):
        if w > mpf(10) ** -60: nct_worst[0] = max(nct_worst[0], abs(u - w) / w)
    assert nct_worst[0] < mpf(10) ** -30, ("nct: integral and series disagree", x, v, d)
    return a

# ---- discrete families: (pmf(k), cdf(k), sf(k)) by summing the mass function ----
def d_sum(pmf, k, lo, hi):
    low = sum((pmf(i) for i in range(lo, k + 1)), mpf(0))
    up = sum((pmf(i) for i in range(k + 1, hi + 1)), mpf(0))
    return pmf(k), low, up
def d_binom(k, n, p):
    n = int(n)
    return d_sum(lambda i: binomial(n, i) * p**i * (1 - p)**(n - i), k, 0, n)
def d_pois(k, m):
    return d_sum(lambda i: pois_w(i, m), k, 0, int(max(k, m) + 60 * sqrt(max(k, m)) + 300))
def d_nbinom(k, r, p):
    pmf = lambda i: exp(loggamma(i + r) - loggamma(i + 1) - loggamma(r) + r * log(p) + i * log(1 - p))
    mean = r * (1 - p) / p
    top = int(max(k, mean) + 80 * sqrt(mean / p) + 80 / p + 300)
    return d_sum(pmf, k, 0, top)
def d_hyper(k, r, n, N):
    r, n, N = int(r), int(n), int(N)
    den = binomial(N, n)
    return d_sum(lambda i: binomial(r, i) * binomial(N - r, n - i) / den, k, max(0, n + r - N), min(r, n))

CONT = {  # family: (function, [(parameters, [x, ...]), ...])
 "norm": (c_norm, [((), [-37, -10, -3, -0.5, 1.5, 6, 20])]),
 "t": (c_t, [((3,), [-40, 2]), ((0.5,), [1e6]), ((7,), [2.3646]), ((30,), [-12, 15]), ((1e5,), [4]), ((2.5,), [1e8])]),
 "f": (c_f, [((3, 20), [50, 0.01]), ((5, 10), [5.6]), ((1, 1), [1e6]), ((40, 60), [0.2, 8]), ((2.5, 300), [30])]),
 "chi2": (c_chi2, [((10,), [500, 0.01]), ((2,), [0.002]), ((1,), [60]), ((100,), [30, 250]), ((0.5,), [3])]),
 "beta": (c_beta, [((2, 3), [0.01, 0.5, 0.999]), ((0.5, 0.5), [1e-10, 0.3]), ((50, 80), [0.1, 0.7]), ((5, 1), [1e-20])]),
 "gamma": (c_gamma, [((2, 3), [0.001, 5, 100]), ((0.3, 1), [1e-8, 4]), ((150, 0.5), [30, 75, 140]), ((1, 2), [700])]),
 "nct": (c_nct, [((10, 2), [-3, 1, 2.5, 12]), ((3, -1.5), [-30, 0.5]), ((50, 8), [3, 8.5, 20]), ((4.5, 40), [30, 80]),
                 ((1e4, 0.5), [5]), ((50, 100), [105]), ((2, 0), [4]),
                 ((1e4, 100), [100.5]), ((0.1, 1), [2])]),
 "ncchi2": (c_ncchi2, [((5, 3), [0.01, 6, 60]), ((1, 0.5), [1e-4, 30]), ((20, 100), [40, 120, 300]),
                       ((2.5, 1000), [800, 1300]), ((5, 1e4), [10000]), ((100, 0), [120]), ((1000, 50), [1000]),
                       ((1e4, 50), [10100]), ((1e4, 1e4), [20000]), ((0.1, 2), [1])]),
 "ncf": (c_ncf, [((3, 12, 20), [0.1, 6, 30, 200]), ((5, 20, 1000), [150, 400]), ((1, 5, 0.5), [1e-3, 50]),
                 ((10, 1000, 5), [1.5, 6]), ((40, 8, 60), [2]), ((5, 20, 1e4), [2000]),
                 ((10, 1e4, 5), [3]), ((1e4, 10, 5), [1.2]), ((1e4, 1e4, 2), [1.03]), ((0.2, 0.5, 3), [2])]),
}
DISC = {
 "binom": (d_binom, [((10, 0.3), [0, 3, 9]), ((1000, 0.01), [3, 40]), ((1000, 0.5), [600, 400]), ((50, 0.999), [45]),
                     ((1e6, 1e-5), [30]), ((20, 0.5), [10])]),
 "pois": (d_pois, [((3.2,), [0, 3, 15, 40]), ((0.01,), [0, 3]), ((500,), [400, 500, 700]), ((1e5,), [99000])]),
 "nbinom": (d_nbinom, [((3, 0.4), [0, 4, 40]), ((0.5, 0.1), [2, 100]), ((50, 0.9), [5, 30]), ((200, 0.5), [150, 300]),
                       ((2.5, 0.01), [1500])]),
 "hyper": (d_hyper, [((10, 7, 30), [0, 2, 6]), ((50, 100, 1000), [5, 20]), ((500, 60, 2000), [15, 40]), ((5, 5, 10), [4]),
                     ((1000, 3000, 100000), [30, 80])]),
}
TINY, out = mpf(10) ** -290, []
here = os.path.dirname(os.path.abspath(__file__))
ONLY = sys.argv[1:]   # optional family names: recompute those, keep the rest of reference.json
old = json.load(open(os.path.join(here, "reference.json")))["values"] if ONLY else []
keep = lambda fam: [v for v in old if v["fn"].split("_")[0] == fam]
def add(fn, args, ref): out.append({"fn": fn, "args": [float(a) for a in args], "ref": nstr(ref, 25)})
for fam, (fun, groups) in CONT.items():
    if ONLY and fam not in ONLY: out += keep(fam); continue
    for pars, xs in groups:
        for x in xs:
            lo, up = fun(M(x), *[M(p) for p in pars])
            if lo > TINY: add(fam + "_cdf", [x, *pars], lo)
            if up > TINY: add(fam + "_sf", [x, *pars], up)
            if TINY < lo <= 0.9 and float(lo) > 0: add(fam + "_quantile", [float(lo), *pars], M(x))
            if TINY < up <= 0.9 and float(up) > 0: add(fam + "_isf", [float(up), *pars], M(x))
    print(fam, "done", file=sys.stderr, flush=True)
for fam, (fun, groups) in DISC.items():
    if ONLY and fam not in ONLY: out += keep(fam); continue
    for pars, ks in groups:
        for k in ks:
            pm, lo, up = fun(k, *[M(p) for p in pars])
            if lo > TINY: add(fam + "_cdf", [k, *pars], lo)
            if up > TINY: add(fam + "_sf", [k, *pars], up)
            if pm > TINY and lo <= 0.95: add(fam + "_quantile", [float(lo - pm / 2), *pars], mpf(k))
            if pm > TINY and up + pm <= 0.95: add(fam + "_isf", [float(up + pm / 2), *pars], mpf(k))
    print(fam, "done", file=sys.stderr, flush=True)
note = "noncentral t: integral and Lenth series agree to %s (relative)" % nstr(nct_worst[0], 3)
json.dump({"tool": "mpmath " + __import__("mpmath").__version__, "dps": mp.dps, "note": note, "values": out},
          open(os.path.join(here, "reference.json"), "w"), indent=0)
with open(os.path.join(here, "cases.tsv"), "w") as f:
    for v in out: f.write(v["fn"] + "\t" + "\t".join(repr(a) for a in v["args"]) + "\n")
print(len(out), "values written;", note)

#!/usr/bin/env python3
# Reference values for the third edge round (19 November 2026, the R checks 2 tally faults). Dev only: mpmath.
# Run: python3 test/make_edge3_reference.py   (writes test/edge3_reference.json; about 2 minutes)
# Groups: "chi2big" (chi-squared cdf and sf, df 40 to 2e5, both sides of the mean, mpmath gammainc);
# "ncx2lo" (noncentral chi-squared lower tail, lambda 50 to 1e4, down to 1e-300 and at subnormal x);
# "ncx2hi" (noncentral chi-squared upper tail down to the subnormal range); "ncx2q" (its far quantiles,
# roots found in mpmath); "ncflo" (noncentral F lower tail at tiny x and far lower quantiles); "betaq"
# (beta_isf with q above 1/2 whose answer is below the smallest subnormal); "nctdeep" (noncentral t far tails, referee 3); "review" (cases from the round 3 science review); "rcells" (the 11 R checks 2
# tally-fault cells, from r2_referee.json's mpmath values, recomputed here). 60 digits throughout.
import json, os
from mpmath import mp, mpf, gammainc, betainc, exp, log, loggamma, nstr, findroot, inf
mp.dps = 60
TINY = mpf(2) ** -1074 / 2   # below half the smallest subnormal a double rounds to 0
out = []
def add(fn, args, ref, group):
    out.append({"fn": fn, "args": [float(a) for a in args], "ref": "0.0" if ref < TINY else nstr(ref, 30), "group": group})
def pois(j, h): return exp(-h + j * log(h) - loggamma(j + 1))
def ncx2(x, k, l, upper):   # sum_j Pois(j; l / 2) Q (or P)(k / 2 + j, x / 2); Q by the upward recurrence
    h, z = mpf(l) / 2, mpf(x) / 2
    s, tot, best, j, prev = mpf(k) / 2, mpf(0), mpf(0), 0, mpf(0)
    q = gammainc(s, z, inf, regularized=True) if upper else None
    while True:
        t = pois(j, h) * (q if upper else gammainc(s + j, 0, z, regularized=True))
        tot += t; best = max(best, t)
        if j > h and t < prev and t < best * mpf(10) ** -40: return tot
        prev = t
        if upper: q += exp((s + j) * log(z) - z - loggamma(s + j + 1))   # Q(a + 1) = Q(a) + z^a e^-z / Gamma(a + 1)
        j += 1
def ncf_cdf(x, a, b, l):
    x, a, b, h = mpf(x), mpf(a), mpf(b), mpf(l) / 2
    c = a * x / (a * x + b); tot, best, j, prev = mpf(0), mpf(0), 0, mpf(0)
    while True:
        t = pois(j, h) * betainc(a / 2 + j, b / 2, 0, c, regularized=True)
        tot += t; best = max(best, t)
        if j > h and t < prev and t < best * mpf(10) ** -40: return tot
        prev = t; j += 1
def root(f, p, x0):   # x with f(x) = p, secant on log f against log x
    w = findroot(lambda w: log(f(exp(w))) - log(p), (log(mpf(x0)), log(mpf(x0)) + mpf('0.01')), solver='secant', tol=mpf(10) ** -40)
    return exp(w)
# chi2big
for df in [40, 41, 100, 333.3, 1000, 5000, 8000, 3e4, 2e5]:
    for r in [0.2, 0.5, 0.8, 0.9, 0.95, 1.05, 1.1, 1.25, 1.6, 2, 3, 5]:
        x = float(mpf(df) * r)
        if r < 1: add("chi2_cdf", [x, df], gammainc(mpf(df) / 2, 0, mpf(x) / 2, regularized=True), "chi2big")
        else: add("chi2_sf", [x, df], gammainc(mpf(df) / 2, mpf(x) / 2, inf, regularized=True), "chi2big")
# ncx2lo
for k in [0.5, 1, 2, 5, 20, 100]:
    for l in [50, 200, 1000, 3000, 1e4]:
        for f in [1e-6, 0.01, 0.05, 0.15, 0.3]:
            x = float(mpf(k + l) * f); v = ncx2(x, k, l, False)
            if v > mpf(10) ** -300: add("ncchi2_cdf", [x, k, l], v, "ncx2lo")
for args in [(5e-324, 1, 0.5), (1e-310, 2, 5), (1e-300, 0.5, 100), (1e-200, 3, 10)]:
    add("ncchi2_cdf", list(args), ncx2(*args, False), "ncx2lo")
# ncx2hi
for k in [1, 4, 20, 100]:
    for l in [0.5, 10, 100, 1000]:
        for f in [3, 6, 10]:
            x = float(mpf(k + l) * f + 40 * (k + l) ** 0.5 + 300); v = ncx2(x, k, l, True)
            if mpf(10) ** -320 < v < mpf(10) ** -150: add("ncchi2_sf", [x, k, l], v, "ncx2hi")
# ncx2q (starting points from a coarse scan in mpmath)
for (p, k, l) in [(1e-300, 1, 0.5), (1e-300, 4, 10), (1e-300, 20, 100), (1e-250, 2, 1000), (1e-280, 100, 300), (1e-210, 5, 50)]:
    x0 = 10.0
    while ncx2(x0, k, l, True) > p: x0 *= 1.5
    add("ncchi2_isf", [p, k, l], root(lambda x: ncx2(x, k, l, True), p, x0), "ncx2q")
for (p, k, l) in [(1e-100, 2, 1000), (1e-200, 5, 3000), (1e-60, 20, 500)]:
    x0 = float(k + l)
    while ncx2(x0, k, l, False) > p: x0 /= 1.5
    add("ncchi2_quantile", [p, k, l], root(lambda x: ncx2(x, k, l, False), p, x0), "ncx2q")
add("ncchi2_quantile", [1e-300, 1, 0.5], mpf(0), "ncx2q")   # the cdf at the smallest subnormal is 1.4e-162
# ncflo
for (a, b, l) in [(1, 5, 200), (3, 30, 10), (1, 5, 10), (2, 8, 500)]:
    for x in [1e-200, 1e-300, 1e-310]:
        add("ncf_cdf", [x, a, b, l], ncf_cdf(x, a, b, l), "ncflo")
    if ncf_cdf(5e-324, a, b, l) > mpf(10) ** -300: add("ncf_quantile", [1e-300, a, b, l], mpf(0), "ncflo")
# betaq: isf(q) = quantile(1 - q); here below the smallest subnormal
for (q, a, b) in [(0.9, 0.001, 1000), (0.6, 0.001, 1), (0.99, 0.002, 50), (0.75, 0.0005, 3)]:
    assert betainc(a, b, 0, mpf(2) ** -1074, regularized=True) > 1 - mpf(q)
    add("beta_isf", [q, a, b], mpf(0), "betaq")
# nctdeep: noncentral t tails far from delta whose integrand peaks beyond S = sqrt(v) + 14 (referee 3 found
# nct_cdf(1, 5, 30) 7.4e-8 low); the integral over S, chi with v df, by quadrature on a fine fixed grid
from mpmath import erfc, sqrt as msqrt, gamma as mgamma, quad, linspace
def nct_tail(t, v, dl, upper):
    v, t, dl, sg = mpf(v), mpf(t), mpf(dl), 1 if upper else -1
    f = lambda s: s ** (v - 1) * exp(-s * s / 2) / (2 ** (v / 2 - 1) * mgamma(v / 2)) * erfc(sg * (t * s / msqrt(v) - dl) / msqrt(2)) / 2
    return quad(f, linspace(0, 80, 801))
for (fn, t, v, dl) in [("nct_cdf", 1, 5, 30), ("nct_cdf", 2, 10, 40), ("nct_cdf", 0.5, 3, 20), ("nct_cdf", 3, 20, 45),
                       ("nct_sf", -1, 5, -30), ("nct_sf", -2, 8, -35), ("nct_cdf", 1, 2, 25)]:
    add(fn, [t, v, dl], nct_tail(t, v, dl, fn == "nct_sf"), "nctdeep")
# review: the science review of round 3 (lgamma cancellation at large df2, Boost NaN at tiny x, Boost's
# noncentral chi-squared tails above the old switch points, shapes k / 2 + j not exact in double)
for args in [(5e-324, 0.01, 1e4, 1), (5e-324, 1, 1e4, 200), (1e-300, 1, 1, 1), (1e-250, 1.5, 0.5, 3)]:
    add("ncf_cdf", list(args), ncf_cdf(*args), "review")
add("ncchi2_sf", [1e-310, 4, 1e4], mpf(1) - ncx2(1e-310, 4, 1e4, False), "review")
for (fn, x, k, l) in [("ncchi2_sf", 14710.549185993515, 4, 1e4), ("ncchi2_cdf", 7877.092251656463, 4, 1e4),
                      ("ncchi2_sf", 7269.441342600765, 40.02, 3000), ("ncchi2_sf", 1060, 4, 100), ("ncchi2_cdf", 2800, 300, 3000)]:
    add(fn, [x, k, l], ncx2(x, k, l, fn == "ncchi2_sf"), "review")
# rcells
ref = json.load(open(os.path.join(os.path.dirname(__file__), "r2_referee.json")))
cells = ["chi2_sf:8000,5000", "beta_isf:0.9,0.001,1000", "ncchi2_sf:1500,1,0.5", "ncchi2_quantile:1e-300,1,0.5",
         "ncchi2_isf:1e-300,4,10", "ncchi2_isf:1e-300,20,100", "ncchi2_cdf:0.000001,2,1000", "ncchi2_cdf:0.5,2,1000",
         "ncchi2_cdf:5,2,1000", "ncchi2_cdf:30,2,1000", "ncf_quantile:1e-300,1,5,200"]
for c in cells:
    fn, a = c.split(":"); a = [float(t) for t in a.split(",")]
    v = next(v for v in ref["values"] if v["fn"] == fn and [float(t) for t in v["args"]] == a); out.append({"fn": v["fn"], "args": [float(a) for a in v["args"]], "ref": v["mp"], "group": "rcells"})
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "edge3_reference.json"), "w") as f:
    json.dump({"tool": "mpmath " + __import__("mpmath").__version__, "digits": 60, "cases": out}, f, indent=0)
print(len(out), "cases")

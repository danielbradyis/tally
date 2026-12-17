#!/usr/bin/env python3
# Reference values for the second edge round (19 November 2026). Dev only: needs mpmath.
# Run: python3 test/make_edge2_reference.py   (writes test/edge2_reference.json; a few minutes)
# Groups: "top" (F and noncentral F tails where df1 x overflows, near 1e308); "subnormal" (f_isf and
# ncf_isf with q down to the subnormal range; an answer above the largest double is "inf");
# "shortcut" (Boost's incomplete beta with a = 1 or b = 1: beta(1, b), beta(a, 1), F with 2 df on either
# side, t with 2 df); "farq" (far quantiles of beta and of the noncentral t); "random" (a seeded random
# sweep of the noncentral t, chi-squared and F between the tested points, 50 digits).
# Formulas and the two-method noncentral t come from make_edge_reference.py (imported, not copied).
import json, os, random, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import make_edge_reference as E          # its module code builds edge_reference cases in memory only
from mpmath import mp, mpf, sqrt, nstr, findroot, log, exp, log1p, expm1
M, CDF, FAST = E.M, E.CDF, E.FAST
def beta_cdf(x, a, b):   # closed forms where a or b is 1 (mpmath's betainc loses digits near 1 at b = 1e-3)
    if a == 1: return 1 - (1 - x) ** b if x < mpf(1) / 2 else 1 - exp(b * log(1 - x))
    if b == 1: return x ** a
    return E.I(a, b, x)
CDF["beta"] = FAST["beta"] = beta_cdf
TOP = mpf(2) ** 1024 * (1 - mpf(2) ** -53)   # the largest double
out = []
def add(fn, args, ref, group):
    r = "inf" if ref > TOP else nstr(ref, 30)
    out.append({"fn": fn, "args": [float(a) for a in args], "ref": r, "group": group, "x": ref})
def tails(fam, x, pars, group):   # the upper tail directly where 1 - cdf would lose it
    X, P = M(x), list(map(M, pars))
    with mp.workdps(400 if fam == "beta" else mp.dps):   # beta: 1 - x exact for every double used
        c = CDF[fam](X, *P)
        s = (f_sf(X, *P) if fam == "f" else CDF["t"](-X, *P) if fam == "t" else
             beta_cdf(1 - X, P[1], P[0]) if fam == "beta" else 1 - c)
        add(fam + "_cdf", [x, *pars], c, group); add(fam + "_sf", [x, *pars], s, group)
def sf_of(fam, P, upper_cdf):
    return upper_cdf if upper_cdf else (lambda x: 1 - CDF[fam](x, *P))
def root(f, lo, hi, guess=None):   # f increasing; bisection in log space on one half line, then Illinois
    if guess is not None and guess != 0:   # a starting bracket round a double guess, widened until it holds
        g, w = mpf(guess), mpf(10) ** -6
        for _ in range(40):
            a, b = sorted((g * (1 - w), g * (1 + w)))
            if f(a) < 0 < f(b):
                return findroot(f, (a, b), solver="illinois", tol=mpf(10) ** (-2 * mp.dps + 10), verify=False)
            w *= 10
            if w >= 1: break
    lo, hi = mpf(lo), mpf(hi)
    if lo < 0 < hi:
        if f(mpf(0)) < 0: lo = mpf(10) ** -300
        else: hi = -mpf(10) ** -300
    neg = hi <= 0
    a, b = (-hi, -lo) if neg else (lo, hi)   # magnitudes
    for _ in range(100):
        m = sqrt(a * b)
        below = f(-m if neg else m) < 0         # the trial point is below the root
        if below != neg: a = m
        else: b = m
    if a == b: return -a if neg else a
    s = -1 if neg else 1                       # then Illinois (bracketed) on u = log of the magnitude
    g = lambda u: f(s * exp(u))
    u = findroot(g, (log(a), log(b)), solver="illinois", tol=mpf(10) ** (-2 * mp.dps + 10), verify=False)
    return s * exp(u)
def L(v): return log(v) if v > 0 else -mpf(10) ** 9   # a cdf that rounds to 0 or below at a far bracket end
def quants(fam, p, pars, lo, hi, group, kinds=("quantile", "isf"), fast=None, sf=None, guess=None):
    P = list(map(M, pars)); F = fast or FAST[fam]
    for kind in kinds:
        if kind == "quantile":
            f = lambda x: L(F(x, *P)) - log(M(p))            # on the log scale: p may be far below 1e-60
        else:
            f = (lambda x: log(M(p)) - log(sf(x, *P))) if sf else (lambda x: F(x, *P) - 1 + M(p))
        x = root(f, lo, hi, guess and guess[kind])
        tol = mpf(10) ** -20 * (1 if kind == "quantile" or sf else M(p))   # every root is checked
        assert abs(f(x)) < tol, ("root not found", fam, kind, p, pars, f(x))
        add(fam + "_" + kind, [p, *pars], x, group)
def beta_q(p, a, b, group, lo):   # isf(q, a, b) = 1 - quantile(q, b, a), at 400 digits so 1 - y keeps its digits
  with mp.workdps(400):
    def q(a, b):   # bisection on logit(x), which keeps both ends; 150 steps reach 1e-25 in x and in 1 - x
        A, B, P = M(a), M(b), M(p)
        lo_, hi_ = log(lo) - 1, -(log(lo) - 1)
        def cdf_m(m):   # cdf at x = 1 / (1 + e^-m); log x and log(1 - x) by log1p, exact at both ends
            lx, lcx = -log1p(exp(-m)), -log1p(exp(m))
            if A == 1: return -expm1(B * lcx)
            if B == 1: return exp(A * lx)
            return E.I(A, B, exp(lx))
        for _ in range(150):
            m = (lo_ + hi_) / 2
            if cdf_m(m) < P: lo_ = m
            else: hi_ = m
        x = 1 / (1 + exp(-(lo_ + hi_) / 2)); cx = 1 / (1 + exp((lo_ + hi_) / 2))
        assert abs(cdf_m((lo_ + hi_) / 2) - P) < mpf(10) ** -20 * P, ("beta root", p, a, b)
        return x, cx
    x, _ = q(a, b); add("beta_quantile", [p, a, b], x, group)
    _, cx = q(b, a); add("beta_isf", [p, a, b], cx, group)
def t_sf(x, v): return CDF["t"](-x, v)
# F upper tail directly (no 1 - cdf): I_{b/(b + a x)}(b/2, a/2), and its noncentral mixture
def f_sf(x, a, b): return E.I(b / 2, a / 2, b / (b + a * x))
def ncf_sf(x, a, b, lam): return E.mix(lam, lambda j: E.I(b / 2, a / 2 + j, b / (b + a * x)))

from mpmath import quad, gamma, inf
def nct_quad(t, v, d):   # as in make_edge_reference.py, with break points down to 1e-20: far out the
    c = 2 ** (1 - v / 2) / gamma(v / 2)   # mass of the chi variable that matters sits near d sqrt(v) / |t|
    g = lambda s: E.Phi(t * s / sqrt(v) - d) * c * s ** (v - 1) * exp(-s * s / 2)
    return quad(g, [0] + [mpf(10) ** k for k in range(-20, 2)] + [2, 4, 8, 16, 32, inf])
def nct_checked(x, v, d):   # the series, checked by the integral to 1e-20 relative (the integral
    b, a = E.nct_series(x, v, d), nct_quad(x, v, d)   # alone is weaker far out at small df)
    assert abs(a - b) <= mpf(10) ** -20 * abs(b), ("nct methods differ", x, v, d, a, b)
    return b
import time; T0 = time.time()
def stage(name): print(f"{time.time() - T0:7.1f} s  {name}", flush=True)
mp.dps = 50
# top of the double range
for a, b in ((2, 2), (1, 1), (5, 3), (2, 1), (10, 2)):
    for x in (1e300, 1e307, 1e308, 1.7e308, 1.7976931348623157e308):
        add("f_sf", [x, a, b], f_sf(M(x), M(a), M(b)), "top"); add("f_cdf", [x, a, b], 1 - f_sf(M(x), M(a), M(b)), "top")
        for lam in (1.0, 20.0):
            s = ncf_sf(M(x), M(a), M(b), M(lam))
            add("ncf_sf", [x, a, b, lam], s, "top"); add("ncf_cdf", [x, a, b, lam], 1 - s, "top")
stage("top")
# subnormal and near-subnormal q in the isf (the answer can be above the largest double: "inf")
for a, b in ((2, 2), (5, 3), (3, 4), (10, 6), (2, 1)):
    for q in (1e-300, 1e-307, 2.2250738585072014e-308, 1e-308, 5.6e-309, 1e-310, 1e-320, 5e-324):
        quants("f", q, (a, b), 1e-10, mpf(10) ** 700, "subnormal", ("isf",), sf=lambda x, a, b: f_sf(x, a, b))
        for lam in (1.0, 5.0):
            quants("ncf", q, (a, b, lam), 1e-10, mpf(10) ** 700, "subnormal", ("isf",), sf=lambda x, a, b, l: ncf_sf(x, a, b, l))
stage("subnormal")
# Boost shortcuts: incomplete beta with a = 1 or b = 1
XS = (1e-300, 1e-100, 1e-16, 1e-8, 1e-3, 0.3, 0.7, 0.999, 1 - 2.0 ** -40, 1 - 2.0 ** -52)
for a, b in ((1, 0.5), (1, 3), (1, 1000), (0.5, 1), (3, 1), (1000, 1), (1, 1), (1, 1e-3), (1e-3, 1)):
    for x in XS: tails("beta", x, (a, b), "shortcut")
    for p in (1e-300, 1e-30, 1e-8, 0.3, 0.9, 1 - 1e-8):
        beta_q(p, a, b, "shortcut", mpf(10) ** -3000000)
for x in (-1e300, -1e150, -1e8, -1e3, -1.0, -1e-6, -1e-300, 1e-300, 1e-6, 1.0, 1e3, 1e8, 1e150, 1e300): tails("t", x, (2,), "shortcut")
for p in (1e-300, 1e-100, 1e-20, 1e-8, 0.3, 0.6): quants("t", p, (2,), -mpf(10) ** 200, mpf(10) ** 200, "shortcut", sf=t_sf)
for a, b in ((2, 5), (4, 2), (2, 2), (2, 1000), (1000, 2), (2, 0.5)):
    for x in (1e-300, 1e-12, 1e-3, 1.0, 1e3, 1e12, 1e100):
        tails("f", x, (a, b), "shortcut")
    for p in (1e-100, 1e-8, 0.5):
        quants("f", p, (a, b), mpf(10) ** -400, mpf(10) ** 300, "shortcut", sf=f_sf)
stage("shortcut")
# far quantiles of beta and of the noncentral t
for a, b in ((2, 3), (0.5, 5), (5, 0.5), (30, 40), (0.1, 0.1)):
    for p in (1e-300, 1e-100, 1e-30, 1e-12):
        beta_q(p, a, b, "farq", mpf(10) ** -100000)
mp.dps = 60
for v, d in ((5, 1.0), (5, -2.0), (20, 5.0), (2, 2.0), (50, -10.0)):
    for p in (1e-12, 1e-30):
        # both by the series at 60 digits (30 left after 1 - x); each root checked by the integral below
        quants("nct", p, (v, d), -mpf(10) ** 40, mpf(10) ** 40, "farq", ("quantile",), fast=E.nct_series)
        quants("nct", p, (v, d), -mpf(10) ** 40, mpf(10) ** 40, "farq", ("isf",), fast=E.nct_series)
for c in out[-20:]:   # the other method agrees to 1e-25 relative
    x, p, v, d = mpf(c["ref"]), M(c["args"][0]), M(c["args"][1]), M(c["args"][2])
    got = nct_quad(x, v, d) if c["fn"] == "nct_quantile" else nct_quad(-x, v, -d)
    assert abs(got - p) < mpf(10) ** -25 * p, (c, got)
stage("farq")
CDF["nct"] = nct_checked
# seeded random sweep of the noncentral families between the tested points (50 digits)
mp.dps = 50
rng = random.Random(20261119)
# SciPy (which calls Boost) gives only the starting bracket: the root is found and checked in mpmath
from scipy import stats
def hint(dist, p): return {"quantile": float(dist.ppf(p)), "isf": float(dist.isf(p))}
def lu(lo, hi): return float(nstr(exp(log(mpf(lo)) + (log(mpf(hi)) - log(mpf(lo))) * rng.random()), 6))
for i in range(30):
    v, d = lu(0.5, 300), round(rng.uniform(-20, 20), 3)
    p = lu(1e-8, 0.5) if rng.random() < 0.5 else 1 - lu(1e-8, 0.5)
    quants("nct", p, (v, d), -mpf(10) ** 12, mpf(10) ** 12, "random", fast=E.nct_series, guess=hint(stats.nct(v, d), p))
    x = float(out[-2]["ref"]); tails("nct", x, (v, d), "random")
stage("random nct")
for i in range(30):
    k, lam = lu(0.5, 300), lu(0.01, 300)
    p = lu(1e-8, 0.5) if rng.random() < 0.5 else 1 - lu(1e-8, 0.5)
    quants("ncchi2", p, (k, lam), mpf(10) ** -300, mpf(10) ** 5, "random", guess=hint(stats.ncx2(k, lam), p))
    x = float(out[-2]["ref"]); tails("ncchi2", x, (k, lam), "random")
for i in range(30):
    a, b, lam = lu(0.5, 300), lu(0.5, 300), lu(0.01, 300)
    p = lu(1e-8, 0.5) if rng.random() < 0.5 else 1 - lu(1e-8, 0.5)
    quants("ncf", p, (a, b, lam), mpf(10) ** -300, mpf(10) ** 60, "random", guess=hint(stats.ncf(a, b, lam), p))
    x = float(out[-2]["ref"]); tails("ncf", x, (a, b, lam), "random")

stage("random")
path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "edge2_reference.json")
with open(path, "w") as fh:
    for c in out: c.pop("x")
    json.dump({"tool": "mpmath " + __import__("mpmath").__version__, "digits": 50, "cases": out}, fh, indent=0)
    fh.write("\n")
print(len(out), "cases written to", path)

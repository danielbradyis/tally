#!/usr/bin/env python3
# Reference values for the zero and near-zero noncentrality edges and for the small-argument
# arcsine cases (t with 1 df, F with 1 and 1 df, beta(1/2, 1/2)), and for far upper quantiles of F
# and noncentral F. Dev only: needs mpmath.
# Run: python3 test/make_edge_reference.py   (about two minutes; writes test/edge_reference.json)
# Independent of make_reference.py. Working precision 60 digits (110 for the far quantiles), 30 written. Every argument is
# an exact double. Noncentral t by two methods (integral over the chi variable; the AS 243
# series): the script stops if they differ by more than 1e-45 relative.
import json, os
from mpmath import (mp, mpf, sqrt, betainc, gammainc, exp, log, loggamma, gamma, erfc, quad,
                    findroot, inf, nstr, pi, atan)
mp.dps = 60
M = lambda v: mpf(float(v))
I = lambda a, b, z: betainc(a, b, 0, z, regularized=True)
Phi = lambda z: erfc(-z / sqrt(2)) / 2

def t_cdf(x, v):
    if x == 0: return mpf(1) / 2
    tail = I(v / 2, mpf(1) / 2, v / (v + x * x)) / 2
    return 1 - tail if x > 0 else tail
def f_cdf(x, a, b): return I(a / 2, b / 2, a * x / (a * x + b))
def chi2_cdf(x, k): return gammainc(k / 2, 0, x / 2, regularized=True)
def beta_cdf(x, a, b): return I(a, b, x)

def pois(j, m): return exp(-m + j * log(m) - loggamma(j + 1)) if m > 0 else mpf(j == 0)
def mix(lam, term):   # Poisson(lam / 2) mixture; the weights fall fast for the small lam used here
    s, j = mpf(0), 0
    while True:
        w = pois(j, lam / 2)
        s += w * term(j)
        if j > lam / 2 and w < mpf(10) ** -70: return s
        j += 1
def ncchi2_cdf(x, k, lam): return mix(lam, lambda j: chi2_cdf(x, k + 2 * j))
def ncf_cdf(x, a, b, lam):
    z = a * x / (a * x + b)
    return mix(lam, lambda j: I(a / 2 + j, b / 2, z))

def nct_quad(t, v, d):   # P(T <= t) = integral over s of Phi(t s / sqrt(v) - d) chi_v(s)
    c = 2 ** (1 - v / 2) / gamma(v / 2)
    g = lambda s: Phi(t * s / sqrt(v) - d) * c * s ** (v - 1) * exp(-s * s / 2)
    return quad(g, [0, 0.5, 1, 2, 4, 8, 16, 32, inf])
def nct_series(t, v, d):  # AS 243 (Lenth 1989) for t >= 0; reflection below it
    if t < 0: return 1 - nct_series(-t, v, -d)
    z, h = t * t / (t * t + v), d * d / 2
    s, j = mpf(0), 0
    while True:
        p = pois(j, h)
        q = d * exp(-h + j * log(h) - loggamma(j + mpf(3) / 2)) / sqrt(2) if h > 0 else mpf(0)
        s += p * I(j + mpf(1) / 2, v / 2, z) + q * I(j + 1, v / 2, z)
        if j > h and p < mpf(10) ** -70: break
        j += 1
    return Phi(-d) + s / 2
def nct_cdf(x, v, d):
    a, b = nct_quad(x, v, d), nct_series(x, v, d)
    assert abs(a - b) <= mpf(10) ** -45 * abs(b), ("nct methods differ", x, v, d, a, b)
    return b

CDF = {"t": t_cdf, "f": f_cdf, "chi2": chi2_cdf, "beta": beta_cdf,
       "nct": nct_cdf, "ncchi2": ncchi2_cdf, "ncf": ncf_cdf}
FAST = dict(CDF, nct=nct_series)   # root finding; the root is then checked with CDF
out = []
def add(fn, args, ref, group): out.append({"fn": fn, "args": [float(a) for a in args], "ref": nstr(ref, 30), "group": group})
def tails(fam, x, pars, group):
    c = CDF[fam](M(x), *map(M, pars))
    add(fam + "_cdf", [x, *pars], c, group); add(fam + "_sf", [x, *pars], 1 - c, group)
def quants(fam, p, pars, lo, hi, group, kinds=("quantile", "isf")):   # x with cdf(x) = p, and x with sf(x) = p
    P = list(map(M, pars))
    for kind, target in (("quantile", M(p)), ("isf", 1 - M(p))):
        if kind not in kinds: continue
        f = lambda x: FAST[fam](x, *P) - target
        a, b = mpf(lo), mpf(hi)            # bisection (in log space on a half line), then secant
        pos = a > 0
        for _ in range(80):
            m = sqrt(a * b) if pos else (a + b) / 2
            if f(m) < 0: a = m
            else: b = m
        x = findroot(f, (a, b), solver="secant", tol=mpf(10) ** -110, verify=False)
        assert abs(CDF[fam](x, *P) - target) < mpf(10) ** -40 * min(target, 1 - target), (fam, kind, p, pars)
        add(fam + "_" + kind, [p, *pars], x, group)

if __name__ == "__main__":   # make_edge2_reference.py imports the formulas above
  SMALL = [0.0, 1e-12, 1e-6, 1e-3]
  for lam in SMALL:
      g = "zero" if lam == 0 else "near"
      for (a, b), xs in (((3, 20), [0.01, 1.0, 2.5, 30.0]), ((1, 1), [1e-12, 1e-6, 0.5, 1e6]), ((10, 5), [0.2, 4.0])):
          for x in xs: tails("ncf", x, (a, b, lam), g)
          for p in (1e-10, 0.3, 0.975): quants("ncf", p, (a, b, lam), 1e-40, 1e30, g)
      for k, xs in ((3, [0.01, 2.5, 40.0]), (1, [1e-12, 1e-6, 1.0, 30.0]), (50, [20.0, 60.0])):
          for x in xs: tails("ncchi2", x, (k, lam), g)
          for p in (1e-10, 0.3, 0.975): quants("ncchi2", p, (k, lam), 1e-40, 1e4, g)
  for d in SMALL + [-1e-12, -1e-6, -1e-3]:
      g = "zero" if d == 0 else "near"
      for v, xs in ((7, [-4.0, -1e-6, 0.0, 1e-6, 1.5, 12.0]), (1, [-1e-6, 1e-9, 1e-6, 1e-3, 2.0, 1e6]), (30, [-2.0, 2.0])):
          for x in xs: tails("nct", x, (v, d), g)
          for p in (1e-6, 0.3, 0.975): quants("nct", p, (v, d), -1e9 if v == 1 else -1e3, 1e9 if v == 1 else 1e3, g)
  # The arcsine cases: Boost's incomplete beta at a = b = 1/2 loses digits in the complement.
  for x in (-1e6, -1.0, -1e-3, -1e-6, -1e-9, 1e-12, 1e-9, 1e-6, 1e-3, 0.5, 1.0, 30.0, 1e6, 1e15): tails("t", x, (1,), "arcsine")
  for v in (0.5, 2, 3):
      for x in (-1e-6, 1e-6, 1e-3): tails("t", x, (v,), "arcsine")
  for x in (1e-18, 1e-12, 1e-6, 1e-3, 0.5, 1.0, 2.0, 1e3, 1e6, 1e12, 1e18): tails("f", x, (1, 1), "arcsine")
  for x in (1e-18, 1e-12, 1e-6, 1e-3, 0.25, 0.5, 0.75, 0.999, 0.999999999999): tails("beta", x, (0.5, 0.5), "arcsine")
  # Far upper quantiles of F and noncentral F (answers up to 1e34), where Boost alone drifts.
  mp.dps = 110   # the beta variable is within 1e-34 of 1 here
  for a, b in ((1, 1), (3, 1), (2, 2), (5, 3)):
      for lam in (0.0, 1e-3, 5.0):
          for q in (1e-4, 1e-8, 1e-12, 1e-17): quants("ncf", q, (a, b, lam), 1e-40, 1e60, "far", ("isf",))
          for p in (0.999, 1 - 2.0 ** -30, 1 - 2.0 ** -50): quants("ncf", p, (a, b, lam), 1e-40, 1e60, "far", ("quantile",))
      for q in (1e-4, 1e-8, 1e-12, 1e-17): quants("f", q, (a, b), 1e-40, 1e60, "far", ("isf",))

  path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "edge_reference.json")
  with open(path, "w") as fh:
      json.dump({"tool": "mpmath " + __import__("mpmath").__version__, "digits": 60, "cases": out}, fh, indent=0)
      fh.write("\n")
  print(len(out), "cases written to", path)

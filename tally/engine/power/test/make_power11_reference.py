# Dev only (needs mpmath 1.4). Writes power11_reference.json: large-n whole-n cases for power-11 (2026-11-19).
# Each case puts the real root r of "power(n) = target" a little below or above a whole number: target = power(r) at
# 30 digits, so the smallest whole n with power(n) >= target is ceil(r), and the power at ceil(r) - 1 and ceil(r) is stored.
# Independent of power.mjs: the same planning formulas written out here (the engine's large-df forms, df > 1e4):
#  - one-sample t, two-sided, the engine's model at df > 1e4: T' ~ N(delta, 1) with critical z(1 - alpha/2), delta = d sqrt(n).
#    For information only, the exact noncentral t power at n (P(T'(+-delta) > z) integrated over V ~ chi2(n - 1),
#    T' = (Z + delta) / sqrt(V / df)) is stored as powerAtExactT: the limit differs from it by up to about 5e-7 here.
#  - two proportions (pooled z, normal approximation, Fleiss et al. 2003 4.2), equal groups.
#  - Pearson r (Fisher z with the bias term, Cohen 1988 ch. 3), critical r from z at df > 1e4.
# Seeded (random.Random(20261119)); about 1 min.
import json, random
from mpmath import mp, mpf, quad, sqrt, ncdf, findroot, atanh, exp, log, gamma, ceil, inf
mp.dps = 30
zq = lambda p: findroot(lambda x: ncdf(x) - p, 0)
A = mpf('0.05'); ZC = zq(1 - A / 2)

def t1(n, d):
    dl = d * sqrt(n)
    return ncdf(dl - ZC) + ncdf(-dl - ZC)

def t1_exact(n, d):
    df = n - 1; dl = d * sqrt(n)
    # chi2(df) density in u = (v - df) / sqrt(2 df), a sharp peak at 0
    s = sqrt(2 * df)
    lpdf = lambda v: (df / 2 - 1) * log(v) - v / 2 - (df / 2) * log(2) - mp.loggamma(df / 2)
    g = lambda u: exp(lpdf(df + s * u)) * s * (ncdf(dl - ZC * sqrt((df + s * u) / df)) + ncdf(-dl - ZC * sqrt((df + s * u) / df)))
    return quad(g, [-df / s, -12, -4, 0, 4, 12, 60])

def prop(n, p1, p2):
    pb = (p1 + p2) / 2; se0 = sqrt(pb * (1 - pb) * 2 / n); se1 = sqrt((p1 * (1 - p1) + p2 * (1 - p2)) / n)
    diff = abs(p1 - p2)
    return ncdf((diff - ZC * se0) / se1) + ncdf((-diff - ZC * se0) / se1)

def cor(n, r):
    tc = ZC; zc = atanh(sqrt(tc * tc / (tc * tc + n - 2)))
    zr = atanh(r) + r / (2 * (n - 1)); s = sqrt(n - 3)
    return ncdf((abs(zr) - zc) * s) + ncdf((-abs(zr) - zc) * s)

def root_near(f, lo, hi, want):  # real n with f(n) = want (f increasing), bisection at 30 digits
    for _ in range(120):
        m = (lo + hi) / 2
        if f(m) >= want: hi = m
        else: lo = m
    return hi

rng = random.Random(20261119)
offsets = ['2e-6', '1e-5', '2.5e-5', '5e-5']  # r = k - offset, just below a whole number (a root just above one
# moves the power by about 1e-16, below what a double target can carry; the JS grid covers that side)
cases = []
for kind, count in (('t1', 6), ('prop', 8), ('cor', 8)):
    for i in range(count):
        q = mpf(0.55 + 0.4 * rng.random())
        if kind == 't1':
            d = mpf(0.0045 + 0.002 * rng.random()); f = lambda n: t1(n, d); par = {'d': float(d)}
            guess = (ZC + zq(q)) ** 2 / d ** 2
        elif kind == 'prop':
            p2 = mpf(0.5035 + 0.0007 * rng.random()); f = lambda n: prop(n, mpf('0.5'), p2); par = {'p1': 0.5, 'p2': float(p2)}
            guess = (ZC + zq(q)) ** 2 * 2 * mpf('0.25') / (p2 - mpf('0.5')) ** 2
        else:
            r = mpf(0.005 + 0.001 * rng.random()); f = lambda n: cor(n, r); par = {'r': float(r)}
            guess = (ZC + zq(q)) ** 2 / atanh(r) ** 2 + 3
        # the engine reads p2, d, r as doubles: use exactly those values
        if kind == 't1': d = mpf(par['d'])
        elif kind == 'prop': p2 = mpf(par['p2'])
        else: r = mpf(par['r'])
        k = int(ceil(guess)); off = mpf(offsets[i % len(offsets)]); rr = k - off
        want = f(rr)
        n = int(ceil(rr))
        cases.append({'kind': kind, **par, 'target': float(want), 'n': n, 'root': float(rr),
                      'powerBelow': float(f(n - 1)), 'powerAt': float(f(n)), **({'powerAtExactT': float(t1_exact(n, d))} if kind == 't1' else {}), 'targetExact': mp.nstr(want, 25)})
        # the double target must keep the order: power(n - 1) < target <= power(n)
        assert f(n - 1) < mpf(float(want)) <= f(n), (kind, n)
        print(kind, n, mp.nstr(f(n - 1) - want, 5), mp.nstr(f(n) - want, 5), flush=True)
json.dump({'source': 'make_power11_reference.py, mpmath 1.4.1 at 30 digits, seed 20261119', 'cases': cases}, open(__file__.replace('make_power11_reference.py', 'power11_reference.json'), 'w'), indent=1)

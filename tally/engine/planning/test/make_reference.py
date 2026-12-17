# Independent references for planning.mjs (SciPy 1.18, mpmath 1.4). Run: python3 make_reference.py > reference.json
import json, numpy as np
from scipy import stats, integrate
ref = {}
# exact E(range) of n standard normals and E of normal order statistics, by quadrature (not the Blom form)
def xi(n):
    f = lambda x: 1 - stats.norm.cdf(x)**n - stats.norm.sf(x)**n
    return integrate.quad(f, -12, 12, epsabs=1e-13, epsrel=1e-13)[0]
ref['xi'] = {n: xi(n) for n in (2, 5, 10, 27, 50)}
def eta(Q):  # 2 E(Z_(3Q+1)), n = 4Q + 1
    n = 4*Q+1; r = 3*Q+1
    c = np.math.factorial(n) / (np.math.factorial(r-1) * np.math.factorial(n-r)) if hasattr(np,'math') else None
    from math import factorial
    c = factorial(n) / (factorial(r-1) * factorial(n-r))
    f = lambda x: x * c * stats.norm.cdf(x)**(r-1) * stats.norm.sf(x)**(n-r) * stats.norm.pdf(x)
    return 2 * integrate.quad(f, -12, 12, epsabs=1e-13)[0]
ref['eta'] = {4*Q+1: eta(Q) for Q in (1, 2, 5, 12)}
ref['tq'] = {n: stats.t.ppf(0.975, n-1) for n in (2, 6, 12, 30, 200)}
# noncentral t power (two-sided 0.05), equal n per side, d = delta/sd
def pw(d, df, scale):
    c = stats.t.ppf(0.975, df); nc = d*scale
    return stats.nct.sf(c, df, nc) + stats.nct.cdf(-c, df, nc)
ref['power'] = {f'{d}_{n}': pw(d, 2*n-2, np.sqrt(n/2)) for d in (0.5, 0.8, 1.0, 1.5) for n in (2, 6, 10, 30)}
# holders: sd of a holder mean, n holders per side
def holders(d, m, icc, H, power):
    vs = icc + (1-icc)/m; return pw(d/np.sqrt(vs), 2*H-2, np.sqrt(H/2))
def need(d, m, icc, power):
    H = 2
    while holders(d, m, icc, H, power) < power: H += 1
    return H
ref['cluster_n'] = {f'{m}_{icc}_{d}_{p}': need(d, m, icc, p) for m, icc in ((4, .05), (4, .20), (25, .05), (25, .20)) for d in (.2, .5, .8) for p in (.8, .9)}
ref['cluster_pow2'] = holders(1.0, 4, 0.15, 2, 0)
def nd(d, p, paired=False):
    n = 2
    while (pw(d, n-1, np.sqrt(n)) if paired else pw(d, 2*n-2, np.sqrt(n/2))) < p: n += 1
    return n
ref['n_two'] = {f'{d}_{p}': nd(d, p) for d in (0.5, 0.8, 1.0, 1.5) for p in (0.8, 0.9)}
ref['n_paired'] = {f'{d}_{p}': nd(d, p, True) for d in (0.5, 1.0) for p in (0.8, 0.9)}
print(json.dumps(ref, indent=1))

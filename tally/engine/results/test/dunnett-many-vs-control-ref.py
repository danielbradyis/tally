"""Independent SciPy reference for sizing k treatments against one control with Dunnett's test (Dunnett 1955), equal n per group,
two-sided alpha 0.05, power 0.80 for each treatment-control comparison, standardised difference d (plan-novice L7b, 10 Dec 2026).
Run: python3 dunnett-many-vs-control-ref.py   Output saved in dunnett-many-vs-control-ref.txt.
The critical value c solves P(max_i |T_i| < c) = 1 - alpha, where the T_i share one chi (df = (k+1)(n-1)) and are equicorrelated
(rho = 0.5): the exact one-dimensional integral over the chi variable and the common normal factor, by Gauss-Legendre / quad.
Per-comparison power is P(|t'| > c), t' noncentral t with df = (k+1)(n-1) and noncentrality d sqrt(n/2)."""
import numpy as np
from scipy import stats, integrate, optimize

alpha, power, d, k = 0.05, 0.80, 0.5, 3
rho = 0.5

def p_all_below(c, df):
    zs, zw = np.polynomial.hermite_e.hermegauss(80)
    def inner(s):
        a = (c * s + np.sqrt(rho) * zs) / np.sqrt(1 - rho)
        b = (-c * s + np.sqrt(rho) * zs) / np.sqrt(1 - rho)
        return float(np.sum(zw / np.sqrt(2 * np.pi) * (stats.norm.cdf(a) - stats.norm.cdf(b)) ** k))
    # s = chi_df / sqrt(df)
    f = lambda s: inner(s) * stats.chi.pdf(s * np.sqrt(df), df) * np.sqrt(df)
    lo = max(1e-9, 1 - 12 / np.sqrt(2 * df)); hi = 1 + 12 / np.sqrt(2 * df)
    return integrate.quad(f, 0, hi + 3, limit=200, epsabs=1e-10)[0]

def crit(df):
    return optimize.brentq(lambda c: p_all_below(c, df) - (1 - alpha), 1.0, 8.0, xtol=1e-10)

def pw(n):
    df = (k + 1) * (n - 1)
    c = crit(df)
    nc = d * np.sqrt(n / 2)
    return stats.nct.sf(c, df, nc) + stats.nct.cdf(-c, df, nc), c

n = 3
while True:
    p, c = pw(n)
    if p >= power:
        break
    n += 1
print(f'Dunnett, {k} treatments vs control, d {d}: n per group {n}, total {(k + 1) * n}, critical value {c:.4f}, power {p:.4f}')
print('Bonferroni (alpha/3, t test) for comparison:', end=' ')
m = 3
while True:
    df = (k + 1) * (m - 1)
    cb = stats.t.ppf(1 - alpha / (2 * k), df)
    nc = d * np.sqrt(m / 2)
    if stats.nct.sf(cb, df, nc) + stats.nct.cdf(-cb, df, nc) >= power:
        break
    m += 1
print(m)

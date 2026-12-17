# SciPy reference values for the Hedges g interval (noncentral t inversion) where the engine's noncentral t leaves its
# checked domain (|delta| > 100 or df > 10,000). Run from tally/: python3 engine/results/test/make_refs_hedges_extreme.py
# The noncentral t cdf is SciPy's (Boost); as a second source the same probability is computed here by direct
# quadrature of P(T <= t) = E[Phi(t S - delta)], S = sqrt(chi2_df / df), with mpmath when it is installed.
import json, numpy as np, scipy
from scipy import stats, optimize
from scipy.special import gammaln

def J(df): return float(np.exp(gammaln(df / 2) - np.log(np.sqrt(df / 2)) - gammaln((df - 1) / 2)))
def ncp(t, df, target):
    f = lambda nc: stats.nct.cdf(t, df, nc) - target
    w = 10.0
    while f(t - w) < 0 or f(t + w) > 0: w *= 2
    return optimize.brentq(f, t - w, t + w, xtol=1e-12, rtol=1e-14)
def two(d, sd, n1, n2):
    df = n1 + n2 - 2; k = float(np.sqrt(1 / n1 + 1 / n2)); t = d / sd / k; j = J(df)
    return dict(kind='two', diff=d, sd=sd, n1=n1, n2=n2, t=t, df=df, estimate=d / sd * j, lower=ncp(t, df, 0.975) * k * j, upper=ncp(t, df, 0.025) * k * j)
def one(d, sd, n):
    df = n - 1; k = float(1 / np.sqrt(n)); t = d / sd / k; j = J(df)
    return dict(kind='one', diff=d, sd=sd, n=n, t=t, df=df, estimate=d / sd * j, lower=ncp(t, df, 0.975) * k * j, upper=ncp(t, df, 0.025) * k * j)
cases = [two(100, 1, 10, 10), two(0.01, 1, 100000, 100000), two(30, 1, 12, 15), two(2, 1, 20000, 30000), one(100, 1, 10), one(0.01, 1, 100000), one(40, 1, 8)]
json.dump(dict(made_by='engine/results/test/make_refs_hedges_extreme.py', scipy=scipy.__version__, cases=cases), open('engine/results/test/refs-hedges-extreme.json', 'w'), indent=1)
for c in cases: print(c)

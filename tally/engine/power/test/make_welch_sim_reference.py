# Monte Carlo reference for "differs from each control" with unequal variances (Welch contrasts).
# Simulates the sufficient statistics (group means normal, variances scaled chi-squared), seeded.
#   planned: critical values t at the Satterthwaite df of the planning SDs (what power.mjs integrates exactly)
#   welch:   the test as run, Satterthwaite df of the sample SDs (size of the planning-df approximation)
# numpy and mpmath (both BSD); the t quantile is solved in mpmath from the regularised incomplete beta. Run: python3 make_welch_sim_reference.py > welch_sim_reference.json (about 2 minutes)
import json, numpy as np, mpmath as mp

def tq(p, df):  # upper quantile of Student t: bisection on the regularised incomplete beta in mpmath (double precision result)
    sf = lambda x: mp.betainc(mp.mpf(df) / 2, mp.mpf(1) / 2, 0, df / (df + x * x), regularized=True) / 2
    lo, hi = 0.0, 1.0
    while sf(hi) > p: hi *= 2
    for _ in range(60):
        m = (lo + hi) / 2
        if sf(m) > p: lo = m
        else: hi = m
    return (lo + hi) / 2

CASES = [
    dict(id='w1', diff=[1, 1.2], sds=[1, 1.5, 0.8], nLine=10, nControls=[12, 8], sides=2),
    dict(id='w2', diff=[0.6, 0.5, 0.7], sds=[2, 1, 1, 3], nLine=5, nControls=[4, 6, 7], sides=2),
    dict(id='w3', diff=[1.5], sds=[1, 2], nLine=3, nControls=[3], sides=2),
    dict(id='w4', diff=[0.4, 0.5], sds=[1, 1.2, 0.9], nLine=40, nControls=[30, 50], sides=1),
]
rng = np.random.default_rng(20261119)
T = 4_000_000
out = {'trials': T, 'cases': []}
for c in CASES:
    k, a = len(c['diff']), 0.05 / c['sides']
    nl, nc, sd = c['nLine'], np.array(c['nControls']), np.array(c['sds'], float)
    aL2, b2 = sd[0] ** 2 / nl, sd[1:] ** 2 / nc
    dfp = (aL2 + b2) ** 2 / (aL2 ** 2 / (nl - 1) + b2 ** 2 / (nc - 1))
    cp = np.array([tq(a, float(v)) for v in dfp])
    mL = rng.normal(0, np.sqrt(aL2), T)
    vL = sd[0] ** 2 * rng.chisquare(nl - 1, T) / (nl - 1)
    allp_up = np.ones(T, bool); allp_dn = np.ones(T, bool); allw_up = np.ones(T, bool); allw_dn = np.ones(T, bool)
    for i in range(k):
        mi = rng.normal(-c['diff'][i], np.sqrt(b2[i]), T)
        vi = sd[i + 1] ** 2 * rng.chisquare(nc[i] - 1, T) / (nc[i] - 1)
        se2 = vL / nl + vi / nc[i]
        t = (mL - mi) / np.sqrt(se2)
        dfs = se2 ** 2 / ((vL / nl) ** 2 / (nl - 1) + (vi / nc[i]) ** 2 / (nc[i] - 1))
        # sample-df critical value: interpolate t quantile on a grid of df (mpmath), relative error < 1e-6
        grid = np.exp(np.linspace(np.log(dfs.min() * 0.999), np.log(dfs.max() * 1.001), 400))
        q = np.array([tq(a, float(g)) for g in grid])
        cw = np.interp(np.log(dfs), np.log(grid), q)
        allp_up &= t > cp[i]; allp_dn &= t < -cp[i]
        allw_up &= t > cw; allw_dn &= t < -cw
    planned = allp_up.mean() + (allp_dn.mean() if c['sides'] == 2 else 0)
    welch = allw_up.mean() + (allw_dn.mean() if c['sides'] == 2 else 0)
    out['cases'].append({**c, 'planned': planned, 'welch': welch, 'se': float(np.sqrt(max(planned, 1e-6) * (1 - planned) / T))})
print(json.dumps(out, indent=1))

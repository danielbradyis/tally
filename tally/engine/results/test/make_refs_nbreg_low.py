# Reference numbers for nbreg's small-theta route (groups.mjs; NOTES.md, "nbreg: small theta, step 3"), from statsmodels
# and SciPy (BSD), written from the definition and independently of the module.
# Run from tally/engine/results/test: python3 -I make_refs_nbreg_low.py > refs-nbreg-low.json
# Data: 'heavy' is the case of that name in refs-nbreg-size.json; the others are invented (seeded draws, not measured).
# Route: theta by maximum likelihood; se of theta from the observed information at the fitted means; lower limit
# thetaLow = theta * exp(-se / theta); full and smaller model refitted with theta held at thetaLow; LR over
# scale = max(1, Pearson chi-squared / reference df) on F(df, reference df), reference df = residual df - 1; each side by
# the profile of its coefficient at thetaLow (limits where LR / scale = t(0.975, reference df)^2); Wald limits round the
# maximum-likelihood estimate with the standard error of the fit at thetaLow.
import json, math, sys, os
import numpy as np, scipy, statsmodels
import statsmodels.api as sm
from scipy import stats, optimize, special

def design(side, K, covs, drop=None):
    cols = [np.ones(len(side))] + [(side == k).astype(float) for k in range(1, K) if k != drop] + covs
    return np.column_stack(cols)

def fit(y, X, off, theta):
    return sm.GLM(y, X, family=sm.families.NegativeBinomial(alpha=1.0 / theta), offset=off).fit(tol=1e-13, maxiter=500)

def case(y, exposure, side, cov=None):
    y = np.array(y, float); off = np.log(np.array(exposure, float)); side = np.array(side); K = int(side.max()) + 1
    covs = [np.array(cov, float)] if cov is not None else []
    X = design(side, K, covs); X0 = np.column_stack([np.ones(len(y))] + covs)
    nll = lambda lt: -fit(y, X, off, math.exp(lt)).llf
    theta = math.exp(optimize.minimize_scalar(nll, bounds=(math.log(1e-3), math.log(1e3)), method='bounded', options={'xatol': 1e-12}).x)
    ml = fit(y, X, off, theta); mu = ml.mu
    info = -np.sum(special.polygamma(1, y + theta) - special.polygamma(1, theta) + 1 / theta - 2 / (theta + mu) + (y + theta) / (theta + mu) ** 2)
    se = 1 / math.sqrt(info); low = theta * math.exp(-se / theta)
    full = fit(y, X, off, low); small = fit(y, X0, off, low)
    ref_df = full.df_resid - 1; scale = max(1.0, full.pearson_chi2 / ref_df); lr = 2 * (full.llf - small.llf); df = K - 1
    F = lr / df / scale; crit = stats.t.ppf(0.975, ref_df)
    ratios = []
    for k in range(1, K):
        Xk = design(side, K, covs, drop=k); x = (side == k).astype(float)
        lrb = lambda b: 2 * (full.llf - fit(y, Xk, off + b * x, low).llf) / scale
        est = full.params[k]; g = lambda b: lrb(b) - crit ** 2
        step = crit * full.bse[k] * math.sqrt(scale)
        lo = optimize.brentq(g, est - 6 * step, est, xtol=1e-12, rtol=1e-13); hi = optimize.brentq(g, est, est + 6 * step, xtol=1e-12, rtol=1e-13)
        f1 = lrb(0.0)
        ratios.append({'estimate': math.exp(ml.params[k]), 'ci': [math.exp(lo), math.exp(hi)], 'f': f1, 'p': float(stats.f.sf(f1, 1, ref_df)),
                       'waldCi': [math.exp(ml.params[k] - step), math.exp(ml.params[k] + step)]})
    # Holm (1979), step down, kept monotone
    order = sorted(range(len(ratios)), key=lambda i: ratios[i]['p']); run = 0.0
    for r, i in enumerate(order): run = max(run, min(1.0, (len(ratios) - r) * ratios[i]['p'])); ratios[i]['pHolm'] = run
    return {'y': y.tolist(), 'exposure': np.exp(off).tolist(), 'side': side.tolist(), 'cov': cov, 'theta': theta, 'seTheta': se, 'thetaLow': low,
            'lr': lr, 'df': df, 'referenceDf': int(ref_df), 'scale': scale, 'f': F, 'p': float(stats.f.sf(F, df, ref_df)), 'ratios': ratios}

here = os.path.dirname(os.path.abspath(__file__))
heavy = json.load(open(os.path.join(here, 'refs-nbreg-size.json')))['heavy']
rng = np.random.default_rng(20261119)
def draw(ns, theta, rr, cov=False):
    side = np.repeat(np.arange(len(ns)), ns); e = np.round(rng.uniform(0.5, 3, len(side)), 3); x = np.round(rng.normal(size=len(side)), 3)
    mu = 4 * e * np.array(rr)[side] * (np.exp(0.5 * x) if cov else 1)
    return rng.negative_binomial(theta, theta / (theta + mu)).tolist(), e.tolist(), side.tolist(), (x.tolist() if cov else None)
out = {'versions': {'statsmodels': statsmodels.__version__, 'scipy': scipy.__version__, 'numpy': np.__version__},
       'heavy': case(heavy['y'], heavy['exposure'], heavy['side'], heavy.get('cov')),
       'low3': case(*draw([12, 9, 14], 0.5, [1, 2.5, 0.6])),
       'lowcov': case(*draw([15, 15], 0.6, [1, 3], cov=True)),
       'lowreject': case(*draw([20, 20], 0.6, [1, 6]))}
json.dump(out, sys.stdout, indent=1)

# Independent reference for bfdaprior.mjs (SciPy: the noncentral t density of Boost via scipy.stats.nct,
# adaptive quad over delta; no shared code). Remakes refs-bfdaprior.json (run in test/, about a minute).
#   BF10 = int_D pi(delta) nct.pdf(t, nu, delta sqrt(ne)) d delta / (P_pi(D) t.pdf(t, nu))
# Regions by brentq on this BF; exact fixed-N rates from scipy nct.cdf (normal design prior: quad).
import json, numpy as np, scipy
from scipy import stats, integrate, optimize
def prior_pdf(p):
    if p['family'] == 'normal': return stats.norm(p.get('location', 0), p['scale'])
    return stats.t(p.get('df', 1), p.get('location', 0), p['scale'])
def logbf(t, n1, n2, p):
    nu = n1 + n2 - 2; rne = np.sqrt(n1 * n2 / (n1 + n2)); pr = prior_pdf(p); side = p.get('side', 'two')
    lo, hi = {'two': (-np.inf, np.inf), 'positive': (0, np.inf), 'negative': (-np.inf, 0)}[side]
    mass = 1 if side == 'two' else (pr.sf(0) if side == 'positive' else pr.cdf(0))
    den = stats.t.pdf(t, nu)
    f = lambda d: pr.pdf(d) * stats.nct.pdf(t, nu, d * rne) / den
    c = t / rne; w = np.sqrt(1 + t * t / (2 * nu)) / rne
    pts = sorted(set(min(max(x, lo), hi) for x in [c - 8 * w, c - 2 * w, c, c + 2 * w, c + 8 * w, p.get('location', 0)]))
    v = 0; edges = [lo] + pts + [hi]
    for a, b in zip(edges[:-1], edges[1:]):
        if b > a: v += integrate.quad(f, a, b, epsabs=0, epsrel=1e-12, limit=500)[0]
    return float(np.log(v / mass))
priors = {
  'cauchyPos': {'family': 'cauchy', 'scale': np.sqrt(0.5), 'side': 'positive'},
  'cauchyNeg1': {'family': 'cauchy', 'scale': 1.0, 'side': 'negative'},
  'oosterwijk': {'family': 't', 'location': 0.35, 'scale': 0.102, 'df': 3},
  'oosterwijkPos': {'family': 't', 'location': 0.35, 'scale': 0.102, 'df': 3, 'side': 'positive'},
  'normal': {'family': 'normal', 'location': 0.5, 'scale': 0.3},
}
points = []
for name, p in priors.items():
    for n1, n2 in [(10, 10), (20, 35), (50, 50)]:
        for t in [-2.5, -1, 0, 0.8, 2, 3.5]:
            points.append({'prior': name, 't': t, 'n1': n1, 'n2': n2, 'logbf10': logbf(t, n1, n2, p)})
def regions(n1, n2, p, B10=10, B01=6):
    L = lambda t: logbf(t, n1, n2, p)
    g = np.linspace(-8, 8, 33); v = np.array([L(x) for x in g]); i = int(np.argmin(v))
    out = {'h1': [None, None], 'h0': None}
    r = lambda f, a, b: optimize.brentq(f, a, b, xtol=1e-13, rtol=1e-13)
    f10 = lambda t: L(t) - np.log(B10); f01 = lambda t: L(t) + np.log(B01)
    if 0 < i < len(g) - 1:
        tm = optimize.minimize_scalar(L, bracket=(g[i - 1], g[i], g[i + 1]), tol=1e-10).x
        out['h1'] = [r(f10, -40, tm), r(f10, tm, 40)]
        if L(tm) < -np.log(B01): out['h0'] = [r(f01, -40, tm), r(f01, tm, 40)]
        out['maxBF01'] = float(np.exp(-L(tm)))
    elif i == 0:  # increasing
        out['h1'] = [None, r(f10, -8, 40)]; out['h0'] = [None, r(f01, -40, 8)]
    else:
        out['h1'] = [r(f10, -40, 8), None]; out['h0'] = [r(f01, -8, 40), None]
    return out
def ncdf(x, nu, ncp):  # SciPy's nct.cdf gives NaN deep in the lower tail: use F(x; nu, l) = S(-x; nu, -l) there
    v = stats.nct.cdf(x, nu, ncp)
    return stats.nct.sf(-x, nu, -ncp) if np.isnan(v) else v
def rates(n1, n2, reg, effect):
    nu = n1 + n2 - 2; rne = np.sqrt(n1 * n2 / (n1 + n2))
    def at(d):
        a, b = reg['h1']; ph1 = (ncdf(a, nu, d * rne) if a is not None else 0) + (stats.nct.sf(b, nu, d * rne) if b is not None else 0)
        ph0 = 0
        if reg['h0']:
            c, e = reg['h0']; ph0 = (ncdf(e, nu, d * rne) if e is not None else 1) - (ncdf(c, nu, d * rne) if c is not None else 0)
        return ph1, ph0
    if isinstance(effect, (int, float)): return at(effect)
    m, s = effect['mean'], effect['sd']
    return tuple(integrate.quad(lambda d: stats.norm.pdf(d, m, s) * at(d)[k], m - 10 * s, m + 10 * s, epsabs=0, epsrel=1e-10, limit=200)[0] for k in (0, 1))
designs = []
for name, n1, n2, effects in [('cauchyPos', 40, 40, [0, 0.4, {'mean': 0.4, 'sd': 0.15}]),
                              ('oosterwijk', 60, 90, [0, 0.35, {'mean': 0.35, 'sd': 0.1}]),
                              ('oosterwijkPos', 50, 75, [0, {'mean': 0.3, 'sd': 0.2}])]:
    reg = regions(n1, n2, priors[name])
    designs.append({'prior': name, 'n1': n1, 'n2': n2, 'regions': reg,
                    'rates': [{'effect': e, 'h1': rates(n1, n2, reg, e)[0], 'h0': rates(n1, n2, reg, e)[1]} for e in effects]})
    print(name, reg)
json.dump({'source': 'test/bfda_prior.py, SciPy ' + scipy.__version__ + ', NumPy ' + np.__version__, 'priors': priors, 'points': points, 'designs': designs},
          open('refs-bfdaprior.json', 'w'), indent=1, default=float)

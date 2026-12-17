# Reference numbers for test/logit.test.mjs: predicted probabilities with limits on the logit scale
# mapped back (at given rows, some near 0 or 1 where the probability-scale Wald limit leaves 0..1;
# averaged over the data; at the means row: mean of each number, first level of each factor).
# Run from tally/engine/ordinal:  python3 test/make-logit-refs.py > test/logit-refs.json
# (NumPy, SciPy, statsmodels, numdifftools; versions written to the file; all BSD, test-time only.)
# Data: the two cases stored in r-margins.json. Fit: statsmodels OrderedModel (logit, probit) and
# MNLogit, polished by Newton on a log-likelihood written here (thresholds direct, as Tally's cov).
# Covariance: inverse of numdifftools' Hessian of that log-likelihood. The logit-scale SE is its own
# delta method: numdifftools' Jacobian of logit(probability) in the parameters (not the chain rule
# se / (p (1 - p)) that Tally uses), then Wald on that scale and mapped back.
import json, sys
import numpy as np, scipy, statsmodels, numdifftools as nd
from scipy.special import expit, logit
from scipy.stats import norm
from statsmodels.miscmodels.ordinal_model import OrderedModel
from statsmodels.discrete.discrete_model import MNLogit

R0 = json.load(open('test/r-margins.json'))
EDGE = {'A': [{'x': 3, 'g': 'b'}, {'x': -3, 'g': 'c'}, {'x': 4, 'g': 'a'}], 'B': [{'x': 7.5, 'z': 2.5}, {'x': 0, 'z': -2.5}, {'x': 8, 'z': 3}]}
def design(cid, rows):
    if cid == 'A':
        x = np.array([r['x'] for r in rows], float); gb = np.array([r['g'] == 'b' for r in rows], float); gc = np.array([r['g'] == 'c' for r in rows], float)
        return np.column_stack([x, gb, gc, x * gb, x * gc])
    x = np.array([r['x'] for r in rows], float); z = np.array([r['z'] for r in rows], float)
    return np.column_stack([x, x * x, z])
def newton(nll, par):
    for _ in range(8):
        g = nd.Gradient(nll)(par); H = nd.Hessian(nll)(par); par = par - np.linalg.solve(H, g)
    return par, np.max(np.abs(nd.Gradient(nll)(par)))
def limits(fun, par, V, level):
    zc = norm.ppf(1 - (1 - level) / 2)
    e = fun(par); G = nd.Jacobian(fun)(par); se = np.sqrt(np.maximum(0, np.einsum('ij,jk,ik->i', G, V, G)))
    lg = lambda b: logit(fun(b)); L = lg(par); GL = nd.Jacobian(lg)(par); seL = np.sqrt(np.einsum('ij,jk,ik->i', GL, V, GL))
    return {'estimate': e.tolist(), 'se': se.tolist(), 'lower': expit(L - zc * seL).tolist(), 'upper': expit(L + zc * seL).tolist(),
            'waldLower': (e - zc * se).tolist(), 'waldUpper': (e + zc * se).tolist()}
cases = []
for c in R0['cases']:
    cid, data = c['id'], c['data']
    rows = [dict(zip(data.keys(), v)) for v in zip(*data.values())] if isinstance(data, dict) else data
    at = (c['at'] if isinstance(c['at'], list) else [dict(zip(c['at'].keys(), v)) for v in zip(*c['at'].values())]) + EDGE[cid]
    nums = ['x'] if cid == 'A' else ['x', 'z']
    means = {v: float(np.mean([r[v] for r in rows])) for v in nums}
    if cid == 'A': means['g'] = sorted(set(r['g'] for r in rows))[0]
    X, Xa, Xm = design(cid, rows), design(cid, at), design(cid, [means])
    y = np.array([r['y'] for r in rows], int) - 1; J = y.max() + 1; p = X.shape[1]; n = len(y)
    out = {'id': cid, 'at': at, 'means': means}
    def run(probs, par, nll, u):
        # Numerical derivatives in parameters on a unit scale (b * u, u the column's SD), which keeps
        # numdifftools' steps sensible when x^2 reaches 64; an exact reparametrisation.
        nl = lambda bs: nll(bs / u); ps = par * u; V = np.linalg.inv(nd.Hessian(nl)(ps)); res = {}
        for level in (0.95, 0.999):
            res['L%d' % round(level * 1000)] = {'at': limits(lambda b: probs(b / u, Xa).ravel(), ps, V, level),
                'avg': limits(lambda b: probs(b / u, X).mean(0), ps, V, level), 'means': limits(lambda b: probs(b / u, Xm).ravel(), ps, V, level)}
        return res
    for link in ('logit', 'probit'):
        Fz = expit if link == 'logit' else norm.cdf
        def probs(b, Xn, Fz=Fz):
            z = b[:J - 1][None, :] - (Xn @ b[J - 1:])[:, None]; Fc = np.column_stack([np.zeros(len(Xn)), Fz(z), np.ones(len(Xn))])
            return np.diff(Fc, axis=1)
        nll = lambda b: -np.sum(np.log(probs(b, X)[np.arange(n), y]))
        sm = OrderedModel(y, X, distr=link).fit(method='bfgs', disp=False, maxiter=5000, gtol=1e-10)
        cuts = sm.model.transform_threshold_params(sm.params)[1:-1]
        par, gmax = newton(nll, np.concatenate([cuts, sm.params[:p]]))
        out['polr_' + link] = {'gradMax': gmax, 'logLik': -nll(par), **run(probs, par, nll, np.concatenate([np.ones(J - 1), X.std(0)]))}
    Xf, Xaf, Xmf = (np.column_stack([np.ones(len(M)), M]) for M in (X, Xa, Xm)); q = Xf.shape[1]
    def probs(b, Xn):
        B = np.column_stack([np.zeros(q), b.reshape(J - 1, q).T]); E = Xn @ B; E = np.exp(E - E.max(1, keepdims=True)); return E / E.sum(1, keepdims=True)
    nll = lambda b: -np.sum(np.log(probs(b, Xf)[np.arange(n), y]))
    mn = MNLogit(y, Xf).fit(method='newton', disp=False, maxiter=200, tol=1e-12)
    par, gmax = newton(nll, mn.params.T.ravel())
    X, Xa, Xm = Xf, Xaf, Xmf
    out['multinom'] = {'gradMax': gmax, 'logLik': -nll(par), **run(probs, par, nll, np.tile(np.concatenate([[1.0], Xf[:, 1:].std(0)]), J - 1))}
    cases.append(out)
src = 'NumPy %s; SciPy %s; statsmodels %s; numdifftools %s' % (np.__version__, scipy.__version__, statsmodels.__version__, nd.__version__)
json.dump({'source': src, 'cases': cases}, sys.stdout, default=float)

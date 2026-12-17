# Reference values for tally/engine/multiplicity (R is not available in the sandbox; Python equivalents).
# Run: python3 make_reference.py > reference.json   (statsmodels 0.15.0, numpy 2.5.3, scipy 1.18.1)
# Multiplicity: statsmodels.stats.multitest.multipletests (the same algorithms as R p.adjust) and
# fdrcorrection_twostage (bky, maxiter=1). Storey q-values with lambda = 0.5 and fixed-sequence: hand
# computations in numpy, written from the papers, not from the JavaScript.
# Partial and semi-partial correlation: numpy least-squares residuals, scipy t, and statsmodels OLS for the
# coefficient t test (an independent route to the same P value).
import json, numpy as np, scipy.stats as st, statsmodels.api as sm
from statsmodels.stats.multitest import multipletests, fdrcorrection_twostage

rng = np.random.default_rng(20261126)
sets = {
  'bh1995': [0.0001, 0.0004, 0.0019, 0.0095, 0.0201, 0.0278, 0.0298, 0.0344, 0.0459, 0.3240, 0.4262, 0.5719, 0.6528, 0.7590, 1.0],
  'uniform20': list(np.round(rng.uniform(size=20), 6)),
  'mixed30': list(np.round(np.concatenate([rng.beta(0.2, 6, size=10), rng.uniform(size=20)]), 8)),
  'ties': [0.01, 0.01, 0.02, 0.02, 0.02, 0.04, 0.5, 0.5, 0.9],
  'zeros_ones': [0.0, 0.0, 0.003, 0.2, 1.0, 1.0],
  'single': [0.03],
  'all_large': [0.6, 0.7, 0.8, 0.95],
  'small_many': list(np.round(rng.beta(0.3, 20, size=12), 10)),
  'two': [0.04, 0.03],
}
methods = ['bonferroni', 'holm', 'sidak', 'simes-hochberg', 'hommel', 'fdr_bh', 'fdr_by']
cases = []
for name, p in sets.items():
  p = [float(v) for v in p]
  pa = np.array(p)
  for meth in methods:
    rej, adj, _, _ = multipletests(pa, alpha=0.05, method=meth)
    cases.append({'id': f'{name}.{meth}', 'kind': 'adjust', 'method': meth, 'p': p, 'adjusted': adj.tolist(), 'reject05': rej.tolist()})
  for a in (0.05, 0.1):
    rej, adj, m0, stages = fdrcorrection_twostage(pa, alpha=a, method='bky', maxiter=1)
    cases.append({'id': f'{name}.bky{a}', 'kind': 'bky', 'alpha': a, 'p': p, 'adjusted': adj.tolist(), 'reject': rej.tolist(), 'm0': int(m0)})
  # Storey (2002), qvalue's formula with a fixed lambda = 0.5: pi0 = #{p >= lambda} / (m (1 - lambda)), capped at 1;
  # q = pi0 * BH-adjusted p (qvalue::qvalue with pfdr = FALSE)
  m = len(p)
  pi0 = min(1.0, np.mean(pa >= 0.5) / 0.5)
  o = np.argsort(pa)[::-1]; i = np.arange(m, 0, -1)
  bh = np.empty(m); bh[o] = np.minimum(1, np.minimum.accumulate(pa[o] * m / i))
  cases.append({'id': f'{name}.storey', 'kind': 'storey', 'p': p, 'pi0': float(pi0), 'q': (pi0 * bh).tolist()})
  # fixed sequence in the order given (Westfall and Krishen 2001): adjusted p = running maximum
  fs = np.maximum.accumulate(pa)
  cases.append({'id': f'{name}.fixed', 'kind': 'fixed', 'p': p, 'adjusted': fs.tolist(), 'reject05': (fs <= 0.05).tolist()})

def resid(v, Z):
  X = np.column_stack([np.ones(len(v))] + ([Z] if Z.size else []))
  b, *_ = np.linalg.lstsq(X, v, rcond=None)
  return v - X @ b

def r2(v, Z):
  e = resid(v, Z); return 1 - e @ e / ((v - v.mean()) @ (v - v.mean()))

pcases = []
for (n, k, rho, seed) in [(30, 1, 0.5, 1), (50, 2, 0.3, 2), (12, 3, 0.6, 3), (200, 1, 0.0, 4), (8, 1, 0.8, 5), (25, 0, 0.4, 6)]:
  g = np.random.default_rng(seed)
  Z = g.normal(size=(n, k)) if k else np.empty((n, 0))
  x = (Z.sum(axis=1) * 0.7 if k else 0) + g.normal(size=n)
  y = rho * x + (Z[:, 0] * 0.5 if k else 0) + g.normal(size=n)
  x = np.round(x, 4); y = np.round(y, 4); Z = np.round(Z, 4)
  ex, ey = resid(x, Z), resid(y, Z)
  pr = float(ex @ ey / np.sqrt((ex @ ex) * (ey @ ey)))
  df = n - 2 - k
  t = pr * np.sqrt(df / (1 - pr * pr)); p = 2 * st.t.sf(abs(t), df)
  zc = st.norm.ppf(0.975); z = np.arctanh(pr); se = 1 / np.sqrt(n - 3 - k)
  ci = [float(np.tanh(z - zc * se)), float(np.tanh(z + zc * se))]
  # semi-partial: x with Z removed, y untouched
  sr = float(ex @ (y - y.mean()) / np.sqrt((ex @ ex) * ((y - y.mean()) @ (y - y.mean()))))
  X = np.column_stack([np.ones(n), x] + ([Z] if k else []))
  ols = sm.OLS(y, X).fit()
  R2f = r2(y, np.column_stack([x] + ([Z] if k else []))); R2r = r2(y, Z) if k else 0.0
  v = (R2f ** 2 - 2 * R2f + R2r + 1 - R2r ** 2) / n   # Aloe and Becker (2012)
  sci = [float(max(-1, sr - zc * np.sqrt(v))), float(min(1, sr + zc * np.sqrt(v)))]
  pcases.append({'id': f'partial.n{n}.k{k}', 'x': x.tolist(), 'y': y.tolist(), 'z': Z.T.tolist(),
    'partial': {'r': pr, 't': float(t), 'df': df, 'p': float(p), 'ci': ci},
    'semipartial': {'r': sr, 't': float(ols.tvalues[1]), 'df': int(ols.df_resid), 'p': float(ols.pvalues[1]), 'ci': sci, 'r2Full': float(R2f), 'r2Reduced': float(R2r)},
    'olsP': float(ols.pvalues[1])})

print(json.dumps({'made_by': 'make_reference.py, statsmodels 0.15.0, numpy 2.5.3, scipy 1.18.1', 'cases': cases, 'partial': pcases}, indent=1))

# References for statistics batch 19 (9 Dec 2026): sb19.test.mjs reads refs-sb19.json.
# MIT, Copyright (c) 2026 Daniel Brady. Written from SciPy, statsmodels, NumPy and the primary papers, independently of the JavaScript.
# Run: <venv>/bin/python -I make_refs_sb19.py   (NumPy 2.5.5, SciPy 1.18.1, statsmodels 0.15.0)
# Data: tally/docs/jobs/stats-batch-19-2026-12-09/data-sb19.json (made by make_data.mjs there, before any reference).
import json, math, os, itertools
import numpy as np
from scipy import stats, optimize, integrate
from statsmodels.stats.multitest import multipletests

HERE = os.path.dirname(os.path.abspath(__file__))
D = json.load(open(os.path.join(HERE, '..', '..', '..', 'docs', 'jobs', 'stats-batch-19-2026-12-09', 'data-sb19.json')))
R = {}

# 4.4 washout: Grizzle (1965) totals t-test and the period-1 two-sample t, by scipy.stats.ttest_ind (pooled variance);
# efficiency s_D^2 / (s_D^2 + s_T^2) from pooled within-sequence variances (Jones and Kenward 2014, 2.3 and 2.7).
def pooled_var(a, b):
    return (np.var(a, ddof=1) * (len(a) - 1) + np.var(b, ddof=1) * (len(b) - 1)) / (len(a) + len(b) - 2)
R['washout'] = []
for i, c in enumerate(D['washout']):
    A = np.array(c['groups'][0]['values'], float); B = np.array(c['groups'][1]['values'], float); f = np.array(c['first'])
    if i == 2: A, B = np.log(A), np.log(B)
    s2, s1 = f == 1, f == 0   # group 2 (B) first, group 1 (A) first
    T2, T1 = (A + B)[s2], (A + B)[s1]
    tt = stats.ttest_ind(T2, T1, equal_var=True)
    df = len(T2) + len(T1) - 2
    se = math.sqrt(pooled_var(T2, T1) * (1 / len(T2) + 1 / len(T1)))
    q = stats.t.ppf(0.975, df)
    est = T2.mean() - T1.mean()
    p1 = stats.ttest_ind(B[s2], A[s1], equal_var=True)
    e1 = B[s2].mean() - A[s1].mean(); se1 = math.sqrt(pooled_var(B[s2], A[s1]) * (1 / s2.sum() + 1 / s1.sum()))
    D2, D1 = (B - A)[s2], (B - A)[s1]
    vd, vt = pooled_var(D2, D1), pooled_var(T2, T1)
    back = math.exp if i == 2 else (lambda x: x)
    R['washout'].append({'carry': {'estimate': est, 't': float(tt.statistic), 'p': float(tt.pvalue), 'df': df, 'ci': [est - q * se, est + q * se]},
                         'periodOne': {'estimate': back(e1), 't': float(p1.statistic), 'p': float(p1.pvalue), 'ci': [back(e1 - q * se1), back(e1 + q * se1)]},
                         'efficiency': vd / (vd + vt)})

# 5.17 graphical procedures: the closed test with weighted Bonferroni tests of every intersection (Bretz et al. 2009, section 3:
# the weights of an intersection J come from removing the hypotheses outside J from the graph, eq. for w and G there);
# adjusted P of H_i = max over J containing i of min over j in J of p_j / w_j(J). Independent of the shortcut algorithm.
def remove(w, G, live, j):
    L = [l for l in live if l != j]
    nw = list(w); nG = [list(r) for r in G]
    for l in L: nw[l] = w[l] + w[j] * G[j][l]
    for l in L:
        for k in L:
            if l == k: nG[l][k] = 0.0; continue
            b = G[l][j] * G[j][l]
            nG[l][k] = 0.0 if b >= 1 - 1e-12 else (G[l][k] + G[l][j] * G[j][k]) / (1 - b)
    nw[j] = 0.0
    return nw, nG, L
def closed_test(p, w, G, alpha=0.05):
    m = len(p); adj = [0.0] * m
    for r in range(1, m + 1):
        for J in itertools.combinations(range(m), r):
            ww, GG, live = list(w), [list(x) for x in G], list(range(m))
            for j in range(m):
                if j not in J: ww, GG, live = remove(ww, GG, live, j)
            pj = min((p[j] / ww[j] if ww[j] > 0 else math.inf) for j in J)
            for i in J: adj[i] = max(adj[i], min(1.0, pj))
    return adj, [a <= alpha * (1 + 1e-12) for a in adj]
for key in ['holm', 'fixedSequence', 'fallback', 'graphs']:
    R[key] = []
    for c in D[key]:
        adj, rej = closed_test(c['p'], c['weights'], c['transitions'])
        R[key].append({'adjusted': adj, 'rejected': rej})
# Holm against statsmodels; fixed sequence against its formula (adjusted = running maximum); fallback decisions by Wiens (2003):
# H_i tested at alpha_i plus the level of H_{i-1} when H_{i-1} is rejected.
R['holmStatsmodels'] = []
for c in D['holm']:
    rej, adj, _, _ = multipletests(c['p'], alpha=0.05, method='holm')
    R['holmStatsmodels'].append({'adjusted': [float(x) for x in adj], 'rejected': [bool(x) for x in rej]})
R['fixedSequenceFormula'] = [{'adjusted': [float(x) for x in np.maximum.accumulate(c['p'])]} for c in D['fixedSequence']]
R['fallbackWiens'] = []
for c in D['fallback']:
    lv = [0.05 * x for x in c['weights']]; rej = []; carry = 0.0
    for i, pv in enumerate(c['p']):
        level = lv[i] + carry
        r = pv <= level; rej.append(bool(r)); carry = level if r else 0.0
    R['fallbackWiens'].append({'rejected': rej})

# 5.17 gatekeeping: multistage truncated Holm (Dmitrienko, Tamhane and Wiens 2008), coded from the paper's formulas; one family
# by serial (gamma 1) is Holm (statsmodels), by parallel (last family, gamma 1) also Holm.
def gate(fams, kind, gamma=None, alpha=0.05):
    k = len(fams)
    g = [1.0] * k if kind == 'serial' else ([0.0] * (k - 1) + [1.0] if kind == 'parallel' else list(gamma) + [1.0])
    a = alpha; out = []
    for i, p in enumerate(fams):
        n = len(p); idx = sorted(range(n), key=lambda x: (p[x], x)); rej = [False] * n
        if a > 0:
            for j, h in enumerate(idx):
                if p[h] <= (g[i] / (n - j) + (1 - g[i]) / n) * a * (1 + 1e-12): rej[h] = True
                else: break
        acc = n - sum(rej); out.append({'alpha': a, 'rejected': rej})
        a = a if acc == 0 else a - (g[i] + (1 - g[i]) * acc / n) * a
    return out
R['gate'] = [gate(c['families'], c['options']['kind'], c['options'].get('gamma')) for c in D['gate']]
R['gateHolm'] = [bool(x) for x in multipletests(D['gate'][5]['families'][0], alpha=0.05, method='holm')[0]]

# 5.11 co-primary: intersection-union (Berger 1982): success iff every p <= alpha; P = max p. Power by
# scipy.stats.multivariate_normal.cdf (Genz), Sozu et al. (2010): P(Z_i <= delta_i sqrt(n/2) - z_{1-alpha/2}).
R['coP'] = [{'p': max(c['p']), 'all': all(v <= 0.05 for v in c['p'])} for c in D['coP']]
def corr(c, k):
    return np.full((k, k), c) + np.eye(k) * (1 - c) if not isinstance(c, list) else np.array(c, float)
def power(eff, C, n, alpha):
    z = stats.norm.ppf(1 - alpha / 2); up = np.array(eff) * math.sqrt(n / 2) - z
    return float(stats.multivariate_normal.cdf(up, mean=np.zeros(len(eff)), cov=C, abseps=1e-8, releps=1e-8, maxpts=10_000_000, rng=np.random.default_rng(1)))
R['coPower'] = []
for c in D['coPower']:
    i = c['input']; alpha = c.get('options', {}).get('alpha', 0.05); k = len(i['effect']); C = corr(i['correlation'], k)
    z = stats.norm.ppf(1 - alpha / 2)
    if 'n' in i: n = i['n']
    else:
        n = 2
        while power(i['effect'], C, n, alpha) < i['power']: n += 1
    R['coPower'].append({'n': n, 'joint': power(i['effect'], C, n, alpha), 'each': [float(stats.norm.cdf(e * math.sqrt(n / 2) - z)) for e in i['effect']]})

# 5.19 ANOM: means, pooled SD and decision lines from Nelson (1983); h and the overall P by Monte Carlo from the definition with a
# fixed seed: group means of independent normals, D_i = (ybar_i - grand mean) / sqrt((N - n_i)/(N n_i)), M = max |D_i|; for df
# finite P(max |T| <= h) = mean of chi2.sf(df M^2 / h^2) (the chi-square part integrated exactly), for df infinite the
# share of M <= h. 4,000,000 draws.
def mc_max(n, draws=4_000_000, seed=20261209):
    rng = np.random.default_rng(seed); n = np.array(n, float); N = n.sum(); out = []
    for _ in range(draws // 500_000):
        y = rng.standard_normal((500_000, len(n))) / np.sqrt(n)
        g = (y * n).sum(axis=1, keepdims=True) / N
        out.append(np.abs((y - g) / np.sqrt((N - n) / (N * n))).max(axis=1))
    return np.concatenate(out)
def h_of(M, df, alpha):
    if math.isinf(df): return float(np.quantile(M, 1 - alpha)), None
    F = lambda h: np.mean(stats.chi2.sf(df * M ** 2 / h ** 2, df)) - (1 - alpha)
    h = optimize.brentq(F, 1.0, 10.0, xtol=1e-10)
    vals = stats.chi2.sf(df * M ** 2 / h ** 2, df)
    return h, float(np.std(vals) / math.sqrt(len(M)))
def p_over(M, df, t):
    if math.isinf(df): return float(np.mean(M >= t))
    return float(1 - np.mean(stats.chi2.sf(df * M ** 2 / t ** 2, df)))
R['anom'] = []
for c in D['anom']:
    alpha = c.get('options', {}).get('alpha', 0.05)
    G = [np.array(g['values'], float) for g in c['groups']]; n = [len(g) for g in G]; N = sum(n); k = len(G); df = N - k
    m = [g.mean() for g in G]; s = math.sqrt(sum(((g - g.mean()) ** 2).sum() for g in G) / df); centre = sum(mi * ni for mi, ni in zip(m, n)) / N
    sc = [s * math.sqrt((N - ni) / (N * ni)) for ni in n]
    T = [(mi - centre) / sci for mi, sci in zip(m, sc)]; tmax = max(abs(t) for t in T)
    if k == 2: h, hse, pov = float(stats.t.ppf(1 - alpha / 2, df)), 0.0, float(2 * stats.t.sf(tmax, df))
    else:
        M = mc_max(n); h, hse = h_of(M, df, alpha); pov = p_over(M, df, tmax)
    R['anom'].append({'centre': centre, 's': s, 'df': df, 'scale': sc, 'statistic': T, 'h': h, 'pOverall': pov})
R['anomP'] = []
for c in D['anomP']:
    n = [g['n'] for g in c['groups']]; x = [g['events'] for g in c['groups']]; N = sum(n); pb = sum(x) / N
    sc = [math.sqrt(pb * (1 - pb) * (N - ni) / (N * ni)) for ni in n]
    M = mc_max(n); h, _ = h_of(M, math.inf, 0.05)
    R['anomP'].append({'centre': pb, 'scale': sc, 'h': h})

# 5.19 three groups: h by an exact integral (no Monte Carlo). T_3 is a linear function of T_1 and T_2 (sum n_i D_i = 0), so
# P(max |T_i| <= c) for normal T = integral over t1 in [-c, c] of phi(t1) P(T_2 in [lo, hi] | t1), T_2 | t1 ~ N(rho t1, 1 - rho^2),
# [lo, hi] from |t2| <= c and |T_3| <= c; for df finite the scale S = sqrt(chi2_df / df) is integrated out (scipy quad); brentq.
def h3(n, df, alpha):
    n = [float(v) for v in n]; N = sum(n); sd = [math.sqrt((N - v) / (N * v)) for v in n]
    rho = -math.sqrt(n[0] * n[1] / ((N - n[0]) * (N - n[1]))); r = math.sqrt(1 - rho * rho)
    b1, b2 = n[0] * sd[0] / (n[2] * sd[2]), n[1] * sd[1] / (n[2] * sd[2])
    def pn(c):
        def f(t):
            lo = max(-c, (-c - b1 * t) / b2); hi = min(c, (c - b1 * t) / b2)
            return 0.0 if hi <= lo else stats.norm.pdf(t) * (stats.norm.cdf((hi - rho * t) / r) - stats.norm.cdf((lo - rho * t) / r))
        pts = sorted({max(-c, min(c, x)) for x in [(c - b2 * c) / b1, (-c + b2 * c) / b1, (c + b2 * c) / b1, (-c - b2 * c) / b1, 0.0]})
        return integrate.quad(f, -c, c, epsabs=1e-13, epsrel=1e-12, limit=400, points=pts[1:-1] or None)[0]
    if math.isinf(df): F = lambda c: pn(c) - (1 - alpha)
    else:
        fs = lambda s: stats.chi2.pdf(df * s * s, df) * 2 * df * s
        F = lambda c: integrate.quad(lambda s: pn(c * s) * fs(s), 0, np.inf, epsabs=1e-12, epsrel=1e-11, limit=400)[0] - (1 - alpha)
    return optimize.brentq(F, 1.0, 8.0, xtol=1e-11)
R['anom3'] = []
for c in D['anom3']:
    G = [np.array(g['values'], float) for g in c['groups']]; n = [len(g) for g in G]
    R['anom3'].append({'h': h3(n, sum(n) - 3, c.get('options', {}).get('alpha', 0.05))})
R['anomP3'] = [{'h': h3([g['n'] for g in c['groups']], math.inf, 0.05)} for c in D['anomP3']]
R['anomP0exact'] = h3([g['n'] for g in D['anomP'][0]['groups']], math.inf, 0.05)   # anomP case 1 has three groups too

json.dump(R, open(os.path.join(HERE, 'refs-sb19.json'), 'w'), indent=1)
print('written')

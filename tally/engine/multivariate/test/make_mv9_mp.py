# Set 9 reference: QDA, leave-one-out (lda and qda), Box's M and the Hotelling T-squared chart on
# nearly collinear data (correlation 1 - 1e-6 to 1 - 1e-12), by mpmath at 60 digits on the double
# inputs (independent of Tally's code and of R). Writes mv9_mp.json.
# Data: 30 rows z, z + eps u (correlation 1 - oneMinusR), then independent columns, times 3 plus 10.
# Classification and Box's M (Y, g; groups i mod G): group k shifted by 0.8 k times the spread of
# the small direction, along it only, so the posteriors are not all 0 or 1; group k's small
# direction also scaled by 1 + 0.5 k, so the group covariances differ. Chart (chartY): no groups.
# Run from tally/engine/multivariate: python3 -I test/make_mv9_mp.py   (numpy for the chart data, mpmath)
import json, os, numpy as np, mpmath as mp
rng = np.random.default_rng(20261120)
mp.mp.dps = 60
here = os.path.dirname(os.path.abspath(__file__))
def make(n, p, omr, G):
    z = rng.standard_normal(n); u = rng.standard_normal(n); eps = np.sqrt(2 * omr)
    g = np.array([i % G for i in range(n)])
    Y = np.column_stack([z, z + eps * u * (1 + 0.5 * g) + 0.8 * eps * g] + [rng.standard_normal(n) for _ in range(p - 2)]) * 3.0 + 10.0
    return Y.tolist(), g.tolist()
src = []
for omr in [1e-6, 1e-8, 1e-10, 1e-12]:
    for p, G in [(2, 3), (3, 4)]:
        Y, g = make(30, p, omr, G)
        src.append({ 'id': f'collinear-{omr:g}-p{p}-g{G}', 'oneMinusR': omr, 'Y': Y, 'g': g })

def mpf(v): return mp.mpf(float(v))
def mean(rows, p): return [sum(r[j] for r in rows) / len(rows) for j in range(p)]
def sscp(rows, mu, p):
    W = mp.zeros(p, p)
    for r in rows:
        d = [r[j] - mu[j] for j in range(p)]
        for a in range(p):
            for b in range(p): W[a, b] += d[a] * d[b]
    return W
def maha(S, d): v = mp.matrix(d); return (v.T * mp.lu_solve(S, v))[0]
def logdet(S): return mp.log(mp.det(S))
def softmax(sc):
    top = max(sc); w = [mp.exp(s - top) for s in sc]; t = sum(w); return [x / t for x in w]

def qda_scores(rows_by_g, priors, p):
    parts = []
    for rows in rows_by_g:
        mu = mean(rows, p); S = sscp(rows, mu, p) / (len(rows) - 1); parts.append((mu, S, logdet(S)))
    return parts, lambda x: [mp.log(priors[k]) - ld / 2 - maha(S, [x[j] - mu[j] for j in range(p)]) / 2 for k, (mu, S, ld) in enumerate(parts)]

def lda_score(rows_by_g, priors, p, div):
    mus = [mean(rows, p) for rows in rows_by_g]; W = mp.zeros(p, p)
    for rows, mu in zip(rows_by_g, mus): W += sscp(rows, mu, p)
    S = W / div
    return lambda x: [mp.log(priors[k]) - maha(S, [x[j] - mu[j] for j in range(p)]) / 2 for k, mu in enumerate(mus)]

cases = []
for c in src:
    Y = [[mpf(v) for v in r] for r in c['Y']]; g = c['g']; n = len(Y); p = len(Y[0]); G = max(g) + 1
    by = [[Y[i] for i in range(n) if g[i] == k] for k in range(G)]
    priors = [mp.mpf(len(b)) / n for b in by]
    parts, score = qda_scores(by, priors, p)
    qpost = [softmax(score(x)) for x in Y]
    cvq, cvl, cvm = [], [], []
    for i in range(n):
        byi = [[Y[r] for r in range(n) if g[r] == k and r != i] for k in range(G)]
        cvq.append(softmax(qda_scores(byi, priors, p)[1](Y[i])))
        cvl.append(softmax(lda_score(byi, priors, p, n - 1 - G)(Y[i])))
        cvm.append(softmax(lda_score(byi, priors, p, n - 1)(Y[i])))
    # Box's M
    lds = [ld for _, _, ld in parts]; v = n - G
    Wp = mp.zeros(p, p)
    for b in by: Wp += sscp(b, mean(b, p), p)
    pld = logdet(Wp / v)
    M = v * pld - sum((len(b) - 1) * ld for b, ld in zip(by, lds))
    # Hotelling chart, Phase I: individuals (S divisor m - 1) and subgroups of 3 consecutive rows
    z = rng.standard_normal(n); u = rng.standard_normal(n); eps = np.sqrt(2 * c['oneMinusR'])
    CY = (np.column_stack([z, z + eps * u] + [rng.standard_normal(n) for _ in range(p - 2)]) * 3.0 + 10.0).tolist()
    Y = [[mpf(v) for v in r] for r in CY]
    ctr = mean(Y, p); S1 = sscp(Y, ctr, p) / (n - 1)
    t2ind = [maha(S1, [x[j] - ctr[j] for j in range(p)]) for x in Y]
    # Phase II: the first 6 rows moved along the small direction by half its spread (individuals)
    ND = [[v + (1.5 * eps if j == 1 else 0) for j, v in enumerate(r)] for r in CY[:6]]
    t2new = [maha(S1, [mpf(x[j]) - ctr[j] for j in range(p)]) for x in ND]
    k3 = 3; m = n // k3; grp = [Y[i * k3:(i + 1) * k3] for i in range(m)]; mus = [mean(b, p) for b in grp]; cc = mean(mus, p)
    Sb = mp.zeros(p, p)
    for b, mu in zip(grp, mus): Sb += sscp(b, mu, p)
    Sb = Sb / ((k3 - 1) * m)
    t2sub = [k3 * maha(Sb, [mu[j] - cc[j] for j in range(p)]) for mu in mus]
    f = lambda A: [[float(x) for x in r] for r in A]
    cases.append({ 'id': c['id'], 'oneMinusR': c['oneMinusR'], 'Y': c['Y'], 'g': g, 'qdaLogDet': [float(x) for x in lds], 'qdaPosterior': f(qpost),
        'cvQdaPosterior': f(cvq), 'cvLdaPosterior': f(cvl), 'cvLdaMlPosterior': f(cvm), 'boxM': float(M), 'boxLogDet': [float(x) for x in lds], 'boxPooledLogDet': float(pld),
        'chartY': CY, 'chartIndividualT2': [float(x) for x in t2ind], 'chartNewData': ND, 'chartPhase2T2': [float(x) for x in t2new], 'chartSubgroupSize': k3, 'chartSubgroupT2': [float(x) for x in t2sub] })
json.dump({ 'note': 'mpmath 60 digits on the double inputs generated in make_mv9_mp.py', 'cases': cases },
          open(os.path.join(here, 'mv9_mp.json'), 'w'), indent=0)
print(len(cases), 'cases')

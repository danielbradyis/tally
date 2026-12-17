# Reference numbers for ../multivariate.mjs. Numbers only; no code taken from any package.
# Tools (all BSD): NumPy, SciPy, scikit-learn, statsmodels; versions are written into refs.json.
# R was not available on the build machine (install refused), so no vegan, MASS or candisc numbers.
# Run: python3 test/make-refs.py   (writes test/refs.json; data are seeded, so it is repeatable)
import json, numpy as np, scipy, sklearn, statsmodels, pandas as pd
from scipy import linalg, stats
from scipy.cluster import hierarchy
from scipy.spatial.distance import pdist, squareform
from sklearn.decomposition import PCA
from sklearn.discriminant_analysis import LinearDiscriminantAnalysis
from statsmodels.multivariate.manova import MANOVA
from statsmodels.stats.multivariate import test_mvmean, test_mvmean_2indep

rng = np.random.default_rng(20261118)
cases = []
def r6(a): return np.round(np.asarray(a, float), 6).tolist()   # data are stored rounded, then reused rounded
def fix(V):  # sign rule: the largest |entry| of each column is positive
    V = np.array(V, float)
    for j in range(V.shape[1]):
        if V[np.argmax(np.abs(V[:, j])), j] < 0: V[:, j] *= -1
    return V
def add(id, fn, args, expect, source, tol, note=''):
    cases.append(dict(id=id, fn=fn, args=args, expect=expect, source=source, tol=tol, note=note))
L = lambda a: np.asarray(a, float).tolist()

# ---- PCA
X = np.array(r6(rng.normal(size=(30, 5)) @ rng.normal(size=(5, 5)) + rng.normal(size=5) * 3))
for scale in (False, True):
    Z = (X - X.mean(0)) / (X.std(0, ddof=1) if scale else 1)
    m = PCA().fit(Z)
    w, v = np.linalg.eigh(np.cov(Z.T))
    assert np.allclose(w[::-1], m.explained_variance_)
    add('MV.pca.' + ('cor' if scale else 'cov'), 'pca', dict(X=L(X), scale=scale),
        dict(variances=L(m.explained_variance_), proportion=L(m.explained_variance_ratio_),
             loadings=L(fix(m.components_.T)), scores=L(fix(m.transform(Z))), loadingsEigh=L(fix(v[:, ::-1]))),
        'scikit-learn PCA (SVD); loadings also from numpy.linalg.eigh of the covariance', dict(rel=1e-9, abs=1e-9))
Xw = np.array(r6(rng.normal(size=(4, 6))))   # more columns than rows
m = PCA().fit(Xw)
add('MV.pca.wide', 'pca', dict(X=L(Xw), scale=False), dict(variances=L(m.explained_variance_[:3]),
    loadings=L(fix(m.components_[:3].T)), scores=L(fix(m.transform(Xw)[:, :3]))), 'scikit-learn PCA', dict(rel=1e-9, abs=1e-9))

# ---- Hotelling
H1 = np.array(r6(rng.normal(size=(20, 3)) + [0.3, -0.2, 0.5])); mu = [0.1, 0.0, 0.2]
t = test_mvmean(H1, mu)
add('MV.hotelling.one', 'hotellingOne', dict(X=L(H1), mu=mu), dict(T2=float(t.t2), F=float(t.statistic), df1=float(t.df[0]), df2=float(t.df[1]), p=float(t.pvalue)),
    'statsmodels test_mvmean', dict(rel=1e-10, abs=1e-12))
A = np.array(r6(rng.normal(size=(14, 4)))); B = np.array(r6(rng.normal(size=(9, 4)) + [0.8, 0, -0.5, 0.2]))
t = test_mvmean_2indep(A, B)
add('MV.hotelling.two', 'hotellingTwo', dict(X1=L(A), X2=L(B)), dict(T2=float(t.t2), F=float(t.statistic), df1=float(t.df[0]), df2=float(t.df[1]), p=float(t.pvalue)),
    'statsmodels test_mvmean_2indep', dict(rel=1e-10, abs=1e-12))

# ---- MANOVA. statsmodels gives Wilks, Pillai, Roy and the McKeon form of Hotelling-Lawley.
# The Pillai-Samson form is recomputed here from SciPy's generalised eigenvalues by the textbook
# formula (the same formula as the code under test: a check of the eigenvalues and arithmetic only).
def stat_rows(tab):
    out = {}
    for name, key in (("Wilks' lambda", 'wilks'), ("Pillai's trace", 'pillai'), ('Hotelling-Lawley trace', 'hlMckeon'), ("Roy's greatest root", 'roy')):
        row = tab.loc[name]
        out[key] = dict(value=float(row['Value']), F=float(row['F Value']), df1=float(row['Num DF']), df2=float(row['Den DF']), p=float(row['Pr > F']))
    return out
def hl_ps(lam, p, q, v):
    s = min(p, q); m = (abs(p - q) - 1) / 2; n = (v - p - 1) / 2; U = float(np.sum(lam))
    F = 2 * (s * n + 1) * U / (s * s * (2 * m + s + 1)); d1 = s * (2 * m + s + 1); d2 = 2 * (s * n + 1)
    return dict(value=U, F=F, df1=d1, df2=d2, p=float(stats.f.sf(F, d1, d2)))
def sscp_resid(Xd, Y):
    return (lambda R: R.T @ R)(Y - Xd @ np.linalg.lstsq(Xd, Y, rcond=None)[0])
n = 36
g = np.repeat(['a', 'b', 'c'], 12); h = np.tile(np.repeat(['u', 'v'], 6), 3); x = np.round(rng.normal(size=n), 6)
eff = {'a': [0, 0, 0], 'b': [0.9, 0.2, -0.4], 'c': [-0.3, 0.8, 0.5]}
Y = np.array(r6(rng.normal(size=(n, 3)) + np.array([eff[k] for k in g]) + np.outer(h == 'v', [0.5, -0.4, 0.1]) + np.outer(x, [0.4, 0.1, -0.3])))
df = pd.DataFrame(dict(y1=Y[:, 0], y2=Y[:, 1], y3=Y[:, 2], g=g, h=h, x=x))
data = dict(y1=L(Y[:, 0]), y2=L(Y[:, 1]), y3=L(Y[:, 2]), g=list(g), h=list(h), x=L(x))
def manova_case(id, formula, terms, pick, mtype, note):
    res = MANOVA.from_formula('y1 + y2 + y3 ~ ' + formula, df).mv_test()
    import patsy
    Xd = np.asarray(patsy.dmatrix(formula, df)); info = patsy.dmatrix(formula, df).design_info
    E = sscp_resid(Xd, Y); v = n - np.linalg.matrix_rank(Xd)
    expect = {}
    for label, sm in pick.items():
        e = stat_rows(res.results[sm]['stat'])
        sl = info.slice(sm); keep = [j for j in range(Xd.shape[1]) if not (sl.start <= j < sl.stop)]
        Hm = sscp_resid(Xd[:, keep], Y) - E; q = sl.stop - sl.start   # valid where the term is last in marginal order
        lam = np.sort(linalg.eigh(Hm, E, eigvals_only=True))[::-1][:min(3, q)]
        e['hl'] = hl_ps(lam, 3, q, v); e['eigenvalues'] = L(lam); e['df'] = q
        expect[label] = e
    expect['residualDf'] = int(v)
    add(id, 'manova', dict(model=dict(responses=['y1', 'y2', 'y3'], terms=terms), data=data, type=mtype), expect,
        'statsmodels MANOVA (Wilks, Pillai, Roy, McKeon Hotelling-Lawley); SciPy eigh + textbook formula (Pillai-Samson Hotelling-Lawley)',
        dict(rel=1e-8, abs=1e-10), note)
manova_case('MV.manova.oneway', 'g', ['g'], {'g': 'g'}, 2, 'one factor, 3 groups, 3 responses: s = 2')
manova_case('MV.manova.additive', 'g + h + x', ['g', 'h', 'x'], {'g': 'g', 'h': 'h', 'x': 'x'}, 2, 'two factors and a covariate, no interaction: each term after the others (types 2 and 3 agree)')
manova_case('MV.manova.interaction', 'g * h', ['g', 'h', 'g:h'], {'g:h': 'g:h'}, 2, 'interaction term only (statsmodels tests main effects in treatment coding, which is none of types 1 to 3)')
# Type 3 main effects: statsmodels with sum-to-zero coding.
res = MANOVA.from_formula('y1 + y2 + y3 ~ C(g, Sum) * C(h, Sum)', df).mv_test()
expect = {'g': stat_rows(res.results['C(g, Sum)']['stat']), 'h': stat_rows(res.results['C(h, Sum)']['stat']), 'g:h': stat_rows(res.results['C(g, Sum):C(h, Sum)']['stat'])}
add('MV.manova.type3', 'manova', dict(model=dict(responses=['y1', 'y2', 'y3'], terms=['g', 'h', 'g:h']), data=data, type=3), expect,
    'statsmodels MANOVA with sum-to-zero coding', dict(rel=1e-8, abs=1e-10), 'balanced two-way with interaction, type 3')
# Unbalanced type 3 and type 1.
keep = np.array([i for i in range(n) if i not in (0, 1, 2, 13, 30, 31, 32, 33)])
dfu = df.iloc[keep].reset_index(drop=True); datau = {k: [vv[i] for i in keep] for k, vv in data.items()}
res = MANOVA.from_formula('y1 + y2 + y3 ~ C(g, Sum) * C(h, Sum)', dfu).mv_test()
expect = {'g': stat_rows(res.results['C(g, Sum)']['stat']), 'h': stat_rows(res.results['C(h, Sum)']['stat']), 'g:h': stat_rows(res.results['C(g, Sum):C(h, Sum)']['stat'])}
add('MV.manova.type3.unbalanced', 'manova', dict(model=dict(responses=['y1', 'y2', 'y3'], terms=['g', 'h', 'g:h']), data=datau, type=3), expect,
    'statsmodels MANOVA with sum-to-zero coding', dict(rel=1e-8, abs=1e-10), 'unbalanced two-way with interaction, type 3')
# Type 1 on the unbalanced data: Wilks from determinants of sequential residual SSCP matrices (NumPy only).
import patsy
Yu = Y[keep]; seq = ['1', 'g', 'g + h', 'g + h + g:h']; Es = [sscp_resid(np.asarray(patsy.dmatrix(f, dfu)), Yu) for f in seq]
add('MV.manova.type1.unbalanced', 'manova', dict(model=dict(responses=['y1', 'y2', 'y3'], terms=['g', 'h', 'g:h']), data=datau, type=1),
    {lab: dict(wilksValue=float(np.linalg.det(Es[3]) / np.linalg.det(Es[3] + Es[i] - Es[i + 1])), pillaiValue=float(np.trace((Es[i] - Es[i + 1]) @ np.linalg.inv(Es[3] + Es[i] - Es[i + 1]))))
     for i, lab in enumerate(['g', 'h', 'g:h'])}, 'NumPy: determinants and traces of sequential residual SSCP matrices', dict(rel=1e-8, abs=1e-10), 'type 1, unbalanced')
# Two groups: every statistic is exact and equals the two-sample Hotelling test.
t = test_mvmean_2indep(A, B)
add('MV.manova.twogroups', 'manova', dict(model=dict(responses=['c1', 'c2', 'c3', 'c4'], terms=['g']),
    data=dict(c1=L(np.r_[A[:, 0], B[:, 0]]), c2=L(np.r_[A[:, 1], B[:, 1]]), c3=L(np.r_[A[:, 2], B[:, 2]]), c4=L(np.r_[A[:, 3], B[:, 3]]), g=['a'] * 14 + ['b'] * 9), type=2),
    dict(F=float(t.statistic), df1=float(t.df[0]), df2=float(t.df[1]), p=float(t.pvalue), hl=float(t.t2) / 21), 'statsmodels test_mvmean_2indep (T2 = error df x trace)', dict(rel=1e-9, abs=1e-12))

# ---- LDA
gl = np.repeat(['p', 'q', 'r'], [15, 12, 10])
XL = np.array(r6(rng.normal(size=(37, 4)) + np.array([{'p': [0, 0, 0, 0], 'q': [1.5, 0.5, 0, -0.5], 'r': [0.5, 2.0, -1.0, 0]}[k] for k in gl])))
new = np.array(r6(rng.normal(size=(6, 4)) + [0.7, 0.8, -0.3, -0.1]))
lev = ['p', 'q', 'r']; nk = np.array([15, 12, 10]); gm = XL.mean(0)
means = np.array([XL[gl == k].mean(0) for k in lev])
W = sum((XL[gl == k] - means[i]).T @ (XL[gl == k] - means[i]) for i, k in enumerate(lev))
Bm = sum(nk[i] * np.outer(means[i] - gm, means[i] - gm) for i in range(3))
w, V = linalg.eigh(Bm, W / (37 - 3)); w = w[::-1][:2]; V = V[:, ::-1][:, :2]   # V' S V = I
for name, pri in (('proportional', None), ('given', [0.5, 0.3, 0.2])):
    m = LinearDiscriminantAnalysis(solver='svd', priors=pri).fit(XL, gl)
    def hand(Z, S):   # linear rule by NumPy, pooled covariance with divisor n - g (textbooks, MASS)
        Am = np.linalg.solve(S, means.T).T; sc = Z @ Am.T - 0.5 * np.sum(Am * means, 1) + np.log(m.priors_)
        ex = np.exp(sc - sc.max(1, keepdims=True)); return ex / ex.sum(1, keepdims=True)
    assert np.allclose(hand(new, W / 37), m.predict_proba(new))   # scikit-learn divides by n
    hp = hand(new, W / 34)
    e = dict(posteriorMl=L(m.predict_proba(new)), classesMl=list(m.predict(new)), posteriorTrainMl=L(m.predict_proba(XL)),
             posterior=L(hp), classes=[lev[i] for i in hp.argmax(1)], posteriorTrain=L(hand(XL, W / 34)),
             eigenvalues=L(w / 34), scaling=L(fix(V)), scores=L((XL - gm) @ fix(V)), newScores=L((new - gm) @ fix(V)))
    if pri is None:
        e['proportion'] = L(m.explained_variance_ratio_)
        e['absScoresSklearn'] = L(np.abs(m.transform(XL)) * np.sqrt(34 / 37))   # scikit-learn scales by the divisor n; rescaled to n - g
    add('MV.lda.' + name, 'lda', dict(X=L(XL), groups=list(gl), priors=None if pri is None else dict(zip(lev, pri)), new=L(new)), e,
        'scikit-learn LinearDiscriminantAnalysis (svd; covariance divisor n): posteriorMl, classesMl, proportion of trace, |scores|; NumPy linear rule (divisor n - g): posterior, classes; SciPy eigh(B, S): eigenvalues, scaling, scores',
        dict(rel=1e-8, abs=1e-9))

# ---- Classical scaling
P = np.array(r6(rng.normal(size=(12, 3)))); D = squareform(pdist(P))
def cmd(D):
    n = len(D); J = np.eye(n) - 1 / n; Bc = -0.5 * J @ (D ** 2) @ J; w, v = np.linalg.eigh(Bc); return w[::-1], v[:, ::-1]
w, v = cmd(D)
e = dict(eigenvalues=L(w), points=L(fix(v[:, :3] * np.sqrt(w[:3]))), k=3, gof=[1.0, 1.0])
try:
    from sklearn.manifold import ClassicalMDS
    cm = ClassicalMDS(n_components=3, metric='precomputed').fit(D)
    e['pointsSklearn'] = L(fix(cm.embedding_)); src = 'NumPy eigh of the doubly centred matrix; scikit-learn ClassicalMDS (points)'
except Exception as ex:
    src = 'NumPy eigh of the doubly centred matrix'
e['pcaScores'] = L(fix(PCA().fit_transform(P)))   # classical scaling of Euclidean distances = PCA scores
add('MV.cmdscale.euclid', 'cmdscale', dict(D=L(D)), e, src + '; scikit-learn PCA scores of the points', dict(rel=1e-8, abs=1e-8))
Dm = squareform(pdist(P, 'cityblock')); w, v = cmd(Dm); pos = w[:2].sum()   # not Euclidean: negative eigenvalues
add('MV.cmdscale.manhattan', 'cmdscale', dict(D=L(Dm), k=2), dict(eigenvalues=L(w), points=L(fix(v[:, :2] * np.sqrt(w[:2]))), k=2,
    gof=[float(pos / np.abs(w).sum()), float(pos / w[w > 0].sum())], negative=int((w < -1e-9).sum())), 'NumPy eigh of the doubly centred matrix', dict(rel=1e-8, abs=1e-8))

# ---- Hierarchical clustering (no tied distances in these data)
C = np.array(r6(rng.normal(size=(25, 3)) + np.repeat(np.array([[0, 0, 0], [3, 0, 1], [0, 4, -1], [3, 3, 3], [-3, 1, 2]]), 5, axis=0)))
Dc = squareform(pdist(C))
def firstseen(lab):
    seen = {}; return [seen.setdefault(int(u), len(seen) + 1) for u in lab]
for method in ('ward', 'average', 'complete'):
    Z = hierarchy.linkage(pdist(C), method)
    add('MV.hclust.' + method, 'hclust', dict(D=L(Dc), method=method),
        dict(heights=L(Z[:, 2]), sizes=L(Z[:, 3]), cut={str(k): firstseen(hierarchy.fcluster(Z, k, 'maxclust')) for k in (2, 3, 5, 8)},
             cophenetic=L(squareform(hierarchy.cophenet(Z)))), 'SciPy cluster.hierarchy.linkage, fcluster, cophenet', dict(rel=1e-9, abs=1e-10))

json.dump(dict(generated='2026-11-18', tools=dict(numpy=np.__version__, scipy=scipy.__version__, scikit_learn=sklearn.__version__, statsmodels=statsmodels.__version__),
               note='Numbers only. Eigenvector signs: largest |entry| positive, applied to both sides before comparison.', cases=cases),
          open(__file__.replace('make-refs.py', 'refs.json'), 'w'), indent=0)
print(len(cases), 'cases')

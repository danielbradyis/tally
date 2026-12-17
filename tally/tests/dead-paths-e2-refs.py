# References for job dead-paths-e2 (6 Dec 2026): a yes or no from flies sharing vials.
# Route B (Welch, Welch ANOVA, the additive model on a share per vial): the GEE logistic model, the vial as the cluster, exchangeable working
# correlation, Mancl-DeRouen (bias-reduced) sandwich, t on G - p (engine/gee/NOTES.md "Choices"). statsmodels GEE gives the coefficients and
# the MD covariance (cov_type="bias_reduced") with the dispersion estimated as the engine does (scale="X2", ddof_scale = p); the MD
# covariance is also written out from Mancl and DeRouen 2001 in NumPy below (as engine/gee/test/make-refs.py) and the two must agree.
# Route A (paired t, Friedman, two-way ANOVA on a share per vial): SciPy and statsmodels OLS on the vial shares.
# Run from tally/: python3 tests/dead-paths-e2-refs.py   (statsmodels 0.15.0, NumPy 2.5.3, SciPy 1.18.1)
# Invented data, seed 20261206. MIT License, Copyright (c) 2026 Daniel Brady.
import json, numpy as np
from scipy import stats
import statsmodels.api as sm
import statsmodels.formula.api as smf
import pandas as pd

rng = np.random.default_rng(20261206)
out = {}

def vials(groups, per_group, sizes, base, shift, blocks=False):
    rows = []
    for gi, g in enumerate(groups):
        for v in range(per_group):
            n = int(rng.integers(sizes[0], sizes[1] + 1)); u = rng.normal(0, 0.6)
            for i in range(n):
                sex = 'F' if i % 2 == 0 else 'M'; geno = 'w1118' if v % 2 == 0 else 'CS'
                eta = base + shift[gi] + u + (0.5 if (blocks and sex == 'M') else 0) + (-0.4 if (blocks and geno == 'CS') else 0)
                y = int(rng.random() < 1 / (1 + np.exp(-eta)))
                rows.append(dict(group=g, vial=f'{g[0]}{v + 1}', fly=f'{g[0]}{v + 1}-{i + 1}', sex=sex, genotype=geno, y=y))
    return pd.DataFrame(rows)

def md_numpy(X, y, cl, b, alpha, phi):
    # Mancl-DeRouen: sum_i D_i' V_i^-1 (I - H_ii)^-1 r_i r_i' (I - H_ii')^-1 V_i^-1 D_i, sandwiched by the bread
    p = X.shape[1]; mu = 1 / (1 + np.exp(-X @ b)); A = mu * (1 - mu); H = np.zeros((p, p)); parts = []
    for c in pd.unique(cl):
        ix = np.where(cl == c)[0]; n = len(ix); R = np.full((n, n), alpha); np.fill_diagonal(R, 1)
        sA = np.diag(np.sqrt(A[ix])); V = phi * sA @ R @ sA; D = (A[ix][:, None]) * X[ix]; Vi = np.linalg.inv(V)
        H += D.T @ Vi @ D; parts.append((ix, D, Vi))
    B = np.linalg.inv(H); M = np.zeros((p, p))
    for ix, D, Vi in parts:
        Hii = D @ B @ D.T @ Vi; r = y[ix] - mu[ix]; a = np.linalg.solve(np.eye(len(ix)) - Hii, r); s = D.T @ Vi @ a; M += np.outer(s, s)
    return B @ M @ B

def gee(df, formula, ref_levels):
    mod = smf.gee(formula, groups='vial', data=df, family=sm.families.Binomial(), cov_struct=sm.cov_struct.Exchangeable())
    p = len(mod.exog_names)
    r = mod.fit(cov_type='bias_reduced', scale='X2', ddof_scale=p, ctol=1e-12, maxiter=200)
    b = r.params.values; cov = np.asarray(r.cov_robust_bc); alpha = float(mod.cov_struct.dep_params); phi = float(r.scale)
    md = md_numpy(mod.exog, mod.endog, df['vial'].values, b, alpha, phi)
    assert np.allclose(md, cov, rtol=1e-6, atol=1e-12), 'MD by hand equals statsmodels'
    G = df['vial'].nunique(); dfree = G - p; se = np.sqrt(np.diag(cov)); t = b / se; q = stats.t.ppf(0.975, dfree)
    k = len(ref_levels); idx = list(range(1, k))
    res = dict(G=int(G), p=p, df=int(dfree), alpha=alpha, dispersion=phi, coef=b.tolist(), names=list(mod.exog_names),
               OR=[float(np.exp(b[j])) for j in idx], ci=[[float(np.exp(b[j] - q * se[j])), float(np.exp(b[j] + q * se[j]))] for j in idx],
               t=[float(t[j]) for j in idx], P=[float(2 * stats.t.sf(abs(t[j]), dfree)) for j in idx])
    # the model's estimated share of each group (job share-figure-build): predict with every row's group set to the level, averaged over the rows
    cat = df['group'].cat.categories
    res['marginal'] = [float(np.mean(r.predict(exog=df.assign(group=pd.Categorical([lv] * len(df), categories=cat))))) for lv in ref_levels]
    if k > 2:
        P = np.array(res['P']); o = np.argsort(P); m = len(P); h = np.empty(m); run = 0
        for rnk, j in enumerate(o): run = max(run, min(1, (m - rnk) * P[j])); h[j] = run
        res['pHolm'] = h.tolist()
        L = np.eye(p)[1:k]; W = float((L @ b) @ np.linalg.solve(L @ cov @ L.T, L @ b))
        res['F'] = W / (k - 1); res['Fp'] = float(stats.f.sf(W / (k - 1), k - 1, dfree))
    if k > 2:
        # every pair (no control named): the log odds ratio b_j - b_i from the one fit, variance c'Vc, t on G - p, Holm across the pairs
        pr = []
        for i in range(k):
            for j in range(i + 1, k):
                c = np.zeros(p); c[j] = 1
                if i: c[i] = -1
                est = float(c @ b); s_ = float(np.sqrt(c @ cov @ c)); tt = est / s_
                pr.append(dict(of=[j, i], OR=float(np.exp(est)), ci=[float(np.exp(est - q * s_)), float(np.exp(est + q * s_))], t=tt, P=float(2 * stats.t.sf(abs(tt), dfree))))
        P = np.array([x['P'] for x in pr]); o = np.argsort(P); m = len(P); h = np.empty(m); run = 0
        for rnk, j in enumerate(o): run = max(run, min(1, (m - rnk) * P[j])); h[j] = run
        for x, hh in zip(pr, h): x['pHolm'] = float(hh)
        res['allPairs'] = pr
    return res

def rows(df, cols):
    return {c: df[c].tolist() for c in cols}

# B1: two groups (Welch's t-test chosen): 10 vials a group, 3 to 6 flies each
d1 = vials(['Control', 'Drug'], 10, (3, 6), -0.3, [0, 1.0])
d1['group'] = pd.Categorical(d1['group'], ['Control', 'Drug'])
out['welch'] = dict(data=rows(d1.astype({'group': str}), ['vial', 'fly', 'group', 'y']), **gee(d1, 'y ~ C(group)', ['Control', 'Drug']))
# B2: three groups (Welch's one-way ANOVA chosen, each against the control)
d2 = vials(['Control', 'Low', 'High'], 8, (3, 6), -0.4, [0, 0.6, 1.2])
d2['group'] = pd.Categorical(d2['group'], ['Control', 'Low', 'High'])
out['welchanova'] = dict(data=rows(d2.astype({'group': str}), ['vial', 'fly', 'group', 'y']), **gee(d2, "y ~ C(group, Treatment('Control'))", ['Control', 'Low', 'High']))
# B3: two groups allowing for sex and the genotype (the additive model chosen): blocks as main effects
d3 = vials(['Control', 'Drug'], 10, (4, 6), -0.4, [0, 1.0], blocks=True)
d3['group'] = pd.Categorical(d3['group'], ['Control', 'Drug']); d3['sex'] = pd.Categorical(d3['sex'], ['F', 'M']); d3['genotype'] = pd.Categorical(d3['genotype'], ['w1118', 'CS'])
out['additive'] = dict(data=rows(d3.astype({'group': str, 'sex': str, 'genotype': str}), ['vial', 'fly', 'group', 'sex', 'genotype', 'y']),
                       **gee(d3, "y ~ C(group) + C(sex) + C(genotype, Treatment('w1118'))", ['Control', 'Drug']))

# ---- route A: tests on the holder shares, every holder with 2 or more, sizes within 2-fold, no share 0 or 1 ----
def yes_counts(n, lo_hi):
    return int(rng.integers(lo_hi[0], lo_hi[1] + 1))
# A1 paired t: 10 vials of 4 flies, every fly read under Before and After (the share per vial and condition)
rowsA = []; shares = {}
for v in range(10):
    for ci, c in enumerate(['Before', 'After']):
        k = yes_counts(4, (1, 2) if ci == 0 else (2, 3)); ys = [1] * k + [0] * (4 - k); rng.shuffle(ys)
        for i, y in enumerate(ys): rowsA.append(dict(vial=f'V{v + 1}', fly=f'V{v + 1}-{i + 1}', condition=c, y=int(y)))
        shares[(v, c)] = k / 4
dA = pd.DataFrame(rowsA); a = np.array([shares[(v, 'Before')] for v in range(10)]); b_ = np.array([shares[(v, 'After')] for v in range(10)])
tt = stats.ttest_rel(b_, a); dm = b_ - a; ciA = stats.t.interval(0.95, len(dm) - 1, loc=dm.mean(), scale=stats.sem(dm))
out['pairedt'] = dict(data=rows(dA, ['vial', 'fly', 'condition', 'y']), t=float(tt.statistic), p=float(tt.pvalue), mean=float(dm.mean()), ci=[float(ciA[0]), float(ciA[1])], G=10)
# A2 Friedman: 8 vials of 5 flies under three conditions
rowsF = []; sh = np.zeros((8, 3))
for v in range(8):
    for ci, c in enumerate(['Before', 'After', 'Later']):
        k = yes_counts(5, (1, 4)); ys = [1] * k + [0] * (5 - k); rng.shuffle(ys)
        for i, y in enumerate(ys): rowsF.append(dict(vial=f'V{v + 1}', fly=f'V{v + 1}-{i + 1}', condition=c, y=int(y)))
        sh[v, ci] = k / 5
fr = stats.friedmanchisquare(sh[:, 0], sh[:, 1], sh[:, 2])
out['friedman'] = dict(data=rows(pd.DataFrame(rowsF), ['vial', 'fly', 'condition', 'y']), chisq=float(fr.statistic), p=float(fr.pvalue), G=8)
# A3 two-way ANOVA: pools of 4 to 6 flies of one sex, 5 pools in each diet x sex cell; OLS on the pool shares with sum-to-zero contrasts, Type III
rowsT = []; pools = []
for g in ['Control', 'Drug']:
    for sx in ['F', 'M']:
        for v in range(5):
            n = int(rng.integers(4, 7)); k = int(rng.integers(1, n)); ys = [1] * k + [0] * (n - k); rng.shuffle(ys); pid = f'{g[0]}{sx}{v + 1}'
            for i, y in enumerate(ys): rowsT.append(dict(pool=pid, fly=f'{pid}-{i + 1}', group=g, sex=sx, y=int(y)))
            pools.append(dict(pool=pid, group=g, sex=sx, share=k / n))
dP = pd.DataFrame(pools)
fit = smf.ols('share ~ C(group, Sum) * C(sex, Sum)', data=dP).fit(); an = sm.stats.anova_lm(fit, typ=3)
out['twoway'] = dict(data=rows(pd.DataFrame(rowsT), ['pool', 'fly', 'group', 'sex', 'y']), G=len(pools),
                     F={'group': float(an.loc['C(group, Sum)', 'F']), 'sex': float(an.loc['C(sex, Sum)', 'F']), 'interaction': float(an.loc['C(group, Sum):C(sex, Sum)', 'F'])},
                     P={'group': float(an.loc['C(group, Sum)', 'PR(>F)']), 'sex': float(an.loc['C(sex, Sum)', 'PR(>F)']), 'interaction': float(an.loc['C(group, Sum):C(sex, Sum)', 'PR(>F)'])}, dfResid=float(fit.df_resid))

# A4 two-way ANOVA on the pool shares allowing for the genotype (main effect only; job dead-paths-3b's several blocks): the A3 pools, the genotype
# alternating by pool number
dP['genotype'] = ['w1118' if int(x[2:]) % 2 else 'CS' for x in dP['pool']]
fit4 = smf.ols('share ~ C(group, Sum) * C(sex, Sum) + C(genotype, Sum)', data=dP).fit(); an4 = sm.stats.anova_lm(fit4, typ=3)
out['twowayBlock'] = dict(F={'group': float(an4.loc['C(group, Sum)', 'F']), 'sex': float(an4.loc['C(sex, Sum)', 'F']), 'interaction': float(an4.loc['C(group, Sum):C(sex, Sum)', 'F'])},
                          P={'group': float(an4.loc['C(group, Sum)', 'PR(>F)']), 'sex': float(an4.loc['C(sex, Sum)', 'PR(>F)']), 'interaction': float(an4.loc['C(group, Sum):C(sex, Sum)', 'PR(>F)'])})

json.dump(out, open(__file__.replace('.py', '.json'), 'w'), indent=1)
print('written', sorted(out))

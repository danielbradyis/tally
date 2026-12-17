# Reference values for factorial.mjs (threeWay, repeated). statsmodels 0.15.0 (anova_lm typ 3 with Sum
# contrasts, typ 2, OLS t_test / f_test on the cell-means model), pingouin 0.7.0 (rm_anova with GG and HF
# epsilons, used as a reference tool only, never bundled), SciPy (paired t). Data are invented examples.
# Run: python3 make_refs_factorial.py > refs-factorial.json
import json, numpy as np, pandas as pd, scipy.stats as st
import statsmodels.formula.api as smf
from statsmodels.stats.anova import anova_lm
import pingouin as pg

rng = np.random.default_rng(20261119)
def make(extra, block=False, log=False, inter=3, ab=0):
    rows = []
    for a in ['ctl', 'm1', 'm2']:
        for b in ['F', 'M']:
            for c in ['lo', 'hi']:
                n = 3 + extra.get((a, b, c), 0)
                for i in range(n):
                    mu = 10 + (2 if a == 'm1' else 0) + (1 if b == 'M' else 0) + (inter if (a == 'm2' and b == 'M' and c == 'hi') else 0) + (ab if (a == 'm2' and b == 'M') else 0)
                    v = mu + rng.normal(0, 1)
                    rows.append(dict(y=float(np.exp(v / 5) if log else round(v, 3)), A=a, B=b, G=c, K='k%d' % (i % 3)))
    return pd.DataFrame(rows)

out = {}
def three(df, name, block=False, log=False):
    d = df.copy(); d['z'] = np.log(d.y) if log else d.y
    f = 'z ~ C(A, Sum)*C(B, Sum)*C(G, Sum)' + (' + C(K, Sum)' if block else '')
    m = smf.ols(f, d).fit()
    t3 = anova_lm(m, typ=3); t2 = anova_lm(smf.ols(f.replace(', Sum', ''), d).fit(), typ=2)
    key = lambda s: s.replace('C(', '').replace(', Sum)', '').replace(')', '').replace('K', 'block').replace('G', 'C')
    tab = lambda t: {key(i): [float(t.loc[i, 'F']), float(t.loc[i, 'PR(>F)'])] for i in t.index if i not in ('Intercept', 'Residual')}
    r = dict(data=d[['y', 'A', 'B', 'G', 'K']].to_dict('list'), type3=tab(t3), type2=tab(t2), sigma=float(np.sqrt(m.scale)), dfResid=float(m.df_resid))
    if not block:   # cell-means model: same fit, contrasts by name
        d['cell'] = d.A + '|' + d.B + '|' + d.G
        cm = smf.ols('z ~ 0 + C(cell)', d).fit(); names = list(cm.params.index)
        idx = lambda a, b, c: names.index('C(cell)[%s|%s|%s]' % (a, b, c))
        def con(a, at):   # a minus ctl, averaged equally over the factors not in `at`
            L = np.zeros(len(names)); bs = [at['B']] if 'B' in at else ['F', 'M']; cs = [at['C']] if 'C' in at else ['hi', 'lo']
            for b in bs:
                for c in cs: L[idx(a, b, c)] += 1 / (len(bs) * len(cs)); L[idx('ctl', b, c)] -= 1 / (len(bs) * len(cs))
            t = cm.t_test(L); return [float(t.effect[0]), float(t.sd[0][0]), float(t.pvalue)]
        r['cells'] = {'%s|%s|%s' % (a, b, c): con(a, dict(B=b, C=c)) for a in ['m1', 'm2'] for b in ['F', 'M'] for c in ['hi', 'lo']}
        r['main'] = {a: con(a, {}) for a in ['m1', 'm2']}
        r['byB'] = {'%s|%s' % (a, b): con(a, dict(B=b)) for a in ['m1', 'm2'] for b in ['F', 'M']}
        r['byC'] = {'%s|%s' % (a, c): con(a, dict(C=c)) for a in ['m1', 'm2'] for c in ['hi', 'lo']}
        si = {}
        for c in ['hi', 'lo']:   # A:B at each level of C, pooled error
            Ls = []
            for a in ['ctl', 'm1']:
                L = np.zeros(len(names)); L[idx(a, 'F', c)] += 1; L[idx(a, 'M', c)] -= 1; L[idx('m2', 'F', c)] -= 1; L[idx('m2', 'M', c)] += 1; Ls.append(L)
            ft = cm.f_test(np.array(Ls)); si[c] = [float(ft.fvalue), float(ft.pvalue)]
        r['simpleAB'] = si
    out[name] = r

three(make({}), 'balanced')
three(make({('m1', 'F', 'lo'): 1, ('ctl', 'M', 'hi'): 2, ('m2', 'F', 'hi'): 1}), 'unbalanced')
three(make({('m2', 'M', 'lo'): 1}, log=True), 'unbalanced_log', log=True)
three(make({('ctl', 'F', 'hi'): 1}, inter=0), 'no_interaction')
three(make({}, inter=0, ab=3), 'ab_only')
three(make({}, block=True), 'balanced_block', block=True)

# Repeated measures: invented data, 8 units x 4 conditions, unequal variances so sphericity is broken.
n, k = 8, 4
base = rng.normal(20, 3, n)
Y = np.column_stack([base + rng.normal(m, s, n) for m, s in [(0, 0.5), (2, 1), (3, 2.5), (6, 4)]]).round(3)
long = pd.DataFrame([dict(u=i, c='c%d' % j, y=Y[i, j]) for i in range(n) for j in range(k)])
aov = pg.rm_anova(long, dv='y', within='c', subject='u', correction=True, detailed=True)
hf = pg.epsilon(long, dv='y', within='c', subject='u', correction='hf')
sm = anova_lm(smf.ols('y ~ C(u) + C(c)', long).fit(), typ=2).loc[['C(c)']]   # AnovaRM returned an empty table under pandas 3; the additive OLS gives the same F
sph = pg.sphericity(long, dv='y', within='c', subject='u')
pairs = {}
for i in range(k):
    for j in range(i + 1, k):
        t = st.ttest_rel(Y[:, j], Y[:, i]); d = Y[:, j] - Y[:, i]; ci = t.confidence_interval(0.95)
        tb = st.t.ppf(1 - 0.05 / 12, n - 1) * d.std(ddof=1) / np.sqrt(n)   # Bonferroni, 6 pairs
        pairs['%d-%d' % (j, i)] = [float(d.mean()), float(t.statistic), float(t.pvalue), float(ci.low), float(ci.high), float(d.mean() - tb), float(d.mean() + tb)]
F = float(sm['F'].iloc[0])
out['repeated'] = dict(values=Y.T.tolist(), F=F, F_pingouin=float(aov['F'].iloc[0]), pUncorrected=float(sm['PR(>F)'].iloc[0]),
    gg=float(aov['eps'].iloc[0]), pGG=float(aov['p_GG_corr'].iloc[0]), hf=float(hf),
    pHF=float(st.f.sf(F, hf * (k - 1), hf * (k - 1) * (n - 1))), mauchlyW=float(sph.W), mauchlyP=float(sph.pval), pairs=pairs)
print(json.dumps(out))

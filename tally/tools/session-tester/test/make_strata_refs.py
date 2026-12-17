# Job N (12 November 2026): references for test/fixtures/strata-cases.json, written without the tester's code.
# SciPy 1.18.1, statsmodels 0.15.0, NumPy, pandas. Run from tally/ after make-strata-fixtures.mjs:
#   python3 -I tools/session-tester/test/make_strata_refs.py
# The generalised CMH statistics are written here from the matrix formulas of Landis, Heyman and Koch (1978) as the
# SAS PROC FREQ documentation gives them (Kronecker products, full vectors and projection matrices), a route the
# JavaScript does not take; they are tied to SciPy and statsmodels by three identities (below).
import json, os
import numpy as np, pandas as pd, scipy, statsmodels
import scipy.stats as ss
import statsmodels.api as sm, statsmodels.formula.api as smf
from statsmodels.stats.contingency_tables import StratifiedTable, cochrans_q
from statsmodels.duration.survfunc import survdiff

here = os.path.dirname(os.path.abspath(__file__))
cases = json.load(open(os.path.join(here, 'fixtures', 'strata-cases.json')))['cases']
def frame(d): return pd.DataFrame(d['rows'], columns=d['columns'])

def gcmh(tables, kind):
    """tables: list of r x c arrays. kind 'general' or 'meanscore' (modified ridit scores)."""
    r = tables[0].shape[0]; G = 0; V = 0
    for t in tables:
        t = np.asarray(t, float); N = t.sum()
        if N < 2: continue
        c = t.shape[1]; pr = t.sum(1) / N; pc = t.sum(0) / N
        Vr = np.diag(pr) - np.outer(pr, pr); Vc = np.diag(pc) - np.outer(pc, pc)
        Vh = N * N / (N - 1) * np.kron(Vr, Vc)
        n = t.reshape(-1); m = N * np.kron(pr, pc)
        Ar = np.hstack([np.eye(r - 1), np.zeros((r - 1, 1))])
        if kind == 'general':
            B = np.kron(Ar, np.hstack([np.eye(c - 1), np.zeros((c - 1, 1))]))
        else:
            nc = t.sum(0); a = (np.cumsum(nc) - nc + (nc + 1) / 2) / (N + 1)
            B = np.kron(Ar, a.reshape(1, -1))
        G = G + B @ (n - m); V = V + B @ Vh @ B.T
    Q = float(G @ np.linalg.solve(V, G)); df = len(G)
    return Q, df, float(ss.chi2.sf(Q, df))

def strata_key(df, cols): return df[cols].astype(str).agg(' | '.join, axis=1) if cols else pd.Series(['all'] * len(df))

def holder_values(df, summary, sex_within):
    f = np.median if summary == 'median' else np.mean
    val = (df['value'] == 'yes').astype(float) if summary == 'share' else df['value'].astype(float)
    df = df.assign(v=val)
    if sex_within:
        g = df.groupby(['holder', 'sex'])['v'].apply(lambda s: f(s.to_numpy())).groupby('holder').mean()
    else:
        g = df.groupby('holder')['v'].apply(lambda s: f(s.to_numpy()))
    first = df.groupby('holder').first()
    return first.assign(value=g)

out = {}
for c in cases:
    d, sides, ch = c['dataset'], c['sides'], c['choice']; test = ch['id']; df = frame(d); cols = [b['col'] for b in ch['blocks']]; r = {}
    if test in ('vanelteren', 'vanelteren3'):
        u = holder_values(df, ch['summary'], ch['sexWithin']) if ch['summary'] else df
        u = u.assign(k=strata_key(u, cols).to_numpy())
        tabs = [pd.crosstab(pd.Categorical(g['side'], categories=sides), g['value'].astype(float), dropna=False).to_numpy() for _, g in u.groupby('k')]
        r['Q'], r['df'], r['p'] = gcmh(tabs, 'meanscore')
        # identity: one stratum, the mean-score statistic is the tie-corrected Kruskal-Wallis H (SciPy)
        tab1 = pd.crosstab(pd.Categorical(u['side'], categories=sides), u['value'].astype(float)).to_numpy()
        r['one_stratum'] = gcmh([tab1], 'meanscore')[0]; r['kruskal'] = float(ss.kruskal(*[u.loc[u.side == s, 'value'].astype(float) for s in sides]).statistic)
    elif test in ('cmh', 'gcmh'):
        df = df.assign(k=strata_key(df, cols).to_numpy())
        order = [sides[1], sides[0]] if test == 'cmh' else sides
        outs = ['yes', 'no'] if test == 'cmh' else sorted(df['value'].unique())
        tabs = [np.array([[int(((g.side == s) & (g.value == o)).sum()) for o in outs] for s in order]) for _, g in df.groupby('k', sort=False)]
        r['Q'], r['df'], r['p'] = gcmh(tabs, 'general')
        tab1 = np.array([[int(((df.side == s) & (df.value == o)).sum()) for o in outs] for s in order])
        r['one_stratum'] = gcmh([tab1], 'general')[0]; N = tab1.sum()
        r['pearson_scaled'] = float(ss.chi2_contingency(tab1, correction=False)[0] * (N - 1) / N)
        if test == 'cmh':
            st = StratifiedTable([t.astype(float) for t in tabs if t.sum() >= 2]); tn = st.test_null_odds(correction=False)
            r['sm_chi2'] = float(tn.statistic); r['sm_p'] = float(tn.pvalue); r['or'] = float(st.oddsratio_pooled); r['ci'] = [float(x) for x in st.oddsratio_pooled_confint()]
    elif test == 'stratlogrank':
        k = strata_key(df, cols)
        stat, p = survdiff(df['time'].astype(float).to_numpy(), df['event'].astype(int).to_numpy(), df['side'].to_numpy(), strata=k.to_numpy())
        r['chi2'] = float(stat); r['p'] = float(p)
    elif test == 'nbreg':
        X = pd.get_dummies(df[cols].astype(str), drop_first=True).astype(float) if cols else pd.DataFrame(index=df.index)
        Z = sm.add_constant(X, has_constant='add'); S = pd.get_dummies(pd.Categorical(df['side'], categories=sides), drop_first=True).astype(float); S.index = df.index
        Xf = pd.concat([Z, S], axis=1); y = df['value'].astype(float); e = df['exposure'].astype(float)
        def fit(M):
            f0 = sm.NegativeBinomial(y, M, exposure=e).fit(disp=0, maxiter=2000, method='bfgs')
            return sm.NegativeBinomial(y, M, exposure=e).fit(start_params=f0.params, disp=0, method='newton', maxiter=200)
        ff, fr = fit(Xf), fit(Z)
        r['lr'] = float(2 * (ff.llf - fr.llf)); r['p'] = float(ss.chi2.sf(r['lr'], len(sides) - 1)); r['alpha'] = float(ff.params['alpha'])
        ci = ff.conf_int()
        r['rr'] = [float(np.exp(ff.params[s])) for s in sides[1:]]; r['ci'] = [[float(np.exp(ci.loc[s, 0])), float(np.exp(ci.loc[s, 1]))] for s in sides[1:]]
    elif test in ('pairedt', 'wilcoxon'):
        f = np.median if ch['summary'] == 'median' else np.mean
        conv = (lambda s: (s == 'yes').astype(float)) if ch['summary'] == 'share' else (lambda s: s.astype(float))
        g = df.groupby('holder').agg(**{s: (s, lambda v, conv=conv: f(conv(v).to_numpy())) for s in sides})
        x, yv = g[sides[1]].to_numpy(), g[sides[0]].to_numpy(); r['holders'] = len(g)
        if test == 'pairedt':
            t = ss.ttest_rel(x, yv); ci = t.confidence_interval(0.95)
            r.update({'mean difference': float(np.mean(x - yv)), 'ci': [ci.low, ci.high], 't': float(t.statistic), 'df': float(t.df), 'p': float(t.pvalue)})
        else:
            dd = x - yv; dd = dd[dd != 0]; rk = ss.rankdata(np.abs(dd))
            r.update({'W+': float(rk[dd > 0].sum()), 'p': float(ss.wilcoxon(x, yv, method='exact').pvalue)})
    elif test == 'crossover3':
        long = [{'id': i, 'period': p + 1, 'cond': s, 'y': float(row[s])} for i, row in df.iterrows() for p, s in enumerate(row['order'].split(', '))]
        L = pd.DataFrame(long)
        full = smf.ols('y ~ C(id) + C(period) + C(cond)', L).fit(); red = smf.ols('y ~ C(id) + C(period)', L).fit()
        a = sm.stats.anova_lm(red, full); r['F'] = float(a['F'][1]); r['df'] = [float(a['df_diff'][1]), float(full.df_resid)]; r['p'] = float(a['Pr(>F)'][1])
        a2 = sm.stats.anova_lm(full, typ=2); r['F_typ2'] = float(a2.loc['C(cond)', 'F'])
    elif test == 'friedman':
        t = ss.friedmanchisquare(*[df[s].astype(float) for s in sides]); r['chi2'] = float(t.statistic); r['p'] = float(t.pvalue)
    elif test == 'cochranq':
        t = cochrans_q((df[sides] == 'yes').astype(int).to_numpy()); r['Q'] = float(t.statistic); r['p'] = float(t.pvalue)
    out[c['name']] = r

json.dump({'made_by': 'test/make_strata_refs.py', 'scipy': scipy.__version__, 'statsmodels': statsmodels.__version__, 'cases': out},
          open(os.path.join(here, 'fixtures', 'strata-refs.json'), 'w'), indent=1)
print('wrote', len(out), 'references')

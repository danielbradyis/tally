"""Reference values for the session tester's analysis of made-up data (plan step 5, 11 November 2026).
Reads test/fixtures/analyse-cases.json and samples.json (from make-fixtures.mjs) and writes test/fixtures/refs.json,
computed independently with SciPy and statsmodels (pandas for the holder means). Run from tally/:
    python3 -I tools/session-tester/test/make_refs.py
Never shipped; the page does not use it."""
import json, math, sys, pathlib
import numpy as np, pandas as pd, scipy, scipy.stats as ss, statsmodels, statsmodels.api as sm
import statsmodels.formula.api as smf
from statsmodels.stats.oneway import anova_oneway
from statsmodels.stats.contingency_tables import mcnemar
here = pathlib.Path(__file__).resolve().parent / 'fixtures'
cases = json.loads((here / 'analyse-cases.json').read_text())['cases']
samples = json.loads((here / 'samples.json').read_text())['samples']

def frame(d):
    return pd.DataFrame(d['rows'], columns=d['columns'])

def units(df, sides, ch):
    y = 'end' if ch['start'] else 'value'
    df = df.copy()
    if ch['summary'] == 'share': df[y] = (df[y] == 'yes').astype(float)
    cols = [b['col'] for b in ch.get('blocks', [])]
    if ch['summary']:
        agg = {'mean': 'mean', 'share': 'mean', 'median': 'median'}[ch['summary']]
        if ch.get('sexWithin'):
            # C32 inside C38: one value for each sex in the holder, then the plain mean of the two
            vals = [y] + (['start'] if ch['start'] else [])
            per_sex = df.groupby(['side', 'holder', 'sex'], sort=False)[vals].agg(agg).reset_index()
            assert (per_sex.groupby('holder')['sex'].nunique() == 2).all()
            out = per_sex.groupby(['side', 'holder'], sort=False)[vals].mean().reset_index().rename(columns={y: 'y', 'start': 'x'})
        else:
            g = df.groupby(['side', 'holder'], sort=False)
            out = g[y].agg(agg).rename('y').reset_index()
            if ch['start']: out['x'] = g['start'].mean().values
        for c in cols:   # a block is one level for a whole holder
            lv = df.groupby('holder', sort=False)[c].agg(['nunique', 'first'])
            assert (lv['nunique'] == 1).all()
            out[c] = out['holder'].map(lv['first'])
        df = out
    else:
        df = df.rename(columns={y: 'y'})
        if ch['start']: df = df.rename(columns={'start': 'x'})
    return df

def ref(c):
    d, sides, ch, test = c['dataset'], c['sides'], c['choice'], c['choice']['id']
    df = frame(d); r = {}
    if test in ('pairedt', 'wilcoxon', 'mcnemar'):
        x, y = df[sides[1]].to_numpy(), df[sides[0]].to_numpy()
        if test == 'pairedt':
            t = ss.ttest_rel(x, y); ci = t.confidence_interval(0.95)
            return {'mean difference': float(np.mean(x - y)), 'ci': [ci.low, ci.high], 't': t.statistic, 'df': t.df, 'p': t.pvalue}
        if test == 'wilcoxon':
            w = ss.wilcoxon(x.astype(float), y.astype(float), zero_method='wilcox', correction=True, method='approx')
            dd = x - y; dd = dd[dd != 0]; rk = ss.rankdata(np.abs(dd))
            return {'W+': float(rk[dd > 0].sum()), 'p': w.pvalue}
        t = [[int(((x == 'yes') & (y == 'yes')).sum()), int(((x == 'yes') & (y == 'no')).sum())], [int(((x == 'no') & (y == 'yes')).sum()), int(((x == 'no') & (y == 'no')).sum())]]
        return {'table': t, 'p': mcnemar(np.array(t), exact=True).pvalue}
    if test in ('fisher', 'chisq'):
        if test == 'fisher':
            t = [[int(((df.side == s) & (df.value == o)).sum()) for o in ('yes', 'no')] for s in (sides[1], sides[0])]
            res = ss.fisher_exact(t); orr = ss.contingency.odds_ratio(t, kind='conditional'); ci = orr.confidence_interval(0.95)
            return {'table': t, 'odds ratio': orr.statistic, 'ci': [ci.low, ci.high], 'p': res.pvalue}
        outs = sorted(df.value.unique())
        t = [[int(((df.side == s) & (df.value == o)).sum()) for o in outs] for s in sides]
        res = ss.chi2_contingency(t, correction=False)
        return {'table': t, 'chi2': res.statistic, 'df': res.dof, 'p': res.pvalue}
    if test == 'kaplanmeier':
        a, b = (df[df.side == s] for s in sides)
        res = ss.logrank(ss.CensoredData(uncensored=a.time[a.event == 1].to_numpy(), right=a.time[a.event == 0].to_numpy()),
                         ss.CensoredData(uncensored=b.time[b.event == 1].to_numpy(), right=b.time[b.event == 0].to_numpy()))
        return {'chi2': float(res.statistic) ** 2, 'p': res.pvalue}
    u = units(df, sides, ch)
    ys = [u[u.side == s]['y'].to_numpy(float) for s in sides]
    r['n'] = [len(v) for v in ys]; r['means'] = [float(np.mean(v)) for v in ys]
    if test == 'additive':
        # C32: ordinary least squares on the sides, each block as a category and the start value; no interaction
        u = u.assign(g=pd.Categorical(u.side, categories=sides))
        used = [c for c in [b['col'] for b in ch['blocks']] if u[c].nunique() > 1]
        f = 'y ~ C(g)' + ''.join(' + C(Q("%s"))' % c for c in used) + (' + x' if ch['start'] else '')
        fit = smf.ols(f, data=u).fit(); a = sm.stats.anova_lm(fit, typ=2)
        r.update({'formula': f, 'F': a.loc['C(g)', 'F'], 'dfs': [a.loc['C(g)', 'df'], fit.df_resid], 'p': a.loc['C(g)', 'PR(>F)'], 'df': fit.df_resid})
        names = ['C(g)[T.%s]' % s for s in sides[1:]]
        r['diffs'] = [fit.params[n] for n in names]
        if len(sides) == 2:
            ci = fit.conf_int().loc[names[0]]; r.update({'ci': [ci[0], ci[1]], 't': fit.tvalues[names[0]], 'p_t': fit.pvalues[names[0]]})
        if ch['start']: r['slope'] = fit.params['x']
        r['allowed'] = {c: float(fit.params[[n for n in fit.params.index if n.startswith('C(Q("%s"))' % c)][0]]) for c in used if u[c].nunique() == 2}
        return r
    if test == 'ancova':
        u = u.assign(g=pd.Categorical(u.side, categories=sides))
        fit = smf.ols('y ~ C(g) + x', data=u).fit()
        if len(sides) == 2:
            name = 'C(g)[T.%s]' % sides[1]; ci = fit.conf_int().loc[name]
            r.update({'diff': fit.params[name], 'ci': [ci[0], ci[1]], 't': fit.tvalues[name], 'df': fit.df_resid, 'p': fit.pvalues[name], 'slope': fit.params['x']})
        else:
            a = sm.stats.anova_lm(fit, typ=2)
            r.update({'F': a.loc['C(g)', 'F'], 'df': [a.loc['C(g)', 'df'], fit.df_resid], 'p': a.loc['C(g)', 'PR(>F)'], 'slope': fit.params['x']})
        return r
    if test == 'welch':
        t = ss.ttest_ind(ys[1], ys[0], equal_var=False); ci = t.confidence_interval(0.95)
        r.update({'diff': float(np.mean(ys[1]) - np.mean(ys[0])), 'ci': [ci.low, ci.high], 't': t.statistic, 'df': t.df, 'p': t.pvalue}); return r
    if test == 'mannwhitney':
        n1, n2 = len(ys[1]), len(ys[0]); U = ss.mannwhitneyu(ys[1], ys[0]).statistic
        r['U'] = float(U)
        if math.comb(n1 + n2, n1) <= 200000:  # Tally: every relabelling, two-sided as |U - mu| >= |U_obs - mu|
            mu = n1 * n2 / 2
            stat = lambda a, b: abs(ss.mannwhitneyu(a, b).statistic - mu)
            r['p'] = ss.permutation_test((ys[1], ys[0]), stat, permutation_type='independent', n_resamples=np.inf, alternative='greater').pvalue
        else:
            r['p'] = ss.mannwhitneyu(ys[1], ys[0], use_continuity=True, method='asymptotic').pvalue
        return r
    if test == 'welchanova':
        a = anova_oneway(ys, use_var='unequal'); r.update({'F': a.statistic, 'df': [a.df_num, a.df_denom], 'p': a.pvalue}); return r
    if test == 'kruskal':
        k = ss.kruskal(*ys); r.update({'H': k.statistic, 'p': k.pvalue}); return r
    if test == 'twoway':
        f2 = c['f2']; u = df.rename(columns={'value': 'y'})
        if ch['summary']: u = u.groupby(['side', 'holder', f2], sort=False)['y'].mean().reset_index()
        fit = smf.ols('y ~ C(side, Sum) * C(%s, Sum)' % f2, data=u).fit(); a = sm.stats.anova_lm(fit, typ=3)
        rows = ['C(side, Sum)', 'C(%s, Sum)' % f2, 'C(side, Sum):C(%s, Sum)' % f2]
        r.update({'A': [a.loc[rows[0], 'F'], a.loc[rows[0], 'PR(>F)']], 'B': [a.loc[rows[1], 'F'], a.loc[rows[1], 'PR(>F)']], 'AB': [a.loc[rows[2], 'F'], a.loc[rows[2], 'PR(>F)']], 'df_resid': fit.df_resid}); return r
    raise SystemExit('no reference for ' + test)

def sample_ref(s):
    v = np.array(s['values'], float); sp = s['spec']
    if s['name'] == 'normal': ks = ss.kstest(v, ss.norm(sp['typical'], sp['sd']).cdf); return {'ks_p': ks.pvalue, 'mean': v.mean(), 'sd': v.std(ddof=1)}
    if s['name'] == 'time': ks = ss.kstest(v, ss.expon(scale=sp['typical'] / math.log(2)).cdf); return {'ks_p': ks.pvalue, 'median': float(np.median(v))}
    m, var = sp['typical'], sp['sd'] ** 2
    dist = ss.poisson(m) if var <= m else ss.nbinom(m * m / (var - m), m / var)
    k = np.arange(0, int(v.max()) + 1); obs = np.array([(v == i).sum() for i in k], float); exp = dist.pmf(k) * len(v)
    # pool the tail so every expected count is at least 5
    o2, e2, oa, ea = [], [], 0.0, 0.0
    for o, e in zip(obs, exp):
        oa += o; ea += e
        if ea >= 5: o2.append(oa); e2.append(ea); oa = ea = 0.0
    o2[-1] += oa + (len(v) - obs.sum()); e2[-1] += ea + (len(v) - exp.sum())
    chi = ss.chisquare(o2, e2, ddof=0)
    return {'chi2_p': chi.pvalue, 'mean': v.mean(), 'sd': v.std(ddof=1)}

out = {'made_by': 'test/make_refs.py', 'versions': {'python': sys.version.split()[0], 'scipy': scipy.__version__, 'statsmodels': statsmodels.__version__, 'numpy': np.__version__, 'pandas': pd.__version__},
       'cases': {c['name']: ref(c) for c in cases}, 'samples': {s['name']: sample_ref(s) for s in samples}}
def clean(o):
    if isinstance(o, dict): return {k: clean(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)): return [clean(v) for v in o]
    if isinstance(o, (np.floating, np.integer)): return o.item()
    return o
(here / 'refs.json').write_text(json.dumps(clean(out), indent=1))
print('wrote refs for', len(cases), 'cases and', len(samples), 'samples', out['versions'])

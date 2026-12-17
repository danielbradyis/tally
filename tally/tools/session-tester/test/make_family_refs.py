"""Reference values for the follow-up comparisons with three or more sides and for several main results (audit items 4
and 5, 11 November 2026). Reads test/fixtures/family-cases.json (from make-family-fixtures.mjs) and writes
test/fixtures/family-refs.json, computed independently with SciPy and statsmodels. Run from tally/:
    python3 -I tools/session-tester/test/make_family_refs.py
Each against the control: scipy.stats.ttest_ind(equal_var=False) and statsmodels multipletests(method='holm').
Every pair, numbers: Games-Howell from its formula with scipy.stats.studentized_range (SciPy and statsmodels have no
Games-Howell function). Ranks: scipy mannwhitneyu, exact by permutation where small, as make_refs.py. Yes or no:
scipy fisher_exact. Categories: chi2_contingency without correction. Times: scipy logrank. Model contrasts:
statsmodels OLS t_test. Dunnett (scipy.stats.dunnett) is computed as a cross-check only: the tester does not use it.
Never shipped; the page does not use it."""
import json, math, sys, pathlib
import numpy as np, pandas as pd, scipy, scipy.stats as ss, statsmodels
import statsmodels.formula.api as smf
from statsmodels.stats.multitest import multipletests
here = pathlib.Path(__file__).resolve().parent / 'fixtures'
cases = json.loads((here / 'family-cases.json').read_text())['cases']

def holm(p): return list(multipletests(p, method='holm')[1])

def mw_p(a, b):
    n1, n2 = len(a), len(b)
    if math.comb(n1 + n2, n1) <= 200000:
        # two-sided: twice the smaller one-sided P, capped at 1 (R wilcox.test 4.5 on, SciPy permutation_test; QUESTIONS.md 18 November 2026)
        stat = lambda x, y: ss.mannwhitneyu(x, y).statistic
        return ss.permutation_test((a, b), stat, permutation_type='independent', n_resamples=np.inf, alternative='two-sided').pvalue
    return ss.mannwhitneyu(a, b, use_continuity=True, method='asymptotic').pvalue

def games_howell(ys):
    k = len(ys); out = []
    for i in range(k):
        for j in range(i + 1, k):
            a, b = ys[i], ys[j]; va, vb = np.var(a, ddof=1) / len(a), np.var(b, ddof=1) / len(b)
            se = math.sqrt(va + vb); df = (va + vb) ** 2 / (va ** 2 / (len(a) - 1) + vb ** 2 / (len(b) - 1))
            d = float(np.mean(b) - np.mean(a)); q = abs(d) / (se / math.sqrt(2))
            crit = ss.studentized_range.ppf(0.95, k, df) / math.sqrt(2)
            out.append({'i': i, 'j': j, 'diff': d, 'ci': [d - crit * se, d + crit * se], 'p': float(ss.studentized_range.sf(q, k, df))})
    return out

def pairs_of(k, follow): return [(i, j) for i in range(k) for j in range(i + 1, k) if follow == 'pairs' or i == 0]

def units(df, ch, y):
    if not ch.get('summary'): return df.rename(columns={y: 'y', 'start': 'x'})
    d = df.copy()
    if ch['summary'] == 'share': d[y] = (d[y] == 'yes').astype(float)
    agg = {'mean': 'mean', 'share': 'mean', 'median': 'median'}[ch['summary']]
    g = d.groupby(['side', 'holder'], sort=False); u = g[y].agg(agg).rename('y').reset_index()
    if 'start' in d.columns and ch.get('start'): u['x'] = g['start'].mean().values
    return u

def follow_ref(df, sides, ch, y='value'):
    k, fol, test = len(sides), ch['follow'], ch['id']; prs = pairs_of(k, fol)
    if test == 'chisq':
        outs = sorted(df[y].unique()); binary = set(outs) <= {'yes', 'no'}
        ps = []
        for i, j in prs:
            if binary:
                t = [[int(((df.side == sides[s]) & (df[y] == o)).sum()) for o in ('yes', 'no')] for s in (j, i)]; ps.append(ss.fisher_exact(t).pvalue)
            else:
                t = [[int(((df.side == sides[s]) & (df[y] == o)).sum()) for o in outs] for s in (j, i)]; ps.append(ss.chi2_contingency(t, correction=False).pvalue)
        return {'p': ps, 'adj': holm(ps)}
    if test == 'kaplanmeier':
        cd = lambda s: ss.CensoredData(uncensored=df.time[(df.side == s) & (df.event == 1)].to_numpy(), right=df.time[(df.side == s) & (df.event == 0)].to_numpy())
        ps = [ss.logrank(cd(sides[i]), cd(sides[j])).pvalue for i, j in prs]
        return {'p': ps, 'adj': holm(ps)}
    u = units(df, ch, 'end' if ch.get('start') else y)
    ys = [u[u.side == s]['y'].to_numpy(float) for s in sides]
    if test in ('additive', 'ancova'):
        u = u.assign(g=pd.Categorical(u.side, categories=sides))
        cols = [b['col'] for b in ch.get('blocks') or [] if b['col'] in u.columns and u[b['col']].nunique() > 1]
        if ch.get('summary') and cols:
            for c in cols: u[c] = u['holder'].map(df.groupby('holder')[c].first())
        f = 'y ~ C(g)' + ''.join(' + C(Q("%s"))' % c for c in cols) + (' + x' if ch.get('start') else '')
        fit = smf.ols(f, data=u).fit(); names = list(fit.params.index); ps, ds = [], []
        for i, j in prs:
            L = np.zeros(len(names)); L[names.index('C(g)[T.%s]' % sides[j])] = 1
            if i: L[names.index('C(g)[T.%s]' % sides[i])] = -1
            t = fit.t_test(L); ps.append(float(t.pvalue)); ds.append(float(t.effect[0]))
        return {'p': ps, 'adj': holm(ps), 'diff': ds}
    if test == 'welchanova' and fol == 'pairs':
        gh = games_howell(ys); return {'p': [g['p'] for g in gh], 'adj': [g['p'] for g in gh], 'diff': [g['diff'] for g in gh], 'ci': [g['ci'] for g in gh]}
    if test == 'welchanova':
        ts = [ss.ttest_ind(ys[j], ys[i], equal_var=False) for i, j in prs]; ps = [t.pvalue for t in ts]
        r = {'p': ps, 'adj': holm(ps), 'diff': [float(np.mean(ys[j]) - np.mean(ys[i])) for i, j in prs], 'ci': [[t.confidence_interval(0.95).low, t.confidence_interval(0.95).high] for t in ts]}
        # cross-check only: Dunnett's many-to-one test (pooled variance); the tester does not use it
        r['dunnett_p'] = list(ss.dunnett(*ys[1:], control=ys[0], random_state=1).pvalue)
        return r
    if test == 'kruskal':
        ps = [mw_p(ys[j], ys[i]) for i, j in prs]; return {'p': ps, 'adj': holm(ps)}
    raise SystemExit('no follow-up reference for ' + test)

def ref(c):
    df = pd.DataFrame(c['dataset']['rows'], columns=c['dataset']['columns']); sides = c['sides']
    if c['type'] == 'follow': return follow_ref(df, sides, c['choice'])
    # several results: each result by its own test, then the family rule
    out = {'each': []}
    for it in c['items']:
        res = c['dataset']['results'][it['j']]; cols = res['columns']; ch = it['choice']
        v = df.rename(columns={b: a for a, b in cols.items()}); test = ch['id']
        if test == 'welch':
            u = units(v, ch, 'value'); ys = [u[u.side == s]['y'].to_numpy(float) for s in sides]; p = ss.ttest_ind(ys[1], ys[0], equal_var=False).pvalue
        elif test == 'mannwhitney':
            u = units(v, ch, 'value'); ys = [u[u.side == s]['y'].to_numpy(float) for s in sides]; p = mw_p(ys[1], ys[0])
        elif test == 'fisher':
            t = [[int(((v.side == s) & (v.value == o)).sum()) for o in ('yes', 'no')] for s in (sides[1], sides[0])]; p = ss.fisher_exact(t).pvalue
        elif test == 'pairedt':
            p = ss.ttest_rel(v[sides[1]].to_numpy(float), v[sides[0]].to_numpy(float)).pvalue
        elif test == 'mcnemar':
            from statsmodels.stats.contingency_tables import mcnemar
            x, y = v[sides[1]], v[sides[0]]
            tb = [[int(((x == 'yes') & (y == 'yes')).sum()), int(((x == 'yes') & (y == 'no')).sum())], [int(((x == 'no') & (y == 'yes')).sum()), int(((x == 'no') & (y == 'no')).sum())]]
            p = mcnemar(np.array(tb), exact=True).pvalue
        elif test == 'xover':
            # job J: the crossover with the period as a term, by OLS y ~ subject + period + treatment (statsmodels)
            rows = []
            for _, q in v.iterrows():
                for sd_ in (sides[0], sides[1]): rows.append({'id': q['id'], 'period': 1 if sd_ == q['first'] else 2, 'treat': int(sd_ == sides[1]), 'y': float(q[sd_])})
            p = smf.ols('y ~ C(id) + C(period) + treat', data=pd.DataFrame(rows)).fit().pvalues['treat']
        elif test == 'mainlandgart':
            # job J: Mainland-Gart, Fisher's exact test on the changed answers by order (SciPy)
            b_, a_ = sides[1], sides[0]; bf, af = v[v['first'] == b_], v[v['first'] == a_]
            tb = [[int(((bf[b_] == 'yes') & (bf[a_] == 'no')).sum()), int(((bf[b_] == 'no') & (bf[a_] == 'yes')).sum())], [int(((af[a_] == 'yes') & (af[b_] == 'no')).sum()), int(((af[a_] == 'no') & (af[b_] == 'yes')).sum())]]
            p = 1.0 if min(sum(tb[0]), sum(tb[1]), tb[0][0] + tb[1][0], tb[0][1] + tb[1][1]) == 0 else ss.fisher_exact(tb).pvalue
        elif test == 'ancova':
            u = units(v, ch, 'end').assign(g=lambda x: pd.Categorical(x.side, categories=sides)); fit = smf.ols('y ~ C(g) + x', data=u).fit(); p = fit.pvalues['C(g)[T.%s]' % sides[1]]
        else: raise SystemExit('no reference for ' + test)
        out['each'].append({'role': it['role'], 'p': float(p)})
    mains = [e['p'] for e in out['each'] if e['role'] == 'main']; secs = [e['p'] for e in out['each'] if e['role'] != 'main']
    out['adj'] = holm(mains); out['decision'] = max(mains) if c['rule'] == 'all' else min(out['adj'])
    out['secondary_adj'] = holm(secs) if secs else []
    return out

res = {'made_by': 'test/make_family_refs.py', 'versions': {'python': sys.version.split()[0], 'scipy': scipy.__version__, 'statsmodels': statsmodels.__version__, 'numpy': np.__version__, 'pandas': pd.__version__},
       'cases': {c['name']: ref(c) for c in cases}}
def clean(o):
    if isinstance(o, dict): return {k: clean(v) for k, v in o.items()}
    if isinstance(o, (list, tuple, np.ndarray)): return [clean(v) for v in o]
    if isinstance(o, (np.floating, np.integer)): return o.item()
    return o
(here / 'family-refs.json').write_text(json.dumps(clean(res), indent=1))
print('wrote family refs for', len(cases), 'cases', res['versions'])

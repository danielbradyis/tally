"""References for job L (12 November 2026): analyse.js additive (strains, covariates), twowayGeneral (L levels, the
start value), secondLevels (Holm) and twowayBySexStart. Run from tally/:
  python3 -I tools/session-tester/test/make_l_refs.py
Each case of fixtures/l-cases.json is recomputed by routes that are not Tally's code: pandas for the holder means,
statsmodels OLS with formulas (Treatment coding for the additive model; Sum coding and anova_lm typ 3 for the two-way
F tests), statsmodels t_test on a cell-means OLS for every contrast, statsmodels multipletests for Holm, SciPy's t
for the Satterthwaite p values. Never shipped; the page does not use it."""
import json, math, pathlib
import numpy as np, pandas as pd, scipy, scipy.stats as ss, statsmodels
import statsmodels.formula.api as smf
from statsmodels.stats.anova import anova_lm
from statsmodels.stats.multitest import multipletests
here = pathlib.Path(__file__).parent
cases = json.loads((here / 'fixtures' / 'l-cases.json').read_text())
out = {'tool': f'SciPy {scipy.__version__}, statsmodels {statsmodels.__version__}, NumPy {np.__version__}, pandas {pd.__version__}', 'cases': {}}

def frame(c):
    df = pd.DataFrame(c['rows'], columns=c['columns'])
    df.columns = [x.replace(' ', '_') for x in df.columns]
    y = 'end' if 'end' in df.columns else 'value'
    if 'holder' in df.columns:
        agg = {y: 'mean'}
        if 'start' in df.columns: agg['start'] = 'mean'
        if 'age' in df.columns: agg['age'] = 'mean'
        for k in ('side', 'sex', 'strain', 'second'):
            if k in df.columns: agg[k] = 'first'
        df = df.groupby('holder', sort=False).agg(agg).reset_index()
    return df.rename(columns={y: 'y'})

for name, c in cases.items():
    df, f = frame(c), c['facts']
    r = {}
    two = c['f2'] in df.columns and (f.get('sexQ') == 'yes' or (f.get('lines') or {}).get('q') == 'yes' or f.get('second') == 'yes')
    if not two:
        terms = ['C(side)']
        if 'sex' in df.columns: terms.append('C(sex)')
        if 'strain' in df.columns: terms.append('C(strain)')
        if 'start' in df.columns: terms.append('start')
        base = len(df) - (1 + sum(df[t[2:-1]].nunique() - 1 for t in terms if t.startswith('C(')) + ('start' in df.columns))
        r['dropped'] = 'age' in df.columns and base - 1 < 5
        if 'age' in df.columns and not r['dropped']:
            df['age_c'] = df.age - df.age.mean(); terms.append('age_c')
        fit = smf.ols('y ~ ' + ' + '.join(terms), data=df).fit()
        k = [p for p in fit.params.index if p.startswith('C(side)')][0]
        ci = fit.conf_int().loc[k]
        r.update(diff=fit.params[k], se=fit.bse[k], t=fit.tvalues[k], p=fit.pvalues[k], df=fit.df_resid, ci=[ci[0], ci[1]])
        if 'age_c' in fit.params: r['age'] = fit.params['age_c']
        if 'start' in fit.params: r['slope'] = fit.params['start']
    elif c['flags'].get('sexSpread'):
        per = []
        for s in sorted(df.sex.unique()):
            g = smf.ols('y ~ C(side) + start', data=df[df.sex == s]).fit(); k = 'C(side)[T.side B]'
            per.append((g.params[k], g.bse[k], g.df_resid))
        def comb(w0, w1):
            v0, v1 = (w0 * per[0][1]) ** 2, (w1 * per[1][1]) ** 2
            est, se = w0 * per[0][0] + w1 * per[1][0], math.sqrt(v0 + v1)
            d = (v0 + v1) ** 2 / (v0 * v0 / per[0][2] + v1 * v1 / per[1][2])
            return {'est': est, 'se': se, 'df': d, 'p': 2 * ss.t.sf(abs(est / se), d)}
        r.update(side=comb(0.5, 0.5), inter=comb(1, -1), within=[p[0] for p in per])
    else:
        f2 = c['f2']; df['f2'] = df[f2]
        st = ' + start' if 'start' in df.columns else ''
        a3 = anova_lm(smf.ols('y ~ C(side, Sum) * C(f2, Sum)' + st, data=df).fit(), typ=3)
        r['F'] = {'side': [a3.loc['C(side, Sum)', 'F'], a3.loc['C(side, Sum)', 'PR(>F)']], 'f2': [a3.loc['C(f2, Sum)', 'F'], a3.loc['C(f2, Sum)', 'PR(>F)']], 'inter': [a3.loc['C(side, Sum):C(f2, Sum)', 'F'], a3.loc['C(side, Sum):C(f2, Sum)', 'PR(>F)']]}
        lv, sd = sorted(df.f2.unique()), sorted(df.side.unique()); a, b = len(sd), len(lv)
        df['cell'] = [f'c{sd.index(s)}{lv.index(l)}' for s, l in zip(df.side, df.f2)]
        if st: df['start_c'] = df.start - df.start.mean()
        cm = smf.ols('y ~ 0 + C(cell)' + (' + start_c' if st else ''), data=df).fit()
        names = [f'C(cell)[c{i}{j}]' for i in range(a) for j in range(b)]
        def con(w):
            L = np.zeros(len(cm.params)); idx = list(cm.params.index)
            for i in range(a):
                for j in range(b): L[idx.index(names[i * b + j])] = w(i, j)
            t = cm.t_test(L); ci = t.conf_int()[0]
            return {'est': float(np.squeeze(t.effect)), 'ci': [float(ci[0]), float(ci[1])], 'p': float(np.squeeze(t.pvalue))}
        r['avg'] = con(lambda i, j: (1 if i == 1 else -1) / b)
        r['within'] = [con(lambda i, jj, j=j: (1 if i == 1 else -1) if jj == j else 0) for j in range(b)]
        r['pairs'] = [con(lambda i, jj, j=j, k=k: ((1 if i == 1 else -1) if jj == j else (-1 if i == 1 else 1) if jj == k else 0)) for j in range(b) for k in range(j + 1, b)]
        if st: r['slope'] = cm.params['start_c']
        r['resid_df'] = cm.df_resid
        if c['f2'] == 'second' and b > 2:
            r['level_means'] = [float(sum(cm.params[names[i * b + j]] for i in range(a)) / a) for j in range(b)]
            lp = [con(lambda i, jj, j=j, k=k: (1 / a if jj == j else -1 / a if jj == k else 0)) for j in range(b) for k in range(j + 1, b)]
            holm = multipletests([x['p'] for x in lp], method='holm')[1]
            r['level_pairs'] = [dict(x, holm=float(h)) for x, h in zip(lp, holm)]
    out['cases'][name] = json.loads(json.dumps(r, default=float))
(here / 'fixtures' / 'l-refs.json').write_text(json.dumps(out, indent=1) + '\n')
print('wrote l-refs.json:', ', '.join(out['cases']))

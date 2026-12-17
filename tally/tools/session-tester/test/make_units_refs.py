"""Reference values for the litter, pool and whole-holder cases of the session tester (audit items 2 and 3, 12
November 2026). Reads test/fixtures/units-cases.json (from make-units-fixtures.mjs) and writes
test/fixtures/units-refs.json, computed independently with pandas, SciPy and statsmodels:
  litters and fathers: one value per litter (the mean of each sex, then their plain mean, where both sexes are in a
  litter; the median for counts; the share with a yes), then SciPy's Welch t, Welch's ANOVA by formula, Mann-Whitney,
  or statsmodels OLS end ~ C(side) + start; pools and readings for a whole holder: the test on the rows as they are
  (one row = one unit), statsmodels OLS end ~ C(side) + C(sex) + start for the additive model; Fisher's exact test.
Power: Welch's t on litter means in a NumPy simulation (litter share 0.45), and the false-alarm rate when each pup is
counted as a unit (the error the change removes). Run from tally/:
    python3 -I tools/session-tester/test/make_units_refs.py
Never shipped; the page does not use it."""
import json, math, pathlib
import numpy as np, pandas as pd, scipy, scipy.stats as ss, statsmodels, statsmodels.formula.api as smf
here = pathlib.Path(__file__).resolve().parent / 'fixtures'
cases = json.loads((here / 'units-cases.json').read_text())['cases']

def unit_values(df, ch, y):
    col = ch['unitCol'] or 'holder'
    if ch['summary'] == 'share': df = df.assign(**{y: (df[y] == 'yes').astype(float)})
    agg = {'mean': 'mean', 'share': 'mean', 'median': 'median'}[ch['summary']]
    if ch['sexWithin']: m = df.groupby(['side', col, 'sex'], sort=False)[y].agg(agg).groupby(['side', col], sort=False).mean()
    else: m = df.groupby(['side', col], sort=False)[y].agg(agg)
    return m.reset_index()

def welch_anova(groups):
    k = len(groups); n = np.array([len(g) for g in groups], float); m = np.array([np.mean(g) for g in groups]); v = np.array([np.var(g, ddof=1) for g in groups])
    w = n / v; mw = (w * m).sum() / w.sum(); a = (w * (m - mw) ** 2).sum() / (k - 1); lam = ((1 - w / w.sum()) ** 2 / (n - 1)).sum()
    F = a / (1 + 2 * (k - 2) / (k * k - 1) * lam); df2 = (k * k - 1) / (3 * lam)
    return {'F': F, 'df': [k - 1, df2], 'p': float(ss.f.sf(F, k - 1, df2))}

def ref(c):
    df = pd.DataFrame(c['dataset']['rows'], columns=c['dataset']['columns']); sides = c['sides']; ch = c['choice']
    y = 'end' if ch['start'] else 'value'; r = {}
    if ch['summary']:
        u = unit_values(df, ch, y)
        if ch['start']:
            s = unit_values(df, ch, 'start'); u = u.assign(start=s['start'].to_numpy())
        data = u
    else: data = df
    if ch['id'] == 'welch':
        a, b = (data[data['side'] == s][y].to_numpy(float) for s in sides); t = ss.ttest_ind(b, a, equal_var=False); ci = t.confidence_interval(0.95)
        r = {'n': [len(a), len(b)], 'mean': [a.mean(), b.mean()], 'diff': b.mean() - a.mean(), 'ci': [ci.low, ci.high], 't': t.statistic, 'df': t.df, 'p': t.pvalue}
    elif ch['id'] == 'welchanova':
        r = welch_anova([data[data['side'] == s][y].to_numpy(float) for s in sides]); r['n'] = [int((data['side'] == s).sum()) for s in sides]
    elif ch['id'] == 'mannwhitney':
        # Tally: every relabelling, two-sided as |U - mu| >= |U_obs - mu| (ties count a half); SciPy's permutation test
        a, b = (data[data['side'] == s][y].to_numpy(float) for s in sides); mu = len(a) * len(b) / 2
        stat = lambda x, z: abs(ss.mannwhitneyu(x, z).statistic - mu)
        r = {'n': [len(a), len(b)], 'U': ss.mannwhitneyu(b, a).statistic, 'p': ss.permutation_test((b, a), stat, permutation_type='independent', n_resamples=np.inf, alternative='greater').pvalue}
    elif ch['id'] in ('ancova', 'additive'):
        f = f'{y} ~ C(side)' + ''.join(f' + C(Q("{b["col"]}"))' for b in (ch['blocks'] or [])) + (' + start' if ch['start'] else '')
        fit = smf.ols(f, data=data).fit(); k = [x for x in fit.params.index if x.startswith('C(side)')][0]; ci = fit.conf_int().loc[k]
        r = {'diff': fit.params[k], 'ci': [ci[0], ci[1]], 't': fit.tvalues[k], 'df': fit.df_resid, 'p': fit.pvalues[k], 'formula': f, 'n': [int((data['side'] == s).sum()) for s in sides]}
    elif ch['id'] == 'fisher':
        tab = [[int(((data['side'] == s) & (data[y] == o)).sum()) for o in ('yes', 'no')] for s in (sides[1], sides[0])]
        r = {'table': tab, 'p': ss.fisher_exact(tab).pvalue}
    return r

def litter_sim(d, m, per, icc, runs=20000, seed=20261112):
    g = np.random.default_rng(seed); v = icc + (1 - icc) / per
    a = g.normal(0, math.sqrt(v), (runs, m)); b = g.normal(d, math.sqrt(v), (runs, m))
    p = ss.ttest_ind(b, a, axis=1, equal_var=False).pvalue
    z = ss.ttest_ind(g.normal(0, math.sqrt(v), (runs, m)), a, axis=1, equal_var=False).pvalue
    return {'power': float((p < 0.05).mean()), 'null': float((z < 0.05).mean()), 'runs': runs}
def pups_as_units_null(m, per, icc, runs=20000, seed=20261113):
    # the error: litters on each side, but every pup counted as a unit (Welch's t on the pups)
    g = np.random.default_rng(seed)
    def side(): return (g.normal(0, math.sqrt(icc), (runs, m, 1)) + g.normal(0, math.sqrt(1 - icc), (runs, m, per))).reshape(runs, m * per)
    p = ss.ttest_ind(side(), side(), axis=1, equal_var=False).pvalue
    return {'null': float((p < 0.05).mean()), 'runs': runs}
power = {'litter_6x4_d1.2': litter_sim(1.2, 6, 4, 0.45), 'litter_10x4_d1': litter_sim(1.0, 10, 4, 0.45), 'pups_6x4': pups_as_units_null(6, 4, 0.45), 'pups_6x8': pups_as_units_null(6, 8, 0.45)}
# a pool of m, the SD stated for single subjects and no error of measuring: 6 pools a side, SD 1/sqrt(4)
power['pools_6_sd_half_d1'] = {'power': float(1 - ss.nct.cdf(ss.t.ppf(0.975, 10), 10, 1 / 0.5 * math.sqrt(3)) + ss.nct.cdf(-ss.t.ppf(0.975, 10), 10, 1 / 0.5 * math.sqrt(3))), 'how': "SciPy noncentral t, Student's t at 10 df (Tally runs Welch: close at equal n)"}
out = {'made_by': 'test/make_units_refs.py', 'versions': {'scipy': scipy.__version__, 'statsmodels': statsmodels.__version__, 'pandas': pd.__version__, 'numpy': np.__version__},
       'cases': {c['name']: ref(c) for c in cases}, 'power': power}
(here / 'units-refs.json').write_text(json.dumps(out, indent=1, default=float))
print('wrote', len(out['cases']), 'cases;', json.dumps(power))

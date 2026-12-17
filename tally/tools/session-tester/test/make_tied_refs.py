"""Reference values for the tied-to-one-side cases of the session tester (12 November 2026).
Reads test/fixtures/tied-cases.json (from make-tied-fixtures.mjs) and writes test/fixtures/tied-refs.json, computed
independently with pandas, NumPy, SciPy and statsmodels: the description by side (no test), the two partial cases
that keep a test (the room as the unit: Welch on room means; one shared room: OLS with the room as a term), and
the power of the better set-ups (SciPy's noncentral t for randomised blocks; a NumPy simulation of Welch's t on
place means for several places on each side). Run from tally/:
    python3 -I tools/session-tester/test/make_tied_refs.py
Never shipped; the page does not use it."""
import json, math, sys, pathlib
import numpy as np, pandas as pd, scipy, scipy.stats as ss, statsmodels, statsmodels.formula.api as smf
here = pathlib.Path(__file__).resolve().parent / 'fixtures'
cases = json.loads((here / 'tied-cases.json').read_text())['cases']

def describe(c):
    df = pd.DataFrame(c['dataset']['rows'], columns=c['dataset']['columns']); sides = c['sides']; ch = c['choice']; r = {}
    if 'side' not in df.columns:          # each one has both
        a, b = df[sides[1]], df[sides[0]]
        if not pd.api.types.is_numeric_dtype(a): a, b = (a == 'yes').astype(float), (b == 'yes').astype(float); r['share'] = [b.mean(), a.mean()]; r['diff'] = a.mean() - b.mean()
        else: r['mean'] = [b.mean(), a.mean()]; r['sd'] = [b.std(ddof=1), a.std(ddof=1)]; r['diff'] = (a - b).mean(); r['sd_diff'] = (a - b).std(ddof=1)
        r['n'] = [len(df)]; return r
    g = [df[df['side'] == s] for s in sides]
    if 'time' in df.columns:
        r['n'] = [len(x) for x in g]; r['events'] = [int(x['event'].sum()) for x in g]; r['share'] = [float(x['event'].mean()) for x in g]; r['median'] = [float(np.median(x['time'])) for x in g]; return r
    y = 'end' if ch['start'] else 'value'
    if not pd.api.types.is_numeric_dtype(df[y]) and not ch['summary']:
        outs = sorted(df[y].unique()); r['table'] = [[int((x[y] == o).sum()) for o in outs] for x in g]
        if set(outs) <= {'yes', 'no'}: p = [float((x[y] == 'yes').mean()) for x in g]; r['share'] = p; r['diff'] = [p[i] - p[0] for i in range(1, len(p))]
        else: r['shares'] = {o: [float((x[y] == o).mean()) for x in g] for o in outs}
        return r
    if ch['summary']:
        if ch['summary'] == 'share': df[y] = (df[y] == 'yes').astype(float)
        agg = {'mean': 'mean', 'share': 'mean', 'median': 'median'}[ch['summary']]
        ys = [ss_.groupby('holder', sort=False)[y].agg(agg).to_numpy(float) for ss_ in [df[df['side'] == s] for s in sides]]
    else: ys = [x[y].to_numpy(float) for x in g]
    r['n'] = [len(v) for v in ys]; r['mean'] = [float(np.mean(v)) for v in ys]; r['sd'] = [float(ss.describe(v).variance ** 0.5) for v in ys]
    r['median'] = [float(np.median(v)) for v in ys]; r['range'] = [[float(v.min()), float(v.max())] for v in ys]
    r['diff'] = [r['mean'][i] - r['mean'][0] for i in range(1, len(ys))]
    if ch['start']:
        ch_ = [(x['end'] - x['start']).mean() for x in g]; r['start'] = [float(x['start'].mean()) for x in g]; r['change'] = [float(v) for v in ch_]; r['diff_change'] = [float(ch_[i] - ch_[0]) for i in range(1, len(ch_))]
    return r

def tested(c):
    df = pd.DataFrame(c['dataset']['rows'], columns=c['dataset']['columns']); sides = c['sides']
    if c['name'] == 'unit':
        m = df.groupby(['side', 'room'], sort=False)['value'].mean().reset_index(); a, b = m[m['side'] == sides[1]]['value'], m[m['side'] == sides[0]]['value']
        t = ss.ttest_ind(a, b, equal_var=False); ci = t.confidence_interval(0.95)
        return {'n': [len(b), len(a)], 'diff': float(a.mean() - b.mean()), 'ci': [ci.low, ci.high], 't': t.statistic, 'df': t.df, 'p': t.pvalue}
    fit = smf.ols('value ~ C(side) + C(room)', data=df).fit(); k = [x for x in fit.params.index if x.startswith('C(side)')][0]; ci = fit.conf_int().loc[k]
    # the same estimate from room 1 alone, where both sides are: the rows of room 2 add nothing to it
    one = df[df['room'] == 'room 1']; d1 = one[one['side'] == sides[1]]['value'].mean() - one[one['side'] == sides[0]]['value'].mean()
    return {'diff': fit.params[k], 'ci': [ci[0], ci[1]], 't': fit.tvalues[k], 'df': fit.df_resid, 'p': fit.pvalues[k], 'diff_room1': float(d1), 'formula': 'value ~ C(side) + C(room)'}

def nct_power(delta, df, a=0.05):
    tc = ss.t.ppf(1 - a / 2, df); low = float(ss.nct.cdf(-tc, df, delta)); return float(ss.nct.sf(tc, df, delta)) + (0.0 if math.isnan(low) else low)
def unit_sim(d, m, per, icc, runs=20000, seed=20261112):
    g = np.random.default_rng(seed); v = icc + (1 - icc) / per
    a = g.normal(0, math.sqrt(v), (runs, m)); b = g.normal(d, math.sqrt(v), (runs, m))
    p = ss.ttest_ind(b, a, axis=1, equal_var=False).pvalue; z = ss.ttest_ind(g.normal(0, math.sqrt(v), (runs, m)), a, axis=1, equal_var=False).pvalue
    return {'power': float((p < 0.05).mean()), 'null': float((z < 0.05).mean()), 'runs': runs}
# the better set-ups, in SD units: n a side, a block that takes a tenth of the variation; m places a side of per each
power = {'within': {'d': 0.9, 'n': 20, 'share': 0.1, 'ref': nct_power(0.9 / math.sqrt(0.9) * math.sqrt(10), 37), 'how': 'SciPy noncentral t, residual df 2n - 3, SD within a block'},
         'units': [dict(d=1.0, m=m, per=40 // (2 * m), icc=icc, **unit_sim(1.0, m, 40 // (2 * m), icc)) for m, icc in [(2, 0.05), (4, 0.05), (10, 0.05), (4, 0.2)]]}
def clean(o):
    if isinstance(o, dict): return {k: clean(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)): return [clean(v) for v in o]
    if isinstance(o, (np.floating, np.integer)): return o.item()
    return o
out = {'made_by': 'test/make_tied_refs.py', 'versions': {'python': sys.version.split()[0], 'scipy': scipy.__version__, 'statsmodels': statsmodels.__version__, 'numpy': np.__version__, 'pandas': pd.__version__},
       'cases': {c['name']: (describe(c) if c['choice']['describe'] else tested(c)) for c in cases}, 'power': power}
(here / 'tied-refs.json').write_text(json.dumps(clean(out), indent=1))
print('wrote tied refs for', len(cases), 'cases', out['versions'])

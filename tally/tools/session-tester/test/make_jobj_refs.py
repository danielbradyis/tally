"""Job J (11 November 2026): reference values for logs, repeats at one go, one rate per subject and the crossover
with the period, computed from the made-up datasets with SciPy, statsmodels, pandas and NumPy only (none of Tally's
code). Reads test/fixtures/jobj-cases.json and jobj-power.json; writes jobj-refs.json. Run from tally/:
    python3 -I tools/session-tester/test/make_jobj_refs.py
Never shipped; the page does not use it."""
import json, math, pathlib, re
import numpy as np, pandas as pd, scipy, scipy.stats as ss, statsmodels
import statsmodels.formula.api as smf
from statsmodels.stats.oneway import anova_oneway
here = pathlib.Path(__file__).resolve().parent / 'fixtures'
cases = json.loads((here / 'jobj-cases.json').read_text())['cases']
pw = json.loads((here / 'jobj-power.json').read_text())['power']
out = {'tool': f'SciPy {scipy.__version__}, statsmodels {statsmodels.__version__}, pandas {pd.__version__}, NumPy {np.__version__}', 'cases': {}, 'power': {}}

def collapse(df, ch):
    """Repeats: mean (geometric when log) of the non-blank ones, missing below the minimum."""
    reps = ch.get('reps')
    if not reps: return df
    bases = sorted({m.group(1) for c in df.columns for m in [re.match(r'^(.*) r\d+$', c)] if m})
    for b in bases:
        rc = [c for c in df.columns if re.match('^' + re.escape(b) + r' r\d+$', c)]
        v = df[rc].replace('', np.nan).astype(float)
        agg = np.exp(np.log(v).mean(axis=1)) if ch['log'] else v.mean(axis=1)
        df[b] = agg.where(v.notna().sum(axis=1) >= reps['min'])
        df = df.drop(columns=rc)
    return df

for c in cases:
    ch, sides, d = c['choice'], c['sides'], c['dataset']
    df = collapse(pd.DataFrame(d['rows'], columns=d['columns']), ch)
    lg, r = ch['log'], {}
    f = (lambda v: np.log(v.astype(float))) if lg else (lambda v: v.astype(float))
    if ch['period']:
        b, a = sides[1], sides[0]
        df = df.dropna(subset=[a, b]) if ch['id'] != 'mainlandgart' else df
        if ch['id'] == 'mainlandgart':
            bf, af = df[df['first'] == b], df[df['first'] == a]
            t = [[int(((bf[b] == 'yes') & (bf[a] != 'yes')).sum()), int(((bf[b] != 'yes') & (bf[a] == 'yes')).sum())],
                 [int(((af[a] == 'yes') & (af[b] != 'yes')).sum()), int(((af[a] != 'yes') & (af[b] == 'yes')).sum())]]
            r = {'table': t, 'p': float(ss.fisher_exact(t).pvalue)}
        elif ch['id'] == 'xoverrank':
            pb = (df[df['first'] == b][b].astype(float) - df[df['first'] == b][a].astype(float)).values
            pa = (df[df['first'] == a][a].astype(float) - df[df['first'] == a][b].astype(float)).values
            n1, n2 = len(pb), len(pa)
            U = float(ss.mannwhitneyu(pb, pa).statistic)
            if math.comb(n1 + n2, n1) <= 200000:   # as test/make_refs.py: every relabelling, |U - mu| >= |U_obs - mu|
                mu = n1 * n2 / 2
                p = ss.permutation_test((pb, pa), lambda x, y: abs(ss.mannwhitneyu(x, y).statistic - mu), permutation_type='independent', n_resamples=np.inf, alternative='greater').pvalue
            else: p = ss.mannwhitneyu(pb, pa, use_continuity=True, method='asymptotic').pvalue
            r = {'U': U, 'p': float(p), 'ties': False}
        else:
            # long format: y ~ subject + period + treatment, by OLS (statsmodels)
            rows = []
            for _, q in df.iterrows():
                second = a if q['first'] == b else b
                for s in (a, b): rows.append({'id': q['id'], 'period': 1 if s == q['first'] else 2, 'treat': int(s == b), 'y': float(np.log(float(q[s]))) if lg else float(q[s])})
            L = pd.DataFrame(rows)
            m = smf.ols('y ~ C(id) + C(period) + treat', data=L).fit()
            ci = m.conf_int().loc['treat'].tolist()
            r = {'diff': float(m.params['treat']), 'ci': ci, 't': float(m.tvalues['treat']), 'df': float(m.df_resid), 'p': float(m.pvalues['treat']), 'period': float(m.params['C(period)[T.2]'])}
            if lg: r['ratio'] = math.exp(r['diff']); r['ratio_ci'] = [math.exp(x) for x in ci]
    else:
        if ch['slope']:
            tcols = [x['col'] for x in d['times']]; tt = np.array([float(x['t']) for x in d['times']])
            def sl(q):
                y = np.array([np.nan if q[c] is None or q[c] == '' or (isinstance(q[c], float) and math.isnan(q[c])) else float(q[c]) for c in tcols])
                ok = ~np.isnan(y)
                if ok.sum() < 2: return np.nan
                yy = np.log(y[ok]) if lg else y[ok]
                return float(np.polyfit(tt[ok], yy, 1)[0])
            df['y'] = df.apply(sl, axis=1)
        elif ch['start']:
            df['y'] = f(df['end']); df['x'] = f(df['start'])
        else:
            df['y'] = f(df['value'])
        df = df.dropna(subset=['y'])
        if ch['summary']:
            agg = {'y': 'mean'}
            if ch['start']: agg['x'] = 'mean'
            df = df.groupby(['side', 'holder'], sort=False).agg(agg).reset_index()
        ys = [df[df['side'] == s]['y'].values for s in sides]
        r['n'] = [len(y) for y in ys]
        if ch['id'] in ('welch', 'logwelch'):
            t = ss.ttest_ind(ys[1], ys[0], equal_var=False); ci = t.confidence_interval(0.95)
            r.update({'diff': float(ys[1].mean() - ys[0].mean()), 'ci': [float(ci.low), float(ci.high)], 't': float(t.statistic), 'df': float(t.df), 'p': float(t.pvalue)})
        elif ch['id'] in ('welchanova', 'logwelchanova'):
            a = anova_oneway(ys, use_var='unequal'); r.update({'F': float(a.statistic), 'p': float(a.pvalue), 'df': [float(a.df_num), float(a.df_denom)]})
        elif ch['id'] == 'ancova':
            m = smf.ols('y ~ C(side) + x', data=df).fit(); k = f'C(side)[T.{sides[1]}]'
            r.update({'diff': float(m.params[k]), 'ci': m.conf_int().loc[k].tolist(), 'p': float(m.pvalues[k]), 'slope': float(m.params['x'])})
        elif ch['id'] == 'additive':
            m = smf.ols('y ~ C(side) + C(sex)', data=df).fit(); k = f'C(side)[T.{sides[1]}]'
            r.update({'diff': float(m.params[k]), 'ci': m.conf_int().loc[k].tolist(), 'p': float(m.pvalues[k])})
        if lg and 'diff' in r: r['ratio'] = math.exp(r['diff']); r['ratio_ci'] = [math.exp(x) for x in r['ci']]
        if lg and not ch['slope']: r['gmean'] = [float(np.exp(y.mean())) for y in ys]
    out['cases'][c['name']] = r

# Power: an independent NumPy simulation (PCG64) of the same models, written here from the model descriptions in
# dummy.js's header and the reviewers' reports, with the tests written from textbook formulas or SciPy.
rng = np.random.default_rng(20261111)
def welch_p(x, y): return ss.ttest_ind(x, y, equal_var=False).pvalue
def sim(p, eff, runs=4000):
    s = p['spec']; hits = 0
    for _ in range(runs):
        if p['name'] == 'logwelch':
            n = s['sizes']; x = rng.normal(0, s['sd'], n[0]); y = rng.normal(eff, s['sd'], n[1]); pv = welch_p(y, x)
        elif p['name'] == 'reps':
            n, R = s['sizes'], s['reps']; vals = []
            for side, m in enumerate(n):
                own = rng.normal(0, math.sqrt(1 - R['tech']), m)[:, None] + rng.normal(0, math.sqrt(R['tech']), (m, R['n']))
                ok = rng.random((m, R['n'])) >= R['fail']; v = np.where(ok, s['sd'] * own + (eff if side else 0), np.nan)
                keep = ok.sum(axis=1) >= 2; vals.append(np.nanmean(v[keep], axis=1))
            pv = welch_p(vals[1], vals[0])
        elif p['name'] == 'slope':
            t = np.array(s['slope']['times'], float); T = t[-1]; vals = []
            for side, m in enumerate(s['sizes']):
                b0 = rng.normal(0, math.sqrt(0.5), m); b1 = rng.normal(0, math.sqrt(0.25), m); e = rng.normal(0, math.sqrt(0.25), (m, len(t)))
                y = s['sd'] * (b0[:, None] + b1[:, None] * t / T + e) + (eff if side else 0) * t
                vals.append(np.polyfit(t, y.T, 1)[0])
            pv = welch_p(vals[1], vals[0])
        elif p['name'] == 'xover':
            n = s['sizes'][0]; rho = s['rho']; per = s['period'] * s['sd']
            b = rng.normal(0, math.sqrt(rho), n); yB = s['sd'] * (b + rng.normal(0, math.sqrt(1 - rho), n)) + eff; yA = s['sd'] * (b + rng.normal(0, math.sqrt(1 - rho), n))
            bfirst = np.arange(n) % 2 == 0   # half in each order
            yA = yA + np.where(bfirst, per, 0); yB = yB + np.where(bfirst, 0, per)
            pB = (yB - yA)[bfirst]; pA = (yA - yB)[~bfirst]; pv = ss.ttest_ind(pB, pA, equal_var=True).pvalue
        hits += pv < 0.05
    return hits / runs
for p in pw:
    eff = p['spec']['effects'][1]
    out['power'][p['name']] = {'runs': 4000, 'power': sim(p, eff), 'null': sim(p, 0.0)}
(here / 'jobj-refs.json').write_text(json.dumps(out, indent=1))
print('wrote', len(out['cases']), 'cases and', len(out['power']), 'power figures')

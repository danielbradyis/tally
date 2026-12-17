# Job K: the references for test/fixtures/observed-cases.json, from SciPy and statsmodels (never from Tally's code).
# Run from tally/: python3 -I tools/session-tester/test/make_observed_refs.py   (SciPy 1.18.1, statsmodels 0.15.0)
import json, os, math
import numpy as np, scipy, scipy.stats as ss, statsmodels
from statsmodels.stats.proportion import proportion_confint
from statsmodels.stats.inter_rater import cohens_kappa
here = os.path.dirname(os.path.abspath(__file__))
cases = json.load(open(os.path.join(here, 'fixtures', 'observed-cases.json')))['cases']
out = {}
# The Wilcoxon signed-rank p by the method Tally reports (stats.js: exact with no ties up to 50; with ties, the exact
# permutation of signs up to 20, else the normal approximation with continuity correction), each by SciPy.
def wil(d, tally):
    m = dict(tally['lines']).get('method', '')
    d = d[d != 0]
    if 'asymptotic' in m: return ss.wilcoxon(d, zero_method='wilcox', correction=True, method='approx').pvalue
    if 'exact' in m: return ss.wilcoxon(d, method='exact').pvalue
    # every sign pattern of the nonzero differences (SciPy's permutation test, exhaustive at this size)
    return ss.wilcoxon(d, method=ss.PermutationMethod(n_resamples=np.inf)).pvalue
for c in cases:
    cols, rows, ch = c['columns'], c['rows'], c['choice']
    col = lambda n: [r[cols.index(n)] for r in rows]
    r = {}
    name, t = c['name'], ch['id']
    if ch['route'] == 'fixed':
        x = np.array(col('value'), float)
        if ch['summary']:
            h = col('holder'); keys = sorted(set(h), key=h.index)
            x = np.array([np.mean([v for v, k in zip(col('value'), h) if k == q]) if ch['summary'] == 'mean' else np.median([v for v, k in zip(col('value'), h) if k == q]) for q in keys])
        mu = ch['fixed']
        if t == 'onesample':
            res = ss.ttest_1samp(x, mu); ci = res.confidence_interval(0.95)
            r = {'mean': x.mean(), 'SD': x.std(ddof=1), 'difference from the fixed value (mean minus value)': x.mean() - mu, '95% interval': [ci.low - mu, ci.high - mu], 't': res.statistic, 'df': res.df, 'p': res.pvalue}
        else:
            r = {'median': float(np.median(x)), 'p': wil(x - mu, c['tally'])}
    elif ch['route'] == 'share':
        v = col('value')
        if t == 'binomial':
            k, n = v.count('yes'), len(v); b = ss.binomtest(k, n, ch['probs'][0])
            r = {'yes': k, 'n': n, 'share with a yes': k / n, '95% interval (Wilson)': list(proportion_confint(k, n, method='wilson')), 'p (exact, two-sided)': b.pvalue}
        else:
            obs = [v.count('type %d' % (i + 1)) for i in range(len(ch['probs']))]; n = sum(obs)
            res = ss.chisquare(obs, [n * p for p in ch['probs']])
            r = {'counts, type 1 to type %d' % len(obs): obs, 'chi-square': res.statistic, 'p': res.pvalue}
    elif ch['route'] == 'relate':
        a, b = np.array(col('measure A'), float), np.array(col('measure B'), float)
        if t == 'spearman':
            s = ss.spearmanr(a, b); r = {"Spearman's rho": s.statistic, 'p': s.pvalue}
        else:
            p = ss.pearsonr(a, b); ci = p.confidence_interval(0.95)
            r = {"Pearson's r": p.statistic, '95% interval of r (Fisher z)': [ci.low, ci.high], 'p': p.pvalue}
            if ch['set'] in ('a', 'b'):
                x, y = (a, b) if ch['set'] == 'a' else (b, a)
                lr = ss.linregress(x, y); tq = ss.t.ppf(0.975, len(x) - 2)
                key = 'slope of measure B on measure A' if ch['set'] == 'a' else 'slope of measure A on measure B'
                r[key] = lr.slope; r['95% interval of the slope'] = [lr.slope - tq * lr.stderr, lr.slope + tq * lr.stderr]; r['intercept'] = lr.intercept
    elif ch['route'] == 'agree':
        a, b = col(cols[-2]), col(cols[-1])
        if t == 'blandaltman':
            a, b = np.array(a, float), np.array(b, float); d = b - a; n = len(d); s = d.std(ddof=1); z = ss.norm.ppf(0.975); tq = ss.t.ppf(0.975, n - 1)
            seL = s * math.sqrt(1 / n + z * z / (2 * (n - 1)))
            loa = [d.mean() - z * s, d.mean() + z * s]
            r = {'bias (second minus first)': d.mean(), '95% interval of the bias': [d.mean() - tq * s / math.sqrt(n), d.mean() + tq * s / math.sqrt(n)], 'SD of the differences': s, 'limits of agreement': loa,
                 '95% interval of the lower limit': [loa[0] - tq * seL, loa[0] + tq * seL], '95% interval of the upper limit': [loa[1] - tq * seL, loa[1] + tq * seL]}
        else:
            if t == 'wkappa':
                lv = list(range(int(min(map(int, a + b))), int(max(map(int, a + b))) + 1)); a = [int(q) for q in a]; b = [int(q) for q in b]
            else:
                lv = sorted(set(a + b))
            tab = np.zeros((len(lv), len(lv)))
            for p, q in zip(a, b): tab[lv.index(p), lv.index(q)] += 1
            k = cohens_kappa(tab, wt='linear' if t == 'wkappa' else None)
            key = 'weighted kappa (linear)' if t == 'wkappa' else 'kappa'
            r = {key: k['kappa'], '95% interval': [k['kappa_low'], k['kappa_upp']]}
    elif ch['mixed']:
        g, h, v = col('group'), col('holder'), col('value'); keys = sorted(set(h), key=h.index); g0, g1 = ch['groupNames']
        f = np.median if ch['summary'] == 'median' else np.mean
        y = np.array([f([q for q, gg, hh in zip(v, g, h) if hh == k and gg == g0]) for k in keys]); x = np.array([f([q for q, gg, hh in zip(v, g, h) if hh == k and gg == g1]) for k in keys])
        if t == 'pairedt':
            res = ss.ttest_rel(x, y); ci = res.confidence_interval(0.95)
            r = {'mean difference across holders, %s minus %s' % (g1, g0): (x - y).mean(), '95% interval': [ci.low, ci.high], 't': res.statistic, 'df': res.df, 'p': res.pvalue}
        else:
            r = {'p': wil(x - y, c['tally'])}
    elif ch['route'] == 'describe':
        v = col('value')
        if all(isinstance(q, (int, float)) for q in v):
            x = np.array(v, float); r = {'n': len(x), 'mean': x.mean(), 'SD': x.std(ddof=1), 'median': float(np.median(x)), 'lower and upper quartile': [float(np.percentile(x, 25)), float(np.percentile(x, 75))], 'lowest and highest': [x.min(), x.max()]}
            if 'holder' in cols:
                h = col('holder'); keys = sorted(set(h), key=h.index); hm = np.array([np.mean([q for q, k in zip(v, h) if k == kk]) for kk in keys])
                ci = ss.ttest_1samp(hm, 0).confidence_interval(0.95); r['95% interval of the mean, from the holder means'] = [ci.low, ci.high]
            else:
                ci = ss.ttest_1samp(x, 0).confidence_interval(0.95); r['95% interval of the mean'] = [ci.low, ci.high]
        else:
            k, n = v.count('yes'), len(v); r = {'yes': k, 'share with a yes': k / n, '95% interval (Wilson)': list(proportion_confint(k, n, method='wilson'))}
    out[name] = {k: (list(map(float, q)) if isinstance(q, (list, tuple, np.ndarray)) else float(q)) for k, q in r.items()}
json.dump({'made_by': 'test/make_observed_refs.py', 'scipy': scipy.__version__, 'statsmodels': statsmodels.__version__, 'refs': out}, open(os.path.join(here, 'fixtures', 'observed-refs.json'), 'w'), indent=1)
print('wrote', len(out), 'references')
